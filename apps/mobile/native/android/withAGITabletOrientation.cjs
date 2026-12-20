const { withDangerousMod, createRunOncePlugin } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PLUGIN_NAME = 'agi-tablet-orientation-plugin';
const PLUGIN_VERSION = '1.0.0';

const PATCH_MARKER = 'applyScreenOrientation';
const SIZE_CLASS_MARKER = 'appliedLargeScreen';

const IMPORTS = [
  'import android.content.pm.ActivityInfo',
  'import android.content.res.Configuration',
];

const LARGE_SCREEN_MIN_WIDTH = 'private const val LARGE_SCREEN_MIN_WIDTH_DP = 600\n\n';

const ON_CREATE_ORIENTATION = '    applyScreenOrientation(resources.configuration)\n';

const APPLY_SCREEN_ORIENTATION = `  private var appliedLargeScreen: Boolean? = null

  private fun applyScreenOrientation(configuration: Configuration) {
    val largeScreen = configuration.smallestScreenWidthDp >= LARGE_SCREEN_MIN_WIDTH_DP
    if (largeScreen == appliedLargeScreen) return
    appliedLargeScreen = largeScreen
    requestedOrientation =
      if (largeScreen) {
        ActivityInfo.SCREEN_ORIENTATION_FULL_USER
      } else {
        ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
      }
  }
`;

const METHODS = `
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    applyScreenOrientation(newConfig)
  }

${APPLY_SCREEN_ORIENTATION}`;

const EARLIER_APPLY_SCREEN_ORIENTATION =
  /^ {2}private fun applyScreenOrientation\(configuration: Configuration\) \{\n[\s\S]*?\n {2}\}\n/m;

function upgradeMainActivity(contents) {
  const earlier = contents.match(EARLIER_APPLY_SCREEN_ORIENTATION);
  if (!earlier) {
    throw new Error(
      `${PLUGIN_NAME}: MainActivity.kt has an applyScreenOrientation this plugin cannot upgrade; run expo prebuild --clean`,
    );
  }
  return contents.replace(earlier[0], APPLY_SCREEN_ORIENTATION);
}

function patchMainActivity(contents) {
  if (contents.includes(SIZE_CLASS_MARKER)) return contents;
  if (contents.includes(PATCH_MARKER)) return upgradeMainActivity(contents);

  let out = contents;

  const missingImports = IMPORTS.filter((imp) => !out.includes(imp));
  if (missingImports.length > 0) {
    const firstImport = out.match(/^import .*$/m);
    if (!firstImport) {
      throw new Error(`${PLUGIN_NAME}: MainActivity.kt has no import block to anchor on`);
    }
    out = out.replace(firstImport[0], `${firstImport[0]}\n${missingImports.join('\n')}`);
  }

  const activityClass = out.match(/^class MainActivity\b/m);
  if (!activityClass) {
    throw new Error(`${PLUGIN_NAME}: could not find class MainActivity in MainActivity.kt`);
  }
  out = out.replace(activityClass[0], `${LARGE_SCREEN_MIN_WIDTH}${activityClass[0]}`);

  const superOnCreate = out.match(/^(\s*)super\.onCreate\([^)]*\)/m);
  if (!superOnCreate) {
    throw new Error(`${PLUGIN_NAME}: could not find super.onCreate(...) in MainActivity.kt`);
  }
  out = out.replace(superOnCreate[0], `${ON_CREATE_ORIENTATION}${superOnCreate[0]}`);

  const classEnd = out.match(/\n\}\s*$/);
  if (!classEnd) {
    throw new Error(`${PLUGIN_NAME}: could not find the end of class MainActivity`);
  }
  return `${out.slice(0, classEnd.index)}\n${METHODS}}\n`;
}

const CONFIGURATION_REFRESH_MARKER = 'refreshSystemConfiguration';

const CONFIGURATION_REFRESH_IMPORTS = [
  'import android.graphics.Color',
  'import androidx.core.view.WindowInsetsControllerCompat',
  'import com.facebook.react.ReactApplication',
  'import com.facebook.react.bridge.LifecycleEventListener',
];

