"""Continuing waves, indoor emergence, round HUD, and contextual repairs."""

import pytest
from playwright.sync_api import Page, expect

pytestmark = pytest.mark.e2e


@pytest.fixture(scope="session", name="browser")
def fixture_progression_browser(fps_browser):
    """Use the same full Chromium renderer as the live survival controls."""
    return fps_browser


@pytest.mark.unit
@pytest.mark.parametrize(
    "round_number,count,health",
    [
        (1, 5, 150),
        (2, 9, 250),
        (5, 24, 550),
        (9, 36, 950),
        (10, 39, 1045),
        (11, 42, 1149),
        (12, 45, 1263),
    ],
)
def test_round_counts_and_health_have_literal_outcomes(
    fps_module, round_number, count, health
):
    """Later waves contain more zombies, with the selected increasing health curve."""
    result = fps_module("zombies", "return rules.roundConfig(data);", round_number)
    assert result == {"round": round_number, "count": count, "health": health}


@pytest.mark.unit
@pytest.mark.parametrize("invalid_round", [0, -1, 1.5])
def test_invalid_round_number_is_rejected(fps_module, invalid_round):
    """An impossible round cannot create an empty or malformed wave."""
    script = """
        try { rules.roundConfig(data); return false; }
        catch (error) { return error instanceof RangeError; }
    """
    rejected = fps_module(
        "zombies",
        script,
        invalid_round,
    )
    assert rejected is True


@pytest.mark.unit
def test_live_or_queued_enemies_keep_the_current_round(fps_module):
    """Killing the first arrival does not skip the rest of its wave."""
    script = """
        const first = rules.advanceEncounter(
            rules.createEncounter(), 2.1, {x: 0, z: 3}
        );
        const kill = rules.hitZombie(first, 'zombie-1', 'garand', 'head');
        const next = rules.advanceEncounter(kill.state, 5, {x: 0, z: 3});
        return {round: next.round, status: next.status,
            alive: next.zombies.filter(z => z.health > 0).length,
            queued: next.zombies.some(z => z.phase === 'waiting')};
    """
    result = fps_module(
        "zombies",
        script,
    )
    assert result == {"round": 1, "status": "active", "alive": 4, "queued": True}


@pytest.mark.unit
def test_indoor_emergence_reaches_player_with_intact_boards(fps_module):
    """An indoor ground spawn can attack without using the north window."""
    script = """
        let state = rules.createEncounter();
        state.zombies = state.zombies.map(z => ({...z,
            spawnAt: z.spawnLocation === 'indoor' ? z.spawnAt : 1000}));
        const emerging = rules.advanceEncounter(state, 12.5, {x: 0, z: 3});
        const rising = emerging.zombies.find(z => z.phase === 'emerging');
        const after = rules.advanceEncounter(emerging, 12, {x: 0, z: 3});
        return {spawn: {location: rising.spawnLocation, type: rising.spawnType,
                    x: rising.x, z: rising.z, progress: rising.emergeProgress},
            hits: after.hitsTaken, status: after.status, boards: after.boardsRemaining};
    """
    result = fps_module(
        "zombies",
        script,
    )
    spawn = result.pop("spawn")
    assert spawn["location"] == "indoor"
    assert spawn["type"] == "ground"
    assert -5.7 < spawn["x"] < 5.7
    assert -4.7 < spawn["z"] < 4.7
    assert 0 < spawn["progress"] < 1
    assert result == {"hits": 2, "status": "lost", "boards": 5}


@pytest.mark.unit
@pytest.mark.parametrize(
    "case",
    [
        {"round": 1, "health": 150, "weapon": "garand", "remaining": [0]},
        {"round": 1, "health": 150, "weapon": "sten", "remaining": [0]},
        {"round": 1, "health": 150, "weapon": "m1911", "remaining": [0]},
        {"round": 2, "health": 250, "weapon": "garand", "remaining": [25, 0]},
        {"round": 2, "health": 250, "weapon": "sten", "remaining": [90, 0]},
        {"round": 2, "health": 250, "weapon": "m1911", "remaining": [90, 0]},
        {"round": 3, "health": 350, "weapon": "garand", "remaining": [125, 0]},
        {"round": 3, "health": 350, "weapon": "sten", "remaining": [190, 30, 0]},
        {"round": 3, "health": 350, "weapon": "m1911", "remaining": [190, 30, 0]},
        {
            "round": 10,
            "health": 1045,
            "weapon": "garand",
            "remaining": [820, 595, 370, 145, 0],
        },
        {
            "round": 10,
            "health": 1045,
            "weapon": "sten",
            "remaining": [885, 725, 565, 405, 245, 85, 0],
        },
        {
            "round": 10,
            "health": 1045,
            "weapon": "m1911",
            "remaining": [885, 725, 565, 405, 245, 85, 0],
        },
    ],
)
def test_fixed_headshot_damage_needs_more_shots_in_later_rounds(fps_module, case):
    """The round-one headshot kill becomes multiple hits as zombie health grows."""
    script = """
        let state = rules.advanceEncounter(
            rules.createEncounter(), 2.1, {x: 0, z: 3}
        );
        state = {...state, round: data.round, zombies: state.zombies.map((z, index) =>
            index === 0 ? {...z, health: data.health, maxHealth: data.health} : z)};
        const remaining = [], rewards = [];
        for (let shot = 0; shot < data.shots; shot += 1) {
            const result = rules.hitZombie(state, 'zombie-1', data.weapon, 'head');
            state = result.state;
            remaining.push(state.zombies[0].health);
            rewards.push(result.points);
        }
        return {remaining, rewards, dead: state.zombies[0].phase === 'dead'};
    """
    result = fps_module(
        "zombies",
        script,
        {**case, "shots": len(case["remaining"])},
    )
    assert result["remaining"] == case["remaining"]
    assert result["rewards"] == [10] * (len(case["remaining"]) - 1) + [150]
    assert result["dead"] is True


