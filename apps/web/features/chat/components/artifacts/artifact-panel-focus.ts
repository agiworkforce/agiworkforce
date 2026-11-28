let opener: HTMLElement | null = null;

export function rememberArtifactOpener(element: Element | null): void {
  opener = element instanceof HTMLElement ? element : null;
}

export function takeArtifactOpener(): HTMLElement | null {
  const element = opener;
  opener = null;
  return element;
}
