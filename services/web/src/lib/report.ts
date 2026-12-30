import type { Metrics, ReportEnvelope } from './types';

export function createCsvBlob(content: string): Blob {
  return new Blob([content], { type: 'text/csv;charset=utf-8' });
}

export function metricsToCsv(metrics: Metrics): string {
  const rows: Array<[string, number | null]> = [
    ['totalTasks', metrics.totalTasks],
    ['pending', metrics.pending],
    ['inProgress', metrics.inProgress],
    ['completed', metrics.completed],
    ['cancelled', metrics.cancelled],
    ['completionRate', metrics.completionRate],
    ['averageResolutionMinutes', metrics.averageResolutionMinutes],
    ['averageResolutionHours', metrics.averageResolutionHours],
    ['byPriority.low', metrics.byPriority.low],
    ['byPriority.medium', metrics.byPriority.medium],
    ['byPriority.high', metrics.byPriority.high],
  ];

  return ['metric,value', ...rows.map(([key, value]) => `${key},${value ?? ''}`)].join('\n');
}

export function reportCsvContent(report: ReportEnvelope): string {
  return report.content ?? metricsToCsv(report.metrics);
}

export function downloadCsv(content: string, filename = 'taskflow-report.csv'): void {
  const url = URL.createObjectURL(createCsvBlob(content));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function formatCompletionRate(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

export function formatDuration(value: number | null, unit: 'min' | 'h'): string {
  return value === null ? '—' : `${value.toFixed(2)} ${unit}`;
}
