import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { detectWorkTask } from '../work-task';
import { TASK_REQUEST_LANGUAGES } from '../work-task-requests';

const LOCALES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../ui/i18n/locales',
);

const REQUESTS_BY_LANGUAGE: Record<
  string,
  { asks: string[]; refuses: string[]; mentions: string[] }
> = {
  en: {
    asks: [
      'Run this as a task: gather the Q3 sales numbers',
      'Can you do it as a background task?',
      'Please work on this in the background.',
      "Don't run this as a task yet. First read it. Now run this as a task.",
    ],
    refuses: ["Don't run this as a task, just answer", 'Never work on this in the background'],
    mentions: ['How do I run this as a task in Windows Task Scheduler?', 'This task is hard'],
  },
  es: {
    asks: [
      'Ejecuta esto como una tarea: reúne las ventas del trimestre',
      '¿Puedes hacerlo como tarea en segundo plano?',
      'Trabaja en esto en segundo plano y avísame al terminar',
      'Ejecútalo como tarea',
    ],
    refuses: ['No ejecute esto como una tarea, solo responde', 'No quiero hacerlo como tarea'],
    mentions: [
      '¿Cómo puedo ejecutar esto como tarea en Windows?',
      'La tarea de matemáticas es difícil',
      '¿Qué es una tarea en segundo plano?',
    ],
  },
  fr: {
    asks: [
      'Exécute ceci comme une tâche : rassemble les ventes du trimestre',
      'Peux-tu le faire en tâche de fond ?',
      'Travaille là-dessus en arrière-plan',
      'Lance-le comme une tâche',
    ],
    refuses: [
      'Ne lance pas ça comme une tâche, réponds simplement',
      'N’exécute pas ceci comme une tâche',
      'Inutile de travailler dessus en arrière-plan',
    ],
    mentions: [
      'Comment lancer ça comme une tâche dans cron ?',
      'Qu’est-ce qu’une tâche planifiée ?',
    ],
  },
  de: {
    asks: [
      'Führe das als Aufgabe aus: sammle die Verkaufszahlen',
      'Kannst du das als Hintergrundaufgabe ausführen?',
      'Arbeite im Hintergrund daran und sag mir Bescheid',
      'Führen Sie dies bitte als Aufgabe aus',
    ],
    refuses: [
      'Führe das nicht als Aufgabe aus, antworte einfach',
      'Du sollst nicht im Hintergrund daran arbeiten',
    ],
    mentions: [
      'Wie kann ich das als Aufgabe ausführen?',
      'Was ist eine Hintergrundaufgabe in Celery?',
      'Das ist als Aufgabe zu schwer',
    ],
  },
  it: {
    asks: [
      'Esegui questo come attività: raccogli le vendite del trimestre',
      'Puoi farlo come attività in background?',
      'Lavora su questo in background',
      'Fallo come un’attività',
    ],
    refuses: ['Non eseguire questo come attività, rispondi e basta', 'Non lavorarci in background'],
    mentions: ['Come posso eseguire questo come attività?', 'Che cos’è un’attività pianificata?'],
  },
  pt: {
    asks: [
      'Execute isto como uma tarefa: reúna as vendas do trimestre',
      'Você pode fazer isso como tarefa em segundo plano?',
      'Trabalhe nisso em segundo plano',
      'Faça isso como uma tarefa',
    ],
    refuses: [
      'Não execute isto como uma tarefa, só responda',
      'Não trabalhe nisso em segundo plano',
    ],
    mentions: [
      'Como executar isto como tarefa no Windows?',
      'O que é uma tarefa em segundo plano?',
    ],
  },
  ru: {
    asks: [
      'Выполни это как задачу: собери продажи за квартал',
      'Можешь сделать это как фоновую задачу?',
      'Поработай над этим в фоне',
      'Запустите это фоновой задачей',
    ],
    refuses: [
      'Не надо сделать это как задачу, просто ответь',
      'Не работай над этим в фоновом режиме',
    ],
    mentions: ['Как выполнить это как задачу в cron?', 'Что такое фоновая задача?'],
  },
  ar: {
    asks: [
      'نفّذ هذا كمهمة: اجمع أرقام المبيعات',
      'هل يمكنك القيام بذلك كمهمة في الخلفية؟',
      'اعمل على هذا في الخلفية',
      'شغّله كمهمة',
    ],
    refuses: ['لا تقم بتنفيذ هذا كمهمة، أجب فقط', 'لا تعمل على هذا في الخلفية'],
    mentions: ['كيف يمكنني تشغيل هذا كمهمة في ويندوز؟', 'ما هي المهمة المجدولة؟'],
  },
  hi: {
    asks: [
      'इसे टास्क के रूप में चलाओ: तिमाही की बिक्री इकट्ठा करो',
      'क्या आप इसे बैकग्राउंड टास्क के रूप में कर सकते हैं?',
      'इस पर बैकग्राउंड में काम करें',
      'इसे एक कार्य के रूप में चला दो',
    ],
    refuses: ['इसे टास्क के रूप में मत चलाओ, बस जवाब दो', 'इस पर बैकग्राउंड में काम मत करो'],
    mentions: [
      'इसे टास्क के रूप में कैसे चलाएं?',
      'सर्वर इसे बैकग्राउंड टास्क के रूप में चला रहा है',
      'बैकग्राउंड टास्क क्या है?',
    ],
  },
  ja: {
    asks: [
      'これをタスクとして実行してください。四半期の売上を集めて',
      'これをバックグラウンドタスクとして処理してもらえますか？',
      'これをバックグラウンドで進めて、終わったら教えて',
      'これをタスクとしてお願いします',
    ],
    refuses: [
      'これをタスクとして実行しないで、答えだけください',
      'これをタスクとして実行してはいけません',
      'これをバックグラウンドで進めないでください',
    ],
    mentions: [
      'どうやってこれをタスクとして実行して結果を見ますか？',
      'サーバーはこれをタスクとして実行しています',
      'バックグラウンドタスクとは何ですか？',
    ],
  },
  ko: {
    asks: [
      '이걸 작업으로 실행해 줘: 분기 매출을 모아 줘',
      '이것을 백그라운드 작업으로 처리해 주세요',
      '백그라운드에서 이 작업을 진행해 줘',
      '이거 작업으로 돌려줘',
    ],
    refuses: ['이걸 작업으로 실행하지 마, 그냥 답해 줘', '이걸 작업으로 실행해 주지 마'],
    mentions: [
      '어떻게 이걸 작업으로 실행해?',
      '이걸 작업으로 실행해 본 적 있어?',
      '백그라운드 작업이 뭐야?',
    ],
  },
  zh: {
    asks: [
      '把这个作为任务运行：收集本季度的销售数据',
      '请将它作为后台任务执行',
      '在后台处理这个，完成后告诉我',
      '把這個作為任務執行',
    ],
    refuses: ['不要把这个作为任务运行，直接回答', '请别在后台处理这个', '不要把這個作為任務執行'],
    mentions: ['如何把这个作为任务运行？', '把这个作为任务运行的方法有哪些', '什么是后台任务？'],
  },
};

