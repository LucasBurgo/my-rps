"""Standalone Last Post application and its own game assets."""

from pathlib import Path
from hashlib import sha256

from flask import Flask, abort, redirect, render_template, send_from_directory, url_for

from accounts import register_accounts

app = Flask(__name__, static_folder=None)
ASSETS = Path(__file__).resolve().parent / "static"
PROJECT_ID = sha256(str(Path(__file__).resolve().parent).encode()).hexdigest()
register_accounts(app)


@app.get("/__local__/health")
def local_health():
    """Let the local launcher recognize this clone without changing gameplay."""
    return {"game": "last-post", "project": PROJECT_ID}


@app.get("/")
def index():
    """Show the start screen at the printed server address."""
    return render_template("start.html")


@app.get("/play")
def play():
    """Load the room only after the native Start form is submitted."""
    return render_template("survival.html")


@app.get("/survival")
def survival():
    """Keep previously shared game addresses usable."""
    return redirect(url_for("index"))


@app.get("/static/<path:filename>", endpoint="static")
def game_asset(filename):
    """Serve only this game's assets and development refresh script."""
    if filename.startswith("survival/"):
        return send_from_directory(ASSETS / "survival", filename[len("survival/") :])
    if filename.startswith("vendor/three/"):
        return send_from_directory(
            ASSETS / "vendor" / "three", filename[len("vendor/three/") :]
        )
    if filename == "dev-refresh.js":
        return send_from_directory(ASSETS, filename)
    abort(404)
