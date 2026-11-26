import { z } from 'zod';
import type { Result } from '@/domain/contracts';
import { validateConnection } from './openai-compatible';
import { openRouterBaseUrl } from './openrouter-web';

const endpointSchema = z.strictObject({
  baseUrl: z.string().max(2048),
  modelId: z.string().max(200),
  streaming: z.boolean(),
  legacyTokenLimit: z.boolean(),
});
const settingsSchema = endpointSchema.extend({ apiKey: z.string().max(2048) });
const recordSchema = z.strictObject({
  version: z.literal(1),
  settings: settingsSchema,
  tested: z.boolean(),
  textSharingAllowed: z.boolean().default(false),
  openRouterWebToolsAllowed: z.boolean().default(false),
});
const slots = ['a', 'b'] as const;
const vaultItems = ['legacy', ...slots] as const;
const revisionSchema = z.number().int().positive();
export const endpointMetadataSchema = z.strictObject({
  settings: endpointSchema,
  tested: z.boolean(),
  textSharingAllowed: z.boolean().optional(),
  openRouterWebToolsAllowed: z.boolean().optional(),
  revision: revisionSchema,
  credentialRef: z.enum(slots).nullable(),
});
const credentialSchema = z.strictObject({
  origin: z.string().max(2048),
  revision: revisionSchema,
  apiKey: z.string().min(1).max(2048),
});

export type SavedConnectionSettings = z.infer<typeof settingsSchema>;
export type SavedConnection = z.infer<typeof recordSchema>;
export type EndpointMetadata = z.infer<typeof endpointMetadataSchema>;
type VaultItem = (typeof vaultItems)[number];

export interface ConnectionVault {
  read(item: VaultItem): Promise<string | null>;
  write(item: VaultItem, value: string): Promise<void>;
  clear(item: VaultItem): Promise<void>;
}

export interface ConnectionMetadataStore {
  read(): EndpointMetadata | 'legacy' | null;
  write(value: EndpointMetadata | null): void;
}

function hasOpenRouterCredential(
  entry: EndpointMetadata | 'legacy' | null,
): entry is EndpointMetadata {
  return (
    entry !== null &&
    entry !== 'legacy' &&
    entry.settings.baseUrl === openRouterBaseUrl &&
    entry.credentialRef !== null
  );
}

function unavailable(message: string): Result<never> {
  return { ok: false, error: { code: 'storage_unavailable', message } };
}

function validateSettings(settings: SavedConnectionSettings): Result<SavedConnectionSettings> {
  const validated = validateConnection(settings);
  if (!validated.ok) return validated;
  const value = validated.value;
  return {
    ok: true,
    value: {
      baseUrl: value.url.slice(0, -'/chat/completions'.length),
      modelId: value.modelId,
      apiKey: value.apiKey,
      streaming: value.streaming,
      legacyTokenLimit: value.legacyTokenLimit,
    },
  };
}

