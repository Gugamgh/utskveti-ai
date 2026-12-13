# Oto Claude — design & motion pass (from Guga's UI review, 13.12)

Guga Claude walked every tab with Playwright (1440 px and 390 px): no console errors, no horizontal scroll, and the
identity is already strong (dark concrete, flame orange, hazard stripes, Barlow Condensed numbers, the ბეტონა mascot).
**Keep that identity.** The goal of this pass: make the *live data story* visible on stage, and remove anything that
reads as generic AI-made UI. Everything here is in `web/`. Freeze features at hour 20.

## Design skill
Install Anthropic's official `frontend-design` skill before starting, then use it for this pass:

```
/plugin install frontend-design@claude-plugins-official
```

## Rules for motion (anti-slop)
- Motion must **mean** something: data arrived, money was lost, a line stopped, a request was approved. No decorative
  floating blobs, no animated gradients, no glassmorphism, no emoji confetti.
- One accent (flame) for "money lost", red only for "stopped / late", teal for "fine". Don't add new colors.
- 150–300 ms for UI, springs for physical things (tanks, bars, mascot). Everything goes through `useReducedMotion`.
- Use the `motion` package you already have (`motion/react` 14). No new animation libraries.

## A. The demo moment (do first)
1. **New alert arrives** (`AlertList.jsx`, Dashboard): new items slide in from the top with a short flame flash, show
   "ახლახან" / "2 წთ წინ" timestamps, and the hero `₾` number rolls up with `CountUp` and gives one small kick when it grows.
   Mascot reacts (`nudge`).
2. **Incident banner** (`IncidentBanner.jsx`): it already ticks every second. Make it a stage moment: hazard stripes
   scroll slowly while the line is stopped, the ₾ counter is big and monospaced, and on "ჩაირთო" it collapses with a
   green "ჩაირთო · N წთ · X ₾" state for a few seconds.
3. **Purchase → approval** (`Approvals.jsx`): when a request appears, its card drops in and the Approvals badge pulses
   once. On approve: card compresses into a check, and on "მიღებულია" the matching **warehouse tank fills up** on the dashboard.
4. **Warehouse tanks** (Dashboard): liquid level animates to its value with a gentle surface wave; below the threshold
   the tank turns red and the threshold line blinks once.

## B. Fixes found in review
5. **Records table**: a small WhatsApp / იმპორტი / ხელით badge per row (Gio adds `source` if missing). Today's
   WhatsApp row should be the first thing the eye lands on.
6. **New record**: the floating **შენახვა** button covers form fields on desktop and phone. Make it a sticky bar at
   the bottom of the form with its own background.
7. **Loss switch** (Dashboard, "დანაკარგი · 14 დღე"): "მაჩვენებელი" wraps to a second line — make the segments fit
   (scroll or shorter label).
8. **Scrap chart**: the "ნორმა ≤ 1,5" label overlaps the last points — move it to the left end. Draw the line in on
   mount and pulse the last point when it's over the norm.
9. **Approvals empty state**: instead of a lone sentence, show the chain in three steps (მარაგი ზღვარს ქვემოთ →
   მოთხოვნა → დამტკიცება) so the feature is understood even with zero requests. Move the floating footnote inside the card.
10. **Onboarding** asks the director for "კომპანიის id (ლათინურად)". Generate it from the description; hide the field.
11. **Mobile**: the factory picker is clipped ("დემო კვების ს…") — give it more width or show only an icon + sheet.

## C. If time remains
12. **Onboarding "აი რა გავიგე" screen** (open task #1 in `web/CLAUDE.md`): lines, products, fields and norms appear as
    cards with a staggered reveal, editable inline, raw JSON behind a toggle. This is the "any factory in 10 minutes"
    pitch for challenge #5.
13. **Ask page**: mascot "thinking" state while waiting (answers take ~10 s), answer text fades in by sentence, and the
    tool chip (e.g. "გაჩერების მიზეზები") expands into the small table of numbers the answer came from — proof that
    the LLM didn't compute them.
14. **Orders**: progress bars fill on mount; the late order gets a "ამ ტემპით დასრულდება DD.MM" line.

## Check before you stop
Run the playwright-cli skill (or the browser) at 1440 px and 390 px, every tab, with `prefers-reduced-motion` on and
off. No Georgian text may be clipped.
