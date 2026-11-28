export const PLAN_MIN_STEPS = 3;
export const PLAN_MAX_STEPS = 6;
export const PLAN_MAX_QUESTIONS = 3;

const ASK_RULE =
  ` "questions" holds at most ${PLAN_MAX_QUESTIONS} questions for the person. Ask when the best` +
  ' answer turns on a fact only the person has and the request does not give: where they are or' +
  ' travel from and to, their dates, their budget, the specific product, organisation or person' +
  ' they mean, or a constraint or need of theirs that decides the answer. Planning a generic' +
  ' version instead leaves them with an answer that is not about them, so ask. Do not ask when' +
  ' the question is general and the answer is the same for anyone (how something works, what' +
  ' the evidence says, how options compare in general), or when the request already gives those' +
  ' facts. For example "Which phone plan is cheapest for me" or "Find a good gym near me" need' +
  ' questions; "Compare the pricing models of the main cloud providers" needs none. Each question' +
  ' is an object with "header" (two or three words), "question" and "options", two to four short' +
  ' answers the person can pick; they can also type their own. Never ask about format, length,' +
  ' tone or depth. When you ask, still plan the steps that do not depend on the answers.';

const ANSWERED_RULE =
  ' The person has already answered your questions above; plan from those answers and leave' +
  ' "questions" empty.';

export function planningDirective(carriedQueries: readonly string[], mayAsk: boolean): string {
  const carried =
    carriedQueries.length > 0
      ? `\n\nA previous attempt already completed these searches, do NOT repeat them:\n${carriedQueries
          .map((query) => `- ${query}`)
          .join('\n')}`
      : '';
  return (
    'Planning phase: before searching, plan the web searches you will run to answer the request.' +
    ' Reply with ONLY a JSON object. "title" is a short title for the research, at most eight' +
    ` words. "plan" holds ${PLAN_MIN_STEPS}-${PLAN_MAX_STEPS} steps covering distinct angles of the` +
    ' question. Each step is an object: "step" says in plain words what you will do, as a person' +
    ' would read it (for example "Compare public transit routes, times and fares for the trip"),' +
    ' and "search" is the web search that does it, preferring primary sources such as studies,' +
    ' official statistics and the original reports. Never put a placeholder such as [city] or' +
    ' <destination> in a step or a search: a fact only the person knows is a question, not a step.' +
    (mayAsk ? ASK_RULE : ANSWERED_RULE) +
    ' Example: {"title": "Short title", "plan": [{"step": "What you will do", "search": "the' +
    ' search"}], "questions": []}. No prose, no markdown fences, no explanation. Do not search yet.' +
    carried
  );
}

export function placeholderDirective(placeholders: readonly string[]): string {
  return (
    `Your plan used placeholders for facts only the person knows: ${placeholders.join(', ')}.` +
    ' Ask for each of them in "questions", as a question with two to four choices, and plan only' +
    ' the steps you can run without them. Reply with the same JSON object and nothing else.'
  );
}
