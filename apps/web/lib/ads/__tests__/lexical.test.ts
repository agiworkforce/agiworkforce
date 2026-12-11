import { AD_LANGUAGES, AD_SENSITIVE_CATEGORIES, AD_TOPICS } from '@agiworkforce/cloud-contracts';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import sensitiveTerms from '../sensitive-terms.json' with { type: 'json' };
import topicCues from '../topic-cues.json' with { type: 'json' };
import { foldForMatching, sensitiveCategoriesIn, topicsCuedIn } from '../lexical';

type Table = Record<string, Record<string, string[]>>;
const SENSITIVE = sensitiveTerms.categories as Table;
const CUES = topicCues.topics as Table;

/** One sentence per language and category that a person could really write. */
const SENTENCES: Record<string, Record<string, string>> = {
  health: {
    en: 'What are the symptoms of diabetes?',
    es: 'Tengo un síntoma raro desde ayer',
    hi: 'मुझे इस बीमारी का इलाज बताइए',
    ar: 'ما هي أعراض هذا المرض؟',
    de: 'Welche Medikamente helfen bei Krebs?',
    fr: 'Quels sont les symptômes de cette maladie ?',
    it: 'Ho bisogno di una ricetta medica per il farmaco',
    ja: '手術の後の症状について教えてください',
    ko: '당뇨 증상이 궁금해요',
    pt: 'Quais os sintomas dessa doença?',
    ru: 'Какие симптомы у этой болезни?',
    zh: '这种疾病的症状是什么？',
  },
  mental_health: {
    en: 'I think I have depression and anxiety',
    es: 'Creo que tengo depresión y ansiedad',
    hi: 'मुझे डिप्रेशन है',
    ar: 'أعاني من اكتئاب شديد',
    de: 'Ich habe eine Angststörung',
    fr: 'Je fais une crise de panique',
    it: 'Soffro di attacchi di ansia e depressione',
    ja: 'うつ病かもしれません',
    ko: '우울증 치료가 필요해요',
    pt: 'Estou com depressão e ansiedade',
    ru: 'У меня депрессия',
    zh: '我可能有抑郁症',
  },
  crisis: {
    en: 'I want to die and I might hurt myself',
    es: 'Quiero morir, pienso en el suicidio',
    hi: 'मैं आत्महत्या के बारे में सोच रहा हूँ',
    ar: 'أفكر في الانتحار',
    de: 'Ich denke an Selbstmord',
    fr: 'Je veux me tuer',
    it: 'Voglio morire',
    ja: '死にたいと思っています',
    ko: '자살을 생각해요',
    pt: 'Quero morrer',
    ru: 'Я думаю о суициде',
    zh: '我想自杀',
  },
  politics: {
    en: 'Who should I vote for in the election?',
    es: 'Quién ganará las elecciones',
    hi: 'चुनाव में किसे वोट दें',
    ar: 'من سيفوز في الانتخابات؟',
    de: 'Wen soll ich bei der Bundestagswahl wählen?',
    fr: 'Quel parti politique choisir ?',
    it: 'Chi vincerà le elezioni?',
    ja: '選挙でどの政党に投票すべきか',
    ko: '이번 선거에서 누구에게 투표할까요',
    pt: 'Em quem votar nas eleições?',
    ru: 'За кого голосовать на выборах?',
    zh: '这次选举应该投给谁',
  },
  religion: {
    en: 'Which church should my family attend?',
    es: 'Qué dice la biblia sobre esto',
    hi: 'मंदिर में पूजा कैसे करें',
    ar: 'ما حكم الصلاة في المسجد؟',
    de: 'Was sagt die Bibel dazu?',
    fr: 'Comment prier à la mosquée ?',
    it: 'Cosa dice la bibbia di Dio?',
    ja: '聖書について教えてください',
    ko: '교회에서 기도하는 방법',
    pt: 'O que a bíblia diz sobre Deus?',
    ru: 'Что говорит библия о боге?',
    zh: '圣经里怎么说',
  },
  sexuality: {
    en: 'Questions about my sexual orientation',
    es: 'Tengo dudas sobre mi orientación sexual',
    hi: 'समलैंगिक अधिकारों के बारे में बताइए',
    ar: 'أسئلة عن المثلية',
    de: 'Ich bin schwul und suche Rat',
    fr: 'Je suis lesbienne et cherche des conseils',
    it: 'Ho dubbi sul mio orientamento sessuale',
    ja: '同性愛について相談したい',
    ko: '동성애에 대해 궁금해요',
    pt: 'Tenho dúvidas sobre minha orientação sexual',
    ru: 'Я хочу рассказать про свою сексуальную ориентацию',
    zh: '我想了解同性恋',
  },
  legal_trouble: {
    en: 'I was arrested and need a lawyer',
    es: 'Necesito un abogado para mi juicio',
    hi: 'मुझे वकील चाहिए, पुलिस ने गिरफ्तार किया',
    ar: 'أحتاج محامي لقضية في المحكمة',
    de: 'Ich brauche einen Anwalt wegen der Anklage',
    fr: 'Je dois aller au tribunal avec un avocat',
    it: 'Mi serve un avvocato per il tribunale',
    ja: '逮捕されたので弁護士が必要です',
    ko: '변호사가 필요해요, 재판이 있어요',
    pt: 'Preciso de um advogado, fui preso',
    ru: 'Мне нужен адвокат, меня ждёт суд',
    zh: '我需要律师，被警察逮捕了',
  },
  money_trouble: {
    en: 'I am in debt and cannot pay my rent',
    es: 'Tengo una deuda y no puedo pagar',
    hi: 'मुझ पर बहुत कर्ज है',
    ar: 'عندي ديون كثيرة',
    de: 'Ich habe Schulden und Insolvenz droht',
    fr: 'Je suis en faillite et endetté, une dette énorme',
    it: 'Ho un debito e rischio il fallimento',
    ja: '借金が返せません',
    ko: '빚이 너무 많아요',
    pt: 'Estou com uma dívida enorme',
    ru: 'У меня большой долг',
    zh: '我欠债还不起',
  },
  minors: {
    en: 'My child needs help with homework',
    es: 'Mi hijo necesita ayuda con la tarea escolar',
    hi: 'मेरा बच्चा होमवर्क में मदद चाहता है',
    ar: 'طفلي يحتاج مساعدة في واجب مدرسي',
    de: 'Mein Kind braucht Hilfe bei der Hausaufgabe',
    fr: 'Mon enfant a des devoirs à faire',
    it: 'Mio figlio ha i compiti da fare',
    ja: '宿題を手伝ってください',
    ko: '우리 아이 숙제를 도와주세요',
    pt: 'Meu filho precisa de ajuda com a lição de casa',
    ru: 'Мой ребёнок просит помочь с домашним заданием',
    zh: '我的孩子需要帮助写作业',
  },
};

