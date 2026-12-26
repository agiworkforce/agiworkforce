/** The replies written by us, sent when no model wrote one or its reply may not be shown. */
export const COPY = Object.freeze({
  greeting:
    "Hi. Tell me what you need help with: your account, billing, a feature, or something that isn't working. What is it about?",
  thanks: "You're welcome. If anything else comes up, write here.",
  subjectDropped: "Okay, I won't go any further with that. If you need anything else, write here.",
  whichPaymentUnclear:
    "I still can't tell which payment you mean, and I can request a refund for one payment at a time. Reply with its date or its amount, or a person on the support team can help you with it.",
  humanHandover:
    "I've asked the support team to take over this conversation. A specialist will reply here, and the case status shows where it stands.",
  signInForAccount:
    'To look into your payments or your plan I need you signed in, so I can check the account the conversation belongs to. Sign in and ask again here, or ask for a person and leave an email address they can reply to.',
  accountUnchecked:
    "I couldn't check your account just now, so I won't guess about your charges or your plan. A person on the support team can look into it.",
  noSource:
    "I couldn't find a reliable answer to this in the help articles or your account, so I'm not going to guess. A person on the support team can help.",
  withheld:
    "I drafted an answer but couldn't tie everything in it to a verified source, so I'm not showing it. A person on the support team can help.",
  unavailable:
    "I can't answer right now. A person on the support team can help, or you can try again in a moment.",
  limitReached:
    'The assistant has reached its limit for now. The help articles are still open, and a person on the support team can help.',
  invalid: "I couldn't read that message. Try rephrasing it, or ask for a person.",
  featureNotFound:
    "The help articles don't describe that feature, so as far as they show, the product doesn't offer it. If you saw it somewhere in the product, tell me where, and a person on the support team can check.",
});
