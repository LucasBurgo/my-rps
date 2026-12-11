"""Literal combat outcomes and native shooting, reloading, and wall purchases."""

import pytest
from playwright.sync_api import Page, expect

pytestmark = pytest.mark.e2e


@pytest.fixture(scope="session", name="browser")
def fixture_combat_browser(fps_browser):
    """Use the FPS browser while preserving pytest page artifacts."""
    return fps_browser


def enter_room(page, address):
    """Use the real Start form and wait for the room to become playable."""
    page.goto(address)
    page.get_by_role("button", name="Start", exact=True).click()
    page.wait_for_function("window.__survival?.state.ready === true")
    page.wait_for_function("window.__survival.state.paused === false")
    expect(page.locator("#game-canvas")).to_be_visible()


def walk_to_wall_buy(page, direction="a"):
    """Walk from spawn to either wall gun using native movement keys."""
    page.keyboard.down("w")
    page.clock.fast_forward(1500)
    page.keyboard.up("w")
    page.keyboard.down(direction)
    page.clock.fast_forward(800)
    page.keyboard.up(direction)


@pytest.mark.unit
def test_new_game_starts_with_only_the_m1911_and_500_points(fps_module):
    """The requested pistol replaces the free rifle without granting extra ammo."""
    state = fps_module("combat", "return rules.createCombat();")
    assert state == {
        "points": 500,
        "weapons": [{"id": "m1911", "loaded": 8, "reserve": 32}],
        "active": 0,
        "reload": None,
        "fireCooldown": 0,
        "totalShots": 0,
    }


@pytest.mark.unit
def test_sten_and_garand_have_distinct_500_point_wall_positions(fps_module):
    """Both rifle offers use their own wall location and the agreed price."""
    walls = fps_module("combat", "return rules.WALL_BUYS;")
    assert walls == [
        {"weaponId": "sten", "price": 500, "x": -3.5, "z": -4.75, "range": 1.7},
        {"weaponId": "garand", "price": 500, "x": 3.5, "z": -4.75, "range": 1.7},
    ]


def test_buying_sten_spends_500_and_adds_second_slot(fps_module):
    """The 500-point purchase equips Sten and preserves the starting pistol."""
    result = fps_module(
        "combat",
        """
        const purchase = rules.purchaseWeapon(
            rules.createCombat(), 'sten', 500, true
        );
        return {
            purchased: purchase.purchased,
            points: purchase.state.points,
            weapons: purchase.state.weapons.map(weapon => weapon.id),
            active: purchase.state.active
        };
        """,
    )
    assert result == {
        "purchased": True,
        "points": 0,
        "weapons": ["m1911", "sten"],
        "active": 1,
    }


def test_two_switches_preserve_each_weapons_ammunition(fps_module):
    """Cycling two slots does not refill or share ammunition between weapons."""
    result = fps_module(
        "combat",
        """
        let state = rules.purchaseWeapon(
            rules.createCombat(), 'sten', 500, true
        ).state;
        state = rules.fireWeapon(state).state;
        state = rules.switchWeapon(state).state;
        const pistol = {...rules.currentWeapon(state), active: state.active};
        state = rules.switchWeapon(state).state;
        return {pistol, sten: {...rules.currentWeapon(state), active: state.active}};
        """,
    )
    assert result == {
        "pistol": {"id": "m1911", "loaded": 8, "reserve": 32, "active": 0},
        "sten": {"id": "sten", "loaded": 31, "reserve": 128, "active": 1},
    }


def test_full_inventory_replaces_only_the_active_slot(fps_module):
    """Buying with two weapons replaces the equipped weapon, not a third slot."""
    result = fps_module(
        "combat",
        """
        const state = rules.createCombat();
        state.weapons = [
            {...rules.createWeapon('m1911'), loaded: 3, reserve: 11},
            rules.createWeapon('sten')
        ];
        state.active = 1;
        const purchase = rules.purchaseWeapon(state, 'garand', 500, true);
        return {
            purchased: purchase.purchased, points: purchase.state.points,
            active: purchase.state.active, weapons: purchase.state.weapons
        };
        """,
    )
    assert result == {
        "purchased": True,
        "points": 0,
        "active": 1,
        "weapons": [
            {"id": "m1911", "loaded": 3, "reserve": 11},
            {"id": "garand", "loaded": 8, "reserve": 40},
        ],
    }


