import { defaultTreeAdapter, parseFragment, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Parent = DefaultTreeAdapterMap['parentNode'];
type Element = DefaultTreeAdapterMap['element'];
/** Where a link began in what is said so far, by pieces and by length. */
interface Link {
  target: string;
  from: number;
  length: number;
}
type Step = { node: Node } | { after: string; link?: Link };

const MAX_HTML_CHARS = 262_144;
/** What one email may cost to read: no real one comes near, and past it the text is cut. */
const MAX_PARSED_CHARS = 2 * MAX_HTML_CHARS;
const MAX_ELEMENTS = 20_000;
const MAX_DEPTH = 256;

const UNSEEN = new Set(['script', 'style', 'title']);
const BLOCKS = new Set(
  'address article aside blockquote center dd div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header li main nav ol pre section table tr ul'.split(
    ' ',
  ),
);
const ADDRESSES = new Set(['href', 'action', 'formaction']);
/** Outlook shows what such a comment holds. */
const CONDITIONAL_COMMENT = /^\s*\[if[^\]]*\]>/i;
/** Stands between two blocks; taken out of every text before it is used here. */
const EDGE = '\uE000';

const spaced = (text: string) => text.replace(/[\s\uE000]+/g, ' ');
const oneLine = (text: string) => spaced(text).trim();
/** An address with characters nobody can see is not the address it looks like. */
const addressText = (text: string) => oneLine(text).replace(/\p{Cf}/gu, '\uFFFD');

class Budget {
  cut = false;
  private chars = MAX_PARSED_CHARS;
  private elements = MAX_ELEMENTS;

  /** The tree of one piece of HTML, as far as it may be read. */
  parse(html: string): Node | null {
    this.chars -= html.length;
    if (this.cut || this.chars < 0) {
      this.cut = true;
      return null;
    }
    const depths = new WeakMap<object, number>();
    const under = (parent: Parent, child: object) => {
      const depth = (depths.get(parent) ?? 0) + 1;
      if (depth > MAX_DEPTH) throw new RangeError('The HTML is nested too deeply.');
      depths.set(child, depth);
    };
    let whole: Element | null = null;
    try {
      return parseFragment(html, {
        treeAdapter: {
          ...defaultTreeAdapter,
          createElement: (...made) => {
            if (this.elements-- <= 0) throw new RangeError('The HTML has too many elements.');
            const element = defaultTreeAdapter.createElement(...made);
            if (element.tagName === 'documentmock') whole ??= element;
            return element;
          },
          appendChild: (parent, child) => {
            under(parent, child);
            defaultTreeAdapter.appendChild(parent, child);
          },
          insertBefore: (parent, child, next) => {
            under(parent, child);
            defaultTreeAdapter.insertBefore(parent, child, next);
          },
          setTemplateContent: (template, content) => {
            under(template, content);
            defaultTreeAdapter.setTemplateContent(template, content);
          },
        },
      });
    } catch {
      this.cut = true;
      return whole;
    }
  }
}

/** What an element says before and after its content, apart from the address of its one link. */
function elementWords({ tagName, attrs }: Element) {
  const named = (name: string) => oneLine(attrs.find((attr) => attr.name === name)?.value ?? '');
  const words = [named('placeholder'), named('label')];
  if (tagName === 'img') words.push(named('alt') ? `[image: ${named('alt')}]` : '[image]');
  if (tagName === 'input') words.push(named('value'), named('alt'));
  const said = words.filter(Boolean).join(' ');
  const paragraph = tagName === 'p';
  const edge = paragraph || BLOCKS.has(tagName) ? EDGE : '';
  const lineBreak = paragraph || tagName === 'br' || tagName === 'hr' ? '\n' : '';
  const targets = attrs.flatMap(({ name, value }) =>
    ADDRESSES.has(name) && oneLine(value) ? [addressText(value)] : [],
  );
  return {
    before: `${edge}${lineBreak}${said ? ` ${said} ` : ''}`,
    after: `${targets
      .slice(1)
      .map((target) => ` (${target})`)
      .join('')}${edge}`,
    target: targets[0],
  };
}

function textOf(root: Node, budget: Budget): string {
  const out: string[] = [];
  let length = 0;
  const say = (text: string) => {
    if (text) out.push(text);
    length += text.length;
  };
  // A link that holds much more than an address is not compared, so nested links stay cheap.
  const showsItself = (link: Link) =>
    length - link.length <= 2 * link.target.length + 16 &&
    oneLine(out.slice(link.from).join('')) === link.target;
  const steps: Step[] = [{ node: root }];
  for (let step = steps.pop(); step; step = steps.pop()) {
    if ('after' in step) {
      if (step.link && !showsItself(step.link)) say(` (${step.link.target})`);
      say(step.after);
      continue;
    }
    const { node } = step;
    if ('value' in node) say(spaced(node.value));
    if ('data' in node && CONDITIONAL_COMMENT.test(node.data)) {
      const held = budget.parse(node.data.replace(CONDITIONAL_COMMENT, ''));
      if (held) steps.push({ after: EDGE }, { node: held });
    }
    if (!('childNodes' in node)) continue;
    if ('tagName' in node) {
      if (UNSEEN.has(node.tagName)) continue;
      const { before, after, target } = elementWords(node);
      say(before);
      steps.push({ after, ...(target ? { link: { target, from: out.length, length } } : {}) });
    }
    if ('content' in node) steps.push({ node: node.content });
    for (const child of [...node.childNodes].reverse()) steps.push({ node: child });
  }
  return out.join('');
}

/** All an HTML email says, read by an HTML parser, with where each link goes and each image. */
export function mailHtmlText(html: string): { text: string; cut: boolean } {
  const budget = new Budget();
  const root = budget.parse(html.slice(0, MAX_HTML_CHARS));
  const text = (root ? textOf(root, budget) : '')
    .replace(/ +/g, ' ')
    .replace(/ ?\uE000[ \uE000]*/g, '\n')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text, cut: budget.cut || html.length > MAX_HTML_CHARS };
}

const sameWords = (left: string, right: string) =>
  left.replace(/\s+/g, '') === right.replace(/\s+/g, '');

/** What the receiver reads: the HTML version, whenever it says anything the plain one does not. */
export function mailBodyText(plain: unknown, html: unknown): { text: string; cut: boolean } {
  const plainText = typeof plain === 'string' ? plain : '';
  if (typeof html !== 'string' || !html.trim()) return { text: plainText, cut: false };
  const rich = mailHtmlText(html);
  return !rich.cut && sameWords(rich.text, plainText) ? { text: plainText, cut: false } : rich;
}

/** A link a mail program adds to an address in the text, which says nothing the text does not. */
const ADDED_LINK = /(\S+) \((?:https?:\/\/|mailto:)\1\/?\)/g;

/** Whether a mail says just this text, in its plain and in its HTML version. */
export function mailSaysOnly(plain: unknown, html: unknown, text: string): boolean {
  if (typeof plain === 'string' && plain.trim() && !sameWords(plain, text)) return false;
  const body = mailBodyText(plain, html);
  return !body.cut && sameWords(body.text.replace(ADDED_LINK, '$1'), text);
}