@pytest.mark.unit
@pytest.mark.parametrize("status", ["active", "intermission"])
def test_one_repair_restores_one_board_and_leaves_entered_enemies_inside(
    fps_module, status
):
    """Interaction repairs one plank without teleporting a chasing enemy."""
    script = """
        const state = rules.createEncounter();
        state.status = data;
        state.boardsRemaining = 2;
        state.boardTimer = 1.7;
        state.zombies[0] = {...state.zombies[0], phase: 'chasing', x: 1, z: 1};
        const repaired = rules.repairBarricade(state, true);
        return {repaired: repaired.repaired, reason: repaired.reason,
            boards: repaired.state.boardsRemaining, timer: repaired.state.boardTimer,
            enemy: {phase: repaired.state.zombies[0].phase,
                x: repaired.state.zombies[0].x, z: repaired.state.zombies[0].z},
            originalBoards: state.boardsRemaining};
    """
    result = fps_module(
        "zombies",
        script,
        status,
    )
    assert result == {
        "repaired": True,
        "reason": None,
        "boards": 3,
        "timer": 0,
        "enemy": {"phase": "chasing", "x": 1, "z": 1},
        "originalBoards": 2,
    }


@pytest.mark.unit
def test_repairs_require_range_missing_boards_and_a_running_game(fps_module):
    """Far, full, or Game Over repairs cannot change the barricade."""
    script = """
        const full = rules.createEncounter();
        const damaged = {...full, boardsRemaining: 2};
        const cases = [rules.repairBarricade(full, true),
            rules.repairBarricade(damaged, false),
            rules.repairBarricade({...damaged, status: 'lost'}, true)];
        return cases.map(result => ({repaired: result.repaired,
            reason: result.reason, boards: result.state.boardsRemaining}));
    """
    result = fps_module(
        "zombies",
        script,
    )
    assert result == [
        {"repaired": False, "reason": "full", "boards": 5},
        {"repaired": False, "reason": "out-of-range", "boards": 2},
        {"repaired": False, "reason": "game-over", "boards": 2},
    ]


def test_round_display_uses_the_word_round_instead_of_tallies(fps_module):
    """Every round stays readable as text, including single and double digits."""
    script = """
        const label = document.createElement('span');
        return [1, 9, 10].map(round => {
            rules.renderRound(label, round);
            return {round, accessible: label.getAttribute('aria-label'),
                format: label.dataset.format, text: label.textContent,
                marks: label.querySelectorAll('.tally-mark').length};
        });
    """
    result = fps_module("hud", script)
    assert result == [
        {
            "round": 1,
            "accessible": "Round 1",
            "format": "text",
            "text": "Round 1",
            "marks": 0,
        },
        {
            "round": 9,
            "accessible": "Round 9",
            "format": "text",
            "text": "Round 9",
            "marks": 0,
        },
        {
            "round": 10,
            "accessible": "Round 10",
            "format": "text",
            "text": "Round 10",
            "marks": 0,
        },
    ]


def test_actor_visuals_follow_active_round_and_dispose_finished_bodies(fps_scene):
    """Waiting waves and old corpses do not accumulate renderable enemy meshes."""
    script = """
        const state = createEncounter();
        state.zombies[0].phase = 'approaching';
        world.syncEncounter(state, 0);
        const actor = world.scene.getObjectByName('zombie-1');
        const firstPresent = Boolean(actor);
        const waitingAbsent = !world.scene.getObjectByName('zombie-2');
        let disposed = 0;
        const mesh = actor.getObjectByProperty('isMesh', true);
        mesh.geometry.addEventListener('dispose', () => {disposed += 1;});
        const next = {...state, round: 2, zombies: state.zombies.map((z, index) =>
            ({...z, id: `round-2-zombie-${index + 1}`, phase: 'waiting'}))};
        world.syncEncounter(next, 1);
        const oldRemoved = !world.scene.getObjectByName('zombie-1');
        next.zombies[0].phase = 'chasing';
        world.syncEncounter(next, 2);
        const nextPresent = Boolean(world.scene.getObjectByName('round-2-zombie-1'));
        next.zombies[0] = {...next.zombies[0], phase: 'dead', health: 0, deathAt: 2};
        world.syncEncounter(next, 6);
        return {firstPresent, waitingAbsent, oldRemoved, disposed, nextPresent,
            deadRemoved: !world.scene.getObjectByName('round-2-zombie-1')};
    """
    result = fps_scene(script)
    assert result == {
        "firstPresent": True,
        "waitingAbsent": True,
        "oldRemoved": True,
        "disposed": 1,
        "nextPresent": True,
        "deadRemoved": True,
    }


