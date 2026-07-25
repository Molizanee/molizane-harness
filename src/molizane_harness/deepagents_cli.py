"""Launch MOL AGENT in the full Deep Agents Code terminal interface."""

from __future__ import annotations

import os
import shutil
import sys
from collections.abc import Sequence

from dotenv import load_dotenv

from molizane_harness.config import DEFAULT_MODEL

DISPLAY_NAME = "MOL AGENT"


class DeepAgentsCli:
    """Build and execute the `dcode` command for MOL AGENT."""

    def __init__(self, executable: str, model: str) -> None:
        """Create a configured TUI launcher.

        Args:
            executable: Absolute or PATH-resolved `dcode` executable.
            model: OpenRouter model name without the provider prefix.
        """
        self._executable = executable
        self._model = model

    def command(self, arguments: Sequence[str] = ()) -> list[str]:
        """Build the `dcode` command.

        User arguments come last so explicit CLI flags can override the project
        defaults when needed.

        Args:
            arguments: Additional `dcode` arguments.

        Returns:
            Complete argument vector, including the executable.
        """
        return [
            self._executable,
            "--agent",
            DISPLAY_NAME,
            "--model",
            f"openrouter:{self._model}",
            "--trust-project-mcp",
            *arguments,
        ]

    def run(self, arguments: Sequence[str] = ()) -> int:
        """Replace the current process with the Deep Agents Code TUI.

        Args:
            arguments: Additional `dcode` arguments.

        Returns:
            A failure exit code if the process could not be started.
        """
        try:
            os.execv(self._executable, self.command(arguments))
        except OSError as error:
            print(f"error: could not start Deep Agents Code: {error}", file=sys.stderr)
            return 1
        return 0


def main(argv: Sequence[str] | None = None) -> int:
    """Launch the full terminal interface as MOL AGENT.

    Args:
        argv: Optional `dcode` arguments without the executable name.

    Returns:
        Process exit code if launch fails. A successful launch replaces the
        current process.
    """
    executable = shutil.which("dcode")
    if executable is None:
        print(
            "error: Deep Agents Code is not installed. "
            "Install it with `curl -LsSf https://langch.in/dcode | bash`.",
            file=sys.stderr,
        )
        return 1

    load_dotenv()
    model = os.getenv("OPENROUTER_MODEL", DEFAULT_MODEL)
    return DeepAgentsCli(executable, model).run(sys.argv[1:] if argv is None else argv)