@pytest.mark.parametrize(
    "purchase",
    [
        {
            "id": "sten",
            "price": 500,
            "nearby": True,
            "points": 499,
            "reason": "insufficient-points",
        },
        {
            "id": "sten",
            "price": 500,
            "nearby": False,
            "points": 500,
            "reason": "out-of-range",
        },
        {
            "id": "unknown",
            "price": 500,
            "nearby": True,
            "points": 500,
            "reason": "invalid-weapon",
        },
        {
            "id": "sten",
            "price": 0,
            "nearby": True,
            "points": 500,
            "reason": "invalid-price",
        },
        {
            "id": "sten",
            "price": -1,
            "nearby": True,
            "points": 500,
            "reason": "invalid-price",
        },
    ],
)
def test_rejected_purchases_preserve_points_and_inventory(fps_module, purchase):
    """Missing funds, range, or valid purchase data cannot grant a free gun."""
    result = fps_module(
        "combat",
        """
        const state = rules.createCombat();
        state.points = data.points;
        const before = JSON.stringify(state);
        const attempted = rules.purchaseWeapon(
            state, data.id, data.price, data.nearby
        );
        return {
            purchased: attempted.purchased, reason: attempted.reason,
            unchanged: JSON.stringify(attempted.state) === before
        };
        """,
        purchase,
    )
    assert result == {
        "purchased": False,
        "reason": purchase["reason"],
        "unchanged": True,
    }


def test_shooting_respects_cooldown_and_starts_reload_when_empty(fps_module):
    """Eight shots start reloading and block a ninth shot without negative ammo."""
    result = fps_module(
        "combat",
        """
        let state = rules.createCombat();
        const first = rules.fireWeapon(state);
        const tooSoon = rules.fireWeapon(first.state);
        state = first.state;
        for (let shot = 1; shot < 8; shot += 1) {
            state = rules.advanceCombat(state, 0.22);
            state = rules.fireWeapon(state).state;
        }
        state = rules.advanceCombat(state, 0.22);
        const empty = rules.fireWeapon(state);
        return {
            firstFired: first.fired,
            cooldownFired: tooSoon.fired, cooldownReason: tooSoon.reason,
            emptyFired: empty.fired, emptyReason: empty.reason,
            weapon: rules.currentWeapon(empty.state), shots: empty.state.totalShots,
            reloading: empty.state.reload !== null
        };
        """,
    )
    assert result == {
        "firstFired": True,
        "cooldownFired": False,
        "cooldownReason": "cooldown",
        "emptyFired": False,
        "emptyReason": "reloading",
        "weapon": {"id": "m1911", "loaded": 0, "reserve": 32},
        "shots": 8,
        "reloading": True,
    }


@pytest.mark.unit
@pytest.mark.parametrize(
    "weapon,duration,loaded,reserve",
    [("m1911", 2.0, 8, 3), ("garand", 2.2, 8, 3), ("sten", 2.6, 11, 0)],
)
def test_last_shot_automatically_reloads_only_available_ammo(
    fps_module, weapon, duration, loaded, reserve
):
    """An empty clip schedules its reload and transfers ammo only when it ends."""
    script = """
        const state = rules.createCombat();
        state.weapons = [{id: data.weapon, loaded: 1, reserve: 11}];
        const before = JSON.stringify(state);
        const last = rules.fireWeapon(state);
        const blocked = rules.fireWeapon(last.state);
        const complete = rules.advanceCombat(last.state, data.duration);
        return {fired: last.fired, started: last.state.reload,
            afterShot: rules.currentWeapon(last.state),
            blocked: {fired: blocked.fired, reason: blocked.reason},
            afterReload: rules.currentWeapon(complete), reload: complete.reload,
            shots: complete.totalShots, unchanged: JSON.stringify(state) === before};
    """
    result = fps_module("combat", script, {"weapon": weapon, "duration": duration})
    assert result["fired"] is True
    assert result["started"] == {"slot": 0, "remaining": duration, "duration": duration}
    assert result["afterShot"] == {"id": weapon, "loaded": 0, "reserve": 11}
    assert result["blocked"] == {"fired": False, "reason": "reloading"}
    assert result["afterReload"] == {"id": weapon, "loaded": loaded, "reserve": reserve}
    assert result["reload"] is None
    assert result["shots"] == 1
    assert result["unchanged"] is True


