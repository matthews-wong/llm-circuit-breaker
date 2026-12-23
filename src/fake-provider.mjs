/**
 * Deterministic test double for the provider interface.
 * Fails the first `failUntil` calls, then succeeds.
 * Optionally returns a malformed response when `malformed: true`.
 */
export class FakeProvider {
  #callCount = 0;
  #failUntil;
  #malformed;

  constructor({ failUntil = 0, malformed = false } = {}) {
    this.#failUntil = failUntil;
    this.#malformed = malformed;
  }

  get callCount() { return this.#callCount; }

  async complete(request) {
    this.#callCount++;
    if (this.#callCount <= this.#failUntil) {
      throw new Error(`FakeProvider: simulated failure #${this.#callCount}`);
    }
    if (this.#malformed) {
      // Returns untrusted data that lacks the required shape.
      return { unexpected: 'field' };
    }
    return { text: `echo: ${request.prompt}` };
  }
}
