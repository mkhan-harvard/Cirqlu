// Expo's Metro config, plus Sentry's: it stamps each bundle and its source map with a debug
// id, so a release build's error reports show our source instead of minified code.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname, {
  // Session replay and the feedback widget aren't used, so web bundles leave them out.
  includeWebReplay: false,
  includeWebFeedback: false,
});
