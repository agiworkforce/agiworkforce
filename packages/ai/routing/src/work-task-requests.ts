/**
 * The words that ask for a task outright, in every language the product ships
 * (`packages/ui/i18n/locales`): "run this as a task" and "work on this in the
 * background".
 *
 * Asking in words is the only way to choose a task, so a language missing here
 * cannot ask for one. Only the direct request is matched. Loosening a pattern
 * spends usage the person did not ask to spend, so a new form needs its negated
 * and its question case in the test beside it.
 */
interface TaskRequestLanguage {
  request: RegExp;
  /** Read against the clause before the request. */
  negatedBefore?: RegExp;
  /** Read against the words directly after the request. */
  negatedAfter?: RegExp;
  /** Read against the sentence before the request: asks about it, does not ask for it. */
  asksHow: RegExp;
}

const WORD_START = '(?<![\\p{L}\\p{M}\\p{N}])';
const WORD_END = '(?![\\p{L}\\p{M}\\p{N}])';

function words(pattern: string): RegExp {
  return new RegExp(`${WORD_START}(?:${pattern})${WORD_END}`, 'u');
}

function phrases(...patterns: string[]): RegExp {
  return new RegExp(`${WORD_START}(?:${patterns.join('|')})${WORD_END}`, 'gu');
}

function unspaced(...patterns: string[]): RegExp {
  return new RegExp(patterns.join('|'), 'gu');
}

const JA_OBJECT = '(?:これ|それ|この件|この作業|この依頼)';
const JA_REQUEST_END =
  '(?!い(?!ただ)|も(?!ら)|は|から|あ|きた|しま|おいた|みた|ほしくな|欲しくな|ほしいわけ)';
const KO_OBJECT = '(?:이것을?|이걸|이거를?|그것을?|그걸|그거를?|이 ?일을?|이 요청을?)';
const KO_REQUEST_END =
  '(?=$|[ ,.!?…\\n]|줘|주|줄|요|라(?!고))(?! ?(?:본|봤|왔|줬|주셨|주지 ?[마말]))';
const ZH_OBJECT =
  '(?:这个|这件事|这项工作|这|此事|此|它|其|這個|這件事|這項工作|這|这个任务|這個任務)';

