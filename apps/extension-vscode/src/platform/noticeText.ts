/**
 * Words for a notice or the title of a progress notice. VS Code turns `[label](command:…)` in one
 * into a link that runs the command, and models, tools, files and servers all write into them.
 */
export function noticeText(text: string): string {
  return text.replaceAll('](', '] (');
}
