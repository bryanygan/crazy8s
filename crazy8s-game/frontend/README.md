# Crazy 8's frontend

React, built with Vite. The server owns the game; this only shows it and sends moves.

```bash
npm ci
npm start       # http://localhost:3000, expects the backend on port 3001
npm test
npm run build   # writes to build/
```

`REACT_APP_API_URL` sets the server address. Previews on `*.crazy8s.pages.dev` always use the staging server (`src/config.js`).

## Where things are

- `src/hooks/useGame.js`: the connection, and everything the server has told us
- `src/game/`: card names, the rules shown to the player, move descriptions and the shape of the hand
- `src/components/Table.jsx`: the game screen. `App.jsx` picks between it, `Home` and `WaitingRoom`
- `src/styles/`: `base.css` has the colours and shared parts, `table.css` the table
- `src/tutorial/`: the lessons, played on the real table without a server
- `src/components/Privacy.jsx`: the privacy policy, at `/privacy`. Keep it true when you change what is stored

`src/game/rules.js` repeats rules from `backend/src/models/game.js` so the player can see what fits. Change both together.
