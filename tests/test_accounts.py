"""Real request/SQLite checks for private FPS accounts and saved results."""

from hashlib import pbkdf2_hmac, sha256
import sqlite3
from time import time
from uuid import uuid4

import pytest

import accounts as account_rules
import survival_app as web

pytestmark = pytest.mark.integration
PASSWORD = "a sufficiently long password"
NEW_PASSWORD = "a different long password"


@pytest.fixture(name="client")
def account_client(tmp_path, monkeypatch):
    """Each account example owns a new database, with actual password hashing."""
    monkeypatch.setitem(web.app.config, "TESTING", True)
    monkeypatch.setitem(web.app.config, "DATABASE", str(tmp_path / "accounts.sqlite3"))
    return web.app.test_client()


def _post(client, path, payload, **kwargs):
    csrf = client.get("/api/session").get_json()["csrf_token"]
    return client.post(path, json=payload, headers={"X-CSRF-Token": csrf}, **kwargs)


def _signup(client, email="lucas@example.com", name="Lucas"):
    return _post(
        client,
        "/api/signup",
        {"email": email, "display_name": name, "password": PASSWORD},
    )


def _result(**overrides):
    result = {
        "run_id": str(uuid4()),
        "round": 3,
        "points": 660,
        "kills": 4,
        "duration_seconds": 75,
    }
    result.update(overrides)
    return result


def _rows(query, parameters=()):
    with sqlite3.connect(web.app.config["DATABASE"]) as connection:
        connection.row_factory = sqlite3.Row
        return connection.execute(query, parameters).fetchall()


def _commit_other_password_change(user_id, password):
    """Commit another request's password change at a controlled race boundary."""
    salt = "11" * 16
    digest = pbkdf2_hmac(
        "sha256", password.encode(), bytes.fromhex(salt), 600_000
    ).hex()
    encoded = f"pbkdf2_sha256$600000${salt}${digest}"
    with sqlite3.connect(web.app.config["DATABASE"]) as connection:
        connection.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?", (encoded, user_id)
        )
        connection.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))


def test_signup_stores_hashes_and_private_opaque_session(client):
    """A real signup returns its owner while persisted secrets remain hashed."""
    response = _signup(client, email="  LUCAS@example.com  ", name="  Lucas  ")
    assert response.status_code == 201
    assert response.get_json()["user"]["email"] == "lucas@example.com"
    assert response.get_json()["user"]["display_name"] == "Lucas"
    assert "password" not in response.get_json()
    stored = _rows("SELECT * FROM users")[0]
    assert stored["password_hash"].startswith("pbkdf2_sha256$600000$")
    assert PASSWORD not in stored["password_hash"]
    token = client.get_cookie("lp_session").value
    csrf = client.get_cookie("lp_csrf").value
    session = _rows("SELECT * FROM sessions")[0]
    assert session["token_hash"] == sha256(token.encode()).hexdigest()
    assert session["csrf_hash"] == sha256(csrf.encode()).hexdigest()
    assert session["expires_at"] > int(time()) + 6 * 24 * 60 * 60
    assert "HttpOnly" in response.headers.getlist("Set-Cookie")[0]
    assert "SameSite=Lax" in response.headers.getlist("Set-Cookie")[0]
    assert response.headers["Cache-Control"] == "no-store"