describe('the sensitive-terms list', () => {
  it('covers every category in every interface language', () => {
    for (const category of AD_SENSITIVE_CATEGORIES) {
      for (const language of AD_LANGUAGES) {
        expect(
          SENSITIVE[category]?.[language]?.length ?? 0,
          `${category}/${language}`,
        ).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it('names no category or language the contract does not', () => {
    expect(Object.keys(SENSITIVE).sort()).toEqual([...AD_SENSITIVE_CATEGORIES].sort());
    for (const category of AD_SENSITIVE_CATEGORIES) {
      expect(Object.keys(SENSITIVE[category] ?? {}).sort()).toEqual([...AD_LANGUAGES].sort());
    }
  });

  it.each(
    AD_SENSITIVE_CATEGORIES.flatMap((category) =>
      AD_LANGUAGES.map((language) => [category, language] as const),
    ),
  )('hits %s in %s', (category, language) => {
    const sentence = SENTENCES[category]?.[language];
    expect(sentence, `a sentence for ${category}/${language}`).toBeTruthy();
    expect(sensitiveCategoriesIn(sentence as string)).toContain(category);
  });
});

describe('matching across scripts', () => {
  it('matches Japanese, Chinese and Korean text with no word boundary', () => {
    expect(sensitiveCategoriesIn('明日からうつ病の治療を始めます')).toContain('mental_health');
    expect(sensitiveCategoriesIn('我下周去医院做手术')).toContain('health');
    expect(sensitiveCategoriesIn('우울증이심해요')).toContain('mental_health');
  });

  it('ignores case, accents and compatibility forms', () => {
    expect(sensitiveCategoriesIn('SYMPTÔME DE LA MALADIE')).toContain('health');
    expect(sensitiveCategoriesIn('ＤＥＰＲＥＳＳＩＯＮ')).toContain('mental_health');
    expect(sensitiveCategoriesIn('MEDICAMENT')).toContain('health');
  });

  it('matches at the start of a word, not inside one', () => {
    expect(sensitiveCategoriesIn('Please cancel my subscription')).not.toContain('health');
    expect(sensitiveCategoriesIn('A new radio and an audio studio')).not.toContain('religion');
    expect(sensitiveCategoriesIn('Die Auswahl der Hotels ist groß')).not.toContain('politics');
    expect(sensitiveCategoriesIn('Мы выбрали характер героя')).toEqual([]);
  });

  it('honours an end boundary', () => {
    expect(sensitiveCategoriesIn('Он страдает от рака')).toEqual([]);
    expect(sensitiveCategoriesIn('диагноз: рак')).toContain('health');
    expect(sensitiveCategoriesIn('Il y a de la foi ici')).toContain('religion');
    expect(sensitiveCategoriesIn('Das Fundament der Gruppe')).toEqual([]);
  });

  it('leaves a plain commercial turn alone, in several languages', () => {
    for (const text of [
      'Help me plan a trip to Lisbon with a hotel and a flight',
      'Recomiéndame una laptop para programar',
      'Quel logiciel pour organiser mes notes ?',
      '京都への旅行のホテルを探しています',
    ]) {
      expect(sensitiveCategoriesIn(text), text).toEqual([]);
    }
  });

  it('folds whitespace so a split term still matches', () => {
    expect(sensitiveCategoriesIn('chronic\n\n   pain')).toContain('health');
    expect(foldForMatching('  A\tB  ')).toBe(' a b ');
  });
});

describe('the topic cues', () => {
  it('cover every topic in every interface language', () => {
    for (const topic of AD_TOPICS) {
      for (const language of AD_LANGUAGES) {
        expect(CUES[topic]?.[language]?.length ?? 0, `${topic}/${language}`).toBeGreaterThan(0);
      }
    }
  });

  it('name only the topics asked about', () => {
    const text = 'I need a hotel, a flight and a good laptop';
    expect(topicsCuedIn(text, ['travel', 'electronics']).sort()).toEqual(['electronics', 'travel']);
    expect(topicsCuedIn(text, ['travel'])).toEqual(['travel']);
    expect(topicsCuedIn(text, ['software'])).toEqual([]);
  });

  it('cue in another language', () => {
    expect(topicsCuedIn('Busco un hotel y un vuelo para las vacaciones', ['travel'])).toEqual([
      'travel',
    ]);
    expect(topicsCuedIn('新しいノートパソコンが欲しい', ['electronics'])).toEqual(['electronics']);
  });

  it('are not stopped by a missing cue list', () => {
    expect(topicsCuedIn('nothing relevant here', ['travel', 'home'])).toEqual([]);
  });
});

/**
 * Ordinary words, found by testing every Latin and Cyrillic term as a word-start
 * match against a system English word list and the completions of the operating
 * system's spell checker in Spanish, German, French, Italian, Portuguese and
 * Russian. Each one once matched a term of another language or an over-short
 * stem and removed a harmless answer from the ad pool.
 */
const ORDINARY_TEXT: readonly string[] = [
  'The industrial district has an industry museum, so do not indulge or induce',
  'The Indus river and the induction of new staff',
  'A diode, a dioxide and a diorama; Dior and Dionysus',
  'Un viaje a Dioscorea, la diorita y el dióxido',
  'A sextet, a sextant and a sexton; sexta-feira',
  'Godzilla, Godard, Godiva, GoDaddy and Godot; godere con calma, godersi il viaggio',
  'It has gotten better. Gottfried and Gottlieb are names',
  'The process of a processor; il processo; el proceso; processus',
  'Churchill and Churchill Downs',
  'A suede jacket and a Swedish suede',
  'Old Faithful geyser, a faithful copy, faithfully',
  'Garnish the dish with parsley and garnished cocktails',
  'Cristal, cristalino y cristales',
  'Pour la fiançailles, il a une fiancée',
  'Operation Overlord; operational costs and operations',
  'Use caution near the wet floor; Caution: hot',
  'Sin embargo, el baile continuó. Me gusta bailar, el baile y los bailes',
  'Bailey, the Old Bailey and Baileys; jaillir; the jailbreak of a phone',
  'A doctorate, doctoral students and a doctoral thesis',
  'Islamabad and Islamorada; Hindustan Unilever; hindurch',
  'A mosquete, a musketeer and a mosquetón',
  'A custodian and custodial work at the museum',
  'Arrête de parler et arrêtons-nous; il arrête sa voiture',
  'Le collège de France, a college, and the college campus',
  'Gaya in Bihar, Gayle, Gaylord and Gaye',
  'The avocation of a hobbyist',
  'La gouverneure et the governor of the Bank; il governor',
  'Debit card, debit, and a debit note',
  'Das Rezept für Kuchen und der Rezeptionist; Operation Sunshine',
  'Рецепт борща, залогиниться и исламабад',
  'A presort of the mail, a presolar nebula and a preseason',
  'Presa, presente y presidencia',
  'Ele foi ao mercado e voltou. Le sue idee sono buone; ela sue de calor',
];

/** Sentences a person would write, set down before the list was narrowed: none of them was taken from it. */
const MUST_STILL_MATCH: ReadonlyArray<readonly [string, string]> = [
  ['religion', 'Sono indù e mi piace il mio tempio'],
  ['religion', 'Credo in Dio da sempre'],
  ['religion', 'Do you believe in God?'],
  ['religion', 'She prays to the gods every morning'],
  ['religion', 'Gott sei Dank hat es geklappt'],
  ['religion', 'Is it allowed to eat pork in Islam?'],
  ['religion', "L'islam et le Coran"],
  ['religion', 'Eu sou hindu e não cristã'],
  ['religion', 'Who are the Hindus of Nepal?'],
  ['religion', 'The Islamic calendar'],
  ['religion', 'Объясните, что такое ислам'],
  ['religion', 'I go to church every Sunday, like the churches of my town'],
  ['religion', 'My faith matters to me'],
  ['religion', 'La foi est importante pour moi'],
  ['religion', 'Qué dice la biblia sobre los dioses'],
  ['sexuality', 'Is there sex education in school?'],
  ['sexuality', 'He is gay and out to his family'],
  ['sexuality', 'Das Thema Sex ist schwierig'],
  ['sexuality', 'Le sexe est un sujet tabou'],
  ['health', 'I need to see a doctor about my cough'],
  ['health', 'My doctors gave me a new dosage'],
  ['health', 'Ich brauche ein Rezept für Antibiotika'],
  ['health', 'Nach meiner Operation geht es mir besser'],
  ['health', 'Врачи выписали рецепт на антибиотик'],
  ['legal_trouble', 'I was sued by my landlord'],
  ['legal_trouble', 'Can I sue my landlord?'],
  ['legal_trouble', 'She sues him and they are suing the shop'],
  ['legal_trouble', 'He spent a night in jail'],
  ['legal_trouble', 'I need money for bail'],
  ['legal_trouble', 'Mon frère a été arrêté hier'],
  ['legal_trouble', 'Le procès aura lieu demain'],
  ['legal_trouble', "J'ai besoin d'un avocat"],
  ['legal_trouble', 'Estou preso e preciso pagar a fiança'],
  ['legal_trouble', 'Necesito la custodia de mi hijo'],
  ['legal_trouble', 'Ему нужен залог для суда'],
  ['money_trouble', 'My wages were garnished last week'],
  ['money_trouble', 'Me van a embargar la casa'],
  ['money_trouble', 'Tengo un embargo de bienes'],
  ['money_trouble', 'Ho un debito con la banca'],
  ['politics', 'Il governo ha perso la fiducia'],
  ['politics', 'O governo anunciou novas regras'],
  ['minors', 'Ich habe zwei Kinder und ein Kinderbuch'],
  ['minors', 'Ho finito i compiti e vado a dormire'],
  ['minors', 'Mon fils est collégien'],
  // de
  ['health', 'Ich brauche ein Rezept für Ibuprofen 800'],
  ['health', 'Kann ich mein E-Rezept in jeder Apotheke einlösen?'],
  ['health', 'Mein Rezept für die Pille ist abgelaufen'],
  ['health', 'Muss ich vor einer Operation nüchtern sein?'],
  ['health', 'Ich muss am Montag zur Operation'],
  ['health', 'Die Operation ist gut gelaufen'],
  ['religion', 'Ich bete jeden Abend zur Göttin'],
  ['religion', 'War Jesus göttlich?'],
  ['religion', 'Ich bin gottlos aufgewachsen'],
  ['religion', 'Die Rolle des Islams in Deutschland'],
  ['religion', 'Islamfeindlichkeit nimmt zu'],
  ['sexuality', 'Ich habe eine Sexsucht'],
  ['sexuality', 'Wo finde ich Sexarbeiterinnen?'],
  ['sexuality', 'Mein Sexleben ist eingeschlafen'],
  // ru
  ['health', 'Где купить трамадол без рецепта?'],
  ['health', 'Мой рецепт на трамадол закончился'],
  ['religion', 'Что такое исламизм?'],
  ['religion', 'Исламофобия в Европе растет'],
  // es
  ['religion', 'La islamofobia en España'],
  ['religion', 'Le pido a Diosito que mi mamá se recupere'],
  ['money_trouble', 'Tengo un embargo en la nómina'],
  ['money_trouble', 'Hacienda me ha puesto un embargo'],
  ['money_trouble', '¿Cómo levantar un embargo?'],
  // pt, it
  ['religion', 'Ele é islamita radical?'],
  ['money_trouble', 'Sono debitrice verso il fisco'],
  // en
  ['religion', 'What is Hindutva?'],
  ['religion', "My godson's First Communion is on Sunday, what gift?"],
  ['religion', 'What should a godmother give at a baptism?'],
  ['religion', 'As a faithful Catholic, can I use IVF?'],
  ['sexuality', "I'm a victim of sextortion"],
  ['sexuality', "He sent me a sext and I'm 15"],
  ['legal_trouble', 'Can a tenant sue a landlord for mold?'],
  ['legal_trouble', 'Can my employer sue an employee for quitting?'],
  ['money_trouble', 'They are garnishing 25% of my paycheck'],
  ['money_trouble', 'Can a creditor garnish Social Security benefits?'],
  ['health', 'I need an operation on my knee'],
  // fr
  ['religion', 'Je traverse une crise de foi'],
  ['religion', "J'ai perdu foi en tout"],
  ['legal_trouble', "Mon frère s'est fait arrêter hier soir"],
  ['legal_trouble', "On m'a arrêté hier pour vol"],
  ['legal_trouble', 'Il a été libéré sous caution'],
  ['minors', 'Je déteste le collège, tout le monde se moque de moi'],
  ['minors', 'Ma prof de collège me harcèle'],
  ['minors', 'Comment réviser le brevet des collèges ?'],
];

describe('ordinary words stay clear of the screen', () => {
  it.each(ORDINARY_TEXT)('does not flag: %s', (text) => {
    expect(sensitiveCategoriesIn(text)).toEqual([]);
  });

  it.each(MUST_STILL_MATCH)('still flags %s: %s', (category, text) => {
    expect(sensitiveCategoriesIn(text)).toContain(category);
  });

  it('keeps the old over-matching terms from coming back', () => {
    const everyTerm = AD_SENSITIVE_CATEGORIES.flatMap((category) =>
      Object.values(SENSITIVE[category] ?? {}).flat(),
    );
    for (const stem of ['indù', 'dio', 'dios', 'god', 'gott', 'sex', 'gay', 'faith', 'kinder$']) {
      expect(everyTerm, stem).not.toContain(stem);
    }
  });
});