@pytest.mark.unit
def test_empty_weapon_without_reserve_stays_dry(fps_module):
    """A last round without reserve cannot invent a reload or a later bullet."""
    script = """
        const state = rules.createCombat();
        state.weapons[0] = {id: 'garand', loaded: 1, reserve: 0};
        const last = rules.fireWeapon(state);
        const later = rules.advanceCombat(last.state, 10);
        const dry = rules.fireWeapon(later);
        return {lastFired: last.fired, reload: later.reload,
            weapon: rules.currentWeapon(dry.state), shots: dry.state.totalShots,
            rejected: {fired: dry.fired, reason: dry.reason}};
    """
    result = fps_module("combat", script)
    assert result["lastFired"] is True
    assert result["reload"] is None
    assert result["weapon"] == {"id": "garand", "loaded": 0, "reserve": 0}
    assert result["shots"] == 1
    assert result["rejected"] == {"fired": False, "reason": "empty"}


@pytest.mark.unit
def test_empty_active_weapon_starts_reloading_without_a_fire_press(fps_module):
    """A normal tick reloads an empty clip without spending reserve ammo early."""
    script = """
        const state = rules.createCombat();
        state.weapons[0] = {id: 'garand', loaded: 0, reserve: 7};
        const loading = rules.advanceCombat(state, 0.1);
        return {slot: loading.reload.slot, remaining: loading.reload.remaining,
            weapon: rules.currentWeapon(loading), originalReload: state.reload};
    """
    result = fps_module("combat", script)
    assert result["slot"] == 0
    assert result["remaining"] == 2.2
    assert result["weapon"] == {"id": "garand", "loaded": 0, "reserve": 7}
    assert result["originalReload"] is None


@pytest.mark.unit
def test_switching_to_empty_weapon_starts_its_own_reload(fps_module):
    """Switching cancels one reload and schedules only the newly equipped empty gun."""
    script = """
        const state = rules.createCombat();
        state.weapons = [
            {id: 'garand', loaded: 3, reserve: 40},
            {id: 'sten', loaded: 0, reserve: 10}
        ];
        const previous = rules.beginReload(state).state;
        const switched = rules.switchWeapon(previous);
        const complete = rules.advanceCombat(switched.state, 2.6);
        return {switched: switched.switched, active: switched.state.active,
            started: switched.state.reload, completeReload: complete.reload,
            weapons: complete.weapons};
    """
    result = fps_module("combat", script)
    assert result["switched"] is True
    assert result["active"] == 1
    assert result["started"] == {"slot": 1, "remaining": 2.6, "duration": 2.6}
    assert result["completeReload"] is None
    assert result["weapons"] == [
        {"id": "garand", "loaded": 3, "reserve": 40},
        {"id": "sten", "loaded": 10, "reserve": 0},
    ]


