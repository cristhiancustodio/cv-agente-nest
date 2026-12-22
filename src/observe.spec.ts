import { describe, expect, it } from 'vitest';
import { isObserveEnabled } from './observe.js';

describe('isObserveEnabled', () => {
  it.each([
    [undefined, 'production', true],
    ['', 'production', true],
    [undefined, 'development', false],
    [undefined, 'test', false],
    ['true', 'development', true],
    ['false', 'production', false],
  ])('OBSERVE_ENABLED=%s en %s: %s', (flag, nodeEnv, expected) => {
    expect(isObserveEnabled(flag, nodeEnv)).toBe(expected);
  });
});
