"""Private Last Post accounts and result storage for the local Flask server."""

from functools import wraps
from hashlib import pbkdf2_hmac, sha256
from hmac import compare_digest
from pathlib import Path
import re
import secrets
import sqlite3
from time import time
import unicodedata
from urllib.parse import urlsplit
from uuid import UUID, uuid4

from flask import (
    Blueprint,
    current_app,
    g,
    jsonify,
    redirect,
    render_template,
    request,
)
from werkzeug.exceptions import HTTPException

accounts = Blueprint("accounts", __name__)
SESSION_SECONDS = 7 * 24 * 60 * 60
ATTEMPT_WINDOW = 15 * 60
ATTEMPT_LIMIT = 10
PASSWORD_ITERATIONS = 600_000
TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9_-]{43}$")
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL, password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf_hash TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY, window_start INTEGER NOT NULL,
    attempts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS results (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    run_id TEXT NOT NULL, round INTEGER NOT NULL, points INTEGER NOT NULL,
    kills INTEGER NOT NULL, duration_seconds INTEGER NOT NULL,
    created_at INTEGER NOT NULL, UNIQUE(user_id, run_id)
);
CREATE INDEX IF NOT EXISTS results_owner_created
    ON results(user_id, created_at DESC);
"""


def register_accounts(app):
    """Register the independent FPS account routes without touching RPS."""
    app.config.setdefault(
        "DATABASE", str(Path(app.instance_path) / "last-post.sqlite3")
    )
    if app.config["MAX_CONTENT_LENGTH"] is None:
        app.config["MAX_CONTENT_LENGTH"] = 16_384
    app.register_blueprint(accounts)
    app.teardown_appcontext(_close_database)


def _database():
    if "account_database" not in g:
        database_path = Path(current_app.config["DATABASE"])
        database_path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(database_path, timeout=5)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        # Only this application's ignored local database is initialized here.
        # Hosted D1 uses immutable, deployment-time migrations instead.
        connection.executescript(SCHEMA)
        g.account_database = connection
    return g.account_database


def _close_database(_exception):
    connection = g.pop("account_database", None)
    if connection is not None:
        connection.close()


def _digest(value):
    return sha256(value.encode("utf-8")).hexdigest()


def _token():
    return secrets.token_urlsafe(32)


def _session():
    if "account_session" not in g:
        token = request.cookies.get("lp_session", "")
        g.account_session = None
        if TOKEN_PATTERN.fullmatch(token):
            g.account_session = (
                _database()
                .execute(
                    "SELECT sessions.token_hash, sessions.csrf_hash, users.id, "
                    "users.email, users.display_name FROM sessions JOIN users "
                    "ON users.id = sessions.user_id WHERE token_hash = ? "
                    "AND expires_at > ?",
                    (_digest(token), int(time())),
                )
                .fetchone()
            )
    return g.account_session


def _user(session):
    if session is None:
        return None
    return {key: session[key] for key in ("id", "email", "display_name")}


def _problem(message, status=400):
    return jsonify(error=message), status


def _payload(keys):
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or set(payload) != set(keys):
        return None
    return payload


def _same_origin():
    if request.headers.get("Sec-Fetch-Site") == "cross-site":
        return False
    origin = request.headers.get("Origin")
    if origin is None:
        return True
    try:
        parsed = urlsplit(origin)
        expected = urlsplit(request.host_url)
    except ValueError:
        return False
    return (
        parsed.scheme == expected.scheme
        and parsed.netloc == expected.netloc
        and not parsed.path
        and not parsed.query
        and not parsed.fragment
    )


@accounts.before_request
def _protect_mutations():
    if request.method != "POST":
        return None
    cookie = request.cookies.get("lp_csrf", "")
    header = request.headers.get("X-CSRF-Token", "")
    if (
        not _same_origin()
        or not TOKEN_PATTERN.fullmatch(cookie)
        or not TOKEN_PATTERN.fullmatch(header)
        or not compare_digest(cookie, header)
    ):
        return _problem("Refresh this page and try again.", 403)
    session = _session()
    if session and not compare_digest(session["csrf_hash"], _digest(cookie)):
        return _problem("Refresh this page and try again.", 403)
    return None


@accounts.after_request
def _private_headers(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["Vary"] = "Cookie"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["X-Frame-Options"] = "DENY"
    return response


@accounts.errorhandler(HTTPException)
def _http_error(error):
    if request.path.startswith("/api/"):
        return _problem("Request could not be processed.", error.code)
    return error


def _set_cookie(response, name, value):
    response.set_cookie(
        name,
        value,
        max_age=SESSION_SECONDS,
        httponly=True,
        secure=request.is_secure,
        samesite="Lax",
        path="/",
    )


def _session_response(user, status=200, *, revoke_user=False):
    token, csrf = _token(), _token()
    connection = _database()
    if revoke_user:
        connection.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
    else:
        connection.execute(
            "DELETE FROM sessions WHERE token_hash = ?",
            (_digest(request.cookies.get("lp_session", "")),),
        )
    inserted = connection.execute(
        "INSERT INTO sessions (token_hash, user_id, csrf_hash, expires_at) "
        "SELECT ?, id, ?, ? FROM users WHERE id = ? AND password_hash = ?",
        (
            _digest(token),
            _digest(csrf),
            int(time()) + SESSION_SECONDS,
            user["id"],
            user["password_hash"],
        ),
    )
    if inserted.rowcount != 1:
        connection.rollback()
        return _problem("Email or password is incorrect.", 401)
    connection.commit()
    response = jsonify(user=_user(user), csrf_token=csrf)
    response.status_code = status
    _set_cookie(response, "lp_session", token)
    _set_cookie(response, "lp_csrf", csrf)
    return response


def _requires_user(function):
    @wraps(function)
    def guarded(*args, **kwargs):
        if _session() is None:
            return _problem("Log in to continue.", 401)
        return function(*args, **kwargs)

    return guarded


def _rate_limited(kind):
    now = int(time())
    key = kind + ":" + _digest(request.remote_addr or "unknown")
    connection = _database()
    connection.execute("DELETE FROM rate_limits WHERE window_start <= ?", (now - 900,))
    connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
    connection.execute(
        "INSERT INTO rate_limits (key, window_start, attempts) VALUES (?, ?, 1) "
        "ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1",
        (key, now),
    )
    attempts = connection.execute(
        "SELECT attempts FROM rate_limits WHERE key = ?", (key,)
    ).fetchone()["attempts"]
    connection.commit()
    return attempts > ATTEMPT_LIMIT


def _limited_response():
    response = jsonify(error="Too many attempts. Try again in 15 minutes.")
    response.status_code = 429
    response.headers["Retry-After"] = str(ATTEMPT_WINDOW)
    return response


def _email(value):
    if not isinstance(value, str):
        return None
    normalized = value.strip().lower()
    if (
        len(normalized) > 254
        or not EMAIL_PATTERN.fullmatch(normalized)
        or any(unicodedata.category(char) in {"Cc", "Cs"} for char in normalized)
    ):
        return None
    return normalized


def _display_name(value):
    if not isinstance(value, str):
        return None
    normalized = value.strip()
    if not 2 <= len(normalized) <= 32:
        return None
    if any(unicodedata.category(char) in {"Cc", "Cs"} for char in normalized):
        return None
    return normalized


def _valid_password(value):
    return (
        isinstance(value, str)
        and 12 <= len(value) <= 128
        and not any(unicodedata.category(char) == "Cs" for char in value)
    )


def _password_hash(password):
    salt = secrets.token_hex(16)
    digest = pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), PASSWORD_ITERATIONS
    ).hex()
    return f"pbkdf2_sha256${PASSWORD_ITERATIONS}${salt}${digest}"


def _password_matches(password, encoded):
    algorithm, iterations, salt, digest = encoded.split("$")
    if algorithm != "pbkdf2_sha256" or int(iterations) != PASSWORD_ITERATIONS:
        return False
    actual = pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), int(iterations)
    ).hex()
    return compare_digest(actual, digest)


@accounts.get("/api/session")
def current_session():
    """Return only the requesting browser's identity and CSRF token."""
    session = _session()
    csrf = request.cookies.get("lp_csrf", "")
    valid = TOKEN_PATTERN.fullmatch(csrf) and (
        session is None or compare_digest(session["csrf_hash"], _digest(csrf))
    )
    if not valid:
        csrf = _token()
        if session:
            connection = _database()
            connection.execute(
                "UPDATE sessions SET csrf_hash = ? WHERE token_hash = ?",
                (_digest(csrf), session["token_hash"]),
            )
            connection.commit()
    response = jsonify(user=_user(session), csrf_token=csrf)
    if not valid:
        _set_cookie(response, "lp_csrf", csrf)
    return response


