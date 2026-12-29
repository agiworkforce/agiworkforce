import type { createDomElementReader } from './elementReader';
import type { createDomTargetHelpers } from './domTargets';

/** Which part of the page to read. Empty: what is on and near the visible part of the page. */
export interface DomPageReadRequest {
  /** Character offset into the page's text. */
  start?: number;
  /** Number of the first control to list. */
  element?: number;
  /** Words to look up among the controls and the text. */
  find?: string;
}

export interface DomPageReadLimits {
  maxCharacters: number;
  /** Text a read always leaves room for beside a long list of controls. */
  minTextCharacters: number;
  maxLabelCharacters: number;
  maxOptionCharacters: number;
  maxLineCharacters: number;
  maxLocatorCharacters: number;
  maxTextNodes: number;
}

export interface DomPageReadWords {
  interactable: string;
  listHeading: string;
  fenceBegin: string;
  fenceEnd: string;
}

export interface DomPageRead {
  summary: string;
  indexMap: Record<string, { selector: string; signature: string }>;
  /** Every control found, listed or not; a frame's numbers follow it. */
  total: number;
  /** For a `find`: how many controls matched, and the page's whole text for the caller to search. */
  matched?: number;
  text?: string;
}

/** One control as a read describes it, after its number. Runs in the page. */
export function describeDomControl(
  element: Element,
  reader: ReturnType<typeof createDomElementReader>,
  limits: Pick<DomPageReadLimits, 'maxLabelCharacters' | 'maxOptionCharacters'>,
): string {
  const attribute = (name: string): string => element.getAttribute(name) || '';
  const quote = (value: unknown): string => JSON.stringify(value);
  const role = attribute('role');
  const type = attribute('type');
  const label = reader.shorten(reader.labelFor(element).trim(), limits.maxLabelCharacters);
  let line = element.localName + (role ? `/${role}` : '') + (type ? `:${type}` : '');
  if (label) line += ` label=${quote(label)}`;
  if (attribute('name')) line += ` name=${quote(attribute('name'))}`;
  if (attribute('id')) line += ` id=${quote(attribute('id'))}`;
  if (attribute('href')) line += ` href=${quote(reader.shorten(attribute('href'), 120))}`;
  if (attribute('placeholder')) line += ` placeholder=${quote(attribute('placeholder'))}`;
  if (reader.isAutocomplete(element)) line += ' selectionRequired=true';
  for (const [key, value] of Object.entries(reader.controlState(element)))
    line += ` ${key}=${quote(value)}`;
  const selectedLabel = reader.selectedLabel(element, limits.maxOptionCharacters);
  if (selectedLabel !== undefined) line += ` selectedLabel=${quote(selectedLabel)}`;
  // What the field holds now: the live value, or for a withheld field only whether it is filled, so
  // a filled field is never read as empty.
  const held = reader.valueReport(element, 120);
  if (held)
    line +=
      held.state !== undefined ? ` state=${quote(held.state)}` : ` value=${quote(held.value)}`;
  return line;
}

/**
 * One read of the page within a character budget. Controls are numbered by their place in the whole
 * page, never by their place in this read, so a number means the same control in every read of the
 * same page. Runs in the page: it may use only its arguments and page globals.
 */
