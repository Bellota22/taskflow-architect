import asyncio
import json

import pytest

from app.config import Settings
from app.consumer import RedisStreamConsumer
from app.domain import TaskStatus
from app.projection import InMemoryProjectionStore
from tests.helpers import make_event, make_task


class RecordingNotifications:
    def __init__(self, error=None):
        self.tasks = []
        self.error = error

    async def notify(self, task):
        self.tasks.append(task)
        if self.error:
            raise self.error


class FakeAckRedis:
    def __init__(self):
        self.acks = []

    async def xack(self, stream, group, message_id):
        self.acks.append((stream, group, message_id))


def consumer_context(notifications=None):
    store = InMemoryProjectionStore()
    notifications = notifications or RecordingNotifications()
    redis = FakeAckRedis()
    consumer = RedisStreamConsumer(Settings(), store, notifications, redis)
    return store, notifications, redis, consumer


def process(consumer, event, message_id="1-0"):
    return asyncio.run(
        consumer.process_entry(message_id, {"event": json.dumps(event)})
    )


def test_created_upserts_snapshot_and_acks():
    store, notifications, redis, consumer = consumer_context()
    task = make_task()
    assert process(consumer, make_event("task.created", task)) is True
    assert asyncio.run(store.list()) == [task]
    assert notifications.tasks == []
    assert redis.acks == [("taskflow:events", "worker", "1-0")]


def test_updated_replaces_snapshot_without_notification():
    store, notifications, redis, consumer = consumer_context()
    asyncio.run(store.upsert(make_task(title="Old")))
    updated = make_task(title="New")
    assert process(consumer, make_event("task.updated", updated)) is True
    assert asyncio.run(store.list()) == [updated]
    assert notifications.tasks == []


def test_status_changed_updates_without_notification():
    store, notifications, redis, consumer = consumer_context()
    task = make_task(status=TaskStatus.IN_PROGRESS)
    assert process(consumer, make_event("task.status_changed", task)) is True
    assert asyncio.run(store.list()) == [task]
    assert notifications.tasks == []


def test_completed_upserts_notifies_and_acks():
    store, notifications, redis, consumer = consumer_context()
    task = make_task(
        status=TaskStatus.COMPLETED, completed_at="2026-01-01T01:00:00Z"
    )
    assert process(consumer, make_event("task.completed", task)) is True
    assert asyncio.run(store.list()) == [task]
    assert notifications.tasks == [task]
    assert len(redis.acks) == 1


def test_notification_failure_does_not_prevent_ack():
    notifications = RecordingNotifications(RuntimeError("webhook unavailable"))
    store, _, redis, consumer = consumer_context(notifications)
    task = make_task(status=TaskStatus.COMPLETED)
    assert process(consumer, make_event("task.completed", task)) is True
    assert len(redis.acks) == 1


def test_deleted_removes_snapshot_without_notification():
    store, notifications, redis, consumer = consumer_context()
    task = make_task()
    asyncio.run(store.upsert(task))
    event = {"type": "task.deleted", "payload": {"taskId": task.id}}
    assert process(consumer, event) is True
    assert asyncio.run(store.list()) == []
    assert notifications.tasks == []


@pytest.mark.parametrize(
    "fields",
    [
        {"event": "not-json"},
        {"event": "[]"},
        {"unexpected": "{}"},
    ],
)
def test_malformed_entries_do_not_crash_or_ack(fields):
    store, _, redis, consumer = consumer_context()
    assert asyncio.run(consumer.process_entry("bad-1", fields)) is False
    assert asyncio.run(store.list()) == []
    assert redis.acks == []


def test_invalid_or_unknown_events_remain_unacknowledged():
    _, _, redis, consumer = consumer_context()
    assert process(consumer, {"type": "task.unknown", "payload": {}}) is False
    assert process(consumer, {"type": "task.created", "payload": {}}) is False
    assert redis.acks == []
