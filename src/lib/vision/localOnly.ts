/**
 * MediaPipe Tasks reports usage metrics to a Google server by default and has no
 * switch for it. This app promises that nothing leaves the machine, so any
 * request to another origin is refused before it is sent. MediaPipe treats the
 * refusal as "offline" and stops trying.
 */
export function blockOtherOrigins(): void {
  const send = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, globalThis.location.href);
    // Addresses such as data: and blob: never leave the machine.
    if (url.protocol.startsWith('http') && url.origin !== globalThis.location.origin) {
      return Promise.reject(new TypeError(`Blocked a request to ${url.origin}`));
    }
    return send(input, init);
  };
}
