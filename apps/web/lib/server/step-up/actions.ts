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
      "Another member becomes the owner of this workspace. You can't take it back yourself.",
  },
  'organization.member_role_change': {
    freshnessSeconds: 300,
    consequence:
      'This member gains or loses admin access to this workspace, including members, billing and settings.',
  },
  'organization.admin_access_change': {
    freshnessSeconds: 300,
    consequence:
      'People with this role, group or mapping gain or lose admin access to this workspace, including members, billing and settings.',
  },
  'account.delete': {
    freshnessSeconds: 300,
    consequence: 'Your account and its content are scheduled for deletion.',
  },
  'two_factor.enable': {
    freshnessSeconds: 300,
    consequence: 'Every sign-in also asks for a code from your authenticator app.',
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
    consequence: 'Your password changes, and your other devices are signed out.',
  },
  'api_credential.reveal': {
    freshnessSeconds: 120,
    consequence: 'The secret is shown in full and can be copied.',
  },
  'account_security.enroll': {
    freshnessSeconds: 300,
    consequence:
      'Every sign-in needs a passkey or security key, and your other devices are signed out.',
  },
  'account_security.change': {
    freshnessSeconds: 300,
    consequence: 'The passkeys, security keys or recovery keys of your account change.',
  },
  'session.revoke_all': {
    freshnessSeconds: 300,
    consequence: 'Every signed-in device is signed out, including this one.',
  },
  'security.compromise_resolve': {
    freshnessSeconds: 300,
    consequence:
      'The hold on your account is lifted, and you no longer need to reset your password.',
  },
  'encryption_key.rotate': {
    freshnessSeconds: 300,
    consequence: 'New data uses a new version of the key. Older data stays readable.',
  },
  'encryption_key.replace': {
    freshnessSeconds: 300,
    consequence:
      'This workspace moves to a different key, which may be with another vendor and region. The old version stays until data is re-sealed.',
  },
  'encryption_key.revoke': {
    freshnessSeconds: 300,
    consequence:
      'Everything sealed in this workspace stops opening, including backups. Only restoring the key in your own KMS brings it back.',
  },
  'encryption_key.retire': {
    freshnessSeconds: 300,
    consequence:
      'The old key version is deleted for good. Anything still sealed with it can never be opened again.',
  },
  'admin.usage_reset': {
    freshnessSeconds: 300,
    consequence: "Usage limits reset for one account or everyone. This can't be undone.",
  },
  'admin.credit_grant': {
    freshnessSeconds: 300,
    consequence: "Adds credits at our cost. They can't be taken back.",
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
    consequence: 'A feature turns on or off now for the people this rule reaches.',
  },
  'admin.kill_switch': {
    freshnessSeconds: 300,
    consequence: 'A capability, model, route or provider stops or starts for everyone it targets.',
  },
  'admin.platform_lever': {
    freshnessSeconds: 300,
    consequence: 'A platform-wide behaviour changes for every user immediately.',
  },
  'admin.routing_change': {
    freshnessSeconds: 300,
    consequence: 'The provider or route of a model changes for the users in this rollout.',
  },
  'admin.test_account_change': {
    freshnessSeconds: 300,
    consequence: 'A test account gains or loses a plan or model override.',
  },
  'admin.account_recovery': {
    freshnessSeconds: 300,
    consequence:
      'This account loses its second factor or gets a new sign-in email. Every session ends.',
  },
  'admin.staff_access_change': {
    freshnessSeconds: 300,
    consequence: 'A person gains or loses access to the staff console.',
  },
  'admin.settings_change': {
    freshnessSeconds: 300,
    consequence: 'A platform value, such as a limit or retention period, changes now for everyone.',
  },
  'admin.limits_change': {
    freshnessSeconds: 300,
    consequence: 'The amounts staff may grant, refund or reset change for their role.',
  },
  'admin.account_status': {
    freshnessSeconds: 300,
    consequence: 'This account is suspended, banned or restored on every app.',
  },
  'admin.improvement_approval': {
    freshnessSeconds: 300,
    consequence: 'An agent’s change can start, merge or go live for every customer.',
  },
  'admin.improvement_agent': {
    freshnessSeconds: 300,
    consequence:
      "An AI employee's permissions or spending change, or work resumes in a stopped area.",
  },
  'admin.support_access': {
    freshnessSeconds: 300,
    consequence:
      "Support can read this workspace's data until the grant ends. Every read is written to its audit trail.",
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
