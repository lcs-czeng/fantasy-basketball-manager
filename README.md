# Fantasy Basketball Manager

A personal web app for a Sleeper NBA league in Lock-In mode. It shows the week's matchup, says whether to lock or pass on each score, works out win odds, and finds trades. It reads public Sleeper and ESPN data and never makes moves for you.

- Run it: `npm run serve`, then open http://localhost:4173
- Tests: `npm test`
- See the trade search's answers in the terminal: `node tools/trades.mjs <username> [last names to keep]`
- Check the odds model: `node tools/spread.mjs`, then `node tools/backtest.mjs <league id> <last finished week>`

Alerts: `supabase/functions/alerts` is a small server job run every 10 minutes. It uses the same engine files as the page. The deployed version is pinned to a commit in its `index.ts`.

Trades: `js/data/outlook.js` reads every roster and Sleeper's projections for the weeks left, and keeps a trimmed copy on the device. `js/engine/trade.js` screens trades with a quick estimate, then plays the best ones out with the same engine as the odds, in `js/trade-worker.js`. `js/engine/pitch.js` works out how to pitch a trade from the rosters, injuries, standings and the league's past trades.

No build step. `js/engine` holds the rules and simulation, `js/data` reads the sources, `js/ui` draws the screens. Locks are stored on the device and, once signed in, merged through Supabase (`js/sync.js`, `js/cloud.js`, tables in `supabase/migrations`).

Typeface: Archivo (SIL Open Font License). UI library: Preact with htm.