@accounts.post("/api/signup")
def signup():
    """Create an account with a salted password hash and a new session."""
    if _rate_limited("signup"):
        return _limited_response()
    payload = _payload(("email", "display_name", "password"))
    if payload is None:
        return _problem("Enter an email, display name, and password.")
    email, name = _email(payload["email"]), _display_name(payload["display_name"])
    if not email or not name or not _valid_password(payload["password"]):
        return _problem(
            "Use a valid email, a 2–32 character name, and a 12–128 character password."
        )
    user = {
        "id": str(uuid4()),
        "email": email,
        "display_name": name,
        "password_hash": _password_hash(payload["password"]),
    }
    connection = _database()
    try:
        connection.execute(
            "INSERT INTO users (id, email, display_name, password_hash, created_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (user["id"], email, name, user["password_hash"], int(time())),
        )
    except sqlite3.IntegrityError:
        connection.rollback()
        return _problem("An account with that email already exists.", 409)
    return _session_response(user, 201)


@accounts.post("/api/login")
def login():
    """Authenticate without disclosing whether an email exists."""
    if _rate_limited("login"):
        return _limited_response()
    payload = _payload(("email", "password"))
    if payload is None or not _valid_password(payload["password"]):
        return _problem("Email or password is incorrect.", 401)
    email = _email(payload["email"])
    user = (
        _database()
        .execute(
            "SELECT id, email, display_name, password_hash FROM users WHERE email = ?",
            (email or "",),
        )
        .fetchone()
    )
    # The unknown-email path still performs the same password derivation.
    dummy = f"pbkdf2_sha256${PASSWORD_ITERATIONS}${'00' * 16}${'00' * 32}"
    valid = _password_matches(
        payload["password"], user["password_hash"] if user else dummy
    )
    if not valid or user is None:
        return _problem("Email or password is incorrect.", 401)
    return _session_response(user)


