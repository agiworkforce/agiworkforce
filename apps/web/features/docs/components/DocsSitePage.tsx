import { Breadcrumb } from '@/features/marketing/components/system';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { CopyPageButton } from './CopyPageButton';
import { DocsArticleBody } from './DocsArticleBody';
import { DocsShell } from './DocsShell';
import { UpdatedLabel } from './UpdatedLabel';
import { DOCS_BASE_PATH, docsMarkdownPath } from '../site/docs-paths';
import {
  docsPageMarkdown,
  docsPageSections,
  docsPageToc,
  docsShellNavigation,
  docsSiteNeighbours,
  type DocsPage,
} from '../site/docs-site';

export function DocsSitePage({ page }: { page: DocsPage }) {
  const { previous, next } = docsSiteNeighbours(page.path);
  return (
    <DocsShell toc={docsPageToc(page)} navigation={docsShellNavigation()}>
      <article className="break-words">
        <Breadcrumb
          items={[
            { label: 'Documentation', href: DOCS_BASE_PATH },
            { label: page.sectionLabel },
            { label: page.title },
          ]}
        />
        <div className="dx-head">
          <h1 className="dx-title" id="docs-page-title">
            {page.title}
          </h1>
          <div className="dx-actions">
            <CopyPageButton markdown={docsPageMarkdown(page)} label="Copy page as Markdown" />
          </div>
        </div>
        <p className="dx-desc">{page.description}</p>
        <ul className="dx-meta">
          <li>
            <UpdatedLabel date={page.updated} initialNow={Date.now()} />
          </li>
          <li>
            <a href={docsMarkdownPath(page.path)}>View as Markdown</a>
          </li>
        </ul>
        <hr className="dx-rule" />
        <DocsArticleBody sections={docsPageSections(page)} />
        <nav className="dx-pager" aria-label="More pages">
          {previous ? (
            <PageLink href={previous.href} className="dx-pager-link" data-dir="previous">
              <span className="dx-pager-kicker">Previous</span>
              <span className="dx-pager-title">{previous.title}</span>
            </PageLink>
          ) : null}
          {next ? (
            <PageLink href={next.href} className="dx-pager-link" data-dir="next">
              <span className="dx-pager-kicker">Next</span>
              <span className="dx-pager-title">{next.title}</span>
            </PageLink>
          ) : null}
        </nav>
      </article>
    </DocsShell>
  );
}
