import { InvalidTransitionError } from '../../shared/errors/domain-errors';
import { TaskStatusTransitionPolicy } from './task-status-transition.policy';
import type { TaskStatus } from './task';

describe('TaskStatusTransitionPolicy', () => {
  const policy = new TaskStatusTransitionPolicy();

  it.each([
    ['pending', 'in_progress'],
    ['pending', 'cancelled'],
    ['in_progress', 'completed'],
    ['in_progress', 'cancelled'],
  ] as const)('allows %s -> %s', (from, to) => {
    expect(() => policy.assertAllowed(from, to)).not.toThrow();
  });

  it.each([
    ['pending', 'completed'],
    ['pending', 'pending'],
    ['in_progress', 'pending'],
    ['in_progress', 'in_progress'],
    ['completed', 'pending'],
    ['completed', 'in_progress'],
    ['completed', 'cancelled'],
    ['completed', 'completed'],
    ['cancelled', 'pending'],
    ['cancelled', 'in_progress'],
    ['cancelled', 'completed'],
    ['cancelled', 'cancelled'],
  ] as const)('rejects %s -> %s', (from: TaskStatus, to: TaskStatus) => {
    expect(() => policy.assertAllowed(from, to)).toThrow(InvalidTransitionError);
  });

  it('includes transition details in the domain error', () => {
    try {
      policy.assertAllowed('completed', 'pending');
      fail('Expected an invalid transition');
    } catch (error) {
      expect(error).toMatchObject({ statusCode: 409, code: 'INVALID_TRANSITION', details: { from: 'completed', to: 'pending' } });
    }
  });
});
