"""Langfuse tracing setup."""

from __future__ import annotations

import logging

from langfuse import Langfuse, get_client
from langfuse.langchain import CallbackHandler

from molizane_harness.config import Settings

logger = logging.getLogger(__name__)


def create_langfuse_handler(settings: Settings) -> CallbackHandler | None:
    """Build a Langfuse callback handler when tracing is usable.

    The client is configured explicitly from `settings` rather than from the
    ambient environment. The SDK resolves its target as
    `base_url` argument, `LANGFUSE_BASE_URL`, `host` argument, `LANGFUSE_HOST`,
    so an unrelated exported `LANGFUSE_BASE_URL` outranks both `LANGFUSE_HOST`
    and the `host` argument and silently redirects every trace to another
    instance. Passing `base_url` is the only binding choice.

    Tracing is optional: unreachable or misconfigured Langfuse must not stop the
    agent from starting, so failures downgrade to a warning.

    Args:
        settings: Validated runtime settings.

    Returns:
        A callback handler, or `None` when tracing is unavailable.
    """
    if not settings.tracing_configured:
        logger.warning(
            "LANGFUSE_PUBLIC_KEY or LANGFUSE_SECRET_KEY is unset, tracing disabled."
        )
        return None

    try:
        client = Langfuse(
            public_key=settings.langfuse_public_key,
            secret_key=settings.langfuse_secret_key,
            base_url=settings.langfuse_host,
        )
        if not client.auth_check():
            logger.warning(
                "Langfuse authentication failed at %s, tracing disabled.",
                settings.langfuse_host,
            )
            return None
    except Exception:
        logger.warning(
            "Langfuse at %s is unreachable, tracing disabled.",
            settings.langfuse_host,
            exc_info=True,
        )
        return None

    return CallbackHandler()


def flush_langfuse() -> None:
    """Send buffered traces before the process exits.

    The SDK batches events in the background, so a short-lived process loses its
    final spans without an explicit flush.
    """
    try:
        get_client().flush()
    except Exception:
        logger.warning("Failed to flush Langfuse traces.", exc_info=True)
