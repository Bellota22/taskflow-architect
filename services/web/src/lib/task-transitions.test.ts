import { describe, expect, it } from 'vitest';
import { ALLOWED_TRANSITIONS, canTransition } from './task-transitions';

describe('task transitions', () => {
  it('allows every pending transition from the contract', () => {
    expect(ALLOWED_TRANSITIONS.pending).toEqual(['in_progress', 'cancelled']);
    expect(canTransition('pending', 'in_progress')).toBe(true);
    expect(canTransition('pending', 'cancelled')).toBe(true);
  });

  it('allows every in-progress transition from the contract', () => {
    expect(canTransition('in_progress', 'completed')).toBe(true);
    expect(canTransition('in_progress', 'cancelled')).toBe(true);
  });

  it('rejects invalid transitions', () => {
    expect(canTransition('pending', 'completed')).toBe(false);
    expect(canTransition('in_progress', 'pending')).toBe(false);
  });

  it('keeps completed and cancelled as terminal states', () => {
    expect(ALLOWED_TRANSITIONS.completed).toEqual([]);
    expect(ALLOWED_TRANSITIONS.cancelled).toEqual([]);
    expect(canTransition('completed', 'pending')).toBe(false);
    expect(canTransition('cancelled', 'in_progress')).toBe(false);
  });
});
