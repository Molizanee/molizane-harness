"""Tests for the full Deep Agents TUI launcher."""

from collections.abc import Sequence

from molizane_harness.deepagents_cli import DISPLAY_NAME, DeepAgentsCli, main


def test_command_applies_mol_agent_defaults() -> None:
    launcher = DeepAgentsCli("/usr/local/bin/dcode", "vendor/model")

    command = launcher.command(["-r"])

    assert command == [
        "/usr/local/bin/dcode",
        "--agent",
        DISPLAY_NAME,
        "--model",
        "openrouter:vendor/model",
        "--trust-project-mcp",
        "-r",
    ]


def test_main_forwards_arguments_and_environment_model(monkeypatch) -> None:
    captured: dict[str, object] = {}

    def fake_run(self: DeepAgentsCli, arguments: Sequence[str]) -> int:
        captured["command"] = self.command(arguments)
        return 0

    monkeypatch.setattr(
        "molizane_harness.deepagents_cli.shutil.which",
        lambda name: "/usr/local/bin/dcode" if name == "dcode" else None,
    )
    monkeypatch.setattr(DeepAgentsCli, "run", fake_run)
    monkeypatch.setenv("OPENROUTER_MODEL", "vendor/personal-model")

    assert main(["--help"]) == 0
    assert captured["command"] == [
        "/usr/local/bin/dcode",
        "--agent",
        "MOL AGENT",
        "--model",
        "openrouter:vendor/personal-model",
        "--trust-project-mcp",
        "--help",
    ]


def test_main_explains_how_to_install_dcode(monkeypatch, capsys) -> None:
    monkeypatch.setattr(
        "molizane_harness.deepagents_cli.shutil.which", lambda name: None
    )

    assert main([]) == 1
    assert "Deep Agents Code is not installed" in capsys.readouterr().err
