import { describe, expect, it, vi } from 'vitest';
import { requestIdSchema } from '@/domain/contracts';
import { savedConnection } from '@/services/inference/connection-keychain';
import {
  getConfiguredProvider,
  getEndpointIdentity,
  preparePracticeProviders,
} from '@/services/inference/configured-provider';
import { generateText } from '@/services/inference/generate-text';
import { openRouterBaseUrl } from '@/services/inference/openrouter-web';
import {
  createSavedConnectionStore,
  type ConnectionMetadataStore,
  type ConnectionVault,
} from '@/services/inference/saved-connection';
import { savedFirecrawl } from '@/services/search/firecrawl-keychain';

const settings = {
  baseUrl: 'https://test.example/api/v1/',
  modelId: 'fixture-model',
  apiKey: 'fixture-key',
  streaming: false,
  legacyTokenLimit: true,
};

function fakeVault(initial?: string) {
  const entries = new Map<Parameters<ConnectionVault['read']>[0], string>();
  if (initial) entries.set('legacy', initial);
  return {
    read: vi.fn<ConnectionVault['read']>(async (item) => entries.get(item) ?? null),
    write: vi.fn<ConnectionVault['write']>(async (item, value) => {
      entries.set(item, value);
    }),
    clear: vi.fn<ConnectionVault['clear']>(async (item) => {
      entries.delete(item);
    }),
  } satisfies ConnectionVault;
}

function fakeMetadata(initial: ReturnType<ConnectionMetadataStore['read']> = null) {
  let entry = initial;
  return {
    read: vi.fn(() => entry),
    write: vi.fn<ConnectionMetadataStore['write']>((value) => {
      entry = value;
    }),
  } satisfies ConnectionMetadataStore;
}

