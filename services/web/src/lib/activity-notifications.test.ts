import { describe, expect, it } from 'vitest';
import { newCompletedNotices, seenEventIds } from './activity-notifications';
import type { ActivityEvent } from './types';

function event(overrides: Partial<ActivityEvent>): ActivityEvent {
  return {
    eventId: 'e1',
    type: 'task.created',
    occurredAt: '2026-12-30T12:00:00.000Z',
    taskId: 't1',
    title: 'Demo',
    status: 'pending',
    priority: 'medium',
    ...overrides,
  };
}

describe('activity notification helpers', () => {
  it('notifies only unseen task.completed events', () => {
    const events = [
      event({ eventId: 'e1', type: 'task.created' }),
      event({ eventId: 'e2', type: 'task.completed', title: 'Escribir README' }),
      event({ eventId: 'e3', type: 'task.completed' }),
    ];
    const notices = newCompletedNotices(new Set(['e3']), events);
    expect(notices).toEqual([
      { eventId: 'e2', taskId: 't1', title: 'Escribir README' },
    ]);
  });

  it('falls back to the task id when a completion has no title', () => {
    const notices = newCompletedNotices(new Set(), [
      event({ eventId: 'e9', type: 'task.completed', title: '', taskId: 'task-9' }),
    ]);
    expect(notices).toEqual([{ eventId: 'e9', taskId: 'task-9', title: 'task-9' }]);
  });

  it('merges seen ids without losing previous ones', () => {
    const merged = seenEventIds([event({ eventId: 'e2' })], new Set(['e1']));
    expect([...merged].sort()).toEqual(['e1', 'e2']);
  });
});