export function readDomPage(
  request: DomPageReadRequest,
  limits: DomPageReadLimits,
  words: DomPageReadWords,
  signatureOf: (element: Element) => string,
  reader: ReturnType<typeof createDomElementReader>,
  targets: ReturnType<typeof createDomTargetHelpers>,
  neutralize: (text: string) => string,
  describe: typeof describeDomControl,
): DomPageRead {
  const collapse = (text: string): string => text.replace(/\s+/gu, ' ').trim();
  const inspected = targets.elements();
  const controls = [
    ...new Set([
      ...inspected.elements.filter(
        (element) =>
          element.localName !== 'iframe' &&
          element.localName !== 'frame' &&
          (element.matches(words.interactable) || reader.isAutocompleteOption(element)),
      ),
      ...inspected.elements
        .filter((element) => element.matches('main,section,div,ul,ol,article'))
        .slice(0, 2000)
        .filter((element) => {
          const style = element.ownerDocument.defaultView!.getComputedStyle(element);
          return (
            (element.scrollHeight > element.clientHeight && /auto|scroll/u.test(style.overflowY)) ||
            (element.scrollWidth > element.clientWidth && /auto|scroll/u.test(style.overflowX))
          );
        }),
    ]),
  ];
  const bodyText = neutralize(collapse(document.body?.innerText || ''));

  // How far a control is from what is on screen; one that is not drawn comes last.
  function distance(element: Element): number {
    const box = element.getBoundingClientRect();
    if (!box.width && !box.height) return Number.POSITIVE_INFINITY;
    let { top, bottom, left, right } = box;
    let view = element.ownerDocument.defaultView;
    for (let depth = 0; view && view !== window && view.frameElement && depth < 16; depth += 1) {
      const frame = view.frameElement.getBoundingClientRect();
      top += frame.top;
      bottom += frame.top;
      left += frame.left;
      right += frame.left;
      view = view.frameElement.ownerDocument.defaultView;
    }
    return (
      Math.max(0, top - window.innerHeight, -bottom) + Math.max(0, left - window.innerWidth, -right)
    );
  }

  // The words of a description that say which control is meant, not what kind of thing it is.
  function meaningfulWords(phrase: string): string[] {
    const all = phrase.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const kinds =
      /^(?:the|a|an|to|of|for|in|on|and|or|button|link|field|input|box|control|element|page|icon|menu|tab)$/u;
    const chosen = all.filter((word) => !kinds.test(word));
    return chosen.length ? chosen : all;
  }

  const order = controls.map((_, position) => position);
  let chosen: number[];
  let matched: number | undefined;
  if (request.start !== undefined) chosen = [];
  else if (request.element !== undefined) chosen = order.slice(request.element - 1);
  else if (request.find !== undefined) {
    const sought = meaningfulWords(request.find);
    const scores = controls.map((element) => {
      const line = describe(element, reader, limits).toLowerCase();
      return sought.filter((word) => line.includes(word)).length;
    });
    const best = scores.reduce((most, score) => Math.max(most, score), 0);
    chosen = best > 0 ? order.filter((position) => scores[position] === best) : [];
    matched = chosen.length;
  } else {
    const distances = controls.map(distance);
    chosen = order.sort((a, b) => distances[a]! - distances[b]! || a - b);
  }

  const content = limits.maxCharacters - 500;
  const textShare =
    request.start !== undefined
      ? content
      : request.element !== undefined
        ? 0
        : Math.min(bodyText.length, limits.minTextCharacters);
  let budget = content - textShare;
  let locatorCharacters = 0;
  let limited = inspected.limited;
  let tried = 0;
  const indexMap: DomPageRead['indexMap'] = {};
  const listed: Array<{ position: number; line: string }> = [];
  for (const position of chosen) {
    const element = controls[position]!;
    const line = reader.shorten(
      `  [${position + 1}] ${describe(element, reader, limits)}`,
      limits.maxLineCharacters,
    );
    if (line.length + 1 > budget) break;
    tried += 1;
    // A control only gets a number once its own path has been proven here to resolve back to that
    // exact element and nothing else, so a number the model is handed never names two candidates.
    const selector = targets.locator(element);
    if (!selector) continue;
    const signature = signatureOf(element);
    try {
      if (targets.resolve(selector, signature) !== element) continue;
    } catch {
      continue;
    }
    if (locatorCharacters + selector.length > limits.maxLocatorCharacters) {
      limited = true;
      tried -= 1;
      break;
    }
    locatorCharacters += selector.length;
    indexMap[position + 1] = { selector, signature };
    listed.push({ position, line });
    budget -= line.length + 1;
  }
  listed.sort((a, b) => a.position - b.position);

  const lines = [`URL: ${location.href}`, `TITLE: ${document.title}`, ''];
  if (request.start === undefined) {
    lines.push(
      `${words.listHeading}${listed.length} addressable of ${controls.length} found):`,
      ...listed.map((entry) => entry.line),
    );
    const unlisted = chosen.length - tried;
    if (request.element !== undefined) {
      const next = request.element + tried;
      lines.push(
        request.element > controls.length
          ? `The last control on this page is number ${controls.length}.`
          : next > controls.length
            ? `Controls ${request.element} to ${controls.length}, the last on this page.`
            : `Controls ${request.element} to ${next - 1}. Read on with read_dom element ${next}.`,
      );
    } else if (unlisted > 0)
      lines.push(
        request.find !== undefined
          ? `${unlisted} more controls match and are not listed. Use more exact words.`
          : `${unlisted} more controls are not listed: these are the ones on and nearest the visible part of the page. List the others with read_dom element (they are numbered 1 to ${controls.length}), or look one up with find.`,
      );
    if (inspected.blockedFrames || limited)
      lines.push(
        'Some controls were not inspected: cross-origin/inaccessible frames or the bounded snapshot limit. Use a fresh snapshot or manual interaction.',
      );
    lines.push(
      'Open shadow roots and same-origin frames are indexed. Closed shadow interiors are not inspected.',
      '',
    );
  }
  if (request.find !== undefined)
    return {
      summary: lines.join('\n'),
      indexMap,
      total: controls.length,
      matched: matched ?? 0,
      text: bodyText,
    };

  // Where the text on screen starts: the first drawn words in the viewport that do not belong to a
  // bar fixed over the page, found again in the page's collapsed text.
  function visibleTextStart(room: number): number {
    if (bodyText.length <= room || !document.body) return 0;
    const walker = document.createTreeWalker(document.body, 4);
    const range = document.createRange();
    let before = 0;
    let inspectedNodes = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (++inspectedNodes > limits.maxTextNodes) return 0;
      const text = collapse((node as Text).data);
      const parent = node.parentElement;
      if (!text || !parent || !parent.checkVisibility()) continue;
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width > 0 && box.bottom > 0 && box.top < window.innerHeight) {
        let fixed = false;
        for (let above: Element | null = parent; above && !fixed; above = above.parentElement)
          fixed = /^(?:fixed|sticky)$/u.test(getComputedStyle(above).position);
        if (!fixed) {
          const needle = neutralize(text).slice(0, 80);
          let nearest = -1;
          for (let at = bodyText.indexOf(needle); at !== -1; at = bodyText.indexOf(needle, at + 1))
            if (nearest === -1 || Math.abs(at - before) < Math.abs(nearest - before)) nearest = at;
          const start = nearest === -1 ? before : nearest;
          return start < room / 2 ? 0 : Math.min(start, bodyText.length - room);
        }
      }
      before += text.length + 1;
    }
    return 0;
  }

  const statuses = [words.fenceBegin];
  if (request.element === undefined && request.start === undefined)
    for (const node of inspected.elements
      .filter(
        (candidate) =>
          candidate.matches('output,[role="status"],[role="alert"]') &&
          candidate.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          !candidate.closest('[aria-hidden="true"],[inert]'),
      )
      .slice(0, 8)) {
      const value = reader.shorten(((node as HTMLElement).innerText || '').trim(), 160);
      if (value)
        statuses.push(
          `Visible status ${JSON.stringify(reader.labelFor(node) || node.id || node.localName)}: ${JSON.stringify(value)}`,
        );
    }
  if (request.element === undefined) {
    // The line about the part shown and the closing fence are kept inside the budget.
    const room = Math.max(
      0,
      limits.maxCharacters - lines.join('\n').length - statuses.join('\n').length - 250,
    );
    let start = request.start;
    if (start === undefined) {
      try {
        start = visibleTextStart(room);
      } catch {
        start = 0;
      }
    }
    // Half of a key is not known as one when keys are taken out, so a part ends before it.
    const cuts = reader.textCuts(bodyText);
    const wanted = Math.min(start, bodyText.length);
    start = cuts.before(wanted);
    let end = cuts.before(Math.min(bodyText.length, start + room));
    let shown = bodyText.slice(start, end);
    // A part ends after the place it was asked for: ending there again would be read for ever.
    if (end <= wanted && wanted < bodyText.length && room > 0) {
      start = wanted;
      end = cuts.after(start + 1);
      shown = `[${end - start} characters left out: a private key, or text without a space that is too long to show]`;
    }
    if (request.start !== undefined && start >= bodyText.length && bodyText.length > 0)
      lines.push(
        `The page has ${bodyText.length} characters of text, so nothing starts at character ${request.start}.`,
      );
    else if (start > 0 || end < bodyText.length)
      lines.push(
        `Text: characters ${start} to ${end} of ${bodyText.length}. ` +
          (end < bodyText.length
            ? `Read on with read_dom start ${end}, or look for words with find.`
            : 'This is the end of the page.'),
      );
    statuses.push(shown);
  }
  lines.push(...statuses, words.fenceEnd);
  return { summary: lines.join('\n'), indexMap, total: controls.length };
}

