# llm-circuit-breaker

A circuit-breaker wrapper for LLM provider calls. Protects upstream APIs from
cascading failure by moving through CLOSED → OPEN → HALF_OPEN states based on
observed error rates.

## How it works

| State     | Behaviour                                                    |
|-----------|--------------------------------------------------------------|
| CLOSED    | Requests pass through; failures increment a counter.         |
| OPEN      | Requests fail fast (no upstream call) until reset timeout.   |
| HALF_OPEN | One probe request let through; success closes, failure opens.|

## Usage

```js
import { CircuitBreaker } from './src/circuit-breaker.mjs';
import { FakeProvider }   from './src/fake-provider.mjs';

const provider = new FakeProvider();
const breaker  = new CircuitBreaker(provider, {
  failureThreshold:  3,   // open after 3 consecutive failures
  resetTimeoutMs:  5000,  // stay open for 5 s before probing
  successThreshold:  1,   // close after 1 success in HALF_OPEN
});

const response = await breaker.complete({ prompt: 'hello' });
console.log(response.text);
```

## Validate

```bash
node --test
```

All tests run offline against the deterministic `FakeProvider` — no API key needed.

## Design decisions

- **State per breaker instance**, not global — multiple providers can be wrapped independently.
- **FakeProvider is the test oracle**: configure it with `{ failUntil: n }` to trigger exactly n
  failures, making state transitions deterministic in tests.
- **Model output treated as untrusted**: the `complete()` interface parses and validates the
  response shape; malformed responses count as failures and are never executed as instructions.
- **No dependencies**: pure Node.js — the circuit breaker logic is a ~100-line state machine.
