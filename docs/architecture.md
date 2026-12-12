# Architecture — Automated Serverless Invoice & PDF Generation

**Category:** 3 — Event-Driven & Serverless Processing System
**Status:** Design — no code written yet.

## 1. System overview

```
User (browser)
   │  HTTPS
   ▼
┌─────────────────────────────┐
│ Azure Static Web Apps (Free)│  React + Vite + Tailwind
│  – serves the form          │
│  – calls /api/*             │
└──────────────┬──────────────┘
               │ POST /api/invoices
               ▼
┌─────────────────────────────┐
│ Function App (Consumption)  │  Python 3.11
│ ① SubmitInvoice (HTTP)      │  validate → invoiceId
│    → Queue Storage          │  → Table Storage: queued
│ ② GetStatus (HTTP)          │  read Table Storage
│    → Blob SAS (15 min)      │  → return downloadUrl
│ ③ GeneratePdf (Queue)       │  fpdf2 → Blob Storage
│    → Table Storage: ready   │  → App Insights events
└──────────────┬──────────────┘
               │
      ┌────────┴────────┐
      ▼                 ▼
 Queue Storage    Blob Storage (private)
 invoice-requests  container: invoices
      │            invoices/2026/12/INV-….pdf
      ▼
 Table Storage
 InvoiceJobs (status)
      │
      ▼
 Application Insights
 (requests, traces, metrics)
```

Everything lives in **one Resource Group: `rg-serverless-invoice`**.
No VM, no SQL Database, no App Service plan.

## 2. Components

| Component | Azure service | Tier | Purpose |
|-----------|---------------|------|---------|
| Frontend hosting | Azure Static Web Apps | Free | Serves React app; built-in CI/CD from GitHub |
| API + worker host | Azure Functions | Consumption (Python 3.11) | HTTP trigger, queue trigger, status endpoint |
| Queue | Azure Queue Storage | Standard | Decouples submit from PDF generation; `invoice-requests` |
| PDF storage | Azure Blob Storage | Standard, Hot tier | Private container `invoices` |
| Job status | Azure Table Storage | Standard | Table `InvoiceJobs`: `queued → processing → ready / failed` |
| Monitoring | Application Insights | Free (5 GB/month) | Requests, dependencies, custom events, Live Metrics |
| Secrets | Function App settings (+ Key Vault if the team wants it later) | — | Storage connection string; never in code or Git |
| CI/CD | GitHub Actions | — | Deploy frontend + Functions on push to `main` |

## 3. End-to-end flow (step by step)

1. User submits the form. Frontend `POST /api/invoices` with the
   invoice JSON (see `api-and-data.md`).
2. `SubmitInvoice` (HTTP trigger):
   - Validates every field; returns `400` with field errors if invalid.
   - Generates `invoiceId`, e.g. `INV-20261209-0001`
     (date + zero-padded sequence — sequence kept in Table Storage so
     two submits on the same day do not collide).
   - Writes a row to `InvoiceJobs` with status `queued`.
   - Puts one JSON message on queue `invoice-requests`.
   - Returns `202 Accepted` + `{ invoiceId, statusUrl }` immediately.
     It does **not** wait for the PDF.
3. `GeneratePdf` (Queue trigger) fires automatically:
   - Updates status to `processing`.
   - Checks Blob Storage: if `invoices/2026/12/<invoiceId>.pdf`
     already exists, skips regeneration (idempotency).
   - Generates the PDF with fpdf2 from the queued data.
   - Uploads to Blob Storage, `Content-Type: application/pdf`.
   - Updates status to `ready` (+ blob path + finished time).
   - Emits Application Insights events: `PdfGenerated`,
     `PdfGenerationTimeMs`.
   - On exception: logs the error, status → `failed`, message is
     retried by the queue runtime (max 5 attempts), then moved to
     the poison queue `invoice-requests-poison`.
4. Frontend polls `GET /api/invoices/{invoiceId}/status` every 2 s
   (max 60 s, then shows "still processing"):
   - `queued` / `processing` → keep polling.
   - `ready` → `GetStatus` creates a **SAS token (15 min, read-only,
     single blob)** and returns `downloadUrl`.
   - `failed` → frontend shows the failed state.
5. User clicks Download. The browser downloads the PDF directly from
   Blob Storage via the SAS URL. The SAS expires after 15 minutes.

## 4. Data

### Queue message (JSON, < 64 KB — enforced by validation)
```json
{
  "invoiceId": "INV-20261209-0001",
  "seller": { "name": "Glow Box", "email": "glowbox190@gmail.com", "phone": "03287725645", "address": "Lahore, Pakistan" },
  "buyer": { "name": "Ali Raza", "email": "ali@example.com", "address": "Johar Town, Lahore" },
  "invoiceDate": "2026-12-09",
  "dueDate": "2026-12-16",
  "currency": "PKR",
  "items": [ { "description": "Silver Necklace", "qty": 2, "rate": 5000 } ],
  "taxPercent": 0,
  "discount": 0,
  "notes": "Thank you for your business."
}
```

