"""Actual room controls and literal movement expectations in Chromium."""

import math
import re

import pytest
from playwright.sync_api import Page, expect

pytestmark = pytest.mark.e2e


@pytest.fixture(scope="session", name="browser")
def fixture_survival_browser(fps_browser):
    """Retain the existing page/context artifacts with the shared FPS browser."""
    return fps_browser


def test_boarded_window_stops_forward_movement(page: Page, fps_server):
    """The learner's window remains solid scenery when walked into repeatedly."""
    page.goto(fps_server)
    result = page.evaluate("""async () => {
            const { advancePosition } = await import('/static/survival/movement.js');
            const atWindow = advancePosition(
                {x: 0, z: -4.6}, {forward: true}, 0, 1
            );
            const stillAtWindow = advancePosition(
                atWindow, {forward: true}, 0, 1
            );
            return {atWindow, stillAtWindow};
        }""")
    assert result["atWindow"] == {"x": 0, "z": -4.7}
    assert result["stillAtWindow"] == {"x": 0, "z": -4.7}


def test_movement_and_look_have_literal_expected_results(page: Page, fps_server):
    """WASD follows the view, diagonal speed is bounded, and look cannot flip."""
    page.goto(fps_server)
    result = page.evaluate("""async () => {
            const { advancePosition, lookDirection } =
                await import('/static/survival/movement.js');
            const origin = {x: 0, z: 0};
            return {
                forward: advancePosition(origin, {forward: true}, 0, 1),
                backward: advancePosition(origin, {backward: true}, 0, 1),
                left: advancePosition(origin, {left: true}, 0, 1),
                right: advancePosition(origin, {right: true}, 0, 1),
                diagonal: advancePosition(
                    origin, {forward: true, right: true}, 0, 1
                ),
                turned: advancePosition(origin, {forward: true}, Math.PI / 2, 1),
                cancel: advancePosition(
                    origin, {forward: true, backward: true}, 0, 1
                ),
                look: lookDirection(0, 0, 100, 100),
                down: lookDirection(0, 0, 0, 100000),
                up: lookDirection(0, 0, 0, -100000)
            };
        }""")
    assert result["forward"] == {"x": 0, "z": -4.5}
    assert result["backward"] == {"x": 0, "z": 4.5}
    assert result["left"] == {"x": -4.5, "z": 0}
    assert result["right"] == {"x": 4.5, "z": 0}
    assert result["cancel"] == {"x": 0, "z": 0}
    assert math.hypot(*result["diagonal"].values()) == pytest.approx(4.5)
    assert result["turned"]["x"] == pytest.approx(-4.5)
    assert result["turned"]["z"] == pytest.approx(0, abs=1e-10)
    assert result["look"] == {"yaw": -0.2, "pitch": -0.2}
    assert result["down"]["pitch"] == -1.45
    assert result["up"]["pitch"] == 1.45


def test_walk_look_pause_resume_and_reset(page: Page, fps_server):
    """Real keys and mouse exercise controls without rule mocks."""
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(fps_server)
    expect(page.locator("form")).to_have_text("Start")
    expect(page.locator("form")).to_have_attribute("method", "get")
    expect(
        page.get_by_role("navigation", name="Account navigation").get_by_role("link")
    ).to_have_text(["Log in", "Create account", "Dashboard"])
    expect(page.get_by_role("button", name="Start", exact=True)).to_be_enabled()
    page.get_by_role("button", name="Start", exact=True).click()
    expect(page).to_have_url(re.compile(rf"^{re.escape(fps_server)}/play[?]?$"))
    expect(page).to_have_title("Last Post | Survival prototype")
    page.wait_for_function("window.__survival?.state.ready === true")
    page.wait_for_function("window.__survival.state.paused === false")
    expect(page.locator("#entry-overlay")).to_be_hidden()
    expect(page.locator("#game-canvas")).to_be_visible()
    page.locator("#game-canvas").click()
    page.wait_for_function("document.pointerLockElement?.id === 'game-canvas'")

    page.keyboard.down("w")
    page.wait_for_function("window.__survival.state.z < 2.6")
    page.keyboard.up("w")
    page.keyboard.down("d")
    page.wait_for_function("window.__survival.state.x > 0.3")
    page.keyboard.up("d")
    before_look = page.evaluate("window.__survival.state.yaw")
    assert page.evaluate("document.pointerLockElement?.id") == "game-canvas"
    page.mouse.move(950, 350)
    page.wait_for_function(
        "previous => window.__survival.state.yaw !== previous", arg=before_look
    )

    page.keyboard.down("w")
    page.keyboard.press("Escape")
    page.wait_for_function(
        "window.__survival.state.paused && document.pointerLockElement === null"
    )
    expect(page.get_by_role("button", name="Resume patrol")).to_be_visible()
    page.get_by_role("button", name="Resume patrol").click()
    page.wait_for_function("window.__survival.state.paused === false")
    position = page.evaluate("""async () => {
            const before = window.__survival.state;
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            const after = window.__survival.state;
            return {before: {x: before.x, z: before.z},
                    after: {x: after.x, z: after.z}};
        }""")
    assert position["after"] == position["before"]
    page.keyboard.up("w")

    page.keyboard.press("Escape")
    page.wait_for_function(
        "window.__survival.state.paused && document.pointerLockElement === null"
    )
    page.get_by_role("button", name="Reset position", exact=True).click()
    state = page.evaluate("window.__survival.state")
    assert (state["x"], state["z"], state["yaw"], state["pitch"]) == (0, 3, 0, 0)
    assert not errors


