# Game specifications

The current game is **Last Post**. ACCOUNTS-001 adds private accounts and saved
completed runs to the independent FPS, with a reproducible hosted server build
and publication of its actual source and tests. The verified public baseline is
version 3; version 4 is the account-enabled release candidate until its checks
and deployment evidence are recorded. FPS-011 polishes finger anatomy and individual
weapon handling using inspected gameplay footage. FPS-010 adds the M1911 starter, two wall guns,
and offscreen magazine changes with refined finger poses. FPS-009 simplifies the HUD and refines human
grips, weapon models, lighting, and reload presentation. FPS-008 defines reloads,
movement, recovery, and damage balance.
FPS-007 defines continuing rounds, indoor spawns, wall ammo, and repairs.
FPS-005 defines human hands and reload poses; FPS-004 defines weapons and
purchases, FPS-003 the plain Start page, and FPS-002 the independent launcher.
The original RPS lab record is retained separately for reference.

## RPS-001: Play a round

**Purpose:** one person plays a quick round against the computer.

- Choose rock, paper, or scissors. The computer chooses one move for that round.
- Display both choices and the result: **You win!**, **Computer wins**, or **It’s a tie**.
- Each choice plays a round. The agreed modes below add match scoring without saved history.
- Extend the supplied interface and server with mode selection and score display.

### Expected results

Results are from the **player’s perspective**. `determine_winner(player, computer)` in `game.py` returns `win`, `lose`, or `tie`. Inputs are the lowercase moves below; the supplied server rejects other choices.

| Player | Computer | Expected return |
| --- | --- | --- |
| rock | rock | tie |
| rock | paper | lose |
| rock | scissors | win |
| paper | rock | win |
| paper | paper | tie |
| paper | scissors | lose |
| scissors | rock | lose |
| scissors | paper | win |
| scissors | scissors | tie |

### Agreed plan

Implement ties and the three winning pairs in `game.py`, returning results from the player's perspective. The learner predicted that Rock loses to Paper because paper covers rock. Check all nine literal matchups, real HTTP results, rejected missing/unsupported moves, and a real browser round with replay. Extend the supplied interface and server with the modes agreed below.

### Agreed extension: game modes

- Before playing, choose Free mode (unlimited rounds), Best of 3 (first to 2 wins), or Best of 5 (first to 3 wins).
- Show both scores. A round win adds one point to its winner; ties add no points.
- When a match finishes, keep the result visible and prevent further rounds/scoring.
- New match restarts the same mode with zero scores and no previous result. Change mode returns to selection.
- Reloading the page returns to mode selection and discards the match, as requested by the learner.
- Use the existing Flask app and styling, with a small JavaScript controller. Keep per-browser match state in a signed session cookie; no accounts or database.
- Check both match lengths, both winners, ties, unlimited free play, invalid mode/move input, post-match rejection, restart, reload, and browser mode selection/match completion.

### Checks

Visual update requested after the modes: replace the pale appearance with a colorful arcade style. Use a dark grid background, lime/pink/blue accents, SVG move icons, raised buttons, and clear score panels. Keep the agreed modes and rules. Stack mode cards on narrow screens, preserve keyboard focus indicators, and respect reduced-motion preferences.

Before coding, agree this small test plan with AI:

| Level | Cases and evidence |
| --- | --- |
| Unit — positive | All nine literal expected results above, including valid losses and ties. |
| Integration — positive | A submitted round uses the real rule function and displays both choices and the correct result. Fix the computer choice for the test. |
| Integration — negative | Reuse supplied missing/unsupported-move tests: HTTP 400 and a helpful explanation, without calling the rules. A crash is not the intended result. |
| E2E — positive | Add a real-browser round and replay in tests/e2e/test_round.py using the supplied live_server/page fixtures. Fix only the computer choice; use real rules and real HTTP. |

Use `unit`, `integration`, and `e2e` pytest markers. Run `.venv/bin/python check.py` for Black, Pylint, fast tests, and browser checks; then review the diff. Keep shared settings and meaningful assertions intact. The student still plays, inspects a rule and its test, and gives feedback. Browser automation does not establish every aspect of usability or application performance.

### Work record

