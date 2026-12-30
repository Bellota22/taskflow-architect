const EVENT_LABELS: Record<string, string> = {
  'task.created': 'Tarea creada',
  'task.updated': 'Tarea editada',
  'task.status_changed': 'Estado cambiado',
  'task.completed': 'Tarea completada',
  'task.deleted': 'Tarea eliminada',
};

export function eventLabel(type: string): string {
  return EVENT_LABELS[type] ?? type;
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
