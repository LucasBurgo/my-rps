"""Verify real background startup, reuse, ownership, and port-conflict behavior."""

import json
import socket
import subprocess
import sys
from urllib.parse import urlsplit
from urllib.request import urlopen

import pytest

pytestmark = pytest.mark.integration


def invoke_launcher(project, port, *arguments):
    """Run the same helper used by the Windows shortcut in an isolated copy."""
    return subprocess.run(
        [
            sys.executable,
            str(project / "local_game.py"),
            "--port",
            str(port),
            *arguments,
        ],
        cwd=project,
        capture_output=True,
        text=True,
        timeout=55,
        check=False,
    )


def test_background_game_starts_reuses_its_pid_and_stops(game_files):
    """Two opens share one owned server; Stop closes its reload process too."""
    with socket.socket() as available:
        available.bind(("127.0.0.1", 0))
        port = available.getsockname()[1]
    record_path = game_files / ".venv" / f"last-post-{port}.json"
    try:
        first = invoke_launcher(game_files, port)
        assert first.returncode == 0, first.stderr
        address = first.stdout.strip()
        assert address == f"http://127.0.0.1:{port}/"
        record = json.loads(record_path.read_text())
        with urlopen(address + "__local__/health", timeout=2) as response:
            assert json.load(response)["game"] == "last-post"
        again = invoke_launcher(game_files, port)
        assert again.returncode == 0, again.stderr
        assert again.stdout.strip() == address
        assert json.loads(record_path.read_text()) == record
        stopped = invoke_launcher(game_files, port, "--stop")
        assert stopped.returncode == 0, stopped.stderr
        assert stopped.stdout.strip() == "Last Post stopped."
        assert not record_path.exists()
        with socket.socket() as connection:
            assert connection.connect_ex(("127.0.0.1", port)) != 0
    finally:
        invoke_launcher(game_files, port, "--stop")


def test_existing_foreground_server_is_reused_but_not_stopped(launch_fps):
    """A student's terminal server never becomes owned by the shortcut."""
    project, address = launch_fps
    port = urlsplit(address).port
    opened = invoke_launcher(project, port)
    assert opened.returncode == 0, opened.stderr
    assert opened.stdout.strip() == address + "/"
    stopped = invoke_launcher(project, port, "--stop")
    assert stopped.returncode == 0, stopped.stderr
    assert "Stop it there with Ctrl+C" in stopped.stdout
    with urlopen(address + "/__local__/health", timeout=2) as response:
        assert response.status == 200
    assert not (project / ".venv" / f"last-post-{port}.json").exists()


def test_different_clone_using_the_port_is_not_replaced(game_files, fps_server):
    """Even a different Last Post clone must not be stopped or silently reused."""
    port = urlsplit(fps_server).port
    rejected = invoke_launcher(game_files, port)
    assert rejected.returncode == 1
    assert f"Port {port} is in use by another program." in rejected.stderr
    with urlopen(fps_server + "/__local__/health", timeout=2) as response:
        assert response.status == 200
    assert not (game_files / ".venv" / f"last-post-{port}.json").exists()


def test_stale_reboot_record_cannot_authorize_a_stop(game_files):
    """An old boot's saved PID must never be treated as a current owned server."""
    record_path = game_files / ".venv" / "last-post-5050.json"
    record_path.parent.mkdir()
    record_path.write_text(json.dumps({"pid": 1, "started": "1", "boot": "old-boot"}))
    stopped = invoke_launcher(game_files, 5050, "--stop")
    assert stopped.returncode == 0, stopped.stderr
    assert not record_path.exists()
