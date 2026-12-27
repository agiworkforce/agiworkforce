import type { ImprovementApprovalState } from '@agiworkforce/cloud-contracts/improvement';

export class ApprovalNotFoundError extends Error {
  constructor(readonly approvalId: string) {
    super('No such approval');
    this.name = 'ApprovalNotFoundError';
  }
}

/** Only a signed-in member of staff decides; no agent, runner or part of the engine ever does. */
export class ApprovalNeedsPersonError extends Error {
  constructor() {
    super('Only a person may decide an approval');
    this.name = 'ApprovalNeedsPersonError';
  }
}

/** A high-risk change or a deployment, decided by someone who may approve neither. */
export class ApprovalNeedsCeoError extends Error {
  constructor() {
    super('This approval is the CEO’s to decide');
    this.name = 'ApprovalNeedsCeoError';
  }
}

export class ApprovalAlreadyDecidedError extends Error {
  constructor(readonly state: ImprovementApprovalState) {
    super(`This approval is already ${state}`);
    this.name = 'ApprovalAlreadyDecidedError';
  }
}

/** The person was shown another commit than the one this approval is for. */
export class ApprovalCommitChangedError extends Error {
  constructor(readonly currentHeadSha: string | null) {
    super('The commit changed since it was shown');
    this.name = 'ApprovalCommitChangedError';
  }
}

export class AreaNotPausedError extends Error {
  constructor(readonly area: string) {
    super('That area is not paused');
    this.name = 'AreaNotPausedError';
  }
}

/** The change touches files no agent may edit, with or without approval. */
export class ForbiddenChangeError extends Error {
  constructor(readonly files: readonly { path: string; reason: string }[]) {
    super('The change touches files an agent may not edit');
    this.name = 'ForbiddenChangeError';
  }
}

export class PullRequestInUseError extends Error {
  constructor(readonly pullRequestNumber: number) {
    super('That pull request already belongs to another problem or is finished');
    this.name = 'PullRequestInUseError';
  }
}

/** The address is not that of a pull request in the repository this server is set to. */
export class ForeignPullRequestError extends Error {
  constructor() {
    super('The pull request is not one of the configured repository');
    this.name = 'ForeignPullRequestError';
  }
}

/** Observations count only from a runner that asked for work, or for what to watch, a moment ago. */
export class RunnerNotSeenError extends Error {
  constructor() {
    super('This runner has not asked for anything lately');
    this.name = 'RunnerNotSeenError';
  }
}
