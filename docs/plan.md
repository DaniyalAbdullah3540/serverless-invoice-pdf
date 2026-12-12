# Plan — Automated Serverless Invoice & PDF Generation

**Course:** Cloud Computing (BSCS-7E, 7F, 7H, 7J)
**Category:** 3 — Event-Driven & Serverless Processing System
**Platform:** Microsoft Azure
**Source guidelines:** `workspace/user/files/Semester_Project_Guidelines_and_Project_Ideas.pdf`
**Status:** Planning — no code written yet
**Last updated:** 2026-12-09

## 1. What we are building

A user fills in billing / invoice details on a clean React frontend. The
frontend does **not** generate the PDF itself.

Instead:
1. The frontend sends the invoice data to an HTTP-triggered Azure Function.
2. That function validates the data, creates an `invoiceId`, and puts a
   message in **Azure Queue Storage**.
3. A **Python Queue-triggered Azure Function** picks the message up in the
   background, generates a PDF invoice, and uploads it to **Azure Blob
   Storage** (private container).
4. The frontend polls a status endpoint. When the PDF is ready, the status
   endpoint returns a short-lived **SAS download link** (15 minutes).
5. **Application Insights** records every step, so the defence demo can
   show live telemetry.

## 2. Objectives (what "done" means)

- [ ] Live demo on Azure: submit an invoice, watch it queue, get a PDF
      download link — all in under ~10 seconds in normal conditions.
- [ ] No server to manage: Functions Consumption plan, Queue + Blob
      Storage, Static Web Apps. No VM, no App Service plan to keep warm.
- [ ] Total Azure spend well under the **$80 budget cap** (expected < $1).
- [ ] GitHub Actions CI/CD: push to `main` deploys frontend + Functions
      automatically.
- [ ] Architecture diagram with official Azure icons + at least 3
      Well-Architected Framework pillars, with trade-offs written down.
- [ ] Application Insights dashboard showing requests, queue-trigger
      executions, errors, and processing time during the defence.
- [ ] All 4 final deliverables from the guidelines ready (see §9).

## 3. Scope

### In scope
- Invoice form: seller, buyer, invoice number, dates, line items,
  tax %, discount, notes. Currency **PKR** (see Decisions).
- PDF invoice, A4, professional layout (see `design.md`).
- Queue-based async processing, status polling, SAS download.
- Input validation, idempotent PDF generation (same `invoiceId` never
  generates twice), poison-queue handling.
- CI/CD, monitoring, cost budget + alerts, architecture + governance doc.
- Defence demo script + viva Q&A (see `testing-defence.md`).

### Out of scope (do not build now)
- User accounts / login. No auth in v1 — the demo is a public form.
  (Entra ID is listed as a future improvement, not a requirement.)
- Payment collection, emailing the PDF, or storing invoices in a SQL DB.
- Multi-currency, multi-language invoices.
- Editing / deleting an already-generated invoice.

## 4. Locked decisions

| # | Decision | Why |
|---|----------|-----|
| D1 | HTTP trigger is an **Azure Function (Python)**, not Express on App Service | Keeps the whole backend pure serverless, $0, one runtime for both Functions |
| D2 | PDF library is **fpdf2** (not WeasyPrint / HTML-to-PDF) | WeasyPrint needs system libraries not available on the Functions Consumption plan; fpdf2 is pure Python and reliable there |
| D3 | Frontend hosted on **Azure Static Web Apps (Free)** | Whole demo lives on Azure, as the guidelines require; free tier |
| D4 | Job status in **Azure Table Storage** (one table, `InvoiceJobs`) | No SQL, no migrations — but the status endpoint can tell `queued / processing / ready / failed` reliably, and a failed job is visible instead of silently stuck |
| D5 | Blob container is **private**; download only via **SAS, 15 min expiry** | Satisfies the Security pillar; a leaked link stops working quickly |
| D6 | Currency **PKR**, dates **DD/MM/YYYY** | User / audience is in Pakistan |
| D7 | One Resource Group: `rg-serverless-invoice` | Guidelines require a single dedicated Resource Group; easy cleanup |
| D8 | Budget **$80**, alerts at **50% / 75% / 90%** | Mandatory in the guidelines — set on day 1, before any deploy |

Anything marked **TBD** in these docs is a real open question, not a
silent assumption. Do not guess it in code.

## 5. Team & roles — TBD

Fill in names before Phase 0. Suggested split (adjust to your group):

| Role | Owns |
|------|------|
| Subscription Owner | The one member with the $100 Azure for Students subscription; creates the Resource Group, adds others as Contributor in IAM, sets the budget |
| Frontend | React form, polling, download UI, PDF-ready states |
| Functions / Python | HTTP trigger, queue trigger, PDF generation, SAS, Table Storage status |
| Azure / DevOps | Resource setup, GitHub Actions, App Insights, cost tracking |
| Docs / Defence | Architecture diagram, governance doc, demo script, viva prep |

One person can hold two roles. The Subscription Owner must **not** share
their login password — add teammates via IAM Contributor only.

## 6. Phases & timeline

