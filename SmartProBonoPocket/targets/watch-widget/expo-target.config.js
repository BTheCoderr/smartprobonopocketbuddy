/** Watch face complication: a launcher only. It never shows personal data. */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'watch-widget',
  name: 'PocketBuddyComplication',
  displayName: 'PocketBuddy',
  bundleIdentifier: '.watchkitapp.complication',
  deploymentTarget: '10.0',
  colors: { $accent: { light: '#3FAE9D', dark: '#3FAE9D' }, $widgetBackground: { light: '#0B1720', dark: '#0B1720' } },
});
