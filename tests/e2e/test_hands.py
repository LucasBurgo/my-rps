"""Hands contact the weapon naturally and restore their grip after reloading."""

import pytest
from playwright.sync_api import Page

pytestmark = pytest.mark.e2e


@pytest.fixture(scope="session", name="browser")
def fixture_hands_browser(fps_browser):
    """Retain the FPS browser and the configured page/context artifacts."""
    return fps_browser


@pytest.fixture(autouse=True)
def require_clean_rendering(fps_page):
    """Fail a pose check if its page or Three.js shaders report a runtime error."""
    errors = []

    def note_shader_error(message):
        if message.type == "error" and "THREE." in message.text:
            errors.append(message.text)

    fps_page.on("pageerror", lambda error: errors.append(str(error)))
    fps_page.on("console", note_shader_error)
    yield
    assert not errors


def measure_reload_pose(page, address, weapon, restored_progress):
    """Compare actual grip, contact, loading, and recovery transforms."""
    page.goto(address)
    script = """async ({weapon, restoredProgress}) => {
        const THREE = await import('/static/vendor/three/three.module.js');
        const {createRoomScene} = await import('/static/survival/scene.js');
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'width:640px;height:480px';
        document.body.replaceChildren(canvas);
        const world = createRoomScene(canvas);
        try {
            world.setWeapon(weapon);
            const right = world.viewModel.getObjectByName('right-hand');
            const left = world.viewModel.getObjectByName('left-hand');
            const pivot = world.viewModel.getObjectByName('weapon-animation-pivot');
            const gun = world.viewModel.getObjectByName(`weapon-${weapon}`);
            const pose = object => ({
                position: object.getWorldPosition(new THREE.Vector3()),
                rotation: object.getWorldQuaternion(new THREE.Quaternion())
            });
            const relativePose = object => {
                pivot.updateWorldMatrix(true, false);
                const inverse = new THREE.Matrix4().copy(pivot.matrixWorld).invert();
                const transform = pose(object);
                return {position: transform.position.applyMatrix4(inverse),
                    rotation: pivot.getWorldQuaternion(new THREE.Quaternion())
                        .invert().multiply(transform.rotation)};
            };
            world.render(0, false, {reloadProgress:null, loaded:8, reserve:40});
            const neutralRight = pose(right), neutralLeft = pose(left);
            const rightGrip = relativePose(right), leftGrip = relativePose(left);
            const neutralPivot = pose(pivot);
            const index = world.viewModel.getObjectByName('right-index-tip');
            const middle = world.viewModel.getObjectByName('right-middle-tip');
            const trigger = gun.getObjectByName('trigger-contact');
            const rightAnchor = gun.getObjectByName('grip-anchor-right');
            const leftAnchor = gun.getObjectByName('grip-anchor-left');
            const contacts = {
                triggerDistance: pose(index).position.distanceTo(pose(trigger).position),
                separateFinger: pose(index).position.distanceTo(pose(middle).position),
                rightGrip: neutralRight.position.distanceTo(pose(rightAnchor).position),
                leftGrip: neutralLeft.position.distanceTo(pose(leftAnchor).position)
            };
            world.render(0, false, {reloadProgress:.28, loaded:0, reserve:40,
                reloadLoaded:0, reloadReserve:40});
            const duringRight = relativePose(right), duringLeft = relativePose(left);
            const duringPivot = pose(pivot);
            const result = {
                contacts,
                pivotMovement: neutralPivot.position.distanceTo(duringPivot.position)
                    + neutralPivot.rotation.angleTo(duringPivot.rotation),
                rightMovement: rightGrip.position.distanceTo(duringRight.position),
                rightTurn: rightGrip.rotation.angleTo(duringRight.rotation),
                leftMovement: leftGrip.position.distanceTo(duringLeft.position),
                leftTurn: leftGrip.rotation.angleTo(duringLeft.rotation)
            };
            if (weapon !== 'garand') {
                const magazine = gun.getObjectByName(`${weapon}-magazine`);
                const center = new THREE.Box3().setFromObject(magazine)
                    .getCenter(new THREE.Vector3());
                result.magazineContact = pose(left).position.distanceTo(center);
            }
            if (weapon === 'sten') {
                const handle = gun.getObjectByName('sten-cocking-handle');
                const finger = world.viewModel.getObjectByName('left-index-tip');
                const handlePositions = [];
                result.cockingFingerGaps = [.82, .86, .90].map(progress => {
                    world.render(0, false, {reloadProgress:progress, loaded:0,
                        reserve:40, reloadLoaded:0, reloadReserve:40});
                    const handlePosition = pose(handle).position;
                    handlePositions.push(handlePosition);
                    return new THREE.Box3().setFromObject(handle)
                        .distanceToPoint(pose(finger).position);
                });
                result.cockingHandleTravel = handlePositions[0]
                    .distanceTo(handlePositions[2]);
                result.cockingRightMovement = rightGrip.position
                    .distanceTo(relativePose(right).position);
            }
            world.render(0, false, {reloadProgress:restoredProgress, loaded:8, reserve:32});
            const restoredRight = pose(right), restoredLeft = pose(left);
            result.restored = {
                rightDistance: neutralRight.position.distanceTo(restoredRight.position),
                rightAngle: neutralRight.rotation.angleTo(restoredRight.rotation),
                leftDistance: neutralLeft.position.distanceTo(restoredLeft.position),
                leftAngle: neutralLeft.rotation.angleTo(restoredLeft.rotation)
            };
            return result;
        } finally { world.dispose(); canvas.remove(); }
    }"""
    return page.evaluate(
        script, {"weapon": weapon, "restoredProgress": restored_progress}
    )


