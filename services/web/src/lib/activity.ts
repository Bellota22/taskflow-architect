const EVENT_LABELS: Record<string, string> = {
  'task.created': 'Tarea creada',
  'task.updated': 'Tarea editada',
  'task.status_changed': 'Estado cambiado',
  'task.completed': 'Tarea completada',
  'task.deleted': 'Tarea eliminada',
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  in_progress: 'En curso',
  completed: 'Completada',
  cancelled: 'Cancelada',
};

export function eventLabel(type: string): string {
  return EVENT_LABELS[type] ?? type;
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

export function formatActivityTime(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
