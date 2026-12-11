"""The default local command opens only the FPS and reloads its own start screen."""

import re

import pytest
from playwright.sync_api import Page, expect

pytestmark = pytest.mark.e2e


def test_default_launcher_and_saved_template_stay_in_fps(page: Page, launch_fps):
    """The plain Start page is clickable before graphics and survives a saved edit."""
    project, address = launch_fps
    page.goto(address)
    expect(page.locator("form")).to_have_text("Start")
    expect(
        page.get_by_role("navigation", name="Account navigation").get_by_role("link")
    ).to_have_text(["Log in", "Create account", "Dashboard"])
    start = page.get_by_role("button", name="Start", exact=True)
    expect(start).to_be_visible()
    expect(start).to_be_enabled()
    expect(page.locator("form")).to_have_attribute("action", "/play")
    expect(page.locator("form")).to_have_attribute("method", "get")
    expect(page.get_by_role("link", name=re.compile(r"RPS|Rock", re.I))).to_have_count(
        0
    )
    expect(page).to_have_url(address + "/")

    template = project / "templates" / "start.html"
    template.write_text(
        re.sub(
            r"<title>.*?</title>",
            "<title>Saved FPS title</title>",
            template.read_text(encoding="utf-8"),
            count=1,
            flags=re.DOTALL,
        ),
        encoding="utf-8",
    )

    expect(page).to_have_title("Saved FPS title")
    expect(page.locator("form")).to_have_text("Start")
    expect(
        page.get_by_role("navigation", name="Account navigation").get_by_role("link")
    ).to_have_text(["Log in", "Create account", "Dashboard"])
    expect(start).to_be_visible()
    expect(start).to_be_enabled()
    expect(page.get_by_role("link", name=re.compile(r"RPS|Rock", re.I))).to_have_count(
        0
    )
    expect(page).to_have_url(address + "/")
