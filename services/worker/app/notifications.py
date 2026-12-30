"""Notification strategies for completed tasks."""

from __future__ import annotations

import logging
from typing import Protocol

import httpx

from .domain import TaskSnapshot

logger = logging.getLogger(__name__)


class NotificationChannel(Protocol):
    async def notify(self, task: TaskSnapshot) -> None: ...


class LogNotificationChannel:
    async def notify(self, task: TaskSnapshot) -> None:
        logger.info(
            "task completed notification: task_id=%s user_id=%s",
            task.id,
            task.user_id,
        )


class WebhookNotificationChannel:
    def __init__(
        self,
        url: str,
        timeout: float = 5.0,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self._url = url
        self._client = client or httpx.AsyncClient(timeout=timeout)

    async def notify(self, task: TaskSnapshot) -> None:
        try:
            response = await self._client.post(
                self._url,
                json={"type": "task.completed", "task": task.to_dict()},
            )
            response.raise_for_status()
        except httpx.HTTPError:
            logger.exception("completed-task webhook failed for task %s", task.id)

    async def aclose(self) -> None:
        await self._client.aclose()


def create_notification_channel(
    channel: str,
    webhook_url: str = "",
    *,
    client: httpx.AsyncClient | None = None,
) -> NotificationChannel:
    if channel == "log":
        return LogNotificationChannel()
    if channel == "webhook" and webhook_url:
        return WebhookNotificationChannel(webhook_url, client=client)
    if channel == "webhook":
        raise ValueError("NOTIFY_WEBHOOK_URL is required for webhook notifications")
    raise ValueError(f"Unsupported notification channel: {channel}")
