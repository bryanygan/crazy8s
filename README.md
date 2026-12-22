# Crazy 8's

A card game for 2 to 4 players in the browser, at [crazy8s.me](https://crazy8s.me). Play against strangers, friends or bots. No sign-up needed.

Get rid of your cards. The last player holding any is out, and everybody else gets eight new cards, until one player is left. [RULES.md](RULES.md) has all the rules, and the game has a short tutorial.

## Run it

Needs Node 22.24 or newer. Use two terminals:

```bash
cd crazy8s-game/backend
npm ci
cp .env.example .env
npm run dev     # the game server, http://localhost:3001
```

```bash
cd crazy8s-game/frontend
npm ci
npm start       # the website, http://localhost:3000
```

No database is needed unless you switch accounts on. `npm test` runs the tests in either folder.

`npm run build` in the frontend uses `.env.production`, which points at the live server. Set `REACT_APP_API_URL=http://localhost:3001` first if you want to try a build locally.

With Docker instead: `docker compose up --build` in `crazy8s-game`, then open http://localhost.

## Where things are

| Path | What it is |
|------|------|
| [`crazy8s-game/backend`](crazy8s-game/backend/README.md) | Game server: the rules, rooms, bots and optional accounts |
| [`crazy8s-game/frontend`](crazy8s-game/frontend/README.md) | Website: React, built with Vite |
| [`RULES.md`](RULES.md) | The rules of the game |
| [`ROADMAP.md`](ROADMAP.md) | What is done and what comes next |

## When somebody loses their connection

- **During a game** their seat is held. After 20 seconds a bot plays for them until they come back.
- **Before a game starts** they lose their place after a minute.
- **If everybody is gone**, the game pauses and is removed after ten minutes.
- **If the server restarts for an update**, it hands its games to the new one, and players are back in their seats after a few seconds. This needs the accounts database. Without it, or after a crash, games end.

## How it is released

`dev` collects finished work, and `main` is the live site. Cloudflare Pages builds the website and Railway runs the server, both from `main`. Every other branch gets a preview website that talks to a separate staging server.

## License

MIT
