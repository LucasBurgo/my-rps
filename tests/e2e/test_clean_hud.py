"""The playing HUD contains only useful round, score, weapon, and ammo information."""

import pytest
from playwright.sync_api import Page, expect

pytestmark = pytest.mark.e2e


@pytest.fixture(scope="session", name="browser")
def fixture_clean_hud_browser(fps_browser):
    """Use the actual FPS renderer for native HUD and point-feedback checks."""
    return fps_browser


def test_normal_hud_only_shows_the_requested_values(fps_page: Page, fps_game):
    """The initial playing screen has no small labels, branding, or tally marks."""
    fps_game()
    payload = fps_page.evaluate("""() => {
        const values = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            const node = walker.currentNode;
            const parent = node.parentElement;
            const value = node.textContent.trim();
            if (!value || !parent || parent.closest('.sr-only, [hidden]')) continue;
            const box = parent.getBoundingClientRect();
            const style = getComputedStyle(parent);
            if (box.width && box.height && style.visibility !== 'hidden'
                    && style.display !== 'none') values.push(value);
        }
        return values;
    }""")
    assert payload == ["Round 1", "500", "M1911", "8", "/", "32"]
    expect(fps_page.locator(".tally-mark, .hud-top, .compact-controls")).to_have_count(
        0
    )
    slots = fps_page.locator("#inventory-count .weapon-slot").evaluate_all(
        "nodes => nodes.map(node => ({weapon:node.dataset.weapon,"
        "active:node.classList.contains('active'),"
        "empty:node.classList.contains('empty'),"
        "icons:node.querySelectorAll('svg').length}))"
    )
    assert slots == [
        {"weapon": "m1911", "active": True, "empty": False, "icons": 1},
        {"weapon": "", "active": False, "empty": True, "icons": 0},
    ]
    expect(fps_page.locator("#point-gain")).to_be_hidden()


def test_status_announcements_are_clipped_out_of_the_visual_hud(fps_page, fps_game):
    """Useful accessibility announcements remain without drawing extra HUD text."""
    fps_game()
    clipped = fps_page.evaluate("""() => {
        const ids = ['control-status', 'patrol-status', 'health-status',
            'health-recovery', 'reload-status', 'round-banner', 'action-message'];
        return ids.map(id => {
            const node = document.getElementById(id);
            const region = node?.closest('.sr-only');
            if (!region) return false;
            const style = getComputedStyle(region);
            return style.width === '1px' && style.height === '1px'
                && style.overflow === 'hidden' && style.clipPath === 'inset(50%)';
        });
    }""")
    assert clipped == [True] * 7
    fps_page.keyboard.press("Escape")
    expect(fps_page.locator(".pause-controls")).to_be_visible()
    expect(fps_page.locator(".pause-controls")).to_contain_text("WASD")


def test_real_hits_show_only_numeric_rewards_and_the_660_total(
    fps_page, fps_game, fps_aim
):
    """A body hit and a kill show +10/+150 while adding to the learner's 660."""
    fps_game(clock=True, capture=True, freeze_at=18.1)
    bounds = fps_page.locator("#game-canvas").bounding_box()
    target_id = fps_page.evaluate(
        "window.__survival.state.zombies.find(z => z.phase === 'chasing').id"
    )
    cursor = [bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2]
    fps_aim(cursor, target_id, 1.16)
    expect(fps_page.locator("#points")).to_have_text("510")
    expect(fps_page.locator("#point-gain")).to_have_text("+10")
    expect(fps_page.locator("#point-gain")).to_be_visible()
    fps_page.clock.fast_forward(250)
    fps_aim(cursor, target_id)
    expect(fps_page.locator("#points")).to_have_text("660")
    expect(fps_page.locator("#point-gain")).to_have_text("+150")
    expect(fps_page.locator("#point-gain")).to_be_visible()
    assert fps_page.evaluate("window.__survival.state.totalShots") == 2
    fps_page.clock.fast_forward(1200)
    expect(fps_page.locator("#point-gain")).to_be_hidden()
