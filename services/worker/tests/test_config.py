import pytest

from app.config import Settings


def test_contract_defaults_do_not_hardcode_internal_token():
    settings = Settings.from_env({})
    assert settings.redis_url == "redis://redis:6379"
    assert settings.events_stream == "taskflow:events"
    assert settings.events_consumer_group == "worker"
    assert settings.worker_port == 8000
    assert settings.internal_token == ""
    assert settings.consumer_enabled is True


@pytest.mark.parametrize("port", ["not-a-number", "0", "65536"])
def test_invalid_worker_port_fails_fast(port):
    with pytest.raises(ValueError, match="WORKER_PORT"):
        Settings.from_env({"WORKER_PORT": port})


def test_invalid_choices_fail_fast():
    with pytest.raises(ValueError, match="REPORT_SOURCE"):
        Settings.from_env({"REPORT_SOURCE": "unknown"})
    with pytest.raises(ValueError, match="NOTIFY_CHANNEL"):
        Settings.from_env({"NOTIFY_CHANNEL": "email"})


def test_webhook_requires_absolute_url():
    with pytest.raises(ValueError, match="NOTIFY_WEBHOOK_URL"):
        Settings.from_env({"NOTIFY_CHANNEL": "webhook"})


def test_consumer_enabled_accepts_boolean_strings():
    assert Settings.from_env({"CONSUMER_ENABLED": "off"}).consumer_enabled is False
    with pytest.raises(ValueError, match="CONSUMER_ENABLED"):
        Settings.from_env({"CONSUMER_ENABLED": "sometimes"})
