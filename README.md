# Commission Quote App

A Lending Platform web application that lets staff generate commission quotes for loan applications, backed by a Backend-for-Frontend (BFF) and an isolated mock of the third-party vendor Commission Quote API.

---

## Visual Overview

### System Architecture (Two Boundaries, Two Tools)

```mermaid
flowchart LR
    subgraph Browser["Browser Zone (No API Key)"]
        UI["Web App<br/>React + Vite (:5173)"]
    end

    subgraph Platform["Lending Platform Server (Trust Boundary)"]
        BFF["Lending BFF<br/>Express (:4000)<br/>Validation + x-request-id<br/>+ Staff Auth Slot (prod)"]
        ACL["HttpVendorQuoteClient (ACL)<br/>Injects api-key + 3s Timeout<br/>Validates Wire JSON"]
        BFF --> ACL
    end

    subgraph External["External Third-Party Vendor (Any Language)"]
        Vendor["Mock Vendor API<br/>Express (:4001)<br/>Constant-Time api-key Auth<br/>Pricing + Fault Sim"]
    end

    Shared["packages/shared<br/>Hand-Written Zod<br/>(Platform Policy Rules)"]
    Spec["contracts/vendor-commission-api.openapi.yaml<br/>OpenAPI 3.0 Source of Truth"]
    Gen["packages/vendor-contract<br/>Generated Zod + TS (orval)"]

    UI -->|"POST /api/quotes"| BFF
    ACL -->|"POST /quotes + Header: api-key"| Vendor

    Shared -.-> UI
    Shared -.-> BFF
    Spec -->|"codegen + drift check"| Gen
    Gen -.-> ACL
    Spec -.->|"express-openapi-validator"| Vendor
```

### End-to-End Request, Auth & Failure Flow

```mermaid
sequenceDiagram
    autonumber
    actor Staff as Lending Staff
    participant Web as Web App (:5173)
    participant BFF as Lending BFF (:4000)
    participant Vendor as Vendor API (:4001)

    Staff->>Web: Enter loanAmount, term, riskBand & click Generate Quote

    alt Invalid Input (Short-Circuit)
        Web-->>Staff: Inline field error (0 network calls made)
        Note over BFF,Vendor: If UI is bypassed, BFF also rejects with 400 before calling Vendor
    else Valid Input
        Web->>BFF: POST /api/quotes (no vendor api-key)
        Note right of Web: Production: Staff SSO/JWT verified at BFF edge
        BFF->>BFF: Validate platform rules & generate server x-request-id
        BFF->>Vendor: POST /quotes + api-key (env) + x-request-id (3s timeout)
        Vendor->>Vendor: Constant-time SHA-256 api-key check & OpenAPI request validation

        alt Vendor Success (200)
            Vendor-->>BFF: 200 { quoteId, commissionRate, totalCommission }
            BFF->>BFF: Validate wire JSON against generated Zod schema
            BFF-->>Web: 200 Quote + x-request-id header
            Web-->>Staff: Display formatted Quote Card
        else Vendor Timeout (> 3s)
            BFF->>BFF: AbortController cancels request & logs timeout
            BFF-->>Web: 504 VENDOR_TIMEOUT + requestId
            Web-->>Staff: Error Banner (Reference ID + Try Again, inputs preserved)
        else Vendor Outage (503) / Bad Key (401) / Contract Drift (400 or Bad JSON)
            Vendor-->>BFF: 503 / 401 / 400 / Malformed body
            BFF->>BFF: Log exact internal cause with requestId (api-key redacted)
            BFF-->>Web: 502 Safe Error + requestId (never leaks key or raw 401)
            Web-->>Staff: Error Banner (Reference ID + Try Again, inputs preserved)
        end
    end
```

---

## Key Engineering Choices & Trade-Offs

| Decision | Why We Chose It | Trade-Off / Production Evolution |
| :--- | :--- | :--- |
| **BFF (`apps/api`) instead of direct browser → vendor calls** | Keeps `VENDOR_API_KEY` strictly server-side, centralizes timeouts/error sanitization, and isolates the UI from third-party API changes. | Adds one local hop/service to run; handled cleanly via one `npm run dev` command. |
| **Two boundaries, two tools** *(OpenAPI externally, shared Zod internally)* | The real vendor may be written in Java, Go, Python, or .NET, so OpenAPI 3.0 is a language-agnostic contract. Internal `web ↔ api` is same-team TypeScript, where hand-written Zod avoids ceremony. | Codegen (`orval`) adds a generated package to commit; guarded by `npm run contract:check` so spec and code cannot silently drift. |
| **Anti-Corruption Layer (`HttpVendorQuoteClient`)** | Centralizes `VENDOR_API_URL`, `api-key` injection, `AbortController` timeouts, wire-response validation, and error mapping—swapping to the real vendor is an env-var change. | Light indirection while field names match 1:1 today; pays off immediately if the real vendor diverges or when adding retries/caching. |
| **Two-hop auth separation** | `api-key` secures BFF → Vendor today (constant-time SHA-256 verification in mock, fail-fast env check). Staff → BFF authentication has a clean middleware plug-in slot in `apps/api/src/app.ts`. | Staff SSO/JWT is intentionally not implemented to stay within the 4-hour scope; documented as a direct production plug-in point. |
| **Unified `502` / `504` upstream error mapping** | Never forwards a misleading vendor `401` to staff or leaks key state; treats vendor `400`/`422` after BFF validation as `VENDOR_CONTRACT_ERROR` (our bug, not user error). | Client sees a coarser `502` status, while operators get the exact root cause in structured server logs keyed by `Reference: <requestId>`. |
| **Integer cents + basis points math** | Avoids binary floating-point rounding traps (like `1.005 * 100`) with zero external dependencies, paired with a max-2-decimal input rule. | Sufficient for quote math; full production financial ledgers should use `decimal.js` or integer minor-unit API contracts. |
| **Server-generated `x-request-id`** | Always generated via `crypto.randomUUID()` on the BFF (never trusted from browser headers), preventing log injection while enabling end-to-end support tracing. | Cannot correlate with client-generated browser trace IDs until OpenTelemetry browser/server propagation is added. |
| **Express 4 + structured JSON `console.log`** | Universally familiar for polyglot live pair-programming, zero dependency bloat, and seamless compatibility with `express-openapi-validator`. | For ultra-high-throughput production microservices, Fastify + `pino` + OpenTelemetry would be a stronger fit. |
| **Manual retry after timeout** | Retrying a timed-out request may create a second quote at the vendor, which is harmless for stateless commission quotes. | State-mutating endpoints (e.g., submitting a loan) would require `Idempotency-Key` headers before retrying. |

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

