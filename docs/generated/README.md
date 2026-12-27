# docs/generated

Rendered from the repository. Never hand-edit anything here.

Every file states its generator and its canonical source, and a drift check
fails the build when a committed copy stops matching a fresh render.

| Files | What they list | Render | Check |
| --- | --- | --- | --- |
| `*-matrix.md` | Trust modes, provider capabilities, features and their documents | `pnpm generate:doc-matrices` | `pnpm check:doc-matrices` |
| [`web-frontend/`](web-frontend/routes.md) | Every page of the web app, every design token and every shared or feature component with its props | `pnpm generate:web-frontend-docs` | `pnpm check:web-frontend-docs` |

The page list also takes in the notes in `docs/architecture/web-frontend/routes/`, one for each page. A new
page needs a note before the check passes.
