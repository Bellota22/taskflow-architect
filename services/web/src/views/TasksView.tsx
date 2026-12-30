import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  useChangeTaskStatus,
  useCreateTask,
  useDeleteTask,
  useTasks,
  useUpdateTask,
} from '../hooks/useTasks';
import { errorMessage } from '../lib/error-message';
import { ALLOWED_TRANSITIONS } from '../lib/task-transitions';
import type { Task, TaskPriority, TaskStatus } from '../lib/types';

const PAGE_SIZE = 10;

const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pendiente',
  in_progress: 'En curso',
  completed: 'Completada',
  cancelled: 'Cancelada',
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
};

const STATUS_ACTION_LABELS: Record<TaskStatus, string> = {
  pending: 'Marcar pendiente',
  in_progress: 'Pasar a en curso',
  completed: 'Completar',
  cancelled: 'Cancelar',
};

const STATUS_FILTERS: Array<{ value: TaskStatus | ''; label: string }> = [
  { value: '', label: 'Todos' },
  { value: 'pending', label: 'Pendientes' },
  { value: 'in_progress', label: 'En curso' },
  { value: 'completed', label: 'Completadas' },
  { value: 'cancelled', label: 'Canceladas' },
];

function CreateTaskForm() {
  const create = useCreateTask();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) {
      setValidationError('El título es obligatorio.');
      return;
    }

    setValidationError(null);
    create.mutate({
      title: title.trim(),
      description: description.trim(),
      priority,
    }, {
      onSuccess: () => {
        setTitle('');
        setDescription('');
        setPriority('medium');
      },
    });
  };

  return (
    <form className="create-form" onSubmit={handleSubmit} aria-busy={create.isPending}>
      <h3>Nueva tarea</h3>
      <div className="form-grid">
        <div className="field field-wide">
          <label htmlFor="new-task-title">Título</label>
          <input
            id="new-task-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="¿Qué hay que hacer?"
            maxLength={120}
            aria-invalid={Boolean(validationError)}
          />
        </div>
        <div className="field field-wide">
          <label htmlFor="new-task-description">Descripción</label>
          <textarea
            id="new-task-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Opcional: contexto o detalle"
            maxLength={1000}
            rows={2}
          />
        </div>
      </div>
      <div className="form-footer">
        <div className="field priority-field">
          <label htmlFor="new-task-priority">Prioridad</label>
          <select
            id="new-task-priority"
            value={priority}
            onChange={(event) => setPriority(event.target.value as TaskPriority)}
          >
            <option value="low">Baja</option>
            <option value="medium">Media</option>
            <option value="high">Alta</option>
          </select>
        </div>
        <button type="submit" className="primary" disabled={create.isPending}>
          {create.isPending ? 'Creando…' : 'Crear tarea'}
        </button>
      </div>
      {validationError && <p className="field-error" role="alert">{validationError}</p>}
      {create.error && <p className="error" role="alert">{errorMessage(create.error)}</p>}
    </form>
  );
}

