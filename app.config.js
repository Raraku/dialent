/* global __dirname */
const { readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { env } = require('node:process');
const { URL } = require('node:url');

// Expo inlines the original strings into the bundle, even if the app later rejects them.
function checkPublicSettings() {
  for (const name of [
    'EXPO_PUBLIC_DIALENT_URL',
    'EXPO_PUBLIC_DIALENT_SANDBOX_URL',
    'EXPO_PUBLIC_REPARTEE_URL',
  ]) {
    const value = env[name]?.trim();
    if (!value) continue;
    if (!URL.canParse(value) || !/^https:\/\/[^\s/@?#\\]+\/?$/i.test(value)) {
      throw new Error(
        name + ' must be a public HTTPS origin without credentials, paths or queries.',
      );
    }
  }
  const key = env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY?.trim();
  if (key && !/^(appl|test)_[a-zA-Z0-9_-]+$/.test(key)) {
    throw new Error('Use a public RevenueCat iOS or Test Store SDK key, or leave it blank.');
  }
}

module.exports = ({ config }) => {
  checkPublicSettings();
  const vectorIcons = dirname(require.resolve('@expo/vector-icons/package.json'));
  const visualPackages = [
    'react-native-svg',
    'roughjs',
    'path-data-parser',
    'points-on-curve',
    'points-on-path',
    'd3-scale',
    'd3-array',
    'd3-color',
    'd3-format',
    'd3-interpolate',
    'd3-time',
    'd3-time-format',
    'internmap',
  ];
  const sources = {
    Dialent: join(__dirname, 'LICENSE'),
    'Native date and time picker': join(
      dirname(require.resolve('@react-native-community/datetimepicker/package.json')),
      'LICENSE.md',
    ),
    Inter: join(__dirname, 'assets/editorial/Inter-OFL.txt'),
    Newsreader: join(__dirname, 'assets/editorial/Newsreader-OFL.txt'),
    Ionicons: join(__dirname, 'assets/licenses/Ionicons.txt'),
    'Material Design Icons': join(__dirname, 'assets/licenses/Material-Design-Icons.txt'),
    'Apache License 2.0': join(__dirname, 'assets/licenses/Apache-2.0.txt'),
    'Expo vector icons': join(vectorIcons, 'LICENSE'),
    'RevenueCat React Native SDK': join(
      dirname(require.resolve('react-native-purchases/package.json')),
      'LICENSE',
    ),
    fflate: join(dirname(require.resolve('fflate/package.json')), 'LICENSE'),
    saxes: join(__dirname, 'assets/licenses/saxes.txt'),
    xmlchars: join(dirname(require.resolve('xmlchars/package.json')), 'LICENSE'),
    ...Object.fromEntries(
      visualPackages.map((name) => [name, join(__dirname, 'node_modules', name, 'LICENSE')]),
    ),
  };
  const licenseNotices = Object.fromEntries(
    Object.entries(sources).map(([name, path]) => [name, readFileSync(path, 'utf8')]),
  );
  return { ...config, extra: { ...config.extra, licenseNotices } };
};
