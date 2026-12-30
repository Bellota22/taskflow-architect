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

function MetricsTable({ report }: { report: ReportEnvelope }) {
  const { metrics } = report;
  const rows: Array<[string, string]> = [
    ['Total', String(metrics.totalTasks)],
    ['Pendientes', String(metrics.pending)],
    ['En curso', String(metrics.inProgress)],
    ['Completadas', String(metrics.completed)],
    ['Canceladas', String(metrics.cancelled)],
    ['Tasa de finalización', formatCompletionRate(metrics.completionRate)],
    ['Resolución promedio (minutos)', formatDuration(metrics.averageResolutionMinutes, 'min')],
    ['Resolución promedio (horas)', formatDuration(metrics.averageResolutionHours, 'h')],
    ['Prioridad baja', String(metrics.byPriority.low)],
    ['Prioridad media', String(metrics.byPriority.medium)],
    ['Prioridad alta', String(metrics.byPriority.high)],
  ];

  return (
    <div className="report-result">
      <p>
        Reporte <code>{report.reportId}</code> · {new Date(report.generatedAt).toLocaleString('es-AR')}
      </p>
      <table>
        <caption>Métricas del reporte</caption>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>
          ))}
        </tbody>
      </table>
      {report.format === 'csv' && (
        <button type="button" onClick={() => downloadCsv(reportCsvContent(report))}>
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
      <h2 id="report-title">Reportes</h2>
      <div className="report-controls">
        <div className="field">
          <label htmlFor="report-format">Formato</label>
          <select
            id="report-format"
            value={format}
            onChange={(event) => setFormat(event.target.value as ReportFormat)}
            disabled={busy}
          >
            <option value="json">JSON</option>
            <option value="csv">CSV</option>
          </select>
        </div>
        <button type="button" className="primary" onClick={generateReport} disabled={busy}>
          {generate.isPending ? 'Generando…' : 'Generar reporte'}
        </button>
        <button type="button" onClick={loadLatest} disabled={busy}>
          {latest.isFetching ? 'Cargando…' : 'Cargar último'}
        </button>
      </div>
      <p className="hint">Al generar o cargar un reporte CSV también se descarga el archivo.</p>
      {error && <p className="error" role="alert">{errorMessage(error)}</p>}
      {report && <MetricsTable report={report} />}
    </section>
  );
}