const CONFIGURATION_REFRESH_CONSTANTS = `private const val DEVICE_INFO_MODULE = "DeviceInfo"
private val LIGHT_NAVIGATION_BAR_COLOR = Color.argb(0xe6, 0xff, 0xff, 0xff)
private val DARK_NAVIGATION_BAR_COLOR = Color.argb(0x80, 0x1b, 0x1b, 0x1b)

`;

const ON_CONFIGURATION_CHANGED_TAIL = '    applyScreenOrientation(newConfig)\n  }\n';

// The activity handles fontScale and uiMode itself (configChanges), so it is
// not recreated. React Native reads the font scale again only on resume, and
// its edge-to-edge setup picks the navigation bar contrast once at creation,
// so without this a live font-size or theme change leaves both stale.
const CONFIGURATION_REFRESH_METHODS = `
  private fun refreshSystemConfiguration(configuration: Configuration) {
    val reactContext = (application as? ReactApplication)?.reactHost?.currentReactContext
    (reactContext?.getNativeModule(DEVICE_INFO_MODULE) as? LifecycleEventListener)?.onHostResume()
    applyNavigationBarAppearance(configuration)
  }

  @Suppress("DEPRECATION")
  private fun applyNavigationBarAppearance(configuration: Configuration) {
    val darkMode =
      (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    val controller = WindowInsetsControllerCompat(window, window.decorView)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      if (window.isNavigationBarContrastEnforced) {
        controller.isAppearanceLightNavigationBars = !darkMode
      }
    } else {
      controller.isAppearanceLightNavigationBars = !darkMode
      window.navigationBarColor =
        if (darkMode) DARK_NAVIGATION_BAR_COLOR else LIGHT_NAVIGATION_BAR_COLOR
    }
  }
`;

function addConfigurationRefresh(contents) {
  if (contents.includes(CONFIGURATION_REFRESH_MARKER)) return contents;
  if (!contents.includes(ON_CONFIGURATION_CHANGED_TAIL)) {
    throw new Error(
      `${PLUGIN_NAME}: onConfigurationChanged has a shape this plugin cannot extend; run expo prebuild --clean`,
    );
  }
  let out = contents;
  const missingImports = CONFIGURATION_REFRESH_IMPORTS.filter((imp) => !out.includes(imp));
  if (missingImports.length > 0) {
    const firstImport = out.match(/^import .*$/m);
    out = out.replace(firstImport[0], `${firstImport[0]}\n${missingImports.join('\n')}`);
  }
  if (!out.includes('private const val DEVICE_INFO_MODULE')) {
    out = out.replace(
      'private const val LARGE_SCREEN_MIN_WIDTH_DP = 600\n\n',
      `private const val LARGE_SCREEN_MIN_WIDTH_DP = 600\n${CONFIGURATION_REFRESH_CONSTANTS}`,
    );
  }
  out = out.replace(
    ON_CONFIGURATION_CHANGED_TAIL,
    `    applyScreenOrientation(newConfig)\n    ${CONFIGURATION_REFRESH_MARKER}(newConfig)\n  }\n`,
  );
  const classEnd = out.match(/\n\}\s*$/);
  return `${out.slice(0, classEnd.index)}\n${CONFIGURATION_REFRESH_METHODS}}\n`;
}

function patchMainActivityWithRefresh(contents) {
  return addConfigurationRefresh(patchMainActivity(contents));
}

function withTabletOrientation(config) {
  return withDangerousMod(config, [
    'android',
    async (c) => {
      const mainActivityPath = path.join(
        c.modRequest.projectRoot,
        'android',
        'app',
        'src',
        'main',
        'java',
        'com',
        'agiworkforce',
        'app',
        'MainActivity.kt',
      );
      if (!fs.existsSync(mainActivityPath)) {
        throw new Error(`${PLUGIN_NAME}: MainActivity.kt not found at ${mainActivityPath}`);
      }
      const contents = fs.readFileSync(mainActivityPath, 'utf8');
      fs.writeFileSync(mainActivityPath, patchMainActivityWithRefresh(contents));
      return c;
    },
  ]);
}

module.exports = createRunOncePlugin(withTabletOrientation, PLUGIN_NAME, PLUGIN_VERSION);
module.exports.patchMainActivity = patchMainActivityWithRefresh;