export const TASK_REQUEST_LANGUAGES: Readonly<Record<string, TaskRequestLanguage>> = {
  en: {
    request:
      /\b(?:run|do|handle|treat|take|start)\s(?:this|it|that)\sas\san?\s(?:background\s)?task\b|\bas\sa\sbackground\stask\b|\bwork\son\s(?:this|it)\sin\sthe\sbackground\b/gu,
    negatedBefore: /\b(?:do not|don't|never|no need to|without)\s$/u,
    asksHow: words('how|why|what happens'),
  },
  es: {
    request: phrases(
      '(?:ejecut(?:a|ar|e|en)|haz|hacer|haga|hagan|trat(?:a|ar|e)|inici(?:a|ar|e)|realiz(?:a|ar)|realice|proces(?:a|ar|e)|corre|correr)(?:lo|la)?(?: (?:esto|eso|este encargo))? como (?:una )?tarea',
      'trabaj(?:a|ar|e|en) en (?:esto|eso|ello) en segundo plano',
      'como (?:una )?tarea en segundo plano',
    ),
    negatedBefore: words('no|nunca|jamas|sin|evita|evite'),
    asksHow: words('como|por que|que pasa|que ocurre'),
  },
  fr: {
    request: phrases(
      '(?:lan(?:ce|cer|cez)|execute[rz]?|fais|faire|faites|traite[rz]?|demarre[rz]?)(?:[- ](?:le|la|ca|cela|ceci))? (?:comme|en tant que) (?:une )?tache',
      '(?:lan(?:ce|cer|cez)|execute[rz]?|fais|faire|faites|traite[rz]?)(?:[- ](?:le|la|ca|cela|ceci))? en tache de fond',
      'travaille[rz]? (?:la-dessus|dessus|sur (?:ca|cela|ceci)) en (?:arriere-plan|tache de fond)',
      '(?:comme|en tant que) (?:une )?tache (?:de fond|en arriere-plan)',
    ),
    negatedBefore: words('ne|n|pas|jamais|sans|inutile|evite[rz]?'),
    asksHow: words('comment|pourquoi|que se passe'),
  },
  de: {
    request: phrases(
      '(?:f(?:u|ue)hre?|mache?|behandle|erledige|starte|bearbeite) (?:das|dies|dieses|diese|es)(?: hier)? als (?:eine )?(?:hintergrund)?(?:aufgabe|task)',
      '(?:f(?:u|ue)hren|machen|behandeln|erledigen|starten|bearbeiten) sie (?:das|dies|dieses|diese|es)(?: hier)?(?: bitte)? als (?:eine )?(?:hintergrund)?(?:aufgabe|task)',
      '(?:das|dies|dieses|diese|es)(?: hier)?(?: bitte)? als (?:eine )?(?:hintergrund)?(?:aufgabe|task) (?:ausf(?:u|ue)hren|machen|behandeln|erledigen|starten|bearbeiten)',
      'arbeite(?:n sie)? (?:im hintergrund (?:daran|hieran)|(?:daran|hieran) im hintergrund)',
      '(?:im hintergrund (?:daran|hieran)|(?:daran|hieran) im hintergrund) arbeiten',
      'bearbeite(?:n sie)? (?:das|dies|es) im hintergrund',
    ),
    negatedBefore: words('nicht|kein|keine|keinesfalls|nie|niemals|ohne'),
    negatedAfter: /^ nicht(?![\p{L}])/u,
    asksHow: words('wie|warum|wieso|was passiert'),
  },
  it: {
    request: phrases(
      "(?:esegui|eseguire|esegua|fai|fare|faccia|fa|avvia|avviare|avvii|tratta|trattare|gestisci|gestire|svolgi|svolgere)(?:lo|la)?(?: (?:questo|quello|cio))? come (?:un'|un |una )?(?:attivita|compito|task)",
      "(?:eseguirlo|eseguirla|farlo|farla|fallo|falla|avviarlo|trattarlo|gestirlo|svolgerlo) come (?:un'|un |una )?(?:attivita|compito|task)",
      '(?:(?:lavora|lavorare|lavori) (?:su|a) (?:questo|cio)|lavoraci|lavorarci) in (?:background|secondo piano|sottofondo)',
      "come (?:un'|un |una )?(?:attivita|compito|task) in (?:background|secondo piano|sottofondo)",
    ),
    negatedBefore: words('non|mai|senza|evita|eviti'),
    asksHow: words('come|perche|cosa succede'),
  },
  pt: {
    request: phrases(
      '(?:execut(?:e|a|ar)|faca|faz|fazer|rod(?:e|a|ar)|trat(?:e|a|ar)|inici(?:e|a|ar)|realiz(?:e|a|ar)|process(?:e|a|ar))(?:-[ao]| (?:isto|isso|aquilo))? como (?:uma )?tarefa',
      '(?:executa|faze|roda|trata|inicia|realiza|processa)-l[ao] como (?:uma )?tarefa',
      'trabalh(?:e|a|ar) (?:nisto|nisso|nele|nela) em segundo plano',
      'como (?:uma )?tarefa em segundo plano',
    ),
    negatedBefore: words('nao|nunca|jamais|sem|evite|evita'),
    asksHow: words('como|por que|porque|o que acontece'),
  },
  ru: {
    request: phrases(
      '(?:выполни(?:те|ть)?|сдела(?:й|йте|ть)|запусти(?:те|ть)?|обработа(?:й|йте|ть)|начни(?:те)?|начать)(?: (?:это|его|е[её]|их))? (?:как|в виде|в качестве) (?:фонов(?:ую|ой) )?задач[уи]',
      '(?:выполни(?:те|ть)?|сдела(?:й|йте|ть)|запусти(?:те|ть)?)(?: (?:это|его|е[её]|их))? фоновой задачей',
      '(?:по)?работа(?:й|йте|ть) над (?:этим|этой задачей) в (?:фоне|фоновом режиме)',
    ),
    negatedBefore: words('не|никогда|без|нельзя'),
    asksHow: words('как|почему|зачем|что будет|что произойд[её]т'),
  },
  ar: {
    request: phrases(
      'ب?(?:نفذ|نفذي|شغل|شغلي|ابدا|عالج|انجز|افعل|تنفيذ|تشغيل|معالجة|القيام)(?:ه|ها)?(?: ب?(?:هذا|هذه|ذلك)(?: (?:الامر|الطلب|العمل))?)? كمهم[ةه](?: (?:في الخلفي[ةه]|خلفي[ةه]))?',
      '(?:اعمل|اعملي|العمل|تعمل|اشتغل) عل[ىي] (?:هذا|هذه|ذلك)(?: (?:الامر|الطلب|العمل))? في الخلفي[ةه]',
      'كمهم[ةه] (?:في الخلفي[ةه]|خلفي[ةه])',
    ),
    negatedBefore: words('لا|لم|لن|دون|بدون|ليس|عدم'),
    asksHow: words('كيف|لماذا|ماذا يحدث|ماذا سيحدث'),
  },
  hi: {
    request: phrases(
      '(?:इसे|इसको|यह|ये|उसे)(?: एक)?(?: (?:बैकग्राउंड|बैकग्राउण्ड|पृष्ठभूमि))? (?:टास्क|कार्य|काम) (?:के रूप में|की तरह) (?:चलाओ|चलाएं|चलाएँ|चलाइए|चलाइये|चला|करो|करें|करिए|कीजिए|कर|शुरू)',
      '(?:इस पर|इसपर) (?:बैकग्राउंड|बैकग्राउण्ड|पृष्ठभूमि) में काम (?:करो|करें|करिए|कीजिए|कर)',
      '(?:बैकग्राउंड|बैकग्राउण्ड|पृष्ठभूमि) में (?:इस पर|इसपर) काम (?:करो|करें|करिए|कीजिए|कर)',
    ),
    negatedBefore: words('मत|नहीं|कभी नहीं|बिना'),
    negatedAfter: /^ (?:मत|नहीं|ना|न|रहा|रही|रहे|दिया)(?![\p{L}\p{M}])/u,
    asksHow: words('कैसे|क्यों'),
  },
  ja: {
    request: unspaced(
      `${JA_OBJECT}(?:を|は) ?(?:バックグラウンド(?:の)?)?タスクとして ?(?:(?:実行して|処理して|開始して|進めて|やって|行って|扱って|走らせて|動かして)${JA_REQUEST_END}|お願い)`,
      `バックグラウンド(?:の)?タスクとして ?(?:(?:実行して|処理して|開始して|進めて|やって)${JA_REQUEST_END}|お願い)`,
      `${JA_OBJECT}(?:を|に|について|は) ?バックグラウンドで ?(?:作業して|取り組んで|進めて|対応して|処理して|やって)${JA_REQUEST_END}`,
      `バックグラウンドで ?${JA_OBJECT}(?:を|に|について) ?(?:作業して|取り組んで|進めて|対応して|処理して|やって)${JA_REQUEST_END}`,
    ),
    asksHow: /どうやって|どのように|どうすれば|なぜ/u,
  },
  ko: {
    request: unspaced(
      `${KO_OBJECT} ?(?:백그라운드 ?)?(?:작업|태스크)으?로 ?(?:(?:실행|처리|진행|시작|수행)해|돌려)${KO_REQUEST_END}`,
      `백그라운드 ?(?:작업|태스크)으?로 ?(?:(?:실행|처리|진행|시작|수행)해|돌려)${KO_REQUEST_END}`,
      `(?:${KO_OBJECT}|이 작업을?) ?백그라운드(?:에서|로) ?(?:작업|처리|진행|수행)해${KO_REQUEST_END}`,
      `백그라운드(?:에서|로) ?(?:${KO_OBJECT}|이 작업을?) ?(?:작업|처리|진행|수행)해${KO_REQUEST_END}`,
    ),
    negatedBefore: /절대/u,
    asksHow: /어떻게|왜/u,
  },
  zh: {
    request: unspaced(
      `(?:把|将|將)${ZH_OBJECT}(?:作为|作為|当作|當作|当成|當成|以)(?:一个|一個|一项|一項)?(?:后台|後台|背景)?(?:任务|任務)(?:的方式|的形式)?(?:来|來|去)?(?:运行|運行|执行|執行|处理|處理|启动|啟動|做)`,
      `(?:把|将|將)${ZH_OBJECT}(?:放到|放在)(?:后台|後台|背景)(?:处理|處理|执行|執行|运行|運行|做)`,
      `在(?:后台|後台|背景中?)(?:继续|繼續)?(?:处理|處理|执行|執行|进行|進行|做)${ZH_OBJECT}`,
    ),
    negatedBefore:
      /不要|不用|不必|不需要|不想|不能|无需|無需|請勿|请勿|(?<![分特区區个個级級])[别別]/u,
    negatedAfter: /^(?:会|會|的|时|時|了|过|過|是)/u,
    asksHow: /怎么|怎麼|怎样|怎樣|如何|为什么|為什麼|为何|為何/u,
  },
};

const LEAD_WINDOW_CHARS = 200;
const SENTENCE_BOUNDARY = /[.!?\n。！？؟।¿]/u;
const CLAUSE_BOUNDARY = /[.!?\n。！？؟।¿,;:，；：、،؛]/u;

/**
 * One spelling per request: lowercase, one kind of apostrophe, single spaces,
 * Latin letters without accents, Arabic letters without vowel marks and hamza.
 */
function normalizeRequestText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/([a-z])[\u0300-\u036f]+/g, '$1')
    .normalize('NFKC')
    .replace(/\u0640|[\u064b-\u0652]/g, '')
    .replace(/[\u0622\u0623\u0625]/g, '\u0627')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[^\S\n]+/g, ' ');
}

function afterLastBoundary(lead: string, boundary: RegExp): string {
  for (let at = lead.length - 1; at >= 0; at -= 1) {
    if (boundary.test(lead[at]!)) return lead.slice(at + 1);
  }
  return lead;
}

function asksInLanguage(text: string, language: TaskRequestLanguage): boolean {
  for (const match of text.matchAll(language.request)) {
    const lead = text.slice(Math.max(0, match.index - LEAD_WINDOW_CHARS), match.index);
    const end = match.index + match[0].length;
    if (language.negatedBefore?.test(afterLastBoundary(lead, CLAUSE_BOUNDARY))) continue;
    if (language.negatedAfter?.test(text.slice(end, end + LEAD_WINDOW_CHARS))) continue;
    if (language.asksHow.test(afterLastBoundary(lead, SENTENCE_BOUNDARY))) continue;
    return true;
  }
  return false;
}

export function requestsTask(message: string): boolean {
  const text = normalizeRequestText(message);
  return Object.values(TASK_REQUEST_LANGUAGES).some((language) => asksInLanguage(text, language));
}
