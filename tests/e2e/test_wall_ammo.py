"""Wall offers refill carried weapons at half price without changing slots."""

import pytest

pytestmark = [pytest.mark.e2e, pytest.mark.unit]


@pytest.fixture(scope="session", name="browser")
def fixture_wall_ammo_browser(fps_browser):
    """Use the configured FPS browser for the shared JavaScript rule fixture."""
    return fps_browser


@pytest.mark.parametrize(
    "weapon,capacity,reserve", [("sten", 32, 128), ("garand", 8, 40)]
)
def test_wall_purchase_then_refill_costs_500_and_250(
    fps_module, weapon, capacity, reserve
):
    """Either purchased wall gun later receives ammunition for half its price."""
    script = """
        const initial = {...rules.createCombat(), points: 750};
        const purchase = rules.interactWallWeapon(initial, data, 500, true);
        const state = {...purchase.state, weapons: [
            {id: 'm1911', loaded: 3, reserve: 8},
            {id: data, loaded: 1, reserve: 17}
        ]};
        const before = JSON.stringify(state);
        const offer = rules.wallOffer(state, data, 500);
        const refill = rules.interactWallWeapon(state, data, 500, true);
        return {purchaseCost: initial.points - purchase.state.points,
            purchased: purchase.purchased, offer,
            refilled: refill.refilled, boughtAnother: refill.purchased,
            points: refill.state.points, weapons: refill.state.weapons,
            active: refill.state.active, unchanged: JSON.stringify(state) === before};
    """
    result = fps_module("combat", script, weapon)
    assert result["purchaseCost"] == 500
    assert result["purchased"] is True
    assert result["offer"] == {"kind": "ammo", "price": 250, "slot": 1, "full": False}
    assert result["refilled"] is True
    assert result["boughtAnother"] is False
    assert result["points"] == 0
    assert len(result["weapons"]) == 2
    assert result["weapons"][0] == {"id": "m1911", "loaded": 3, "reserve": 8}
    assert result["weapons"][1] == {
        "id": weapon,
        "loaded": capacity,
        "reserve": reserve,
    }
    assert result["active"] == 1
    assert result["unchanged"] is True


@pytest.mark.parametrize(
    "case",
    [
        {
            "held": "garand",
            "wall": "sten",
            "capacity": 32,
            "reserve": 128,
            "reload": 2.2,
        },
        {
            "held": "m1911",
            "wall": "garand",
            "capacity": 8,
            "reserve": 40,
            "reload": 2.0,
        },
    ],
)
def test_refilling_inactive_wall_gun_preserves_current_gun_and_reload(fps_module, case):
    """A refill finds either carried wall gun while preserving the other reload."""
    script = """
        const state = {...rules.createCombat(), points: 250, weapons: [
            {id: data.held, loaded: 3, reserve: 8},
            {id: data.wall, loaded: 0, reserve: 0}
        ]};
        const reloading = rules.beginReload(state).state;
        const result = rules.interactWallWeapon(reloading, data.wall, 500, true);
        return {refilled: result.refilled, active: result.state.active,
            points: result.state.points, weapons: result.state.weapons,
            reload: result.state.reload};
    """
    result = fps_module("combat", script, case)
    assert result["refilled"] is True
    assert result["active"] == 0
    assert result["points"] == 0
    assert len(result["weapons"]) == 2
    assert result["weapons"][0] == {"id": case["held"], "loaded": 3, "reserve": 8}
    assert result["weapons"][1] == {
        "id": case["wall"],
        "loaded": case["capacity"],
        "reserve": case["reserve"],
    }
    assert result["reload"] == {
        "slot": 0,
        "remaining": case["reload"],
        "duration": case["reload"],
    }


def test_refill_cancels_only_the_refilled_weapons_reload(fps_module):
    """Finishing a refill cannot later transfer more ammunition from a stale reload."""
    script = """
        const state = {...rules.createCombat(), points: 250, active: 1, weapons: [
            {id: 'garand', loaded: 8, reserve: 40},
            {id: 'sten', loaded: 12, reserve: 17}
        ]};
        const reloading = rules.beginReload(state).state;
        const refill = rules.interactWallWeapon(reloading, 'sten', 500, true);
        const later = rules.advanceCombat(refill.state, 10);
        return {reload: refill.state.reload, points: later.points,
            loaded: later.weapons[1].loaded, reserve: later.weapons[1].reserve};
    """
    result = fps_module("combat", script)
    assert result["reload"] is None
    assert result["points"] == 0
    assert (result["loaded"], result["reserve"]) == (32, 128)


@pytest.mark.parametrize(
    "case",
    [
        {"points": 0, "loaded": 32, "reserve": 128, "nearby": True, "reason": "full"},
        {
            "points": 249,
            "loaded": 1,
            "reserve": 0,
            "nearby": True,
            "reason": "insufficient-points",
        },
        {
            "points": 500,
            "loaded": 1,
            "reserve": 0,
            "nearby": False,
            "reason": "out-of-range",
        },
    ],
)
def test_rejected_ammo_refills_change_nothing(fps_module, case):
    """Full ammunition, insufficient points, and a distant wall cannot charge points."""
    script = """
        const state = {...rules.createCombat(), points: data.points, active: 1,
            weapons: [rules.createWeapon('garand'),
                {id: 'sten', loaded: data.loaded, reserve: data.reserve}]};
        const result = rules.interactWallWeapon(state, 'sten', 500, data.nearby);
        return {sameState: result.state === state, purchased: result.purchased,
            refilled: result.refilled, reason: result.reason};
    """
    result = fps_module("combat", script, case)
    assert result["sameState"] is True
    assert result["purchased"] is False
    assert result["refilled"] is False
    assert result["reason"] == case["reason"]


@pytest.mark.parametrize(
    "case",
    [
        {"id": "garand", "price": 800, "expected": 400},
        {"id": "sten", "price": 500, "expected": 250},
        {"id": "sten", "price": 501, "expected": 251},
    ],
)
def test_refill_offer_uses_each_wall_weapons_original_price(fps_module, case):
    """The shared rule works for either gun and rounds an odd half-price up."""
    script = """
        const state = {...rules.createCombat(), weapons: [rules.createWeapon(data.id)]};
        return rules.wallOffer(state, data.id, data.price);
    """
    offer = fps_module("combat", script, case)
    assert offer["kind"] == "ammo"
    assert offer["price"] == case["expected"]
    assert offer["slot"] == 0
    assert offer["full"] is True


@pytest.mark.parametrize(
    "case",
    [
        {"id": "missing", "price": 500, "reason": "invalid-weapon"},
        {"id": "sten", "price": 0, "reason": "invalid-price"},
        {"id": "sten", "price": -500, "reason": "invalid-price"},
        {"id": "sten", "price": None, "reason": "invalid-price"},
    ],
)
def test_invalid_wall_offer_is_rejected_without_spending(fps_module, case):
    """Malformed wall prices or unknown guns cannot alter the player's loadout."""
    script = """
        const state = rules.createCombat();
        const result = rules.interactWallWeapon(state, data.id, data.price, true);
        return {offer: rules.wallOffer(state, data.id, data.price),
            sameState: result.state === state, reason: result.reason};
    """
    result = fps_module("combat", script, case)
    assert result["offer"] is None
    assert result["sameState"] is True
    assert result["reason"] == case["reason"]
