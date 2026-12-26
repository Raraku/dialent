import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { parseEnv } from 'node:util';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const errors = [];

// Read the index, so a clean working copy can't hide an unsafe staged version.
const ignored = git('ls-files', '-z', '--cached', '--ignored', '--exclude-from=.gitignore');
for (const path of ignored.split('\0').filter(Boolean)) {
  errors.push('Tracked file matches .gitignore: ' + JSON.stringify(path));
}

if (/(?:^|:)\s*(?:_authToken|_auth|_password|username)\s*=/im.test(git('show', ':.npmrc'))) {
  errors.push('Keep npm authentication in your user configuration, outside this repository.');
}

const publicSettings = new Set([
  'EXPO_PUBLIC_DIALENT_URL',
  'EXPO_PUBLIC_DIALENT_SANDBOX_URL',
  'EXPO_PUBLIC_REPARTEE_URL', // Existing builds still accept the previous name.
  'EXPO_PUBLIC_REVENUECAT_IOS_API_KEY',
]);
const client = parseEnv(git('show', ':.env.example'));
for (const [name, value] of Object.entries(client)) {
  if (!publicSettings.has(name) || value) {
    errors.push('.env.example must contain only approved, empty public settings: ' + name);
  }
}

const server = parseEnv(git('show', ':backend/.env.example'));
for (const [name, value] of Object.entries(server)) {
  if (value && /KEY|SECRET|TOKEN|PASSWORD|CREDENTIAL|DATABASE_URL|TEAM_ID|APP_ID/i.test(name)) {
    errors.push('Empty the credential field in backend/.env.example: ' + name);
  }
}

const references = git(
  'grep',
  '--cached',
  '-h',
  '-o',
  '-E',
  'EXPO_PUBLIC_[a-zA-Z0-9_]+',
  '--',
  'src',
  'modules',
  'app.config.js',
  'app.json',
);
for (const name of new Set(references.trim().split('\n'))) {
  if (!publicSettings.has(name)) errors.push('Unreviewed Expo public setting: ' + name);
}

if (errors.length) {
  for (const error of errors) console.error(error);
  process.exitCode = 1;
} else {
  console.log('Tracked files, environment templates and public Expo settings passed.');
}