The "1–2 days" estimate in the original idea is realistic for **code
only, working full-time**. With setup, CI/CD, docs, and defence prep,
plan **3–4 working days (~20 hours)**. Do not promise the defence
deliverables in 2 days.

| Phase | Work | Est. |
|-------|------|------|
| **0 — Azure setup** | Resource Group, Storage account, Function App, Static Web App, Application Insights, $80 budget + alerts, IAM Contributor for the team | 2 h |
| **1 — Frontend + submit** | React + Vite + Tailwind form, validation, submit to HTTP trigger, `invoiceId` returned | 4 h |
| **2 — Worker + PDF** | Queue trigger (Python), fpdf2 invoice template, upload to Blob, update Table Storage status | 4 h |
| **3 — Status + download** | Status endpoint, frontend polling, SAS generation (15 min), error / failed states | 3 h |
| **4 — CI/CD + monitoring** | GitHub Actions (frontend + Functions), App Insights events/metrics, Live Metrics check | 3 h |
| **5 — Docs + defence** | Architecture diagram, governance doc, cost summary, demo rehearsal, viva Q&A | 4 h |

**Order matters:** do Phase 0 first (budget + IAM), then build in the
order 1 → 2 → 3. Do not start Phase 5 the night before the defence.

### Milestones
- **M1 (end Phase 1):** Form submits, message lands in the queue (visible
  in Storage Explorer / Portal).
- **M2 (end Phase 2):** A queued message produces a real PDF in Blob Storage.
- **M3 (end Phase 3):** End-to-end in the browser: form → polling →
  download link works.
- **M4 (end Phase 4):** A push to `main` redeploys both parts with no
  manual steps; App Insights shows the full flow.
- **M5 (end Phase 5):** All 4 deliverables ready; demo rehearsed once
  end-to-end.

## 7. Cost plan

| Service | Tier | Expected cost |
|---------|------|---------------|
| Azure Functions | Consumption — first 1M executions/month free | $0 |
| Queue + Blob + Table Storage | Standard, pay-per-use | < $0.10 |
| Static Web Apps | Free | $0 |
| Application Insights | Free tier — 5 GB/month included | $0 |
| **Total (expected)** | | **< $1 for the whole project** |

Rules from the guidelines, enforced from Phase 0:
- Budget **$80** in Cost Management + Billing → Budgets, alerts at
  50% / 75% / 90% to **all** team members.
- Everything inside `rg-serverless-invoice`. Delete test resources
  immediately; never leave a second Function App / Storage account
  running "just in case".
- No VMs, no SQL Database, no paid App Service plan.

## 8. Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| PDF library fails on Functions | Worker crashes, no PDF | Use fpdf2 (pure Python); test the worker on Azure early (M2), not only locally |
| Queue message too large (> 64 KB) | Submit fails | Cap line items at 20; validate size in the HTTP trigger; message holds data only, no files |
| Cold start makes the demo slow | Defence demo looks dead | Warm up with one test invoice before the demo; explain cold start in the viva — it is a known serverless trade-off |
| SAS link shared / leaked | Anyone with the link downloads the PDF | 15-minute expiry, private container, SAS generated per request, never stored |
| One member's $100 credit runs out / subscription lapses | Project stops | Budget alerts on day 1; check remaining credit weekly; keep the design cheap enough that it cannot spike |
| Team edits the live Resource Group by hand | CI/CD and portal drift apart | All deploys go through GitHub Actions after Phase 4; portal changes are for debugging only |
| Frontend on Vercel instead of Azure | Fails "live on Azure" deliverable | Static Web Apps from the start — do not build the demo on Vercel |

## 9. Final deliverables (from the guidelines)

1. **Live Cloud Demonstration** — working app on Azure.
2. **Code & Pipeline Repository** — public/shared GitHub repo with
   source + working CI/CD YAML.
3. **Architecture & Governance Document** — architecture diagram
   (official Azure icons), Well-Architected self-assessment, Azure
   Cost Management & spending summary.
4. **Live Telemetry Walkthrough** — Application Insights dashboard
   showing active request tracking and error logging.

## 10. File map

```
serverless-invoice-project/
  README.md                  — overview + quick start
  docs/
    plan.md                  — this file
    design.md                — UI + PDF design
    architecture.md          — system design, data, WAF, security
    azure-final-guide.md           — Azure cloud final guide
    api-and-data.md          — endpoints, schemas, errors
    testing-defence.md       — test checklist, demo script, viva Q&A
  frontend/                  — React + Vite + Tailwind (to be built)
  functions/                 — Python Azure Functions (to be built)
  .github/workflows/         — CI/CD (to be built)
```

## 11. Open questions — answer before coding

1. Group members + who is the Subscription Owner? (names)
2. Confirm currency PKR and tax handling (GST % or 0 by default)?
3. Invoice number: auto-generated (`INV-20261209-0001`) or typed by
   the user? Recommended: auto-generated.
4. GitHub repo name + who creates it? Recommended:
   `serverless-invoice-pdf` (public or shared with the teacher).
5. Defence date? (Not in the guidelines PDF — confirm with the teacher.)