@pytest.mark.parametrize("weapon", ["m1911", "garand", "sten"])
def test_idle_hands_contact_the_grips_and_trigger(fps_page, fps_server, weapon):
    """The firing index reaches the trigger while both palms contact real grips."""
    result = measure_reload_pose(fps_page, fps_server, weapon, None)
    assert result["contacts"]["rightGrip"] == pytest.approx(0, abs=1e-7)
    assert result["contacts"]["leftGrip"] == pytest.approx(0, abs=1e-7)
    assert result["contacts"]["triggerDistance"] < 0.04
    assert result["contacts"]["separateFinger"] > 0.025


@pytest.mark.parametrize("weapon", ["m1911", "garand", "sten"])
def test_correct_hand_loads_while_the_other_supports_the_gun(
    fps_page: Page, fps_server, weapon
):
    """Garand loads with its right hand; pistol and Sten use the left hand."""
    result = measure_reload_pose(fps_page, fps_server, weapon, 1)
    assert result["pivotMovement"] > 1e-4
    if weapon == "garand":
        assert result["rightMovement"] > 0.04
        assert result["leftMovement"] == pytest.approx(0, abs=1e-8)
        assert result["leftTurn"] == pytest.approx(0, abs=1e-7)
    else:
        assert result["leftMovement"] > 0.04
        assert result["rightMovement"] == pytest.approx(0, abs=1e-8)
        assert result["rightTurn"] == pytest.approx(0, abs=1e-7)
        assert result["magazineContact"] < 0.1
        if weapon == "sten":
            assert max(result["cockingFingerGaps"]) < 0.005
            assert result["cockingHandleTravel"] > 0.04
            assert result["cockingRightMovement"] == pytest.approx(0, abs=1e-8)
    assert result["restored"] == pytest.approx(
        {"rightDistance": 0, "rightAngle": 0, "leftDistance": 0, "leftAngle": 0},
        abs=1e-7,
    )


