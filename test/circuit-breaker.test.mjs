import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CircuitBreaker, CircuitOpenError } from '../src/circuit-breaker.mjs';
import { FakeProvider } from '../src/fake-provider.mjs';

describe('CircuitBreaker — CLOSED state', () => {
  it('passes requests through when healthy', async () => {
    const breaker = new CircuitBreaker(new FakeProvider(), { failureThreshold: 3 });
    const res = await breaker.complete({ prompt: 'hello' });
    assert.equal(res.text, 'echo: hello');
    assert.equal(breaker.state, 'CLOSED');
  });

  it('resets failure count on a success', async () => {
    // 2 failures then 1 success — stays CLOSED because threshold is 3
    const provider = new FakeProvider({ failUntil: 2 });
    const breaker  = new CircuitBreaker(provider, { failureThreshold: 3 });
    await assert.rejects(() => breaker.complete({ prompt: 'a' }));
    await assert.rejects(() => breaker.complete({ prompt: 'b' }));
    const res = await breaker.complete({ prompt: 'c' });
    assert.equal(res.text, 'echo: c');
    assert.equal(breaker.state, 'CLOSED');
  });
});

describe('CircuitBreaker — OPEN state', () => {
  it('opens after failureThreshold consecutive failures', async () => {
    const breaker = new CircuitBreaker(new FakeProvider({ failUntil: 3 }), {
      failureThreshold: 3,
    });
    for (let i = 0; i < 3; i++) {
      await assert.rejects(() => breaker.complete({ prompt: 'x' }));
    }
    assert.equal(breaker.state, 'OPEN');
  });

  it('fails fast with no upstream call while OPEN', async () => {
    const provider = new FakeProvider({ failUntil: 10 });
    const breaker  = new CircuitBreaker(provider, {
      failureThreshold: 2,
      resetTimeoutMs: 60_000,
    });
    await assert.rejects(() => breaker.complete({ prompt: 'a' }));
    await assert.rejects(() => breaker.complete({ prompt: 'b' }));
    assert.equal(breaker.state, 'OPEN');

    const callsBefore = provider.callCount;
    await assert.rejects(
      () => breaker.complete({ prompt: 'c' }),
      CircuitOpenError,
    );
    assert.equal(provider.callCount, callsBefore, 'no upstream call while open');
  });
});

describe('CircuitBreaker — HALF_OPEN and recovery', () => {
  it('closes on success after resetTimeout expires', async () => {
    const provider = new FakeProvider({ failUntil: 2 });
    const breaker  = new CircuitBreaker(provider, {
      failureThreshold: 2,
      resetTimeoutMs: 0,   // expire immediately so test stays synchronous
      successThreshold: 1,
    });
    await assert.rejects(() => breaker.complete({ prompt: 'a' }));
    await assert.rejects(() => breaker.complete({ prompt: 'b' }));
    assert.equal(breaker.state, 'OPEN');

    const res = await breaker.complete({ prompt: 'probe' });
    assert.equal(res.text, 'echo: probe');
    assert.equal(breaker.state, 'CLOSED');
  });

  it('re-opens immediately if the probe request fails', async () => {
    const provider = new FakeProvider({ failUntil: 100 });
    const breaker  = new CircuitBreaker(provider, {
      failureThreshold: 2,
      resetTimeoutMs: 0,
      successThreshold: 1,
    });
    await assert.rejects(() => breaker.complete({ prompt: 'a' }));
    await assert.rejects(() => breaker.complete({ prompt: 'b' }));
    assert.equal(breaker.state, 'OPEN');

    await assert.rejects(() => breaker.complete({ prompt: 'probe' }));
    assert.equal(breaker.state, 'OPEN');
  });
});

describe('CircuitBreaker — malformed response handling', () => {
  it('counts malformed provider responses as failures', async () => {
    const breaker = new CircuitBreaker(new FakeProvider({ malformed: true }), {
      failureThreshold: 2,
    });
    await assert.rejects(() => breaker.complete({ prompt: 'a' }));
    await assert.rejects(() => breaker.complete({ prompt: 'b' }));
    assert.equal(breaker.state, 'OPEN');
  });
});
