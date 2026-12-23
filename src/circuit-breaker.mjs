const CLOSED    = 'CLOSED';
const OPEN      = 'OPEN';
const HALF_OPEN = 'HALF_OPEN';

export class CircuitBreaker {
  #provider;
  #failureThreshold;
  #resetTimeoutMs;
  #successThreshold;

  #state        = CLOSED;
  #failureCount = 0;
  #successCount = 0;
  #lastOpenedAt = null;

  constructor(provider, {
    failureThreshold = 5,
    resetTimeoutMs   = 30_000,
    successThreshold = 2,
  } = {}) {
    this.#provider         = provider;
    this.#failureThreshold = failureThreshold;
    this.#resetTimeoutMs   = resetTimeoutMs;
    this.#successThreshold = successThreshold;
  }

  get state() { return this.#state; }

  async complete(request) {
    if (this.#state === OPEN) {
      const elapsed = Date.now() - this.#lastOpenedAt;
      if (elapsed < this.#resetTimeoutMs) {
        throw new CircuitOpenError(
          `Circuit open; retry after ${this.#resetTimeoutMs - elapsed} ms`
        );
      }
      this.#state        = HALF_OPEN;
      this.#successCount = 0;
    }

    try {
      const response = await this.#provider.complete(request);
      validateResponse(response);
      this.#onSuccess();
      return response;
    } catch (err) {
      this.#onFailure();
      throw err;
    }
  }

  #onSuccess() {
    if (this.#state === HALF_OPEN) {
      this.#successCount++;
      if (this.#successCount >= this.#successThreshold) {
        this.#state        = CLOSED;
        this.#failureCount = 0;
      }
    } else {
      this.#failureCount = 0;
    }
  }

  #onFailure() {
    this.#failureCount++;
    if (
      this.#state === HALF_OPEN ||
      this.#failureCount >= this.#failureThreshold
    ) {
      this.#state        = OPEN;
      this.#lastOpenedAt = Date.now();
      this.#failureCount = 0;
    }
  }
}

export class CircuitOpenError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CircuitOpenError';
  }
}

// Model output is untrusted — validate the shape before returning it.
function validateResponse(response) {
  if (
    response === null ||
    typeof response !== 'object' ||
    typeof response.text !== 'string'
  ) {
    throw new Error(
      `Invalid provider response: expected { text: string }, got ${JSON.stringify(response)}`
    );
  }
}