@pytest.mark.parametrize("weapon", ["m1911", "garand", "sten"])
def test_cancelling_reload_restores_both_neutral_hand_poses(
    fps_page: Page, fps_server, weapon
):
    """Cancelling recovers both hands instead of leaving one at the clip or magazine."""
    result = measure_reload_pose(fps_page, fps_server, weapon, None)
    loading_hand = "rightMovement" if weapon == "garand" else "leftMovement"
    assert result[loading_hand] > 0.04
    assert result["restored"] == pytest.approx(
        {"rightDistance": 0, "rightAngle": 0, "leftDistance": 0, "leftAngle": 0},
        abs=1e-7,
    )


def test_last_garand_shot_ejects_empty_clip_and_holds_bolt_open(fps_scene):
    """An empty clip ejects briefly, and a loaded rifle closes its bolt again."""
    script = """
        world.setWeapon('garand');
        const gun = world.viewModel.getObjectByName('weapon-garand');
        const clip = gun.getObjectByName('garand-ejected-clip');
        const bolt = gun.getObjectByName('garand-bolt');
        world.render(0, false, {loaded:8, reserve:40});
        const closed = bolt.position.z;
        world.fire(1, {empty:true, loaded:0, reserve:40});
        world.render(1.1, false, {loaded:0, reserve:40});
        const ejected = {visible:clip.visible,
            rounds:clip.children.filter(child => child.name.includes('-cartridge-')
                && child.visible).length, travel:bolt.position.z - closed};
        world.render(2, false, {loaded:0, reserve:40});
        const expired = !clip.visible;
        world.render(3, false, {loaded:8, reserve:32});
        return {ejected, expired, closedAgain:bolt.position.z === closed};
    """
    result = fps_scene(script)
    assert result["ejected"]["visible"] is True
    assert result["ejected"]["rounds"] == 0
    assert result["ejected"]["travel"] > 0.04
    assert result["expired"] is True
    assert result["closedAgain"] is True


@pytest.mark.parametrize("loaded,reserve,rounds", [(0, 40, 8), (3, 1, 4)])
def test_inserted_garand_clip_matches_available_rounds(
    fps_scene, loaded, reserve, rounds
):
    """The rendered incoming clip cannot show rounds absent from the real loadout."""
    script = f"""
        world.setWeapon('garand');
        world.render(0, false, {{reloadProgress:.5, loaded:{loaded}, reserve:{reserve},
            reloadLoaded:{loaded}, reloadReserve:{reserve}}});
        const clip = world.viewModel.getObjectByName('garand-clip');
        return {{visible:clip.visible, rounds:clip.children.filter(child =>
            child.name.includes('-cartridge-') && child.visible).length}};
    """
    result = fps_scene(script)
    assert result == {"visible": True, "rounds": rounds}


@pytest.mark.parametrize("weapon", ["m1911", "sten"])
@pytest.mark.parametrize("reduced_motion", [False, True])
def test_magazine_leaves_the_actual_view_before_a_distinct_replacement_enters(
    fps_scene, weapon, reduced_motion
):
    """The old magazine travels below the frame before a fresh one rises and seats."""
    script = f"""
        const THREE = await import('/static/vendor/three/three.module.js');
        world.setWeapon('{weapon}');
        const gun = world.viewModel.getObjectByName('weapon-{weapon}');
        const outgoing = gun.getObjectByName('{weapon}-magazine');
        const replacement = gun.getObjectByName('{weapon}-replacement-magazine');
        let viewCamera;
        const render = world.renderer.render.bind(world.renderer);
        world.renderer.render = (scene, camera) => {{
            if (scene !== world.scene) viewCamera = camera;
            return render(scene, camera);
        }};
        const frame = progress => world.render(0, false, {{reloadProgress:progress,
            loaded:0, reserve:32, reloadLoaded:0, reloadReserve:32,
            reducedMotion:{str(reduced_motion).lower()}}});
        const highestPoint = object => {{
            const box = new THREE.Box3().setFromObject(object);
            const heights = [];
            for (const x of [box.min.x, box.max.x]) {{
                for (const y of [box.min.y, box.max.y]) {{
                    for (const z of [box.min.z, box.max.z]) {{
                        heights.push(new THREE.Vector3(x, y, z).project(viewCamera).y);
                    }}
                }}
            }}
            return Math.max(...heights);
        }};
        const location = object => gun.worldToLocal(
            object.getWorldPosition(new THREE.Vector3()));
        frame(null);
        const seated = location(outgoing);
        frame(.46);
        const gap = {{oldHighest:highestPoint(outgoing),
            freshVisible:replacement.visible}};
        frame(.70);
        const arriving = {{freshVisible:replacement.visible,
            freshHighest:highestPoint(replacement),
            oldGone:!outgoing.visible || highestPoint(outgoing) < -1}};
        frame(.76);
        const seatDistance = location(replacement).distanceTo(seated);
        frame(null);
        return {{distinct:outgoing !== replacement, gap, arriving, seatDistance,
            restored:outgoing.visible && !replacement.visible}};
    """
    result = fps_scene(script)
    assert result["distinct"] is True
    assert result["gap"]["oldHighest"] < -1
    assert result["gap"]["freshVisible"] is False
    assert result["arriving"]["freshVisible"] is True
    assert result["arriving"]["freshHighest"] > -1
    assert result["arriving"]["oldGone"] is True
    assert result["seatDistance"] < 0.005
    assert result["restored"] is True


