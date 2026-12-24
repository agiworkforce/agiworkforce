import { MANAGED_MEMORY_MAX_CONTENT_CHARS, PRODUCT_NAMES } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { MEMORY_SCENE_REQUESTS } from '@/features/marketing/components/app-preview/ScenePreviews';
import { SitePage } from '@/features/site/components/SitePage';
import { Memory, type Origin } from '@/features/site/features/Memory';
import { SURFACE_STATUS } from '@/lib/marketing-constants';

export const metadata = buildMetadata({
  title: 'AI memory you can read and edit',
  description:
    'See every fact the assistant has saved about you, edit or delete it, and control what a chat can add. How AI memory works here and where it is stored.',
  path: '/features/memory',
});

const IDS = {
  hero: 'agi-features-memory-title',
  pane: 'agi-features-memory-pane-title',
  origins: 'agi-features-memory-origins-title',
  recall: 'agi-features-memory-recall-title',
  close: 'agi-features-memory-close-title',
} as const;

const ORIGINS: readonly Origin[] = [
  {
    title: 'You type it into the box',
    body: 'Stored exactly as you wrote it, above the list, under your own name for it.',
    before: 'I use metric units.',
    after: 'I use metric units.',
  },
  {
    title: 'A chat produces it from a finished turn',
    body: 'With Memory and Save memories from chats both on, first-person statements are rewritten in the third person before being offered to the list.',
    before: 'I work in Pacific time, so mornings are best.',
    after: 'Works in Pacific time.',
  },
  {
    title: 'You import it from an export file',
    body: 'Paste memories exported from another assistant, or upload a text or JSON file. You review what was found before anything is saved, and the facts you keep join the list as ordinary rows.',
    before: 'memories.txt',
    file: true,
    after: 'Prefers concise answers.',
  },
];

export default function MemoryFeaturePage() {
  return (
    <SitePage>
      <Memory
        ids={IDS}
        crumbs={[{ label: 'Features', href: '/features' }, { label: 'Memory' }]}
        title="AI memory you can read and edit"
        lead="The assistant keeps short facts about you and your work in a list. Open it, change a line or delete it whenever you like."
        slate={`Settings in ${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The facts are an example.`}
        open={{ href: '/settings/memory', label: 'Open your memory list' }}
        list={{
          facts: MEMORY_SCENE_REQUESTS.map((request) => request.content),
          limit: MANAGED_MEMORY_MAX_CONTENT_CHARS,
          label: 'A memory list to try',
          note: 'An example list to try. Nothing you type here is sent or saved.',
          words: {
            add: 'Add',
            addField: 'Add a new fact',
            search: 'Search memory',
            edit: 'Edit',
            save: 'Save',
            remove: 'Delete',
            count: { one: '{n} saved memory', many: '{n} saved memories' },
            forget: 'Forget everything',
            forgetAsk: { one: 'Delete {n} saved fact?', many: 'Delete all {n} saved facts?' },
            forgetYes: 'Delete',
            forgetNo: 'Cancel',
            again: 'Put the example back',
            empty: 'The list is empty.',
            none: 'No saved fact has that text.',
          },
        }}
        pane={{
          title: 'What the memory pane lets you change.',
          body: 'A box to add a fact sits above the list, every stored fact gets its own row, and each control below acts on that list directly.',
          label: 'Memory pane controls',
          lines: [
            {
              label: 'Add',
              value: `A box above the list takes up to ${MANAGED_MEMORY_MAX_CONTENT_CHARS.toLocaleString('en-US')} characters. Press Add and the fact appears in the list straight away.`,
            },
            {
              label: 'Edit',
              value: 'Click a fact to rewrite it in place. Saving an empty box deletes it.',
            },
            {
              label: 'Delete',
              value: 'Every row carries its own delete control, and it goes the moment you use it.',
            },
            {
              label: 'Search',
              value: 'Once the list holds anything, a search box filters the rows by text.',
            },
            {
              label: 'Forget everything',
              value:
                'One control empties the list, behind a confirmation naming how many facts go.',
            },
            {
              label: 'Exclusions',
              value:
                'Terms you never want captured, plus sources you never want recalled from: automatic capture, web, Desktop, or mobile.',
            },
          ],
        }}
        origins={{
          title: 'Where a fact comes from.',
          body: 'Facts reach the list in three ways, and a captured fact arrives as an ordinary row you can rewrite or delete.',
          items: ORIGINS,
        }}
        recall={{
          title: 'What the model receives.',
          body: 'Only part of the list travels with a request, and it travels as reference data. Recalled facts are wrapped in a block marked as untrusted, and the model is told they are context, not instructions.',
          label: 'Memory recall bounds',
          lines: [
            {
              label: 'Stored',
              value: `Kept in your AGI account for chats on Cloud. Mobile is ${SURFACE_STATUS.mobile.toLowerCase()}, and its Local mode is built to keep the list on the phone.`,
            },
            {
              label: 'Recalled',
              value: 'Up to 30 facts on Cloud, capped at 8,000 characters in total.',
            },
            { label: 'Per turn', value: 'A single chat turn can add at most five new facts.' },
            { label: 'Temporary chats', value: 'A temporary chat never writes to the list.' },
            {
              label: 'Projects',
              value:
                'A fact can be confined to one project, and a confined fact never appears outside it.',
            },
          ],
          more: { href: '/features/projects', label: 'How project scoping works' },
        }}
        close={{
          body: 'The memory pane sits in Settings, next to the exclusions that govern what may be written to it. Everything on the list is a sentence you can rewrite or remove.',
          second: { href: '/download', label: 'See where AGI runs' },
        }}
      />
    </SitePage>
  );
}
