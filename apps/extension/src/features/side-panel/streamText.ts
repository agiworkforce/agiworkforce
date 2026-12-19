/**
 * Joins the text a model streams in a later round to what it wrote before the browser tools ran. The
 * rounds are one message, and the model does not end a planning sentence with a line break, so a list
 * that starts the next round ("- Tree 1: Alder") must not be glued to it ("...the current items.- Tree 1").
 * A paragraph break goes between them only when the earlier text does not already end with whitespace
 * and the later does not already begin with it.
 */
export function appendStreamText(
  existing: string,
  incoming: string,
  firstTextAfterToolRound: boolean,
): string {
  if (!firstTextAfterToolRound || existing === '' || incoming === '') return existing + incoming;
  if (/\s$/u.test(existing) || /^\s/u.test(incoming)) return existing + incoming;
  return `${existing}\n\n${incoming}`;
}
