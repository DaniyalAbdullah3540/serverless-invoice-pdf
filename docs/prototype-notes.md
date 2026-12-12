# Prototype understanding — serverless-invoice-pdf-prototype.html

Source: `workspace/user/files/serverless-invoice-pdf-prototype.html`
(copied to `workspace/serverless-invoice-project/prototype.html`)
Uploaded by Daniyal 2026-12-12. This prototype is the design to follow.
Do NOT replace it with the older `design.md` layout or the earlier
Azure flow strip mockup.

## Look
- Page bg `#EDF2F7` with a faint 34px grid. Font Public Sans; numbers /
  invoice id in IBM Plex Mono.
- Hero: navy `#0A2540`, rounded 24px, faint concentric circles top-right,
  5px azure→cyan gradient bar at the bottom edge.
  - H1 "Create your invoice", subtitle "Fill in the seller, buyer and
    item details, check the totals, then generate a clean PDF ready to
    send to your client."
  - 3-step journey with dashed connector: Fill the details / Generate
    the PDF / Download & send.
  - Right: white Live invoice summary panel — invoice number (mono,
    azure), Grand total (large), Items count, Due date, PDF status pill
    (Waiting to generate → Queued → Processing → Ready to download).
- Cards white, radius 18px, soft shadow, numbered section chips
  01–06 in light azure. Desktop 2 columns (7fr form / 5fr sticky side);
  mobile single column, hero stacks.

## Form (exact fields + sample data)
1. Seller — Business name* "Example Store, Lahore", Email*
   "hello@example.com", Phone "0300-0000000", Address
   "Main Boulevard, Lahore".
2. Buyer — Client name* "Ali Raza", Email* "ali@example.com",
   Address "Gulberg, Lahore".
3. Invoice details — Invoice number readonly auto
   `INV-YYYYMMDD-0001`, Currency readonly PKR, Invoice date today*,
   Due date today+14*.
4. Items — Description / Qty / Rate (PKR) / Amount, add/remove,
   min 1 max 20. Samples: "Logo design" 1×15000,
   "Business cards printing" 2×2500. Live amount per row.
   Mobile: description full width, then qty / rate / amount row.
5. Totals — dark navy card, right sticky column: Subtotal, Discount
   (PKR) input, Tax (%) input, Tax amount, Grand total in cyan.
   Tax = (subtotal − discount) × tax%.
6. Notes — textarea, default "Please pay by bank transfer and share
   the receipt."

## Behaviour
- Live summary + totals update on every input. Validation inline with
  red errors under fields (seller/buyer email required + valid, dates
  required, due ≥ invoice, item desc/qty>0/rate, discount ≤ subtotal,
  tax 0–100). First bad field focused. Form data kept on error.
- Generate Invoice PDF (azure button) → simulated flow: Queued
  (spinner, amber) → Processing at 1.4s → Ready at 2.8s (green,
  "✓ Your invoice is ready", steps Queued/Processing/Ready all done).
  Summary status pill stays in sync. Button disabled "Generating…"
  during the flow.
- Ready: Download PDF (green) + "Link expires in 15 minutes".
  Download produces a real A4 PDF in the browser (mockup only; real
  project = Python Azure Function worker). Filename `<invoiceId>.pdf`.
- After ready, a Generated invoice preview appears below: A4 sheet,
  azure top border, seller left, INVOICE + number/dates right,
  Billed To, navy table header, totals (discount/tax rows only if >0),
  notes, "Thank you for your business."

## High-quality + animation upgrade (requested 2026-12-12)
Keep the exact layout, fields, sample data, colours and flow above.
Elevate only polish/animation:
- Entrance: hero, summary panel and cards fade/slide in staggered on
  load; journey connector draws in.
- Scroll reveal for cards below the fold (once, subtle).
- Animated number count for grand total / summary total on change.
- Item rows animate in on add, out on remove (height/opacity).
- Generate flow: progress line animates Queued → Processing → Ready,
  status card transitions colour smoothly, ready check pops in,
  preview sheet slides/fades in.
- Buttons/inputs: smooth hover, focus ring, pressed states.
- Respect prefers-reduced-motion. No extra features, no Azure flow
  strip, no dashboard/login/history. Mobile must stay clean at 390px.
