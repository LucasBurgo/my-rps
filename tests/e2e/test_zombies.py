"""Literal zombie rules, scene hit detection, and the real encounter HUD."""

import pytest
from playwright.sync_api import Page, expect

pytestmark = pytest.mark.e2e


@pytest.fixture(scope="session", name="browser")
def fixture_zombie_browser(fps_browser):
    """Keep the configured FPS renderer and pytest browser artifacts."""
    return fps_browser


@pytest.mark.unit
def test_nonlethal_hit_then_kill_adds_to_660(fps_module):
    """The learner's example adds ten and then 150 to the original 500."""
    script = """
        const state = rules.advanceEncounter(
            rules.createEncounter(), 2.1, {x: 0, z: 3}
        );
        const first = rules.hitZombie(state, 'zombie-1', 'garand', 'body');
        const kill = rules.hitZombie(first.state, 'zombie-1', 'garand', 'body');
        return 500 + first.points + kill.points;
    """
    total = fps_module(
        "zombies",
        script,
    )
    assert total == 660


@pytest.mark.unit
@pytest.mark.parametrize(
    "case",
    [
        {"weapon": "garand", "zone": "body", "health": [75, 0], "rewards": [10, 150]},
        {"weapon": "garand", "zone": "head", "health": [0], "rewards": [150]},
        {"weapon": "sten", "zone": "head", "health": [0], "rewards": [150]},
        {"weapon": "m1911", "zone": "head", "health": [0], "rewards": [150]},
        {
            "weapon": "m1911",
            "zone": "body",
            "health": [115, 80, 45, 10, 0],
            "rewards": [10, 10, 10, 10, 150],
        },
        {
            "weapon": "sten",
            "zone": "body",
            "health": [110, 70, 30, 0],
            "rewards": [10, 10, 10, 150],
        },
    ],
)
def test_weapon_damage_and_literal_headshot_outcomes(fps_module, case):
    """All three guns kill with a round-one headshot; body hits remain weaker."""
    script = """
        let state = rules.advanceEncounter(
            rules.createEncounter(), 2.1, {x: 0, z: 3}
        );
        const health = [], rewards = [], kills = [];
        for (let shot = 0; shot < data.shots; shot += 1) {
            const hit = rules.hitZombie(state, 'zombie-1', data.weapon, data.zone);
            state = hit.state;
            health.push(state.zombies[0].health);
            rewards.push(hit.points);
            kills.push(hit.killed);
        }
        const repeated = rules.hitZombie(state, 'zombie-1', data.weapon, data.zone);
        return {health, rewards, kills, phase: state.zombies[0].phase,
            repeated: {hit: repeated.hit, killed: repeated.killed,
                       points: repeated.points}};
    """
    result = fps_module(
        "zombies",
        script,
        {"weapon": case["weapon"], "zone": case["zone"], "shots": len(case["health"])},
    )
    assert result == {
        "health": case["health"],
        "rewards": case["rewards"],
        "kills": [False] * (len(case["health"]) - 1) + [True],
        "phase": "dead",
        "repeated": {"hit": False, "killed": False, "points": 0},
    }


@pytest.mark.unit
@pytest.mark.parametrize(
    "target,weapon,zone",
    [
        ("missing", "garand", "body"),
        ("zombie-1", "unknown", "body"),
        ("zombie-1", "garand", "leg"),
    ],
)
def test_invalid_shots_preserve_encounter(fps_module, target, weapon, zone):
    """Unsupported weapons, target IDs, or body regions cannot earn points."""
    script = """
        const state = rules.advanceEncounter(
            rules.createEncounter(), 2.1, {x: 0, z: 3}
        );
        const before = JSON.stringify(state);
        const result = rules.hitZombie(state, data.target, data.weapon, data.zone);
        return {hit: result.hit, points: result.points,
                unchanged: JSON.stringify(result.state) === before};
    """
    result = fps_module(
        "zombies",
        script,
        {"target": target, "weapon": weapon, "zone": zone},
    )
    assert result == {"hit": False, "points": 0, "unchanged": True}