/** What a task waits for: words in the page's text, or a control that can be used, or either gone. */
export interface PageWaitCondition {
  text?: string;
  element?: string;
  gone?: boolean;
}

/** Whether the page meets a wait's condition now. Runs in the page. */
export function pageMeetsCondition(
  condition: PageWaitCondition,
  interactable: string,
  limits: Pick<DomPageReadLimits, 'maxLabelCharacters' | 'maxOptionCharacters'>,
  reader: ReturnType<typeof createDomElementReader>,
  targets: ReturnType<typeof createDomTargetHelpers>,
  describe: typeof describeDomControl,
): boolean {
  const plain = (text: string): string => text.replace(/\s+/gu, ' ').trim().toLowerCase();
  const shown = plain(document.body?.innerText || '');
  // A page that is only arriving shows nothing yet, which does not mean that something went away.
  if (
    condition.gone === true &&
    (document.readyState !== 'complete' ||
      (!shown && !document.querySelector('img,svg,canvas,video,iframe,input,button')))
  )
    return false;
  if (condition.text !== undefined)
    return shown.includes(plain(condition.text)) !== (condition.gone === true);
  const sought = plain(condition.element ?? '').match(/[\p{L}\p{N}]+/gu) ?? [];
  const found = targets.elements().elements.some((element) => {
    if (!element.matches(interactable)) return false;
    const box = element.getBoundingClientRect();
    if ((!box.width && !box.height) || !element.checkVisibility({ visibilityProperty: true }))
      return false;
    // A control that is there but switched off is not ready to use, and is not gone either.
    if (
      condition.gone !== true &&
      (element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true')
    )
      return false;
    const line = plain(describe(element, reader, limits));
    return sought.every((word) => line.includes(word));
  });
  return found !== (condition.gone === true);
}