def test_pistol_slide_locks_empty_and_only_releases_on_an_empty_reload(fps_scene):
    """A tactical reload leaves the slide closed; an empty reload releases it."""
    script = """
        world.setWeapon('m1911');
        const gun = world.viewModel.getObjectByName('weapon-m1911');
        const slide = gun.getObjectByName('m1911-bolt');
        world.render(0, false, {loaded:8, reserve:32});
        const closed = slide.position.z;
        world.fire(1, {empty:true, loaded:0, reserve:32});
        world.render(1.2, false, {loaded:0, reserve:32});
        const locked = slide.position.z - closed;
        world.render(2, false, {reloadProgress:.7, loaded:0, reserve:32,
            reloadLoaded:0, reloadReserve:32});
        const beforeRelease = slide.position.z - closed;
        world.render(2, false, {reloadProgress:.96, loaded:0, reserve:32,
            reloadLoaded:0, reloadReserve:32});
        const released = slide.position.z - closed;
        world.render(3, false, {reloadProgress:.7, loaded:3, reserve:32,
            reloadLoaded:3, reloadReserve:32});
        return {locked, beforeRelease, released, tactical:slide.position.z - closed};
    """
    result = fps_scene(script)
    assert result["locked"] == pytest.approx(0.055)
    assert result["beforeRelease"] == pytest.approx(0.055)
    assert result["released"] == pytest.approx(0, abs=1e-7)
    assert result["tactical"] == pytest.approx(0, abs=1e-7)


