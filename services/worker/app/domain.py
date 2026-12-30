"""Small domain model shared by events, projections, and reports."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import Any, Mapping


class TaskStatus(StrEnum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class TaskPriority(StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


@dataclass(frozen=True, slots=True)
class TaskSnapshot:
    id: str
    title: str
    status: TaskStatus
    priority: TaskPriority
    created_at: str
    completed_at: str | None
    user_id: str

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> "TaskSnapshot":
        if not isinstance(data, Mapping):
            raise ValueError("Task payload must be an object")
        task_id = data.get("taskId", data.get("id"))
        title = data.get("title")
        created_at = data.get("createdAt")
        completed_at = data.get("completedAt")
        user_id = data.get("userId")
        for name, value in {
            "taskId": task_id,
            "title": title,
            "createdAt": created_at,
            "userId": user_id,
        }.items():
            if not isinstance(value, str) or not value:
                raise ValueError(f"Task {name} must be a non-empty string")
        if completed_at is not None and not isinstance(completed_at, str):
            raise ValueError("Task completedAt must be a string or null")
        try:
            status = TaskStatus(data.get("status"))
            priority = TaskPriority(data.get("priority"))
        except ValueError as exc:
            raise ValueError("Task has an invalid status or priority") from exc
        return cls(
            id=task_id,
            title=title,
            status=status,
            priority=priority,
            created_at=created_at,
            completed_at=completed_at,
            user_id=user_id,
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "title": self.title,
            "status": self.status.value,
            "priority": self.priority.value,
            "createdAt": self.created_at,
            "completedAt": self.completed_at,
            "userId": self.user_id,
        }
