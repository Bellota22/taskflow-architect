"""Environment-backed configuration with readable fail-fast validation."""

from __future__ import annotations

import os
import socket
from dataclasses import dataclass, field
from typing import Mapping
from urllib.parse import urlparse


def _consumer_name() -> str:
    return f"worker-{socket.gethostname()}-{os.getpid()}"


def _parse_bool(value: str, name: str) -> bool:
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise ValueError(f"{name} must be a boolean (true/false), got {value!r}")


@dataclass(frozen=True, slots=True)
class Settings:
    redis_url: str = "redis://redis:6379"
    events_stream: str = "taskflow:events"
    events_consumer_group: str = "worker"
    worker_port: int = 8000
    report_source: str = "auto"
    api_url: str = "http://api:3000"
    internal_token: str = ""
    reports_dir: str = "/app/reports"
    notify_channel: str = "log"
    notify_webhook_url: str = ""
    consumer_enabled: bool = True
    consumer_name: str = field(default_factory=_consumer_name)

    @classmethod
    def from_env(cls, environ: Mapping[str, str] | None = None) -> "Settings":
        env = os.environ if environ is None else environ
        defaults = cls()
        try:
            worker_port = int(env.get("WORKER_PORT", "8000"))
        except ValueError as exc:
            raise ValueError("WORKER_PORT must be an integer") from exc

        settings = cls(
            redis_url=env.get("REDIS_URL", defaults.redis_url),
            events_stream=env.get("EVENTS_STREAM", defaults.events_stream),
            events_consumer_group=env.get(
                "EVENTS_CONSUMER_GROUP", defaults.events_consumer_group
            ),
            worker_port=worker_port,
            report_source=env.get("REPORT_SOURCE", defaults.report_source).lower(),
            api_url=env.get("API_URL", defaults.api_url).rstrip("/"),
            internal_token=env.get("INTERNAL_TOKEN", ""),
            reports_dir=env.get("REPORTS_DIR", defaults.reports_dir),
            notify_channel=env.get("NOTIFY_CHANNEL", defaults.notify_channel).lower(),
            notify_webhook_url=env.get("NOTIFY_WEBHOOK_URL", ""),
            consumer_enabled=_parse_bool(
                env.get("CONSUMER_ENABLED", "true"), "CONSUMER_ENABLED"
            ),
        )
        settings.validate()
        return settings

    def validate(self) -> None:
        required = {
            "REDIS_URL": self.redis_url,
            "EVENTS_STREAM": self.events_stream,
            "EVENTS_CONSUMER_GROUP": self.events_consumer_group,
            "REPORTS_DIR": self.reports_dir,
        }
        for name, value in required.items():
            if not value.strip():
                raise ValueError(f"{name} must not be empty")
        if not 1 <= self.worker_port <= 65535:
            raise ValueError("WORKER_PORT must be between 1 and 65535")
        if self.report_source not in {"auto", "events", "api"}:
            raise ValueError("REPORT_SOURCE must be one of: auto, events, api")
        if self.notify_channel not in {"log", "webhook"}:
            raise ValueError("NOTIFY_CHANNEL must be one of: log, webhook")
        if self.report_source == "api" and not self.api_url:
            raise ValueError("API_URL is required when REPORT_SOURCE=api")
        if self.report_source == "api" and not self.internal_token:
            raise ValueError("INTERNAL_TOKEN is required when REPORT_SOURCE=api")
        if self.notify_channel == "webhook":
            parsed = urlparse(self.notify_webhook_url)
            if parsed.scheme not in {"http", "https"} or not parsed.netloc:
                raise ValueError(
                    "NOTIFY_WEBHOOK_URL must be an absolute HTTP(S) URL "
                    "when NOTIFY_CHANNEL=webhook"
                )
