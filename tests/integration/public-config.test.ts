import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loadConfig = createRequire(import.meta.url)('../../app.config.js');
const origin = 'EXPO_PUBLIC_DIALENT_URL';
const sandbox = 'EXPO_PUBLIC_DIALENT_SANDBOX_URL';
const legacy = 'EXPO_PUBLIC_REPARTEE_URL';
const sdk = 'EXPO_PUBLIC_REVENUECAT_IOS_API_KEY';
const build = () => loadConfig({ config: {} });

describe('Expo public configuration', () => {
  beforeEach(() => {
    for (const name of [origin, sandbox, legacy, sdk]) vi.stubEnv(name, undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('exports without service configuration and keeps backend secrets out of extra', () => {
    vi.stubEnv('AUTH_SECRET', 'server-only');
    expect(Object.keys(build().extra)).toEqual(['licenseNotices']);
  });

  it.each(['appl_sample', 'test_sample'])('accepts a public SDK key (%s)', (key) => {
    vi.stubEnv(origin, 'https://service.example:8080/');
    vi.stubEnv(sandbox, 'https://sandbox.example');
    vi.stubEnv(sdk, key);
    expect(build).not.toThrow();
  });

  it.each([
    [origin, 'https://user:private@service.example'],
    [origin, 'https://service.example/private'],
    [sandbox, 'https://user:private@sandbox.example'],
    [sandbox, 'https://sandbox.example?token=private'],
    [legacy, 'https://service.example?token=private'],
    [legacy, 'https://service.example#private'],
    [sdk, 'sk_private'],
  ] as const)('rejects unsafe %s values without echoing them', (name, value) => {
    vi.stubEnv(name, value);
    const message =
      name === sdk
        ? 'Use a public RevenueCat iOS or Test Store SDK key, or leave it blank.'
        : name + ' must be a public HTTPS origin without credentials, paths or queries.';
    expect(build).toThrow(new Error(message));
  });
});
