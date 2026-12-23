# Crazy 8's launch roadmap

Updated 2026-12-22 for a public launch. Based on an audit of `origin/dev` at `9e795581`, `origin/main` at `cbe6b538`, and a read-only look at Railway production. "Reproduced" means I triggered it on a local server running `dev`.

## What launch means here

**A stranger lands on crazy8s.me on their phone, is in a game within a minute without signing up, learns as they play, and finishes without the game freezing, cheating or harassment. If they like it, they can make an account that keeps their stats.**

That requires four things a friends-only launch would not:

1. **Someone to play against,** even when nobody else is online.
2. **A server that doesn't trust the client.**
3. **Accounts that work and last.**
4. **Protection from abuse,** plus basic legal pages.

## Where things stand

This section describes the project before Phase 0. Phases 0 and 1 have since fixed B1-B7, and that is live.

The core card rules work, and `dev` has improved: all 108 backend tests pass, `App.js` is down to 1,785 lines, React is on 18, and cards work with a keyboard. The parts around the rules are not ready.

### Launch blockers

| # | Problem | Evidence |
|---|---|---|
| B1 | **Every 3-4 player game freezes at round 2.** `startNextRound()` keeps `isSafe = true` for the survivors, so nobody can take a turn. | Reproduced on `dev` and `main` |
| B2 | **Players can see and control each other's hands** through `switchPlayer`, a debug tool with no debug check. | Reproduced |
| B3 | **Anyone with the game ID can take a seat** by sending `reconnect` with a player's name. | Reproduced |
| B4 | **Outsiders can start games and change timers;** `createDebugGame` is open to everyone. | Reproduced |
| B5 | **The REST game API trusts any `playerId` it is sent,** and public game state includes those IDs. The frontend doesn't use this API. | Read in code; open state endpoint confirmed |
| B6 | **A refresh or dropped connection loses your game.** The client never tries to rejoin. | Reproduced |
| B7 | **A disconnect stops the turn timer for everyone,** so a game can wait forever on someone who left. | Read in code |
| B8 | **Login and sign-up fail on the live site.** Railway's `CORS_ORIGIN` is `http://localhost:3000`, so API requests from crazy8s.me get a 500. | Confirmed on production's `/health` |
| B9 | **Accounts aren't saved.** MongoDB is connected, but the user models were never committed because `.gitignore` excludes `database/`. The code then falls back to memory. | Files absent from `main` and `dev` |
| B10 | **Strangers can't find each other.** There is no matchmaking, public game list or bot. | Not in the code |

### Production

- One Railway service, `crazy8s`, one `production` environment, no staging. It deploys `crazy8s-game/backend` from `main`; the last deploy was 2026-02-04.
- It runs the `main` code, which contains B1-B7. I did not attack production to prove it.
- The socket allowlist on `main` contains `https://crazy8s.me/` with a trailing slash, which browsers never send. WebSocket connections still get through, but the fallback for networks that block WebSockets won't.
- `TRUST_PROXY` is `false`, so the API rate limit probably treats all visitors as one and blocks everyone after 100 requests in 15 minutes.
- `LOG_LEVEL` is `debug`, and dozens of variables are for features that don't exist.
- Games live in memory, so **every deploy ends every running game**, and the service can't run more than one copy.

### Branches

`dev` and `main` have split. `main` has 9 commits that `dev` lacks, including dependency vulnerability fixes and MongoDB settings. `dev` has 11 that `main` lacks.

### UI

- **Three design styles** across the menu, the game and the account screens.
- **The hand is below the fold** at 1440x900. On a 390px phone, chat covers the Play, Draw and Skip buttons.
- **Buttons that do nothing:** the menu's settings gear, View Friends, View Rankings and Join Tournament, which promises "prizes".
- **No real lobby.** Players see an empty table before the game starts.
- **Confetti never loads:** wrong integrity hash, missing fallback file. `main` has a different version of this code.
- About 1,200 inline style blocks make visual changes slow.

### Tutorial

- **Players can't reach it.** Nothing imports it: 17,156 lines of unused code.
- **It has two competing lesson systems** and its own copy of the rules.
- **At least one lesson can't be completed.** In `CardMatchingLesson`, cards have no `id`, so the first click is treated as a deselect.

