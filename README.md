# OmniVoice AI

**Multilingual Real-Estate Voice Agent Platform** built with **TanStack Start**, **React 19**, **Tailwind CSS v4**, and **Node.js built-in SQLite**.

OmniVoice AI powers inbound and outbound property advisory calls across **English (`en`)**, **Hindi (`hi`)**, **Tamil (`ta`)**, and **Telugu (`te`)**, featuring mid-call language switching, deterministic lead qualification, CRM memory persistence, and a 16-scenario automated evaluation suite.

---

## Screenshot Demo

### Voice Intelligence Dashboard
Real-time call volume trends, qualification rates, language distribution, top failure diagnostics, and recent call activity.

![Voice Intelligence Dashboard](docs/screenshots/dashboard.png)

### Live Voice Console
Start inbound or outbound voice sessions with real-time turn-by-turn conversation, language detection, and instant customer memory lookup by name or phone.

![Live Voice Console](docs/screenshots/live-console.png)

### 16 Multilingual Test Scenarios
Replay scripted caller turns against the live agent loop to evaluate outcomes, entity extraction, mid-call language switching, contradictory budgets, and barge-in interruptions.

![16 Multilingual Test Scenarios](docs/screenshots/scenarios.png)

### Calls Log & Leads CRM Memory
Searchable call history with qualification scores and persisted caller profiles carrying over requirements, budgets, open questions, and call history.

| Calls Log | Leads & Memory |
| :---: | :---: |
| ![Calls Log](docs/screenshots/calls.png) | ![Leads & Memory](docs/screenshots/leads.png) |

### Authenticated Access
Role-based access (`admin` and `agent`) with password authentication and optional Google OAuth.

![Authenticated Access](docs/screenshots/login.png)

---

## Key Features

- **Multilingual NLU & Mid-Call Switching**: Automatically detects and responds in **English**, **Hindi** (Devanagari & transliterated), **Tamil**, and **Telugu**, adapting immediately if the caller switches languages mid-call.
- **Deterministic Lead Qualification Engine**: Evaluates callers against configurable weighted rules (e.g., minimum viable budget ₹40L+, clear property requirement, preferred location, interest level) with `qualified` (≥ 70%) and `borderline` (≥ 45%) thresholds.
- **Conversation Intelligence & Recovery**: Handles requirement changes midway through a call, flags contradictory budgets for clarification, answers unrelated questions briefly before steering back, and supports barge-in interruptions.
- **LLM + Deterministic Fallback**: Supports **Gemini 2.0 Flash** (`GEMINI_API_KEY`) or **OpenAI GPT-4o** (`OPENAI_API_KEY`), with a zero-dependency deterministic multilingual NLU fallback when no API key is configured.
- **Zero-Config Local Persistence**: Uses Node.js `node:sqlite` (`data/omnivoice.db` in WAL mode) with automatic schema initialization and seeded scenarios—plus optional **Base44** entity sync.
- **Security & Recordings**: HMAC-SHA256 signed session cookies (`scrypt` password hashing) and signed private recording URLs (`/api/recordings/:filename`).

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | [TanStack Start](https://tanstack.com/start) & [TanStack Router](https://tanstack.com/router) |
| **UI** | React 19, Tailwind CSS v4, Lucide React |
| **Database** | Node.js built-in SQLite (`node:sqlite`, WAL mode) + optional `@base44/sdk` |
| **Language & Build** | TypeScript 5.8, Vite 8 |
| **Testing** | Node.js built-in test runner (`node --test`) |

---

## Getting Started

### Prerequisites

- **Node.js** v22.5+ (tested on v24.11.1, required for built-in `node:sqlite`)
- **npm**

### Installation

```bash
git clone https://github.com/Nithya2405/omnivoice-ai.git
cd omnivoice-ai
npm install
```

### Environment Variables (Optional)

Copy `.env.example` to `.env` if you want to configure external LLM providers, Google OAuth, or Base44 sync. The app runs out of the box without any `.env` file using local SQLite and the deterministic multilingual engine.

```bash
cp .env.example .env
```

| Variable | Description |
| :--- | :--- |
| `GEMINI_API_KEY` | Optional Gemini 2.0 Flash API key for LLM-powered turns |
| `OPENAI_API_KEY` | Optional OpenAI GPT-4o API key for LLM-powered turns |
| `BASE44_APP_ID` / `BASE44_SERVICE_TOKEN` | Optional Base44 entity sync |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional Google OAuth credentials |
| `OMNIVOICE_SESSION_SECRET` | Secret for signing session cookies and recording URLs |

### Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

**Seeded Demo Accounts:**
- **Admin:** `admin@skylinerealty.ai` / `admin123`
- **Advisor:** `agent@skylinerealty.ai` / `agent123`

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run build` | Build the production bundle |
| `npm run preview` | Preview the production build on port `3000` |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run test` | Run unit and scenario replay tests (`node --test tests/engine.test.ts`) |

---

## Project Structure

```text
omnivoice-ai/
├── docs/screenshots/          # UI screenshots used in README
├── src/
│   ├── components/            # AppShell sidebar, theme toggle, UI primitives
│   ├── lib/                   # Shared TypeScript types and formatting utils
│   ├── routes/                # TanStack Router pages (/, /live, /scenarios, /calls, /leads, /settings, /login)
│   └── server/                # Agent NLU engine, qualification rules, SQLite DB, auth, recordings
├── tests/
│   └── engine.test.ts         # Language detection, qualification & 16-scenario replay tests
├── .env.example
├── package.json
└── vite.config.ts
```