def test_real_round_one_hud_shows_text_without_barricade_status(
    fps_page: Page, fps_game
):
    """The playable start shows the round at bottom-left without a board counter."""
    fps_game()
    number = fps_page.locator("#round-number")
    expect(number).to_have_attribute("aria-label", "Round 1")
    expect(number).to_have_text("Round 1")
    expect(number.locator(".tally-mark")).to_have_count(0)
    expect(fps_page.locator("#encounter-status")).to_have_count(0)
    expect(fps_page.locator("#repair-prompt")).to_be_hidden()
    position = fps_page.evaluate("""() => {
            const round = document.querySelector('#round-display').getBoundingClientRect();
            return {x: round.x, y: round.y, width: innerWidth, height: innerHeight};
        }""")
    assert position["x"] < position["width"] / 2
    assert position["y"] > position["height"] / 2


def test_native_wave_transition_keeps_earned_points_and_remaining_ammo(
    fps_page: Page, fps_game, fps_aim
):
    """Five real headshots lead to round two with the same loadout and score."""
    fps_game(clock=True, capture=True, freeze_at=18.1)
    bounds = fps_page.locator("#game-canvas").bounding_box()
    assert fps_page.evaluate("window.__survival.state.encounterStatus") == "active"
    assert fps_page.evaluate("window.__survival.state.hitsTaken") == 0
    cursor = [bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2]
    for zombie_id in ["zombie-3", "zombie-4"]:
        fps_aim(cursor, zombie_id)
        fps_page.clock.fast_forward(250)
    fps_page.clock.fast_forward(10000)
    for index, zombie_id in enumerate(["zombie-1", "zombie-2", "zombie-5"]):
        fps_aim(cursor, zombie_id)
        if index < 2:
            fps_page.clock.fast_forward(250)
    cleared = fps_page.evaluate("window.__survival.state")
    assert cleared["encounterStatus"] == "intermission"
    assert cleared["round"] == 1
    assert cleared["points"] == 1250
    assert cleared["loaded"] == 3
    assert cleared["reserve"] == 32
    assert cleared["hitsTaken"] == 0
    fps_page.keyboard.press("Escape")
    fps_page.clock.fast_forward(12000)
    assert fps_page.evaluate("window.__survival.state.roundRemaining") == pytest.approx(
        5
    )
    expect(fps_page.locator("#entry-overlay")).to_be_visible()
    fps_page.get_by_role("button", name="Resume patrol", exact=True).click()
    fps_page.clock.run_for(20)
    fps_page.clock.fast_forward(5000)
    wave = fps_page.evaluate("window.__survival.state")
    assert wave["round"] == 2
    assert wave["encounterStatus"] == "active"
    assert wave["points"] == 1250
    assert wave["loaded"] == 3
    assert wave["reserve"] == 32
    assert wave["weapons"] == cleared["weapons"]
    assert len(wave["zombies"]) == 9
    assert all(zombie["maxHealth"] == 250 for zombie in wave["zombies"])
    expect(fps_page.locator("#round-number")).to_have_attribute("aria-label", "Round 2")
    expect(fps_page.locator("#round-number")).to_have_text("Round 2")
    expect(fps_page.locator("#round-number .tally-mark")).to_have_count(0)


def test_native_interact_repairs_one_board_without_awarding_points(
    fps_page: Page, fps_game
):
    """Walking to the window gives an E prompt and each press restores one plank."""
    fps_game(clock=True, freeze_at=5)
    fps_page.keyboard.down("w")
    fps_page.clock.fast_forward(1500)
    fps_page.keyboard.up("w")
    assert fps_page.evaluate("window.__survival.state.z") < -3.3
    # First board removal occurs around 16 active seconds. Advance to that
    # encounter time, rather than adding 16 seconds after variable render time.
    fps_page.clock.fast_forward(9500)
    before = fps_page.evaluate("window.__survival.state")
    assert before["encounterStatus"] == "active"
    assert before["encounterTime"] == pytest.approx(16, abs=0.1)
    assert before["boardsRemaining"] < 5
    expect(fps_page.locator("#repair-prompt")).to_be_visible()
    expected = before["boardsRemaining"]
    while expected < 5:
        fps_page.keyboard.press("e")
        expected += 1
        repaired = fps_page.evaluate("window.__survival.state")
        assert repaired["boardsRemaining"] == expected
        assert repaired["points"] == before["points"]
        assert repaired["weapons"] == before["weapons"]
    expect(fps_page.locator("#repair-prompt")).to_be_hidden()
    fps_page.keyboard.press("e")
    assert fps_page.evaluate("window.__survival.state.boardsRemaining") == 5
