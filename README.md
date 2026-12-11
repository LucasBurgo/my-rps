# Last Post: standalone FPS prototype

**Play or share the public game:**
[Last Post](https://last-post-survival-lucas.outstandingdisc3.chatgpt.site).
It runs independently of this laptop; visitors need a desktop browser with
WebGL 2 and keyboard/mouse, with no PowerShell or Python setup. The hosted
edition is a published snapshot; future local changes need another build and
publication to appear at that same link.

**Demonstrated release: published version 5**, with signup, login/logout,
private saved results, display-name editing, and password changes. It preserves
the verified version 3 game and hand/weapon polish. Version 4 was rejected by
the live signup check; version 5 corrects migration packaging and passes the
live account and gameplay checks.

Use the [version 5 source and tests](https://github.com/LucasBurgo/my-rps/tree/last-post-v5)
for the demonstration. [RELEASE.json](RELEASE.json) pins the implementation
source; [SPEC.md](SPEC.md#accounts-001-private-accounts-and-saved-fps-results)
records checks, CI, and the exact saved Site version/deployment. The FPS source
is also available in [draft PR #3](https://github.com/LucasBurgo/my-rps/pull/3);
the archived RPS foundation remains on `main` until that PR is merged.

The default launcher now opens **Last Post**, its own game with a start screen.
On this Windows laptop, double-click **Play Last Post** on the desktop. It starts
the local server in the background when needed and opens the game in your normal
browser. Use **Stop Last Post** to stop a server started by the shortcut. These
shortcuts work after signing in again; no PowerShell window or typed command is
needed. They do not automatically open the game when Windows starts.

The same shortcuts are also in this project folder. Their source is
[create_game_shortcuts.ps1](create_game_shortcuts.ps1); rerun it if this project
is moved. Startup logs and server ownership records stay inside ignored `.venv/`.
An already running server is reused, and a manually started server is stopped
only from its original terminal with Ctrl+C.

In the existing WSL class terminal, from this folder, run:

```sh
.venv/bin/python run.py
```

Open the printed address. The first page keeps **Start** in the center, with
links to log in, create an account, or open your dashboard. Start is
a normal HTML button; it opens `/play` before any 3D graphics or game scripts load.
Use the printed `http://127.0.0.1:...` address. Opening a file in `templates/`
through a `file://` address bypasses the Python server and cannot run the game.
The room then opens automatically. WASD moves at 4.5 metres per second and Escape pauses. Click the room
once to capture the mouse; that first click does not shoot. Then left-click fires,
**R** reloads, **E** interacts with a nearby wall gun or window, and **2** switches carried weapons.
An empty clip automatically reloads when reserve ammo remains; held Sten fire
continues after the reload.
If capture is unavailable, hold left mouse and drag to look, and use **Space** to
fire.

Start with an **M1911 pistol, 8 / 32 ammo, and 500 points**, shown on the left.
The bottom-right counter shows the held gun's **loaded / reserve** ammo.
The north wall has a **Sten on the left and M1 Garand on the right**;
either costs **500 points**. Carry up to two weapons; buying with both slots occupied
replaces the equipped gun. Returning to a carried wall gun offers an ammo refill
at half its original price (**250 points for either wall gun**), without replacing a slot.
Near the window, **E** restores one missing board per press.

Round one has five zombies, including two that rise from the floor inside.
Others remove window boards, climb in, and chase you. Every cleared wave starts
a five-second break before the next, larger and tougher wave. Points and ammo
carry between rounds. Bottom-left shows the round as **Round 1**, **Round 2**,
and so on. The gameplay HUD keeps the point total, numeric hit rewards, gun name,
ammo, and two carried-weapon indicators. Controls are in the pause menu; purchase
and repair prompts appear only when nearby. In round one, M1911 body shots take
five hits, Garand takes two, and Sten takes four. All three kill with one headshot
in round one, then need more headshots as
zombie health increases. Nonlethal hits give **10 points** and kills give
**150 points**. One received hit heals after **three seconds without another hit**.
Two strikes before recovery cause **Game Over**;
**Play again** starts fresh. Pause freezes the encounter, including round breaks.

The original weapon models use separate clips, magazines, and moving actions.
M1911 and Sten reloads carry the old magazine below the screen and bring a
replacement back up. The pistol's slide stays open when empty, and its support
hand returns to a two-handed grip after loading.
The Garand reload uses the right hand to load its clip while the left supports
the rifle. The Sten uses a palm-down side-magazine hold guided by recorded
Call of Duty WWII footage. The pistol raises and cants during loading, with a
seating gesture before its support hand returns. Continuous articulated fingers
and blended poses make the grips and loading motions more coherent. These are
original simplified game animations informed by footage and period references.

Stop an existing game server with Ctrl+C in its original terminal before
restarting it, and preserve any `PORT` value you chose. Saved files remain.
If the port belongs to another program, use `PORT=5051 .venv/bin/python run.py`
instead of stopping that program. `--plain` disables saved-file refresh.

The original RPS lab is archived below. Its separate launcher is
`.venv/bin/python run_rps.py`; it has no page or API in the FPS application.
The shared full check command remains `.venv/bin/python check.py`.

## Accounts and saved runs

Choose **Create account** to register with an email, a display name of 2–32
characters, and a password of 12–128 characters. You can also choose **Start**
and play as a guest. Logging in is optional for gameplay and required to save
completed runs. Guest runs are not saved.

When a run reaches **Game Over**, the game submits its round, final points,
kills, and active play time to the logged-in player's account. A failed save
offers **Retry saving result**; retrying the same run does not create another
entry. Remain logged in to the same account throughout the run. Logging in
after a guest run does not save it retroactively.

The private **Dashboard** shows the latest 100 saved runs, total runs, best
round, and best final points. **Account** lets you edit your display name and
change your password using your current password. A password change revokes
older login sessions and keeps the current browser signed in with a new
session. **Log out** revokes that browser's session on the server.

The local Flask application stores accounts and results in
`instance/last-post.sqlite3`, which Git ignores. It creates that database when
needed; keep the file to preserve local accounts. The account-enabled hosted
build uses a Cloudflare Worker and persistent **D1** database on the server. Local and public
accounts are separate; moving source code does not transfer users or results.
Passwords are stored as salted hashes, and private requests are authorized
against server-held sessions.

Saved runs are browser-reported prototype results. The server validates their
fields and assigns ownership from the session, but this is not a cheat-proof
leaderboard. Saved results do not restore an unfinished game, weapon inventory,
points, or ammunition; **Play again** begins a fresh run.

Account behavior and HTTP contracts are specified in
[ACCOUNTS-001](SPEC.md#accounts-001-private-accounts-and-saved-fps-results).
The implementation is in [accounts.py](accounts.py),
[account pages](templates/accounts.html),
[account controls](static/survival/accounts.js), and the
[Game Over reporter](static/survival/results.js). The local request and browser
checks are [test_accounts.py](tests/test_accounts.py) and
[the account journeys](tests/e2e/test_fps_accounts.py).

## Reproduce the hosted build

The repository contains the actual FPS modules, original models, vendored
Three.js license, account backend, and tests. The RPS application remains a
separate archived launcher. A GitHub source publication is separate from a
successful public game deployment.

The local Python game uses the existing **Python 3.12.x** environment. To install
its pinned dependencies. The complete check also needs the Node dependencies
installed by the next step:

```sh
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m playwright install chromium
```

Use **Node.js 24** and **pnpm 11.25.0** for the hosted server build. After those
tools are available, run from this repository:

```sh
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm test
pnpm build
.venv/bin/python check.py
```

[package.json](package.json) pins the package manager and build dependencies.
[hosting/build.mjs](hosting/build.mjs) renders the same game/account templates,
embeds the game assets, and bundles [the Worker](hosting/worker.mjs) and
[hosted account API](hosting/accounts.mjs). Output is regenerated in ignored
`dist/`: `server/index.js`, `.openai/hosting.json`, and ordered database
migrations under `.openai/drizzle/`, copied from root [drizzle](drizzle). The manifest retains
the existing Site ID and binds its persistent D1 database as `DB`.

To preview the exact packaged server locally after building, run `pnpm preview`
and open its printed address. It uses a separate ignored database at
`instance/host-preview.sqlite3`. Set `PORT` to another free port if 5173 is busy;
do not stop another program to free it. This preview does not publish or edit
the public database.

Building writes local output only. A release also needs the full checks,
source review, deployed account/gameplay verification, and recorded source,
saved-version, and deployment identities. See [SPEC.md](SPEC.md) for the
verified history and agreed release plan.

---

# Original RPS lab: Build a game you can trust—with AI

This is a **self-paced, guided first lab**. Make one round of Rock, Paper, Scissors work, then show why you trust the result. You will agree on a short spec, guide an AI coding agent, use automatic checks, and review its work.

Start with **your GitHub copy → SSH clone → local AI project**. The steps below use **ChatGPT desktop in Codex mode**, terminal Git, and a browser. **VS Code is optional.** This path needs no API key, separate Codex CLI, or classroom demonstration.

**Try → Decide → Build → Check → Keep.** If you stop, return to this README at the last checkpoint you completed. [Visual overview](https://kaw393939.github.io/218_spec/).

**Work through it as a conversation.** The agent will pause for your prediction, an explanation of one test, and something you saw while playing. A sentence is enough; “I'm not sure” is useful too. Ask for a hint or example whenever you need one. Follow its questions and use the steps below to keep your place; the sample prompts are there when you need a nudge.

## 1. Try the starter

**First, get the repo into your AI project.** Use your existing class SSH setup in macOS Terminal or Ubuntu/WSL on Windows. The agent will help check Python and prepare the app after you open the folder.

Sign in to GitHub. On [the starter](https://github.com/kaw393939/is218-rps-starter), choose **Use this template → Create a new repository**. Use your account, name it `my-rps`, choose **Public**, leave **Include all branches** off, and leave the optional Copilot prompt blank. Wait until your new repository shows its README/files before cloning. Already made your copy? Open it and skip creating another.

Open your class terminal in your existing projects folder. If your clone is already there, `cd` into it instead of cloning again. Replace `YOUR-USERNAME` below. If you chose another repository name, replace `my-rps` too. **Run one command at a time; stop if one fails.** `pwd` must end in your repository's folder name, and both lines from `git remote -v` must identify **your copy** using `git@github.com:`.

```sh
git clone git@github.com:YOUR-USERNAME/my-rps.git
cd my-rps
pwd
git remote -v
```

In **ChatGPT desktop**, select **Codex** from the ChatGPT dropdown. Open this cloned folder as a **local project** with **⌘O on Mac / Ctrl+O on Windows**. Start a chat in that project, choose **Work in → This computer**, and leave **Worktree** off. On Windows, first follow the [one-time WSL app setup](https://kaw393939.github.io/218_spec/setup.html#windows-wsl).

Ask:

> Read README.md, AGENTS.md, and SPEC.md. Guide me through this lab one small step at a time. Explain briefly, then give me one action or question and wait for my reply. Ask me to predict and explain as we go; help if I'm unsure. Start by confirming this folder and helping me run the unfinished game. Do not implement the rules, commit, or push yet.

**Connection checkpoint:** the agent reports the full clone path and your SSH remote, then explains the task from its files. It should not need you to upload or paste them. [Using another coding agent?](https://kaw393939.github.io/218_spec/setup.html#another-coding-agent)

Let it verify **Python 3.12.x**, prepare `.venv`, install the pinned requirements and Chromium, and run `.venv/bin/python check.py`. Ask it to explain errors and the smallest fix; [Python help](https://kaw393939.github.io/218_spec/setup.html#python-version) covers the class setup. Expect **PASS** at each check and **STARTER BASELINE ONLY**: the missing game rules are not verified yet.

When ready, use your original **class terminal**, still in the clone, to start the game:

```sh
.venv/bin/python run_rps.py
```

Open the printed address, usually **http://127.0.0.1:5050**. If port 5050 is busy, leave other programs running and use `PORT=5051 .venv/bin/python run_rps.py`, then open its printed address instead. Click a move: expect both choices and **“Starter: game rules not built yet.”** A missing winner is the task, not a failed setup. Leave this terminal running the game. You will open the AI project's separate terminal for checks and Git in Step 2.

This is the recommended **local development mode**. Once you **save** a Python, HTML template, CSS, or JavaScript change, the open browser automatically returns to the starting page with that change. Python saves restart the server; the browser waits for it to return. If a Python error stops the server, fix the error shown in the terminal and run the same start command again. The displayed round clears instead of resubmitting your last move. Saved files remain on disk; there is no saved game history. Stop the server with **Ctrl+C** in this terminal.

Optional manual preview: stop the server, run `.venv/bin/python run_rps.py --plain`, and open the printed address again. Reuse your `PORT=5051` prefix if needed. This mode does not restart or refresh automatically: after Python or template edits, restart it and reopen its address; after CSS/JavaScript edits, refresh manually. Checks use their own servers, so run `.venv/bin/python check.py` in the other terminal. GitHub Pages hosts the instructions; your Python game runs locally.

**Checkpoint:** your agent is connected to the clone, the starter checks pass, and you can see the game's unfinished notice. Stuck? [Setup help](https://kaw393939.github.io/218_spec/setup.html).

Tell the agent what you see. It will ask what the passing starter checks verified; talk that through before planning the missing rules.

**Returning later?** Check your game terminal first. If the server is still running, use its printed address. Otherwise `cd` to this existing clone and run `.venv/bin/python run_rps.py`, reusing your `PORT` prefix if you chose another port. Reopen the same project/chat and continue at your last checkpoint; do not clone or install again.

## 2. Decide with your coding agent

Continue in this same project chat. The agent will guide the discussion; if you need a nudge, say:

> The starter is running. Help me plan RPS-001. Ask me to predict one round before you explain it. Wait for my answer, then help me agree on a short plan and checks. Do not edit yet. Keep scoring for later.

Give your prediction and why. Check it against the [nine-matchup table](SPEC.md#expected-results), and ask for help if they differ. Discuss a valid losing round and an input the server should reject. A valid loss is a **positive** case; missing or unsupported input is a **negative** case. The agent can explain this using the game. [Short introduction to the checks](https://kaw393939.github.io/218_spec/checks.html).

When the plan makes sense to you, ask the agent to save it under **Agreed plan** in `SPEC.md`, preserving the expected results. Keep the app unchanged for now.

Open **New tab → Terminal** in ChatGPT desktop. This terminal should be in your cloned folder. Keep using it for checks and Git:

```sh
pwd
cat SPEC.md
```

Confirm the path and saved plan. Setup and the baseline checks were completed in Step 1; keep using this same clone.

In **your GitHub repository → Issues → New issue**, create **“RPS-001: Play a round”**. Describe the scope and checks you agreed on; you can ask the agent for a short draft. Review before posting. Give its URL to the agent and ask it to put that link in **SPEC.md → Work record**.

**Checkpoint:** `SPEC.md` contains your agreed plan and issue link. No transfer between AI apps or manual code copying is needed.

## 3. Build and let AI check first

In the app's terminal:

```sh
git status --short --branch
git switch -c rps-001
```

Before switching, expect the `main` branch and your intended `M SPEC.md` edit. That uncommitted plan carries onto the new `rps-001` branch. If the branch exists, use `git switch rps-001`.

In the **same AI chat**, tell the agent you are ready to build. For example:

> Check our saved plan against the code, then build RPS-001 and its agreed tests. Run .venv/bin/python check.py and review the diff without weakening checks. Show me one actual test for my predicted matchup and ask what it checks. Wait for my answer. Do not commit or push.

Review file/command approval requests. The prepared checks use **Black** for formatting, **Pylint** for Python analysis, and **pytest** for behavior, including a small real-browser journey. The agent should add nine rule cases, a real request/result check, and a browser round with replay—not repeat every case through the browser.

**Checkpoint:** AI reports actual commands/results and shows you one new test. Explain what mistake it could catch; ask for a hint if needed. Passing unchanged starter tests alone is not enough.

## 4. Check and give feedback

Open the server's printed address again, then choose a move. Play several rounds. Do both choices and the result make sense? Can you play again? Try Tab and Enter too; in Safari, use Option+Tab if Tab skips buttons.

In the app's terminal:

```sh
.venv/bin/python check.py
git status --short
git diff
cat tests/test_game.py
cat tests/e2e/test_round.py
```

Press `q` if Git opens a scrolling view. `??` means a new, untracked file: `git diff` does not show it yet, so inspect the two test files above too. Find the assertion for your predicted matchup and compare it with the spec; check that the browser test plays again using real rules. You can open files in the app with **⌘P / Ctrl+P**, or optionally inspect them in VS Code.

Tell the agent about one round: your move, the computer's move, and why the result makes sense. For a mismatch, describe the action, expected result, and observed result; ask for a focused fix and retest. [Worked failure example](https://kaw393939.github.io/218_spec/checks.html#when-a-check-fails) shows how.

During fixes, `.venv/bin/python check.py --fast` skips the browser. Use the full command before review and the PR. For formatting, `.venv/bin/python -m black *.py tests` applies the shared style; inspect its edits. Do not remove meaningful assertions or disable checks just to pass.

Ask the agent to replace starter status in **SPEC.md → Work record** with actual checks, your browser observations, and real code/test links. Preserve the plan and issue. Do not record checks nobody performed.

**Checkpoint:** you can connect one requirement to its code and a meaningful test. You have tried the result yourself.

## 5. Keep the reviewed change

Expect `game.py`, `tests/test_game.py`, `tests/e2e/test_round.py`, and `SPEC.md`. Ask about other changed files before keeping them.

```sh
git add game.py tests/test_game.py tests/e2e/test_round.py SPEC.md
git diff --cached
git commit -m "RPS-001: play a round"
git push -u origin rps-001
```

In **your GitHub repository → Pull requests → New pull request**, use base `main` and compare `rps-001`. Describe the result and actual checks; add **`Closes #N`** with your issue number. In **Files changed**, verify the added tests use real rules rather than just the supplied stubs. Have the agent add the actual PR and CI run links to `SPEC.md` and push that record update. Wait for **Python checks** on the latest commit to pass, then merge when it matches the spec.

**Done:** the game works locally, the PR is merged, its issue is closed, and the spec links to code and actual checks. Return to the **class terminal running the game** and stop it with Ctrl+C. No website deployment or extra reflection document is required.

**Next, with less guidance:** [choose another small feature](NEXT.md). Try first-to-two scoring, explain why a move won, or personalize the game. Choose one, write your own short request and test plan, and use a separate issue/PR.
