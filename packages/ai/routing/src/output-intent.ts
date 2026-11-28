import {
  explicitWebSearchRequestSignals,
  webSearchRequestText,
  withoutQuotedRequestMaterial,
} from '@agiworkforce/search';

export type ResponseOutputIntent = 'image' | 'rendered' | 'text' | 'calculation' | 'unknown';
export type ImageToolIntent = 'generate' | 'edit' | 'continuation' | null;

const REQUEST_LABEL = /^[\p{Lu}\d _-]{2,40}:\s*/u;
const REQUEST_PREFIX =
  /^(?:(?:please|kindly|just|now|hey|hi|okay|ok|visually)[\s,!.:]+)*(?:(?:can|could|would|will)\s+you\s+(?:please\s+)?)?/iu;
const REQUEST_CONTEXT =
  /^(?:using|given|with|based\s+on|from)\b[^.!?\n]{1,600}?,\s*(?=(?:render|show|display|create|make|generate|calculate)\b)/iu;
const DESIRED_OUTPUT_PREFIX = /^(?:i\s+(?:need|want)|i['’]d\s+like)\s+(?:you\s+to\s+)?/iu;
const STRUCTURED_FORMAT = /^(?:use\s+)?(?:html|react|svg|mermaid)\b/iu;
const FENCE_START = /^\s*(`{3,}|~{3,})/u;
const IMAGE_COMMAND = /^\/(?:image|imagine|draw|generate)\b/iu;
const OUTPUT_ACTION =
  /^(?:show|display|render|present|demonstrate|typeset|create|make|generate|design|build|draw|paint|illustrate|visuali[sz]e|write|draft|compose|prepare|provide|give|produce|rewrite|re-write|translate|summari[sz]e|paraphrase|proofread|edit|polish|format|reformat|convert|turn|repeat|echo|respond|reply)\b[\s,:-]*/iu;
const OUTPUT_FILLER =
  /^(?:(?:me|us|one|two|three|four|five|six|seven|eight|nine|ten|some|an?|the|this|that|these|those|my|our|your|complete|comprehensive|different|several|multiple|reusable|independent|independently|separate|copyable|editable|interactive|live|inline|beautiful|detailed|simple|small|short|long|concise|full|new|visual|visually|rich|real|actual|intelligent|native|responsive|professional|polished|formatted|\d+)[\s,:-]+)*/iu;
const IMAGE_OUTPUT =
  /^(?:or\s+(?:retrieve|find)\s+)?(?:[\p{L}\d-]+\s+){0,3}?(?:images?|pictures?|photos?|photographs?|illustrations?|logos?|artwork|drawings?|paintings?|sketch(?:es)?|portraits?|posters?|banners?|avatars?|thumbnails?|wallpapers?|icons?|stickers?|collages?)\b/iu;
const RENDERED_OUTPUT =
  /^(?:(?:html|react|svg|mermaid|web|user|chat|email|writing|data|bar|line|pie|donut|sequence|flow|metric|image|photo|component|ui|interface)\s+){0,3}(?:ui|interfaces?|screens?|apps?|web\s*pages?|websites?|dashboards?|mockups?|wireframes?|charts?|graphs?|plots?|diagrams?|flowcharts?|tables?|forms?|cards?|carousels?|galler(?:y|ies)|components?|artifacts?|calculators?|widgets?|timelines?|checklists?|math|equations?|formulae?|formulas?|rendering)\b/iu;
const TEXT_OUTPUT =
  /^(?:(?:follow[- ]up|cover|leave|thank[- ]you|linkedin|markdown|text|code|shell|sql|email|writing|document|prompt|copy|reusable|independent|separate|formatted|image|art)\s+){0,3}(?:emails?|messages?|letters?|documents?|prompts?|snippets?|commands?|posts?|bios?|captions?|stories|story|poems?|essays?|reports?|summar(?:y|ies)|translations?|paragraphs?|sentences?|text|copy|code|responses?|replies|reply|notes?|templates?|blocks?)\b/iu;
const TEXT_AUTHORING = /^(?:write|draft|compose)\b/iu;
const TEXT_TRANSFORMATION =
  /^(?:rewrite|re-write|translate|summari[sz]e|paraphrase|proofread|polish|format|reformat|repeat|echo|respond|reply)\b/iu;
const CALCULATION_REQUEST = /^(?:calculate|compute|solve|derive|evaluate|simplify)\b/iu;
const CALCULATION_EXPRESSION =
  /^(?:(?:what(?:'s|\s+is)|how\s+much\s+is)\s+)?(?:-?\d+(?:\.\d+)?\s*(?:[+*/×÷^=-]|plus|minus|times|divided\s+by|percent\s+of)\s*)+-?\d+(?:\.\d+)?\s*\??$/iu;
const EXTERNAL_FACTS =
  /\b(?:(?:latest|current|recent|live|real[- ]time|up[- ]to[- ]date|today'?s?)\s+(?:(?:\w+)\s+){0,2}(?:news|events?|prices?|rates?|weather|forecast|versions?|releases?|results?|scores?|standings|market\s+data)|(?:who\s+(?:is|are)|current|incumbent|sitting)\s+(?:the\s+)?(?:president|prime\s+minister|governor|mayor|ceo|cfo|cto)|what\s+happened\s+(?:today|yesterday)|research\s+(?:report|paper))\b/iu;
// A chart or table of real-world series needs the data first: market prices,
// economic indicators, or anything bounded by a recent window of time. Such a
// request is not self-contained, so the turn is offered search; nothing forces it.
const EXTERNAL_SERIES =
  /\b(?:(?:stock|share|equity|crypto(?:currency)?|bitcoin|ether(?:eum)?|commodity|oil|gold|bond|treasury|exchange)\s+(?:prices?|quotes?|performance|returns?|yields?|rates?|valuations?)|(?:unemployment|inflation|interest|mortgage|exchange)\s+rates?|\b(?:gdp|cpi)\b|(?:over|for|in|during|across)\s+the\s+(?:last|past|previous)\s+(?:\d+\s+|few\s+|several\s+|(?:two|three|four|five|six|twelve)\s+)?(?:days?|weeks?|months?|quarters?|years?|decades?)|(?:year|quarter|month)[- ]to[- ]date|\bytd\b)\b/iu;
// A transformation of material the request names but does not contain: a
// reference work, an address, or a page to go and read. The words to work on
// have to be fetched first, so the turn is offered search; nothing forces it.
const NAMED_WEB_SOURCE =
  /\b(?:wikipedia|https?:\/\/\S+|www\.\S+|[a-z0-9-]+\.(?:com|org|net|io|gov|edu|co\.uk)\b|(?:article|page|web\s*page|website|web\s*site|blog\s*post|news\s+story|report|paper)\s+(?:on|about|from|at|titled|called)\b|(?:latest|today'?s|recent|newest)\b)/iu;
const DRAW_SUBJECT = /^(?:draw|paint)\s+(?!up\b)/iu;
const DATA_RENDERING_REQUEST =
  /^(?:render|show|display|visuali[sz]e|present|demonstrate|build|create|make|generate|design)\b[^.!?\n]*\b(?:data|charts?|graphs?|plots?|diagrams?|ui|interfaces?|components?|artifacts?|forms?|cards?|carousels?|galler(?:y|ies)|tables?|checklists?|calculators?|equations?|formulas?|theorems?|matri(?:x|ces)|integrals?|summations?|math)\b/iu;
const CHAT_RENDERING_REQUEST =
  /\b(?:what|which|show|demonstrate|display)\b[^.!?\n]*\b(?:this\s+chat\s+(?:can\s+)?(?:render|supports?)|render\s+(?:in\s+)?this\s+chat|inline\s+in\s+(?:this|the)\s+chat)/iu;
const CHAT_RENDERING_LEAD_CLAUSE = /\b(?:what|which|show|demonstrate|display)\b[^.!?\n]*/giu;
const CHAT_RENDERING_FROM_LEAD = new RegExp(CHAT_RENDERING_REQUEST, 'iuy');
const SNIPPET_OUTPUT = /^(?:[\p{L}+#.-]+\s+){0,2}(?:snippets?|code\s+blocks?)\b/iu;
const CODE_OUTPUT =
  /^(?:and\s+(?:run|execute)\s+)?(?:[\p{L}+#.-]+\s+){0,3}(?:code(?:\s+(?:examples?|snippets?|blocks?))?|programs?|scripts?)\b/iu;
const IMAGE_EDIT_REQUEST =
  /^(?:edit|restyle|retouch|crop|rotate|resize|upscale|sharpen|recolou?r|inpaint|outpaint)\b|^(?:change|modify|transform|convert|turn)\b[^.!?\n]{0,160}\b(?:image|photo|picture|illustration|portrait)\b/iu;
const IMAGE_VISUAL_EDIT =
  /^(?:make|turn|change)\s+(?:it|this|that|the\s+(?:image|picture|photo))\b[^.!?\n]{0,160}\b(?:warmer|cooler|brighter|darker|lighter|sharper|softer|colou?rful|saturated|photorealistic|transparent)\b|^(?:make|change|remove|replace)\b[^.!?\n]{0,80}\b(?:background|lighting|watermark)\b/iu;
const IMAGE_CHANGE_FOLLOW_UP =
  /^(?:make|turn|change|swap|replace|remove|delete|add|put|give|paint|colou?r|recolou?r|lighten|brighten|darken|blur|flip|zoom|redo|fix|tweak)\b[^\n]{0,200}$/iu;
const WRITTEN_CONTENT_OBJECT =
  /\b(?:paragraphs?|sentences?|words?|stor(?:y|ies)|poems?|essays?|emails?|messages?|summar(?:y|ies)|explanations?|descriptions?|notes?|comments?|code|functions?|lists?|tables?|sections?|chapters?|bullets?|footnotes?|links?)\b/iu;
const IMAGE_CONTINUATION =
  /^(?:(?:another|one\s+more)(?:\s+(?:one|image|picture|photo|version|variation))?|(?:make|generate|create|draw)\s+(?:another|one\s+more)\s+(?:one|version|variation))\s*[.!?]?$/iu;
const IMAGE_REFERENCE =
  /\b(?:from|based\s+on|using)\s+(?:(?:the|this|that|my|attached|uploaded|source|reference)\s+){1,3}(?:image|photo|picture|illustration|portrait)\b/iu;

function withoutFencedMaterial(message: string): string {
  const output: string[] = [];
  let fence = '';
  for (const line of message.split('\n')) {
    const marker = FENCE_START.exec(line)?.[1] ?? '';
    if (fence) {
      if (
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        line.trimStart().slice(marker.length).trim() === ''
      )
        fence = '';
    } else if (marker) {
      fence = marker;
    } else {
      output.push(line);
    }
  }
  return output.join('\n');
}

function requestText(message: string): string {
  return withoutQuotedRequestMaterial(withoutFencedMaterial(message))
    .trimStart()
    .replace(REQUEST_LABEL, '')
    .replace(REQUEST_CONTEXT, '')
    .replace(REQUEST_PREFIX, '')
    .replace(DESIRED_OUTPUT_PREFIX, '')
    .replace(REQUEST_PREFIX, '');
}

// Tried once per clause, from its first lead word: a later lead word reaches no chat phrase
// the first one misses, and retrying from each one rescans the clause in quadratic time.
function requestsChatRendering(request: string): boolean {
  for (const clause of request.matchAll(CHAT_RENDERING_LEAD_CLAUSE)) {
    CHAT_RENDERING_FROM_LEAD.lastIndex = clause.index;
    if (CHAT_RENDERING_FROM_LEAD.test(request)) return true;
  }
  return false;
}

export function classifyResponseOutputIntent(message: string): ResponseOutputIntent {
  const request = requestText(message);
  if (IMAGE_COMMAND.test(request)) return 'image';
  if (CALCULATION_REQUEST.test(request) || CALCULATION_EXPRESSION.test(request))
    return 'calculation';
  if (TEXT_TRANSFORMATION.test(request)) return 'text';
  const action = OUTPUT_ACTION.exec(request);
  const output = request.slice(action?.[0].length ?? 0).replace(OUTPUT_FILLER, '');
  if (STRUCTURED_FORMAT.test(output) || RENDERED_OUTPUT.test(output)) return 'rendered';
  if (
    TEXT_OUTPUT.test(output) ||
    SNIPPET_OUTPUT.test(output) ||
    CODE_OUTPUT.test(output) ||
    TEXT_AUTHORING.test(request)
  )
    return 'text';
  if (!action) {
    if (
      DESIRED_OUTPUT_PREFIX.test(message.trimStart().replace(REQUEST_PREFIX, '')) &&
      IMAGE_OUTPUT.test(output)
    )
      return 'image';
    return requestsChatRendering(request) ? 'rendered' : 'unknown';
  }
  if (IMAGE_OUTPUT.test(output)) return 'image';
  if (DRAW_SUBJECT.test(request)) return 'image';
  if (DATA_RENDERING_REQUEST.test(request) || requestsChatRendering(request)) return 'rendered';
  return 'unknown';
}

export function isSelfContainedResponseRequest(message: string): boolean {
  const request = requestText(webSearchRequestText(message));
  const signals = explicitWebSearchRequestSignals(message);
  return (
    classifyResponseOutputIntent(message) !== 'unknown' &&
    !signals.includes('search_verb') &&
    !signals.includes('sources') &&
    (TEXT_TRANSFORMATION.test(request)
      ? !NAMED_WEB_SOURCE.test(request.split(/:\s/u)[0] ?? request)
      : !EXTERNAL_FACTS.test(request) && !EXTERNAL_SERIES.test(request))
  );
}

export function requestsNonImageOutput(message: string): boolean {
  const output = classifyResponseOutputIntent(message);
  return output === 'rendered' || output === 'text' || output === 'calculation';
}

export interface ImageToolIntentContext {
  conversationHasImage?: boolean;
}

export function classifyImageToolIntent(
  message: string,
  context: ImageToolIntentContext = {},
): ImageToolIntent {
  if (requestsNonImageOutput(message)) return null;
  const request = requestText(message);
  if (
    IMAGE_EDIT_REQUEST.test(request) ||
    IMAGE_VISUAL_EDIT.test(request) ||
    IMAGE_REFERENCE.test(request) ||
    (context.conversationHasImage === true &&
      IMAGE_CHANGE_FOLLOW_UP.test(request) &&
      !WRITTEN_CONTENT_OBJECT.test(request))
  )
    return 'edit';
  if (IMAGE_CONTINUATION.test(request)) return 'continuation';
  return classifyResponseOutputIntent(message) === 'image' ? 'generate' : null;
}

export function imageToolIntentAllows(
  intent: ImageToolIntent,
  operation: 'generate' | 'edit',
  hasSourceImage: boolean,
): boolean {
  if (intent === 'generate') return operation === 'generate';
  if (intent === 'edit') return operation === 'edit' && hasSourceImage;
  return intent === 'continuation' && hasSourceImage;
}

export function requestsSeparateImageResources(message: string): boolean {
  if (classifyImageToolIntent(message) !== 'generate') return false;
  const request = requestText(message);
  const action = OUTPUT_ACTION.exec(request);
  const object = request.slice(action?.[0].length ?? 0).trim();
  const withoutFillers = object.replace(OUTPUT_FILLER, '');
  const firstResource = IMAGE_OUTPUT.exec(withoutFillers)?.[0];
  if (!firstResource) return false;
  const resourceWords = firstResource.trim().split(/\s+/u);
  const noun = resourceWords[resourceWords.length - 1] ?? '';
  const prefix = object.slice(
    0,
    object.length - withoutFillers.length + firstResource.length - noun.length,
  );
  return (
    noun.endsWith('s') ||
    /\b(?:multiple|several|many|various|different|distinct|two|three|four|five|six|seven|eight|nine|ten)\b/iu.test(
      prefix,
    ) ||
    [...prefix.matchAll(/\b\d+\b/gu)].some((match) => Number(match[0]) > 1)
  );
}
