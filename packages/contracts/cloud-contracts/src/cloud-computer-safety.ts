import { z } from 'zod';

/**
 * What a step on an agent's cloud computer does, as the server reads it from
 * the page in front before the step runs (`apps/web/lib/device-steps/
 * cloud-host-safety.ts`). The class decides what happens to the step; the
 * page's own words never do.
 *
 * - `browse`: screenshots, waits, scrolling, opening an allowed address.
 * - `interact`: an ordinary click or keystroke that submits nothing.
 * - `submit`: sending a form (personal data, a sign-up, a message box).
 * - `send`: sending, posting, publishing or sharing.
 * - `purchase`: paying, buying, ordering, subscribing.
 * - `account_change`: creating or deleting an account, changing a setting or
 *   password, accepting terms.
 * - `credential`: a password or one-time code field, or a form holding one.
 * - `payment_details`: a card number or card field.
 * - `captcha`: a CAPTCHA on the page.
 * - `unreadable`: the page could not be read, or the target sits in a frame
 *   the probe cannot see into.
 */
export const CLOUD_COMPUTER_ACTION_CLASSES = [
  'browse',
  'interact',
  'submit',
  'send',
  'purchase',
  'account_change',
  'credential',
  'payment_details',
  'captcha',
  'unreadable',
] as const;

export type CloudComputerActionClass = (typeof CLOUD_COMPUTER_ACTION_CLASSES)[number];

/**
 * What happens to a step, mildest first: `act` runs it, `ask` puts the
 * approval card in front of the person (an unattended run pauses, or stops
 * when it cannot pause), `take_over` hands the computer to the person and
 * never runs the step, `never` refuses it.
 */
export const CLOUD_COMPUTER_DISPOSITIONS = ['act', 'ask', 'take_over', 'never'] as const;

export type CloudComputerDisposition = (typeof CLOUD_COMPUTER_DISPOSITIONS)[number];

/** What each class does when the person has set no rule. */
export const CLOUD_COMPUTER_DEFAULT_DISPOSITIONS: Readonly<
  Record<CloudComputerActionClass, CloudComputerDisposition>
> = Object.freeze({
  browse: 'act',
  interact: 'act',
  submit: 'ask',
  send: 'ask',
  purchase: 'ask',
  account_change: 'ask',
  credential: 'take_over',
  payment_details: 'take_over',
  captcha: 'take_over',
  unreadable: 'ask',
});

/** The classes the person may set a rule for, and what a rule may say. */
export const CLOUD_COMPUTER_RULE_CLASSES = [
  'interact',
  'submit',
  'send',
  'purchase',
  'account_change',
] as const satisfies readonly CloudComputerActionClass[];

export type CloudComputerRuleClass = (typeof CLOUD_COMPUTER_RULE_CLASSES)[number];

export const CloudComputerRuleSchema = z.enum(['ask', 'take_over', 'never']);
export type CloudComputerRule = z.infer<typeof CloudComputerRuleSchema>;

/**
 * The person's rules for one agent's computer, such as `{ purchase: 'never' }`.
 * A rule only tightens: the step gets the stricter of the rule and the
 * default, so no rule can make a step run that would otherwise ask.
 */
export const CloudComputerRulesSchema = z
  .object({
    interact: CloudComputerRuleSchema.optional(),
    submit: CloudComputerRuleSchema.optional(),
    send: CloudComputerRuleSchema.optional(),
    purchase: CloudComputerRuleSchema.optional(),
    account_change: CloudComputerRuleSchema.optional(),
  })
  .strict();

export type CloudComputerRules = z.infer<typeof CloudComputerRulesSchema>;

export const CloudComputerRulesResponseSchema = z.object({ rules: CloudComputerRulesSchema });

export function strictestCloudComputerDisposition(
  ...dispositions: readonly CloudComputerDisposition[]
): CloudComputerDisposition {
  let index = 0;
  for (const disposition of dispositions) {
    index = Math.max(index, CLOUD_COMPUTER_DISPOSITIONS.indexOf(disposition));
  }
  return CLOUD_COMPUTER_DISPOSITIONS[index]!;
}

/**
 * The disposition of one class under the person's rules and the turn's
 * approval level. At Ask every time, browsing and ordinary input ask too;
 * reading the screen still runs. No input here can loosen a default.
 */
export function cloudComputerDisposition(
  actionClass: CloudComputerActionClass,
  options: { rules?: CloudComputerRules | null; askEveryTime?: boolean },
): CloudComputerDisposition {
  const rule = (CLOUD_COMPUTER_RULE_CLASSES as readonly string[]).includes(actionClass)
    ? options.rules?.[actionClass as CloudComputerRuleClass]
    : undefined;
  return strictestCloudComputerDisposition(
    CLOUD_COMPUTER_DEFAULT_DISPOSITIONS[actionClass],
    rule ?? 'act',
    options.askEveryTime === true && actionClass !== 'browse' ? 'ask' : 'act',
  );
}

/**
 * Credentials the person types into the agent's computer through AGI's page,
 * straight into the focused field, so the model never sees them. `origin` is
 * the page origin the person was shown; the server refuses if the focused
 * field is no longer a credential field on that origin.
 */
export const CLOUD_COMPUTER_CREDENTIAL_MAX_LENGTH = 512;

export const CloudComputerCredentialRequestSchema = z
  .object({
    origin: z.string().url().max(2_000),
    value: z
      .string()
      .min(1)
      .max(CLOUD_COMPUTER_CREDENTIAL_MAX_LENGTH)
      .refine((value) => !/[\r\n]/.test(value), 'A credential is one line.'),
  })
  .strict();

export type CloudComputerCredentialRequest = z.infer<typeof CloudComputerCredentialRequestSchema>;

/** What the credential form shows before the person types: the field it will fill. */
export const CloudComputerCredentialTargetSchema = z.object({
  ready: z.boolean(),
  origin: z.string().nullable(),
  field: z.enum(['password', 'one_time_code', 'username']).nullable(),
  /** Why the form cannot be used now, in words for the person. */
  reason: z.string().nullable(),
});

export type CloudComputerCredentialTarget = z.infer<typeof CloudComputerCredentialTargetSchema>;
