import type { ActivityEvent } from './types';

export interface CompletionNotice {
  eventId: string;
  taskId: string;
  title: string;
}

export function seenEventIds(
  events: readonly ActivityEvent[],
  previous: ReadonlySet<string> = new Set<string>(),
): Set<string> {
  const ids = new Set(previous);
  for (const event of events) ids.add(event.eventId);
  return ids;
}

export function newCompletedNotices(
  seen: ReadonlySet<string>,
  events: readonly ActivityEvent[],
): CompletionNotice[] {
  const notices: CompletionNotice[] = [];
  for (const event of events) {
    if (event.type !== 'task.completed' || seen.has(event.eventId)) continue;
    notices.push({
      eventId: event.eventId,
      taskId: event.taskId,
      title: event.title || event.taskId,
    });
  }
  return notices;
}