### 5. Manual verification & simulating failures
- **Happy path (UI)**: Open http://localhost:5173, enter a loan amount (e.g. `250000`), term (`60`), and risk band (`MEDIUM`), and click **Generate Quote**.
- **Validation**: Enter `1000.005` or `-100` to see client-side inline validation block submission before any network call is sent.
- **Simulated vendor outages / timeouts**: By default, `MOCK_FAILURE_RATE=0.15` (15% `503`) and `MOCK_TIMEOUT_RATE=0.05` (5% slow response). Adjust these in `.env` (for example, set `MOCK_FAILURE_RATE=1` to force outages, or `0` to disable faults) and restart `npm run dev`.
- **Verify `api-key` enforcement directly (`curl`)**:
  ```bash
  # Rejected (401) — missing api-key header
  curl -i -X POST http://localhost:4001/quotes \
    -H "Content-Type: application/json" \
    -d '{"loanAmount":250000,"loanTermInMonths":60,"riskBand":"MEDIUM"}'

  # Succeeds (200) via BFF — BFF injects api-key server-side
  curl -i -X POST http://localhost:4000/api/quotes \
    -H "Content-Type: application/json" \
    -d '{"loanAmount":250000,"loanTermInMonths":60,"riskBand":"MEDIUM"}'
  ```

### Environment Variables (`.env`)

| Variable | Default (`.env.example`) | Purpose |
| :--- | :--- | :--- |
| `API_PORT` | `4000` | BFF server port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed browser origin(s) for BFF |
| `VENDOR_API_URL` | `http://localhost:4001` | Base URL of vendor API *(swap to real vendor URL in prod)* |
| `VENDOR_API_KEY` | *(required)* | Secret sent in `api-key` header by BFF *(server-side only)* |
| `VENDOR_TIMEOUT_MS` | `3000` | Outbound vendor HTTP timeout in ms (`504` on expiry) |
| `MOCK_VENDOR_PORT` | `4001` | Mock vendor server port |
| `MOCK_VENDOR_API_KEY` | *(required)* | Expected `api-key` accepted by mock vendor |
| `MOCK_FAILURE_RATE` | `0.15` | Probability (`0`–`1`) of simulated `503` vendor outage |
| `MOCK_TIMEOUT_RATE` | `0.05` | Probability (`0`–`1`) of simulated slow response |
| `MOCK_MIN_LATENCY_MS` / `MOCK_MAX_LATENCY_MS` | `200` / `500` | Simulated normal vendor latency window |
| `MOCK_TIMEOUT_DELAY_MS` | `5000` | Delay used when simulating a timeout |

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

AI tools (Antigravity / Gemini and Claude) were used collaboratively during this challenge:
- **Architecture & trade-off review**: Iterated on the two-boundary architecture (spec-first OpenAPI for the external vendor boundary vs. shared Zod internally), error taxonomy (`502` vs `400`/`500` mappings), requirements-vs-assumptions separation, and basis-points/cents precision.
- **Scaffolding & boilerplate**: Generated initial workspace setup, OpenAPI YAML structure, `orval` configuration, React CSS Modules styling, and test boilerplate.
- **Verification & ownership**: Every architectural decision, generated contract file, error-handling branch, and test assertion was reviewed, refined, and verified locally (`contract:lint`, `contract:check`, `typecheck`, `test`, `build`).

---

## What I'd Improve With More Time

- **Idempotency keys**: Send an `Idempotency-Key` header on outbound vendor calls so retries after timeouts return the same quote cleanly.
- **Resilience patterns**: Configurable bounded retries with exponential backoff + jitter for transient `503`s/timeouts, plus a circuit breaker if the vendor suffers a prolonged outage.
- **Consumer-driven contract testing**: Add Pact alongside the OpenAPI spec once the real vendor team begins implementation.
- **Staff authentication & authorization**: Plug internal OIDC/JWT middleware into the BFF route slot before `/api/quotes`.
- **Observability**: Swap `console.log(JSON.stringify(...))` for `pino` + OpenTelemetry traces and vendor latency/error-rate metrics.
- **Quote persistence & history**: Store generated quotes per loan application so staff can view/compare recent quotes.
- **Containerization & CI**: Add a `Dockerfile` per service, `docker-compose.yml`, and a GitHub Actions workflow running `contract:lint`, `contract:check`, `typecheck`, `test`, and `build`.
