from app.domain import TaskPriority, TaskStatus
from app.metrics import compute_metrics, format_csv
from tests.helpers import make_task


def test_empty_metrics_match_contract():
    assert compute_metrics([]) == {
        "totalTasks": 0,
        "pending": 0,
        "inProgress": 0,
        "completed": 0,
        "cancelled": 0,
        "completionRate": 0,
        "averageResolutionMinutes": None,
        "averageResolutionHours": None,
        "byPriority": {"low": 0, "medium": 0, "high": 0},
    }


def test_mixed_statuses_and_priorities():
    tasks = [
        make_task("1", status=TaskStatus.PENDING, priority=TaskPriority.LOW),
        make_task("2", status=TaskStatus.IN_PROGRESS),
        make_task("3", status=TaskStatus.COMPLETED, priority=TaskPriority.HIGH),
        make_task("4", status=TaskStatus.CANCELLED),
    ]
    metrics = compute_metrics(tasks)
    assert metrics["totalTasks"] == 4
    assert metrics["pending"] == 1
    assert metrics["inProgress"] == 1
    assert metrics["completed"] == 1
    assert metrics["cancelled"] == 1
    assert metrics["completionRate"] == 0.25
    assert metrics["averageResolutionMinutes"] is None
    assert metrics["byPriority"] == {"low": 1, "medium": 2, "high": 1}


def test_average_resolution_uses_only_completed_tasks_with_timestamps():
    tasks = [
        make_task(
            "1",
            status=TaskStatus.COMPLETED,
            completed_at="2026-01-01T00:30:00Z",
        ),
        make_task(
            "2",
            status=TaskStatus.COMPLETED,
            completed_at="2026-01-01T01:30:00Z",
        ),
        make_task("3", status=TaskStatus.PENDING),
    ]
    metrics = compute_metrics(tasks)
    assert metrics["averageResolutionMinutes"] == 60
    assert metrics["averageResolutionHours"] == 1


def test_rounding_is_two_decimals():
    tasks = [
        make_task(
            "1",
            status=TaskStatus.COMPLETED,
            completed_at="2026-01-01T00:01:00Z",
        ),
        make_task("2"),
        make_task("3"),
    ]
    metrics = compute_metrics(tasks)
    assert metrics["completionRate"] == 0.33
    assert metrics["averageResolutionMinutes"] == 1
    assert metrics["averageResolutionHours"] == 0.02


def test_naive_and_aware_timestamps_are_compatible():
    task = make_task(
        status=TaskStatus.COMPLETED,
        created_at="2026-01-01T00:00:00",
        completed_at="2026-01-01T01:00:00Z",
    )
    assert compute_metrics([task])["averageResolutionMinutes"] == 60


def test_csv_has_flat_ordered_rows_and_empty_null_values():
    assert format_csv(compute_metrics([])) == (
        "metric,value\n"
        "totalTasks,0\n"
        "pending,0\n"
        "inProgress,0\n"
        "completed,0\n"
        "cancelled,0\n"
        "completionRate,0\n"
        "averageResolutionMinutes,\n"
        "averageResolutionHours,\n"
        "byPriority.low,0\n"
        "byPriority.medium,0\n"
        "byPriority.high,0\n"
    )
