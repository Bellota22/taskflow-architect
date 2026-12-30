"""Idempotent task projection backed by Redis or an in-memory test double."""

from __future__ import annotations

import json
from typing import Protocol

from redis.asyncio import Redis

from .domain import TaskSnapshot


class ProjectionStore(Protocol):
    async def upsert(self, task: TaskSnapshot) -> None: ...

    async def delete(self, task_id: str) -> None: ...

    async def list(self) -> list[TaskSnapshot]: ...


class RedisProjectionStore:
    def __init__(self, redis: Redis, key: str = "taskflow:projection") -> None:
        self._redis = redis
        self._key = key

    async def upsert(self, task: TaskSnapshot) -> None:
        value = json.dumps(task.to_dict(), separators=(",", ":"), ensure_ascii=False)
        await self._redis.hset(self._key, task.id, value)

    async def delete(self, task_id: str) -> None:
        await self._redis.hdel(self._key, task_id)

    async def list(self) -> list[TaskSnapshot]:
        values = await self._redis.hgetall(self._key)
        tasks = []
        for value in values.values():
            if isinstance(value, bytes):
                value = value.decode("utf-8")
            tasks.append(TaskSnapshot.from_dict(json.loads(value)))
        return sorted(tasks, key=lambda task: task.id)


class InMemoryProjectionStore:
    def __init__(self) -> None:
        self._tasks: dict[str, TaskSnapshot] = {}

    async def upsert(self, task: TaskSnapshot) -> None:
        self._tasks[task.id] = task

    async def delete(self, task_id: str) -> None:
        self._tasks.pop(task_id, None)

    async def list(self) -> list[TaskSnapshot]:
        return sorted(self._tasks.values(), key=lambda task: task.id)