@pytest.mark.unit
def test_five_spawns_include_gradual_ground_emergence(fps_module):
    """The finite group contains three walkers and two rising ground spawns."""
    script = """
        const initial = rules.createEncounter();
        const hiddenShot = rules.hitZombie(initial, 'zombie-1', 'garand', 'head');
        const rising = rules.advanceEncounter(initial, 12.5, {x: 0, z: 3});
        const emerged = rules.advanceEncounter(rising, 2, {x: 0, z: 3});
        return {count: initial.zombies.length,
            walking: initial.zombies.filter(z => z.spawnType === 'walk').length,
            ground: initial.zombies.filter(z => z.spawnType === 'ground').length,
            hiddenHit: hiddenShot.hit,
            rising: {phase: rising.zombies[2].phase,
                     progress: rising.zombies[2].emergeProgress},
            emerged: {phase: emerged.zombies[2].phase,
                      progress: emerged.zombies[2].emergeProgress},
            unchanged: initial.elapsed === 0 && initial.zombies[2].phase === 'waiting'};
    """
    result = fps_module(
        "zombies",
        script,
    )
    assert result["count"] == 5
    assert result["walking"] == 3
    assert result["ground"] == 2
    assert result["hiddenHit"] is False
    assert result["rising"]["phase"] == "emerging"
    assert 0 < result["rising"]["progress"] < 1
    assert result["emerged"] == {"phase": "chasing", "progress": 1}
    assert result["unchanged"] is True


@pytest.mark.unit
def test_boards_break_one_at_a_time_before_window_entry(fps_module):
    """An enemy at the barricade must remove every board before climbing in."""
    script = """
        let state = rules.createEncounter();
        state.zombies = state.zombies.map((z, index) => ({...z,
            spawnAt: 1000, phase: index === 0 ? 'barricade' : 'waiting',
            x: 0, z: -5.8}));
        const before = rules.advanceEncounter(state, 1.7, {x: 0, z: 3});
        const steps = [];
        for (let board = 0; board < 5; board += 1) {
            state = rules.advanceEncounter(state, 1.8, {x: 0, z: 3});
            steps.push({boards: state.boardsRemaining,
                        phase: state.zombies[0].phase});
        }
        const entering = rules.advanceEncounter(state, 0.05, {x: 0, z: 3});
        const inside = rules.advanceEncounter(entering, 2.1, {x: 0, z: 3});
        return {before: before.boardsRemaining, steps,
            entering: entering.zombies[0].phase,
            inside: {phase: inside.zombies[0].phase, z: inside.zombies[0].z}};
    """
    result = fps_module(
        "zombies",
        script,
    )
    assert result["before"] == 5
    assert [step["boards"] for step in result["steps"]] == [4, 3, 2, 1, 0]
    assert all(step["phase"] == "barricade" for step in result["steps"][:4])
    assert result["entering"] == "entering"
    assert result["inside"]["phase"] == "chasing"
    assert result["inside"]["z"] > -4.7


@pytest.mark.unit
def test_chasing_moves_toward_player_without_remote_damage(fps_module):
    """An entered zombie follows the player; a distant one cannot hit yet."""
    script = """
        const state = rules.createEncounter();
        state.zombies = state.zombies.map((z, index) => ({...z,
            spawnAt: 1000, phase: index === 0 ? 'chasing' : 'waiting',
            x: 2, z: -1}));
        const after = rules.advanceEncounter(state, 1, {x: 0, z: 3});
        return {before: Math.hypot(2, -4),
            after: Math.hypot(after.zombies[0].x, after.zombies[0].z - 3),
            hits: after.hitsTaken, status: after.status};
    """
    result = fps_module(
        "zombies",
        script,
    )
    assert result["after"] < result["before"]
    assert result["hits"] == 0
    assert result["status"] == "active"


@pytest.mark.unit
def test_two_strikes_end_game_with_shared_crowd_cooldown(fps_module):
    """Five attackers cannot cause an instant loss; the second real strike ends it."""
    script = """
        const state = rules.createEncounter();
        state.zombies = state.zombies.map(z => ({...z,
            phase: 'chasing', x: 0, z: 0.5}));
        const first = rules.advanceEncounter(state, 0.05, {x: 0, z: 0});
        const protectedState = rules.advanceEncounter(first, 0.5, {x: 0, z: 0});
        const second = rules.advanceEncounter(protectedState, 1.1, {x: 0, z: 0});
        const later = rules.advanceEncounter(second, 30, {x: 0, z: 0});
        const shot = rules.hitZombie(second, 'zombie-1', 'garand', 'head');
        return {first: {hits: first.hitsTaken, status: first.status},
            protectedHits: protectedState.hitsTaken,
            second: {hits: second.hitsTaken, status: second.status},
            frozen: JSON.stringify(later) === JSON.stringify(second),
            postGameHit: shot.hit, postGamePoints: shot.points};
    """
    result = fps_module(
        "zombies",
        script,
    )
    assert result == {
        "first": {"hits": 1, "status": "active"},
        "protectedHits": 1,
        "second": {"hits": 2, "status": "lost"},
        "frozen": True,
        "postGameHit": False,
        "postGamePoints": 0,
    }


