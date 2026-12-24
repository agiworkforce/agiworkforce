import { buildMetadata } from '@/lib/seo/metadata';
import { PRODUCT_NAMES, PROJECT_TEMPLATES } from '@agiworkforce/types';
import { webEntryHref } from '@/features/marketing/components/system/nav';
import { SitePage } from '@/features/site/components/SitePage';
import { Projects } from '@/features/site/features/Projects';
import { SURFACE_STATUS } from '@/lib/marketing-constants';

export const metadata = buildMetadata({
  title: 'Projects: keep AI chats and files together',
  description:
    'Group chats, files and standing instructions for one piece of work. See what a project shares with each chat, its limits and how to share it with a team.',
  path: '/features/projects',
});

const PROJECTS_ENTRY_HREF = webEntryHref('/chat/projects');

const IDS = {
  hero: 'agi-features-projects-title',
  templates: 'agi-features-projects-templates-title',
  accumulate: 'agi-features-projects-accumulate-title',
  assembly: 'agi-features-projects-assembly-title',
  budget: 'agi-features-projects-budget-title',
  lifecycle: 'agi-features-projects-lifecycle-title',
  close: 'agi-features-projects-close-title',
} as const;

const ACCUMULATES = [
  {
    title: 'Instructions are written once',
    body: 'Save standing instructions in Project settings for chats in the project.',
  },
  {
    title: 'Files are added as the work needs them',
    body: 'Keep reference files with the project. Selected readable passages can provide context for a question.',
  },
  {
    title: 'Chats accumulate on their own',
    body: 'Earlier project chats can supply selected, bounded excerpts for a later question.',
  },
] as const;

const BUDGET_FACTS = [
  'Files and chats ranked against the question.',
  'Selected readable passages within the context limit.',
  'Bounded excerpts from earlier project chats.',
  'File content may be partial or omitted.',
] as const;

export default function ProjectsFeaturePage() {
  return (
    <SitePage>
      <Projects
        ids={IDS}
        crumbs={[{ label: 'Features', href: '/features' }, { label: 'Projects' }]}
        title="Projects keep chats, files and instructions together"
        lead="Give a piece of work its own space. Every chat you start in a project can use its files and follow its instructions."
        slate={`Project settings in ${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The project is an example.`}
        open={{ href: PROJECTS_ENTRY_HREF, label: 'Open Projects in Chat' }}
        accumulate={{
          title: 'Instructions, files and chats in one project.',
          items: ACCUMULATES,
        }}
        templates={{
          title: 'Start blank or choose a preset.',
          body: `The project dialog offers ${PROJECT_TEMPLATES.map((template) => template.label).join(', ')}. Presets provide starting instructions. Nothing you change here is saved.`,
          presets: PROJECT_TEMPLATES,
        }}
        assembly={{
          title: 'How project context is assembled.',
          body: 'Project chats can use saved instructions and selected passages from files and earlier chats, within access and context limits. Files and past chats enter as reference data.',
          ask: 'Ask the example project',
          questions: [
            'What market size did we agree on?',
            'Draft the closing slide.',
            'Who speaks first?',
          ],
          layers: [
            {
              label: 'Header',
              value: 'The project name and available description.',
            },
            {
              label: 'Instructions',
              value: 'Saved project instructions within the context limit.',
            },
            {
              label: 'Files',
              value:
                'File names and available summaries, with selected readable passages when they fit.',
            },
            {
              label: 'Threads',
              value: 'The most relevant earlier chats, title plus a bounded recent excerpt.',
            },
            {
              label: 'Boundary',
              value: 'Files and past chats are passed as untrusted reference material.',
            },
          ],
        }}
        budget={{
          title: 'Scored against your question, then trimmed to fit.',
          facts: BUDGET_FACTS,
        }}
        lifecycle={{
          title: 'Manage a project as the work changes.',
          items: [
            {
              id: 'star',
              label: 'Star',
              value:
                'Star a project beside its name. Sort the gallery by starred first, last update, creation date, or name.',
            },
            {
              id: 'copy',
              label: 'Copy',
              value:
                'Duplicate creates another project with its description and instructions. Export downloads project settings and available file information as JSON.',
            },
            {
              id: 'delete',
              label: 'Delete',
              value:
                'Delete permanently removes the project and its knowledge files, including the uploaded file contents, and cannot be undone. Its conversations move to All Chats.',
            },
          ],
        }}
        close={{
          title: 'Choose which memories a project can use.',
          body: 'In Project settings, turn off “Use memories from outside this project” to limit remembered facts and past-chat search to this project when those features are enabled.',
          action: { href: '/features/memory', label: 'See how memory works' },
        }}
      />
    </SitePage>
  );
}
