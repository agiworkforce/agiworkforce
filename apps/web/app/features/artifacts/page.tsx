import { PRODUCT_NAMES } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { webEntryHref } from '@/features/marketing/components/system/nav';
import { SitePage } from '@/features/site/components/SitePage';
import { Artifacts } from '@/features/site/features/Artifacts';
import { SURFACE_STATUS } from '@/lib/marketing-constants';

export const metadata = buildMetadata({
  title: 'AI artifacts: documents, code and previews',
  description:
    'Open documents, web pages, charts and code beside the chat. Preview the result, read its source, return to an earlier version, download or share it.',
  path: '/features/artifacts',
});

const IDS = {
  hero: 'agi-features-artifacts-title',
  renderers: 'agi-features-artifacts-renderers-title',
  isolation: 'agi-features-artifacts-isolation-title',
  versions: 'agi-features-artifacts-versions-title',
  exports: 'agi-features-artifacts-exports-title',
  gallery: 'agi-features-artifacts-gallery-title',
  close: 'agi-features-artifacts-close-title',
} as const;

const EXPORT_CONTROLS = [
  {
    meta: 'Copy',
    title: 'Puts the version on the clipboard',
    body: 'Copies the selected saved version, including an earlier version you are viewing.',
  },
  {
    meta: 'Download',
    title: 'The artifact as a standalone file',
    body: 'Text artifacts offer HTML, source and Markdown downloads. Tables add CSV; images, binary documents and generated files have file downloads.',
  },
  {
    meta: 'Download all',
    title: 'Every artifact in the chat, zipped',
    body: 'Download all exports the current artifacts in the conversation as a ZIP. Duplicate filenames are numbered.',
  },
  {
    meta: 'Publish',
    title: 'A shareable page under its own link',
    body: 'Published pages request no indexing. Public links open for anyone with the link; workspace-only pages require workspace membership. Manage and unpublish them in Settings, Shared links. Publication can be refused or detected secrets redacted.',
  },
  {
    meta: 'Local and BYOK',
    title: 'Cloud publication is refused',
    body: 'The Web panel refuses cloud publication for Local, BYOK or unknown origins and points to Download instead.',
  },
] as const;

export default function ArtifactsFeaturePage() {
  return (
    <SitePage>
      <Artifacts
        ids={IDS}
        crumbs={[{ label: 'Features', href: '/features' }, { label: 'Artifacts' }]}
        title="Artifacts open your work beside the chat"
        lead="When a reply is a document, a page, a chart or code, it opens in its own panel. Preview it, read the source, go back a version or download it."
        slate={`${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The request and the pages are an example.`}
        actions={[
          { href: '/gallery', label: 'Browse the gallery' },
          { href: '/features/ai-chat', label: 'How a reply becomes one' },
        ]}
        renderers={{
          title: 'Preview or inspect the source.',
          body: 'HTML, React and SVG have framed previews. Mermaid diagrams render as sanitized SVG. Code, tables, slide decks, documents and images use the appropriate source view or reader.',
          slider: 'Move between the preview and the source',
          types: [
            {
              label: 'HTML',
              body: 'Rendered in a frame with the artifact content policy. Source remains available when the preview cannot start.',
            },
            {
              label: 'React',
              body: 'React source is compiled inside its framed preview. Interactive scripts depend on the sandbox renderer.',
            },
            {
              label: 'SVG',
              body: 'Sanitized before previewing. Detected unsafe patterns can trigger a notice.',
            },
            {
              label: 'Mermaid',
              body: 'Rendered as sanitized SVG in the panel. If it cannot be drawn, its source stays available.',
            },
          ],
        }}
        isolation={{
          title: 'Some previews run code in an isolated frame.',
          body: 'Framed previews apply a separate content policy. Interactive script previews need the sandbox renderer. If Web falls back to a layout-only preview, it displays a notice and the Source tab remains available.',
        }}
        versions={{
          title: 'Versions are keyed to the content.',
          body: 'The history adds a version only when the content changes, so an earlier draft stays available.',
          rules: [
            {
              id: 'new',
              label: 'New content',
              body: 'Updating the same artifact ID with different content adds a version. The header shows the selected version and the history length.',
              action: 'Change the text',
            },
            {
              id: 'same',
              label: 'Same content',
              body: 'Updating the same artifact ID with identical content does not add a version.',
              action: 'Send the same text',
            },
            {
              id: 'browse',
              label: 'Browse',
              body: 'Previous and Next move between version entries.',
            },
            {
              id: 'restore',
              label: 'Restore',
              body: 'When its content differs from the latest, Restore adds the selected content as a new latest version and keeps the intervening versions.',
              action: 'Restore',
            },
            {
              id: 'edit',
              label: 'Edit',
              body: 'The latest stored text version can be edited. Saving changed source adds a version; saving unchanged source leaves the history intact.',
            },
          ],
        }}
        exports={{
          title: 'Copy, download or publish from the panel.',
          body: 'Copy and text-file downloads use the selected saved version. Available downloads depend on the artifact type.',
          items: EXPORT_CONTROLS,
        }}
        gallery={{
          title: 'The gallery collects your artifacts.',
          body: [
            'The panel belongs to one conversation, and Ctrl or Cmd with Shift and A opens and closes it. The gallery is the account-wide view: your own artifacts on one tab and a set of worked examples on the other, with a search box and a type filter over both, plus a date window over your own.',
            'Outside temporary chats, Web saves artifact records in browser storage when space is available. Signed-in Web attempts account sync for eligible conversations. Gallery entries without local content open their source conversation.',
          ],
        }}
        close={{
          title: 'Ask for something you can open.',
          body: 'When a reply produces a supported artifact, open it in the panel to preview it or read its source. Copy the selected text version or download a supported format.',
          field: 'What to make',
          open: { href: webEntryHref('/chat'), label: 'Open a chat' },
        }}
      />
    </SitePage>
  );
}