def test_partial_reload_uses_only_available_reserve(fps_module):
    """Reloading three rounds with two in reserve ends at five, not eight."""
    result = fps_module(
        "combat",
        """
        const state = rules.createCombat();
        state.weapons[0] = {...rules.createWeapon('garand'), loaded: 3, reserve: 2};
        const loading = rules.beginReload(state);
        const blocked = rules.fireWeapon(loading.state);
        const repeated = rules.beginReload(loading.state);
        const completed = rules.advanceCombat(loading.state, 2.2);
        return {
            started: loading.started,
            beforeCompletion: rules.currentWeapon(loading.state),
            firedWhileReloading: blocked.fired, fireReason: blocked.reason,
            secondReloadStarted: repeated.started, secondReason: repeated.reason,
            weapon: rules.currentWeapon(completed), reload: completed.reload
        };
        """,
    )
    assert result == {
        "started": True,
        "beforeCompletion": {"id": "garand", "loaded": 3, "reserve": 2},
        "firedWhileReloading": False,
        "fireReason": "reloading",
        "secondReloadStarted": False,
        "secondReason": "reloading",
        "weapon": {"id": "garand", "loaded": 5, "reserve": 0},
        "reload": None,
    }


def test_switching_cancels_reload_without_changing_ammo(fps_module):
    """Switching away from an unfinished reload neither transfers nor loses ammo."""
    result = fps_module(
        "combat",
        """
        const state = rules.createCombat();
        state.weapons = [
            {...rules.createWeapon('garand'), loaded: 3},
            {...rules.createWeapon('sten'), loaded: 10}
        ];
        const loading = rules.beginReload(state).state;
        const switched = rules.switchWeapon(loading);
        const later = rules.advanceCombat(switched.state, 10);
        return {
            switched: switched.switched, active: later.active,
            reload: later.reload, weapons: later.weapons
        };
        """,
    )
    assert result == {
        "switched": True,
        "active": 1,
        "reload": None,
        "weapons": [
            {"id": "garand", "loaded": 3, "reserve": 40},
            {"id": "sten", "loaded": 10, "reserve": 128},
        ],
    }


def test_reload_rejects_full_magazine_and_no_reserve(fps_module):
    """Reload cannot create ammo when already full or out of reserve."""
    result = fps_module(
        "combat",
        """
        const full = rules.beginReload(rules.createCombat());
        const emptyReserve = rules.createCombat();
        emptyReserve.weapons[0] = {...emptyReserve.weapons[0], loaded: 3, reserve: 0};
        const dry = rules.beginReload(emptyReserve);
        return {
            fullStarted: full.started, fullReason: full.reason,
            dryStarted: dry.started, dryReason: dry.reason,
            dryWeapon: rules.currentWeapon(dry.state)
        };
        """,
    )
    assert result == {
        "fullStarted": False,
        "fullReason": "full",
        "dryStarted": False,
        "dryReason": "no-reserve",
        "dryWeapon": {"id": "m1911", "loaded": 3, "reserve": 0},
    }


@pytest.mark.parametrize(
    "weapon,x,edge,outside",
    [("sten", -3.5, -1.8, -1.7), ("garand", 3.5, 1.8, 1.7)],
)
def test_wall_buy_requires_the_actual_sign_range(fps_module, weapon, x, edge, outside):
    """The sign's center and range boundary work, while farther positions do not."""
    script = """
        const wall = rules.WALL_BUYS.find(offer => offer.weaponId === data.weapon);
        return {
            atSign: rules.nearWallBuy({x: data.x, z: -4.75}, wall),
            atEdge: rules.nearWallBuy({x: data.edge, z: -4.75}, wall),
            outside: rules.nearWallBuy({x: data.outside, z: -4.75}, wall),
            atSpawn: rules.nearWallBuy({x: 0, z: 3}, wall)
        };
    """
    result = fps_module(
        "combat", script, {"weapon": weapon, "x": x, "edge": edge, "outside": outside}
    )
    assert result == {
        "atSign": True,
        "atEdge": True,
        "outside": False,
        "atSpawn": False,
    }