def test_finger_skin_stays_connected_at_bends_and_reaches_its_markers(fps_module):
    """Bent digits remain continuous skin, with attached roots and human proportions."""
    script = """
        const THREE = await import('/static/vendor/three/three.module.js');
        const arms = rules.createSoldierArms();
        const digits = ['index', 'middle', 'ring', 'little', 'thumb'];
        const samples = [];
        for (const side of ['left', 'right']) {
            const arm = side === 'left' ? arms.supportArm : arms.rightArm;
            arm.pose(new THREE.Vector3(), new THREE.Quaternion(), .92,
                {mode:'magazine'});
            arms.group.updateMatrixWorld(true);
            const palm = arm.hand.getObjectByName(`${side}-palm`);
            const palmBounds = new THREE.Box3().setFromObject(palm);
            for (const digit of digits) {
                const name = `${side}-${digit}`;
                const skin = arm.hand.getObjectByName(`${name}-skin`);
                if (!skin?.isMesh) return {missingSkin:name};
                skin.skeleton?.update();
                const geometry = skin.geometry;
                const positions = geometry.attributes.position;
                const welded = new Map(), canonical = [];
                const parent = [];
                for (let i = 0; i < positions.count; i += 1) {
                    const point = new THREE.Vector3().fromBufferAttribute(positions, i);
                    const key = point.toArray().map(value => Math.round(value * 1e6)).join(',');
                    if (!welded.has(key)) {
                        welded.set(key, parent.length);
                        parent.push(parent.length);
                    }
                    canonical.push(welded.get(key));
                }
                const find = value => {
                    while (parent[value] !== value) {
                        parent[value] = parent[parent[value]];
                        value = parent[value];
                    }
                    return value;
                };
                const indices = geometry.index?.array
                    ?? Array.from({length:positions.count}, (_, index) => index);
                const used = new Set();
                for (let i = 0; i < indices.length; i += 3) {
                    const triangle = [indices[i], indices[i + 1], indices[i + 2]]
                        .map(index => canonical[index]);
                    triangle.forEach(index => used.add(index));
                    parent[find(triangle[0])] = find(triangle[1]);
                    parent[find(triangle[1])] = find(triangle[2]);
                }
                const vertices = [];
                for (let i = 0; i < positions.count; i += 1) {
                    vertices.push(skin.getVertexPosition(i, new THREE.Vector3())
                        .applyMatrix4(skin.matrixWorld));
                }
                const joints = [0, 1, 2].map(index => arm.hand
                    .getObjectByName(`${name}-joint-${index}`)
                    .getWorldPosition(new THREE.Vector3()));
                const tip = arm.hand.getObjectByName(`${name}-tip`)
                    .getWorldPosition(new THREE.Vector3());
                const nearest = point => Math.min(...vertices.map(vertex =>
                    vertex.distanceTo(point)));
                samples.push({side, digit,
                    components:new Set([...used].map(find)).size,
                    finite:vertices.every(vertex => vertex.toArray().every(Number.isFinite)),
                    rootGap:palmBounds.distanceToPoint(joints[0]),
                    bendGaps:joints.slice(1).map(nearest), tipGap:nearest(tip),
                    length:joints[0].distanceTo(joints[1])
                        + joints[1].distanceTo(joints[2])
                        + joints[2].distanceTo(tip)});
            }
        }
        return {samples};
    """
    result = fps_module("hands", script)
    assert "missingSkin" not in result, result
    assert len(result["samples"]) == 10
    for sample in result["samples"]:
        assert sample["components"] == 1, sample
        assert sample["finite"] is True, sample
        assert sample["rootGap"] < 0.015, sample
        assert max(sample["bendGaps"]) < 0.015, sample
        assert sample["tipGap"] < 0.008, sample
        assert 0.04 < sample["length"] < 0.11, sample
    for side in ("left", "right"):
        lengths = {
            sample["digit"]: sample["length"]
            for sample in result["samples"]
            if sample["side"] == side
        }
        assert lengths["middle"] > max(lengths["index"], lengths["ring"])
        assert lengths["little"] < min(lengths["index"], lengths["ring"])


@pytest.mark.parametrize("weapon", ["m1911", "garand", "sten"])
def test_visible_finger_pose_transitions_do_not_snap_between_reload_phases(
    fps_scene, weapon
):
    """Fingers ease between grips instead of teleporting as a loading mode changes."""
    script = f"""
        const THREE = await import('/static/vendor/three/three.module.js');
        world.setWeapon('{weapon}');
        const hands = ['left', 'right'].map(side => ({{side,
            hand:world.viewModel.getObjectByName(`${{side}}-hand`)}}));
        const positions = () => hands.flatMap(({{side, hand}}) =>
            ['middle', 'thumb'].map(digit => ({{side, digit,
                point:hand.worldToLocal(world.viewModel
                    .getObjectByName(`${{side}}-${{digit}}-tip`)
                    .getWorldPosition(new THREE.Vector3()))}})));
        const changes = [];
        for (const loaded of [0, 3]) {{
            const frame = progress => world.render(0, false, {{
                reloadProgress:progress, loaded, reserve:40,
                reloadLoaded:loaded, reloadReserve:40}});
            for (const boundary of [.20, .76, .84, .85]) {{
                frame(boundary - .001);
                const before = positions();
                frame(boundary + .001);
                const after = positions();
                before.forEach((previous, index) => changes.push({{
                    loaded, boundary, side:previous.side, digit:previous.digit,
                    distance:previous.point.distanceTo(after[index].point)}}));
            }}
        }}
        return changes;
    """
    changes = fps_scene(script)
    assert len(changes) == 32
    for change in changes:
        assert change["distance"] < 0.004, change


