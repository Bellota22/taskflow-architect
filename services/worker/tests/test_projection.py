import asyncio
import json

from app.projection import InMemoryProjectionStore, RedisProjectionStore
from tests.helpers import make_task


def test_in_memory_upsert_is_idempotent_and_replaces_snapshot():
    async def scenario():
        store = InMemoryProjectionStore()
        original = make_task(title="Before")
        updated = make_task(title="After")
        await store.upsert(original)
        await store.upsert(original)
        await store.upsert(updated)
        assert await store.list() == [updated]

    asyncio.run(scenario())


def test_in_memory_delete_is_idempotent_and_list_is_sorted():
    async def scenario():
        store = InMemoryProjectionStore()
        await store.upsert(make_task("b"))
        await store.upsert(make_task("a"))
        await store.delete("b")
        await store.delete("b")
        await store.delete("missing")
        assert [task.id for task in await store.list()] == ["a"]

    asyncio.run(scenario())


class FakeRedisHash:
    def __init__(self):
        self.values = {}

    async def hset(self, key, field, value):
        self.values[field] = value.encode("utf-8")

    async def hdel(self, key, field):
        self.values.pop(field, None)

    async def hgetall(self, key):
        return dict(self.values)


def test_redis_projection_serializes_contract_fields_and_decodes_bytes():
    async def scenario():
        redis = FakeRedisHash()
        store = RedisProjectionStore(redis)
        task = make_task()
        await store.upsert(task)
        raw = json.loads(redis.values[task.id])
        assert set(raw) == {
            "id",
            "title",
            "status",
            "priority",
            "createdAt",
            "completedAt",
            "userId",
        }
        assert await store.list() == [task]
        await store.delete(task.id)
        assert await store.list() == []

    asyncio.run(scenario())
