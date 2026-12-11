"""Real account forms, private history, and an actual FPS Game Over result."""

import pytest
from playwright.sync_api import Page, expect

import survival_app as survival

pytestmark = pytest.mark.e2e


@pytest.fixture(scope="session", name="browser")
def fixture_accounts_browser(fps_browser):
    """Keep native FPS rendering available for the saved-run journey."""
    return fps_browser


@pytest.fixture(autouse=True)
def isolated_account_database(monkeypatch, tmp_path):
    """Account journeys never write a student's local accounts or results."""
    monkeypatch.setitem(survival.app.config, "DATABASE", tmp_path / "accounts.sqlite3")


def signup(page: Page, server, email="lucas@example.test"):
    """Create a real account using its visible form and wait for its dashboard."""
    page.goto(f"{server}/signup")
    panel = page.locator("#signup-panel")
    panel.get_by_label("Display name", exact=True).fill("Lucas")
    panel.get_by_label("Email", exact=True).fill(email)
    panel.get_by_label("Password", exact=True).fill("Bunker password 123!")
    panel.get_by_label("Confirm password", exact=True).fill("Bunker password 123!")
    page.get_by_role("button", name="Create account", exact=True).click()
    expect(page).to_have_url(f"{server}/dashboard")
    expect(page.get_by_role("heading", name="Your runs", exact=True)).to_be_visible()


def test_signup_edit_name_change_password_and_log_back_in(page: Page, fps_server):
    """The required account actions use the real browser and server sessions."""
    signup(page, fps_server)
    expect(page.locator("#welcome-name")).to_have_text("Welcome back, Lucas.")
    expect(page.locator("#empty-results")).to_contain_text("No completed runs yet.")
    page.get_by_role("link", name="Account", exact=True).click()
    page.locator("#profile-name").fill("Outpost Lucas")
    page.get_by_role("button", name="Save name", exact=True).click()
    expect(page.locator("#profile-status")).to_have_text("Display name saved.")

    page.get_by_label("Current password", exact=True).fill("Incorrect password")
    page.get_by_label("New password", exact=True).fill("New bunker password 456!")
    page.get_by_label("Confirm new password", exact=True).fill(
        "New bunker password 456!"
    )
    page.get_by_role("button", name="Change password", exact=True).click()
    expect(page.locator("#password-status")).to_have_class("form-status error")
    page.get_by_label("Current password", exact=True).fill("Bunker password 123!")
    page.get_by_role("button", name="Change password", exact=True).click()
    expect(page.locator("#password-status")).to_have_text(
        "Password changed. Other devices have been logged out."
    )

    page.get_by_role("button", name="Log out", exact=True).click()
    expect(page).to_have_url(f"{fps_server}/login")
    page.locator("#login-email").fill("lucas@example.test")
    page.locator("#login-password").fill("Bunker password 123!")
    page.get_by_role("button", name="Log in", exact=True).click()
    expect(page.locator("#login-status")).to_have_class("form-status error")
    page.locator("#login-password").fill("New bunker password 456!")
    page.get_by_role("button", name="Log in", exact=True).click()
    expect(page).to_have_url(f"{fps_server}/dashboard")
    expect(page.locator("#welcome-name")).to_have_text("Welcome back, Outpost Lucas.")


def test_signed_out_dashboard_redirects_and_guest_start_stays_native(
    page: Page, fps_server
):
    """Private history is server-protected while the guest Start remains usable."""
    response = page.goto(f"{fps_server}/dashboard")
    assert response.status == 200
    expect(page).to_have_url(f"{fps_server}/login")
    expect(page.get_by_role("heading", name="Log in", exact=True)).to_be_visible()
    page.goto(fps_server)
    expect(page.get_by_role("button", name="Start", exact=True)).to_be_visible()
    assert page.locator("#game-canvas").count() == 0


def verify_other_account_has_no_results(page: Page, server):
    """Log out completely and verify a new account cannot see the first run."""
    page.get_by_role("button", name="Log out", exact=True).click()
    expect(page).to_have_url(f"{server}/login")
    expect(page.get_by_role("heading", name="Log in", exact=True)).to_be_visible()
    signup(page, server, "other@example.test")
    expect(page.locator("#runs-saved")).to_have_text("0")
    expect(page.locator("#results-body tr")).to_have_count(0)
    expect(page.locator("#empty-results")).to_be_visible()


def test_real_game_over_saves_once_and_second_user_has_private_history(
    fps_page: Page, fps_server, fps_game, fps_aim
):
    """Retry a failed real loss save once, then verify its account's private data."""
    attempts = []

    def interrupt_first_save(route):
        if route.request.method == "POST":
            attempts.append(route.request.post_data_json)
            if len(attempts) == 1:
                response = route.fetch()
                assert response.status == 201
                route.abort()
                return
        route.continue_()

    fps_page.route("**/api/results", interrupt_first_save)
    signup(fps_page, fps_server)
    fps_game(clock=True, capture=True, freeze_at=18.1)
    expect(fps_page.locator(".run-account")).to_be_hidden()
    expect(fps_page.locator("#run-save-status")).to_have_text(
        "Playing as Lucas. Completed runs save automatically."
    )
    bounds = fps_page.locator("#game-canvas").bounding_box()
    target = fps_page.evaluate(
        "window.__survival.state.zombies.find(z => z.phase === 'chasing').id"
    )
    cursor = [bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2]
    fps_aim(cursor, target, 1.16)
    expect(fps_page.locator("#points")).to_have_text("510")
    fps_page.clock.fast_forward(250)
    fps_aim(cursor, target)
    expect(fps_page.locator("#points")).to_have_text("660")
    fps_page.clock.fast_forward(45_000)
    expect(fps_page.locator("#game-title")).to_have_text("Game Over")
    expect(fps_page.locator("#run-save-status")).to_have_text(
        "Your result has not been saved. Check your connection and try again."
    )
    fps_page.get_by_role("button", name="Retry saving result", exact=True).click()
    expect(fps_page.locator("#run-save-status")).to_have_text(
        "Result saved to your private dashboard."
    )
    state = fps_page.evaluate("window.__survival.state")
    assert state["encounterStatus"] == "lost"
    assert state["round"] == 1
    assert state["points"] == 660
    assert state["totalKills"] == 1
    assert len(attempts) == 2
    assert attempts[0] == attempts[1]
    assert attempts[1]["round"] == 1
    assert attempts[1]["points"] == 660
    assert attempts[1]["kills"] == 1
    assert attempts[1]["duration_seconds"] == int(state["encounterTime"])
    fps_page.keyboard.press("Escape")
    fps_page.locator("#run-account-link").click()
    expect(fps_page).to_have_url(f"{fps_server}/dashboard")
    expect(fps_page.locator("#runs-saved")).to_have_text("1")
    expect(fps_page.locator("#results-body tr")).to_have_count(1)
    cells = fps_page.locator("#results-body tr td")
    expect(cells.nth(1)).to_have_text("1")
    expect(cells.nth(2)).to_have_text("660")
    expect(cells.nth(3)).to_have_text("1")

    verify_other_account_has_no_results(fps_page, fps_server)
