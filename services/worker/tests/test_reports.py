import asyncio
import json

import httpx

from app.config import Settings
from app.domain import TaskStatus
from app.projection import InMemoryProjectionStore
from app.reports import ReportBuilder
from tests.helpers import make_task


def settings_for(tmp_path, **overrides):
    values = {
        "reports_dir": str(tmp_path),
        "consumer_enabled": False,
        "api_url": "http://api:3000",
        "internal_token": "test-token",
    }
    values.update(overrides)
    return Settings(**values)


def test_json_report_envelope_and_file(tmp_path):
    async def scenario():
        store = InMemoryProjectionStore()
        await store.upsert(make_task())
        builder = ReportBuilder(settings_for(tmp_path), store)
        report = await builder.build("json", persist=True)
        assert report["reportId"].startswith("rpt-")
        assert report["generatedAt"].endswith("Z")
        assert report["format"] == "json"
        assert report["metrics"]["totalTasks"] == 1
        assert "content" not in report
        path = tmp_path / f"{report['reportId']}.json"
        assert json.loads(path.read_text()) == report

    asyncio.run(scenario())


def test_csv_report_content_and_file(tmp_path):
    async def scenario():
        builder = ReportBuilder(settings_for(tmp_path), InMemoryProjectionStore())
        report = await builder.build("csv", persist=True)
        assert report["content"].startswith("metric,value\ntotalTasks,0\n")
        assert (tmp_path / f"{report['reportId']}.csv").read_text() == report["content"]

    asyncio.run(scenario())


def test_summary_report_does_not_write_file(tmp_path):
    async def scenario():
        builder = ReportBuilder(settings_for(tmp_path), InMemoryProjectionStore())
        await builder.build("json")
        assert list(tmp_path.iterdir()) == []

    asyncio.run(scenario())


def test_empty_auto_projection_seeds_from_api(tmp_path):
    requests = []
    task = make_task(
        "seeded", status=TaskStatus.COMPLETED, completed_at="2026-01-01T01:00:00Z"
    )

    def handler(request):
        requests.append(request)
        return httpx.Response(200, json={"tasks": [task.to_dict()]})

    async def scenario():
        store = InMemoryProjectionStore()
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler)
        ) as client:
            builder = ReportBuilder(settings_for(tmp_path), store, client)
            report = await builder.build("json")
        assert report["metrics"]["completed"] == 1
        assert await store.list() == [task]

    asyncio.run(scenario())
    assert requests[0].url == "http://api:3000/api/v1/internal/tasks/snapshot"
    assert requests[0].headers["x-internal-token"] == "test-token"


def test_seed_http_error_is_swallowed(tmp_path):
    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(lambda request: httpx.Response(503))
        ) as client:
            builder = ReportBuilder(
                settings_for(tmp_path), InMemoryProjectionStore(), client
            )
            report = await builder.build("json")
        assert report["metrics"]["totalTasks"] == 0

    asyncio.run(scenario())


def test_seed_is_skipped_when_projection_has_events(tmp_path):
    called = False

    def handler(request):
        nonlocal called
        called = True
        return httpx.Response(500)

    async def scenario():
        store = InMemoryProjectionStore()
        await store.upsert(make_task())
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler)
        ) as client:
            builder = ReportBuilder(settings_for(tmp_path), store, client)
            report = await builder.build("json")
        assert report["metrics"]["totalTasks"] == 1

    asyncio.run(scenario())
    assert called is False
