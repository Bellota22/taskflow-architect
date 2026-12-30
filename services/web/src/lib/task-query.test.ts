import { describe, expect, it } from 'vitest';
import { buildTaskQuery } from './task-query';

describe('buildTaskQuery', () => {
  it('always includes pagination', () => {
    expect(buildTaskQuery({ page: 1, limit: 20 })).toBe('?page=1&limit=20');
  });

  it('includes active filters', () => {
    expect(buildTaskQuery({ status: 'pending', priority: 'high', page: 2, limit: 10 }))
      .toBe('?status=pending&priority=high&page=2&limit=10');
  });
});
