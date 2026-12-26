# VeriHunt

VeriHunt is an AI agent web app that checks job postings, recruiter emails/DMs, and rental listings for ghost jobs and scams using live infrastructure and public-data checks.

You can paste a URL, raw email/listing text, or a screenshot (`Ctrl/Cmd+V`), and the agent plans its checks, runs live tools in parallel, follows up on newly discovered leads, and streams the results as it works.

## How the Agent Works

Instead of sending a single prompt to an LLM, VeriHunt runs a multi-turn ReAct tool-calling loop (`src/lib/agent/orchestrator.ts`) powered by Gemini (`@google/genai`, defaulting to `gemini-3.5-flash-lite`) and streams progress over Server-Sent Events (SSE):

1. **Plan & Extract:** Classifies the input (`job_posting`, `recruiter_outreach`, or `rental_listing`), extracts entities (including via Gemini Vision for uploaded screenshots), and outlines its verification steps.
2. **Parallel Tool Execution:** Calls multiple deterministic verification tools at once (`Promise.all`) and streams each result and latency back to the UI as it finishes.
3. **Follow-Up Checks:** If Turn 1 uncovers another domain, redirect, or ATS link, the agent runs an additional turn to cross-check the new lead.
4. **Structured Report & Follow-Up Analyzer:** Synthesizes a Zod-validated 0–100 trust score, evidence table with source links, ghost-job posting age check, red/green flags, questions to ask before sharing personal info, a draft verification message, and a follow-up reply checker.

```mermaid
flowchart TD
    UI["Web UI (URL / Text / Screenshot)"] -->|"POST /api/investigate (SSE)"| API["Next.js Route Handler"]
    API --> Guard["SSRF Guard + Zod Validation + Rate Limiter"]
    Guard --> Loop["ReAct Agent Loop (src/lib/agent/orchestrator.ts)"]
    Loop <-->|"Function Calling (Turns 1..5)"| Gemini["Gemini API (@google/genai)"]
    Loop --> Tools["Parallel Tool Executor"]
    Tools --> T1["fetch_webpage"]
    Tools --> T2["inspect_domain_rdap"]
    Tools --> T3["check_email_and_dns"]
    Tools --> T4["inspect_ssl_certificate"]
    Tools --> T5["check_official_ats_boards"]
    Tools --> T6["probe_company_careers"]
    Tools --> T7["verify_physical_address"]
    Tools --> T8["search_web_reputation"]
    Loop -->|"SSE Stream"| Results["Results + Agent Activity Log"]
    Results --> FollowUp["POST /api/followup"]
```

## Live Verification Tools

All 8 tools run server-side in Next.js without paid third-party APIs or external databases:

| Tool | Source | Purpose |
| :--- | :--- | :--- |
| `fetch_webpage` | SSRF-checked `fetch` + `cheerio` | Follows redirects, extracts emails, apply links, off-platform chat links (Telegram/WhatsApp/Google Forms), and ATS links |
| `inspect_domain_rdap` | `rdap.org` | Checks domain registration status, exact registration date, domain age, and registrar |
| `check_email_and_dns` | Node `dns.promises` | Checks MX, SPF, DMARC, A records, disposable/webmail providers, and brand impersonation / typosquatting |
| `inspect_ssl_certificate` | Node `tls.connect` | Verifies TLS certificate validity, issuer, and age on port 443 |
| `check_official_ats_boards` | Greenhouse, Lever & Ashby public APIs | Verifies if a claimed job exists on the company's official job board and checks posting age for ghost-job risk |
| `probe_company_careers` | Live company `/`, `/careers`, `/jobs` | Confirms the company site is active and discovers linked ATS boards |
| `verify_physical_address` | OpenStreetMap Nominatim | Confirms claimed office/rental addresses exist and checks building category |
| `search_web_reputation` | Gemini Search grounding (+ HN/Wikipedia fallback) | Looks up scam reports, official domains, and company reputation |

## Tech Stack

- **Framework:** Next.js 16 (App Router, TypeScript), React 19, Tailwind CSS v4
- **AI SDK:** `@google/genai`
- **Parsing & Validation:** `cheerio`, `zod`
- **Testing:** `vitest`, `tsx`
- **Hosting:** Vercel (Hobby tier, stateless with browser `localStorage` case history)

## Local Setup

### Prerequisites
- Node.js 20+
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### Run Locally
```bash
npm install
cp .env.example .env.local
# Add GEMINI_API_KEY in .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and try one of the built-in sample cases or paste your own listing.

> **macOS Homebrew Node note:** If local HTTPS tool calls fail with `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`, start with `NODE_OPTIONS=--use-bundled-ca npm run dev`.

## Deploying to Vercel

1. Import this repository in [vercel.com/new](https://vercel.com/new).
2. Add Environment Variables:
   - `GEMINI_API_KEY`: your Gemini API key
   - `GEMINI_MODEL` *(optional)*: `gemini-3.5-flash-lite`
3. Deploy. No database setup is required.

## Tests

```bash
npm run typecheck
npm run lint
npm test
npm run test:live-tools
npm run build
```

## Disclosure

Part of the work on this project included the use of AI tools.