function TaskItem({ task }: { task: Task }) {
  const update = useUpdateTask();
  const changeStatus = useChangeTaskStatus();
  const remove = useDeleteTask();
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [validationError, setValidationError] = useState<string | null>(null);

  const startEditing = () => {
    setTitle(task.title);
    setDescription(task.description);
    setPriority(task.priority);
    setValidationError(null);
    setEditing(true);
  };

  const saveEdit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) {
      setValidationError('El título es obligatorio.');
      return;
    }

    setValidationError(null);
    update.mutate({
      id: task.id,
      input: { title: title.trim(), description: description.trim(), priority },
    }, { onSuccess: () => setEditing(false) });
  };

  return (
    <li className="task-card">
      {editing ? (
        <form onSubmit={saveEdit} aria-busy={update.isPending}>
          <div className="field">
            <label htmlFor={`edit-title-${task.id}`}>Título</label>
            <input
              id={`edit-title-${task.id}`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              aria-invalid={Boolean(validationError)}
            />
          </div>
          <div className="field">
            <label htmlFor={`edit-description-${task.id}`}>Descripción</label>
            <textarea
              id={`edit-description-${task.id}`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={1000}
              rows={2}
            />
          </div>
          <div className="field">
            <label htmlFor={`edit-priority-${task.id}`}>Prioridad</label>
            <select
              id={`edit-priority-${task.id}`}
              value={priority}
              onChange={(event) => setPriority(event.target.value as TaskPriority)}
            >
              <option value="low">Baja</option>
              <option value="medium">Media</option>
              <option value="high">Alta</option>
            </select>
          </div>
          {validationError && <p className="field-error" role="alert">{validationError}</p>}
          {update.error && <p className="error" role="alert">{errorMessage(update.error)}</p>}
          <div className="actions">
            <button type="submit" className="primary" disabled={update.isPending}>
              {update.isPending ? 'Guardando…' : 'Guardar'}
            </button>
            <button type="button" className="ghost" onClick={() => setEditing(false)} disabled={update.isPending}>
              Cancelar edición
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="task-heading">
            <div>
              <h3>{task.title}</h3>
              <p className="task-meta">
                <span className={`priority priority-${task.priority}`}>
                  Prioridad {PRIORITY_LABELS[task.priority]}
                </span>
              </p>
            </div>
            <span className={`status status-${task.status}`}>{STATUS_LABELS[task.status]}</span>
          </div>
          {task.description && <p className="task-description">{task.description}</p>}

          <div className="actions" aria-label={`Acciones para ${task.title}`}>
            {ALLOWED_TRANSITIONS[task.status].map((nextStatus) => (
              <button
                type="button"
                className="transition-action"
                key={nextStatus}
                onClick={() => changeStatus.mutate({ id: task.id, status: nextStatus })}
                disabled={changeStatus.isPending}
              >
                {STATUS_ACTION_LABELS[nextStatus]}
              </button>
            ))}
            <button type="button" className="ghost" onClick={startEditing} disabled={changeStatus.isPending}>
              Editar
            </button>
            <button type="button" className="ghost danger" onClick={() => setConfirmingDelete(true)}>
              Eliminar
            </button>
          </div>

          {changeStatus.error && <p className="error" role="alert">{errorMessage(changeStatus.error)}</p>}
          {confirmingDelete && (
            <div className="delete-confirmation" role="alert">
              <p>¿Eliminar “{task.title}”? Esta acción no se puede deshacer.</p>
              <div className="actions">
                <button
                  type="button"
                  className="danger"
                  onClick={() => remove.mutate(task.id)}
                  disabled={remove.isPending}
                >
                  {remove.isPending ? 'Eliminando…' : 'Confirmar eliminación'}
                </button>
                <button type="button" className="ghost" onClick={() => setConfirmingDelete(false)} disabled={remove.isPending}>
                  Volver
                </button>
              </div>
            </div>
          )}
          {remove.error && <p className="error" role="alert">{errorMessage(remove.error)}</p>}
        </>
      )}
    </li>
  );
}

function LoadingTasks() {
  return (
    <div className="skeleton-list" role="status" aria-label="Cargando tareas">
      <span className="sr-only">Cargando tareas…</span>
      <div className="skeleton-card" />
      <div className="skeleton-card" />
      <div className="skeleton-card" />
    </div>
  );
}

export function TasksView() {
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [page, setPage] = useState(1);
  const filters = useMemo(() => ({
    status: status || undefined,
    page,
    limit: PAGE_SIZE,
  }), [status, page]);
  const tasks = useTasks(filters);
  const totalPages = Math.max(1, Math.ceil((tasks.data?.meta.total ?? 0) / PAGE_SIZE));

  const clearFilter = () => {
    setStatus('');
    setPage(1);
  };

  return (
    <section className="panel" aria-labelledby="tasks-title" aria-busy={tasks.isFetching}>
      <div className="section-heading">
        <div>
          <h2 id="tasks-title">Tareas</h2>
          <p className="hint">Creá, filtrá y movete por los estados válidos de cada tarea.</p>
        </div>
        {tasks.isFetching && !tasks.isLoading && <span className="hint">Actualizando…</span>}
      </div>

      <CreateTaskForm />

      <div className="task-toolbar">
        <span className="task-toolbar-label" id="task-status-filter-label">Filtrar por estado</span>
        <div className="segmented" role="group" aria-labelledby="task-status-filter-label">
          {STATUS_FILTERS.map((option) => (
            <button
              key={option.value || 'all'}
              type="button"
              aria-pressed={status === option.value}
              onClick={() => {
                setStatus(option.value);
                setPage(1);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {tasks.isLoading && <LoadingTasks />}
      {tasks.isError && (
        <div className="error" role="alert">
          <p>{errorMessage(tasks.error)}</p>
          <button type="button" className="ghost" onClick={() => { void tasks.refetch(); }}>Reintentar</button>
        </div>
      )}
      {!tasks.isLoading && !tasks.isError && tasks.data?.data.length === 0 && (
        <div className="empty">
          <p>
            {status
              ? 'No hay tareas en este estado.'
              : 'Todavía no hay tareas. Creá la primera desde el formulario de arriba.'}
          </p>
          {status && (
            <button type="button" className="ghost" onClick={clearFilter}>Ver todas</button>
          )}
        </div>
      )}

      {tasks.data && tasks.data.data.length > 0 && (
        <ul className="task-list">
          {tasks.data.data.map((task) => <TaskItem key={task.id} task={task} />)}
        </ul>
      )}

      {tasks.data && tasks.data.meta.total > 0 && (
        <nav className="pagination" aria-label="Paginación de tareas">
          <button
            type="button"
            className="ghost"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page === 1 || tasks.isFetching}
          >
            Anterior
          </button>
          <span>Página {page} de {totalPages} · {tasks.data.meta.total} tareas</span>
          <button
            type="button"
            className="ghost"
            onClick={() => setPage((current) => current + 1)}
            disabled={page >= totalPages || tasks.isFetching}
          >
            Siguiente
          </button>
        </nav>
      )}
    </section>
  );
}
