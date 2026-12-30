import logging

from app.main import configure_logging


def test_configure_logging_exposes_app_info_logs(monkeypatch):
    monkeypatch.delenv("LOG_LEVEL", raising=False)
    configure_logging()
    assert logging.getLogger("app.notifications").isEnabledFor(logging.INFO)


def test_configure_logging_honours_log_level(monkeypatch):
    monkeypatch.setenv("LOG_LEVEL", "DEBUG")
    configure_logging()
    assert logging.getLogger("app").level == logging.DEBUG


def test_configure_logging_falls_back_to_info_on_unknown_level(monkeypatch):
    monkeypatch.setenv("LOG_LEVEL", "not-a-level")
    configure_logging()
    assert logging.getLogger("app").level == logging.INFO
