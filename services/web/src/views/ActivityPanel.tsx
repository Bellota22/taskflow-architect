import { useActivity } from '../hooks/useActivity';
import { eventLabel, formatActivityTime } from '../lib/activity';
import { errorMessage } from '../lib/error-message';

export function ActivityPanel() {
  const { data, error, isPending } = useActivity();

  return (
    <section className="panel" aria-labelledby="activity-title" aria-busy={isPending}>
      <div className="section-heading">
        <div>
          <h2 id="activity-title">Actividad del worker</h2>
          <p className="hint">
            Últimos eventos consumidos de Redis Streams y tamaño de la proyección. Se actualiza cada 3 segundos.
          </p>
        </div>
        <span className="activity-count" title="Tareas en la proyección del worker">
          {data ? `${data.projection.tasks} en proyección` : '—'}
        </span>
      </div>
      {error && <p className="error" role="alert">{errorMessage(error)}</p>}
      {isPending && !data && <p className="hint">Cargando actividad…</p>}
      {data && data.events.length === 0 && (
        <p className="empty">
          Todavía no hay eventos. Creá o cambiá una tarea para verlos aparecer aquí.
        </p>
      )}
      {data && data.events.length > 0 && (
        <ul className="activity-list" aria-live="polite">
          {data.events.map((event) => (
            <li key={event.eventId} className="activity-item">
              <span className={`activity-badge activity-${event.type.replace('task.', '')}`}>
                {eventLabel(event.type)}
              </span>
              <span className="activity-title">{event.title || event.taskId}</span>
              <span className="activity-status">{event.status}</span>
              <time className="activity-time" dateTime={event.occurredAt}>
                {formatActivityTime(event.occurredAt)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
