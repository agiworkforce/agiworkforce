const { withAndroidStyles, withDangerousMod, createRunOncePlugin } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PLUGIN_NAME = 'agi-dialog-look-android-plugin';
const PLUGIN_VERSION = '1.0.0';
const SOURCE_DIR = path.join(__dirname, 'dialog');
const RESOURCES = [
  ['agi_dialog_background.xml', 'drawable', 'agi_dialog_background.xml'],
  ['agi_dialog_styles.xml', 'values', 'agi_dialog_styles.xml'],
  ['agi_dialog_colors.xml', 'values', 'agi_dialog_colors.xml'],
  ['agi_dialog_colors_night.xml', 'values-night', 'agi_dialog_colors.xml'],
];
// React Native draws the title with the activity's theme and the rest with the dialog's.
const APP_THEME_ITEMS = {
  alertDialogTheme: '@style/AGIDialog',
  'android:windowTitleStyle': '@style/AGIDialogTitle',
  colorAccent: '@color/agi_dialog_link',
};

function addDialogLook(styles) {
  const theme = styles.resources.style?.find((style) => style.$.name === 'AppTheme');
  if (!theme) throw new Error(`${PLUGIN_NAME}: styles.xml has no AppTheme`);
  theme.item = [
    ...(theme.item ?? []).filter((item) => !(item.$.name in APP_THEME_ITEMS)),
    ...Object.entries(APP_THEME_ITEMS).map(([name, value]) => ({ $: { name }, _: value })),
  ];
  return styles;
}

function withDialogResources(config) {
  return withDangerousMod(config, [
    'android',
    async (c) => {
      const res = path.join(c.modRequest.projectRoot, 'android', 'app', 'src', 'main', 'res');
      for (const [source, folder, target] of RESOURCES) {
        fs.mkdirSync(path.join(res, folder), { recursive: true });
        fs.copyFileSync(path.join(SOURCE_DIR, source), path.join(res, folder, target));
      }
      return c;
    },
  ]);
}

function withAGIDialogLook(config) {
  return withDialogResources(
    withAndroidStyles(config, (c) => {
      c.modResults = addDialogLook(c.modResults);
      return c;
    }),
  );
}

module.exports = createRunOncePlugin(withAGIDialogLook, PLUGIN_NAME, PLUGIN_VERSION);
module.exports.addDialogLook = addDialogLook;
