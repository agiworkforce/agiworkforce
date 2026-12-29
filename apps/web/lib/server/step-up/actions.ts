export interface StepUpActionSpec {
  /** How long a fresh reverification stays usable for this action. */
  readonly freshnessSeconds: number;
  /** Shown to the person being challenged, so the prompt names the consequence. */
  readonly consequence: string;
}

/**
 * The actions that demand a fresh reverification, with the second factor when
 * the account has one. A route names one of these; nothing else in the product
 * decides its own freshness window.
 */
export const STEP_UP_ACTIONS = {
  'organization.transfer_ownership': {
    freshnessSeconds: 300,
    consequence:
      'Ownership of this workspace moves to another member. You cannot take it back yourself.',
  },
  'organization.member_role_change': {
    freshnessSeconds: 300,
    consequence:
      'This member gains or loses administrative access to this workspace, including its members, billing and settings.',
  },
  'organization.admin_access_change': {
    freshnessSeconds: 300,
    consequence:
      'People who hold this role, group or mapping gain or lose administrative access to this workspace, including its members, billing and settings.',
  },
  'account.delete': {
    freshnessSeconds: 300,
    consequence: 'Your account and its content are scheduled for deletion.',
  },
  'two_factor.enable': {
    freshnessSeconds: 300,
    consequence: 'Every sign-in to your account also asks for a code from your authenticator app.',
  },
  'two_factor.disable': {
    freshnessSeconds: 300,
    consequence: 'Two-factor authentication is switched off for your account.',
  },
  'two_factor.regenerate_backup_codes': {
    freshnessSeconds: 300,
    consequence: 'Your existing backup codes stop working immediately.',
  },
  'identity.unlink': {
    freshnessSeconds: 300,
    consequence: 'That sign-in method can no longer reach this account.',
  },
  'email.change': {
    freshnessSeconds: 300,
    consequence: 'Password resets and security notices go to the new address.',
  },
  'password.change': {
    freshnessSeconds: 300,
    consequence:
      'Your account gets a new password, and every other device signed in to it is signed out.',
  },
  'api_credential.reveal': {
    freshnessSeconds: 120,
    consequence: 'The secret is shown in full and can be copied.',
  },
  'account_security.enroll': {
    freshnessSeconds: 300,
    consequence:
      'Every sign-in to your account will need one of your passkeys or security keys, and your other devices are signed out.',
  },
  'account_security.change': {
    freshnessSeconds: 300,
    consequence: 'The passkeys, security keys or recovery keys that can reach your account change.',
  },
  'session.revoke_all': {
    freshnessSeconds: 300,
    consequence: 'Every signed-in device is signed out, including this one.',
  },
  'security.compromise_resolve': {
    freshnessSeconds: 300,
    consequence:
      'The hold on your account is lifted and you are no longer asked to reset your password.',
  },
  'encryption_key.rotate': {
    freshnessSeconds: 300,
    consequence:
      'This workspace starts sealing new data under a new key version. The old version stays readable until a rewrap retires it.',
  },
  'encryption_key.replace': {
    freshnessSeconds: 300,
    consequence:
      'This workspace moves to a different key, and with it a different vendor and region. The previous version stays in the ring until a rewrap retires it.',
  },
  'encryption_key.revoke': {
    freshnessSeconds: 300,
    consequence:
      'Everything this workspace has sealed stops opening, including backups. Restoring the key in your own KMS is the only way back.',
  },
  'encryption_key.retire': {
    freshnessSeconds: 300,
    consequence:
      'The old key version is dropped for good. Anything still sealed under it could never be opened again, which is why this only runs after a rewrap has covered every store.',
  },
  'admin.usage_reset': {
    freshnessSeconds: 300,
    consequence:
      'Usage windows are reset for one account or for everyone, and the used amount cannot be restored.',
  },
  'admin.credit_grant': {
    freshnessSeconds: 300,
    consequence: 'Credits are added to an account at our cost and cannot be taken back.',
  },
  'admin.refund': {
    freshnessSeconds: 300,
    consequence: 'Money is returned to a customer and cannot be recalled.',
  },
  'admin.plan_or_pricing_access': {
    freshnessSeconds: 300,
    consequence: 'Who may upgrade, or what a plan offers an account, changes immediately.',
  },
  'admin.flag_change': {
    freshnessSeconds: 300,
    consequence: 'A feature switches on or off for the people this rule reaches, immediately.',
  },
  'admin.kill_switch': {
    freshnessSeconds: 300,
    consequence:
      'A capability, model, route or provider stops serving, or resumes serving, for everyone it targets.',
  },
  'admin.platform_lever': {
    freshnessSeconds: 300,
    consequence: 'A platform-wide behaviour changes for every user immediately.',
  },
  'admin.routing_change': {
    freshnessSeconds: 300,
    consequence:
      'The provider or route that serves a model changes for the users this rollout reaches.',
  },
  'admin.test_account_change': {
    freshnessSeconds: 300,
    consequence: 'A test account gains or loses a plan or model override.',
  },
  'admin.account_recovery': {
    freshnessSeconds: 300,
    consequence:
      'The named account loses its second factor or gets a new sign-in email, and every signed-in session ends.',
  },
  'admin.staff_access_change': {
    freshnessSeconds: 300,
    consequence: 'A person gains or loses access to the staff console.',
  },
  'admin.settings_change': {
    freshnessSeconds: 300,
    consequence:
      'A tunable value of the platform, such as a limit, a threshold or a retention period, changes immediately for everyone it governs.',
  },
  'admin.limits_change': {
    freshnessSeconds: 300,
    consequence: 'The amounts staff may grant, refund or reset change for their role.',
  },
  'admin.account_status': {
    freshnessSeconds: 300,
    consequence:
      'The named account is suspended, banned or restored: it loses or regains the use of every app.',
  },
  'admin.improvement_approval': {
    freshnessSeconds: 300,
    consequence:
      'An agent’s change is allowed to start, to merge into the product, or to go live for every customer.',
  },
  'admin.improvement_agent': {
    freshnessSeconds: 300,
    consequence:
      'What an AI employee may do or spend changes, or autonomous work resumes in an area where it was stopped.',
  },
  'admin.support_access': {
    freshnessSeconds: 300,
    consequence:
      "Support can read the named workspace's data for as long as the grant lasts, and every read is written to that workspace's audit trail.",
  },
} as const satisfies Record<string, StepUpActionSpec>;

