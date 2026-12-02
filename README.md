# Commission Quote App

A Lending Platform web application that lets staff generate commission quotes for loan applications, backed by a Backend-for-Frontend (BFF) and an isolated mock of the third-party vendor Commission Quote API.

---

## How to Run

### Prerequisites
- **Node.js >= 20** and **npm >= 10**

### 1. Copy the environment configuration
```bash
cp .env.example .env
```

> Both `apps/api` and `apps/mock-vendor-api` validate required environment variables on startup and fail fast if `VENDOR_API_KEY` or `MOCK_VENDOR_API_KEY` is missing.

### 2. Install dependencies
```bash
npm install
```

### 3. Start all services (recommended)
```bash
npm run dev
```

This builds the internal packages and starts all three services together:
- **Web App (`apps/web`)**: http://localhost:5173 *(open this in your browser; `/api/*` is proxied to `:4000`)*
- **Lending Platform BFF (`apps/api`)**: http://localhost:4000 (`GET /health`, `POST /api/quotes`)
- **Mock Third-Party Vendor API (`apps/mock-vendor-api`)**: http://localhost:4001 (`GET /health`, `POST /quotes`)

> **Fault simulation:** By default, the mock vendor simulates 15% `503` outages (`MOCK_FAILURE_RATE=0.15`) and 5% slow timeouts (`MOCK_TIMEOUT_RATE=0.05`). Adjust these in `.env` (`0` to disable, `1` to force) and restart `npm run dev`.

<details>
<summary>Alternative: Run each service in its own terminal (or run the production build)</summary>

**Separate dev terminals:**
```bash
npm run build:packages
npm run dev --workspace=@commission-quote/mock-vendor-api
npm run dev --workspace=@commission-quote/api
npm run dev --workspace=@commission-quote/web
```

**Production build & start:**
```bash
npm run build
npm run start --workspace=@commission-quote/mock-vendor-api
npm run start --workspace=@commission-quote/api
npm run preview --workspace=@commission-quote/web
```

</details>

### 4. Run tests, typecheck, and contract checks
```bash
npm test                 # All unit, integration, UI, provider & consumer contract tests (21 tests)
npm run typecheck        # Strict TypeScript check across all 5 workspaces
npm run build            # Production build for all packages and apps
npm run contract:lint    # Lint OpenAPI 3.0 vendor spec with Redocly
npm run contract:check   # Regenerate vendor-contract and fail if generated files drifted
```

---

## System Architecture

```mermaid
flowchart LR
    UI["Web App<br/>React + Vite (:5173)<br/>No API key"]
    BFF["Lending BFF + ACL<br/>Express (:4000)<br/>Validates, injects api-key,<br/>3s timeout, maps errors"]
    Vendor["Mock Vendor API<br/>Express (:4001)<br/>api-key auth, pricing,<br/>fault simulation"]

    UI -->|"POST /api/quotes<br/>(shared Zod)"| BFF
    BFF -->|"POST /quotes + api-key<br/>(OpenAPI 3.0)"| Vendor
```

- **Internal boundary (`web ↔ api`)**: Hand-written Zod schemas in `packages/shared` enforce Lending Platform policy rules on both client and server.
- **External boundary (`api ↔ vendor`)**: Spec-first OpenAPI 3.0 (`contracts/vendor-commission-api.openapi.yaml`) generates `packages/vendor-contract` for the BFF ACL and validates requests on the mock vendor via `express-openapi-validator`.

---

## Key Engineering Choices & Trade-Offs

| Decision | Why | Trade-Off / Next Step |
| :--- | :--- | :--- |
| **Backend proxy (BFF) + single vendor client (`HttpVendorQuoteClient`)** | The browser never calls the vendor directly, so `VENDOR_API_KEY` stays hidden on the server. One client handles the vendor URL, API key, 3-second timeout, and response checks—switching to the real vendor is just an env-var change, and vendor changes won't break the UI. | One extra local server to run (started together by `npm run dev`) and a small mapping layer while field names match 1:1. |
| **OpenAPI for the vendor, Zod internally** | The real vendor might be written in Java, Go, Python, or .NET, so OpenAPI is a shared contract any language can use. Our own frontend and backend are both TypeScript, so a small shared Zod package (`packages/shared`) is simpler and holds our own lending rules (`$1,000–$10M`, 2 decimals). | Generating code from OpenAPI (`orval`) creates extra files to maintain, so `npm run contract:check` guards against drift. |
| **Separate staff login and vendor auth** | Our backend proves who it is to the vendor with a secret `api-key` (checked safely with constant-time SHA-256 in the mock). Staff logging into our app is a separate job, so there is a clean middleware slot ready in `apps/api/src/app.ts`. | Staff SSO/JWT login is intentionally left out of this exercise and ready to plug in for production. |
| **Safe `502` / `504` errors for vendor failures** | If the vendor goes down, times out, rejects our API key (`401`), or returns bad data, we never pass raw vendor errors to staff—we return a clear `502` or `504` with a Reference ID. That avoids confusing users or leaking key details, and treats unexpected vendor `400`s as our own contract bug. | The UI sees a general error message, while engineers can look up the exact cause in server logs using the Reference ID. |
| **Whole-number math (cents + basis points)** | Regular decimal math in JavaScript can cause rounding bugs (like `1.005 * 100`). Turning dollars into whole cents and rates into basis points (`2.50%` = `250`) keeps math exact with no extra libraries, paired with a max-2-decimal input rule. | Great for commission quotes; a full accounting ledger in production should use `decimal.js` or pass amounts in integer cents. |
| **Server-created `x-request-id`** | Our backend generates a fresh random ID (`crypto.randomUUID()`) for every request, forwards it to the vendor, and shows it in the UI on errors. We never trust a browser-sent ID, which prevents fake entries from being injected into server logs. | Does not link to browser-side trace IDs until OpenTelemetry tracing is added later. |

