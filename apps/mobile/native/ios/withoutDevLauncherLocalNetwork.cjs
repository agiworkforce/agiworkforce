const { withInfoPlist, createRunOncePlugin } = require('expo/config-plugins');

const PLUGIN_NAME = 'agi-without-dev-launcher-local-network';
const PLUGIN_VERSION = '1.0.0';

// expo-dev-launcher adds these to find a development server. Its own Release strip phase left
// both in a Release build, where the purpose string describes nothing the app does.
const DEV_LAUNCHER_BONJOUR_SERVICE = '_expo._tcp';
const DEV_LAUNCHER_PURPOSE_MARKER = 'Expo Dev Launcher';

function isDevLauncherService(service) {
  return String(service).toLowerCase().replace(/\.$/, '') === DEV_LAUNCHER_BONJOUR_SERVICE;
}

function stripDevLauncherLocalNetwork(infoPlist) {
  if (Array.isArray(infoPlist.NSBonjourServices)) {
    const services = infoPlist.NSBonjourServices.filter(
      (service) => !isDevLauncherService(service),
    );
    if (services.length > 0) infoPlist.NSBonjourServices = services;
    else delete infoPlist.NSBonjourServices;
  }
  const purpose = infoPlist.NSLocalNetworkUsageDescription;
  if (typeof purpose === 'string' && purpose.includes(DEV_LAUNCHER_PURPOSE_MARKER)) {
    delete infoPlist.NSLocalNetworkUsageDescription;
  }
  return infoPlist;
}

// Prebuild registers expo-dev-client after every app.config.js plugin, and Info.plist mods
// run last-registered first, so this step sees the keys the dev launcher has already added.
function withoutDevLauncherLocalNetwork(config) {
  return withInfoPlist(config, (c) => {
    stripDevLauncherLocalNetwork(c.modResults);
    return c;
  });
}

module.exports = createRunOncePlugin(withoutDevLauncherLocalNetwork, PLUGIN_NAME, PLUGIN_VERSION);
module.exports.stripDevLauncherLocalNetwork = stripDevLauncherLocalNetwork;
