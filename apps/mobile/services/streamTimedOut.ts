/**
 * A turn the phone stopped waiting for. Its own type keeps its sentence on the
 * saved turn, so a reopened chat says the request timed out rather than that
 * something went wrong. It lives apart from the streaming service so a test
 * that replaces that service still meets the real class.
 */
export class StreamTimedOutError extends Error {
  constructor() {
    super('The request timed out. Please check your connection and try again.');
    this.name = 'StreamTimedOutError';
  }
}
