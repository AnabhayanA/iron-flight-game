# IS218 Final Demo · Iron Flight

Review 4 is due **December 6, 2026 at 11:59 p.m. Eastern**. The final presentation is due **December 10, 2026**.

## Requirements audit

| Requirement | Before this pass | Current evidence |
| --- | --- | --- |
| Registration, sign-in, sign-out | Missing | Flask forms, scrypt hashes, revocable server sessions |
| Useful gameplay action | Midtown traversal and suit attacks existed | Repeatable Midtown Flight Check with a time, score, and completion status |
| Persistent saved results and private history | Missing | SQLite results, personal bests, dates, and owner-scoped history |
| Account maintenance and user isolation | Missing | Edit display name and email, change password, cross-account access tests |
| Startup experience | Midtown canvas and pause menu existed. Unified menu and loading progress were incomplete | Asset-backed loading with retry, one Midtown menu, and in-place mode switching |
| Meaningful tests | Route, asset, and signal tests existed. No account or result coverage | [Flask integration tests](../tests/test_players.py) and [flight tests](../tests/flight-check.test.mjs) |
| Peer evidence | Feedback in GitHub issues. No retest comments found | Evidence and retest requests below |

## Start and seed the demo

From the repository root in PowerShell:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:IRON_FLIGHT_DATABASE = Join-Path (Get-Location) 'instance/final-demo.sqlite3'
$env:IRON_FLIGHT_DEMO = '1'
.\.venv\Scripts\python.exe -m flask --app app demo-accounts
Remove-Item Env:IRON_FLIGHT_DEMO
.\.venv\Scripts\python.exe -m flask --app app run --port 5002
```

Open [the local game](http://127.0.0.1:5002/). Save the two generated passwords privately for `pilot-a@example.test` and `pilot-b@example.test`. On an existing demo database, use `demo-accounts --reset-passwords` while the development flag is enabled to generate fresh passwords and revoke existing demo sessions. The command preserves saved flights. Run Flask with the same database path used for seeding.

## Live demonstration

1. Sign in as Pilot A. Select **Flight Trials**.
2. Press **F**, then hold **Space** until the objective changes. Release Space, press **F** again, and land inside the ring. Avoid horizontal movement for an easy first run.
3. Show the mission name, status, score, and time. Select **Save Result**, then open **Player History**.
4. Return to the main menu, open **My Account**, and sign out. Sign back in as A and find the same flight and personal best. Change A’s display name in **My Account**.
5. Sign out and sign in as B. A’s result is absent from B’s history. During the presentation, use the integration test to demonstrate that a direct request for A’s result also returns 404 for B.

## Optional suit progression demonstration

After saving a first Flight Check, open **Suits → Finish → Silver Prototype → Equip** from the main or pause menu. Resume Midtown, then sign out and back in to verify the finish is restored. A second account starts with Classic Red and Gold and has to earn its own finishes.

The [armor catalog](../app/static/armor-catalog.json) defines the nine finishes. Classic is included and one additional finish unlocks at each saved-flight milestone from one through eight. Saved flights are the database ledger for unlocks and achievements. The server validates an equip request using the current session and stores the loadout separately. The preview borrows Midtown’s renderer and V004 geometry. It disposes its private materials and skeletons when closed.

The remaining eight Marks are marked Coming Soon. The preview loader accepts an asset path for future distinct GLBs. New playable geometry will need compatible rig, attachment, and animation verification before it can be equipped.

## Architecture and security

- [Flask routes and SQLite](../app/players.py) handle account forms, session lookup, run creation, result validation, and history. Flask serves the HTML and existing assets. [The Midtown runtime](../app/static/js/city-flight.js) owns one scene, V004 controller, and camera. Its render and simulation loop stops while menus are open.
- Selecting Flight Check requests a server-issued run bound to the signed-in player. [The activity controller](../app/static/js/flight-check.js) checks climb, landing location, and grounded state. **Save Result** sends the run ID and elapsed time. The server checks ownership, requires a plausible time relative to run creation, calculates the score, and writes one result. The dashboard selects saved rows using the session-derived player ID.
- Werkzeug scrypt hashes passwords with salts. The browser holds an opaque, HttpOnly, SameSite cookie. SQLite stores its hash and expiry. Sign-out deletes the session. Changing the password revokes existing sessions. State-changing forms and APIs require CSRF tokens. Set `IRON_FLIGHT_HTTPS=1` and a stable `IRON_FLIGHT_SECRET_KEY` outside source control for HTTPS deployment.
- A browser can forge gameplay events and elapsed times within the server’s accepted bounds. This is private practice history. The app has no competitive leaderboard. Unauthenticated runs can be played, but saving requires signing in before the run starts.

## Design decisions to explain

- A vertical flight check demonstrates takeoff, hover, landing, and persistence in about half a minute in the browser test without asking a new player to aim or navigate traffic.
- The startup screen tracks real loading milestones and GLB transfer progress where byte totals are available. The CSS reactor is independent of V004’s lighting.
- Midtown is the public game world. Free Roam, Flight Trials, and Combat Training share it. Flight Trials currently offers the vertical climb-and-land check. Combat Training is suit practice with no enemies. Story menu entries stay disabled pending a playable chapter. Earlier gameplay code and evidence remain in the repository.

## V3 sprint verification

On the isolated local Flask demo, Pilot A completed Flight Trials and saved **660 points in 34.06 seconds**. The account display-name update and saved record survived restarting Flask and signing back in. Signing out redirected the private history page to Sign In. Pilot B saw an empty history. The integration suite separately probes the owner-only result API, invalid time submissions, duplicate saves, CSRF, password hashing, and database reopening.

Short Intel UHD browser samples reported **25 FPS walking** at 1280 × 720, **26 FPS during suit practice** at 1177 × 662, and **28 FPS in flight** at 1075 × 604. Adaptive resolution changed between samples, so these are descriptive readings rather than a controlled performance comparison. No enemy-combat performance measurement exists for this checkpoint.

## Verified checks

| Check | Result |
| --- | --- |
| `.\.venv\Scripts\python.exe -m pytest -q` | 20 passed. Includes hashed passwords, CSRF, duplicate accounts, protected routes, private ownership, result replay, database reopen, and password change. |
| `node --test tests/*.test.mjs` | 5 passed. Covers Flight Check conditions and expiry, armor palette restoration, and Midtown signals. |
| `npm --prefix iron-flight-game run check`, `node --check` for app scripts, Python `compileall`, and `git diff --check` | Syntax and whitespace checks. The repository has no configured full lint task. |
| Chromium loading recovery | Blocking the Midtown GLB exposed Retry. Restoring the asset and clicking Retry reached the menu at 100%. |
| Chromium browser demo, 480 × 320 software-rendered viewport | Loading reached 100%. Mode switches made zero extra GLB requests. A completed and saved a 796-point, 20.43-second run, signed out, signed in, found it, and updated the account. B’s history was empty. |

AI assisted with implementation and test automation. Verification used test output and an actual browser run. Review the route decorators and SQLite queries, then repeat the live sequence before submission. The browser check did not measure coverage or stand in for a classmate retest.

## Genuine peer feedback and retest

| Evidence | Response and verification | Peer retest |
| --- | --- | --- |
| [Issue #3 · Keyboard camera and phone controls](https://github.com/AnabhayanA/iron-flight-game/issues/3) | Added J/L camera orbit and a Controls panel in [the Midtown runtime](../app/static/js/city-flight.js). Touch play remains open. | Ask the reviewer to finish one Flight Check with the keyboard. Record whether they needed the mouse and note the device. |
| [Issue #4 · Safe time to learn](https://github.com/AnabhayanA/iron-flight-game/issues/4) | Free Roam, Suit Training, and Flight Check provide safe practice. [Flight tests](../tests/flight-check.test.mjs) verify the objective and landing. | Ask the reviewer to enter training, take off, land, and report whether they could practice without interruption. |
| [Issue #5 · HUD and landmarks](https://github.com/AnabhayanA/iron-flight-game/issues/5) | Moved the long key list to Controls and added one clear landing marker in [the Midtown UI](../app/templates/city.html). Orientation now happens in Midtown. | Ask the reviewer to try the objective at a small viewport and report whether they can see the ring and find Controls. |

The GitHub issues contain the feedback above. Their comment threads and [the original feedback request](https://github.com/AnabhayanA/iron-flight-game/issues/1) showed no posted retest. Ask the same reviewer to comment on their issue with what they tried, their device, actual outcome, and any remaining problem. Keep the issues open until that evidence exists.

## Known limitations and Review 4 links

- Account and result features require Flask with a persistent SQLite file. The GitHub Pages build is a guest gameplay preview. No password recovery, email verification, or touch control flow is included.
- [Repository](https://github.com/AnabhayanA/iron-flight-game) · [Final demo guide](FINAL-DEMO.md) · [Backend tests](../tests/test_players.py) · [Flight tests](../tests/flight-check.test.mjs)
- The course submission URL, a hosted Flask demo URL, and reviewer retest links were unavailable. Submit the repository and verified demo evidence in the course portal, and add the feedback comment permalinks after the reviewers respond.
