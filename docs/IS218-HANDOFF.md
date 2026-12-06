# IS218 integrated build and handoff

Use Python 3.13 and Node 22, as configured in CI. Clone the [game repository](https://github.com/AnabhayanA/iron-flight-game) and follow the [Flask setup and demo-account guide](FINAL-DEMO.md#start-and-seed-the-demo). SQLite initializes at the configured path on startup. Use a dedicated demo database, keep generated passwords private, and set a stable server secret and secure cookies if hosting over HTTPS. The public Pages deployment serves guest gameplay. Account and private result demonstrations require Flask.

## Verification on December 5

| Required check | Expected and observed |
| --- | --- |
| Wrong password | Sign-in returned 401, issued no player cookie, and left the campaign endpoint unauthorized. |
| Second user | Direct flight reads and saves returned 404. Other pilots received no private campaign progress and could not advance a foreign run. |
| Expired session | A retained cookie with an expired database session redirected history to sign-in. Protected reads and writes returned 401, even with a valid CSRF token. No result was saved. |
| Repeated save | Replaying a modified request returned the original result. The test verified one saved row. |

The [Flask integration tests](../tests/test_players.py) also cover account changes, session revocation, database reopen and private history. Run `python -m pytest -q`, `node --test tests/*.test.mjs`, `npm run check`, and `python tools/build_pages.py`. This checkpoint passed 24 Python and 14 JavaScript tests, syntax and the Pages build. [Public baseline CI](https://github.com/AnabhayanA/iron-flight-game/actions/runs/47471209965) passed at 0d3bcea. The expanded workflow has only run locally through its constituent commands.

Keyboard controls use WASD or arrows to move, I/K to tilt, J/L to orbit, F to take off or land, Space to jump or climb, C to descend, X to lock and G to block. Tab and Enter navigate menus. In the desktop browser, Enter started New Story, F entered flight and Esc paused. The movement objective remained incomplete in that keyboard-only check. Camera motion, small-screen readability, touch emulation and physical-phone play remain unverified.

## Draft retest comments

All four issues remain open. The three classmate issues have no public retest comments as of December 5.

- [#3, partially resolved](https://github.com/AnabhayanA/iron-flight-game/issues/3). “Please try starting New Story with Tab and Enter, then use J/L and I/K to turn and tilt. Can you finish the first objective using only the keyboard? Keyboard menu entry and takeoff worked in our local smoke test. Touch support and physical-phone testing are pending.”
- [#4, partially resolved](https://github.com/AnabhayanA/iron-flight-game/issues/4). “Please try New Story and record the first objective where enemies can damage you. The early movement, flight and landing gates already precede hostile activation in 0d3bcea, with automated gate coverage. The stationary target, gradual enemy introduction and directional indicator remain open.”
- [#5, partially resolved](https://github.com/AnabhayanA/iron-flight-game/issues/5). “Please shrink your browser and try New Story. Is the objective readable, and can you find the landing ring? Full controls are in the pause panel and contextual hints stay in gameplay. A separate practice-area introduction and small-viewport verification remain pending.”
- [#1, unresolved](https://github.com/AnabhayanA/iron-flight-game/issues/1). The planning review request remains open with no reviewer reply.

## Demo checklist and presentation outline

1. Sign in as Pilot A. Complete a Flight Trial and choose Save Result.
2. Sign out, sign back in and find the same time and score in private history. Change the display name.
3. Sign in as Pilot B and show that Pilot A’s result is absent.
4. Show issue #3 and the new keyboard control instructions. Label peer retest pending.
5. Trace the run ID from the browser to the protected Flask endpoint, server validation, owner-scoped SQLite row and private history.
6. Explain why the game shares the chase camera across keyboard and pointer inputs. Cite the browser smoke test and distinguish the inputs still awaiting real-device checks.

Suggested slides cover the creative project goal, live account-to-gameplay demonstration, classmate feedback and follow-up, architecture and AI-assisted verification, then the separate career research portfolio and limitations.
