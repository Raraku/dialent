import { rm } from 'node:fs/promises';

// Only disposable build/test caches; never removes user data or dependencies.
for (const path of ['.expo', 'dist', 'coverage', 'playwright-report', 'test-results']) {
  await rm(new URL(`../${path}`, import.meta.url), { recursive: true, force: true });
}
console.log('Removed disposable build and test outputs.');