def test_https_cookies_are_secure(client):
    """The same code issues Secure cookies when served over HTTPS."""
    session = client.get("/api/session", base_url="https://localhost")
    csrf = session.get_json()["csrf_token"]
    response = client.post(
        "/api/signup",
        base_url="https://localhost",
        headers={"X-CSRF-Token": csrf, "Origin": "https://localhost"},
        json={
            "email": "lucas@example.com",
            "display_name": "Lucas",
            "password": PASSWORD,
        },
    )
    assert response.status_code == 201
    assert all("Secure" in cookie for cookie in response.headers.getlist("Set-Cookie"))


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"email": "not-an-email", "display_name": "Lucas", "password": PASSWORD},
        {"email": "a@example.com", "display_name": "L", "password": PASSWORD},
        {"email": "a@example.com", "display_name": "x" * 33, "password": PASSWORD},
        {"email": "a@example.com", "display_name": "Lu\x00cas", "password": PASSWORD},
        {"email": "a@example.com", "display_name": "Lucas", "password": "too short"},
        {"email": "a@example.com", "display_name": "Lucas", "password": "x" * 129},
        {"email": None, "display_name": "Lucas", "password": PASSWORD},
        {"email": "a\x00@example.com", "display_name": "Lucas", "password": PASSWORD},
        {"email": "a@example.com", "display_name": "Lu\ud800cas", "password": PASSWORD},
        {
            "email": "a@example.com",
            "display_name": "Lucas",
            "password": "x" * 12 + "\ud800",
        },
        {"email": "a@example.com", "display_name": ["Lucas"], "password": PASSWORD},
    ],
)
def test_signup_rejects_invalid_fields(client, payload):
    """Invalid account requests never create a partial user."""
    assert _post(client, "/api/signup", payload).status_code == 400
    assert _rows("SELECT * FROM users") == []


def test_duplicate_signup_uses_normalized_email(client):
    """Email case and surrounding spaces cannot create duplicate accounts."""
    assert _signup(client).status_code == 201
    assert _signup(client, email="  LUCAS@EXAMPLE.COM ").status_code == 409
    assert len(_rows("SELECT * FROM users")) == 1


def test_login_logout_and_cookie_replay_revocation(client):
    """Logging out revokes the database session, including a copied cookie."""
    user = _signup(client).get_json()["user"]
    saved_token = client.get_cookie("lp_session").value
    assert client.get("/api/session").get_json()["user"] == user
    assert _post(client, "/api/logout", {}).status_code == 200
    assert client.get("/api/session").get_json()["user"] is None
    client.set_cookie("lp_session", saved_token)
    assert client.get("/api/results").status_code == 401
    login = _post(client, "/api/login", {"email": user["email"], "password": PASSWORD})
    assert login.status_code == 200
    assert login.get_json()["user"] == user
    assert client.get_cookie("lp_session").value != saved_token


