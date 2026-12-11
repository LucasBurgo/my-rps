"""Shared HTTP servers and isolated launcher copies for actual browser checks."""

from contextlib import contextmanager
from pathlib import Path
from queue import Empty, Queue
import os
import re
import shutil
import subprocess
import sys
from threading import Thread

import pytest
from werkzeug.serving import make_server

import app as web
import survival_app as survival

PROJECT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session")
def fps_browser(browser_type, browser_type_launch_args):
    """Share full Chromium and a reproducible renderer for FPS browser checks."""
    options = dict(browser_type_launch_args)
    if browser_type.name == "chromium":
        options["channel"] = "chromium"
        options["args"] = [
            *options.get("args", []),
            "--use-gl=angle",
            "--use-angle=swiftshader",
        ]
    launched = browser_type.launch(**options)
    try:
        yield launched
    finally:
        launched.close()


@pytest.fixture(name="fps_page")
def fixture_fps_page(page):
    """Keep the module's configured page and pytest's tracing/screenshots."""
    return page


@pytest.fixture(name="fps_module")
def fixture_fps_module(fps_page, fps_server):
    """Evaluate the actual local game rules without constructing the 3D room."""

    def evaluate_module(module_id, script, data=None):
        """Expose the requested module as rules for a literal JavaScript case."""
        fps_page.goto(fps_server)
        return fps_page.evaluate(
            "async ({moduleId, data}) => {"
            "const rules = await import(`/static/survival/${moduleId}.js`);"
            + script
            + "}",
            {"moduleId": module_id, "data": data},
        )

    return evaluate_module


@pytest.fixture(name="fps_game")
def fixture_fps_game(fps_page, fps_server):
    """Open the real Start flow, optionally installing its virtual clock first."""

    def open_game(clock=False, capture=False, freeze_at=None):
        if clock or freeze_at is not None:
            fps_page.clock.install()
        fps_page.goto(fps_server)
        fps_page.get_by_role("button", name="Start", exact=True).click()
        fps_page.wait_for_function(
            "window.__survival?.state.ready && !window.__survival.state.paused"
            " && window.__survival.state.encounterTime > 0"
        )
        if capture:
            fps_page.locator("#game-canvas").click()
            fps_page.wait_for_function(
                "document.pointerLockElement?.id === 'game-canvas'"
            )
        if freeze_at is not None:
            fps_page.clock.pause_at(
                fps_page.evaluate(
                    "seconds => Date.now() / 1000 + seconds"
                    " - window.__survival.state.encounterTime",
                    freeze_at,
                )
            )
        return fps_page

    return open_game


@pytest.fixture(name="fps_aim")
def fixture_fps_aim(fps_page):
    """Aim and fire through native inputs at an actor's observed position."""

    def aim_at_actor(cursor, target_id, target_y=1.66):
        script = """({id, y}) => {
            const state = window.__survival.state;
            const target = state.zombies.find(z => z.id === id);
            const dx = target.x - state.x, dz = target.z - state.z;
            const yaw = Math.atan2(-dx, -dz);
            const pitch = Math.atan2(y - 1.65, Math.hypot(dx, dz));
            return {x: -(yaw - state.yaw) / 0.002,
                    y: -(pitch - state.pitch) / 0.002};
        }"""
        delta = fps_page.evaluate(script, {"id": target_id, "y": target_y})
        cursor[0] += round(delta["x"])
        cursor[1] += round(delta["y"])
        fps_page.mouse.move(*cursor)
        fps_page.keyboard.press("Space")

    return aim_at_actor


@pytest.fixture(name="fps_scene")
def fixture_fps_scene(fps_page, fps_server):
    """Run a real scene case and release its renderer, geometry, and canvas."""

    def evaluate_scene(script):
        fps_page.goto(fps_server)
        return fps_page.evaluate(
            "async () => {"
            "const {createRoomScene} = await import('/static/survival/scene.js');"
            "const rules = await import('/static/survival/zombies.js');"
            "const {createEncounter, repairBarricade} = rules;"
            "const canvas = document.createElement('canvas');"
            "canvas.style.width = '640px'; canvas.style.height = '480px';"
            "document.body.replaceChildren(canvas);"
            "const world = createRoomScene(canvas);"
            "try {" + script + "} finally {world.dispose(); canvas.remove();}"
            "}"
        )

    return evaluate_scene


@contextmanager
def copied_game_server(tmp_path, launcher, arguments):
    """Run an isolated launcher on a free port and retain its output for checks."""
    copy_game_files(tmp_path)
    output = Queue()
    with subprocess.Popen(
        [sys.executable, launcher, *arguments],
        cwd=tmp_path,
        env={**os.environ, "PORT": "0", "PYTHONUNBUFFERED": "1"},
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    ) as process:

        def collect_output():
            for line in process.stdout:
                output.put(line)

        Thread(target=collect_output, daemon=True).start()
        logs = []
        try:
            while True:
                try:
                    line = output.get(timeout=15)
                except Empty:
                    pytest.fail(f"{launcher} did not start:\n" + "".join(logs))
                logs.append(line)
                address = re.search(r"Running on (http://127\.0\.0\.1:\d+)", line)
                if address:
                    break
            yield tmp_path, address.group(1), output
        finally:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)


def copy_game_files(tmp_path):
    """Copy only game source and assets, excluding local environments and data."""
    for path in PROJECT.glob("*.py"):
        shutil.copy2(path, tmp_path / path.name)
    for folder in ("templates", "static"):
        shutil.copytree(PROJECT / folder, tmp_path / folder)


@pytest.fixture(name="game_files")
def fixture_game_files(tmp_path):
    """Supply an untouched copy for background-launcher process checks."""
    copy_game_files(tmp_path)
    return tmp_path


@pytest.fixture(name="launch_game")
def fixture_launch_game(tmp_path, request):
    """Launch the separate RPS command, including an indirect --plain choice."""
    arguments = getattr(request, "param", [])
    with copied_game_server(tmp_path, "run_rps.py", arguments) as launched:
        yield launched


@pytest.fixture(name="launch_fps")
def fixture_launch_fps(tmp_path):
    """Launch the default FPS command and expose its copy and printed address."""
    with copied_game_server(tmp_path, "run.py", []) as (project, address, _):
        yield project, address


@pytest.fixture
def live_server(monkeypatch):
    """Serve the real Flask app locally and stop only this fixture's server.

    The socket is bound before the browser can use the yielded URL. An OS-chosen
    port avoids interrupting a student's app already running on port 5050.
    """
    monkeypatch.setitem(web.app.config, "TESTING", True)
    server = make_server("127.0.0.1", 0, web.app)
    worker = Thread(
        target=server.serve_forever,
        kwargs={"poll_interval": 0.05},
        name="pytest-local-http",
        daemon=True,
    )
    worker.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        worker.join(timeout=5)
        server.server_close()
        if worker.is_alive():
            pytest.fail("The browser test's local HTTP server did not stop.")


@pytest.fixture(name="fps_server")
def fixture_fps_server(monkeypatch):
    """Serve only the standalone FPS app on a temporary, OS-chosen port."""
    monkeypatch.setitem(survival.app.config, "TESTING", True)
    server = make_server("127.0.0.1", 0, survival.app)
    worker = Thread(
        target=server.serve_forever,
        kwargs={"poll_interval": 0.05},
        name="pytest-fps-http",
        daemon=True,
    )
    worker.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        worker.join(timeout=5)
        server.server_close()
        if worker.is_alive():
            pytest.fail("The FPS browser test's local HTTP server did not stop.")