### Project health

- Test and build CI never runs, because those workflows aren't in the root `.github/` folder.
- `.gitignore` excludes new test files, lockfiles, `public/` and `database/`.
- `updateUserGameStats` is never called, so statistics stay empty.
- There is no password reset, email verification or account deletion.
- Create React App is no longer maintained.

## Decisions

The roadmap assumes the recommended answer to each.

| Decision | Recommendation | Why |
|---|---|---|
| Sign-up required? | **No. Guests play; accounts are optional.** | A sign-up wall loses most strangers. |
| Nobody online? | **Bots fill empty seats after about 15 seconds, clearly labelled.** | A new site is empty most of the time. |
| Chat between strangers? | **Preset phrases and emotes in public games. Typed chat only in private rooms.** | Avoids most moderation work. |
| Default public game? | **4 seats, one round, about 5 minutes.** Full elimination in private rooms. | Eliminated strangers leave; long games lose people. |
| Leaderboard at launch? | **No. Personal stats only.** | Rankings invite farming, and need enough players to mean anything. |
| Friends and scheduled tournaments? | **After launch;** remove the buttons now. | Large features that nobody can use yet. |
| Database? | **Keep MongoDB; drop PostgreSQL.** | Production already uses it, and two databases double the work. |
| Queen with 2 players? | **Make it a skip.** | `RULES.md` and the tutorial say skip; the engine passes the turn. |
| Penalty card for an invalid play? | **Drop it from `RULES.md`.** | I found no implementation. |

## Phases

### Phase 0: One codebase, with a safety net

- [x] Merge `main` into the `dev` code, keeping the vulnerability fixes and release both.
- [x] Fix `.gitignore`; commit lockfiles and tests.
- [x] Run tests and builds on every pull request from the root `.github/` folder.
- [x] Add full-tournament tests for 2, 3 and 4 players.
- [x] Create a Railway **staging** environment. It has no database yet, because accounts are off.
- [ ] Deploy staging automatically from `dev`. Today it is deployed by hand with `railway up`.
- [x] Delete unused files, including `backend/src/socket.js`.

**Done when:** `dev` contains everything, CI runs, and staging is up. The only failing test is B1.

### Phase 1: Make the game trustworthy

- [x] **B1:** reset round state, and tell players when a round starts automatically.
- [x] **B2, B4:** remove debug events from production; check membership on every event and host status for start and timer changes.
- [x] **B3, B6:** give each player a secret seat token, required to rejoin. Stop using socket IDs as player IDs.
- [x] **B5:** remove the unused REST game routes.
- [x] **B7:** run the timer on the server; a bot plays for absent players after a grace period.
- [x] Limit events per connection; validate names, chat and all incoming data.
- [x] Settle the Queen and penalty rules in the engine and `RULES.md` together.
- [x] Fix the production Railway settings: allowed origins, proxy trust, log level.
- [ ] Remove the unused production Railway variables.
- [x] **Deploy this to production** without waiting for the new UI, with login and sign-up hidden until Phase 4.

**Done when:** 2, 3 and 4 player games finish over real sockets, including after a refresh, and tests cover each exploit above.

### Phase 2: UI foundation and table

- [x] Move to Vite.
- [x] Choose one visual direction from 2-3 mockups of the game table: the room takes the colour of the suit in play, with a trail of recent moves and a curved hand.
- [x] Define shared colours, type, spacing and motion, plus Button, Card, Dialog, Toast and PlayerSeat.
- [x] Rebuild the table: no page scrolling at 390x844 or 1440x900, hand always visible, actions beside it.

```
+------------------------------+
| Round 1        0:42     menu |
|  Bob 5    Cy 3    Robo 6 BOT |
|                              |
|       [draw]   [ 8 ♠ ]       |
|        suit now: ♥           |
|                              |
|          YOUR TURN           |
|  [6][K][K][J][8][K][6][8]    |
|  [ Play 2 cards ]   [ Draw ] |
+------------------------------+
```

- [x] Show what happened (skips, reverses, stacked draws, suit changes) and why a card can't be played.
- [x] Keyboard play, screen-reader labels, readable contrast, suits distinguishable without colour, reduced motion.

