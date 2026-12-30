import { describe, expect, it } from 'vitest';
import { eventLabel, formatActivityTime } from './activity';

describe('activity helpers', () => {
  it('maps known worker event types to Spanish labels', () => {
    expect(eventLabel('task.created')).toBe('Tarea creada');
    expect(eventLabel('task.completed')).toBe('Tarea completada');
    expect(eventLabel('task.deleted')).toBe('Tarea eliminada');
  });

  it('falls back to the raw type for unknown events', () => {
    expect(eventLabel('task.archived')).toBe('task.archived');
  });

  it('formats ISO timestamps and tolerates empty or invalid input', () => {
    expect(formatActivityTime('')).toBe('');
    expect(formatActivityTime('not-a-date')).toBe('not-a-date');
    expect(formatActivityTime('2026-12-30T15:04:05.000Z')).toMatch(/\d{2}:\d{2}:\d{2}/);
  });
});