const STAYS_CHAT = [
  'What are autonomous agents?',
  'How do I use tools in LangChain?',
  'Use parallel agents to explain what a subagent is',
  'Make 3 separate images of a cat in a hat',
  'Write a poem about the sea',
  "What's the latest Python release?",
  'Make a CSV of fruits and prices: apple 1.20, banana 0.90, cherry 2.10',
  'Create a spreadsheet with my monthly budget: rent 1200, food 400.50',
  'Write 12 paragraphs about the history of Rome',
  'Explain end-to-end encryption in simple terms',
  'What is a background task in Celery?',
  "Don't run this as a task, just answer: what is 2 + 2?",
  'Summarize this article and list three takeaways',
  'Steps to bake bread: 1. mix the flour 2. knead the dough 3. bake for 40 minutes',
  '1. What is a report?\n2. What is a spreadsheet?\n3. What is a deck?',
  'How should I research competitors, compare their pricing and write a report?',
  'Write a story, create a title for it, and draft a short blurb for the back cover',
  'Fix this:\n```ts\nfunction a() { research(); compare(); write(); }\n```\nIt should build a report.',
  'hi',
  '',
];

const BECOMES_WORK: Array<[string, 'explicit_request' | 'multi_step_deliverable']> = [
  ['Run this as a task: gather the Q3 sales numbers from the files I shared', 'explicit_request'],
  ['Can you do it as a background task?', 'explicit_request'],
  ['Please work on this in the background and tell me when it is done', 'explicit_request'],
  [
    'Research the five biggest CRM vendors, compare their pricing and features, then build a spreadsheet and write a one-page summary report.',
    'multi_step_deliverable',
  ],
  [
    '1. Find the top 10 competitors in home solar\n2. Collect their pricing\n3. Compare their warranties\n4. Put it all in a spreadsheet',
    'multi_step_deliverable',
  ],
  [
    'Could you analyze the attached survey results, summarize the main complaints, and prepare a slide deck for Monday?',
    'multi_step_deliverable',
  ],
];