@pytest.mark.unit
def test_fleeing_for_three_seconds_restores_health_and_a_new_hit_restarts_recovery(
    fps_module,
):
    """A surviving player recovers after escaping instead of keeping damage forever."""
    script = """
        const state = rules.createEncounter();
        state.zombies = state.zombies.map((z, index) => ({...z,
            spawnAt: 1000, phase: index === 0 ? 'chasing' : 'waiting',
            x: 0, z: 0.5}));
        const first = rules.advanceEncounter(state, 0.05, {x: 0, z: 0});
        const almost = rules.advanceEncounter(first, 2.9, {x: 5, z: 4});
        const recovered = rules.advanceEncounter(almost, 0.1, {x: 5, z: 4});
        const enemy = recovered.zombies[0];
        const hitAgain = rules.advanceEncounter(recovered, 0.05, enemy);
        const almostAgain = rules.advanceEncounter(hitAgain, 2.9, {x: 5, z: 4});
        const recoveredAgain = rules.advanceEncounter(almostAgain, 0.1, {x: 5, z: 4});
        return {first: {hits: first.hitsTaken, timer: first.recoveryRemaining},
            almost: {hits: almost.hitsTaken, timer: almost.recoveryRemaining},
            recovered: {hits: recovered.hitsTaken, timer: recovered.recoveryRemaining},
            hitAgain: {hits: hitAgain.hitsTaken, timer: hitAgain.recoveryRemaining,
                newHit: hitAgain.lastHitAt > first.lastHitAt},
            almostAgain: almostAgain.hitsTaken,
            recoveredAgain: recoveredAgain.hitsTaken,
            original: {hits: state.hitsTaken, timer: state.recoveryRemaining,
                lastHit: state.lastHitAt}};
    """
    result = fps_module("zombies", script)
    assert result["first"] == {"hits": 1, "timer": 3}
    assert result["almost"]["hits"] == 1
    assert result["almost"]["timer"] == pytest.approx(0.1)
    assert result["recovered"] == {"hits": 0, "timer": 0}
    assert result["hitAgain"] == {"hits": 1, "timer": 3, "newHit": True}
    assert result["almostAgain"] == 1
    assert result["recoveredAgain"] == 0
    assert result["original"] == {"hits": 0, "timer": 0, "lastHit": None}


@pytest.mark.unit
def test_recovery_continues_during_the_round_break(fps_module):
    """A five-second wave break allows health to recover after the normal three."""
    script = """
        const state = {...rules.createEncounter(), status: 'intermission',
            roundRemaining: 5, hitsTaken: 1, recoveryRemaining: 3, lastHitAt: 0};
        state.zombies = state.zombies.map(z => ({...z, health: 0, phase: 'dead'}));
        const before = rules.advanceEncounter(state, 2.9, {x: 0, z: 3});
        const after = rules.advanceEncounter(before, 0.1, {x: 0, z: 3});
        return {beforeHits: before.hitsTaken,
            after: {hits: after.hitsTaken, recovery: after.recoveryRemaining,
                status: after.status, round: after.round,
                breakRemaining: after.roundRemaining}};
    """
    result = fps_module("zombies", script)
    assert result["beforeHits"] == 1
    assert result["after"]["hits"] == 0
    assert result["after"]["recovery"] == 0
    assert result["after"]["status"] == "intermission"
    assert result["after"]["round"] == 1
    assert result["after"]["breakRemaining"] == pytest.approx(2)


@pytest.mark.unit
def test_outside_enemy_cannot_attack_through_barricade(fps_module):
    """Being close on opposite sides of the window does not bypass entry."""
    script = """
        const state = rules.createEncounter();
        state.zombies = state.zombies.map((z, index) => ({...z,
            spawnAt: 1000, phase: index === 0 ? 'barricade' : 'waiting',
            x: 0, z: -5.8}));
        const after = rules.advanceEncounter(state, 1, {x: 0, z: -4.7});
        return {hits: after.hitsTaken, boards: after.boardsRemaining};
    """
    result = fps_module(
        "zombies",
        script,
    )
    assert result == {"hits": 0, "boards": 5}


