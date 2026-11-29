type StepVerb = readonly [live: string, done: string];

const STEP_VERBS: ReadonlyMap<string, StepVerb> = new Map([
  ['Analyzing', ['Analyzing', 'Analyzed']],
  ['Browsing', ['Browsing', 'Browsed']],
  ['Calculating', ['Calculating', 'Calculated']],
  ['Checking', ['Checking', 'Checked']],
  ['Clicking', ['Clicking', 'Clicked']],
  ['Comparing', ['Comparing', 'Compared']],
  ['Creating', ['Creating', 'Created']],
  ['Downloading', ['Downloading', 'Downloaded']],
  ['Editing', ['Editing', 'Edited']],
  ['Executing', ['Executing', 'Executed']],
  ['Fetching', ['Reading', 'Read']],
  ['Generating', ['Generating', 'Generated']],
  ['Laying', ['Laying', 'Laid']],
  ['Listing', ['Listing', 'Listed']],
  ['Loading', ['Loading', 'Loaded']],
  ['Looking', ['Looking', 'Looked']],
  ['Opening', ['Opening', 'Opened']],
  ['Planning', ['Planning', 'Planned']],
  ['Preparing', ['Preparing', 'Prepared']],
  ['Querying', ['Querying', 'Queried']],
  ['Reading', ['Reading', 'Read']],
  ['Retrieving', ['Retrieving', 'Retrieved']],
  ['Running', ['Running', 'Ran']],
  ['Saving', ['Saving', 'Saved']],
  ['Scrolling', ['Scrolling', 'Scrolled']],
  ['Searching', ['Searching', 'Searched']],
  ['Taking', ['Taking', 'Took']],
  ['Typing', ['Typing', 'Typed']],
  ['Updating', ['Updating', 'Updated']],
  ['Uploading', ['Uploading', 'Uploaded']],
  ['Using', ['Using', 'Used']],
  ['Visiting', ['Visiting', 'Visited']],
  ['Writing', ['Writing', 'Wrote']],
]);

const LEADING_WORD = /^(\S+)([\s\S]*)$/u;

/**
 * A step's label in the tense of its state: "Reading github.com" while it runs,
 * "Read github.com" once it finished. Labels arrive in the present
 * progressive from every producer, so only the leading verb changes.
 */
export function stepLabelForPhase(label: string, phase: 'live' | 'done'): string {
  const match = LEADING_WORD.exec(label);
  if (!match?.[1]) return label;
  const forms = STEP_VERBS.get(match[1]);
  if (!forms) return label;
  return `${phase === 'live' ? forms[0] : forms[1]}${match[2] ?? ''}`;
}
