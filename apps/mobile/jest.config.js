module.exports = {
  preset: 'jest-expo',
  resolver: 'react-native-reanimated/jest/resolver',
  // CI runs this suite beside the web and desktop suites on one runner, where
  // a screen test that waits out a debounce can pass 5 s without being stuck.
  testTimeout: 20000,
  // The .mjs tests under scripts/ belong to node --test (the test:node script).
  testPathIgnorePatterns: ['/node_modules/', 'scripts/screenshots/specs/', '\\.mjs$'],
  setupFiles: ['react-native-gesture-handler/jestSetup', './jest.setup.js'],
  setupFilesAfterEnv: ['./jest.after-setup.js'],
  transformIgnorePatterns: [
    'node_modules/(?!(?:.pnpm/[^/]+/node_modules/)?(?:(?:jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|standard-navigation|@shopify/flash-list|@gorhom/bottom-sheet|nativewind|lucide-react-native|react-native-svg|react-native-reanimated|react-native-gesture-handler|react-native-screens|react-native-safe-area-context|react-native-mmkv|zustand|@agiworkforce/design-tokens|@agiworkforce/artifacts|@agiworkforce/cloud-contracts|@agiworkforce/sync|@agiworkforce/trust-boundaries|uuid|unified|bail|devlop|is-plain-obj|trough|vfile|vfile-message|unist-[^/]+|remark-[^/]+|mdast-[^/]+|micromark[^/]*|decode-named-character-reference|character-entities[^/]*|character-reference-invalid|ccount|escape-string-regexp|markdown-table|longest-streak|zwitch|css-what|domutils|domhandler|domelementtype|dom-serializer|entities|plist))',
  ],
  moduleNameMapper: {
    '^mermaid/dist/mermaid\\.min\\.js$': '<rootDir>/__mocks__/mermaidBuild.js',
    '^@/(.*)$': '<rootDir>/$1',
    '^react$': '<rootDir>/node_modules/react',
    '^react-native$': '<rootDir>/node_modules/react-native',
    '^@agiworkforce/local-llm$': '<rootDir>/../../packages/platform/local-llm/src/index',
    '^@agiworkforce/artifacts$': '<rootDir>/../../packages/platform/artifacts/src/index',
    '^@agiworkforce/cloud-contracts$':
      '<rootDir>/../../packages/contracts/cloud-contracts/src/index',
    '^@agiworkforce/sync$': '<rootDir>/../../packages/client/sync/src/index',
    '^@agiworkforce/trust-boundaries$':
      '<rootDir>/../../packages/contracts/trust-boundaries/src/index',
    '^@agiworkforce/unified-chat/assistant-fence$':
      '<rootDir>/../../packages/ui/unified-chat/src/components/markdown/assistantFence.ts',
    '^@agiworkforce/unified-chat/continue-generation$':
      '<rootDir>/../../packages/ui/unified-chat/src/lib/continue-generation.ts',
    '^@agiworkforce/unified-chat/continuation-seam$':
      '<rootDir>/../../packages/ui/unified-chat/src/lib/continuation-seam.ts',
    '^@agiworkforce/unified-chat/thinking-duration$':
      '<rootDir>/../../packages/ui/unified-chat/src/lib/thinking-duration.ts',
    '^expo-audio$': '<rootDir>/__mocks__/expo-audio.js',
    '^expo-clipboard$': '<rootDir>/__mocks__/expo-clipboard.js',
    '^expo-sqlite$': '<rootDir>/__mocks__/expo-sqlite.js',
    '^@react-native-community/netinfo$': '<rootDir>/__mocks__/netinfo.js',
  },
};