@pytest.mark.parametrize(
    "wall",
    [
        ("sten", "Sten", "a", 32, 128, 29),
        ("garand", "M1 Garand", "d", 8, 40, 7),
    ],
)
def test_native_shoot_reload_wall_buy_switch_and_pause(fps_page: Page, fps_game, wall):
    """Real controls update ammunition, purchase once, and cannot fire while paused."""
    weapon, name, direction, capacity, reserve, held_loaded = wall
    errors = []
    fps_page.on("pageerror", lambda error: errors.append(str(error)))
    fps_game(clock=True, capture=True, freeze_at=5)
    expect(fps_page.locator("#points")).to_have_text("500")
    expect(fps_page.locator("#weapon-name")).to_have_text("M1911")
    expect(fps_page.locator("#ammo-loaded")).to_have_text("8")
    expect(fps_page.locator("#ammo-reserve")).to_have_text("32")
    assert fps_page.evaluate("window.__survival.state.totalShots") == 0
    expect(fps_page.locator("#ammo-loaded")).to_have_text("8")
    fps_page.mouse.click(640, 360)
    expect(fps_page.locator("#ammo-loaded")).to_have_text("7")
    fps_page.keyboard.press("r")
    fps_page.clock.fast_forward(2010)
    expect(fps_page.locator("#ammo-loaded")).to_have_text("8")
    expect(fps_page.locator("#ammo-reserve")).to_have_text("31")
    walk_to_wall_buy(fps_page, direction)
    expect(fps_page.locator("#wall-buy-prompt")).to_be_visible()
    fps_page.keyboard.press("e")
    expect(fps_page.locator("#points")).to_have_text("0")
    expect(fps_page.locator("#weapon-name")).to_have_text(name)
    expect(fps_page.locator("#inventory-count .active")).to_have_attribute(
        "data-weapon", weapon
    )
    expect(fps_page.locator("#ammo-loaded")).to_have_text(str(capacity))
    expect(fps_page.locator("#ammo-reserve")).to_have_text(str(reserve))
    state = fps_page.evaluate("window.__survival.state")
    assert len(state["weapons"]) == 2
    assert state["active"] == 1
    fps_page.mouse.down()
    if weapon == "sten":
        fps_page.clock.fast_forward(120)
        fps_page.clock.fast_forward(120)
    fps_page.wait_for_function(
        "limit => window.__survival.state.loaded <= limit", arg=held_loaded
    )
    fps_page.mouse.up()
    fps_page.keyboard.press("2")
    expect(fps_page.locator("#weapon-name")).to_have_text("M1911")
    expect(fps_page.locator("#inventory-count .active")).to_have_attribute(
        "data-weapon", "m1911"
    )
    expect(fps_page.locator("#ammo-loaded")).to_have_text("8")
    expect(fps_page.locator("#ammo-reserve")).to_have_text("31")
    fps_page.keyboard.press("e")
    expect(fps_page.locator("#points")).to_have_text("0")
    expect(fps_page.locator("#weapon-name")).to_have_text("M1911")
    fps_page.keyboard.press("Escape")
    fps_page.wait_for_function("window.__survival.state.paused === true")
    before = fps_page.evaluate("window.__survival.state.totalShots")
    fps_page.keyboard.press("Space")
    assert fps_page.evaluate("window.__survival.state.totalShots") == before
    assert not errors


def test_drag_look_does_not_fire_and_space_works_without_capture(
    fps_page: Page, fps_server
):
    """Denied mouse capture keeps drag look safe and gives a keyboard fire action."""
    fps_page.add_init_script("""(() => {
            HTMLCanvasElement.prototype.requestPointerLock = () =>
                Promise.reject(new DOMException('Mouse capture blocked',
                                                'NotAllowedError'));
        })();""")
    enter_room(fps_page, fps_server)
    fps_page.locator("#game-canvas").click()
    expect(fps_page.locator("#control-status")).to_contain_text("drag")
    expect(fps_page.locator("#ammo-loaded")).to_have_text("8")
    fps_page.mouse.move(600, 350)
    fps_page.mouse.down()
    fps_page.mouse.move(700, 380)
    fps_page.mouse.up()
    assert fps_page.evaluate("window.__survival.state.totalShots") == 0
    fps_page.keyboard.press("Space")
    expect(fps_page.locator("#ammo-loaded")).to_have_text("7")
    assert fps_page.evaluate("document.pointerLockElement") is None
