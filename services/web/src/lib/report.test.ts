import { describe, expect, it } from 'vitest';
import { createCsvBlob, formatCompletionRate, formatDuration, metricsToCsv } from './report';
import type { Metrics } from './types';

const metrics: Metrics = {
  totalTasks: 4,
  pending: 1,
  inProgress: 1,
  completed: 2,
  cancelled: 0,
  completionRate: 0.5,
  averageResolutionMinutes: 90,
  averageResolutionHours: 1.5,
  byPriority: { low: 1, medium: 2, high: 1 },
};

describe('report helpers', () => {
  it('creates a CSV blob with the expected MIME type and content', async () => {
    const blob = createCsvBlob('metric,value\ntotalTasks,4');

    expect(blob.type).toBe('text/csv;charset=utf-8');
    await expect(blob.text()).resolves.toBe('metric,value\ntotalTasks,4');
  });

  it('flattens metrics into the worker CSV shape', () => {
    const csv = metricsToCsv(metrics);

    expect(csv).toContain('metric,value');
    expect(csv).toContain('totalTasks,4');
    expect(csv).toContain('byPriority.high,1');
  });

  it('formats metrics and empty durations', () => {
    expect(formatCompletionRate(0.5)).toBe('50.00%');
    expect(formatDuration(1.5, 'h')).toBe('1.50 h');
    expect(formatDuration(null, 'min')).toBe('—');
  });
});
