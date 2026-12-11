"""Start or stop this clone's background game server from a Windows shortcut."""

import argparse
from contextlib import contextmanager
import fcntl
import json
import os
from pathlib import Path
import signal
import socket
import sys
import time
from urllib.request import urlopen

from survival_app import PROJECT_ID

PROJECT = Path(__file__).resolve().parent


def game_url(port):
    """Keep the game private to this laptop and preserve its selected port."""
    return f"http://127.0.0.1:{port}/"


def server_ready(port):
    """Identify this app and clone, rather than opening a different local service."""
    try:
        with urlopen(game_url(port) + "__local__/health", timeout=1) as response:
            identity = json.load(response)
        return identity == {"game": "last-post", "project": PROJECT_ID}
    except (OSError, ValueError):
        return False


def process_stamp(pid):
    """Use the Linux boot and process start time to reject recycled process IDs."""
    process = Path(f"/proc/{pid}")
    stat = (process / "stat").read_text(encoding="utf-8").rsplit(")", 1)[1].split()
    return {
        "pid": pid,
        "started": stat[19],
        "boot": Path("/proc/sys/kernel/random/boot_id")
        .read_text(encoding="utf-8")
        .strip(),
    }


def owns_process(record):
    """Only a recorded session created here can be stopped by the shortcut."""
    try:
        pid = record["pid"]
        if not isinstance(pid, int) or pid <= 0 or record != process_stamp(pid):
            return False
        arguments = Path(f"/proc/{pid}/cmdline").read_bytes().split(b"\0")
        return os.getpgid(pid) == pid and str(PROJECT / "run.py").encode() in arguments
    except (OSError, KeyError, TypeError, IndexError):
        return False


@contextmanager
def launch_state(port):
    """Serialize double-clicks and keep machine-specific state out of Git."""
    directory = PROJECT / ".venv"
    directory.mkdir(exist_ok=True)
    prefix = directory / f"last-post-{port}"
    with prefix.with_suffix(".lock").open("a", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield prefix.with_suffix(".json"), prefix.with_suffix(".log")


def read_record(path):
    """A missing or interrupted ownership record must never authorize a stop."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def terminate_owned(record):
    """Terminate the verified server session, including its reload child."""
    if not owns_process(record):
        return False
    os.killpg(record["pid"], signal.SIGTERM)
    deadline = time.monotonic() + 5
    while owns_process(record) and time.monotonic() < deadline:
        time.sleep(0.05)
    if owns_process(record):
        raise RuntimeError("The game has not stopped yet. Try Stop Last Post again.")
    return True


def wait_until_ready(port, record, log):
    """Wait for a successful HTTP response before the Windows wrapper opens it."""
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        if server_ready(port):
            return game_url(port)
        if not owns_process(record):
            break
        time.sleep(0.15)
    raise RuntimeError(f"Last Post could not start. Details are in {log}.")


def ensure_game(port):
    """Reuse an existing game or launch one without depending on an open terminal."""
    with launch_state(port) as (state, log):
        if server_ready(port):
            return game_url(port)
        record = read_record(state)
        if owns_process(record):
            return wait_until_ready(port, record, log)
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=1):
                raise RuntimeError(f"Port {port} is in use by another program.")
        except OSError:
            pass
        with log.open("ab") as output:
            pid = os.posix_spawn(
                sys.executable,
                [sys.executable, str(PROJECT / "run.py")],
                {**os.environ, "PORT": str(port)},
                file_actions=[
                    (os.POSIX_SPAWN_OPEN, 0, "/dev/null", os.O_RDONLY, 0),
                    (os.POSIX_SPAWN_DUP2, output.fileno(), 1),
                    (os.POSIX_SPAWN_DUP2, output.fileno(), 2),
                ],
                setsid=True,
            )
        record = process_stamp(pid)
        state.write_text(json.dumps(record), encoding="utf-8")
        try:
            return wait_until_ready(port, record, log)
        except RuntimeError:
            terminate_owned(record)
            state.unlink(missing_ok=True)
            os.waitpid(pid, 0)
            raise


def stop_game(port):
    """Leave manually started servers and other applications alone."""
    with launch_state(port) as (state, _):
        if terminate_owned(read_record(state)):
            state.unlink(missing_ok=True)
            return "Last Post stopped."
        state.unlink(missing_ok=True)
        if server_ready(port):
            return "This game was started in a terminal. Stop it there with Ctrl+C."
        return "Last Post is already stopped."


def main():
    """Print a ready URL or a short error for the Windows launch dialog."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "5050")))
    parser.add_argument("--stop", action="store_true")
    options = parser.parse_args()
    if not 1 <= options.port <= 65535:
        parser.error("port must be between 1 and 65535")
    try:
        os.chdir(PROJECT)
        print(stop_game(options.port) if options.stop else ensure_game(options.port))
    except (OSError, RuntimeError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
