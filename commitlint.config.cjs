const AI_ATTRIBUTION =
  /^(?:co-authored-by:.*(?:claude|anthropic|codex|openai|copilot|cursor|gemini|\[bot\])|claude-session:|.*generated with \[?claude code)/im;

module.exports = {
  extends: ['@commitlint/config-conventional'],
  plugins: [
    {
      rules: {
        'no-ai-attribution': ({ raw }) => {
          const match = AI_ATTRIBUTION.exec(raw ?? '');
          return [
            !match,
            match
              ? `remove "${match[0].trim()}": commits carry only the owner's authorship (AGENTS.md section 12)`
              : '',
          ];
        },
      },
    },
  ],
  rules: {
    'header-max-length': [2, 'always', 100],
    'subject-case': [2, 'always', 'lower-case'],
    'no-ai-attribution': [2, 'always'],
  },
};
