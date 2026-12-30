"""Redis Streams consumer with idempotent handlers and safe acknowledgements."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable, Mapping
from typing import Any

from redis import asyncio as redis_asyncio
from redis.exceptions import ResponseError

from .config import Settings
from .domain import TaskSnapshot
from .notifications import NotificationChannel
from .projection import ProjectionStore

logger = logging.getLogger(__name__)


class RedisStreamConsumer:
    def __init__(
        self,
        settings: Settings,
        projection: ProjectionStore,
        notifications: NotificationChannel,
        redis_client: redis_asyncio.Redis | None = None,
    ) -> None:
        self._settings = settings
        self._projection = projection
        self._notifications = notifications
        self._redis = redis_client
        self._owns_redis = redis_client is None
        self._stop_event = asyncio.Event()
        self._status = "stopped"
        self._handlers: dict[
            str, Callable[[Mapping[str, Any]], Awaitable[None]]
        ] = {
            "task.created": self._upsert,
            "task.updated": self._upsert,
            "task.status_changed": self._upsert,
            "task.completed": self._complete,
            "task.deleted": self._delete,
        }

    @property
    def status(self) -> str:
        return self._status

    async def _upsert(self, payload: Mapping[str, Any]) -> None:
        await self._projection.upsert(TaskSnapshot.from_dict(payload))

    async def _delete(self, payload: Mapping[str, Any]) -> None:
        task_id = payload.get("taskId")
        if not isinstance(task_id, str) or not task_id:
            raise ValueError("task.deleted requires a non-empty payload.taskId")
        await self._projection.delete(task_id)

    async def _complete(self, payload: Mapping[str, Any]) -> None:
        task = TaskSnapshot.from_dict(payload)
        await self._projection.upsert(task)
        try:
            await self._notifications.notify(task)
        except Exception:
            # Notification delivery is best-effort and must not poison the event.
            logger.exception("notification failed for completed task %s", task.id)

    async def handle_event(self, event: Mapping[str, Any]) -> None:
        event_type = event.get("type")
        payload = event.get("payload")
        if not isinstance(event_type, str) or event_type not in self._handlers:
            raise ValueError(f"Unsupported event type: {event_type!r}")
        if not isinstance(payload, Mapping):
            raise ValueError("Event payload must be an object")
        await self._handlers[event_type](payload)

    @staticmethod
    def _event_from_fields(fields: Mapping[Any, Any]) -> Mapping[str, Any]:
        raw_event = fields.get("event", fields.get(b"event"))
        if isinstance(raw_event, bytes):
            raw_event = raw_event.decode("utf-8")
        if not isinstance(raw_event, str):
            raise ValueError("Stream entry must contain an event string")
        event = json.loads(raw_event)
        if not isinstance(event, Mapping):
            raise ValueError("Event JSON must be an object")
        return event

    async def process_entry(
        self, message_id: str | bytes, fields: Mapping[Any, Any]
    ) -> bool:
        """Handle and ACK one entry; malformed/failed entries remain unacknowledged."""
        try:
            event = self._event_from_fields(fields)
            await self.handle_event(event)
        except Exception:
            logger.exception("could not handle stream entry %r", message_id)
            return False
        if self._redis is None:
            raise RuntimeError("Redis client is not initialized")
        await self._redis.xack(
            self._settings.events_stream,
            self._settings.events_consumer_group,
            message_id,
        )
        return True

    async def _ensure_group(self) -> None:
        if self._redis is None:
            raise RuntimeError("Redis client is not initialized")
        try:
            await self._redis.xgroup_create(
                self._settings.events_stream,
                self._settings.events_consumer_group,
                id="0",
                mkstream=True,
            )
        except ResponseError as exc:
            if "BUSYGROUP" not in str(exc):
                raise

    async def run(self) -> None:
        backoff = 1.0
        self._stop_event.clear()
        self._status = "starting"
        try:
            while not self._stop_event.is_set():
                try:
                    if self._redis is None:
                        self._redis = redis_asyncio.from_url(
                            self._settings.redis_url, decode_responses=True
                        )
                    await self._ensure_group()
                    self._status = "running"
                    backoff = 1.0
                    while not self._stop_event.is_set():
                        response = await self._redis.xreadgroup(
                            self._settings.events_consumer_group,
                            self._settings.consumer_name,
                            {self._settings.events_stream: ">"},
                            count=10,
                            block=5000,
                        )
                        for _stream, entries in response or []:
                            for message_id, fields in entries:
                                if self._stop_event.is_set():
                                    break
                                await self.process_entry(message_id, fields)
                except asyncio.CancelledError:
                    raise
                except Exception:
                    self._status = "starting"
                    logger.exception(
                        "Redis consumer disconnected; reconnecting in %.1f seconds",
                        backoff,
                    )
                    try:
                        await asyncio.wait_for(
                            self._stop_event.wait(), timeout=backoff
                        )
                    except TimeoutError:
                        pass
                    backoff = min(backoff * 2, 30.0)
        finally:
            self._status = "stopped"
            if self._owns_redis and self._redis is not None:
                await self._redis.aclose()
                self._redis = None

    def stop(self) -> None:
        self._stop_event.set()