### Blob layout
```
invoices/
  2026/
    12/
      INV-20261209-0001.pdf
      INV-20261209-0002.pdf
```

### Table Storage — `InvoiceJobs`
PartitionKey = invoice date (`2026-12-09`), RowKey = `invoiceId`.
Columns: `status`, `createdAt`, `processingStartedAt`, `finishedAt`,
`blobPath`, `error` (only when failed).

## 5. Well-Architected Framework (4 pillars — guidelines need ≥ 3)

| Pillar | What we do | Trade-off |
|--------|-----------|-----------|
| **Cost Optimization** | Consumption plan (pay per execution, first 1M free); Free Static Web Apps; Hot Blob tier only, no SQL; $80 budget + 50/75/90% alerts | Cold starts are slower than a warm server — accepted, because cost is near $0 |
| **Reliability** | Queue decouples submit from generation — a slow PDF never blocks the form; 5 queue retries + poison queue; idempotent generation; status in Table Storage survives a Function restart | No multi-region redundancy — a single-region design is fine for a semester project and keeps cost at $0 |
| **Security** | Blob container private; SAS is read-only, single-blob, 15 min; input validation + size limits on every request; secrets only in Function App settings, never in Git; CORS allow-list = the Static Web App origin only | No user login in v1 — anyone with the form URL can submit. Accepted for the demo; Entra ID is the documented next step |
| **Operational Excellence** | GitHub Actions deploys on push to `main`; Application Insights on every Function (requests, traces, custom events); one Resource Group so cleanup is one delete | No staging slot in v1 — deploys go straight to production; mitigated by testing locally first (`func start`) |

## 6. Scaling & limits

- Functions Consumption scales out automatically per queue message;
  20 invoices at once = 20 parallel workers (within the plan's limits).
- Queue message limit 64 KB → max 20 line items, enforced in validation.
- Blob Storage and Table Storage scale without code changes.
- Known limit: Consumption-plan cold start (a few seconds after idle).
  Warm up with one test invoice before the defence demo.

## 7. Failure modes

| Failure | What happens | User sees |
|---------|--------------|-----------|
| Invalid form data | HTTP trigger returns `400` | Field errors, form kept |
| Queue Storage down | Submit fails, nothing queued | "Could not submit — try again" |
| PDF generation throws | Retry ×5, then poison queue, status `failed` | "Something went wrong — try again" |
| Blob upload fails | Status stays `processing`, then `failed` after retries | Timeout / failed state |
| SAS generation fails | Status is `ready` but no link | "Ready, but the link failed — check status again" |
| Function cold start | First request after idle is slow (seconds) | Polling continues; no error shown |

## 8. Alternatives considered (and why not)

| Alternative | Rejected because |
|-------------|------------------|
| Express API on App Service (B1) | A server to pay for and manage; breaks the pure-serverless story of Category 3 |
| WeasyPrint / HTML-to-PDF | Needs system libraries unavailable on the Consumption plan |
| SQL Database for job status | Cost + migrations for a single status field; Table Storage does it for ~$0 |
| Email the PDF to the buyer | Needs an email service + secrets; out of scope for v1 |
| Generate the PDF in the browser | Violates the brief — PDF generation must be the background worker's job, or there is no event-driven demo |

## 9. Deployment topology

- **Production only in v1:** one Function App, one Storage account,
  one Static Web App, one Application Insights instance — all in
  `rg-serverless-invoice`, region **Central India / UAE North**
  (pick the nearest region with Functions + Static Web Apps; record
  the choice in `azure-final-guide.md` — do not leave it undecided at deploy).
- **Local dev:** Azurite (local Storage emulator) + `func start` +
  `npm run dev`; no Azure spend while coding.
- **CI/CD:** two GitHub Actions workflows — `deploy-frontend.yml`
  (Static Web Apps) and `deploy-functions.yml` (Python Function App).
  Push to `main` = deploy. See `azure-final-guide.md` Step 7.

## 10. Naming conventions

| Resource | Name |
|----------|------|
| Resource Group | `rg-serverless-invoice` |
| Storage account | `stinvoice<unique>` (lowercase, globally unique — add 4 random digits) |
| Function App | `func-invoice-pdf` |
| Static Web App | `swa-invoice-generator` |
| Application Insights | `appi-invoice-pdf` |
| Queue | `invoice-requests` (+ poison: `invoice-requests-poison`) |
| Blob container | `invoices` (private) |
| Table | `InvoiceJobs` |