@accounts.post("/api/logout")
def logout():
    """Revoke the opaque server session before clearing its browser cookie."""
    if _payload(()) is None:
        return _problem("Send an empty request object.")
    connection = _database()
    connection.execute(
        "DELETE FROM sessions WHERE token_hash = ?",
        (_digest(request.cookies.get("lp_session", "")),),
    )
    connection.commit()
    csrf = _token()
    response = jsonify(user=None, csrf_token=csrf)
    response.delete_cookie(
        "lp_session", path="/", secure=request.is_secure, httponly=True
    )
    _set_cookie(response, "lp_csrf", csrf)
    return response


@accounts.post("/api/profile")
@_requires_user
def edit_profile():
    """Edit only the display name belonging to the active session."""
    payload = _payload(("display_name",))
    name = _display_name(payload["display_name"]) if payload else None
    if not name:
        return _problem("Use a display name with 2–32 characters.")
    connection = _database()
    connection.execute(
        "UPDATE users SET display_name = ? WHERE id = ?", (name, _session()["id"])
    )
    connection.commit()
    user = _user(_session())
    user["display_name"] = name
    return jsonify(user=user, csrf_token=request.cookies["lp_csrf"])


@accounts.post("/api/password")
@_requires_user
def change_password():
    """Require the current password, then revoke all older login sessions."""
    if _rate_limited("password"):
        return _limited_response()
    payload = _payload(("current_password", "new_password"))
    if payload is None or not all(_valid_password(value) for value in payload.values()):
        return _problem("Use passwords with 12–128 characters.")
    connection = _database()
    user = connection.execute(
        "SELECT id, email, display_name, password_hash FROM users WHERE id = ?",
        (_session()["id"],),
    ).fetchone()
    if not _password_matches(payload["current_password"], user["password_hash"]):
        return _problem("Current password is incorrect.", 401)
    replacement = _password_hash(payload["new_password"])
    updated = connection.execute(
        "UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?",
        (replacement, user["id"], user["password_hash"]),
    )
    if updated.rowcount != 1:
        connection.rollback()
        return _problem("Current password is incorrect.", 401)
    return _session_response(
        {**dict(user), "password_hash": replacement}, revoke_user=True
    )


