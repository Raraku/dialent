/* global __dirname */
const { readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');

module.exports = ({ config }) => {
  const vectorIcons = dirname(require.resolve('@expo/vector-icons/package.json'));
  const sources = {
    Repartee: join(__dirname, 'LICENSE'),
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
    fflate: join(dirname(require.resolve('fflate/package.json')), 'LICENSE'),
    saxes: join(__dirname, 'assets/licenses/saxes.txt'),
    xmlchars: join(dirname(require.resolve('xmlchars/package.json')), 'LICENSE'),
  };
  const licenseNotices = Object.fromEntries(
    Object.entries(sources).map(([name, path]) => [name, readFileSync(path, 'utf8')]),
  );
  return { ...config, extra: { ...config.extra, licenseNotices } };
};