def test_each_weapon_uses_its_own_support_grip_on_the_real_model(fps_scene):
    """Sten is held from above, Garand cupped below, and pistol hands wrap together."""
    script = """
        const THREE = await import('/static/vendor/three/three.module.js');
        const holds = {};
        for (const weapon of ['m1911', 'garand', 'sten']) {
            world.setWeapon(weapon);
            world.render(0, false, {loaded:weapon === 'sten' ? 32 : 8, reserve:40});
            const gun = world.viewModel.getObjectByName(`weapon-${weapon}`);
            const left = world.viewModel.getObjectByName('left-hand');
            const right = world.viewModel.getObjectByName('right-hand');
            const position = object => gun.worldToLocal(
                object.getWorldPosition(new THREE.Vector3()));
            const orientation = gun.getWorldQuaternion(new THREE.Quaternion())
                .invert().multiply(left.getWorldQuaternion(new THREE.Quaternion()));
            const back = new THREE.Vector3(0, 0, 1).applyQuaternion(orientation);
            const hand = position(left), firing = position(right);
            const hold = {hand:hand.toArray(), back:back.toArray(),
                firing:firing.toArray(), separation:hand.distanceTo(firing)};
            if (weapon !== 'm1911') {
                const surface = gun.getObjectByName(weapon === 'sten'
                    ? 'sten-magazine-body' : 'garand-lower-handguard');
                surface.geometry.computeBoundingBox();
                const transform = new THREE.Matrix4().copy(gun.matrixWorld)
                    .invert().multiply(surface.matrixWorld);
                const bounds = surface.geometry.boundingBox.clone().applyMatrix4(transform);
                hold.bounds = {min:bounds.min.toArray(), max:bounds.max.toArray()};
            }
            holds[weapon] = hold;
        }
        return holds;
    """
    holds = fps_scene(script)
    sten = holds["sten"]
    assert sten["bounds"]["min"][0] < sten["hand"][0] < sten["bounds"]["max"][0]
    assert sten["hand"][1] > sten["bounds"]["max"][1]
    assert sten["back"][1] > 0.8
    garand = holds["garand"]
    assert garand["bounds"]["min"][2] < garand["hand"][2] < garand["bounds"]["max"][2]
    assert garand["hand"][1] < garand["bounds"]["min"][1] + 0.015
    assert garand["back"][1] < -0.8
    pistol = holds["m1911"]
    assert pistol["hand"][0] < pistol["firing"][0]
    assert 0.02 < pistol["separation"] < 0.10
    assert pistol["back"][0] < -0.8


