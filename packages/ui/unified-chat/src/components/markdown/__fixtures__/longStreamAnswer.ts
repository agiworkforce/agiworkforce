import { createRng } from './markdownStreamCorpus';

const WORDS = [
  'noise',
  'cancelling',
  'headphones',
  'measure',
  'the',
  'sound',
  'around',
  'you',
  'and',
  'play',
  'an',
  'inverted',
  'wave',
  'so',
  'both',
  'cancel',
  'out',
  'before',
  'reaching',
  'your',
  'ear',
  'which',
  'works',
  'best',
  'for',
  'steady',
  'low',
  'hums',
  'like',
  'engines',
] as const;

function sentence(rng: () => number, words: number): string {
  const picked: string[] = [];
  for (let index = 0; index < words; index += 1) {
    picked.push(WORDS[Math.floor(rng() * WORDS.length)] ?? 'sound');
  }
  const clauseAt = Math.floor(words / 2);
  const first = picked.slice(0, clauseAt).join(' ');
  const rest = picked.slice(clauseAt).join(' ');
  const text = `${first}, ${rest}.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function longStreamAnswer(targetWords: number, seed = 5000): string {
  const rng = createRng(seed);
  const blocks: string[] = [];
  let words = 0;
  let section = 0;
  while (words < targetWords) {
    section += 1;
    const paragraph = [sentence(rng, 14), sentence(rng, 18), sentence(rng, 11)].join(' ');
    const blocksThisRound = [
      `## Section ${section}`,
      `The **first idea** in section ${section} is simple. ${paragraph}`,
      [
        `- ${sentence(rng, 9)}`,
        `- ${sentence(rng, 7)} See [the guide](https://example.com/${section}).`,
        `- ${sentence(rng, 8)}`,
      ].join('\n'),
      section % 3 === 0
        ? [
            '```ts',
            `const section = ${section};`,
            'export function level(x: number) {',
            '  return x * section;',
            '}',
            '```',
          ].join('\n')
        : [
            '| Part | Job |',
            '| --- | --- |',
            `| Mic ${section} | ${sentence(rng, 4)} |`,
            `| Chip | ${sentence(rng, 5)} |`,
          ].join('\n'),
      sentence(rng, 16),
    ];
    for (const block of blocksThisRound) {
      blocks.push(block);
      words += countWords(block);
    }
  }
  return blocks.join('\n\n');
}