describe('detectWorkTask', () => {
  it.each(STAYS_CHAT)('keeps an ordinary chat as chat: %j', (message) => {
    expect(detectWorkTask(message)).toBeNull();
  });

  it.each(BECOMES_WORK)('treats a multi-step task as Work: %j', (message, reason) => {
    expect(detectWorkTask(message)).toBe(reason);
  });
});

describe('asking for a task in words', () => {
  it('covers every language the product ships', () => {
    const shipped = readdirSync(LOCALES_DIR).sort();
    expect(shipped.length).toBeGreaterThan(1);
    expect(Object.keys(TASK_REQUEST_LANGUAGES).sort()).toEqual(shipped);
    expect(Object.keys(REQUESTS_BY_LANGUAGE).sort()).toEqual(shipped);
  });

  describe.each(Object.entries(REQUESTS_BY_LANGUAGE))('%s', (_language, cases) => {
    it.each(cases.asks)('starts a task when asked: %s', (message) => {
      expect(detectWorkTask(message)).toBe('explicit_request');
    });

    it.each(cases.refuses)('stays in chat when told not to: %s', (message) => {
      expect(detectWorkTask(message)).toBeNull();
    });

    it.each(cases.mentions)('stays in chat when a task is only mentioned: %s', (message) => {
      expect(detectWorkTask(message)).toBeNull();
    });

    it('reads a very long message in linear time', () => {
      const [request, refusal] = [cases.asks[0]!, cases.refuses[0]!];
      const started = performance.now();
      detectWorkTask(`${refusal} `.repeat(5_000));
      detectWorkTask(`${request.slice(0, 8)}${' '.repeat(200_000)}`);
      detectWorkTask(`${request.slice(0, 4)} `.repeat(40_000));
      expect(performance.now() - started).toBeLessThan(4000);
    });
  });
});

describe('detectWorkTask on very long messages', () => {
  const task =
    'Research the market, compare the vendors and write the report in a spreadsheet, then prepare a deck.';

  it('still splits a long task into its steps', () => {
    expect(detectWorkTask(`${task}${' '.repeat(100_000)}`)).toBe('multi_step_deliverable');
    expect(detectWorkTask(`${task}  and  then  ${' '.repeat(50_000)}ship it`)).toBe(
      'multi_step_deliverable',
    );
  });

  it.each([
    ['spaces with no conjunction after them', `report ${'a'.repeat(5)}${' '.repeat(200_000)}x`],
    ['spaces before and after "and"', `report${' '.repeat(100_000)}and${' '.repeat(100_000)}x`],
    ['spaces before "then" glued to a word', `report${' '.repeat(100_000)}thenx`],
    ['spaces and newlines', `report${' \n'.repeat(100_000)}x`],
    ['many commas', `report${', '.repeat(100_000)}x`],
  ])('reads %s in linear time', (_name, message) => {
    const started = performance.now();
    detectWorkTask(`${task} ${message}`);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
