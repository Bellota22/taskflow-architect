import type { UseQueryResult } from '@tanstack/react-query';
import { eventLabel, formatActivityTime, statusLabel } from '../lib/activity';
import { errorMessage } from '../lib/error-message';
import type { ActivitySnapshot } from '../lib/types';

interface ActivityPanelProps {
  activity: UseQueryResult<ActivitySnapshot, Error>;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

export function ActivityPanel({ activity, soundEnabled, onToggleSound }: ActivityPanelProps) {
  const { data, error, isPending } = activity;

  return (
    <section className="panel" aria-labelledby="activity-title" aria-busy={isPending}>
      <div className="section-heading">
        <div>
          <h2 id="activity-title">Actividad del worker</h2>
          <p className="hint">Eventos de Redis Streams y proyección, se actualiza cada 3 s.</p>
        </div>
        <div className="activity-header-actions">
          <span className="activity-count" title="Tareas en la proyección del worker">
            {data ? `${data.projection.tasks} en proyección` : '—'}
          </span>
          <button
            type="button"
            className="sound-toggle"
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Desactivar sonido de notificaciones' : 'Activar sonido de notificaciones'}
            title={soundEnabled ? 'Sonido de notificaciones activado' : 'Sonido de notificaciones desactivado'}
            onClick={onToggleSound}
          >
            Sonido
          </button>
        </div>
      </div>
      {error && <p className="error" role="alert">{errorMessage(error)}</p>}
      {isPending && !data && <p className="hint" role="status">Cargando actividad…</p>}
      {data && data.events.length === 0 && (
        <div className="empty">
          <p>Todavía no hay eventos. Crea o cambia una tarea para verlos aparecer aquí.</p>
        </div>
      )}
      {data && data.events.length > 0 && (
        <ul className="activity-list" aria-live="polite">
          {data.events.map((event) => (
            <li key={event.eventId} className="activity-item">
              <span
                className={`activity-dot activity-dot-${event.type.replace('task.', '')}`}
                aria-hidden="true"
              />
              <div className="activity-main">
                <span className="activity-badge">{eventLabel(event.type)}</span>
                <span className="activity-title">{event.title || event.taskId}</span>
              </div>
              <div className="activity-meta">
                <span className="activity-status">{statusLabel(event.status)}</span>
                <time className="activity-time" dateTime={event.occurredAt}>
                  {formatActivityTime(event.occurredAt)}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