def test_login_failure_does_not_disclose_account_existence(client):
    """Both wrong-password and unknown-email attempts give the same response."""
    _signup(client)
    wrong = _post(
        client, "/api/login", {"email": "lucas@example.com", "password": NEW_PASSWORD}
    )
    unknown = _post(
        client, "/api/login", {"email": "unknown@example.com", "password": PASSWORD}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert (
        wrong.get_json()
        == unknown.get_json()
        == {"error": "Email or password is incorrect."}
    )


@pytest.mark.parametrize("path", ["/dashboard", "/account"])
def test_private_pages_require_a_live_server_session(client, path):
    """Page access is guarded on the server, before any browser script."""
    assert client.get(path).status_code == 302
    assert client.get(path).headers["Location"] == "/login"


@pytest.mark.parametrize("path", ["/api/results", "/api/profile", "/api/password"])
def test_private_api_requires_login(client, path):
    """Knowing a private API URL does not grant access."""
    response = (
        client.get(path)
        if path == "/api/results"
        else _post(client, path, {"display_name": "New name"})
    )
    assert response.status_code == 401


def test_csrf_rejects_missing_wrong_and_cross_origin_tokens(client):
    """Even a logged-in browser cannot mutate with missing or foreign CSRF."""
    _signup(client)
    csrf = client.get("/api/session").get_json()["csrf_token"]
    assert (
        client.post("/api/profile", json={"display_name": "Changed"}).status_code == 403
    )
    assert (
        client.post(
            "/api/profile",
            json={"display_name": "Changed"},
            headers={"X-CSRF-Token": "x" * 43},
        ).status_code
        == 403
    )
    for headers in (
        {"Origin": "https://attacker.example"},
        {"Origin": "null"},
        {"Origin": "https://[invalid"},
        {"Sec-Fetch-Site": "cross-site"},
    ):
        assert (
            client.post(
                "/api/profile",
                json={"display_name": "Changed"},
                headers={"X-CSRF-Token": csrf, **headers},
            ).status_code
            == 403
        )
    assert client.get("/api/session").get_json()["user"]["display_name"] == "Lucas"


def test_csrf_is_bound_to_authenticated_session(client):
    """Replacing both double-submit values still cannot bypass the session binding."""
    _signup(client)
    client.set_cookie("lp_csrf", "a" * 43)
    response = client.post(
        "/api/profile",
        json={"display_name": "Changed"},
        headers={"X-CSRF-Token": "a" * 43},
    )
    assert response.status_code == 403
    refreshed = client.get("/api/session").get_json()
    assert refreshed["csrf_token"] != "a" * 43
    assert (
        _post(client, "/api/profile", {"display_name": "New Lucas"}).status_code == 200
    )


def test_profile_updates_only_current_user_and_is_persistent(client):
    """Display-name changes survive logout and a later authenticated request."""
    _signup(client)
    response = _post(client, "/api/profile", {"display_name": "  New Lucas  "})
    assert response.status_code == 200
    assert response.get_json()["user"]["display_name"] == "New Lucas"
    _post(client, "/api/logout", {})
    _post(client, "/api/login", {"email": "lucas@example.com", "password": PASSWORD})
    assert client.get("/api/session").get_json()["user"]["display_name"] == "New Lucas"
    assert (
        _post(
            client, "/api/profile", {"display_name": "Intruder", "user_id": "other"}
        ).status_code
        == 400
    )


def test_password_change_requires_current_password_and_revokes_other_sessions(client):
    """Changing a password rejects the old login and any older browser session."""
    _signup(client)
    other = web.app.test_client()
    assert (
        _post(
            other, "/api/login", {"email": "lucas@example.com", "password": PASSWORD}
        ).status_code
        == 200
    )
    old_token = client.get_cookie("lp_session").value
    assert (
        _post(
            client,
            "/api/password",
            {"current_password": "an incorrect password", "new_password": NEW_PASSWORD},
        ).status_code
        == 401
    )
    response = _post(
        client,
        "/api/password",
        {"current_password": PASSWORD, "new_password": NEW_PASSWORD},
    )
    assert response.status_code == 200
    assert client.get_cookie("lp_session").value != old_token
    assert client.get("/api/results").status_code == 200
    assert other.get("/api/results").status_code == 401
    _post(client, "/api/logout", {})
    assert (
        _post(
            client, "/api/login", {"email": "lucas@example.com", "password": PASSWORD}
        ).status_code
        == 401
    )
    assert (
        _post(
            client,
            "/api/login",
            {"email": "lucas@example.com", "password": NEW_PASSWORD},
        ).status_code
        == 200
    )


def test_inflight_old_password_login_cannot_survive_password_change(
    client, monkeypatch
):
    """Rechecking the verified hash prevents a late old-password login session."""
    _signup(client)
    other = web.app.test_client()
    original = getattr(account_rules, "_session_response")

    def finish_after_password_changes(user, *args, **kwargs):
        _commit_other_password_change(user["id"], NEW_PASSWORD)
        return original(user, *args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(account_rules, "_session_response", finish_after_password_changes)
        response = _post(
            other, "/api/login", {"email": "lucas@example.com", "password": PASSWORD}
        )
    assert response.status_code == 401
    assert other.get("/api/session").get_json()["user"] is None
    assert _rows("SELECT * FROM sessions") == []
    assert (
        _post(
            client,
            "/api/login",
            {"email": "lucas@example.com", "password": NEW_PASSWORD},
        ).status_code
        == 200
    )


def test_concurrent_password_change_cannot_overwrite_a_newer_password(
    client, monkeypatch
):
    """A stale proof must not replace a password committed by another request."""
    user = _signup(client).get_json()["user"]
    original = getattr(account_rules, "_password_hash")

    def hash_after_another_change(password):
        _commit_other_password_change(user["id"], NEW_PASSWORD)
        return original(password)

    with monkeypatch.context() as patch:
        patch.setattr(account_rules, "_password_hash", hash_after_another_change)
        response = _post(
            client,
            "/api/password",
            {
                "current_password": PASSWORD,
                "new_password": "a stale replacement password",
            },
        )
    assert response.status_code == 401
    assert (
        _post(
            client,
            "/api/login",
            {"email": "lucas@example.com", "password": NEW_PASSWORD},
        ).status_code
        == 200
    )
    assert (
        _post(
            client,
            "/api/login",
            {"email": "lucas@example.com", "password": "a stale replacement password"},
        ).status_code
        == 401
    )


def test_results_are_private_persistent_and_idempotent(client):
    """A 660-point run belongs only to its authenticated owner, once per run ID."""
    _signup(client)
    result = _result()
    first = _post(client, "/api/results", result)
    assert first.status_code == 201
    duplicate = _post(client, "/api/results", {**result, "points": 9999})
    assert duplicate.status_code == 200
    assert duplicate.get_json()["result"]["points"] == 660
    saved = client.get("/api/results").get_json()
    assert len(saved["results"]) == 1
    assert saved["summary"] == {"runs": 1, "best_round": 3, "best_points": 660}
    assert "user_id" not in saved["results"][0]
    other = web.app.test_client()
    _signup(other, email="other@example.com", name="Other")
    assert other.get("/api/results").get_json() == {
        "results": [],
        "summary": {"runs": 0, "best_round": 0, "best_points": 0},
    }
    assert _post(other, "/api/results", result).status_code == 201
    _post(client, "/api/logout", {})
    assert client.get("/api/results").status_code == 401
    _post(client, "/api/login", {"email": "lucas@example.com", "password": PASSWORD})
    assert client.get("/api/results").get_json()["results"][0]["points"] == 660


@pytest.mark.parametrize(
    "overrides",
    [
        {"run_id": "not-a-uuid"},
        {"round": 0},
        {"round": 10_001},
        {"points": -1},
        {"points": 1_000_000_001},
        {"kills": True},
        {"duration_seconds": 1.5},
        {"duration_seconds": 604_801},
        {"user_id": "spoofed-owner"},
    ],
)
def test_result_validation_rejects_invalid_or_spoofed_fields(client, overrides):
    """Clients cannot pick an owner or store malformed numeric values."""
    _signup(client)
    assert _post(client, "/api/results", _result(**overrides)).status_code == 400
    assert client.get("/api/results").get_json()["results"] == []


def test_expired_session_has_no_private_access(client):
    """An expired cookie cannot keep a private dashboard session alive."""
    _signup(client)
    with sqlite3.connect(web.app.config["DATABASE"]) as connection:
        connection.execute("UPDATE sessions SET expires_at = ?", (int(time()) - 1,))
    assert client.get("/api/session").get_json()["user"] is None
    assert client.get("/api/results").status_code == 401
    assert client.get("/dashboard").status_code == 302


def test_auth_attempt_limit_is_persisted_in_database(client):
    """Restart-independent attempt counting limits repeated password guesses."""
    for _ in range(10):
        assert (
            _post(
                client, "/api/login", {"email": "nobody@example.com", "password": "x"}
            ).status_code
            == 401
        )
    limited = _post(
        client, "/api/login", {"email": "nobody@example.com", "password": "x"}
    )
    assert limited.status_code == 429
    assert limited.headers["Retry-After"] == "900"
    assert _rows("SELECT attempts FROM rate_limits")[0]["attempts"] == 11


def test_oversized_json_and_non_json_requests_are_rejected(client):
    """API request limits return JSON errors rather than accepting unbounded bodies."""
    csrf = client.get("/api/session").get_json()["csrf_token"]
    oversized = client.post(
        "/api/signup",
        json={"email": "x" * 17_000},
        headers={"X-CSRF-Token": csrf},
    )
    assert oversized.status_code == 413
    assert "error" in oversized.get_json()
    malformed = client.post(
        "/api/signup", data="not-json", headers={"X-CSRF-Token": csrf}
    )
    assert malformed.status_code == 400
