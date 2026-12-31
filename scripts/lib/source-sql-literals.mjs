import ts from 'typescript';

const STATEMENT_START = /^\s*(?:with|select|insert|update|delete)\b/i;
const NAMES_A_TABLE = /\b(?:from|into|update|join)\s+(?:public\s*\.\s*)?[a-z_]+/i;

/**
 * Every string and template literal a source file writes, as written between
 * its quotes, with the place it opens.
 *
 * Read from the syntax tree. Matching quote to quote in the text pairs the end of
 * one literal with the start of the next, and a sentence between them that holds
 * the word "from" then swallows the statement behind it: the guards that decide
 * whether a read binds its account never saw it.
 */
export function sourceLiterals(source, fileName = 'source.ts') {
  const tree = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    false,
    fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const literals = [];
  const visit = (node) => {
    if (
      ts.isTemplateExpression(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isStringLiteral(node)
    ) {
      const index = node.getStart(tree);
      literals.push({ text: source.slice(index + 1, node.end - 1), index });
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return literals.sort((left, right) => left.index - right.index);
}

/** The literals that are SQL statements over a table. */
export function sqlLiterals(source, fileName = 'source.ts') {
  if (!NAMES_A_TABLE.test(source)) return [];
  return sourceLiterals(source, fileName)
    .filter(({ text }) => STATEMENT_START.test(text) && NAMES_A_TABLE.test(text))
    .map(({ text, index }) => ({ sql: text, index }));
}
