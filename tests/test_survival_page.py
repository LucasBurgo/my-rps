"""The FPS starts with a native HTML form and keeps gameplay on its own page."""

import re

import pytest

import survival_app as web

pytestmark = pytest.mark.integration


def test_survival_root_is_an_independent_start_screen():
    """Start needs neither JavaScript nor a loaded 3D scene to open gameplay."""
    response = web.app.test_client().get("/")

    assert response.status_code == 200
    assert b'action="/play"' in response.data
    assert b'method="get"' in response.data.lower()
    assert re.search(rb"<button\b[^>]*>\s*Start\s*</button>", response.data)
    assert b'id="game-canvas"' not in response.data
    assert b"survival/start.js" not in response.data
    assert b"survival/game.js" not in response.data
    assert b"Rock, Paper, Scissors" not in response.data
    assert b"RPS" not in response.data
    assert response.headers.getlist("Set-Cookie") == []


def test_play_page_serves_the_room_without_rps_content():
    """The native Start form's target contains the independent game canvas."""
    response = web.app.test_client().get("/play")
    assert response.status_code == 200
    assert b"Last Post | Survival prototype" in response.data
    assert b'id="game-canvas"' in response.data
    assert b"Rock, Paper, Scissors" not in response.data
    assert b"RPS" not in response.data


@pytest.mark.parametrize("endpoint", ["/match", "/round"])
def test_survival_has_no_rps_endpoints(endpoint):
    """RPS requests are absent from the FPS app, rather than connected to it."""
    client = web.app.test_client()
    assert client.get(endpoint).status_code == 404
    assert client.post(endpoint, data={"move": "rock"}).status_code == 404


def test_old_survival_path_returns_to_its_own_start_screen():
    """An existing bookmark stays inside the standalone FPS app."""
    response = web.app.test_client().get("/survival")
    assert response.status_code in {301, 302, 307, 308}
    assert response.headers["Location"] == "/"


@pytest.mark.parametrize(
    "asset",
    [
        "survival/start.js",
        "survival/game.js",
        "survival/combat.js",
        "survival/audio.js",
        "survival/weapon-visuals.js",
        "survival/hands.js",
        "survival/hud.js",
        "survival/zombies.js",
        "survival/zombie-visuals.js",
        "survival/movement.js",
        "survival/scene.js",
        "vendor/three/three.module.js",
        "vendor/three/three.core.js",
    ],
)
def test_survival_modules_are_served_locally(asset):
    """Every imported game module is available without a runtime CDN request."""
    response = web.app.test_client().get(f"/static/{asset}")
    assert response.status_code == 200
    assert response.mimetype in {"text/javascript", "application/javascript"}


@pytest.mark.parametrize("asset", ["game.js", "style.css", "moves.svg"])
def test_survival_does_not_serve_old_game_assets(asset):
    """The standalone game exposes only its own assets."""
    assert web.app.test_client().get(f"/static/{asset}").status_code == 404
