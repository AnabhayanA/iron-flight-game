# Iron Flight — Review 1 project plan
Updated November 29, 2026. This is a proposed plan, not a claim of completed implementation.

## Scope and audience
Compare a fitness tracker (simpler CRUD, low graphics cost, workout history) with Iron Flight (interactive 3D mission, higher performance risk, mission history). Choose Iron Flight because the existing prototype reduces startup work and demonstrates interactive programming. Audience: casual browser gamers, including keyboard and phone users. MVP: one short training mission, not a massive city, multiplayer, cinematic campaign or additional armor suits.

## Stories in build order
Owner for all: repository owner. Reviewer for all: real classmate, assignment pending.
| Story | Expected result / acceptance | Prerequisite |
|---|---|---|
| Register and sign in | Valid credentials create a session; invalid credentials fail | Database schema |
| Play a training mission | Player moves, flies and completes one objective | Account access, existing prototype |
| Save mission result | Valid result stored once for signed-in player | Mission completion |
| View private history | Only own records appear | Saved result |
| Update account | Valid display name persists; invalid name rejected | Account access |

## Architecture and tools
Current: index.html provides HUD, controls and game entry; game.js handles browser gameplay; server.mjs serves allowlisted static files; package.json pins Three.js and defines start/check commands; Blender exports GLB armor. No authentication or database was found in server.mjs.
Proposed:
```mermaid
flowchart TD
 A[Browser HUD and Three.js game] --> B[Node HTTP API]
 B --> C[Authentication service]
 B --> D[Mission service]
 B --> E[Account service]
 C --> F[SQLite repository]
 D --> F
 E --> F
```
Users(id, email unique, password_hash, display_name); Missions(id, user_id foreign key, score, created_at, completion_token unique). One user has many missions.
Keep Node/Three.js rather than switching to Flask to avoid rewriting the prototype. SQLite is inexpensive and simple for one server; PostgreSQL is preferable for multiple instances but adds setup. GitHub Pages can publish static research, not run Node; a Node host with persistent disk or managed database is needed for the app. Local development is free; hosting cost and provider remain to be verified. Use separate route, auth, mission and repository modules; single responsibility and dependency inversion via injected repository. Strategy objects for multiple movement modes may help extension, but simple conditionals are preferred for the first mission until complexity warrants a pattern.

## Privacy and persistence
Hash passwords with scrypt and unique salts; use unpredictable server-side sessions and HttpOnly, Secure (HTTPS), SameSite cookies; rotate session on login, expire on logout. Validate inputs, use parameterized SQL and CSRF protection on writes. Derive user ID from session, never client input; filter all records by owner. Keep secrets outside Git and avoid logging credentials. Store database on persistent disk, back up and test restart. Use server-issued one-time mission tokens and server-validated objective events; reject replay and impossible scores. Client events are not proof of honest gameplay; no competitive leaderboard in MVP.

## Research plan
Question: can a short third-person ground-to-flight mission be understandable and usable on keyboard and phone? Audience: casual players. Test camera transition and touch controls with a small prototype. Existing README documents keyboard controls; index.html exposes HUD and a mouse capture entry button. Observation from repository inspection on November 29: phone touch controls are not documented in the entry page. Assumption: a compact touch layout can support one mission; verify with a real phone. Candidate primary sources for owner to open and verify: Three.js GLTFLoader documentation https://threejs.org/docs/#examples/en/loaders/GLTFLoader ; MDN Pointer Lock API https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API ; W3C WCAG 2.2 (Recommendation October 5, 2023) https://www.w3.org/TR/WCAG22/ . These external sources have not been independently opened in this review. Record actual access dates, observations and decisions before claiming verification. AI suggested touch controls, server-side record ownership and modular services; verify against docs and tests. No audio used. Career research: https://anabhayana.github.io/is218-career-research/#research . Publish this research and add reciprocal link from career site.

## Checks
Existing commands: npm ci; npm run check; npm start. Not executed in this review.
Planned unit tests using node:test (node --test): valid score 50, reject -1, noninteger and over 100; accept boundaries 0 and 100; reject empty display name and accept 1–40 characters. Integration: temporary SQLite database; create Alice and Bob; Alice saves score 50, Bob cannot read or change Alice's record; unauthenticated writes return 401; replay rejected; reopen DB and confirm persistence. E2E with Playwright (planned dependency, npx playwright test): register, login, complete mission, save, history, update account, logout; invalid login; keyboard-only navigation and visible focus; phone viewport 390x844 and real touch test. No real personal data in fixtures.
Local: npm run check, then planned node --test and Playwright after implementation. CI on pushes/PRs: npm ci, npm run check, planned lint and unit/integration tests, browser tests after setup. ESLint for static analysis and Prettier for formatting (planned); fix failures before merge and rerun. Measure median frame rate over a 60-second mission using browser performance instrumentation; target at least 30 FPS on a documented test device. Record device and results, not assumed passes.

## Peer review
Ask a real classmate to open a source or try a story. Record feedback in GitHub issue, respond with act/investigate/defer/decline and rationale, link accepted changes and checks, request retest before closure. Start with one working mission and use feedback to prioritize next work.