export function createSavedConnectionStore(
  vault: ConnectionVault,
  metadata: ConnectionMetadataStore,
) {
  let pending: Promise<unknown> = Promise.resolve();
  let cleaned: EndpointMetadata['credentialRef'] | undefined;
  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = pending.then(operation);
    pending = next.catch(() => undefined);
    return next;
  }

  async function clean(keep: EndpointMetadata['credentialRef']) {
    if (cleaned === keep) return;
    for (const item of vaultItems) if (item !== keep) await vault.clear(item);
    cleaned = keep;
  }

  async function commit(record: SavedConnection, previous: EndpointMetadata | 'legacy' | null) {
    const { apiKey, ...settings } = record.settings;
    const current = previous === 'legacy' ? null : previous;
    const revision = (current?.revision ?? 0) + 1;
    const credentialRef = apiKey ? (current?.credentialRef === 'a' ? 'b' : 'a') : null;
    cleaned = undefined;
    // Stage the new key before switching the SQLite reference. A failed write
    // leaves the previous reference and its key intact.
    if (credentialRef) {
      const origin = new URL(settings.baseUrl).origin;
      await vault.write(credentialRef, JSON.stringify({ origin, revision, apiKey }));
    }
    metadata.write({
      settings,
      tested: record.tested,
      textSharingAllowed: record.textSharingAllowed,
      ...(record.openRouterWebToolsAllowed ? { openRouterWebToolsAllowed: true } : {}),
      revision,
      credentialRef,
    });
    await clean(credentialRef).catch(() => undefined);
  }

  return {
    mayShareText(baseUrl: string): boolean {
      try {
        const entry = metadata.read();
        return (
          entry !== 'legacy' &&
          entry?.settings.baseUrl === baseUrl &&
          entry.textSharingAllowed === true
        );
      } catch {
        return false;
      }
    },
    mayUseOpenRouterWebTools(): boolean {
      try {
        const entry = metadata.read();
        return hasOpenRouterCredential(entry) && entry.openRouterWebToolsAllowed === true;
      } catch {
        return false;
      }
    },
    readSettingsForRecovery: (): Promise<{
      settings: EndpointMetadata['settings'];
      needsKey: boolean;
      textSharingAllowed: boolean;
    } | null> =>
      serial(async () => {
        try {
          const entry = metadata.read();
          return entry && entry !== 'legacy'
            ? {
                settings: entry.settings,
                needsKey: entry.credentialRef !== null,
                textSharingAllowed: entry.textSharingAllowed === true,
              }
            : null;
        } catch {
          return null;
        }
      }),
    load: (): Promise<Result<SavedConnection | null>> =>
      serial(async () => {
        try {
          const entry = metadata.read();
          if (entry === 'legacy') {
            const raw = await vault.read('legacy');
            if (raw !== null) {
              const legacy = recordSchema.safeParse(JSON.parse(raw));
              if (!legacy.success)
                return unavailable(
                  'The saved connection is unreadable. Save new details or clear it.',
                );
              const settings = validateSettings(legacy.data.settings);
              if (!settings.ok)
                return unavailable(
                  'The saved connection is invalid. Save new details or clear it.',
                );
              const record = {
                ...legacy.data,
                settings: settings.value,
                openRouterWebToolsAllowed: false,
              };
              await commit(record, entry);
              return { ok: true, value: record };
            }
            metadata.write(null);
          }
          if (!entry || entry === 'legacy') {
            await clean(null);
            return { ok: true, value: null };
          }
          const { settings, credentialRef, tested, revision, textSharingAllowed = false } = entry;
          await clean(credentialRef).catch(() => undefined);
          let apiKey = '';
          if (credentialRef) {
            const raw = await vault.read(credentialRef);
            const credential = credentialSchema.safeParse(raw === null ? null : JSON.parse(raw));
            if (
              !credential.success ||
              credential.data.revision !== revision ||
              credential.data.origin !== new URL(settings.baseUrl).origin
            )
              return {
                ok: false,
                error: {
                  code: 'credential_unavailable',
                  message: 'The saved API key is unavailable. Save the connection with a new key.',
                },
              };
            apiKey = credential.data.apiKey;
          }
          const validated = validateSettings({ ...settings, apiKey });
          return validated.ok
            ? {
                ok: true,
                value: {
                  version: 1,
                  settings: validated.value,
                  tested,
                  textSharingAllowed,
                  openRouterWebToolsAllowed:
                    hasOpenRouterCredential(entry) && entry.openRouterWebToolsAllowed === true,
                },
              }
            : unavailable('The saved connection is invalid. Save new details or clear it.');
        } catch {
          return unavailable(
            'Could not load the saved connection. Unlock your iPhone and try again.',
          );
        }
      }),
    save(draft: SavedConnectionSettings, tested: boolean): Promise<Result<SavedConnection>> {
      const snapshot = { ...draft };
      return serial(async () => {
        const settings = validateSettings(snapshot);
        if (!settings.ok) return settings;
        if (!settingsSchema.safeParse(settings.value).success)
          return {
            ok: false,
            error: {
              code: 'invalid_input',
              message: 'The normalized connection details are too long.',
            },
          };
        try {
          const previous = metadata.read();
          const record: SavedConnection = {
            version: 1,
            settings: settings.value,
            tested,
            textSharingAllowed:
              previous !== 'legacy' &&
              previous?.textSharingAllowed === true &&
              previous.settings.baseUrl === settings.value.baseUrl,
            openRouterWebToolsAllowed:
              hasOpenRouterCredential(previous) &&
              previous.openRouterWebToolsAllowed === true &&
              settings.value.baseUrl === openRouterBaseUrl &&
              Boolean(settings.value.apiKey),
          };
          await commit(record, previous);
          return { ok: true, value: record };
        } catch {
          return unavailable(
            'Could not save the connection on this iPhone. Your changes are still on screen.',
          );
        }
      });
    },
    setTextSharing(baseUrl: string, allowed: boolean): Promise<Result<void>> {
      return serial(async () => {
        try {
          const current = metadata.read();
          if (!current || current === 'legacy' || current.settings.baseUrl !== baseUrl)
            return {
              ok: false,
              error: {
                code: 'revision_conflict',
                message: 'The saved endpoint changed. Reopen AI connection to review it.',
              },
            };
          metadata.write({ ...current, textSharingAllowed: allowed });
          return { ok: true, value: undefined };
        } catch {
          return unavailable('Could not update text sharing on this iPhone. Try again.');
        }
      });
    },
    setOpenRouterWebTools(allowed: boolean): Promise<Result<void>> {
      return serial(async () => {
        try {
          const current = metadata.read();
          if (!hasOpenRouterCredential(current))
            return {
              ok: false,
              error: {
                code: 'credential_unavailable',
                message: 'Save an API key for the global OpenRouter endpoint first.',
              },
            };
          metadata.write({ ...current, openRouterWebToolsAllowed: allowed });
          return { ok: true, value: undefined };
        } catch {
          return unavailable('Could not update OpenRouter web tools on this iPhone. Try again.');
        }
      });
    },
    clear: (): Promise<Result<void>> =>
      serial(async () => {
        try {
          // Invalidate the configuration even if Keychain cleanup must be retried.
          metadata.write(null);
          cleaned = undefined;
          await clean(null);
          return { ok: true, value: undefined };
        } catch {
          return unavailable(
            'Could not clear the saved connection. Unlock your iPhone and try again.',
          );
        }
      }),
  };
}