---

## Requirements vs. Assumptions & Pricing Rules

### Rule Ownership
| Rule | Location | Status / Ownership |
| :--- | :--- | :--- |
| Field names (`loanAmount`, `loanTermInMonths`, `riskBand`, `quoteId`, `commissionRate`, `totalCommission`), `riskBand` enum (`LOW`, `MEDIUM`, `HIGH`), `api-key` header | `contracts/vendor-commission-api.openapi.yaml` | **Stated in brief** (agreed contract). |
| `loanAmount > 0` (number), `loanTermInMonths >= 1` (integer), `commissionRate` in `[0, 1]`, `totalCommission >= 0` | `contracts/vendor-commission-api.openapi.yaml` | **Assumptions** needed for a typed spec; would be confirmed with the vendor before go-live. |
| `$1,000–$10,000,000` loan range, `1–360` month term | `packages/shared` (`apps/web` + `apps/api`) | **Lending Platform product policy** (not enforced by the mock vendor). |
| Max 2 decimal places on `loanAmount` (e.g., rejects `1000.005`) | `packages/shared` (`apps/web` + `apps/api`) | Prevents silent cent rounding before sending and avoids `multipleOf: 0.01` float issues in JSON Schema validators. |

### Mock Vendor Commission Formula
- **Base rates**: `LOW = 1.50%` (150 bps), `MEDIUM = 2.50%` (250 bps), `HIGH = 4.00%` (400 bps).
- **Non-cumulative term brackets**:
  - `1–36` months: `+0.00%` (0 bps)
  - `37–60` months: `+0.25%` (25 bps)
  - `61+` months: `+0.50%` (50 bps) — *for example, a 72-month `MEDIUM` loan uses `2.50% + 0.50% = 3.00%` (not `3.25%`)*.

---

## Project Structure

```text
commission-quote-app/
├── .github/workflows/ci.yml                # GitHub Actions CI (lint, drift, typecheck, test, build)
├── contracts/
│   └── vendor-commission-api.openapi.yaml  # Spec-first OpenAPI 3.0 vendor contract
├── scripts/
│   └── check-contract-drift.mjs            # Drift check for CI and local verification
├── packages/
│   ├── vendor-contract/                    # Generated Zod schemas + TS types (from OpenAPI)
│   └── shared/                             # Hand-written Lending Platform schemas (web + api)
└── apps/
    ├── mock-vendor-api/                    # Isolated vendor mock (:4001, express-openapi-validator)
    ├── api/                                # Lending Platform BFF (:4000, ACL + error mapping)
    └── web/                                # React + Vite + CSS Modules UI (:5173)
```

---

## AI Usage Transparency

I designed the architecture, using Gemini (via Antigravity) and Claude as assistants to bounce ideas off and speed up routine boilerplate (such as workspace setup, styling, and test scaffolding). I reviewed, refined, and tested all code locally and take full ownership of the implementation.

---

## What I'd Improve With More Time

### Before Production
- **Staff authentication & authorization**: Plug internal OIDC/JWT middleware into the BFF route slot before `/api/quotes`.
- **Resilience & idempotency**: Add bounded retries with exponential backoff + jitter for transient `503`s/timeouts, a circuit breaker for prolonged vendor outages, and an `Idempotency-Key` header on outbound vendor calls so retries return the same quote cleanly.
- **Observability**: Swap `console.log(JSON.stringify(...))` for `pino` + OpenTelemetry traces and vendor latency/error-rate metrics.
- **Containerization**: Add a `Dockerfile` per service and a `docker-compose.yml` for containerized deployments.

### Next Iterations
- **Consumer-driven contract testing**: Add Pact alongside the OpenAPI spec once the real vendor team begins implementation.
- **Quote persistence & history**: Store generated quotes per loan application so staff can view and compare recent quotes.
