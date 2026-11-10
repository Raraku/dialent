const { createHash } = require('node:crypto');
const { getDefaultConfig } = require('expo/metro-config');
const appConfig = require('./app.config');

const config = getDefaultConfig(__dirname);
const { licenseNotices } = appConfig({ config: {} }).extra;
// Expo inlines the public manifest on web. Include files read by app.config in its cache key.
const noticeHash = createHash('sha256').update(JSON.stringify(licenseNotices)).digest('hex');
config.cacheVersion = `${config.cacheVersion}:${noticeHash}`;

module.exports = config;
