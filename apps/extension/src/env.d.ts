declare const process: {
  env: Record<string, string | undefined> & {
    CLERK_PUBLISHABLE_KEY?: string;
    CLERK_SYNC_HOST?: string;
  };
};

interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly VITE_AGI_WEB_API_BASE_URL?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_ARTIFACT_SANDBOX_ORIGIN?: string;
  readonly VITE_SENTRY_DSN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'markdown-it-footnote' {
  import type { MarkdownIt } from 'markdown-it';
  const footnote: (md: MarkdownIt) => void;
  export default footnote;
}

declare module '*.css?inline' {
  const css: string;
  export default css;
}
declare module '*.png?inline' {
  const image: string;
  export default image;
}

declare module '*.woff2?url' {
  const url: string;
  export default url;
}
