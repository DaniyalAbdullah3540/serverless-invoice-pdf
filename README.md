<div align="center">

# Automated Serverless Invoice & PDF Generation

**An event-driven, serverless invoice system on Microsoft Azure.**
Fill in the billing details, submit, and a Python worker generates a
professional PDF invoice in the background — delivered through a secure,
short-lived download link.

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Python](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)](https://www.python.org)
[![Azure Functions](https://img.shields.io/badge/Azure_Functions-Consumption-0062AD?logo=microsoftazure&logoColor=white)](https://learn.microsoft.com/azure/azure-functions/)
[![Azure Storage](https://img.shields.io/badge/Azure_Queue_%2B_Blob_%2B_Table-Storage-0078D4?logo=microsoftazure&logoColor=white)](https://learn.microsoft.com/azure/storage/)

**[Live Preview](https://serverless-invoice-pdf.vercel.app)** ·
**[Azure Final Guide](docs/azure-final-guide.md)** ·
**[Architecture](docs/architecture.md)** ·
**[API Reference](docs/api-and-data.md)**

Cloud Computing Semester Project · BSCS-7E / 7F / 7H / 7J ·
Category 3 — Event-Driven & Serverless Processing System

</div>

---

## Overview

Most invoice tools generate the PDF inside the web request, blocking the
user until it is done. This project does it the cloud-native way: the
request is **queued**, a **serverless worker** generates the PDF in the
background, and the file is stored in **private cloud storage**. The user
watches the job move through `Queued → Processing → Ready` and downloads
the invoice through a **15-minute SAS link** — no server to manage, and
the whole flow runs on Azure free/consumption tiers for under **$1**.

## Key Features

- **Clean invoice form** — seller, buyer, invoice details, line items,
  discount, tax and notes, with live totals and inline validation
- **Live summary panel** — grand total, item count, due date and PDF
  status update as you type
- **Asynchronous PDF generation** — submit returns instantly; a Python
  Azure Function does the heavy work from a queue
- **Secure downloads** — PDFs live in a private Blob container and are
  only reachable through a read-only, single-file, 15-minute SAS link
- **Job tracking without a database** — invoice status
  (`queued → processing → ready / failed`) in Azure Table Storage
- **Observable by design** — Application Insights tracks every request,
  queue execution and PDF generation for the live defence demo
- **Animated, responsive UI** — staggered entrances, animated totals and
  status transitions, mobile-first down to 390px

## How It Works

```mermaid
flowchart LR
    U([User]) --> FE[React Frontend<br/>Azure Static Web Apps]
    FE -->|POST /api/invoices| HTTP[HTTP Trigger<br/>Azure Function]
    HTTP -->|validate + invoiceId| T[(Table Storage<br/>InvoiceJobs)]
    HTTP -->|enqueue message| Q[Queue Storage<br/>invoice-requests]
    Q --> W[Queue Trigger Worker<br/>Python + fpdf2]
    W -->|upload PDF| B[(Blob Storage<br/>private: invoices)]
    W -->|status = ready| T
    FE -->|poll GET /status| S[Status Function]
    S -->|15-min SAS link| FE
    HTTP -.-> AI[Application Insights]
    W -.-> AI
```

1. The user submits the invoice form.
2. The **HTTP trigger** validates the data, creates an `invoiceId`,
   records the job as `queued`, and places a message on **Queue Storage**.
   It responds immediately with `202 Accepted` — it never waits for the PDF.
3. The **queue-triggered Python worker** picks up the message, generates
   an A4 PDF with **fpdf2**, uploads it to the private **Blob container**,
   and marks the job `ready`. Generation is idempotent, and failed jobs
   are retried by the queue runtime before landing in the poison queue.
4. The frontend polls the **status endpoint** every 2 seconds. When the
   job is ready, it receives a fresh **15-minute SAS download link**.

## Tech Stack

| Layer | Technology | Azure Service |
|-------|-----------|---------------|
| Frontend | React 19, Vite, Tailwind CSS 4 | Azure Static Web Apps (Free) |
| API | Python 3.11, Azure Functions v2 | Azure Functions (Consumption) |
| Background worker | Python, fpdf2 | Azure Functions (Queue trigger) |
| Messaging | JSON queue messages | Azure Queue Storage |
| File storage | Private PDFs, SAS downloads | Azure Blob Storage |
| Job status | Key-value status rows | Azure Table Storage |
| Monitoring | Requests, traces, custom events | Application Insights |
| CI/CD | GitHub Actions | — |

## Project Structure

```text
serverless-invoice-pdf/
├── frontend/                  # React + Vite + Tailwind invoice UI
│   ├── src/
│   │   ├── App.jsx            # Form, live summary, status flow, A4 preview
│   │   ├── index.css          # Design system + animations
│   │   └── lib/invoice.js     # API client, demo mode, browser PDF
│   ├── .env.example           # VITE_API_BASE_URL (see below)
│   └── vercel.json            # SPA rewrite for the Vercel preview
├── functions/                 # Python Azure Functions (backend)
│   ├── function_app.py        # HTTP submit + status, queue PDF worker
│   ├── shared/
│   │   ├── validation.py      # Shared validation + totals logic
│   │   └── pdf.py             # fpdf2 A4 invoice generator
│   ├── tests/test_invoice.py  # Unit tests (no Azure needed)
│   ├── host.json              # Queue + Application Insights settings
│   └── requirements.txt
├── docs/                      # Plan, design, architecture, Azure guide…
├── prototype.html             # Approved HTML design prototype
└── README.md
```

## Getting Started

### Prerequisites

- Node.js 18+ and npm (frontend)
- Python 3.11 (backend)
- [Azure Functions Core Tools](https://learn.microsoft.com/azure/azure-functions/functions-run-local)
  and [Azurite](https://learn.microsoft.com/azure/storage/common/storage-use-azurite)
  (only for running the backend locally)

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
npm run build      # production build into frontend/dist
```

### Backend (local)

```bash
# Terminal 1 — local storage emulator (queue + blob + table)
azurite --silent --location ./azurite-data

# Terminal 2 — Azure Functions
cd functions
cp local.settings.json.example local.settings.json   # never commit this file
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
func start         # http://localhost:7071/api/invoices
```

### Frontend modes

| Mode | When | Behaviour |
|------|------|-----------|
| **Demo** (default) | `VITE_API_BASE_URL` not set | Simulates `Queued → Processing → Ready` and generates the PDF in the browser. This is what the [Vercel preview](https://serverless-invoice-pdf.vercel.app) runs. |
| **Real Azure** | `VITE_API_BASE_URL=https://func-invoice-pdf.azurewebsites.net` | Submits to the HTTP trigger, polls the status endpoint, and downloads the worker-generated PDF via SAS. |

Set the variable in `frontend/.env.local` for local development
(see [`frontend/.env.example`](frontend/.env.example)).

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/invoices` | Validate and queue an invoice. Returns `202` with `invoiceId` and `statusUrl`. |
| `GET` | `/api/invoices/{invoiceId}/status` | Job status. When `ready`, includes a fresh 15-minute SAS `downloadUrl`. |

```http
POST /api/invoices
Content-Type: application/json

{
  "seller": { "name": "Example Store, Lahore", "email": "hello@example.com" },
  "buyer":  { "name": "Ali Raza", "email": "ali@example.com" },
  "invoiceDate": "2026-12-12",
  "dueDate": "2026-12-26",
  "currency": "PKR",
  "items": [
    { "description": "Logo design", "qty": 1, "rate": 15000 },
    { "description": "Business cards printing", "qty": 2, "rate": 2500 }
  ],
  "taxPercent": 0,
  "discount": 0,
  "notes": "Please pay by bank transfer and share the receipt."
}
```

```json
{ "invoiceId": "INV-20261212-0001", "status": "queued",
  "statusUrl": "/api/invoices/INV-20261212-0001/status" }
```

Full schemas, validation rules and error formats:
[`docs/api-and-data.md`](docs/api-and-data.md)

## Deployment

| Target | Purpose | Guide |
|--------|---------|-------|
| **Microsoft Azure** | Final semester-project deployment and defence demo | [`docs/azure-final-guide.md`](docs/azure-final-guide.md) — step-by-step, start to finish |
| **Vercel** | Design preview only (demo mode) | [serverless-invoice-pdf.vercel.app](https://serverless-invoice-pdf.vercel.app) |

> The final defence demo must run on Azure — Static Web Apps +
> Functions + Queue/Blob/Table Storage + Application Insights — per the
> semester project guidelines. The Vercel deployment is a preview of the
> frontend design and is not a substitute for the Azure deployment.

CI/CD runs through GitHub Actions: pushes to `main` deploy the frontend
to Azure Static Web Apps and the backend to Azure Functions. Workflow
files and secret setup are covered in Steps 7 and 10 of the
[Azure Final Guide](docs/azure-final-guide.md).

## Cost & Well-Architected Design

Expected total Azure spend for the whole project: **under $1**, guarded
by a **$80 budget with alerts at 50% / 75% / 90%**.

| Pillar | How this project applies it |
|--------|-----------------------------|
| **Cost Optimization** | Consumption-plan Functions (first 1M executions free), Free Static Web Apps, pay-per-use storage, no VM or SQL database |
| **Reliability** | Queue decouples submit from generation, automatic retries with a poison queue, idempotent PDF generation, durable job status |
| **Security** | Private Blob container, read-only 15-minute SAS links, input validation and size limits, secrets only in app settings / GitHub Secrets, CORS allow-list |
| **Operational Excellence** | GitHub Actions CI/CD, Application Insights telemetry on every step, single Resource Group for clean teardown |

## Testing

```bash
cd functions
python -m unittest discover -s tests -v
```

Unit tests cover invoice totals (including tax-after-discount),
validation rules, and PDF generation — no Azure account required.
The full manual test and defence checklist is in
[`docs/testing-defence.md`](docs/testing-defence.md).

## Documentation

| Document | Contents |
|----------|----------|
| [`docs/azure-final-guide.md`](docs/azure-final-guide.md) | **Start here for Azure** — complete step-by-step cloud setup, deploy, connect and test guide |
| [`docs/plan.md`](docs/plan.md) | Scope, decisions, phases, timeline, risks, deliverables |
| [`docs/design.md`](docs/design.md) | UI and PDF design, fields, validation, states |
| [`docs/architecture.md`](docs/architecture.md) | System design, data flow, security, scaling, trade-offs |
| [`docs/api-and-data.md`](docs/api-and-data.md) | Endpoints, schemas, queue message, error formats |
| [`docs/testing-defence.md`](docs/testing-defence.md) | Test checklist, 5-minute demo script, viva Q&A |
| [`docs/prototype-notes.md`](docs/prototype-notes.md) | The approved HTML prototype, section by section |

## Project Status

- [x] Planning and architecture documents
- [x] Approved UI prototype
- [x] Frontend — React + Vite + Tailwind, animated, responsive
- [x] Backend — Python Azure Functions (submit, status, queue worker)
- [x] Frontend preview deployed on Vercel (demo mode)
- [ ] Azure resources provisioned (Resource Group, Storage, Functions)
- [ ] Backend deployed to Azure and connected to the frontend
- [ ] CI/CD workflows active on GitHub Actions
- [ ] Architecture diagram, governance document and cost summary
- [ ] Live defence demo on Azure with Application Insights telemetry

---

<div align="center">

Built for the Cloud Computing semester project — Category 3:
Event-Driven & Serverless Processing System on Microsoft Azure.

</div>
