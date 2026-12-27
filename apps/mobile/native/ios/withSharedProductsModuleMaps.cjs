const { withDangerousMod, createRunOncePlugin } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PLUGIN_NAME = 'agi-shared-products-module-maps';
const PLUGIN_VERSION = '1.0.0';
const MARKER = '# agi-shared-products-module-maps';

const POST_INSTALL = /( {4}react_native_post_install\([\s\S]*?\n {4}\)\n)/;

/**
 * React Native 0.87 and later build every pod that has a Swift package straight into the shared
 * products folder (scripts/cocoapods/spm.rb). An umbrella header claims its whole folder, so with
 * two such pods, sign-in and purchases here, clang refuses the second. A plain header names one
 * file and claims nothing. https://github.com/react/react-native/issues/60503
 */
const INJECT = `
    ${MARKER}
    installer.pod_targets.each do |pod_target|
      native_target = installer.pods_project.targets.find { |target| target.name == pod_target.name }
      next if native_target.nil?
      in_shared_folder = native_target.build_configurations.any? do |config|
        config.build_settings['CONFIGURATION_BUILD_DIR'] == '\${PODS_CONFIGURATION_BUILD_DIR}'
      end
      next unless in_shared_folder && File.exist?(pod_target.module_map_path)

      module_map = File.read(pod_target.module_map_path)
      plain = module_map.sub('umbrella header', 'header').sub(/^ *module \\* \\{ export \\* \\}\\n/, '')
      if plain.include?('umbrella header') || plain.include?('module *')
        raise "#{pod_target.name}: unexpected module map"
      end
      File.write(pod_target.module_map_path, plain) unless plain == module_map
    end
`;

function patchPodfile(contents) {
  if (contents.includes(MARKER)) return contents;
  const replaced = contents.replace(POST_INSTALL, (call) => `${call}${INJECT}`);
  if (replaced === contents) {
    throw new Error(
      '[withSharedProductsModuleMaps] could not find react_native_post_install in Podfile',
    );
  }
  return replaced;
}

function withSharedProductsModuleMaps(config) {
  return withDangerousMod(config, [
    'ios',
    (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      fs.writeFileSync(podfile, patchPodfile(fs.readFileSync(podfile, 'utf8')), 'utf8');
      return cfg;
    },
  ]);
}

module.exports = createRunOncePlugin(withSharedProductsModuleMaps, PLUGIN_NAME, PLUGIN_VERSION);
module.exports.patchPodfile = patchPodfile;
