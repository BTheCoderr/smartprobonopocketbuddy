/** Apple Watch companion. Regenerated into ios/ by `expo prebuild`; edit here, never in ios/. */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'watch',
  name: 'PocketBuddyWatch',
  displayName: 'PocketBuddy',
  bundleIdentifier: '.watchkitapp',
  deploymentTarget: '10.0',
  icon: '../../assets/watch-icon.png',
  colors: { $accent: { light: '#58CDBB', dark: '#58CDBB' } },
  frameworks: ['SwiftUI', 'WatchConnectivity', 'AVFoundation', 'CoreLocation', 'UserNotifications', 'AppIntents'],
});
