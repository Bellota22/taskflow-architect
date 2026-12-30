"""Report envelope generation, optional API seeding, and file persistence."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import httpx

from .config import Settings
from .domain import TaskSnapshot
from .metrics import compute_metrics, format_csv
from .projection import ProjectionStore

logger = logging.getLogger(__name__)


class ReportBuilder:
    def __init__(
        self,
        settings: Settings,
        projection: ProjectionStore,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._projection = projection
        self._client = client

    async def _seed_from_api(self) -> None:
        url = f"{self._settings.api_url}/api/v1/internal/tasks/snapshot"
        headers = {"x-internal-token": self._settings.internal_token}
        if self._client is not None:
            response = await self._client.get(url, headers=headers)
        else:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(url, headers=headers)
        response.raise_for_status()
        body = response.json()
        if not isinstance(body, dict) or not isinstance(body.get("tasks"), list):
            raise ValueError("Snapshot response must contain a tasks array")
        tasks = [TaskSnapshot.from_dict(item) for item in body["tasks"]]
        for task in tasks:
            await self._projection.upsert(task)

    async def _seed_if_needed(self, tasks: list[TaskSnapshot]) -> None:
        if (
            tasks
            or self._settings.report_source != "auto"
            or not self._settings.api_url
            or not self._settings.internal_token
        ):
            return
        try:
            await self._seed_from_api()
        except Exception:
            logger.warning("could not seed projection from API", exc_info=True)

    async def build(self, report_format: str, *, persist: bool = False) -> dict:
        if report_format not in {"json", "csv"}:
            raise ValueError("Report format must be json or csv")
        tasks = await self._projection.list()
        await self._seed_if_needed(tasks)
        if not tasks:
            tasks = await self._projection.list()
        metrics = compute_metrics(tasks)
        report_id = f"rpt-{uuid4()}"
        envelope = {
            "reportId": report_id,
            "generatedAt": datetime.now(timezone.utc)
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z"),
            "format": report_format,
            "metrics": metrics,
        }
        if report_format == "csv":
            envelope["content"] = format_csv(metrics)
        if persist:
            self._write(envelope)
        return envelope

    def _write(self, envelope: dict) -> Path:
        directory = Path(self._settings.reports_dir)
        directory.mkdir(parents=True, exist_ok=True)
        report_format = envelope["format"]
        path = directory / f"{envelope['reportId']}.{report_format}"
        if report_format == "csv":
            content = envelope["content"]
        else:
            content = json.dumps(envelope, indent=2, ensure_ascii=False) + "\n"
        path.write_text(content, encoding="utf-8")
        return path
