// The longer answers of the test model: the shapes the apps turn into cards,
// drawings, documents and forms. apps/web/scripts/__tests__/QaTestModelAnswers.test.tsx
// reads each one with the product's own parser, so a shape that changes fails there.

const fence = (language, ...lines) => ['```' + language, ...lines, '```'].join('\n');
const made = (...lines) => fence('markdown', '<!-- @artifact -->', ...lines);
const json = (value) => JSON.stringify(value, null, 2);

const square = (colour) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90"><rect width="120" height="90" fill="${colour}"/></svg>`;

const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five'];

export const DOCUMENT = [
  'Here is a document.',
  '',
  made(
    '# Test document',
    '',
    'The first paragraph has **bold** words.',
    '',
    '## Second part',
    '',
    '- A point',
    '- Another point',
  ),
].join('\n');

export const SEVERAL = [
  'Here are five documents.',
  ...NUMBER_WORDS.map((word) =>
    made(`# Test document ${word}`, '', `This is document number ${word}.`),
  ),
].join('\n\n');

export const SLIDES = [
  'Here are the slides.',
  '',
  made(
    '<!-- deck theme=paper -->',
    '',
    '# Test slides',
    '',
    'The first slide',
    '',
    '---',
    '',
    '## Second slide',
    '',
    '- A point',
    '- Another point',
    '',
    '---',
    '',
    '## Third slide',
    '',
    'The end',
  ),
].join('\n');

export const STUDY = [
  'Here is a study set.',
  '',
  made(
    '# Test study set',
    '',
    '```quiz',
    json({
      title: 'Test quiz',
      questions: [
        {
          type: 'multiple_choice',
          question: 'Two plus two?',
          options: ['Three', 'Four'],
          answer: 1,
          explanation: 'Two and two make four.',
          hints: ['Count your fingers'],
        },
        {
          type: 'short_answer',
          question: 'What colour is a clear sky?',
          answer: 'blue',
          explanation: 'Air scatters blue light most.',
        },
      ],
    }),
    '```',
    '',
    '```flashcards',
    json({
      title: 'Test cards',
      cards: [
        { front: 'cat', back: 'a pet' },
        { front: 'oak', back: 'a tree' },
      ],
    }),
    '```',
  ),
].join('\n');

export const SHEET = [
  'Here is a sheet.',
  '',
  fence('csv', 'Item,Count,Price', 'Pencil,12,0.40', 'Notebook,3,2.50', 'Eraser,7,0.25'),
].join('\n');

export const DIAGRAM = [
  'Here is a diagram.',
  '',
  fence('mermaid', 'flowchart LR', '  A[Start] --> B[Check]', '  B --> C[Done]'),
].join('\n');

export const CHART = [
  'Here is a chart.',
  '',
  fence(
    'chart',
    json({
      type: 'bar',
      title: 'Fruit sold',
      xKey: 'fruit',
      series: [{ dataKey: 'count', name: 'Count' }],
      data: [
        { fruit: 'Apple', count: 12 },
        { fruit: 'Pear', count: 7 },
        { fruit: 'Plum', count: 3 },
      ],
    }),
  ),
].join('\n');

export const EMAIL = [
  'Here is a draft.',
  '',
  fence(
    'email',
    'To: ada@example.com',
    'Subject: Test email',
    '',
    'Hello Ada,',
    '',
    'This is a test. Nobody receives it.',
  ),
].join('\n');

export const WRITING = [
  'Here is a text.',
  '',
  fence('writing', 'The first line of the test text.', '', 'The second line of the test text.'),
].join('\n');

export const RECIPE = [
  '# Test pancakes',
  '',
  'Servings: 4',
  '',
  '## Ingredients',
  '- 200 g flour',
  '- 2 eggs',
  '',
  '## Instructions',
  '1. Mix everything',
  '2. Bake each side for one minute',
].join('\n');

export const STEPS = [
  '# Set up a test lamp',
  '',
  '## Step 1: Unpack it',
  '- Open the box',
  '',
  '## Step 2: Plug it in',
  '- Use the wall socket',
  '',
  '## Step 3: Switch it on',
  '- Press the button',
].join('\n');

export const SUM = [
  '# Calculation',
  '',
  'Twelve pencils at $0.40 each.',
  '',
  '$$12 \\times 0.40 = 4.80$$',
  '',
  'Total: 4.80',
].join('\n');

export const FORM = [
  'Please fill this in.',
  '',
  fence(
    'form',
    'title: Test form',
    'text: Name* | Ada',
    'select: Size | Small | *Medium | Large',
    'checks: Extras | Milk | Sugar',
    'slider: Cups | 1 | 9 | 2',
    'submit: Send it | send',
  ),
].join('\n');

export const MAP = [
  'Here are the places.',
  '',
  fence(
    'map',
    'Chicago | 41.88, -87.63 | Start',
    'Indianapolis | 39.77, -86.16 | Lunch',
    'Louisville | 38.25, -85.76 | End',
  ),
].join('\n');

export const DRAWINGS = [
  'Here are three drawings.',
  '',
  ...['#2563eb', '#16a34a', '#dc2626'].flatMap((colour) => [fence('svg', square(colour)), '']),
]
  .join('\n')
  .trimEnd();

/** The question both the chat's clarify tool and the agent's `ask_user` accept. */
export const QUESTIONS = [
  {
    header: 'Colour',
    question: 'Which colour do you want?',
    options: [
      { label: 'Red', description: 'Like a tomato' },
      { label: 'Blue', description: 'Like the sky' },
      { label: 'Green', description: 'Like grass' },
    ],
  },
  {
    header: 'Number',
    question: 'How many do you want?',
    options: [{ label: 'One' }, { label: 'Two' }],
  },
];

export const PLAN = ['Look at the files', 'Make the change', 'Check the result'];

export const RESEARCH_PLAN = {
  title: 'Test research',
  plan: [
    { step: 'Read the first page', search: 'test topic first page' },
    { step: 'Read the second page', search: 'test topic second page' },
    { step: 'Compare both pages', search: 'test topic compared' },
  ],
};
