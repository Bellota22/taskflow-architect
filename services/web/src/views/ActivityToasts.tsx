import { useEffect, useRef, useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { newCompletedNotices, seenEventIds } from '../lib/activity-notifications';
import { playCompletionChime } from '../lib/sound';
import type { ActivitySnapshot } from '../lib/types';

interface Toast {
  id: string;
  title: string;
  message: string;
}

interface ActivityToastsProps {
  activity: UseQueryResult<ActivitySnapshot, Error>;
  soundEnabled: boolean;
}

const TOAST_DURATION_MS = 6000;

export function ActivityToasts({ activity, soundEnabled }: ActivityToastsProps) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seenRef = useRef<Set<string> | null>(null);
  const timersRef = useRef<Map<string, number>>(new Map());
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const dismiss = (id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  };

  useEffect(() => {
    const data = activity.data;
    if (!data) return;

    if (seenRef.current === null) {
      // Initial load: record existing events without replaying history as toasts.
      seenRef.current = seenEventIds(data.events);
      return;
    }

    const fresh = newCompletedNotices(seenRef.current, data.events);
    seenRef.current = seenEventIds(data.events, seenRef.current);
    if (fresh.length === 0) return;

    if (soundRef.current) playCompletionChime();
    setToasts((current) => {
      const additions = fresh.map((notice) => ({
        id: notice.eventId,
        title: 'Tarea completada',
        message: notice.title,
      }));
      const merged = [...current];
      for (const addition of additions) {
        if (!merged.some((toast) => toast.id === addition.id)) merged.push(addition);
      }
      return merged.slice(-3);
    });

    for (const notice of fresh) {
      const existing = timersRef.current.get(notice.eventId);
      if (existing !== undefined) window.clearTimeout(existing);
      const timer = window.setTimeout(() => {
        timersRef.current.delete(notice.eventId);
        setToasts((current) => current.filter((toast) => toast.id !== notice.eventId));
      }, TOAST_DURATION_MS);
      timersRef.current.set(notice.eventId, timer);
    }
  }, [activity.data]);

  useEffect(() => () => {
    for (const timer of timersRef.current.values()) window.clearTimeout(timer);
    timersRef.current.clear();
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div className="toast" key={toast.id}>
          <span className="toast-dot" aria-hidden="true" />
          <div className="toast-body">
            <p className="toast-title">{toast.title}</p>
            <p className="toast-message">{toast.message}</p>
          </div>
          <button
            type="button"
            className="toast-close"
            aria-label={`Cerrar notificación: ${toast.message}`}
            onClick={() => dismiss(toast.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