describe('saved connection', () => {
  it('restores all settings and the tested state in a new app instance', async () => {
    const vault = fakeVault();
    const metadata = fakeMetadata();
    expect(await createSavedConnectionStore(vault, metadata).save(settings, true)).toMatchObject({
      ok: true,
    });
    const restored = await createSavedConnectionStore(vault, metadata).load();
    expect(restored).toEqual({
      ok: true,
      value: {
        version: 1,
        tested: true,
        textSharingAllowed: false,
        openRouterWebToolsAllowed: false,
        settings: { ...settings, baseUrl: 'https://test.example/api/v1' },
      },
    });
    expect(vault.write).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(metadata.read())).not.toContain(settings.apiKey);
  });

  it('keeps a saved untested draft and can clear it across app instances', async () => {
    const vault = fakeVault();
    const metadata = fakeMetadata();
    await createSavedConnectionStore(vault, metadata).save(settings, false);
    const restarted = createSavedConnectionStore(vault, metadata);
    expect(await restarted.load()).toMatchObject({ ok: true, value: { tested: false } });
    expect(await restarted.clear()).toMatchObject({ ok: true });
    expect(await createSavedConnectionStore(vault, metadata).load()).toEqual({
      ok: true,
      value: null,
    });
  });

  it('requires explicit text sharing for an existing endpoint and checks it again at dispatch', async () => {
    const baseUrl = 'https://test.example/api/v1';
    const identity = { destination: baseUrl + '/chat/completions', modelId: settings.modelId };
    const vault = fakeVault();
    const metadata = fakeMetadata();
    const store = createSavedConnectionStore(vault, metadata);
    await store.save(settings, true);
    const entry = metadata.read();
    if (!entry || entry === 'legacy') throw new Error('Expected stored metadata');
    // Simulate the metadata shape from an installed build with no sharing setting.
    metadata.write({
      settings: entry.settings,
      credentialRef: entry.credentialRef,
      revision: entry.revision,
      tested: entry.tested,
    });
    const reopened = createSavedConnectionStore(vault, metadata);
    const load = vi.spyOn(savedConnection, 'load').mockImplementation(reopened.load);
    const allowed = vi
      .spyOn(savedConnection, 'mayShareText')
      .mockImplementation(reopened.mayShareText);
    const send = vi.fn(async () =>
      Response.json({ choices: [{ message: { content: 'Fixture reply.' } }] }),
    );
    const request = {
      request_id: requestIdSchema.parse('sharing-fixture'),
      generation: 1,
      purpose: 'conversation' as const,
      instructions: 'Use plain text.',
      messages: [{ role: 'user' as const, content: 'Example conversation.' }],
    };
    const blocked = { ok: false, error: { code: 'text_sharing_required' } };
    try {
      expect(await getEndpointIdentity()).toMatchObject(blocked);
      expect(await getConfiguredProvider(identity, send)).toMatchObject(blocked);
      expect(await reopened.setTextSharing('https://other.example', true)).toMatchObject({
        ok: false,
        error: { code: 'revision_conflict' },
      });
      expect(await reopened.setTextSharing(baseUrl, true)).toMatchObject({ ok: true });
      expect(vault.write).toHaveBeenCalledTimes(1);
      expect(await createSavedConnectionStore(vault, metadata).load()).toMatchObject({
        ok: true,
        value: { tested: true, textSharingAllowed: true },
      });
      expect(await getEndpointIdentity()).toEqual({ ok: true, value: identity });
      const prepared = await getConfiguredProvider(identity, send);
      if (!prepared.ok) throw new Error(prepared.error.message);
      const generate = () =>
        generateText(prepared.value.provider, request, new AbortController().signal);
      expect(await generate()).toEqual({ ok: true, value: 'Fixture reply.' });
      expect(send).toHaveBeenCalledTimes(1);

      expect(await reopened.setTextSharing(baseUrl, false)).toMatchObject({ ok: true });
      expect(await generate()).toMatchObject(blocked);
      expect(await getEndpointIdentity()).toMatchObject(blocked);
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      load.mockRestore();
      allowed.mockRestore();
    }
  });

  it('keeps approval for the same normalized endpoint and clears it on replacement or disconnect', async () => {
    const store = createSavedConnectionStore(fakeVault(), fakeMetadata());
    const baseUrl = 'https://test.example/api/v1';
    await store.save(settings, false);
    await store.setTextSharing(baseUrl, true);
    expect(await store.save({ ...settings, apiKey: 'rotated-key' }, true)).toMatchObject({
      ok: true,
      value: { tested: true, textSharingAllowed: true },
    });
    const replacement = { ...settings, baseUrl: 'https://test.example/new-path' };
    expect(await store.save(replacement, true)).toMatchObject({
      ok: true,
      value: { tested: true, textSharingAllowed: false },
    });
    expect(store.mayShareText(baseUrl)).toBe(false);
    expect(await store.setTextSharing(replacement.baseUrl, true)).toMatchObject({ ok: true });
    await store.clear();
    expect(await store.save(replacement, false)).toMatchObject({
      ok: true,
      value: { textSharingAllowed: false },
    });
  });

  it('defaults OpenRouter tools off and binds the opt-in to a saved global OpenRouter credential', async () => {
    const vault = fakeVault();
    const metadata = fakeMetadata();
    const store = createSavedConnectionStore(vault, metadata);
    const openRouter = { ...settings, baseUrl: `${openRouterBaseUrl}/` };
    await store.save(openRouter, true);
    expect(await store.load()).toMatchObject({ value: { openRouterWebToolsAllowed: false } });
    expect(await store.setOpenRouterWebTools(true)).toMatchObject({ ok: true });
    expect(vault.write).toHaveBeenCalledOnce();
    const reopened = createSavedConnectionStore(vault, metadata);
    expect(reopened.mayUseOpenRouterWebTools()).toBe(true);
    expect(await reopened.load()).toMatchObject({ value: { openRouterWebToolsAllowed: true } });

    await reopened.save({ ...openRouter, apiKey: '' }, true);
    expect(reopened.mayUseOpenRouterWebTools()).toBe(false);
    expect(await reopened.setOpenRouterWebTools(true)).toMatchObject({ ok: false });
    await reopened.save(openRouter, true);
    expect(reopened.mayUseOpenRouterWebTools()).toBe(false);
    await reopened.setOpenRouterWebTools(true);
    await reopened.save({ ...openRouter, baseUrl: 'https://eu.openrouter.ai/api/v1' }, true);
    expect(await reopened.setOpenRouterWebTools(true)).toMatchObject({ ok: false });
    await reopened.save(openRouter, true);
    expect(reopened.mayUseOpenRouterWebTools()).toBe(false);
  });

  it('uses the saved OpenRouter key for hosted tools and resumes Firecrawl when opted out', async () => {
    const store = createSavedConnectionStore(fakeVault(), fakeMetadata());
    const identity = {
      destination: `${openRouterBaseUrl}/chat/completions`,
      modelId: settings.modelId,
    };
    await store.save({ ...settings, baseUrl: openRouterBaseUrl }, true);
    await store.setTextSharing(openRouterBaseUrl, true);
    await store.setOpenRouterWebTools(true);
    const load = vi.spyOn(savedConnection, 'load').mockImplementation(store.load);
    const sharing = vi
      .spyOn(savedConnection, 'mayShareText')
      .mockImplementation(store.mayShareText);
    const webTools = vi
      .spyOn(savedConnection, 'mayUseOpenRouterWebTools')
      .mockImplementation(store.mayUseOpenRouterWebTools);
    const firecrawl = vi
      .spyOn(savedFirecrawl, 'load')
      .mockResolvedValue({ ok: true, value: 'fixture-firecrawl-key' });
    const response = {
      choices: [{ finish_reason: 'stop', message: { content: 'Fixture reply.' } }],
    };
    const send = vi.fn(async (_url: string, _init: RequestInit) => Response.json(response));
    const request = {
      request_id: requestIdSchema.parse('openrouter-practice'),
      generation: 1,
      purpose: 'conversation' as const,
      instructions: 'Use plain text.',
      messages: [{ role: 'user' as const, content: 'Look up a source on geology.' }],
    };
    async function prepare(allowWebTools: boolean) {
      const result = await getConfiguredProvider(identity, send, { allowWebTools });
      if (!result.ok) throw new Error(result.error.message);
      return () => generateText(result.value.provider, request, new AbortController().signal);
    }
    const body = () => JSON.parse(String(send.mock.lastCall?.[1].body));
    try {
      const answer = await prepare(true);
      expect(await answer()).toEqual({ ok: true, value: 'Fixture reply.' });
      expect(firecrawl).not.toHaveBeenCalled();
      expect(send).toHaveBeenCalledExactlyOnceWith(
        identity.destination,
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: `Bearer ${settings.apiKey}` }),
        }),
      );
      expect(body()).toMatchObject({
        tools: [{ type: 'openrouter:web_search' }, { type: 'openrouter:web_fetch' }],
      });

      const opening = await prepare(false);
      expect(await opening()).toMatchObject({ ok: true });
      expect(body()).not.toHaveProperty('tools');
      expect(firecrawl).not.toHaveBeenCalled();

      await store.setOpenRouterWebTools(false);
      expect(await answer()).toMatchObject({ ok: false, error: { code: 'cancelled' } });
      expect(send).toHaveBeenCalledTimes(2);
      const fallback = await prepare(true);
      expect(await fallback()).toMatchObject({ ok: true });
      expect(firecrawl).toHaveBeenCalledOnce();
      expect(body()).toMatchObject({
        tools: [{ type: 'function', function: { name: 'web_search' } }],
      });
    } finally {
      load.mockRestore();
      sharing.mockRestore();
      webTools.mockRestore();
      firecrawl.mockRestore();
    }
  });

  it('can revoke sharing when the saved Keychain item cannot be read', async () => {
    const vault = fakeVault();
    const store = createSavedConnectionStore(vault, fakeMetadata());
    const baseUrl = 'https://test.example/api/v1';
    await store.save(settings, true);
    await store.setTextSharing(baseUrl, true);
    vault.read.mockRejectedValueOnce(new Error('Keychain unavailable.'));
    expect(await store.load()).toMatchObject({ ok: false });
    expect(await store.readSettingsForRecovery()).toMatchObject({
      needsKey: true,
      textSharingAllowed: true,
    });
    expect(await store.setTextSharing(baseUrl, false)).toMatchObject({ ok: true });
    expect(await store.load()).toMatchObject({
      ok: true,
      value: { tested: true, textSharingAllowed: false },
    });
    expect(vault.write).toHaveBeenCalledTimes(1);
  });

  it('reuses the conversation connection while locked and still enforces sharing consent', async () => {
    const vault = fakeVault();
    const store = createSavedConnectionStore(vault, fakeMetadata());
    const baseUrl = 'https://test.example/api/v1';
    await store.save(settings, true);
    await store.setTextSharing(baseUrl, true);
    const load = vi.spyOn(savedConnection, 'load').mockImplementation(store.load);
    const sharing = vi
      .spyOn(savedConnection, 'mayShareText')
      .mockImplementation(store.mayShareText);
    const send = vi.fn(async () =>
      Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'Reply.' } }] }),
    );
    try {
      const select = await preparePracticeProviders(
        { destination: `${baseUrl}/chat/completions`, modelId: settings.modelId },
        send,
      );
      vault.read.mockRejectedValue(new Error('Keychain unavailable while locked.'));
      const configured = select(true);
      if (!configured.ok) throw new Error(configured.error.message);
      const answer = () =>
        generateText(
          configured.value.provider,
          {
            request_id: requestIdSchema.parse('locked-practice'),
            generation: 1,
            purpose: 'conversation',
            instructions: 'Use plain text.',
            messages: [{ role: 'user', content: 'Explain how magma cools.' }],
          },
          new AbortController().signal,
        );
      expect(await answer()).toEqual({ ok: true, value: 'Reply.' });
      await store.setTextSharing(baseUrl, false);
      expect(await answer()).toMatchObject({ ok: false, error: { code: 'text_sharing_required' } });
      expect(load).toHaveBeenCalledOnce();
      expect(vault.read).toHaveBeenCalledOnce();
      expect(send).toHaveBeenCalledOnce();
    } finally {
      load.mockRestore();
      sharing.mockRestore();
    }
  });

  it('rejects an invalid destination before any credential write', async () => {
    const vault = fakeVault();
    const store = createSavedConnectionStore(vault, fakeMetadata());
    const result = await store.save({ ...settings, baseUrl: 'http://example.test' }, false);
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    expect(vault.write).not.toHaveBeenCalled();
  });

  it('rejects corrupted records without returning their contents', async () => {
    const store = createSavedConnectionStore(
      fakeVault(
        JSON.stringify({
          version: 1,
          tested: true,
          settings: { ...settings, baseUrl: 'http://example.test' },
        }),
      ),
      fakeMetadata('legacy'),
    );
    const result = await store.load();
    expect(result).toMatchObject({ ok: false, error: { code: 'storage_unavailable' } });
    expect(JSON.stringify(result)).not.toContain(settings.apiKey);
  });

  it('keeps the previous connection if either stage of a replacement fails', async () => {
    const vault = fakeVault();
    const metadata = fakeMetadata();
    const store = createSavedConnectionStore(vault, metadata);
    await store.save(settings, true);
    vault.write.mockRejectedValueOnce(new Error(settings.apiKey));
    const replacement = {
      ...settings,
      baseUrl: 'https://other.example',
      apiKey: 'replacement-key',
    };
    const failedKey = await store.save(replacement, false);
    metadata.write.mockImplementationOnce(() => {
      throw new Error(settings.apiKey);
    });
    const failedMetadata = await store.save(replacement, false);
    for (const result of [failedKey, failedMetadata]) {
      expect(result).toMatchObject({ ok: false, error: { code: 'storage_unavailable' } });
      expect(JSON.stringify(result)).not.toContain(settings.apiKey);
    }
    expect(await createSavedConnectionStore(vault, metadata).load()).toMatchObject({
      ok: true,
      value: { tested: true, settings: { apiKey: settings.apiKey, modelId: settings.modelId } },
    });
    expect(await vault.read('b')).toBeNull();
  });

  it('finishes a pending write and clear before restoring on the next visit', async () => {
    const vault = fakeVault();
    const store = createSavedConnectionStore(vault, fakeMetadata());
    const write = vault.write.getMockImplementation()!;
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    vault.write.mockImplementationOnce(async (item, record) => {
      await held;
      await write(item, record);
    });
    const save = store.save(settings, true);
    const clear = store.clear();
    const load = store.load();
    release();
    await save;
    await clear;
    expect(await load).toEqual({ ok: true, value: null });
  });

  it('migrates an existing installation while a fresh installation removes every orphan', async () => {
    const legacy = JSON.stringify({ version: 1, settings, tested: true });
    const vault = fakeVault(legacy);
    const upgrade = createSavedConnectionStore(vault, fakeMetadata('legacy'));
    expect(await upgrade.load()).toMatchObject({
      ok: true,
      value: { tested: true, settings: { apiKey: settings.apiKey } },
    });
    expect(await vault.read('legacy')).toBeNull();
    expect(await vault.read('a')).toContain(settings.apiKey);

    await vault.write('legacy', legacy);
    const reinstalled = createSavedConnectionStore(vault, fakeMetadata());
    expect(await reinstalled.load()).toEqual({ ok: true, value: null });
    expect(await vault.read('legacy')).toBeNull();
    expect(await vault.read('a')).toBeNull();
  });

  it('preserves the saved connection when the vault is temporarily unavailable', async () => {
    const vault = fakeVault();
    const metadata = fakeMetadata();
    const store = createSavedConnectionStore(vault, metadata);
    const connection = await store.save(settings, true);
    expect(connection.ok).toBe(true);
    const saved = metadata.read();
    vault.read.mockRejectedValueOnce(new Error(settings.apiKey));
    const failed = await store.load();
    expect(failed).toMatchObject({ ok: false, error: { code: 'storage_unavailable' } });
    expect(JSON.stringify(failed)).not.toContain(settings.apiKey);
    expect(metadata.read()).toEqual(saved);
    expect(await store.load()).toEqual(connection);
  });

  it('blocks missing keys and refuses to bind a key from another origin', async () => {
    const vault = fakeVault();
    const metadata = fakeMetadata();
    const store = createSavedConnectionStore(vault, metadata);
    await store.save(settings, true);
    const entry = metadata.read();
    if (!entry || entry === 'legacy') throw new Error('Expected stored metadata');
    metadata.write({ ...entry, settings: { ...entry.settings, baseUrl: 'https://other.example' } });
    const wrongOrigin = await store.load();
    await vault.clear('a');
    for (const result of [wrongOrigin, await store.load()]) {
      expect(result).toMatchObject({ ok: false, error: { code: 'credential_unavailable' } });
      expect(JSON.stringify(result)).not.toContain(settings.apiKey);
    }
    const recovery = await store.readSettingsForRecovery();
    expect(recovery).toEqual({
      settings: { ...entry.settings, baseUrl: 'https://other.example' },
      needsKey: true,
      textSharingAllowed: false,
    });
    expect(recovery?.settings).not.toHaveProperty('apiKey');
  });

  it('keeps disconnect effective across a failed Keychain deletion and retries cleanup', async () => {
    const vault = fakeVault();
    const metadata = fakeMetadata();
    const store = createSavedConnectionStore(vault, metadata);
    await store.save(settings, true);
    vault.clear.mockRejectedValueOnce(new Error(settings.apiKey));
    const disconnect = await store.clear();
    expect(disconnect).toMatchObject({ ok: false, error: { code: 'storage_unavailable' } });
    expect(JSON.stringify(disconnect)).not.toContain(settings.apiKey);
    expect(metadata.read()).toBeNull();
    expect(await vault.read('a')).toContain(settings.apiKey);
    expect(await createSavedConnectionStore(vault, metadata).load()).toEqual({
      ok: true,
      value: null,
    });
    expect(await vault.read('a')).toBeNull();
  });
});
