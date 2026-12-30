import asyncio
import json

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.projection import InMemoryProjectionStore
from tests.helpers import make_task


def client_for(tmp_path):
    store = InMemoryProjectionStore()
    settings = Settings(
        reports_dir=str(tmp_path),
        consumer_enabled=False,
        report_source="events",
    )
    return TestClient(create_app(settings, projection=store)), store


def test_health_reports_stopped_consumer_when_disabled(tmp_path):
    client, _ = client_for(tmp_path)
    with client:
        response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "consumer": "stopped"}


def test_summary_json_uses_projection(tmp_path):
    client, store = client_for(tmp_path)
    asyncio.run(store.upsert(make_task()))
    with client:
        response = client.get("/reports/summary?format=json")
    assert response.status_code == 200
    body = response.json()
    assert body["format"] == "json"
    assert body["metrics"]["totalTasks"] == 1
    assert "content" not in body


def test_summary_csv_returns_inline_content_without_file(tmp_path):
    client, _ = client_for(tmp_path)
    with client:
        response = client.get("/reports/summary", params={"format": "csv"})
    assert response.status_code == 200
    assert response.json()["content"].startswith("metric,value\n")
    assert list(tmp_path.iterdir()) == []


def test_post_report_persists_requested_format(tmp_path):
    client, _ = client_for(tmp_path)
    with client:
        response = client.post("/reports", json={"format": "json"})
    assert response.status_code == 200
    report = response.json()
    path = tmp_path / f"{report['reportId']}.json"
    assert json.loads(path.read_text()) == report


def test_invalid_report_formats_return_422(tmp_path):
    client, _ = client_for(tmp_path)
    with client:
        post_response = client.post("/reports", json={"format": "xml"})
        get_response = client.get("/reports/summary?format=xml")
        missing_response = client.post("/reports", json={})
    assert post_response.status_code == 422
    assert get_response.status_code == 422
    assert missing_response.status_code == 422