def test_unavailable_webgl_keeps_help_and_reload(page: Page, fps_server):
    """A graphics failure offers recovery on the gameplay page."""
    page.add_init_script("""(() => {
            const original = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function(kind, ...options) {
                if (kind === 'webgl2') return null;
                return original.call(this, kind, ...options);
            };
        })();""")
    page.goto(fps_server + "/play")
    expect(page.locator("#loading-status")).to_contain_text("needs WebGL 2")
    expect(page.get_by_role("button", name="Reload game", exact=True)).to_be_enabled()
    expect(page.locator("#entry-overlay")).to_be_visible()
    expect(page.locator("body")).not_to_contain_text("Rock, Paper, Scissors")
    expect(
        page.get_by_role("link", name="Back to Rock, Paper, Scissors")
    ).to_have_count(0)


def test_start_enters_game_when_mouse_capture_is_denied(page: Page, fps_server):
    """Denied capture cannot block native Start, walking, or drag-to-look."""
    page.add_init_script("""(() => {
            HTMLCanvasElement.prototype.requestPointerLock = () =>
                Promise.reject(new DOMException('Mouse capture blocked',
                                                'NotAllowedError'));
        })();""")
    page.goto(fps_server)
    page.get_by_role("button", name="Start", exact=True).click()
    expect(page).to_have_url(re.compile(rf"^{re.escape(fps_server)}/play[?]?$"))
    page.wait_for_function("window.__survival?.state.ready === true")
    page.wait_for_function("window.__survival.state.paused === false")
    expect(page.locator("#entry-overlay")).to_be_hidden()
    expect(page.locator("#game-canvas")).to_be_visible()
    page.locator("#game-canvas").click()
    expect(page.locator("#control-status")).to_contain_text("drag")
    assert page.locator("#control-status").evaluate(
        "node => node.closest('.sr-only') !== null"
    )
    assert page.evaluate("document.pointerLockElement") is None
    page.keyboard.down("w")
    page.wait_for_function("window.__survival.state.z < 2.6")
    page.keyboard.up("w")
    before_look = page.evaluate("window.__survival.state.yaw")
    page.mouse.move(600, 350)
    page.mouse.down()
    page.mouse.move(700, 380)
    page.mouse.up()
    page.wait_for_function(
        "previous => window.__survival.state.yaw !== previous", arg=before_look
    )
    assert page.evaluate("document.pointerLockElement") is None


def test_missing_module_offers_reload_instead_of_dead_start(page: Page, fps_server):
    """The gameplay loader handles a missing dependency visibly."""
    page.route("**/static/survival/movement.js", lambda route: route.abort())
    page.goto(fps_server + "/play")
    expect(page.get_by_role("button", name="Reload game", exact=True)).to_be_enabled()
    expect(page.locator("#loading-status")).to_contain_text("could not load")
    expect(page.locator("#entry-overlay")).to_be_visible()


def test_plain_start_navigates_without_javascript(browser, fps_server):
    """Native Start and account links stay clickable with JavaScript disabled."""
    context = browser.new_context(java_script_enabled=False)
    try:
        page = context.new_page()
        page.goto(fps_server)
        expect(page.locator("form")).to_have_text("Start")
        expect(page.locator("form")).to_have_attribute("method", "get")
        expect(
            page.get_by_role("navigation", name="Account navigation").get_by_role(
                "link"
            )
        ).to_have_text(["Log in", "Create account", "Dashboard"])
        start = page.get_by_role("button", name="Start", exact=True)
        expect(start).to_be_visible()
        expect(start).to_be_enabled()
        start.click()
        expect(page).to_have_url(re.compile(rf"^{re.escape(fps_server)}/play[?]?$"))
        expect(page).to_have_title("Last Post | Survival prototype")
    finally:
        context.close()
