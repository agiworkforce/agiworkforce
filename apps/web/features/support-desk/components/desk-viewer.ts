/**
 * Who is looking at the desk, as the page resolved it on the server. It decides only
 * what renders; every route the desk calls checks the capability again.
 */
export interface DeskViewerProps {
  userId: string;
  isPlatformAdmin: boolean;
  /** The account lookup page for this viewer: the CEO's console or the role's own page. */
  accountsPath: string;
  accountsHash: string;
}

export interface DeskViewer extends DeskViewerProps {
  accountHref: (userId: string) => string;
}

export function toDeskViewer(props: DeskViewerProps): DeskViewer {
  return {
    ...props,
    accountHref: (userId) =>
      `${props.accountsPath}?account=${encodeURIComponent(userId)}${props.accountsHash}`,
  };
}
