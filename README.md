# Automated Serverless Invoice & PDF Generation

**Course:** Cloud Computing (BSCS-7E, 7F, 7H, 7J) — Category 3:
Event-Driven & Serverless Processing System, on Microsoft Azure.

A user fills in invoice details on a React frontend. The request goes
into Azure Queue Storage. A Python Azure Function generates a PDF
invoice in the background, uploads it to Azure Blob Storage, and the
user gets a secure (15-minute SAS) download link. Application Insights
tracks the whole flow for the defence demo.

## Docs

| File | What it is |
|------|-----------|
| `docs/plan.md` | Scope, decisions, phases, timeline, cost, risks, deliverables |
| `docs/design.md` | UI + PDF design, fields, validation, states |
| `docs/architecture.md` | System diagram, data flow, WAF pillars, security, scaling |
| `docs/azure-setup.md` | Numbered Azure setup steps (do this first) |
| `docs/api-and-data.md` | Endpoints, request/response examples, schemas, errors |
| `docs/testing-defence.md` | Test checklist, 5-minute demo script, viva Q&A |

## Stack

- **Frontend:** React + Vite + Tailwind CSS → Azure Static Web Apps (Free)
- **API / worker:** Python Azure Functions (Consumption) — HTTP trigger
  + Queue trigger
- **Queue:** Azure Queue Storage (`invoice-requests`)
- **Storage:** Azure Blob Storage, private container `invoices`
- **Job status:** Azure Table Storage (`InvoiceJobs`)
- **Monitoring:** Application Insights
- **CI/CD:** GitHub Actions
- **PDF:** fpdf2 (pure Python — works on the Consumption plan)

## Status

Planning complete (2026-12-09). No code written yet.
Next step: Phase 0 in `docs/azure-setup.md` — Resource Group, $80 budget
+ alerts, IAM — then Phase 1 (frontend + submit).

## Cost

Expected < $1 total. Budget cap $80, alerts at 50% / 75% / 90%.
