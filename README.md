# Utskveta AI (უწყვეტა AI)

**Factory floor data, straight to the director. Operators report shifts on WhatsApp in plain Georgian; Utskveta AI turns every report into losses in GEL, stock levels and purchase requests within seconds.**

| | |
|---|---|
| 🎤 **Interactive pitch deck** | **[utskveta.netlify.app](https://utskveta.netlify.app/#1)** |
| 🖥️ **Live demo (director's dashboard)** | [utskveta.netlify.app/demo](https://utskveta.netlify.app/demo/). The frontend is always live on Netlify; the backend runs on demand, so outside scheduled demos the dashboard shows "server unreachable". Watch the walkthrough below instead. |
| 📄 **License** | [MIT](LICENSE) |

> 🇬🇪 **მოკლედ:** უწყვეტა AI ქარხნის ცვლის მონაცემებს WhatsApp-იდან პირდაპირ დირექტორამდე მიიტანს. ოპერატორი ჩვეულებრივ ქართულად წერს, სისტემა წამებში ითვლის დანაკარგს ლარებში, მარაგს და შესყიდვის მოთხოვნებს. AI მხოლოდ ენას ამუშავებს; ყველა ციფრს კოდი ითვლის.

---

## See it in action

<!-- Replace with your 60-second walkthrough: [![Watch the demo](docs/media/demo-thumbnail.png)](https://www.loom.com/share/...) -->
> 🎬 **60-second walkthrough:** *coming soon*: operator report on WhatsApp → director alert → dashboard → purchase approval.

<!-- Screenshots: save them in docs/media/ and uncomment.
| Operator on WhatsApp | Director's dashboard | Purchase approval |
|---|---|---|
| ![WhatsApp report](docs/media/whatsapp.png) | ![Dashboard](docs/media/dashboard.png) | ![Approval](docs/media/approvals.png) |
-->

---

## The problem

In most small and mid-size factories in Georgia, the shift report still lives on paper. An operator fills in a logbook; someone retypes it into Excel days later; the accountant recounts raw-material usage; the director phones the floor to find out what happened. By the time anyone sees that scrap doubled on line 2, the money is already gone.

Off-the-shelf MES and ERP systems don't solve this. They are expensive, take months to configure, need trained staff at a terminal, and are rarely localized for Georgian practice.

## How Utskveta AI solves it

1. **Operators keep using WhatsApp.** No app, no login, no training. They write (or send a voice note) the way they'd text a colleague: *"Line 2, day shift: 18,400 snack bars, 38 kg scrap."*
2. **AI understands; it never calculates.** Gemini turns the message into a structured record, asks for anything missing (*"How much chocolate was used?"*) and waits for the operator to confirm with one tap.
3. **A deterministic rules engine does the math.** Metrics, deviation from norms in GEL, mass balance, stock depletion by recipe. Every number on screen is traceable to code, not to a language model.
4. **The director gets answers, not spreadsheets.** A WhatsApp alert the moment a line drifts off norm (*"Line 2: scrap 3.97 %, norm ≤ 1.5 → +408 ₾"*), a live web dashboard, and plain-language Q&A over the factory's data.
5. **Stock replenishes itself.** When a raw material drops below its minimum, a purchase request is drafted automatically and the director approves it with one click.
6. **Any factory in about 10 minutes.** The director describes the factory in words (or uploads an existing Excel/1C export); AI drafts a configuration of lines, products, report fields, norms and prices. The same code runs a snack-bar line, a cement mill or a cable plant.

**Why it matters:** the data is entered once, by the person who has it, at the moment it happens. Losses that used to surface at month-end surface during the shift.

---

## Architecture

```mermaid
flowchart LR
    subgraph Floor["Factory floor"]
        OP["👷 Operator<br/>WhatsApp"]
    end
    subgraph Office["Management"]
        DIR_WA["👔 Director<br/>WhatsApp"]
        DIR_WEB["👔 Director<br/>Web dashboard"]
    end

    META["Meta WhatsApp<br/>Cloud API"]
    NETLIFY["Netlify<br/>pitch deck + React app<br/>/api/* proxy"]

    subgraph Server["Utskveta server (Python)"]
        BOT["bot/<br/>FastAPI webhook<br/>conversation flow"]
        AI["ai/<br/>parser · onboarding<br/>Q&A · importer"]
        API["backend/<br/>FastAPI REST API"]
        ENGINE["Rules engine<br/>formulas · norms · GEL<br/>stock · purchase requests"]
        DB[("SQLite")]
    end

    GEMINI["Google Gemini"]

    OP <--> META
    DIR_WA <--> META
    META <-->|webhook| BOT
    BOT --> AI
    AI <-->|language only| GEMINI
    BOT -->|confirmed record| API
    DIR_WEB --> NETLIFY -->|/api| API
    API --> ENGINE --> DB
    API -->|Q&A tool calls| AI
```

| Layer | Folder | Stack | Responsibility |
|---|---|---|---|
| Rules engine & API | [`backend/`](backend) | FastAPI, SQLite, Pydantic | Factory configs, records, metric formulas, norms → GEL, stock, purchase requests, orders, analytics, CSV export |
| AI | [`ai/`](ai) | Google Gemini (`google-genai`) | Message → record parser (text, voice), factory onboarding, spreadsheet column mapping, Q&A |
| WhatsApp bot | [`bot/`](bot) | FastAPI, httpx, Meta Cloud API | Webhook, conversation state, confirmations, director alerts, daily report |
| Web | [`web/`](web) | React 18, Vite, Tailwind v4, Recharts, Motion | Director's dashboard, records, orders, approvals, Q&A, onboarding |
| Pitch | [`pitch/`](pitch) | Three.js, GSAP | Interactive 3D pitch deck |

**One design principle drives the AI layer: the LLM never produces a number.**
- **Parsing:** Gemini fills a JSON Schema generated from the factory's own config, so it can only return fields that exist. The engine validates every value before anything is saved.
- **Q&A:** Gemini can only call a fixed set of analytics functions (losses by line, top deviations, stock, …). It phrases the answer; the figures come from the database.
- **Onboarding:** Gemini fills a single fixed meta-schema ([`CONTRACT.md`](CONTRACT.md)), which is why one codebase serves any factory type.

The full API and config schema are in **[CONTRACT.md](CONTRACT.md)**. With the backend running, interactive API docs are at `http://127.0.0.1:8000/docs`.

---

## Quickstart

**Requirements:** Python 3.11+, Node.js 20+. Optional: a [Gemini API key](https://aistudio.google.com/apikey) (parsing, Q&A, onboarding) and a Meta developer app with WhatsApp (live bot).

### 1. Configure

```bash
cp .env.example .env
```

Every variable is documented in [`.env.example`](.env.example). Without `WHATSAPP_TOKEN` the bot runs in **dry-run mode**: it logs outgoing messages and shows them at `http://127.0.0.1:8001/outbox`, which is enough for local development.

### 2. Backend

```bash
python -m venv .venv
.venv/bin/python -m pip install -r requirements.txt        # Windows: .venv/Scripts/python
.venv/bin/python -m backend.app.seed                       # demo factories with 14 days of history
.venv/bin/python -m uvicorn backend.app.main:app --reload  # http://127.0.0.1:8000/docs
```

### 3. Web dashboard

```bash
cd web
npm install
npm run dev            # http://localhost:5173, /api is proxied to the backend
```

### 4. WhatsApp bot (optional)

```bash
.venv/bin/python -m uvicorn bot.main:app --port 8001
cloudflared tunnel --url http://localhost:8001             # public HTTPS URL for Meta
```

In your Meta app go to **WhatsApp → Configuration → Webhook**, set the Callback URL to `https://<tunnel>/webhook` and the Verify token to your `WHATSAPP_VERIFY_TOKEN`, then subscribe to **messages**. Use a **System User** token so it doesn't expire after 24 hours. Quick-tunnel URLs change on every restart.

### 5. Connect the hosted frontend to your backend

The Netlify site forwards `/api/*` to the `BACKEND_URL` environment variable at build time ([`web/scripts/netlify-site.mjs`](web/scripts/netlify-site.mjs)).

1. Expose the backend: `cloudflared tunnel --url http://localhost:8000`, or deploy it with the included [`render.yaml`](render.yaml) blueprint.
2. In Netlify go to **Site configuration → Environment variables** and set `BACKEND_URL=https://<your-backend>` (no trailing slash).
3. Trigger a redeploy. The build log should print `/api → https://<your-backend>`.

> 🔒 Set `WEB_PIN` whenever the backend is reachable from the internet; otherwise anyone with the URL can read and write data.

### Tests

```bash
.venv/bin/python -m backend.tests.test_smoke
```

---

## Roadmap

**Built today (working end to end)**
- ✅ WhatsApp shift reports in free Georgian text or voice, with follow-up questions and one-tap confirmation
- ✅ Config-driven rules engine: metric formulas, norms, deviation in GEL, mass balance
- ✅ Stock tracking by recipe → automatic purchase requests → one-click approval
- ✅ Director alerts and a daily report on WhatsApp; a live web dashboard
- ✅ Plain-language Q&A grounded in analytics functions
- ✅ AI onboarding from a text description; Excel/1C column mapping; CSV export for accounting
- ✅ Three demo factories (food, cement, cable) on the same codebase

**Next milestones**
- ☁️ Always-on cloud backend (Postgres, managed secrets, permanent WhatsApp number)
- 🏢 Multi-tenant accounts, roles and authentication beyond a shared PIN
- 📒 Accounting integrations (1C, RS.ge waybills) beyond CSV export
- 📷 Reading photographed paper logbooks
- 📡 Sensor and meter integration for automatic readings and predictive maintenance
- ✉️ WhatsApp Business verification and approved templates for messages outside the 24-hour window
- 🧪 Pilot with partner factories to measure loss reduction against a baseline

---

## Project origin

Utskveta AI started at **HACKTORY 2026** (Kutaisi Technopark, 12–13 December 2026), built by **Team 8DEX** for challenges #1 (automated production-line data capture) and #5 (a management system adapted to Georgian practice). Hackathon working notes are kept in [`docs/archive/`](docs/archive).

> Demo figures are illustrative and do not represent any real company's data.

## License

[MIT](LICENSE) © 2026 Team 8DEX
