const { withXcodeProject, withDangerousMod, createRunOncePlugin } = require('expo/config-plugins');
const { iosProjectNameFor } = require('./iosProjectName.cjs');
const fs = require('fs');
const path = require('path');

const PLUGIN_NAME = 'agi-native-modules-ios-plugin';
const PLUGIN_VERSION = '1.0.0';
const DEFAULT_IOS_DEVELOPMENT_TEAM = 'D2PR62RLT4';
const IOS_DEPLOYMENT_TARGET = '17.0';

const NATIVE_IOS_SRC = __dirname;

const TOP_LEVEL_FILES = [
  'AGIAppTransaction.m',
  'AGIAppTransaction.swift',
  'AGIBackupExclusion.m',
  'AGIBackupExclusion.swift',
  'AGIFoundationModels.m',
  'AGIFoundationModels.swift',
  'AGIKeyCommands.m',
  'AGIKeyCommands.swift',
  'AGITranslate.m',
  'AGITranslate.swift',
  'AGIVisionOCR.m',
  'AGIVisionOCR.swift',
  'AGIShareInbox.m',
  'AGIShareInbox.swift',
  'AGIURLCachePolicy.m',
  'AGIWindowControls.m',
  'AGIWindowControls.swift',
];

const APP_INTENTS_FILES = [
  'AGIIntentDispatch.swift',
  'AnalyzeImageIntent.swift',
  'AppShortcuts.swift',
  'AskAGIIntent.swift',
  'OpenAGIWorkforceIntent.swift',
  'ScanIntent.swift',
  'SetReminderIntent.swift',
  'StartChatIntent.swift',
  'SummarizeIntent.swift',
  'TranscribeIntent.swift',
  'TranslateIntent.swift',
];

const RESOURCE_FILES = ['AGIAppIntents/AppShortcuts.xcstrings'];

const WIDGET_SHARED_INTENT_FILES = ['AGIAppIntents/OpenAGIWorkforceIntent.swift'];

function unquote(value) {
  return typeof value === 'string' ? value.replace(/^"|"$/g, '') : value;
}

function appGroupKeyFor(xcodeProject, appName) {
  return (
    xcodeProject.findPBXGroupKey({ name: appName }) ||
    xcodeProject.findPBXGroupKey({ path: appName })
  );
}

// One file reference, one build file per target: the Xcode equivalent of
// ticking both boxes under Target Membership. Either plugin may run first, so
// whichever does creates the reference and the other only adds its build file.
function ensureSourceInTargets(xcodeProject, { projectPath, groupKey, targetUuids }) {
  const references = xcodeProject.pbxFileReferenceSection();
  let fileRef = Object.keys(references).find(
    (key) =>
      !key.endsWith('_comment') &&
      references[key] &&
      typeof references[key] === 'object' &&
      unquote(references[key].path) === projectPath,
  );
  if (!fileRef) {
    const file = xcodeProject.addFile(projectPath, groupKey);
    if (!file?.fileRef) {
      throw new Error(`${PLUGIN_NAME}: could not add a file reference for ${projectPath}`);
    }
    fileRef = file.fileRef;
  }

  const baseName = path.basename(projectPath);
  const buildFiles = xcodeProject.pbxBuildFileSection();
  for (const targetUuid of targetUuids) {
    if (!xcodeProject.buildPhase('Sources', targetUuid)) {
      throw new Error(`${PLUGIN_NAME}: target ${targetUuid} has no Sources build phase`);
    }
    const phase = xcodeProject.pbxSourcesBuildPhaseObj(targetUuid);
    phase.files ??= [];
    if (phase.files.some((entry) => buildFiles[entry.value]?.fileRef === fileRef)) continue;
    const buildFileUuid = xcodeProject.generateUuid();
    buildFiles[buildFileUuid] = { isa: 'PBXBuildFile', fileRef, fileRef_comment: baseName };
    buildFiles[`${buildFileUuid}_comment`] = `${baseName} in Sources`;
    phase.files.push({ value: buildFileUuid, comment: `${baseName} in Sources` });
  }
}

function getIosDevelopmentTeam() {
  return (
    process.env.AGI_IOS_DEVELOPMENT_TEAM ||
    process.env.EXPO_IOS_DEVELOPMENT_TEAM ||
    DEFAULT_IOS_DEVELOPMENT_TEAM
  ).trim();
}