def test_loading_thumb_stays_on_top_of_the_garand_clip_while_seating(fps_scene):
    """The loading thumb presses the actual clip instead of floating above it."""
    script = """
        const THREE = await import('/static/vendor/three/three.module.js');
        world.setWeapon('garand');
        const clip = world.viewModel.getObjectByName('garand-clip');
        const thumb = world.viewModel.getObjectByName('right-thumb-tip');
        return [.52, .64].map(progress => {
            world.render(0, false, {reloadProgress:progress, loaded:0, reserve:40,
                reloadLoaded:0, reloadReserve:40});
            const inverse = new THREE.Matrix4().copy(clip.matrixWorld).invert();
            const bounds = new THREE.Box3();
            clip.traverse(object => {
                if (!object.isMesh || !object.visible) return;
                object.geometry.computeBoundingBox();
                const transform = new THREE.Matrix4().multiplyMatrices(
                    inverse, object.matrixWorld);
                bounds.union(object.geometry.boundingBox.clone().applyMatrix4(transform));
            });
            const contact = clip.worldToLocal(thumb.getWorldPosition(new THREE.Vector3()));
            return {progress, visible:clip.visible, surfaceGap:bounds.distanceToPoint(contact),
                topGap:contact.y - bounds.max.y,
                overWidth:contact.x >= bounds.min.x - .008
                    && contact.x <= bounds.max.x + .008,
                overDepth:contact.z >= bounds.min.z - .008
                    && contact.z <= bounds.max.z + .008};
        });
    """
    contacts = fps_scene(script)
    assert len(contacts) == 2
    for contact in contacts:
        assert contact["visible"] is True, contact
        assert contact["surfaceGap"] < 0.012, contact
        assert -0.006 < contact["topGap"] < 0.012, contact
        assert contact["overWidth"] is True, contact
        assert contact["overDepth"] is True, contact


@pytest.mark.parametrize("weapon", ["m1911", "sten"])
def test_loading_thumb_and_fingers_follow_the_actual_magazine_surface(
    fps_scene, weapon
):
    """The loading digits stay on the old and new magazine instead of grasping air."""
    script = f"""
        const THREE = await import('/static/vendor/three/three.module.js');
        world.setWeapon('{weapon}');
        return [.28, .70].map(progress => {{
            world.render(0, false, {{reloadProgress:progress, loaded:0, reserve:40,
                reloadLoaded:0, reloadReserve:40}});
            const magazine = world.viewModel.getObjectByName(progress < .51
                ? '{weapon}-magazine' : '{weapon}-replacement-magazine');
            const body = magazine.getObjectByName('{weapon}-magazine-body');
            body.geometry.computeBoundingBox();
            const bounds = body.geometry.boundingBox;
            const inverse = new THREE.Matrix4().copy(body.matrixWorld).invert();
            const surfaceDistance = point => bounds.containsPoint(point)
                ? Math.min(point.x - bounds.min.x, bounds.max.x - point.x,
                    point.y - bounds.min.y, bounds.max.y - point.y,
                    point.z - bounds.min.z, bounds.max.z - point.z)
                : bounds.distanceToPoint(point);
            const gaps = {{}};
            for (const digit of ['thumb', 'index', 'middle', 'ring', 'little']) {{
                const skin = world.viewModel.getObjectByName(`left-${{digit}}-skin`);
                skin.skeleton?.update();
                const positions = skin.geometry.attributes.position;
                let minimum = Infinity, maximum = -Infinity;
                for (let i = 0; i < positions.count; i += 1) {{
                    minimum = Math.min(minimum, positions.getY(i));
                    maximum = Math.max(maximum, positions.getY(i));
                }}
                const distal = (minimum + maximum) / 2;
                const transform = new THREE.Matrix4().multiplyMatrices(
                    inverse, skin.matrixWorld);
                let gap = Infinity;
                for (let i = 0; i < positions.count; i += 1) {{
                    if (positions.getY(i) < distal) continue;
                    const point = skin.getVertexPosition(i, new THREE.Vector3())
                        .applyMatrix4(transform);
                    gap = Math.min(gap, surfaceDistance(point));
                }}
                gaps[digit] = gap;
            }}
            return {{progress, visible:magazine.visible, gaps,
                thumbGap:gaps.thumb,
                fingerGap:Math.min(gaps.index, gaps.middle, gaps.ring, gaps.little)}};
        }});
    """
    contacts = fps_scene(script)
    assert len(contacts) == 2
    measurements = [
        (contact["progress"], contact["thumbGap"], contact["fingerGap"])
        for contact in contacts
    ]
    for contact in contacts:
        assert contact["visible"] is True, contact
        assert contact["thumbGap"] < 0.020, measurements
        assert contact["fingerGap"] < 0.020, measurements
