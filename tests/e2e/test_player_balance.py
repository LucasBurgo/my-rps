"""Native automatic reloads and recovering from a hit while retreating."""

import pytest
from playwright.sync_api import Page, expect

pytestmark = pytest.mark.e2e


@pytest.fixture(scope="session", name="browser")
def fixture_player_balance_browser(fps_browser):
    """Retain real input, renderer configuration, and pytest browser artifacts."""
    return fps_browser


def freeze_clock(page: Page):
    """Finish initial frames, then hold active time still between native actions."""
    page.clock.pause_at(page.evaluate("Date.now() / 1000 + 5"))


def test_empty_pistol_reloads_automatically_and_pause_freezes_it(
    fps_page: Page, fps_game
):
    """Eight native trigger presses start a reload without pressing R."""
    fps_game(clock=True)
    freeze_clock(fps_page)
    for shot in range(8):
        fps_page.keyboard.press("Space")
        if shot < 7:
            fps_page.clock.fast_forward(250)
    empty = fps_page.evaluate("window.__survival.state")
    assert empty["loaded"] == 0
    assert empty["reserve"] == 32
    assert empty["reloading"] is True
    assert empty["totalShots"] == 8
    expect(fps_page.locator("#reload-status")).to_have_text("RELOADING…")

    fps_page.keyboard.press("Escape")
    fps_page.clock.fast_forward(5000)
    frozen = fps_page.evaluate("window.__survival.state")
    assert frozen["reloadRemaining"] == empty["reloadRemaining"]
    assert frozen["loaded"] == 0
    assert frozen["reserve"] == 32

    fps_page.get_by_role("button", name="Resume patrol", exact=True).click()
    fps_page.clock.run_for(20)
    fps_page.clock.fast_forward(2300)
    reloaded = fps_page.evaluate("window.__survival.state")
    assert reloaded["loaded"] == 8
    assert reloaded["reserve"] == 24
    assert reloaded["reloading"] is False
    assert reloaded["totalShots"] == 8
    expect(fps_page.locator("#reload-meter")).to_be_hidden()


def test_held_sten_reloads_and_resumes_firing_without_another_press(
    fps_page: Page, fps_game
):
    """Holding the real automatic-fire input continues after an empty magazine."""
    fps_game(clock=True)
    freeze_clock(fps_page)
    fps_page.keyboard.down("w")
    fps_page.clock.fast_forward(1500)
    fps_page.keyboard.up("w")
    fps_page.keyboard.down("a")
    fps_page.clock.fast_forward(800)
    fps_page.keyboard.up("a")
    expect(fps_page.locator("#wall-buy-prompt")).to_be_visible()
    fps_page.keyboard.press("e")
    expect(fps_page.locator("#weapon-name")).to_have_text("Sten")
    fps_page.keyboard.down("Space")
    for _ in range(31):
        fps_page.clock.fast_forward(120)
    empty = fps_page.evaluate("window.__survival.state")
    assert empty["loaded"] == 0
    assert empty["reserve"] == 128
    assert empty["reloading"] is True
    assert empty["totalShots"] == 32

    fps_page.clock.fast_forward(2700)
    fps_page.keyboard.up("Space")
    continuing = fps_page.evaluate("window.__survival.state")
    assert continuing["loaded"] == 31
    assert continuing["reserve"] == 96
    assert continuing["reloading"] is False
    assert continuing["totalShots"] == 33
    assert continuing["weaponId"] == "sten"
    assert len(continuing["weapons"]) == 2


def test_retreating_after_one_hit_recovers_health_and_pause_freezes_recovery(
    fps_page: Page, fps_game
):
    """One received strike heals after three active seconds away from attacks."""
    fps_game(clock=True)
    fps_page.clock.pause_at(
        fps_page.evaluate(
            "Date.now() / 1000 + 19 - window.__survival.state.encounterTime"
        )
    )
    wounded = fps_page.evaluate("window.__survival.state")
    assert wounded["hitsTaken"] == 1
    assert wounded["encounterStatus"] == "active"
    expect(fps_page.locator("#health-status")).to_have_text("1 / 2 HITS LEFT")
    expect(fps_page.locator("#health-recovery")).to_contain_text("Recovering")
    assert fps_page.locator("#health-recovery").evaluate(
        "node => node.closest('.sr-only') !== null"
    )

    fps_page.keyboard.down("d")
    fps_page.keyboard.down("s")
    fps_page.clock.fast_forward(800)
    fps_page.keyboard.up("d")
    fps_page.keyboard.up("s")
    fps_page.clock.fast_forward(1000)
    recovering = fps_page.evaluate("window.__survival.state")
    assert recovering["hitsTaken"] == 1
    assert 0 < recovering["recoveryRemaining"] < 1.5
    fps_page.keyboard.press("Escape")
    fps_page.clock.fast_forward(5000)
    paused = fps_page.evaluate("window.__survival.state")
    assert paused["recoveryRemaining"] == recovering["recoveryRemaining"]
    assert paused["hitsTaken"] == 1

    fps_page.get_by_role("button", name="Resume patrol", exact=True).click()
    fps_page.clock.run_for(20)
    fps_page.clock.fast_forward(1200)
    healed = fps_page.evaluate("window.__survival.state")
    assert healed["hitsTaken"] == 0
    assert healed["recoveryRemaining"] == 0
    assert healed["encounterStatus"] == "active"
    assert healed["weapons"] == wounded["weapons"]
    assert healed["points"] == 500
    expect(fps_page.locator("#health-status")).to_have_text("2 / 2 HITS LEFT")
    expect(fps_page.locator("#health-recovery")).to_be_hidden()