function withCopyIOSSources(config) {
  return withDangerousMod(config, [
    'ios',
    async (c) => {
      const projectRoot = c.modRequest.projectRoot;
      const appName = c.modRequest.projectName ?? 'agiworkforce';
      const iosAppDir = path.join(projectRoot, 'ios', appName);

      const appIntentsDir = path.join(iosAppDir, 'AGIAppIntents');
      [iosAppDir, appIntentsDir].forEach((d) => {
        if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
      });

      for (const fileName of TOP_LEVEL_FILES) {
        const src = path.join(NATIVE_IOS_SRC, fileName);
        const dest = path.join(iosAppDir, fileName);
        if (fs.existsSync(src) && !fs.existsSync(dest)) {
          fs.copyFileSync(src, dest);
        }
      }

      for (const fileName of APP_INTENTS_FILES) {
        const src = path.join(NATIVE_IOS_SRC, 'AGIAppIntents', fileName);
        const dest = path.join(appIntentsDir, fileName);
        if (fs.existsSync(src) && !fs.existsSync(dest)) {
          fs.copyFileSync(src, dest);
        }
      }

      for (const relPath of RESOURCE_FILES) {
        const src = path.join(NATIVE_IOS_SRC, relPath);
        const dest = path.join(iosAppDir, relPath);
        if (fs.existsSync(src) && !fs.existsSync(dest)) {
          fs.copyFileSync(src, dest);
        }
      }

      return c;
    },
  ]);
}

function withXcodeSourceFiles(config) {
  return withXcodeProject(config, (c) => {
    const xcodeProject = c.modResults;
    const targetUuid = xcodeProject.getFirstTarget()?.uuid;
    const appName = c.modRequest.projectName ?? iosProjectNameFor(c.name);
    const appGroupKey = appGroupKeyFor(xcodeProject, appName);

    if (!targetUuid || !appGroupKey) {
      throw new Error(
        `${PLUGIN_NAME}: could not locate the generated ${appName} target/group in the Xcode project`,
      );
    }

    const toProjectPath = (relPath) => `${appName}/${relPath}`;
    const iosDevelopmentTeam = getIosDevelopmentTeam();

    const buildConfigs = xcodeProject.pbxXCBuildConfigurationSection();
    for (const value of Object.values(buildConfigs)) {
      if (value && typeof value === 'object' && value.buildSettings) {
        value.buildSettings.IPHONEOS_DEPLOYMENT_TARGET = IOS_DEPLOYMENT_TARGET;
        if (iosDevelopmentTeam) {
          value.buildSettings.CODE_SIGN_STYLE = 'Automatic';
          value.buildSettings.DEVELOPMENT_TEAM = iosDevelopmentTeam;
        }
      }
    }

    function safeAddSource(relPath) {
      const existingRefs = xcodeProject.pbxFileReferenceSection();
      const baseName = path.basename(relPath);
      const projectPath = toProjectPath(relPath);
      const alreadyPresent = Object.values(existingRefs).some(
        (f) =>
          f &&
          typeof f === 'object' &&
          f.path &&
          [
            baseName,
            `"${baseName}"`,
            relPath,
            `"${relPath}"`,
            projectPath,
            `"${projectPath}"`,
          ].includes(f.path),
      );
      if (alreadyPresent) return;
      xcodeProject.addSourceFile(projectPath, { target: targetUuid }, appGroupKey);
    }

    function safeAddResource(relPath) {
      const existingRefs = xcodeProject.pbxFileReferenceSection();
      const baseName = path.basename(relPath);
      const projectPath = toProjectPath(relPath);
      const alreadyPresent = Object.values(existingRefs).some(
        (f) =>
          f &&
          typeof f === 'object' &&
          f.path &&
          [
            baseName,
            `"${baseName}"`,
            relPath,
            `"${relPath}"`,
            projectPath,
            `"${projectPath}"`,
          ].includes(f.path),
      );
      if (alreadyPresent) return;

      const file = xcodeProject.addFile(projectPath, appGroupKey);
      if (!file) return;
      file.target = targetUuid;
      file.uuid = xcodeProject.generateUuid();
      xcodeProject.addToPbxBuildFileSection(file);
      xcodeProject.addToPbxResourcesBuildPhase(file);
    }

    for (const fileName of TOP_LEVEL_FILES) {
      safeAddSource(fileName);
    }

    for (const fileName of APP_INTENTS_FILES) {
      const relPath = `AGIAppIntents/${fileName}`;
      if (WIDGET_SHARED_INTENT_FILES.includes(relPath)) {
        ensureSourceInTargets(xcodeProject, {
          projectPath: toProjectPath(relPath),
          groupKey: appGroupKey,
          targetUuids: [targetUuid],
        });
      } else {
        safeAddSource(relPath);
      }
    }

    for (const relPath of RESOURCE_FILES) {
      safeAddResource(relPath);
    }

    return c;
  });
}

function withAGINativeModulesIOS(config) {
  config = withCopyIOSSources(config);
  config = withXcodeSourceFiles(config);
  return config;
}

module.exports = createRunOncePlugin(withAGINativeModulesIOS, PLUGIN_NAME, PLUGIN_VERSION);
module.exports.WIDGET_SHARED_INTENT_FILES = WIDGET_SHARED_INTENT_FILES;
module.exports.appGroupKeyFor = appGroupKeyFor;
module.exports.ensureSourceInTargets = ensureSourceInTargets;
