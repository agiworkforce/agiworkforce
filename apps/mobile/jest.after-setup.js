/* eslint-disable */

Object.defineProperty(globalThis, 'fetch', {
  configurable: true,
  enumerable: true,
  writable: true,
  value: jest.fn(async () => {
    throw new Error('Unmocked fetch attempted during a Mobile unit test');
  }),
});

function describeElement({ type, props = {} }) {
  const name = typeof type === 'string' ? type : (type?.displayName ?? type?.name ?? 'element');
  const label = [props.testID, props.accessibilityLabel, props.children].find(
    (value) => typeof value === 'string',
  );
  return label === undefined ? `<${name}>` : `<${name}> ${JSON.stringify(label)}`;
}

// The built-in matcher prints every fiber behind a rendered element, which takes seconds on a full
// screen. Inside `waitFor` one such message outlasts the timeout, so an element that was about to
// leave is reported as never leaving. The verdict is the same; only the message is short.
expect.extend({
  toBeNull(received) {
    return {
      pass: received === null,
      message: () =>
        [
          this.utils.matcherHint('toBeNull', undefined, '', { isNot: this.isNot }),
          '',
          `Received: ${
            received?._fiber
              ? this.utils.RECEIVED_COLOR(describeElement(received))
              : this.utils.printReceived(received)
          }`,
        ].join('\n'),
    };
  },
});
