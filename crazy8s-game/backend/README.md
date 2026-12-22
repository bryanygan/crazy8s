# Crazy 8's Backend

Express and Socket.IO. The server owns every game: browsers send what a player wants to do, and show what they are told.

## Run it

Needs Node 22.24 or newer.

```bash
npm ci
cp .env.example .env
npm run dev   # http://localhost:3001
npm test
```

No database is needed unless accounts are on.

## Where things are

| Path | What it does |
|------|------|
| `src/server.js`, `src/app.js` | Start-up, allowed origins, `/health` |
| `src/models/game.js` | The rules. Nothing about networks or players' connections |
| `src/realtime/gameServer.js` | Rooms, seats, turn clock, bots, and every socket event |
| `src/realtime/autoPlayer.js` | Moves made by bots and for people who have gone |
| `src/realtime/input.js`, `strangers.js` | Cleaning input, rate limits, names, set phrases |
| `src/realtime/handover.js` | Carries running games to the next server when this one is replaced |
| `src/watch.js` | Daily counts, and emails about problems |
| `src/accounts/` | Optional accounts, described below |
| `scripts/backup.js` | Saves and restores the accounts database, and sends the weekly email |
| `scripts/loadtest.js` | Fills a test server with games. Never use it on the live one |

The rules for players are in [RULES.md](../../RULES.md). The browser has its own copy in `frontend/src/game/rules.js`, and `frontend/src/__tests__/server-rules.test.js` checks that the two agree.

### Whose turn is next

`turnStepsFor(cards)` says how many players the turn moves on by. When it returns 0 the turn has come back, and only then may a player go on with a different rank:

- **2 players**: the stack ends on a Jack or a Queen
- **3 players**: it ends on 2 Jacks or a pair of Queens
- **4 players**: it ends on 3 Jacks or a pair of Queens

## Accounts

Off unless `ACCOUNTS_ENABLED=true`. Guests can always play.

- **Signing in** uses a 6-digit code sent by email. There are no passwords. Codes and sessions are stored only as hashes.
- **Stats** are worked out from saved results. Public games with at least two people count. Private games and games against only bots don't.
- **A guest** can add the game they just finished to an account for a day afterwards.
- **If the database is down**, games carry on, and signing in says plainly that nothing was saved.

| Request | Does |
|------|------|
| `POST /api/account/code` `{ email }` | Emails a code, returns `{ request }` |
| `POST /api/account/session` `{ request, code, name, claim }` | Signs in, making the account if it is new |
| `GET /api/account` | Email, name and stats |
| `DELETE /api/account/session` | Signs out |
| `DELETE /api/account` | Deletes the account and its results |

All but the first two need `Authorization: Bearer <token>`.

| Variable | Meaning |
|------|------|
| `MONGODB_URI` | The database, including its name |
| `RESEND_API_KEY` | Sends the codes through [Resend](https://resend.com) |
| `EMAIL_FROM` | The sender. Its domain must be verified with Resend |
| `EMAIL_TO_LOG` | `true` writes codes to the log instead. **Never on the live site** |
| `EMAILS_PER_DAY` | Stops sending before the provider's limit. 90 if not set |

### Updating without ending games

When Railway replaces the server, the old one gets a stop signal, puts its games in the `handover` collection and closes. The new one looks there for its first five minutes. Browsers reconnect by themselves. For this to work on Railway:

- the start command must be `node src/server.js`. `npm start` does not pass the signal on
- the health check must be `/health`, so that the new server is up before the old one stops
- `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` must leave time to finish, 20 is plenty

The new version must understand games saved by the old one. If you change what `models/game.js` keeps, make sure that old games still work, or deploy when nobody is playing.

### Hearing about problems

Errors on the server, and up to two a day from browsers, are emailed to `ALERT_EMAIL`, once a day for each kind. On Mondays the backup job emails the week's counts of games started, finished and abandoned. [`uptime.yml`](../../.github/workflows/uptime.yml) checks the live site every 15 minutes or so, and GitHub emails you if it is down.

| Variable | Meaning |
|------|------|
| `ALERT_EMAIL` | Who hears about problems. Nobody if not set |
| `MAX_GAMES` | Games at once before "The server is full". 500 if not set |
| `TRUST_PROXY` | Proxies in front of the server: 2 on Railway. If it is wrong, limits for each visitor don't work |
| `NETWORK_LIMITS` | `off` lifts the limits for each network, for load tests only |

### Backups

```bash
MONGODB_URI=... npm run backup -- save backups/2026-12-22.gz
MONGODB_URI=... npm run backup -- restore backups/2026-12-22.gz   # into an empty database only
```

The file holds email addresses, so keep it private. After a restore everybody has to sign in again.

On Railway, the `backup` service runs `node scripts/backup.js weekly` every Monday. It puts a copy in a private bucket, checks that it arrived, and keeps the newest eight. To get the newest one back, with the same variables as that service:

```bash
npm run backup -- latest backups/latest.gz
```

| Variable | Meaning |
|------|------|
| `BACKUP_ENDPOINT`, `BACKUP_BUCKET` | Any S3-compatible storage |
| `BACKUP_KEY_ID`, `BACKUP_SECRET` | Its credentials |
| `BACKUP_REGION` | `auto` if not set |
| `BACKUP_PATH_STYLE` | `true` if the storage wants the bucket's name in the path |
