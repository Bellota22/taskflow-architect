import asyncio
import logging

import httpx
import pytest

from app.notifications import (
    LogNotificationChannel,
    WebhookNotificationChannel,
    create_notification_channel,
)
from tests.helpers import make_task


def test_channel_factory_selects_log_and_webhook():
    assert isinstance(create_notification_channel("log"), LogNotificationChannel)
    channel = create_notification_channel("webhook", "https://example.test/hook")
    assert isinstance(channel, WebhookNotificationChannel)
    asyncio.run(channel.aclose())


def test_channel_factory_rejects_missing_webhook_and_unknown_channel():
    with pytest.raises(ValueError, match="NOTIFY_WEBHOOK_URL"):
        create_notification_channel("webhook")
    with pytest.raises(ValueError, match="Unsupported"):
        create_notification_channel("email")


def test_log_channel_logs_task_and_user_ids(caplog):
    async def scenario():
        with caplog.at_level(logging.INFO, logger="app.notifications"):
            await LogNotificationChannel().notify(make_task(task_id="task-42", user_id="user-7"))

    asyncio.run(scenario())
    assert "task completed notification: task_id=task-42 user_id=user-7" in caplog.text


def test_webhook_posts_completed_task_payload():
    requests = []

    def handler(request):
        requests.append(request)
        return httpx.Response(204)

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            channel = WebhookNotificationChannel(
                "https://example.test/hook", client=client
            )
            task = make_task()
            await channel.notify(task)
            assert requests[0].url == "https://example.test/hook"
            assert requests[0].read()  # body is available after transport handling

    asyncio.run(scenario())


def test_webhook_http_error_is_logged_not_raised(caplog):
    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(lambda request: httpx.Response(500))
        ) as client:
            channel = WebhookNotificationChannel(
                "https://example.test/hook", client=client
            )
            with caplog.at_level(logging.ERROR):
                await channel.notify(make_task())

    asyncio.run(scenario())
    assert "completed-task webhook failed" in caplog.text
