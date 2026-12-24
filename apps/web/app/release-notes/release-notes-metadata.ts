import { buildMetadata } from '@/lib/seo/metadata';

import { CHANGELOG_FEED_LINKS } from './changelog-feed';

export const RELEASE_NOTES_METADATA = buildMetadata({
  title: 'Release notes',
  description:
    'What shipped in each release, on which app and when, newest first, with an Atom feed to follow.',
  path: '/release-notes',
  feeds: CHANGELOG_FEED_LINKS,
});
