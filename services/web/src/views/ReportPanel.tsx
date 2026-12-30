import { useState } from 'react';
import { useGenerateReport, useLatestReport } from '../hooks/useReports';
import { errorMessage } from '../lib/error-message';
import {
  downloadCsv,
  formatCompletionRate,
  formatDuration,
  reportCsvContent,
} from '../lib/report';
import type { ReportEnvelope, ReportFormat } from '../lib/types';

const FORMATS: Array<{ value: ReportFormat; label: string }> = [
  { value: 'json', label: 'JSON' },
  { value: 'csv', label: 'CSV' },
];

function MetricsTable({ report }: { report: ReportEnvelope }) {
  const { metrics } = report;
  const stats: Array<{ label: string; value: string; accent?: boolean }> = [
    { label: 'Total', value: String(metrics.totalTasks) },
    { label: 'Pendientes', value: String(metrics.pending) },
    { label: 'En curso', value: String(metrics.inProgress) },
    { label: 'Completadas', value: String(metrics.completed) },
    { label: 'Canceladas', value: String(metrics.cancelled) },
    { label: 'Finalización', value: formatCompletionRate(metrics.completionRate), accent: true },
  ];
  const details: Array<[string, string]> = [
    ['Resolución promedio (minutos)', formatDuration(metrics.averageResolutionMinutes, 'min')],
    ['Resolución promedio (horas)', formatDuration(metrics.averageResolutionHours, 'h')],
    ['Prioridad baja', String(metrics.byPriority.low)],
    ['Prioridad media', String(metrics.byPriority.medium)],
    ['Prioridad alta', String(metrics.byPriority.high)],
  ];

  return (
    <div className="report-result">
      <p className="report-id">
        Reporte <code>{report.reportId}</code> · {new Date(report.generatedAt).toLocaleString('es-AR')}
      </p>
      <div className="metrics-grid">
        {stats.map((stat) => (
          <div className={`metric${stat.accent ? ' metric-accent' : ''}`} key={stat.label}>
            <span className="metric-label">{stat.label}</span>
            <span className="metric-value">{stat.value}</span>
          </div>
        ))}
      </div>
      <table className="details-table">
        <caption className="sr-only">Detalles del reporte</caption>
        <tbody>
          {details.map(([label, value]) => (
            <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>
          ))}
        </tbody>
      </table>
      {report.format === 'csv' && (
        <button type="button" className="ghost" onClick={() => downloadCsv(reportCsvContent(report))}>
          Descargar CSV
        </button>
      )}
    </div>
  );
}

export function ReportPanel() {
  const [format, setFormat] = useState<ReportFormat>('json');
  const generate = useGenerateReport();
  const latest = useLatestReport(format);
  const report = generate.data ?? latest.data;
  const error = generate.error ?? latest.error;
  const busy = generate.isPending || latest.isFetching;

  const generateReport = () => {
    generate.mutate(format, {
      onSuccess: (result) => {
        if (result.format === 'csv') downloadCsv(reportCsvContent(result));
      },
    });
  };

  const loadLatest = async () => {
    const result = await latest.refetch();
    if (result.data?.format === 'csv') downloadCsv(reportCsvContent(result.data));
  };

  return (
    <section className="panel" aria-labelledby="report-title" aria-busy={busy}>
      <div className="section-heading">
        <div>
          <h2 id="report-title">Reportes</h2>
          <p className="hint">Métricas consolidadas por el worker a partir de los eventos.</p>
        </div>
      </div>
      <div className="report-controls">
        <span className="task-toolbar-label" id="report-format-label">Formato</span>
        <div className="segmented" role="group" aria-labelledby="report-format-label">
          {FORMATS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={format === option.value}
              onClick={() => setFormat(option.value)}
              disabled={busy}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <div className="report-actions">
        <button type="button" className="primary" onClick={generateReport} disabled={busy}>
          {generate.isPending ? 'Generando…' : 'Generar reporte'}
        </button>
        <button type="button" className="ghost" onClick={loadLatest} disabled={busy}>
          {latest.isFetching ? 'Cargando…' : 'Cargar último'}
        </button>
      </div>
      <p className="hint report-hint">
        Al generar o cargar un reporte CSV también se descarga el archivo.
      </p>
      {error && <p className="error report-hint" role="alert">{errorMessage(error)}</p>}
      {report && <MetricsTable report={report} />}
    </section>
  );
}