@pytest.mark.unit
def test_eliminating_five_starts_a_break_then_round_two(fps_module):
    """The fifth kill starts the next wave instead of ending the game."""
    script = """
        let state = rules.advanceEncounter(
            rules.createEncounter(), 16.1, {x: 0, z: 3}
        );
        state = {...state, hitsTaken: 1, recoveryRemaining: 3,
            lastHitAt: state.elapsed, boardsRemaining: 2};
        let points = 500;
        for (const zombie of state.zombies) {
            const kill = rules.hitZombie(state, zombie.id, 'garand', 'head');
            state = kill.state;
            points += kill.points;
        }
        const before = rules.advanceEncounter(state, 4.9, {x: 0, z: 3});
        const later = rules.advanceEncounter(before, 0.1, {x: 0, z: 3});
        return {break: {status: state.status, round: state.round,
                    dead: state.zombies.filter(z => z.phase === 'dead').length},
            before: {status: before.status, round: before.round},
            next: {status: later.status, round: later.round, points,
                count: later.zombies.length, health: later.zombies[0].health,
                boards: later.boardsRemaining, hits: later.hitsTaken}};
    """
    result = fps_module(
        "zombies",
        script,
    )
    assert result == {
        "break": {"status": "intermission", "round": 1, "dead": 5},
        "before": {"status": "intermission", "round": 1},
        "next": {
            "status": "active",
            "round": 2,
            "points": 1250,
            "count": 9,
            "health": 250,
            "boards": 2,
            "hits": 0,
        },
    }


def test_scene_raycast_respects_boards_walls_heads_and_corpses(fps_scene):
    """Real mesh hits distinguish body/head and cannot shoot through intact cover."""
    script = """
        let state = createEncounter();
        state.zombies[0] = {...state.zombies[0], phase: 'barricade',
            x: 0, z: -6.5};
        world.camera.position.set(0, 1.83, -3.5);
        world.camera.rotation.set(0, 0, 0);
        world.syncEncounter(state, 0);
        const blocked = world.fire(0);
        state.boardsRemaining = 0;
        world.syncEncounter(state, 1);
        const head = world.fire(1);
        for (let plank = 0; plank < 5; plank += 1) {
            state = repairBarricade(state, true).state;
        }
        world.syncEncounter(state, 1.1);
        const repairedCover = world.fire(1.1);
        state.boardsRemaining = 0;
        world.syncEncounter(state, 1.2);
        world.camera.position.y = 1.16;
        const body = world.fire(1);

        world.camera.position.set(3, 1.66, -3.5);
        state.zombies[0] = {...state.zombies[0], x: 3};
        world.syncEncounter(state, 2);
        const wall = world.fire(2);

        world.camera.position.set(0, 1.66, 2);
        state.zombies[0] = {...state.zombies[0], x: 0, z: -1.5,
            phase: 'dead', health: 0, deathAt: 3};
        state.zombies[1] = {...state.zombies[1], x: 0, z: -3,
            phase: 'chasing'};
        world.syncEncounter(state, 3);
        const behindCorpse = world.fire(3);
        return {blocked, head, repairedCover, body, wall, behindCorpse};
    """
    result = fps_scene(script)
    assert result == {
        "blocked": None,
        "head": {"zombieId": "zombie-1", "zone": "head"},
        "repairedCover": None,
        "body": {"zombieId": "zombie-1", "zone": "body"},
        "wall": None,
        "behindCorpse": {"zombieId": "zombie-2", "zone": "head"},
    }


def test_ground_visual_rises_from_below_the_floor(fps_scene):
    """The actual scene raises the ground spawn instead of appearing instantly."""
    script = """
        const state = createEncounter();
        state.zombies[2].phase = 'emerging';
        return [0, 0.5, 1].map(progress => {
            state.zombies[2].emergeProgress = progress;
            world.syncEncounter(state, progress * 2);
            const actor = world.scene.getObjectByName('zombie-3');
            return {y: actor.position.y, visible: actor.visible};
        });
    """
    heights = fps_scene(script)
    assert heights[0]["y"] < -1.5
    assert heights[0]["y"] < heights[1]["y"] < heights[2]["y"]
    assert heights[2]["y"] == pytest.approx(0)
    assert all(pose["visible"] for pose in heights)


