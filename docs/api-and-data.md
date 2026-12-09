# API & Data — Automated Serverless Invoice & PDF Generation

Base URL (production): `https://func-invoice-pdf.azurewebsites.net/api`
Local: `http://localhost:7071/api`

## 1. Endpoints

| Method & path | Trigger | Purpose | Auth |
|---------------|---------|---------|------|
| `POST /api/invoices` | HTTP (`SubmitInvoice`) | Validate, create `invoiceId`, enqueue, return `202` | Anonymous in v1 (validation + rate limits only — see §5) |
| `GET /api/invoices/{invoiceId}/status` | HTTP (`GetStatus`) | Return job status; if `ready`, return SAS `downloadUrl` | Anonymous in v1 |
| Queue `invoice-requests` | Queue (`GeneratePdf`) | Generate PDF → Blob → status `ready` | Internal only |

There is deliberately **no** `GET /api/invoices` list endpoint and no
delete endpoint in v1.

## 2. POST /api/invoices

### Request (JSON)
```json
{
  "seller": { "name": "Glow Box", "email": "glowbox190@gmail.com", "phone": "03287725645", "address": "Lahore, Pakistan" },
  "buyer": { "name": "Ali Raza", "email": "ali@example.com", "address": "Johar Town, Lahore" },
  "invoiceDate": "2026-12-09",
  "dueDate": "2026-12-16",
  "currency": "PKR",
  "items": [
    { "description": "Silver Necklace", "qty": 2, "rate": 5000 },
    { "description": "Gift Box", "qty": 1, "rate": 500 }
  ],
  "taxPercent": 0,
  "discount": 0,
  "notes": "Thank you for your business."
}
```

Validation (same rules as `design.md` §2): seller name and buyer name
required; 1–20 items; qty 0.01–10,000; rate 0–10,000,000; tax 0–100;
discount ≥ 0 and < subtotal; total JSON < 64 KB (queue limit).

### Success — `202 Accepted`
```json
{
  "invoiceId": "INV-20261209-0001",
  "status": "queued",
  "statusUrl": "/api/invoices/INV-20261209-0001/status"
}
```

### Error — `400 Bad Request`
```json
{
  "error": "validation_failed",
  "fields": { "buyer.name": "Buyer name is required", "items[0].qty": "Qty must be greater than 0" }
}
```

### Error — `500`
```json
{ "error": "submit_failed", "message": "Could not queue the invoice. Please try again." }
```
Do not leak storage / stack details in the response — log them to
Application Insights instead.

## 3. GET /api/invoices/{invoiceId}/status

### `queued` / `processing` — `200`
```json
{ "invoiceId": "INV-20261209-0001", "status": "queued", "createdAt": "2026-12-09T07:00:00Z" }
```

### `ready` — `200`
```json
{
  "invoiceId": "INV-20261209-0001",
  "status": "ready",
  "downloadUrl": "https://stinvoiceXXXX.blob.core.windows.net/invoices/2026/12/INV-20261209-0001.pdf?sv=...&se=...&sig=...",
  "expiresInMinutes": 15
}
```
The SAS is generated fresh on **every** status call while the job is
`ready` — a new 15-minute window each time. The blob itself is never
public.

### `failed` — `200`
```json
{ "invoiceId": "INV-20261209-0001", "status": "failed", "error": "PDF generation failed. Please resubmit." }
```

### Unknown id — `404`
```json
{ "error": "not_found", "message": "No invoice with this ID." }
```

## 4. Queue message

Same JSON as the POST body, plus `invoiceId` at the top level (see
`architecture.md` §4). One message = one invoice. The worker must be
idempotent: if the blob already exists, skip regeneration and mark
`ready`.

## 5. Security notes

- CORS: allow only the Static Web App origin. No `*` in production.
- Body size limit: reject requests > 64 KB before validation.
- No secrets in code, no connection strings in Git. Function App
  settings only.
- SAS: read-only (`r`), single blob, 15-minute expiry, HTTPS only.
- Rate limiting: Functions Consumption has no built-in per-IP throttle
  in v1 — note it as a known limitation in the governance doc; do not
  claim a limit that does not exist.