- [ ] Try it on real phones.

**Done when:** a full game is comfortable on a real iPhone and a real Android phone.

### Phase 3: Play with strangers

- [x] Build a bot that uses the same rules and limits as a player.
- [x] **Play now:** join a queue, wait briefly, fill with bots, start.
- [x] Private rooms: short code, share link (`/join/CODE`), real lobby, host controls.
- [x] Handle leaving: a bot takes the seat; repeat leavers wait before queueing again.
- [x] Rebuild Home (Play now, Private room) and Results (play again, next game).
- [x] Preset phrases, mute, report, and a name filter. Reports only go to the server log for now.

**Done when:** one person alone can press Play now and finish a game, and a group can play together without help.

### Phase 4: Accounts that last

Players sign in with a code sent by email, so there are no passwords, resets or separate verification.

- [x] Move to the patched MongoDB driver and remove `mongoose`.
- [x] Save accounts in MongoDB, and test that they survive a restart.
- [x] If the database is down, fail sign-in clearly. Never pretend to save an account.
- [ ] Connect an email provider (Resend) and verify crazy8s.me with it.
- [x] Account deletion.
- [x] Record results on the server; exclude private and bot-only games from stats.
- [x] Let a guest keep the game they just finished when they sign up.
- [x] Test backup and restore for MongoDB (`npm run backup`).
- [x] Back up every week to a private Railway bucket, and keep eight weeks.
- [ ] Switch the weekly backup on in production, together with accounts.
- [ ] Release the privacy policy, with a working contact address, before switching accounts on for everyone.

**Done when:** sign-in, stats and deletion all work on staging across a redeploy.

### Phase 5: Tutorial

Use the **real table** and the **real rules** with scripted hands. About three minutes, skippable at any time.

| Lesson | The player does this |
|---|---|
| 1. Match | Plays a card by suit, then by rank |
| 2. Draw | Has no match, draws, then plays or passes |
| 3. Eights | Plays an 8 and picks a suit |
| 4. Skip and reverse | Plays a Jack and a Queen and sees whose turn is next |
| 5. Attack and counter | Gets hit with a 2, counters it, sees the total grow |
| 6. Stacking | Plays several cards of one rank together |
| 7. One big turn | Plays two queens, then goes on with another rank |

- [x] The tutorial uses the table's own rules, and a test plays random hands through the table and the server so they can't drift apart.
- [x] Offer it on first visit, add "Learn" to Home, and end with a game against bots.
- [x] Add one-time tips in a player's first real game, for people who skip the tutorial.
- [x] Add a one-screen rules reference available during a game.
- [x] Delete the old `src/tutorial/`.

**Done when:** three people who have never played finish it unaided and can explain stacking and countering.

### Phase 6: Open the doors

- [x] Write a privacy policy (`/privacy`). Accounts are for people aged 16 or over.
- [x] Terms (`/terms`), and a mailbox behind privacy@crazy8s.me.
- [x] Error reporting, uptime alerts, and counts of games started, finished and abandoned. Problems and a weekly summary arrive by email.
- [x] Deploy without ending games. The old server hands them to the new one, which is better than waiting for them to finish.
- [x] Load-test staging. 500 games with 2,000 players: 95% of moves answered within 78 ms, nobody dropped. The limit is 500, with a "server is full" message.
- [x] Set a Railway spending limit.
- [x] Play against bots: 1 to 3 of them, easy, normal or hard.
- [x] Pass the start round the table, so nobody always goes first.
- [x] Page title, icon, link preview image and search description.
- [x] Security review.
- [ ] A playtest with 10-20 people who haven't seen the game.
- [ ] Soft launch to one small community, fix what breaks, then announce widely.

**Done when:** a week of soft launch passes with no frozen games, lost seats or lost accounts.

## After launch

Leaderboards, friends, scheduled tournaments, more than one server, and more than 4 players.

## If you need to launch sooner

Launch **without accounts**: skip Phase 4, hide login, and keep everything else. Guests, bots and matchmaking make a complete game. **Don't cut Phase 1 or bots.**