export type StepUpAction = keyof typeof STEP_UP_ACTIONS;

export const STEP_UP_LEVELS = ['second_factor', 'first_factor'] as const;

export type StepUpLevel = (typeof STEP_UP_LEVELS)[number];

export const STEP_UP_VERIFICATION_REQUIRED = 'STEP_UP_VERIFICATION_REQUIRED';

/** The sign-in is fresh, and an authenticator set up under the earlier scheme still has to agree. */
export const STEP_UP_EARLIER_CODE_REQUIRED = 'STEP_UP_EARLIER_CODE_REQUIRED';
export const STEP_UP_EARLIER_CODE_REJECTED = 'STEP_UP_EARLIER_CODE_REJECTED';

export const STEP_UP_ACTION_IDS = Object.keys(STEP_UP_ACTIONS) as readonly StepUpAction[];

export function stepUpActionSpec(action: StepUpAction): StepUpActionSpec {
  return STEP_UP_ACTIONS[action];
}

/**
 * The target a proof for an invitation or a direct add is bound to. The address
 * is the only name the person has before an account is attached, and the server
 * stores it normalised the same way (`normalizeInvitationEmail`), so the dialog
 * and the route must agree on this exact string.
 */
export function stepUpEmailResource(email: string): string {
  return email.trim().toLowerCase();
}
