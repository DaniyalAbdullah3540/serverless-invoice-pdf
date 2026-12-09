# Testing & Defence — Automated Serverless Invoice & PDF Generation

## 1. Test checklist (run before the defence)

### End-to-end
- [ ] Submit a valid invoice (2 items) → status goes
      `queued → processing → ready` → PDF downloads and opens.
- [ ] PDF content check: seller, buyer, items, totals, and grand total
      all match the form. Grand total = sum(qty × rate) − discount + tax.
- [ ] Submit with 20 items → still works, PDF paginates correctly.
- [ ] Submit with 1 item, tax 0, discount 0 → totals correct.

### Validation
- [ ] Empty buyer name → `400`, field error shown, form data kept.
- [ ] Qty 0 / negative rate → `400`.
- [ ] 21 items → rejected with a clear message.
- [ ] Discount ≥ subtotal → rejected.

### Failure
- [ ] Worker forced to fail (bad data in the queue) → status becomes
      `failed` after retries; poison queue gets the message.
- [ ] Same `invoiceId` submitted twice (replay the queue message) →
      only one PDF, no duplicate.
- [ ] Poll for 60 s with the worker stopped → frontend shows
      "still processing", does not crash.

### Performance (record the numbers for the viva)
- [ ] Time from submit to `ready`: ______ s (normal) / ______ s (cold start).
- [ ] PDF size: ______ KB. Queue message size: ______ bytes.

### CI/CD + cost
- [ ] Push to `main` → both GitHub Actions workflows green, live site
      updated without manual steps.
- [ ] Cost Management shows spend < $1; budget $80 with 50/75/90%
      alerts is in place.

## 2. Defence demo script (5 minutes)

Rehearse this once, end-to-end, the day before. Warm up first: submit
one throwaway invoice so the Function is warm.

| Min | Do | Say / show |
|-----|----|-----------|
| 0:00–0:30 | Open the live site (Azure Static Web App URL) | "This is the frontend — React, hosted on Azure Static Web Apps." |
| 0:30–1:30 | Fill the form live (use a real example: 2 items, PKR) and submit | "Submit does not generate the PDF — it validates and queues." Show the `invoiceId` and the `queued` banner. |
| 1:30–2:30 | Open Application Insights → Live Metrics in a second tab while polling | "Watch: the queue trigger fires, `PdfGenerated` appears, processing time is X ms." |
| 2:30–3:30 | The `ready` state appears; click Download, open the PDF | "Private Blob Storage — this link is a 15-minute SAS, not a public file." Show the PDF totals matching the form. |
| 3:30–4:30 | Show the architecture diagram + cost page | "One Resource Group, Consumption plan, spend so far is $__. Budget is $80 with alerts at 50/75/90%." |
| 4:30–5:00 | Show the GitHub repo + a recent Actions run | "Push to main deployed this. No manual deploy." |

Backup plan: if the live demo fails (network, cold start), have a
pre-generated PDF + screenshots of a successful run + the App Insights
logs open in other tabs. Do not debug live for more than 60 seconds.

## 3. Likely viva questions (short answers)

**Why serverless instead of a normal server?**
No server to manage or pay for when idle; Functions scale per invoice
and cost $0 at this volume; the queue decouples submit from generation.

**Why a queue at all? Why not generate the PDF in the HTTP function?**
The HTTP request would block for the whole PDF generation, time out on
slow runs, and fail the user if generation fails. The queue lets the
form return in milliseconds and retries failures automatically.

**Why Queue Storage and not Service Bus?**
Queue Storage is simpler, cheaper, and enough for one message type
with at-least-once delivery. Service Bus would add cost and features
(ordering, sessions) this project does not need.

**What happens if the worker crashes halfway?**
The queue message becomes visible again after the visibility timeout,
is retried up to 5 times, then goes to the poison queue, and the job
status becomes `failed` — visible, not silently lost.

**How is the PDF secure?**
The container is private. The only access is a per-request SAS token:
read-only, one blob, 15 minutes. No login in v1 — that is a stated
limitation, with Entra ID as the next step.

**What did Application Insights show?**
Requests, queue-trigger executions, custom events (`InvoiceSubmitted`,
`PdfGenerated`), processing-time metric, and errors — all visible in
Live Metrics during the demo.

**What would you change with more time?**
Entra ID login, email delivery of the PDF, a second region, and a
staging slot before production deploys.

**How much did it cost?**
Less than $1 expected (Functions free tier + pennies of storage).
Budget was set at $80 with alerts at 50/75/90% from day 1.

## 4. Deliverables checklist

- [ ] Live Azure demo (URL recorded: ____________________)
- [ ] GitHub repo (URL: ____________________) with source + CI/CD YAML
- [ ] Architecture & governance doc (diagram + WAF assessment + cost summary)
- [ ] Application Insights dashboard walkthrough (rehearsed)
