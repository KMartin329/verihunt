# VeriHunt

VeriHunt is an autonomous AI agent that investigates job postings, recruiter emails/DMs, and rental listings to detect ghost jobs, impersonation scams, and fraudulent ads using live infrastructure and public-data verification tools.

## Problem

Job seekers, students, and renters lose huge amounts of time—and often money or sensitive identity documents—to three growing, overlooked issues:

- **Fake recruiter outreach & impersonation scams:** Scammers register lookalike domains (e.g., `company-talent-onboarding.com`), spoof well-known brands, push victims onto Telegram/WhatsApp, and run fake equipment-check or upfront-fee schemes.
- **Ghost jobs:** Listings stay posted on third-party boards for months even when no active requisition exists on the company's official Applicant Tracking System (ATS).
- **Fraudulent rental listings:** Below-market listings pair stolen photos or commercial/non-existent street addresses with free webmail accounts and urgent deposit demands.

Standard AI chatbots cannot reliably detect these threats because they only read surface text—they cannot inspect live RDAP domain registration dates, DNS/MX/SPF/DMARC records, TLS certificates, official ATS job boards, or real-world map data.

## Solution

VeriHunt replaces guesswork with an **autonomous multi-turn investigation agent**. Users can paste a listing URL, raw email/message text, or a screenshot (`Ctrl/Cmd+V`), and VeriHunt:

1. **Plans the investigation** based on the detected category (`job_posting`, `recruiter_outreach`, or `rental_listing`) and extracted entities (including via Gemini Vision for screenshots).
2. **Runs live deterministic tools in parallel** (`Promise.all`)—checking domain age via RDAP, mail authentication & typosquatting via DNS, TLS certificates, live Greenhouse/Lever/Ashby job boards, company career pages, OpenStreetMap addresses, and web reputation.
3. **Pivots autonomously on new leads** in follow-up turns if an earlier check uncovers a hidden redirect, external ATS board slug, or mismatched domain.
4. **Streams every step live** to an interactive dashboard and produces a structured report with a 0–100 Trust Score, ghost-job ATS check, cited evidence table, verification questions, a copyable draft reply, and an interactive follow-up reply checker.

## Implementation & Architecture

VeriHunt is implemented as a stateless **Next.js 16** (App Router, TypeScript) application with a custom multi-turn ReAct orchestrator (`src/lib/agent/orchestrator.ts`) powered by `@google/genai` (defaulting to `gemini-3.5-flash-lite` with automatic multi-model fallback across `gemini-3.5-flash`, `gemini-3.1-flash-lite`, `gemini-4-helium`, and `gemini-3.6-flash` on quota/load/timeout errors) and Server-Sent Events (SSE) streaming.

```mermaid
flowchart TD
    UI["Dashboard UI (URL / Text / Screenshot)"] -->|"POST /api/investigate (SSE)"| API["Next.js Route Handler (maxDuration=60)"]
    API --> Guard["SSRF Guard + Zod Validation + Rate Limiter"]
    Guard --> Loop["ReAct Agent Loop (src/lib/agent/orchestrator.ts)"]
    Loop <-->|"Parallel Function Calling (Turns 1..5)"| Gemini["Gemini API (@google/genai)"]
    Loop --> Tools["Parallel Tool Executor"]
    Tools --> T1["fetch_webpage"]
    Tools --> T2["inspect_domain_rdap"]
    Tools --> T3["check_email_and_dns"]
    Tools --> T4["inspect_ssl_certificate"]
    Tools --> T5["check_official_ats_boards"]
    Tools --> T6["probe_company_careers"]
    Tools --> T7["verify_physical_address"]
    Tools --> T8["search_web_reputation"]
    Loop -->|"SSE Stream: plan / thought / tool_start / tool_result / verdict"| Results["Verdict Dashboard + Live Agent Activity Log"]
    Results --> FollowUp["POST /api/followup (Interactive Reply Checker)"]
```

### Live Verification Tools (Zero Paid APIs)

All 8 tools execute server-side in Node.js with SSRF protection (`src/lib/security/ssrf.ts`), strict per-tool timeouts, and zero paid third-party API keys:

| Tool | Live Data Source | What It Verifies |
| :--- | :--- | :--- |
| `fetch_webpage` | SSRF-guarded `fetch` + `cheerio` | Traces redirects, extracts emails, apply links, off-platform chat/form links (Telegram/WhatsApp/Google Forms), and ATS links |
| `inspect_domain_rdap` | `rdap.org` | Confirms whether a domain is registered, exact registration date, domain age in days, and registrar |
| `check_email_and_dns` | Node `dns.promises` | Checks MX, SPF, DMARC, and A records, detects free/disposable email domains, and runs Levenshtein/brand-impersonation analysis |
| `inspect_ssl_certificate` | Node `tls.connect` (port 443) | Verifies TLS certificate validity, issuer, expiry, and certificate age |
| `check_official_ats_boards` | Greenhouse, Lever & Ashby public JSON APIs | Matches claimed roles against live official job boards and evaluates posting age for ghost-job risk |
| `probe_company_careers` | Live company `/`, `/careers`, `/jobs` | Verifies the official company domain is live and discovers linked ATS boards |
| `verify_physical_address` | OpenStreetMap Nominatim | Confirms claimed office or rental addresses exist and checks building category (`office` vs `residential` vs `post_office`) |
| `search_web_reputation` | Gemini Search grounding (+ HN/Wikipedia fallback) | Searches for scam reports, official company domains, and reputation signals |

### Tech Stack

- **Frontend & Backend:** Next.js 16 (App Router, TypeScript), React 19, Tailwind CSS v4
- **Agent SDK:** `@google/genai`
- **Parsing, Validation & Icons:** `cheerio`, `zod`, `lucide-react`
- **Testing:** `vitest`, `tsx`
- **Deployment:** Vercel (Hobby tier; stateless server with browser `localStorage` case history and Markdown/JSON/PDF export)

## Local Setup

### Prerequisites
- Node.js 20+
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### Run Locally
```bash
npm install
cp .env.example .env.local
# Set GEMINI_API_KEY in .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and try any of the 3 built-in live sample cases or test your own URL, text, or screenshot.

> **macOS Homebrew Node note:** If local HTTPS tool calls report `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`, launch with `NODE_OPTIONS=--use-bundled-ca npm run dev`.

## Deploying to Vercel

1. Import this repository at [vercel.com/new](https://vercel.com/new).
2. Configure Environment Variables:
   - `GEMINI_API_KEY`: your Google AI Studio key
   - `GEMINI_MODEL` *(optional)*: `gemini-3.5-flash-lite` *(automatically falls back across `gemini-3.5-flash` → `gemini-3.1-flash-lite` → `gemini-4-helium` → `gemini-3.6-flash`)*
3. Deploy. No external database or extra service sign-ups are required.

## Tests & Verification

```bash
npm run typecheck
npm run lint
npm test
npm run test:live-tools
npm run build
```

## Disclosure

Part of the work on this project included the use of AI tools.
