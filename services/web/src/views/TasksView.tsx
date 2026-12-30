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
            maxLength={1000}
            rows={2}
          />
        </div>
        <div className="field">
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
      </div>
      {validationError && <p className="field-error" role="alert">{validationError}</p>}
      {create.error && <p className="error" role="alert">{errorMessage(create.error)}</p>}
      <button type="submit" className="primary" disabled={create.isPending}>
        {create.isPending ? 'Creando…' : 'Crear tarea'}
      </button>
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
            <button type="button" onClick={() => setEditing(false)} disabled={update.isPending}>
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
                {STATUS_LABELS[task.status]} · Prioridad {PRIORITY_LABELS[task.priority]}
              </p>
            </div>
            <span className={`status status-${task.status}`}>{STATUS_LABELS[task.status]}</span>
          </div>
          {task.description && <p className="task-description">{task.description}</p>}

          <div className="actions" aria-label={`Acciones para ${task.title}`}>
            {ALLOWED_TRANSITIONS[task.status].map((nextStatus) => (
              <button
                type="button"
                key={nextStatus}
                onClick={() => changeStatus.mutate({ id: task.id, status: nextStatus })}
                disabled={changeStatus.isPending}
              >
                {STATUS_ACTION_LABELS[nextStatus]}
              </button>
            ))}
            <button type="button" onClick={startEditing} disabled={changeStatus.isPending}>
              Editar
            </button>
            <button type="button" className="danger" onClick={() => setConfirmingDelete(true)}>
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
                <button type="button" onClick={() => setConfirmingDelete(false)} disabled={remove.isPending}>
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

  return (
    <section className="panel" aria-labelledby="tasks-title" aria-busy={tasks.isFetching}>
      <div className="section-heading">
        <h2 id="tasks-title">Tareas</h2>
        {tasks.isFetching && !tasks.isLoading && <span className="hint">Actualizando…</span>}
      </div>

      <CreateTaskForm />

      <div className="task-filter">
        <label htmlFor="task-status-filter">Filtrar por estado</label>
        <select
          id="task-status-filter"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as TaskStatus | '');
            setPage(1);
          }}
        >
          <option value="">Todos</option>
          <option value="pending">Pendientes</option>
          <option value="in_progress">En curso</option>
          <option value="completed">Completadas</option>
          <option value="cancelled">Canceladas</option>
        </select>
      </div>

      {tasks.isLoading && <p role="status">Cargando tareas…</p>}
      {tasks.isError && (
        <div className="error" role="alert">
          <p>{errorMessage(tasks.error)}</p>
          <button type="button" onClick={() => { void tasks.refetch(); }}>Reintentar</button>
        </div>
      )}
      {!tasks.isLoading && !tasks.isError && tasks.data?.data.length === 0 && (
        <p className="empty">No hay tareas para este filtro. Creá la primera desde el formulario.</p>
      )}

      {tasks.data && tasks.data.data.length > 0 && (
        <ul className="task-list">
          {tasks.data.data.map((task) => <TaskItem key={task.id} task={task} />)}
        </ul>
      )}

      {tasks.data && (
        <nav className="pagination" aria-label="Paginación de tareas">
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page === 1 || tasks.isFetching}
          >
            Anterior
          </button>
          <span>Página {page} de {totalPages} · {tasks.data.meta.total} tareas</span>
          <button
            type="button"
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
