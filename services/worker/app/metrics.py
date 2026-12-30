"""Pure report metric calculations and CSV formatting."""

from __future__ import annotations

import csv
import io
from datetime import datetime, timezone
from typing import Iterable

from .domain import TaskPriority, TaskSnapshot, TaskStatus


def _parse_timestamp(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def compute_metrics(tasks: Iterable[TaskSnapshot]) -> dict[str, object]:
    snapshots = list(tasks)
    total = len(snapshots)
    completed = sum(task.status == TaskStatus.COMPLETED for task in snapshots)
    durations = []
    for task in snapshots:
        if task.status != TaskStatus.COMPLETED or task.completed_at is None:
            continue
        elapsed = _parse_timestamp(task.completed_at) - _parse_timestamp(
            task.created_at
        )
        durations.append(elapsed.total_seconds() / 60)

    average_minutes = None
    average_hours = None
    if durations:
        raw_average = sum(durations) / len(durations)
        average_minutes = round(raw_average, 2)
        average_hours = round(raw_average / 60, 2)

    return {
        "totalTasks": total,
        "pending": sum(task.status == TaskStatus.PENDING for task in snapshots),
        "inProgress": sum(
            task.status == TaskStatus.IN_PROGRESS for task in snapshots
        ),
        "completed": completed,
        "cancelled": sum(
            task.status == TaskStatus.CANCELLED for task in snapshots
        ),
        "completionRate": round(completed / total, 2) if total else 0,
        "averageResolutionMinutes": average_minutes,
        "averageResolutionHours": average_hours,
        "byPriority": {
            priority.value: sum(task.priority == priority for task in snapshots)
            for priority in TaskPriority
        },
    }


def format_csv(metrics: dict[str, object]) -> str:
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["metric", "value"])
    for key in (
        "totalTasks",
        "pending",
        "inProgress",
        "completed",
        "cancelled",
        "completionRate",
        "averageResolutionMinutes",
        "averageResolutionHours",
    ):
        writer.writerow([key, metrics[key]])
    priorities = metrics["byPriority"]
    if not isinstance(priorities, dict):
        raise ValueError("byPriority metrics must be a mapping")
    for priority in TaskPriority:
        writer.writerow([f"byPriority.{priority.value}", priorities[priority.value]])
    return output.getvalue()
