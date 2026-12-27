export class UnknownAgentError extends Error {
  constructor(readonly key: string) {
    super('No such AI employee');
    this.name = 'UnknownAgentError';
  }
}

export class StaleAgentVersionError extends Error {
  constructor(readonly currentVersion: number) {
    super('The AI employee changed since it was read');
    this.name = 'StaleAgentVersionError';
  }
}

/** The change asks for something this employee does not offer. The message is written for the founder. */
export class InvalidAgentChangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidAgentChangeError';
  }
}