def _result_values(payload):
    if payload is None or not isinstance(payload["run_id"], str):
        return None
    try:
        if str(UUID(payload["run_id"])) != payload["run_id"].lower():
            return None
    except ValueError:
        return None
    limits = {
        "round": (1, 10_000),
        "points": (0, 1_000_000_000),
        "kills": (0, 10_000_000),
        "duration_seconds": (0, 604_800),
    }
    for key, (minimum, maximum) in limits.items():
        value = payload[key]
        if (
            not isinstance(value, int)
            or isinstance(value, bool)
            or not minimum <= value <= maximum
        ):
            return None
    return payload


@accounts.post("/api/results")
@_requires_user
def save_result():
    """Save a browser-reported completed run for its authenticated owner."""
    payload = _result_values(
        _payload(("run_id", "round", "points", "kills", "duration_seconds"))
    )
    if payload is None:
        return _problem("The completed run has invalid result fields.")
    connection = _database()
    result_id = str(uuid4())
    values = (
        result_id,
        _session()["id"],
        payload["run_id"].lower(),
        payload["round"],
        payload["points"],
        payload["kills"],
        payload["duration_seconds"],
        int(time()),
    )
    cursor = connection.execute(
        "INSERT INTO results "
        "(id, user_id, run_id, round, points, kills, duration_seconds, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, run_id) DO NOTHING",
        values,
    )
    connection.commit()
    saved = connection.execute(
        "SELECT id, run_id, round, points, kills, duration_seconds, created_at "
        "FROM results WHERE user_id = ? AND run_id = ?",
        (values[1], values[2]),
    ).fetchone()
    response = jsonify(result=dict(saved))
    response.status_code = 201 if cursor.rowcount == 1 else 200
    return response


@accounts.get("/api/results")
@_requires_user
def list_results():
    """List only this user's runs and aggregate their complete saved history."""
    connection = _database()
    owner = (_session()["id"],)
    rows = connection.execute(
        "SELECT id, run_id, round, points, kills, duration_seconds, created_at "
        "FROM results WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100",
        owner,
    ).fetchall()
    summary = connection.execute(
        "SELECT COUNT(*) AS runs, COALESCE(MAX(round), 0) AS best_round, "
        "COALESCE(MAX(points), 0) AS best_points FROM results WHERE user_id = ?",
        owner,
    ).fetchone()
    return jsonify(results=[dict(row) for row in rows], summary=dict(summary))


@accounts.get("/signup")
@accounts.get("/login")
@accounts.get("/dashboard")
@accounts.get("/account")
def account_page():
    """Guard private pages before rendering the shared account shell."""
    page = request.path[1:]
    if page in {"dashboard", "account"} and _session() is None:
        return redirect("/login")
    return render_template("accounts.html", page=page)