- Issue: [RPS-001: Playable RPS game with game modes #1](https://github.com/LucasBurgo/my-rps/issues/1).
- Pull request: [RPS-001: Playable RPS with game modes #2](https://github.com/LucasBurgo/my-rps/pull/2).
- CI: [Python checks for implementation commit 5e3c7ae](https://github.com/LucasBurgo/my-rps/actions/runs/41781903930). Confirm checks pass on the latest PR commit before merging.
- Implementation: [winner rules](game.py), [match API](app.py), [mode menu](templates/index.html), and [browser controller](static/game.js). Implemented Free mode, Best of 3, Best of 5, score display, match completion, restart, and reload to selection.
- Checks: Full `.venv/bin/python check.py` passed: Black, Pylint, 29 non-browser tests, and 8 Chromium tests. [Rules and predicted loss](tests/test_game.py), [match scoring and validation](tests/test_modes.py), [browser round/replay and matches](tests/e2e/test_round.py). Existing input checks now exercise `/round`; development reload checks start from the new menu. Removed unfinished-rule checks because the rules are implemented; replaced them with completed-game/menu checks.
- Review: Compared implementation and tests with the nine expected results and agreed modes. The learner reported playing Paper against the computer's Rock and seeing a player win, consistent with paper covering rock. When the learner saw no mistake in the test example, explained that the passing assertion would catch a future rule bug returning `lose` or `tie` for Paper against Rock. Issue, PR, and actual CI run are linked above.
- Visual review: Inspected desktop menu and mobile gameplay screenshots. Browser previews at 1365px, 390px, and 320px had no horizontal overflow or JavaScript errors. Reduced-motion styling was verified. Replaced missing Ubuntu emoji glyphs with local [SVG icons](static/moves.svg); the Python-save browser check now verifies that changing available moves updates the rendered buttons.

## FPS-001: Explore a separate survival room

This records the first prototype. FPS-002 replaces its shared-app launch and
mouse-capture requirements at the learner's request.

### Agreed scope

- Add a separate browser game at `/survival` in this project. Preserve the RPS game and its routes.
- Play as a generic infantry soldier in first person, with visible sleeves, gloves, and an inert rifle model.
- Explore one abandoned bunker room containing a boarded window. The learner requested that the window do nothing for now; it is solid scenery with no interaction or enemy trigger.
- WASD moves relative to the view; moving the mouse looks around. Walls and the boarded window stop movement. Diagonal walking has the same speed as walking straight.
- Clicking Enter room captures the mouse. Escape releases it and pauses; resuming keeps the position. Reset position returns to the starting view. Losing focus also pauses and clears held movement keys.
- This first milestone is a local, single-player browser prototype. Enemies, firing, multiplayer, and public hosting are later scope decisions.
- Use the existing Flask server and separate HTML/CSS/JavaScript assets, with pinned, locally served Three.js 0.180.0 modules and their MIT license. No frontend framework or JavaScript build setup.

### Checks

- Integration: the new page and its local assets load; visiting it preserves an existing RPS match.
- Browser: real WASD input changes position, mouse movement changes the view, and Escape/resume/reset work without held-key drift.
- Movement examples: holding W into the boarded-window boundary stops at the north wall; further W movement leaves the position unchanged. Check all four directions, diagonal speed, view-relative movement, and pitch limits using the same movement functions as gameplay.
- Graphics failure: explain unavailable WebGL and keep navigation back to RPS usable.
- Run the complete existing `check.py` suite and review changes against this scope before learner review. Record actual results below after running them.

### Work record

- Implementation: separate [Flask route](app.py) and [FPS page](templates/survival.html), [input and pause controller](static/survival/game.js), [movement and boundaries](static/survival/movement.js), [original bunker and soldier geometry](static/survival/scene.js), and [styling](static/survival/style.css). Three.js is [pinned and served locally with its license](static/vendor/three/README.md).
- Verification: full `.venv/bin/python check.py` passed using this project's Python 3.12.14 environment in WSL: Black, Pylint, **35 non-browser tests and 12 Chromium tests**. JavaScript syntax checks for all three FPS modules and `git diff --check` also passed.
- Evidence: [HTTP assets and RPS session preservation](tests/test_survival_page.py); [literal window/movement/look examples, native keyboard and mouse, Escape/resume/reset, and unavailable-graphics fallback](tests/e2e/test_survival.py). The FPS tests use their own full Chromium headless browser with explicit SwiftShader rendering; the headless shell stalled during captured-cursor input in this environment. Existing RPS browser fixtures and check settings are preserved.
- Source review: compared the implementation and new tests with FPS-001. Moved the boards, frame, and perimeter fittings clear of legal camera positions. Simplified lighting and redraw only changed views, capped at 30 renders per second. Browser automation verifies controls and rendering startup; visual usability and physical mouse feel require learner play.

## FPS-002: Independent start screen and reliable Start game

### Agreed scope

- The learner reported that the start button did nothing and requested a start screen leading directly to gameplay, with no connection to RPS.
- `run.py` now starts the independent Last Post application at `/`. The FPS imports no RPS application or rules and exposes no RPS pages, match endpoints, session cookie, or old game assets. It contains no RPS links or branding.
- Preserve the original lab separately under `run_rps.py`. Common local-server utilities and the existing check command remain shared development tools.
- Show a dedicated full-screen start screen. Once the room has rendered successfully, one click on Start game enters gameplay.
- Request mouse capture as an optional convenience after entering. If it is unavailable or denied, keep the room playable with WASD and left-button drag to look. Show those instructions inside gameplay.
- Keep Escape, pause/resume, position reset, and lost-focus pause. Clear held movement and dragging when pausing.
- A missing module, failed graphics startup, or runtime render failure shows a clear message and an enabled Reload game button. Later blur or Escape events preserve that recovery action.
- Keep the room, generic soldier, inert boarded window, and existing movement rules. This is still a local single-player prototype.

### Checks

- Integration: the printed root address is the FPS start screen; the FPS has no RPS API, content, cookies, or assets. Local game modules load; the old `/survival` bookmark redirects to the FPS root.
- Browser: Start game hides the start screen and enters the room with native mouse capture and keyboard movement. Explicitly denied capture still enters gameplay, walks, and supports real left-button drag look.
- Failure cases: unavailable WebGL and a missing module produce Reload game instead of a dead start button.
- Launcher: run the actual `run.py` command on a temporary port; saved-template refresh stays on the FPS start screen. Keep the original lab's checks using its own launcher.
- Run the complete `.venv/bin/python check.py`, JavaScript syntax checks, and source/diff review before learner review.

### Work record

- Implementation: [independent FPS app and asset routes](survival_app.py), [default launcher](run.py), [start screen](templates/survival.html), [loading recovery](static/survival/start.js), and [non-blocking start plus drag look](static/survival/game.js). Updated [launch instructions](README.md). The original lab uses its own [launcher](run_rps.py); the FPS does not import it.
- Verification: full `.venv/bin/python check.py` passed in this project's Python 3.12.14 WSL environment: Black, Pylint, **42 non-browser tests and 15 Chromium tests**. Syntax checks passed for all four FPS JavaScript modules; `git diff --check` passed.
- Evidence: [standalone root and unavailable RPS endpoints/assets](tests/test_survival_page.py), [native controls, denied mouse capture with real walking/dragging, and loading failures](tests/e2e/test_survival.py), and [actual default launcher plus saved-file refresh](tests/e2e/test_fps_launcher.py). The original RPS behavior and reload assertions remain in the suite through their separate launcher.
- Source review: removed the dependency between starting gameplay and mouse-capture permission. First-render and module errors reach an enabled reload action; capture rejection cannot reopen the menu. Fixed pause/capture-release state and preserved the error action on later Escape or blur. Consolidated server-launch options and test startup helpers to pass the existing duplication checks. No check settings or meaningful assertions were removed.
- Limit: automated Chromium verifies the start flow and controls; the learner's visual review and physical mouse feel are separate evidence.

## FPS-003: Blank page with a native Start button

### Agreed scope

- The learner reported still being unable to click Start and requested a blank screen with only the word Start.
- `/` is a black page containing only a white, centered **Start** button. It is an ordinary enabled HTML form button submitting a GET request to `/play`; gameplay JavaScript, WebGL, and mouse capture cannot disable or cover it.
- `/play` loads the existing room and enters gameplay automatically after rendering succeeds. Keep WASD, pause/resume/reset, and drag look. A click inside the room can request normal mouse capture.
- Retain clear loading-failure recovery on the game page. Do not load game modules or a 3D canvas on the plain Start page.
- Keep the independent FPS application and absence of RPS pages, APIs, assets, and links.

### Checks

- Integration: the native Start form targets `/play`; the root has no gameplay canvas or game-script references; `/play` serves the room page.
- Browser: the only visible root text is Start, the button is enabled before any room readiness check, and clicking navigates to `/play`. Repeat native navigation with JavaScript disabled to prove it has no script dependency.
- Keep literal movement outcomes, the real gameplay journey, rejected mouse capture with walking/dragging, loading-failure recovery, and default launcher/reload checks.
- Run the full `.venv/bin/python check.py` and review the diff before learner review.

### Work record

- Implementation: [plain Start page](templates/start.html) uses a native GET form; [independent routes](survival_app.py) load the [game page](templates/survival.html) only at `/play`. The [controller](static/survival/game.js) enters gameplay automatically and requests mouse capture from an in-room click or resume gesture.
- Verification: full `.venv/bin/python check.py` passed with Python 3.12.14: Black, Pylint, **43 non-browser tests and 16 Chromium tests**. JavaScript syntax checks and `git diff --check` passed.
- Evidence: [Start form and separate gameplay response](tests/test_survival_page.py), [native navigation with JavaScript disabled plus real room controls and failure cases](tests/e2e/test_survival.py), and [default launcher with Start-template reload](tests/e2e/test_fps_launcher.py). The route assertions accept the empty query marker that Chromium appends to the native GET form, while requiring the exact `/play` path.
- Learner observation: the unclickable screen was opened through a `file://` address pointing directly at the HTML template. Explained that the Python server must serve the templates and scripts through its printed local HTTP address; updated [run instructions](README.md). No successful learner play is claimed from this report.
- Review: the root contains only Start, no canvas or game-module references, and no disabled button or overlaid game interface. The native button remains independent of graphics startup and mouse-capture permissions. Gameplay and RPS separation checks remain intact.

## FPS-004: WWII weapons, ammunition, points, and wall purchases

### Agreed plan

- Start with one M1 Garand and 500 points. Show points on the left; show the equipped gun's name and **loaded / reserve** ammunition at bottom-right.
- Place a Sten on the north wall. Within 1.7 metres of its mount, show an E prompt with the 500-point price. A successful purchase costs exactly 500 points and equips the purchased gun.
- The learner predicted that buying with one weapon adds a second and spends the 500 points. With two weapons, replace only the weapon currently held. Never add a third slot. A purchase with too few points or from outside the allowed range changes neither points nor inventory.
- Press **2** to cycle the two carried weapons, preserving each gun's ammunition. Purchasing uses the same add-or-replace rule even for a model already owned; no separate ammo-purchase mechanic is added.
- Left-click fires while the mouse is captured: the Garand fires once per press; the Sten can fire while held. Each shot uses one loaded round and produces brief muzzle flash/recoil, a generated game sound, and a bounded wall-impact effect. Empty guns cannot fire.
- The first click used to capture the mouse does not shoot. Retain left-drag look if capture is unavailable, with **Space** as the displayed firing control in that mode.
- **R** reloads the equipped gun with a short animation. Only the missing rounds move from that weapon's reserve when the reload completes; unused ammunition is preserved. Full guns and guns without reserve do not reload. Firing is blocked during a reload. Switching cancels an unfinished reload without spending ammunition.
- Pause or lost focus stops held fire and freezes gameplay timers. Keep the independent plain Start flow, existing movement, and reduced-motion support.
- This milestone has no enemies or point rewards. Only purchases change the initial points; a new visit to `/play` starts a fresh loadout. Reset position moves the soldier without resetting inventory or points.

### WWII references and game defaults

- The [National Park Service's M1 Garand history](https://home.nps.gov/articles/springfieldarmoryww2.htm) describes its eight-round clip; the [Airborne Assault Museum's Sten record](https://paradata.org.uk/content/4663986-sten-machine-carbine) lists a 32-round box magazine. Use those capacities and recognizable clip/magazine shapes in the visual models.
- The [Call of Duty 2 PC manual](https://steamcdn-a.akamaihd.net/steam/apps/2630/manuals/manual_usCOD2.pdf) provides the left-click/R controls reference. Reload animations are simplified game representations.
- Game-balance defaults: Garand starts at **8 / 40**, reloads in 2.2 active seconds, and has a 0.22-second shot interval. A purchased Sten starts at **32 / 128**, reloads in 2.6 active seconds, and has a 0.11-second automatic-fire interval. Reserves and timing are prototype choices, not historical claims.

### Checks

- Exercise the actual JavaScript state functions with literal purchase outcomes, including the learner's 500-to-0 example, two-slot replacement, insufficient funds, and out-of-range rejection. Verify immutable rejection results and no third slot.
- Check shot consumption, empty/reloading/cooldown rejection, partial reloads, low reserves, ammo conservation, reload cancellation, and per-gun ammunition after switching.
- Real browser journey: initial HUD, capture click without a shot, firing and reloading, walking to the wall, buying, and switching. Preserve the existing plain Start, movement, capture-fallback, loading-error, and RPS separation checks.
- Run the complete `.venv/bin/python check.py`, JavaScript syntax checks, and source/diff review before the learner's test explanation and play review.

### Work record

- Implementation: [immutable weapon and purchase rules](static/survival/combat.js), [game controls and HUD updates](static/survival/game.js), [weapon models](static/survival/weapon-visuals.js), [wall display and shot/reload effects](static/survival/scene.js), [generated shot sound](static/survival/audio.js), and the [ammo/points/purchase interface](templates/survival.html). The [run instructions](README.md) list all controls.
- Verification: full `.venv/bin/python check.py` passed using Python 3.12.14: Black, Pylint, **46 non-browser tests and 31 Chromium tests**. Syntax checks for all seven FPS JavaScript modules and `git diff --check` passed.
- Evidence: [literal purchase, replacement, ammo, and reload outcomes plus real gameplay](tests/e2e/test_combat.py). The 15 combat cases run the actual JavaScript functions in Chromium; the native journey fires, reloads, walks to the wall, spends 500 points, holds automatic fire, switches guns, rejects an unaffordable repeat purchase, and prevents paused firing. Existing [Start and movement checks](tests/e2e/test_survival.py) and [local-asset/isolation checks](tests/test_survival_page.py) remain intact.
- Source review: checked FPS-004 against state rules, controller, models, and HUD. Fixed repeat-Space input across pause, cumulative drag detection, final animation-pose redraw, and reload timing. Reload/fire timers now use elapsed active time independently of the movement step cap; the native reload test exposed and verified that timing fix. The capture click spends no ammo, each weapon keeps its own ammo, and purchases never add a third slot.
- Learner feedback before this feature: the learner reported that the room looked good as a starting point. The purchase expectation and full-slot replacement rule are preserved in the agreed plan above. No new weapons play observation is claimed before learner review.
- Limits: no enemies or point rewards are added. Reload timing and reserves are game-balance choices; visual feel and sound are still subject to learner play feedback.

## FPS-005: Human hands and connected reload movement

The learner reported that the reload looked strange and asked for a more human,
fleshy model with visible hand movement. This is a visual correction to FPS-004.

- Replace the box-shaped gloves with rounded skin-toned palms, individual fingers and thumbs, knuckles, nails, and exposed wrists/forearms below rolled sleeves.
- Keep the holding hand attached to the gun's grip throughout recoil and reload movement. Move the support hand to the clip or magazine using the same coordinate space as the gun so the parts do not float apart.
- Show the support hand carrying the Garand clip and following the Sten magazine movement, then returning to the support grip. Keep the movement a stylized game animation.
- Restore neutral hand poses after completion, cancellation, and weapon changes. Retain reduced camera motion and the existing reload durations, ammo rules, controls, points, and purchases.
- Verify grip attachment and neutral-pose restoration for both weapons; run the complete existing checks and inspect rendered idle/reload poses before handing the visual fix back for learner review.

### Work record

- Implementation: [human hand and arm meshes](static/survival/hands.js), [weapon visuals](static/survival/weapon-visuals.js), and [connected reload poses and framing](static/survival/scene.js). Hands have mirrored fingers/thumbs, rounded joints, nails, skin-toned wrists/forearms, and sleeves extending out of the view rather than ending as floating tubes.
- Verification: full `.venv/bin/python check.py` passed with Python 3.12.14: Black, Pylint, **47 non-browser tests and 35 Chromium tests**. JavaScript syntax checks and `git diff --check` passed.
- Evidence: [four Garand/Sten grip and completion/cancellation cases](tests/e2e/test_hands.py) verify that the right hand stays fixed relative to the moving gun while the support hand moves, and both recover their resting poses. Existing [combat checks](tests/e2e/test_combat.py) still verify ammunition, reload timing, purchases, and switching.
- Visual review: rendered and inspected actual idle and mid-reload images for both guns. Adjusted view-model distance, sleeve connections, and the Garand stock angle to expose the hands and reload action. Corrected the left hand's finger order and reduced the larger pouch, magazine, and weapon movements under reduced-motion settings.
- Scope: this correction changes the visible model and poses. The existing ammunition rules, reload durations, points, and controls are preserved. New learner play feedback remains separate from the rendered-pose inspection.

## FPS-006: Five zombies, ground emergence, and player survival

### Agreed plan

- One encounter contains exactly five zombies. Three walk in from outside; two rise gradually from the ground outside before approaching the north window. Use original humanoid geometry with shambling movement and reaching attacks.
- Zombies tear down the five window boards one at a time. The sill is climbed only after all boards are gone. They then enter the room, follow the player, and attack within reach. Removed boards and dead zombies cannot block bullets.
- Prototype balance: every zombie starts with 150 health. The M1 Garand deals 75 body damage and kills with one headshot. The Sten deals 40 damage per hit. These are game defaults rather than claims about the original game's exact weapon statistics.
- Every nonlethal bullet hit awards 10 points. A lethal hit awards 150 points, with no additional 10 on that same bullet. The learner's expected example is **500 + 10 + 150 = 660**. A miss, an obstructing board or wall, or an already dead target awards nothing.
- Two successful enemy strikes end the encounter with **Game Over**. Leave a brief shared cooldown between strikes so several enemies cannot inflict both hits at the same instant. There is no health regeneration in this version.
- Show remaining zombies, surviving hits, and barricade status. Show brief hit/kill feedback and player-damage feedback. Defeating all five shows **Area clear**. Either ending offers **Play again**, resetting the encounter, points, and loadout.
- Pause and lost focus freeze enemy movement, spawn/attack timers, reloads, and held fire. Preserve the plain native Start page, movement boundaries, two-slot purchases, ammunition rules, connected reload hands, and RPS separation.

### Research and prototype choices

- Consulted Treyarch's [official World at War Zombies bonus-mode trailer](https://www.youtube.com/watch?v=neao27bSRW0) listing and Activision's [Zombies Chronicles map descriptions](https://support.activision.com/content/atvi/support/web/en/call-of-duty--black-ops-iii/articles/call-of-duty-black-ops-iii-zombies-chronicles.html) as references for the original survival setting and Nacht der Untoten. No downloaded game models, audio, or textures are used.
- The official [Vanguard Zombies tips](https://www.callofduty.com/blog/2021/11/call-of-duty-vanguard-zombies-der-anfang-20-tips), tip 18, describes zombies being pulled up from the ground. This supports the requested emergence idea across the series; it is a later game's reference, not evidence for World at War's exact spawning rules.
- Spawn staggering, emergence duration, walking speed, board removal intervals, enemy health, weapon damage, attack reach/cooldown, and the finite group of five are explicit prototype choices. This is not an exact recreation of World at War's round scaling or damage tables.

### Checks

- Verify the actual JavaScript encounter rules: the literal 660-point example, Garand body/head damage, Sten damage, dead-target rejection, five total spawns with gradual ground emergence, sequential board removal before entry, chasing, two strikes with a cooldown, and all-five-defeated completion.
- Exercise real scene raycasting for head/body targets and wall/board obstruction, including the removal of board colliders. Use the native Start/gameplay flow to verify the live encounter HUD and pause freeze.
- Run the complete `.venv/bin/python check.py`, JavaScript syntax checks, and source/diff review before the learner's test explanation and play review.

### Work record

- Implementation: [encounter and reward rules](static/survival/zombies.js), [original undead meshes and movement poses](static/survival/zombie-visuals.js), [board removal and nearest-surface hit detection](static/survival/scene.js), [live encounter/controller integration](static/survival/game.js), and [survival HUD and ending screen](templates/survival.html). The [run instructions](README.md) describe the encounter and damage defaults.
- Verification: full `.venv/bin/python check.py` passed with Python 3.12.14: Black, Pylint, **49 non-browser tests and 53 Chromium tests**. All ten FPS JavaScript modules passed syntax checks; `git diff --check` passed. Consolidated repeated JavaScript rule-test setup into the [shared module fixture](tests/conftest.py), preserving literal outcomes in the [weapon cases](tests/e2e/test_combat.py) and encounter cases. The existing user server on port 5050 responds with the new encounter HUD.
- Source review: verified that all five boards must be removed before entry, and that removed boards and their nails stop blocking bullets. Live enemy meshes participate in the same closest-hit query as walls. Dead or waiting zombies cannot award points. Pause and either ending stop held actions and gameplay timers; Play again creates a fresh page/loadout.
- Corrections from review: player movement now uses the same elapsed active time as enemies, avoiding a low-frame-rate disadvantage while retaining room boundaries. A final dead enemy settles into its fallen pose before the ending freezes the scene. Remaining player strikes are labeled **HITS LEFT**.
- Evidence: [literal encounter rules, real scene collisions, native ground-spawn/pause behavior, aimed headshot rewards, and Game Over/replay](tests/e2e/test_zombies.py). The scoring case preserves the learner's predicted **660** total. Native shooting verifies 650 points, four enemies left, and seven Garand rounds after a single headshot; native replay verifies a fresh 500 points, eight loaded rounds, zero received hits, and five intact boards.
- Limits: this is one finite group with prototype damage and timing. Rendered appearance and physical mouse feel still need learner play feedback; no learner play observation for this encounter is claimed here.

## FPS-007: Continuing rounds, indoor spawns, and E interactions

### Agreed plan

- Start at round one with five zombies. Two rise from the floor **inside** the room; others walk to the boarded window. Interior spawns emerge gradually, then chase without needing to breach the window. Choose a floor location away from the player when activating a ground spawn.
- Killing the last zombie starts a five-second active-time break, followed automatically by the next round. There is no victory screen or final round. Only two received strikes cause Game Over. Pause freezes round breaks and all existing gameplay timers.
- Keep the player's weapons, loaded/reserve ammunition, points, received hits, and window condition between rounds. Round transitions do not refill ammo, award points, or heal the player. Continue awarding 10 for a nonlethal hit and 150 for a kill.
- Round counts: **5, 9, 14, 19, 24** for rounds 1–5; add three per round after five. At most 12 enemies may be active at once; additional zombies wait in the spawn queue. A round ends only after every queued and spawned zombie is dead. Remove prior-round visuals and bound corpse lifetime.
- Health: round 1 is **150**; add 100 per round through round 9 (**950**); from round 10 add the integer part of 10% of the previous round's health (**1045, 1149, 1263**, ...). Garand headshots remain an instant kill at every round, preserving the learner's explicit rule; body damage and Sten damage remain unchanged.
- Bottom-left shows the round using grouped tally strokes through round 9, then ordinary numbers from round 10. Keep points, health, and ammo readable. Remove the persistent board-status HUD; show repair information only near the window. Retain a small remaining-enemy count and brief round-start/break notice.
- E near a wall weapon buys it at its original price if not carried. If it is carried in either slot, show an **ammo refill for half the original price** instead. For the Sten, 500 becomes **250**. Refill that weapon's loaded and reserve ammo to its normal starting amounts, preserving both slots, the equipped slot, and the other gun's ammunition. Future wall guns use this same rule. Round odd half-prices up to whole points.
- Full ammo, insufficient points, and being out of range cannot spend points or change inventory. Ammo refills are purchases; points are still earned only by zombie hits and kills.
- E near the window restores **one missing board per press**, up to five, at no cost and with no point reward. Restored boards block bullets and future entry; enemies already climbing or inside continue. Repair does not reset the encounter or weapons. A full window cannot be repaired further.

### Research and explicit adaptations

- Read the [community-decompiled World at War script](https://github.com/SyndiShanX/COD-GSC-Source/blob/main/WAW-GSC/maps/_zombiemode.gsc), especially `init_levelvars`, `round_spawning`, and `ai_calculate_health`. It contains the 150 start, +100 early growth, integer 10% later growth, and a solo base of 24 with early-round fractions. The repository labels it decompiled and edited; it is not a publisher-certified rules table.
- The health calculation follows that script's integer recurrence. The count curve is explicitly adapted: retain the agreed five-zombie introduction, use the script's solo fractions for rounds 2–5, then continue increasing rather than retaining its solo 24 limit. The five-second break, 12-active rendering limit, indoor safe spawn positions, and permanent Garand headshot kill are prototype choices. No game assets or source files are copied into the project.

### Checks

- Literal round 1/2/9/10/11 counts and health, last-kill transition, queued-spawn guard, paused break, two-hit loss, retained combat state, indoor emergence/attacks, and late-round Garand headshots.
- Half-price Sten refill from either carried slot, full/poor/out-of-range rejections, preserved other gun and active slot, and reload interactions.
- One-board E repairs with bounds/range rejection, restored shot obstruction, and no relocation of entered enemies. Verify stale enemy visuals are removed between rounds.
- Actual tally DOM for rounds 1, 5, 9 and digits from 10; native Start, indoor encounters, interaction prompts, round progression, pause, and Game Over. Run the complete `.venv/bin/python check.py`, JavaScript syntax checks, and source/diff review before learner review.

### Work record

- Implementation: [rounds, spawn queue, scaled health, and repairs](static/survival/zombies.js), [generic wall offers and ammo refills](static/survival/combat.js), [tally rendering](static/survival/hud.js), [interaction and round controller](static/survival/game.js), [board restoration and bounded enemy visuals](static/survival/scene.js), and [round/repair interface](templates/survival.html). Updated [controls and progression instructions](README.md).
- Verification: complete `.venv/bin/python check.py` passed with Python 3.12.14: Black, Pylint, **50 non-browser tests and 87 Chromium tests**. Syntax checks passed for all eleven FPS JavaScript modules; `git diff --check` passed. The existing server on port 5050 serves the new round and repair HUD.
- Evidence: [literal scaling, queue/repair cases, tally DOM, mesh cleanup, and native progression/repair journeys](tests/e2e/test_round_progression.py), [half-price refill and rejected transaction cases](tests/e2e/test_wall_ammo.py), and [updated encounter/collision checks](tests/e2e/test_zombies.py). Shared [browser fixtures](tests/conftest.py) centralize real Start navigation and scene setup while retaining literal outcome assertions.
- Native progression: five actual aimed Garand headshots yielded **1250 points, 3 loaded rounds, and 40 reserve rounds**. Pausing froze the five-second break. Resuming advanced to **round 2 with nine zombies at 250 health**, preserving that inventory and score. E at the window restored one board per press without changing points or weapons. Restored boards blocked shots again, and old/dead actor meshes were disposed.
- Source review: only two-hit loss opens an ending screen; intermission remains playable and never recreates combat state. Wall refills find either carried slot and preserve the active gun and unrelated reload. Repair and wall-buy ranges do not overlap. Scene creation skips queued zombies, and old-round visuals and expired corpses are removed. The existing native shooting/reloading/purchase/switch/pause journey still passes with indoor enemies enabled.
- Scope: the count curve deliberately adapts the researched script; it preserves the five-zombie introduction and continues increasing. The health curve uses integer growth. Learner play observations and the new test explanation remain separate from these automated checks; no new learner play is claimed.

## LOCAL-001: Open the game without a manual terminal

The learner requested using the game after restarting the laptop without opening
PowerShell and typing the server command. This is a local setup improvement;
the gameplay rules stay as recorded above.

- Provide **Play Last Post** and **Stop Last Post** shortcuts on this Windows desktop and in the project folder. Play starts this clone's server when needed, waits for readiness, and opens the normal browser. No console remains open. Do not add login startup tasks, publish the game, or change Windows script policy.
- Preserve port 5050 for this laptop; the helper and shortcut generator also accept an explicitly selected port. Repeated opens reuse a matching server. A different application or clone occupying that port is left alone and produces a useful error.
- Stop controls only a background session started by this helper. An existing foreground server remains owned by the student's terminal. Validate the recorded process ID, Linux start time, boot ID, process group, and command before sending a termination signal.
- Serialize launches to avoid duplicate servers. Store logs, locking, and per-port ownership records in ignored `.venv/`; keep generated machine-specific shortcuts out of Git. Stale records after a reboot cannot authorize a stop.
- Use the existing WSL Python 3.12 environment. Keep the desktop shortcut's Windows command short enough to avoid the shortcut API's argument truncation; use a hidden inline command rather than requiring script-policy changes.

### Work record

- Implementation: [background server manager](local_game.py), [Windows shortcut generator](create_game_shortcuts.ps1), and [clone identity/readiness endpoint](survival_app.py). [Run instructions](README.md) describe the desktop shortcuts and terminal alternative.
- Targeted checks: [four real process/HTTP cases](tests/test_local_game.py) passed for starting/reusing/stopping a background server, preserving a foreground server, rejecting another clone on the same port, and rejecting stale reboot ownership. The actual Windows Play shortcut started the server and returned this clone's healthy response; both desktop shortcuts were created and inspected.
- Full verification: `.venv/bin/python check.py` passed with Python 3.12.14: Black, Pylint, **54 non-browser tests and 87 Chromium tests (141 total)**. `git diff --check` passed. Windows HTTP checks confirmed the background game remained available after the launching helper exited. Reboot itself was not performed; stale-boot ownership is covered by the process check.
- Source review: background sessions detach their standard input and redirect logs. Process-group ownership includes the boot and process start stamp, covering stale records and recycled PIDs. The Windows launcher uses ordinary hidden command execution without changing execution policy. No learner gameplay observation is inferred from these setup checks.

## FPS-008: Reload automatically, move faster, and recover health

### Updated decisions

- The learner reported that one received hit persisted indefinitely and requested recovery after about three seconds. A successful strike now starts a **three-second recovery timer**. If the player avoids another hit for that active time, restore both available hits. A second strike before recovery still causes Game Over. A lost game never heals or resumes. Recovery also runs during round breaks, and pauses/lost focus freeze it.
- Show the remaining hits and a recovery countdown while wounded. Track accepted hit events independently of the remaining-hit counter so a later strike still produces feedback after healing.
- Increase normal WASD movement from **3 to 4.5 metres per second** (50% faster). Keep normalized diagonal speed, camera height, mouse behavior, and room boundaries.
- Emptying the active clip starts its normal reload automatically when reserve ammo is available. The last shot still fires. Transfer only the missing rounds from reserve when the existing reload duration completes. Empty guns without reserve remain dry; do not create ammo. Manual R still works.
- Keep held automatic fire active through an automatic reload, so the Sten resumes when reloading finishes. Pause clears held actions and freezes reloads. Weapon switches cancel the previous reload without spending reserve; switching to an empty gun with reserve starts that gun's reload.
- The learner explicitly expects **every gun's headshot to kill a full-health round-one zombie**. Replace the previous permanent Garand headshot kill with fixed per-weapon damage: Garand **75 body / 225 head**, Sten **40 body / 160 head**. This supersedes FPS-007's permanent instant-kill rule.
- Keep the existing zombie health curve. Both guns kill with one headshot at 150 health in round one; at 250 health in round two both need two headshots; at 350 health in round three Garand needs two and Sten three. Guns keep their damage values while increasing zombie health makes them less effective. These damage values are prototype balance choices.
- Keep 10 points for nonlethal hits and 150 for kills, wall-ammo prices, round counts, repairs, carried inventory, and the desktop launchers.

### Checks

- Verify automatic reload after the final shot, no reserve/paused/cancelled cases, ammo conservation, empty-gun switching, and held Sten fire continuing after reload. Retain manual reload and wall-refill checks.
- Verify 4.5-metre movement, unchanged diagonal normalization and boundaries, actual damage followed by three damage-free seconds, a second hit before recovery causing loss, and frozen recovery while paused. Test healing during breaks and no healing after Game Over.
- Literal headshot outcomes for both guns in rounds 1, 2, 3, and 10. Keep the learner's 660-point body-hit example and native round-transition inventory/score checks. Use actual native firing, retreating, and pause/resume without mutating production state.
- Run the complete `.venv/bin/python check.py`, JavaScript syntax checks, and source/diff review before learner review.

### Work record

- Implementation: [automatic reload and centralized weapon damage](static/survival/combat.js), [recovering health and fixed headshot damage](static/survival/zombies.js), [faster bounded movement](static/survival/movement.js), [damage/recovery feedback and readonly observations](static/survival/game.js), and [recovery HUD](templates/survival.html). Updated [current controls and balance](README.md).
- Verification: complete `.venv/bin/python check.py` passed with Python 3.12.14: Black, Pylint, **54 non-browser tests and 105 Chromium tests (159 total)**. All eleven FPS JavaScript modules passed syntax checks; `git diff --check` passed.
- Evidence: [auto-reload rules and ammo conservation](tests/e2e/test_combat.py), [three-second recovery and round-one headshots](tests/e2e/test_zombies.py), [literal headshot difficulty by round](tests/e2e/test_round_progression.py), [updated speed and unchanged boundaries](tests/e2e/test_survival.py), and [actual native automatic reload, held Sten fire, retreat, and paused recovery](tests/e2e/test_player_balance.py).
- Native outcomes: eight Garand shots started a reload without R and completed at **8 / 32**. Held Sten input emptied its 32-round magazine, automatically reloaded, and fired the 33rd shot at **31 / 96** without another trigger press. Pausing froze both reload and recovery. A received hit followed by retreat restored **2 / 2 hits left** after three active seconds without changing points or carried weapons.
- Source review: automatic reload does not clear held Sten input, and switching/pause still clear the appropriate actions. Reload transfers stay limited by missing rounds and reserve. Damage feedback tracks `lastHitAt` independently of healing; Game Over cannot recover. Fixed headshot damage is shared by weapon rules and enemy damage, so rising health now increases required hits rather than preserving the previous permanent Garand instant kill.
- Scope: movement speed and weapon damage are explicit prototype choices. This update supersedes the earlier no-regeneration and permanent Garand-headshot decisions. Learner play observations remain separate from these checks.

## FPS-009: Minimal HUD and natural weapon handling

### Requested presentation

- During normal play show the point total, current gun name, loaded/reserve ammo, compact carried-weapon indicators, numeric points gained from hits/kills, and **Round 1**, **Round 2**, etc. Use text for every round rather than tally marks. The expected initial view is **500**, **M1 Garand**, **8 / 40**, two slot indicators, and **Round 1**.
- Remove the persistent branding, location, operator name, enemy counter, control guide, health/recovery labels, reload labels, and redundant ammo/points captions from the visible HUD. Keep nonvisual status announcements for accessibility, the aiming reticle, essential nearby buy/refill/repair prompts, and controls in the pause menu.
- Hit rewards display only **+10** or **+150** briefly near the point total; generic purchase, health, and weapon-switch messages do not clutter normal play. Buying still deducts points and all existing rules remain in effect.
- Improve the original WWII models with recognizable stock/receiver/barrel/sight profiles, wood and steel surfaces, and visible operating parts. Refine flesh-toned palms, finger joints, opposing thumbs, nails, wrists, and forearms. Position hands around actual grip areas, with the index finger at the trigger and the support hand contacting the fore-end/barrel-nut area.
- Garand reload presentation uses the **right** hand to load the clip while the **left** supports the rifle. This supersedes the earlier always-fixed right hand during Garand reloads. Show clip insertion, bolt operation, and last-round empty-clip ejection/ping. The Sten uses its side magazine, while its firing support grip stays off the detachable magazine. Restore resting grips after completion, cancellation, or weapon switching.
- Use softer surface detail and lighting to make the room, gun, and hands easier to read without adding expensive full-scene shadows. Preserve reduced motion and bounded effects.
- Retain weapon capacities, reload durations, automatic reload, ammo conservation, 4.5-metre movement, recovery, damage, score, rounds, purchases, repairs, and the existing desktop launchers. This is a presentation update.

### References and fidelity

- Consulted the [National Park Service Garand guide mirror](https://www.npshistory.com/publications/battlefield/hwp/m1-garand-manual-2018.pdf) for the eight-round en-bloc clip, rifle anatomy, and empty-clip ejection, and the [original Sten Mk II manual scan](https://waghornswood.net.nz/Manuals_01_18/Guns/Sten_gun/Sten_mkii_submachine_gun_text.pdf) for its left-side 32-round magazine, operating mechanism, and barrel-nut support grip.
- Used a [World at War player screenshot on Steam](https://steamcommunity.com/app/10090/screenshots/) as a presentation reference and looked up [a recorded World at War reload showcase](https://www.youtube.com/watch?v=LAvtZyq5cew). The manual references guide mechanical presentation; this does not claim exact replication of the game's animation timing or assets. Models, surface detail, effects, and generated sounds remain original project work.

### Checks

- Check the actual minimal HUD, text rounds 1/9/10, weapon-slot selection, numeric score feedback after a native hit, and contextual interactions. Keep invisible accessibility states meaningful while verifying they are clipped out of the visual HUD.
- Verify each gun's support and loading-hand roles, grip/trigger contacts, clip or magazine movement, bolt/ejection behavior, and return to neutral on completion/cancellation. Inspect actual rendered idle and reload poses as implementation QA; learner play remains separate evidence.
- Run the complete `.venv/bin/python check.py`, JavaScript syntax checks, and source/diff review. Preserve existing gameplay assertions while updating presentation expectations explicitly changed by this request.

### Work record

- Implementation: [minimal HUD and compact weapon slots](static/survival/hud.js), [numeric hit rewards and controller integration](static/survival/game.js), [clipped accessibility announcements and pause controls](templates/survival.html), and [HUD styling and fading damage cue](static/survival/style.css). Updated the [current run and handling instructions](README.md).
- Visual implementation: [original shaped hands and connected arm rig](static/survival/hands.js), [detailed wood/steel gun models and operating parts](static/survival/weapon-visuals.js), [weapon-specific loading poses and room lighting](static/survival/scene.js), and [generated reports and empty-Garand ping](static/survival/audio.js). Incoming Garand clip rounds reflect available ammo; the empty clip ejects after the last shot.
- Verification: complete `.venv/bin/python check.py` passed with Python 3.12.14: Black, Pylint, **54 non-browser tests and 113 Chromium tests (167 total)**. All eleven FPS JavaScript modules passed syntax checks; `git diff --check` passed. The browser run includes all nine hand/clip cases, three new minimal-HUD cases, and the existing gameplay journeys. Final source review found no remaining material defects after the Sten contact correction.
- Evidence: [actual initial HUD, clipped status regions, and native numeric rewards](tests/e2e/test_clean_hud.py); [real grip/trigger contacts, loading roles, restoration, bolt/ejection, and clip contents](tests/e2e/test_hands.py); and [text rounds and preserved progression](tests/e2e/test_round_progression.py). The native reward case retains the learner's **500 + 10 + 150 = 660** example. Shared [native controls and readonly aim observations](tests/conftest.py) keep these journeys on the actual game rather than mutating its state.
- Rendered QA: inspected actual Garand and Sten idle/reload images and the native gameplay HUD. Corrected the overstretched arms, sleeve framing, and loading-hand contact; softened room surface noise and balanced the lighting. Final source review also identified and corrected an 8.6 cm Sten charging-hand offset: the fingertip now follows the real moving handle, with a contact assertion at three stages of its pull. Resource cleanup now includes textures from both the room and first-person view.
- Scope: these remain simplified original models and animations informed by the cited references. Reload durations and gameplay balance are preserved. Rendered implementation QA and automated native inputs are separate from learner play; no new learner play observation or test explanation is claimed.

## HOST-001: Public Last Post link

- Request: publish the current game so anyone with its URL can open it without PowerShell, Python setup, or this laptop remaining on. Preserve the plain Start screen and all gameplay. Each visitor has their own browser session.
- Published URL: **https://last-post-survival-lucas.outstandingdisc3.chatgpt.site**. Sites confirms successful publication with public access. Site ID: `appgprj_6b13a8d26bdc8191acff542911f752b7`; version 1: `appgprj_6b13a8d26bdc8191acff542911f752b7~appgver_67d84d32385081919251ff6c0556495f`; deployment: `appgdep_6b13acf87b5481918d21c0e09b30c569`.
- Source: isolated hosting checkout at `sites/last-post/`, excluded from this class repository by `.gitignore`. Its repeatable `export.mjs` renders the actual Flask templates, changes Start to `/play/`, omits development refresh, and copies only the browser game and licensed Three.js files. Public loading-error guidance no longer asks visitors to start a local server. Hosting source commit: `a353e598466b290f43c6b06f2a55f68bac3738a3`. No class repository commit or push was required.
- Verification: real Chromium on the exported static output passed native Start/navigation, exact initial HUD, WASD movement, shooting to **7 / 40**, R reload to **8 / 39**, E Sten purchase to **0 points and two weapons**, weapon switching, and pause/resume with frozen encounter time. No game-asset, runtime, shader, API, or development-refresh errors occurred. Anonymous HTTP requests to the published Start page, `/play/`, and `/static/survival/game.js` returned **200** with the expected content.
- Scope: this publishes the gameplay already verified by FPS-009's complete 167-test run; it does not change combat rules. The hosted output needs a compatible desktop WebGL 2 browser. Future local edits require another export and publication; the existing public URL can stay the same. No learner play observation is inferred from deployment checks.

## FPS-010: M1911 starter and replacement-magazine reloads

### Requested behavior and prototype defaults

- A fresh game starts with **M1911, 8 / 32 ammo, and 500 points**. The pistol is semiautomatic. Use 0.18-second fire spacing and a two-second reload; prototype damage is **35 body / 160 head**. Preserve the earlier rule that every gun can kill a round-one zombie with one headshot. Increasing zombie health still makes later rounds harder.
- Put the **M1 Garand on the right side of the north wall** and retain the Sten on the left. Both cost **500**, with **250** ammo refills when carried. Use the same purchase/range/refill rules for either gun: fill a free second slot, otherwise replace the held weapon; refilling preserves both slots and the selected weapon. Keep switching on **2**.
- Model an original WWII M1911 with a short reciprocating slide, rear serrations, muzzle bushing, exposed hammer, trigger guard, grip panels, and period sights. Refine the two-handed grip, thumb placement, and finger joints so they follow the grip or magazine rather than spreading unnaturally during reloads.
- For M1911 and Sten reloads, extract the old magazine, carry it completely below the frame, and bring a distinct replacement up from below before seating it. Include a short interval with both magazines offscreen. Preserve that essential motion under reduced motion while reducing optional weapon sway. An empty pistol holds its slide open; a partly loaded pistol keeps its slide forward during the swap.
- Keep the Garand's en-bloc clip loading and last-shot ejection appropriate to that rifle. It does not use the pistol/Sten box-magazine animation. Restore all hands and operating parts on reload completion, cancellation, or switching.
- Preserve ammunition conservation, automatic reload, round progression, enemy health, scoring, movement, health recovery, repairs, minimal HUD, and the existing public URL. Export and republish the verified update to that same Site.

### Reference and fidelity

- Read the original U.S. War Department [FM 23-35, April 1940](https://patcosta.com/wp-content/uploads/2024/07/FM-23-35-Automatic-Pistol-45-M1911-and-M1911A1-April-1940.pdf), especially the description and M1911/M1911A1 diagrams. It describes the detachable magazine, single-shot trigger action, moving slide, and slide staying open after the last shot. The period magazine holds seven; this game's eight-shot ammo counter is an explicit simplified gameplay choice, not a claim about the historical magazine or exact World at War statistics.
- The original model and animations use the period reference for recognizable appearance and operating parts. This does not copy Call of Duty models, animation files, or sounds, or claim the same production quality or exact animation timing.

### Checks

- Verify the literal new start state, pistol firing/reload/ammo limits, both wall offers and refills, third-weapon replacement, and actual native Start/buy/switch interactions. Retain the learner's **500 + 10 + 150 = 660** hit/kill example.
- Measure both old and replacement magazine visibility in camera space across the offscreen interval and return, including reduced motion. Check the pistol slide empty/tactical behavior, hand contacts, finger bends, and neutral restoration for all three guns; inspect actual rendered poses.
- Run the full `.venv/bin/python check.py`, JavaScript syntax checks, and source/diff review before exporting and updating the public game. Verify the actual hosted output and record the returned deployed version.

### Work record

- Implementation: [M1911 defaults, shared wall offers, and unchanged inventory rules](static/survival/combat.js), [nearest-wall prompts and interaction](static/survival/game.js), [three weapon indicators](static/survival/hud.js), [initial pistol HUD](templates/survival.html), and [distinct generated pistol report](static/survival/audio.js). Updated [run and weapon instructions](README.md).
- Visual implementation: [original pistol and separate replacement magazine models](static/survival/weapon-visuals.js), [offscreen magazine routes, pistol slide action, and both wall displays](static/survival/scene.js), and [closed pistol grip and loading finger poses](static/survival/hands.js).
- Rendered QA: inspected actual idle, extraction, offscreen, insertion, and action poses for all three guns. Corrected the initial open pistol grip, thumb placement, and overlapping wall sign. Source review corrected the pistol chamber hood to stay with its represented barrel and the recoil plug to move with the slide. Final review found no remaining material source defects.
- Targeted verification: **70 Chromium cases passed**. [Hand and operating-part cases](tests/e2e/test_hands.py) include all three grips, completion/cancellation, empty/tactical pistol slide behavior, and actual camera-space checks that the old magazine fully leaves the screen before a distinct replacement arrives and seats, in normal and reduced motion. [Combat cases](tests/e2e/test_combat.py) include the literal starting loadout and native purchases at both walls. [Ammo refill cases](tests/e2e/test_wall_ammo.py) preserve the active and inactive guns, including unrelated reloads. [HUD feedback](tests/e2e/test_clean_hud.py) retains the 660-point example.
- Full verification: `.venv/bin/python check.py` passed Black, Pylint, **54 non-browser tests and 134 Chromium tests (188 total)** with Python 3.12.14. All eleven FPS JavaScript modules passed syntax checks; source review and `git diff --check` passed. The earlier `--fast` run passed its checks while explicitly skipping the browser; the complete run above includes Chromium.
- Public release: exported the verified source and passed an additional native Chromium check of the static Start page, **M1911 8 / 32**, movement, firing, reload to **8 / 31**, **Garand wall purchase for 500**, switching back to the pistol, and pause/resume. No game-asset, runtime, shader, API, or development-refresh errors occurred. Published **version 2** at the unchanged [public game URL](https://last-post-survival-lucas.outstandingdisc3.chatgpt.site); Sites returned success. Anonymous requests confirmed **200** responses with the M1911 HUD, starter, and both wall guns.
- Release identity: hosting source commit `790d5e6bc15ec4620f0305749c11d519674efb96`; saved version `appgprj_6b13a8d26bdc8191acff542911f752b7~appgver_b1b80dd94e108191b006e9b75a4b2e97`; deployment `appgdep_6b13b53c907c8191bca8e474220928b5`. Only the isolated hosting repository was committed and pushed for publication; the class repository remains uncommitted.
- Scope: models and finger poses remain stylized original geometry. The eight-shot pistol counter, damage, and timings are explicit prototype choices. Automated native inputs and rendered QA are separate from learner play; no new learner play observation or test explanation is claimed.

## FPS-011: Continuous fingers and weapon-specific handling

### Requested visual polish

- The learner reported that gameplay looks good and requested further visual polish. Preserve all gameplay, points, weapon capacities/damage/prices, reload durations, round progression, movement, health recovery, controls, and the minimal HUD.
- Replace the visibly separate cylinder/knuckle finger pieces with continuous tapered skin over articulated joints. Preserve distinct finger lengths, pads, natural knuckle transitions, small nails on the backs, and a connected thumb root and webbing. Hands must look coherent both around a grip and while reaching for ammunition.
- Inspect actual recorded Call of Duty gameplay/reload frames for the M1911, M1 Garand, and a Sten reference. Use those observations to give each gun its own support position, wrist angles, and loading/recovery gestures. Do not treat a similarly shaped weapon as a Sten without identifying it. This updates earlier presentation choices where the inspected in-game stance differs.
- Retain the offscreen outgoing/fresh magazine exchange, empty versus partial pistol reload distinction, Garand clip loading/ejection, and restoration after completion/cancellation/switching. Keep essential loading motion under reduced motion while reducing optional tilt and sway.
- Models and animations remain original work. Reference footage guides the poses; no game model, skeleton, animation, or sound files are imported. Re-export and republish the verified result at the existing public URL.

### Inspected footage and pose choices

- Actually played, paused, and frame-stepped [World at War reload footage](https://www.youtube.com/watch?v=LAvtZyq5cew). M1911 at **0:00–0:03** shows the right hand retaining its grip, a raised/canted pistol, the left hand below frame, a replacement rising along the grip, and a palm seating/clearing gesture. The sampled early frame is right-hand dominant; it does not establish a complete resting-idle sequence. Keep the existing wrapped resting pistol grip, with the loading hand departing during reload, and refine the cant, seating, and recovery.
- In the same recording, **1:21–1:25** shows the Garand's left hand cupped under the fore-end while the right leaves the trigger, clears the receiver, drops below frame, returns with a clip above the receiver, presses it, and withdraws. Use a stronger receiver-exposing cant and a genuine below-frame clip fetch. The visible **1:04–1:07 Type 100** has a side-magazine motion resembling the requested example; that similarity is an inference, not a claim that it is a Sten.
- Actually inspected [Call of Duty WWII Sten footage at 2:14 onward](https://www.youtube.com/watch?v=av2e2dxcknw&t=134s). At **2:15.999**, the left fist grips the horizontal magazine from above with the back of the hand visible. At **2:17.50**, the raised/rolled gun's magazine moves laterally left/down; by **2:18.15–2:18.50**, the replacement seats and the hand stays over it as the gun levels. The recording description identifies an S2X recording mod. Exact charging-hand contact was obscured in the sampled frames, so retain the existing mechanically guided action without claiming that part was visually verified.
- The new Sten side-magazine hold supersedes FPS-009/010's manual-informed barrel-nut/support-off-magazine pose. It is a presentation choice matching the requested game footage. Existing damage, ammo, timing, and purchase rules remain unchanged.

### Checks

- Keep existing contact, trigger, slide, clip, offscreen-magazine, cancellation, and gameplay checks. Add bounded tests for continuous finger skin, anatomy/finite joint deformation, actual finger contact with loading parts, and gun-specific support placement based on the observed reference.
- Inspect rendered idle and multiple reload stages for all three guns, including close-ups; do not treat numerical contact tests as proof of natural appearance. Check shader/runtime errors and cleanup of skinned finger resources.
- Run the full `.venv/bin/python check.py`, JavaScript syntax checks, and source/diff review. Verify the static export before updating the existing public Site. Record actual footage observations, checks, and the returned deployed version separately from learner play.

### Work record

- Implementation: [continuous articulated finger skins, rounded pads, compact pistol-magazine thumb opposition, pose blending, and a stable lower elbow bend](static/survival/hands.js); [footage-guided cants, clip fetch/press, pistol seating gesture, and skeleton cleanup](static/survival/scene.js); and [Sten top-magazine support and gun-specific contact positions](static/survival/weapon-visuals.js). Updated [handling instructions](README.md).
- Rendered QA: inspected actual idle, extraction, offscreen, insertion, and action frames for all three guns. Corrected pointed finger ends, the raised elbow bend, and the pistol loading thumb previously grasping away from its magazine. Inspected the final three-gun renders without shader or runtime errors. The result is still stylized original geometry, not a claim of exact Call of Duty production quality.
- Targeted verification: **all 25 hand/reload cases passed** in [test_hands.py](tests/e2e/test_hands.py). New cases check actual connected/deformed digit skin, distinct support placement, continuous transitions, Garand thumb contact, and distal thumb/finger skin against old and replacement magazine surfaces. The pistol's previously measured 60.79 mm thumb gap now passes the 20 mm skin-contact bound. Existing clip, slide, offscreen-magazine, restoration, and trigger checks are retained.
- Source review: no remaining material findings. All eleven FPS JavaScript modules passed syntax checks. The eight gameplay/controller/HUD files were verified identical to the prior public build; this polish preserves the learner's accepted gameplay. No new learner play observation or test explanation is claimed.
- Verification correction: the first complete run passed all 54 non-browser checks and 141 browser cases, but exposed an existing native repair journey that added 16 seconds after variable rendering/walking time and reached Game Over. [That test](tests/e2e/test_round_progression.py) now uses the existing virtual clock to walk to the window and reach a fixed 16 active seconds, then performs all previous repair/points/inventory assertions. Added explicit active-encounter and time assertions. The corrected case passed without changing gameplay, disabling enemies, or removing checks.
- Final verification: complete `.venv/bin/python check.py` passed Black, Pylint, **54 non-browser tests and 142 Chromium tests (196 total)** with Python 3.12.14. The final render pass was checked for wrist proportions and seams as well as the fingers. A fresh native browser check of the exported static game passed Start/HUD, movement, shooting, reload, Garand purchase, switching, pause/resume, and runtime/asset checks. Its test clock now freezes at a future timestamp after loading rather than trying to rewind to an early encounter time.
- Public release: published **version 3** at the unchanged [Last Post URL](https://last-post-survival-lucas.outstandingdisc3.chatgpt.site). Sites confirmed success. Hosting source commit `423698075a491abebad42c66c9dd454c6608f50d`; saved version `appgprj_6b13a8d26bdc8191acff542911f752b7~appgver_41acbe0e1d448191870795fab0787ee7`; deployment `appgdep_6b1ba71680ac8191970b85cd2f5e8905`. Only the isolated hosting repository was committed/pushed; no class-repository commit or push was made.

## ACCOUNTS-001: Private accounts and saved FPS results

### Agreed feature plan

- The learner explicitly requested signup, login/logout, saved results per user,
  a private dashboard, display-name editing, and password changes for the
  Creative Project. This separately agreed FPS feature extends the scope; the
  earlier RPS decision to omit accounts still describes the archived RPS app.
  The linked [Canvas assignment](https://njit.instructure.com/courses/70712/assignments/769210)
  requires NJIT sign-in and was not independently readable during this audit.
  The requested account requirements are recorded from the learner's message.
- Keep the native Start button and guest play available. Add account navigation
  outside the minimal gameplay HUD. Account requests run independently of 3D
  loading; an unavailable account service must not prevent gameplay.
- Signup accepts an email, display name, and password, then opens the private
  dashboard as the new account. Trim/lowercase email for uniqueness. Trim the
  display name and require 2–32 characters; require a 12–128 character password.
  Validate input on the server and show useful form errors without inserting
  user text as HTML.
- Persist accounts, sessions, and results on the server. Store salted password
  hashes and hashes of random session/CSRF tokens. Use expiring HttpOnly,
  SameSite cookies, Secure when served over HTTPS, same-origin/CSRF protection
  for changes, and rate limits for authentication attempts. Logout revokes the
  current server session. A password change requires the current password,
  revokes all old sessions, and issues a fresh session for the current browser.
- Protect `/dashboard`, `/account`, and private APIs on the server. Each user
  sees and edits only their account and results; the session determines the
  owner rather than an ID supplied by the browser. Display-name changes persist
  without changing the account's email or saved history.
- Save one completed run at **Game Over** when the player began and finished
  with the same logged-in account. Store a run UUID, round reached, final points,
  total kills, active duration in seconds, and server save time. Guest runs do
  not save. Retrying the same run is idempotent for its owner. Offer a visible
  retry after a failed request, including a lost response after the server saved.
- Show the latest 100 runs in the private dashboard, with total saved runs,
  best round, and best final points calculated across that user's full history.
  Changing accounts must never expose the first account's results.
- Keep the accepted combat, progression, controls, points, ammunition, human
  hands, and weapon animations. Saving results does not resume an unfinished
  run or carry inventory/points/ammunition into **Play again**. Results are
  browser-reported and validated, not an authoritative anti-cheat simulation.

### Storage and HTTP contracts

The local Flask app uses an ignored SQLite database at
`instance/last-post.sqlite3`. The public build uses a Cloudflare Worker and
persistent D1 database, bound as `DB`, with ordered schema migrations. They
share behavior and API shapes but have separate users, sessions, and histories.
No browser-local storage is used as the account database. No runtime database,
password, cookie, or other credential belongs in Git.

| Endpoint | Contract |
| --- | --- |
| `GET /api/session` | Return the requesting session's `user` (or `null`) and a CSRF token; account fields are `id`, `email`, and `display_name`. |
| `POST /api/signup` | Accept exactly `email`, `display_name`, and `password`; create the user and a new session, returning HTTP 201. Reject invalid fields and duplicate normalized email. |
| `POST /api/login` | Accept exactly `email` and `password`; issue a fresh session. Unknown email and wrong password share the same HTTP 401 response. |
| `POST /api/logout` | Accept an empty object; revoke the current session and clear its login cookie. |
| `POST /api/profile` | Require login; accept only `display_name` and update the session owner's name. |
| `POST /api/password` | Require login; accept `current_password` and `new_password`, verify the former, update its hash, revoke old sessions, and rotate the current session. |
| `POST /api/results` | Require login; accept exactly `run_id`, `round`, `points`, `kills`, and `duration_seconds`; assign the owner and save time on the server. Return HTTP 201 for the first save and the existing record with HTTP 200 for an owner's duplicate run UUID. |
| `GET /api/results` | Require login; return only that owner's latest 100 results plus `runs`, `best_round`, and `best_points` summary values. |

Mutation requests use JSON and `X-CSRF-Token`. Reject missing/wrong tokens and
foreign origins before applying changes. Unauthenticated private API requests
return HTTP 401; private page requests redirect to `/login`. Private responses
are not cached. Result values must be integers, excluding booleans: round
1–10,000; points 0–1,000,000,000; kills 0–10,000,000; active seconds 0–604,800.
Reject missing or extra fields, invalid UUIDs, and owner overrides.

### Current source and planned checks

- Local server and storage: [accounts.py](accounts.py), registered only by
  [survival_app.py](survival_app.py). Shared account presentation:
  [templates/accounts.html](templates/accounts.html),
  [accounts.js](static/survival/accounts.js), and
  [accounts.css](static/survival/accounts.css). The native Start page is
  [templates/start.html](templates/start.html).
- Completed-run integration: [results.js](static/survival/results.js),
  [game controller](static/survival/game.js), and
  [game/pause/Game Over template](templates/survival.html).
- Hosted implementation: [Worker routing](hosting/worker.mjs),
  [D1 account API](hosting/accounts.mjs),
  [ordered migrations](drizzle), and
  [retained Site configuration](hosting/hosting.json). The
  [build script](hosting/build.mjs) bundles the actual source and assets into
  ignored `dist/`; it no longer depends on an excluded hosting checkout for
  the account-enabled release. Use Node.js 24, pnpm 11.25.0, the
  [lockfile](pnpm-lock.yaml), `pnpm install --frozen-lockfile`, `pnpm test`,
  and `pnpm build` as documented in [README.md](README.md).
- Run real local HTTP/SQLite cases in
  [tests/test_accounts.py](tests/test_accounts.py) for validation, persistence,
  login/logout, expired/replayed/revoked sessions, CSRF/origin rejection,
  password change, owner isolation, field bounds, and duplicate-save retries.
  Cover both successful and rejected requests using actual password hashes.
- Run the actual account forms and private dashboard in
  [tests/e2e/test_fps_accounts.py](tests/e2e/test_fps_accounts.py), including editing a
  name, rejecting a wrong current password, changing it, logging out/in,
  a real gameplay loss and retried save, and a second user's empty history.
  Retain the full existing FPS and archived RPS checks. Verify hosted adapter
  parity and migrations with Node tests, then exercise the deployed account
  and game paths. Do not infer completed checks from the plan or source links.

### Demonstration and source publication plan

- FPS-011 contains completed version 3 release evidence in addition to the
  earlier version 2 record. A read-only Sites audit confirmed that both
  versions succeeded; version 3 remains the current verified public baseline.
  Its saved version, source commit, and deployment are recorded above.
- The next proposed demonstrated release is **version 4**, adding the account
  feature to that version 3 gameplay/visual baseline. Select it only after full
  checks, diff/source review, hosted verification, and successful publication at
  the existing URL. Record the actual check totals, source identity, saved
  version, deployment identity, and known limits in the final work record.
- The learner explicitly authorized publishing the actual FPS source and tests
  to [LucasBurgo/my-rps](https://github.com/LucasBurgo/my-rps), which previously
  published the RPS foundation. Include the FPS server, templates, browser
  modules, licensed vendor files, account backend, hosting build/migrations,
  lockfile, tests, and documentation. Preserve RPS history and exclude local
  environments, caches, runtime data, generated output, and credentials.
  GitHub publication and Site deployment are separate steps; record their real
  commit/PR/CI and release evidence only when performed.

### Work record

- Implemented the local account API, server-protected pages, private results,
  account forms/settings, and Game Over reporting. The hosted Worker uses the
  same account contract with D1. User identity comes from the server session;
  password hashes and hashed opaque session tokens stay on the server.
- Review found and fixed an unknown-starting-account attribution bug and two
  concurrency bugs around password changes. Conditional database writes now
  reject an in-flight login using an old password and a concurrent password
  change whose proof became stale. Tests reproduce these cases using real
  SQLite requests and controlled write boundaries.
- Complete `.venv/bin/python check.py` passed with Python 3.12.14: Black,
  Pylint, **95 non-browser tests and 145 Chromium tests**, plus **21 Node
  API/build/reporter tests**. The native account journey earns **660 points and
  one kill**, loses a committed save response, retries the same UUID, and sees
  one saved run; a second account sees no history. The later migration-location
  regression case increases the Node total to **22** and passes with the rest
  of that suite. No new learner play observation or test explanation is claimed.
- Published the actual FPS source, tests, account backends, licensed modules,
  and hosting build on `codex/creative-project-accounts`. Initial source commit:
  `cc76a53ce303f6405cf8cf73ddb8f5f833c67d8c`.
  [Draft PR #3](https://github.com/LucasBurgo/my-rps/pull/3) targets `main`;
  [its original CI run](https://github.com/LucasBurgo/my-rps/actions/runs/48793798063)
  and the [push run](https://github.com/LucasBurgo/my-rps/actions/runs/48793732320)
  both succeeded. No merge has been performed.
- Version 4 deployed successfully at the hosting layer but **failed the live
  signup check** with HTTP 503, so it was rejected as the demonstrated release.
  The D1 binding existed without tables: migrations were nested below `hosting/`
  and packaged outside the native helper's discovery location. No user accounts
  or results had been created. Moved the unchanged, unapplied SQL to root
  `drizzle/` and include it under `dist/.openai/drizzle/`; a regression assertion
  now checks both locations. This is a packaging correction; game and account
  rules remain unchanged.
- Rejected version 4 identity: hosting source
  `d03ef9c375f5300c766c98ebb3b3ffa5752480d6`; saved version
  `appgprj_6b13a8d26bdc8191acff542911f752b7~appgver_cbb0f2f6cbf08191bb19a36158514da4`;
  deployment `appgdep_6b1bfd61b0b88191a692d99915e0199c`. Its real guest-browser
  check passed Start, initial M1911 HUD, movement, shooting/reload, Garand wall
  purchase, switching, and pause/resume; that did not establish working signup.
- **Selected demonstrated release: published version 5.** Sites confirmed
  success at the unchanged [public game](https://last-post-survival-lucas.outstandingdisc3.chatgpt.site).
  Hosting source: `15d41ea0a5761f2d8321552294de1f54bc4269cc`; saved version:
  `appgprj_6b13a8d26bdc8191acff542911f752b7~appgver_d5a98415834481918eaed6c5d189c98c`;
  deployment: `appgdep_6b1bff12727c8191ab1daee1ca5a3cb9`. Read-only schema
  inspection confirms the live `DB` binding has users, sessions, results, and
  rate-limit tables. Migration SQL remains unchanged; discovery paths are fixed.
- Live version 5 verification passed actual signup, login/logout, private result
  persistence, a 660-point duplicate-save retry, display-name editing, password
  change, revocation of an older session, rejected old-password login, foreign
  origin rejection, malformed-owner rejection, and isolation between two users.
  Real Chromium forms passed signup/dashboard, settings, logout/login, a seeded
  private 660-point history, and the anonymous dashboard guard without JavaScript
  errors. Inspected the actual rendered dashboard and Game Over save status.
- A separate real signed-in Chromium run started through the native Start
  button, lost through the actual two-hit rule, saved automatically, and showed
  exactly one private dashboard row. Its round 1, 500 points, zero kills, and
  active seconds match the actual game state. This hosted journey is separate
  from the local native 660-point/one-kill journey and the API-seeded history.
- Corrected implementation source:
  `fb77b4cc297d34768a74f885e06e9fa3949e4cf8`; provenance-record commit:
  `ebd2e34bce81ec6e649a0f13cbcc5e46b0a10a85`.
  [The version 5 PR CI run](https://github.com/LucasBurgo/my-rps/actions/runs/48795330624)
  succeeded with the complete configured check, including **95 Python
  non-browser, 145 Chromium, and 22 Node tests (262 total)**. Later record-only
  Markdown updates do not change that tested implementation. The pinned
  demonstration tag is `last-post-v5`; [RELEASE.json](RELEASE.json) connects
  the public build to its GitHub source. No merge was performed.
- Final source review found no remaining material defects. Project-source
  whitespace checks passed. Vendored Three.js files remain byte-identical to
  0.180.0 upstream; its original whitespace is preserved. Runtime databases,
  test accounts, credentials, generated builds, and local preview artifacts are
  excluded from Git. The generated Worker includes the bundled password
  library's complete MIT notice.
