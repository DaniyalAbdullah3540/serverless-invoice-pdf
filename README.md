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
| `docs/azure-final-guide.md` | Azure cloud final guide for the team member (do this first) |
| `docs/api-and-data.md` | Endpoints, request/response examples, schemas, errors |
| `docs/testing-defence.md` | Test checklist, 5-minute demo script, viva Q&A |
| `docs/prototype-notes.md` | What the approved HTML prototype does, section by section |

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

Code written (2026-12-12): React + Vite + Tailwind frontend in
`frontend/`, Python Azure Functions in `functions/`, GitHub Actions
workflows in `.github/workflows/`. The Azure resources themselves still
need Phase 0 in `docs/azure-final-guide.md` — Resource Group, $80 budget +
alerts, IAM, Storage, Function App, Static Web App — before the real
serverless flow can run end to end.

### Two frontend modes

- **Demo mode (default):** if `VITE_API_BASE_URL` is not set, the form
  simulates the queued → processing → ready flow and generates the PDF
  in the browser. This is what the Vercel preview runs — useful for
  checking the design on a phone, but it is **not** the Azure demo.
- **Real Azure mode:** set `VITE_API_BASE_URL` to the Function App
  origin (see `frontend/.env.example`). Submit then POSTs to
  `/api/invoices`, the Python worker generates the PDF into private Blob
  Storage, and the frontend polls `/api/invoices/{id}/status` for the
  15-minute SAS download link.

> Vercel is only a preview. The final defence demo must run on Azure
> (Static Web Apps + Functions), per the semester project guidelines.

### Run locally

Frontend (demo mode, no backend needed):

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
npm run build      # production build into frontend/dist
```

Backend (needs Azure Functions Core Tools + Azurite):

```bash
# Terminal 1 — local storage emulator (queue + blob + table)
azurite --silent --location ./azurite-data

# Terminal 2 — functions
cd functions
cp local.settings.json.example local.settings.json   # never commit this file
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
func start         # http://localhost:7071/api/invoices
```

Then set `VITE_API_BASE_URL=http://localhost:7071` in
`frontend/.env.local` and restart the frontend to use the real flow
locally. Unit tests for validation/totals/PDF (no Azure needed):

```bash
cd functions
python -m unittest discover -s tests -v
```

## Cost

Expected < $1 total. Budget cap $80, alerts at 50% / 75% / 90%.
