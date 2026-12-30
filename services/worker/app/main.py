"""FastAPI HTTP surface and consumer lifecycle."""

from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager
from typing import Literal

import uvicorn
from fastapi import FastAPI, Query
from pydantic import BaseModel
from redis import asyncio as redis_asyncio

from .config import Settings
from .consumer import RedisStreamConsumer
from .notifications import (
    LogNotificationChannel,
    NotificationChannel,
    create_notification_channel,
)
from .projection import ProjectionStore, RedisProjectionStore
from .reports import ReportBuilder


def configure_logging() -> None:
    """Make application INFO logs (notifications, consumer lifecycle) visible.

    Uvicorn configures only its own loggers; without a root handler/level the
    `app.*` loggers stay below the WARNING default and simulated notifications
    never reach container logs.
    """
    level_name = os.environ.get("LOG_LEVEL", "INFO").upper()
    level = getattr(logging, level_name, logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    logging.getLogger("app").setLevel(level)


class ReportRequest(BaseModel):
    format: Literal["json", "csv"]


def create_app(
    settings: Settings | None = None,
    *,
    projection: ProjectionStore | None = None,
    consumer: RedisStreamConsumer | None = None,
    notification_channel: NotificationChannel | None = None,
) -> FastAPI:
    settings = settings or Settings.from_env()
    redis_client = None
    if projection is None:
        redis_client = redis_asyncio.from_url(
            settings.redis_url, decode_responses=True
        )
        projection = RedisProjectionStore(redis_client)
    channel = notification_channel or create_notification_channel(
        settings.notify_channel, settings.notify_webhook_url
    )
    consumer = consumer or RedisStreamConsumer(
        settings, projection, channel, redis_client=redis_client
    )
    report_builder = ReportBuilder(settings, projection)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        consumer_task = None
        if settings.consumer_enabled:
            consumer_task = asyncio.create_task(consumer.run())
        try:
            yield
        finally:
            if consumer_task is not None:
                consumer.stop()
                try:
                    await asyncio.wait_for(
                        asyncio.shield(consumer_task), timeout=6.0
                    )
                except TimeoutError:
                    consumer_task.cancel()
                    try:
                        await consumer_task
                    except asyncio.CancelledError:
                        pass
            if isinstance(channel, LogNotificationChannel):
                pass
            elif hasattr(channel, "aclose"):
                await channel.aclose()
            if redis_client is not None:
                await redis_client.aclose()

    application = FastAPI(title="TaskFlow Worker", lifespan=lifespan)
    application.state.settings = settings
    application.state.projection = projection
    application.state.consumer = consumer
    application.state.report_builder = report_builder

    @application.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "consumer": consumer.status}

    @application.get("/reports/summary")
    async def summary(
        report_format: Literal["json", "csv"] = Query(
            default="json", alias="format"
        ),
    ) -> dict:
        return await report_builder.build(report_format)

    @application.post("/reports")
    async def create_report(request: ReportRequest) -> dict:
        return await report_builder.build(request.format, persist=True)

    return application


configure_logging()
app = create_app()


if __name__ == "__main__":
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=Settings.from_env().worker_port,
    )
