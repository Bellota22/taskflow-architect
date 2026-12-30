from __future__ import annotations

from app.domain import TaskPriority, TaskSnapshot, TaskStatus


def make_task(
    task_id: str = "task-1",
    *,
    title: str = "Example task",
    status: TaskStatus = TaskStatus.PENDING,
    priority: TaskPriority = TaskPriority.MEDIUM,
    created_at: str = "2026-01-01T00:00:00Z",
    completed_at: str | None = None,
    user_id: str = "user-1",
) -> TaskSnapshot:
    return TaskSnapshot(
        id=task_id,
        title=title,
        status=status,
        priority=priority,
        created_at=created_at,
        completed_at=completed_at,
        user_id=user_id,
    )


def make_payload(task: TaskSnapshot) -> dict:
    payload = task.to_dict()
    payload["taskId"] = payload.pop("id")
    return payload


def make_event(event_type: str, task: TaskSnapshot) -> dict:
    return {
        "eventId": "event-1",
        "type": event_type,
        "occurredAt": "2026-01-01T00:00:00Z",
        "payload": make_payload(task),
    }
