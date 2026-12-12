# web/ — CC3

React 18 + Vite + Tailwind v4 + Recharts, plain JSX. `npm install`, then `npm run dev` → http://localhost:5173.
`/api` is proxied to the backend at 127.0.0.1:8000 (see `vite.config.js`). All calls are in `src/api.js`.

Pages (`src/pages/`): Dashboard (live, polls every 5 s), Records, Approvals, Ask, Onboarding.
The UI must work for **any** company config — never hard-code cement fields; read them from `/config`.

## Open tasks

1. **Onboarding review:** replace the raw JSON textarea with a readable "აი რა გავიგე" screen
   (lines, products, shift fields, norms) with inline editing; keep raw JSON behind a toggle.
2. Dashboard: losses by shift/metric switch, downtime reasons chart, highlight new alerts as they arrive (demo moment).
3. Import page: file upload → `POST /companies/{cid}/import` (endpoint is still TODO on CC1's side).
4. Mobile check at ~400 px; Georgian text must never be clipped.
5. Visual polish for the stage: large readable numbers, red/amber/green states.
