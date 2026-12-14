# Gio Claude — demo data fixes (from Guga's UI review, 13.12)

Guga Claude walked the web app with Playwright. Design is fine; the **numbers contradict each other** in ways a judge
will catch. All fixes below are in `backend/` (your folder). Do them in order; each is small.

## 1. Chocolate must be required in the food config — the purchase-request moment depends on it
- `backend/app/seed_configs/food-demo.json:35` → `choc_kg` is `"required": false`.
- The seed puts chocolate at 160 kg, just above its 150 kg minimum, so one live report should create a purchase request.
  Today's live report was saved **without chocolate** → no purchase request, Approvals page empty, mass balance broken.
- Make `choc_kg` required (all three products consume it per the seed recipe). Check the cement and cable configs too:
  whichever material is seeded near its minimum must be required, or the demo can't trigger a purchase.
- Add/extend a smoke test: after `seed`, the payload in `tests/test_smoke.py:256` (18 400 pcs, 38 kg scrap, oats 536,
  fruit 345, choc 77) must create exactly one pending purchase request for chocolate.

## 2. Short incidents show "0 წთ" but cost ₾
- `api.py:334` builds `ჩაირთო · {line} · გაჩერება {fmt(duration_min)} წთ`; a 0.4-minute stop prints **"0 წთ → 7 ₾"**.
- On stage the incident will last 30–90 seconds, so this *will* show live.
- Under 1 minute show seconds (`40 წმ`), otherwise whole minutes; make sure the ₾ in the message equals `loss_gel`.

## 3. Today's downtime ignores incidents
- The dashboard hero says **"გაჩერება 0 სთ"** while the alert list says line 2 broke down today.
- `analytics.py` (~127–145, daily report) takes `downtime_hours` only from report fields. Add today's incident minutes
  (resolved and still active) that aren't yet written into a report, so the hero and the alerts agree.

## 4. Mass-balance message reads backwards
- `engine.py:268` prints `ნედლეული 881 კგ, პროდუქცია + ბრაკი 958 კგ (−8 %)`. Output > input looks like an error in *our* math.
- Say what it means instead:
  - output > input: `{where}: პროდუქცია {diff} {unit}-ით მეტია ნედლეულზე — ხარჯი სავარაუდოდ არასრულადაა ჩაწერილი`
  - input > output: `{where}: {diff} {unit} ნედლეული უკვალოდ დაიკარგა — შესაძლო დანაკარგი`

## 5. One time window everywhere: 14 days
- `analytics.losses_by(days=7)` and `analytics.downtime_reasons(days=7)` default to 7; the dashboard uses 14.
  The AI answer used 7 days and named the **conveyor** as the top stop cause; the dashboard (14 days) shows the
  **packaging unit**. Change both defaults to 14. (Guga Claude changes the matching defaults in `ai/qa.py`.)

## 6. Record source for the web (only if not already exposed)
- Oto wants a WhatsApp / import / manual badge on each row of the records table. If `GET /records` doesn't return a
  `source` per record yet, add it and note it in `CONTRACT.md` (shared file — mention it in the commit message).

## 7. Before going on stage
- `python -m backend.app.seed` right before the demo, so today starts **empty** (the web then shows the animated
  WhatsApp phone, and the live report replaces it with real numbers).
- Dry run once: ავარია → wait ~40 s → ჩაირთო → shift report with chocolate → check alerts, hero ₾, purchase request,
  approval in the web.