def test_real_start_shows_five_enemies_and_pause_freezes_emergence(
    fps_page: Page, fps_game
):
    """The real controller runs ground spawns and stops their timers when paused."""
    errors = []
    fps_page.on("pageerror", lambda error: errors.append(str(error)))
    fps_game()
    assert (
        fps_page.evaluate(
            "window.__survival.state.zombies.filter(z => z.health > 0).length"
        )
        == 5
    )
    expect(fps_page.locator("#zombies-remaining")).to_have_count(0)
    expect(fps_page.locator("#health-status")).to_have_text("2 / 2 HITS LEFT")
    expect(fps_page.locator("#points")).to_have_text("500")
    fps_page.wait_for_function(
        "window.__survival.state.zombies.some(z => z.phase === 'emerging')"
    )
    fps_page.keyboard.press("Escape")
    fps_page.wait_for_function("window.__survival.state.paused === true")
    frozen = fps_page.evaluate("""async () => {
            const before = window.__survival.state;
            await new Promise(resolve => requestAnimationFrame(() =>
                requestAnimationFrame(resolve)));
            const after = window.__survival.state;
            return before.encounterTime === after.encounterTime
                && JSON.stringify(before.zombies) === JSON.stringify(after.zombies);
        }""")
    assert frozen is True
    expect(fps_page.locator("#game-title")).to_have_text("Paused")
    assert not errors


def test_native_two_attacks_show_game_over_and_play_again_resets(
    fps_page: Page, fps_game
):
    """The real controller ends at two strikes and its replay starts a fresh room."""
    fps_game(clock=True)
    fps_page.clock.fast_forward(40000)
    fps_page.wait_for_function("window.__survival.state.encounterStatus === 'lost'")
    state = fps_page.evaluate("window.__survival.state")
    assert state["hitsTaken"] == 2
    assert state["paused"] is True
    overlay = fps_page.locator("#entry-overlay")
    expect(overlay.get_by_role("heading", name="Game Over", exact=True)).to_be_visible()
    expect(fps_page.locator("#health-status")).to_have_text("0 / 2 HITS LEFT")
    expect(overlay.get_by_role("button", name="Play again", exact=True)).to_be_enabled()
    fps_page.locator("#game-canvas").focus()
    fps_page.keyboard.press("Space")
    fps_page.keyboard.press("e")
    fps_page.keyboard.press("w")
    assert fps_page.evaluate("window.__survival.state") == state
    fps_page.locator("#enter-room").click()
    fps_page.wait_for_function(
        "window.__survival?.state.ready && !window.__survival.state.paused"
    )
    reset = fps_page.evaluate("window.__survival.state")
    assert reset["hitsTaken"] == 0
    assert reset["points"] == 500
    assert reset["loaded"] == 8
    assert reset["reserve"] == 32
    assert reset["boardsRemaining"] == 5
    assert reset["encounterStatus"] == "active"
    expect(fps_page.locator("#entry-overlay")).to_be_hidden()


def test_native_pistol_headshot_updates_points_ammo_and_enemy_count(
    fps_page: Page, fps_game
):
    """An aimed native shot connects the real gun, head collider, and reward HUD."""
    fps_game(clock=True)
    fps_page.clock.pause_at(
        fps_page.evaluate(
            "Date.now() / 1000 + 14.5 - window.__survival.state.encounterTime"
        )
    )
    fps_page.wait_for_function(
        "window.__survival.state.zombies.some(z => z.phase === 'chasing')"
    )
    canvas = fps_page.locator("#game-canvas")
    bounds = canvas.bounding_box()
    canvas.click()
    fps_page.wait_for_function("document.pointerLockElement?.id === 'game-canvas'")
    aim = fps_page.evaluate("""() => {
            const state = window.__survival.state;
            const target = state.zombies.find(z => z.phase === 'chasing');
            const dx = target.x - state.x, dz = target.z - state.z;
            const yaw = Math.atan2(-dx, -dz);
            const pitch = Math.atan2(0.01, Math.hypot(dx, dz));
            return {dx: -(yaw - state.yaw) / 0.002,
                    dy: -(pitch - state.pitch) / 0.002};
        }""")
    fps_page.mouse.move(
        bounds["x"] + bounds["width"] / 2 + round(aim["dx"]),
        bounds["y"] + bounds["height"] / 2 + round(aim["dy"]),
    )
    fps_page.keyboard.press("Space")
    expect(fps_page.locator("#points")).to_have_text("650")
    assert (
        fps_page.evaluate(
            "window.__survival.state.zombies.filter(z => z.health > 0).length"
        )
        == 4
    )
    expect(fps_page.locator("#point-gain")).to_have_text("+150")
    expect(fps_page.locator("#point-gain")).to_be_visible()
    expect(fps_page.locator("#ammo-loaded")).to_have_text("7")
    state = fps_page.evaluate("window.__survival.state")
    assert sum(zombie["health"] == 0 for zombie in state["zombies"]) == 1
