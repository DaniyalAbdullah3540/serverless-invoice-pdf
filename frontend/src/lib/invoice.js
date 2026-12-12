// Shared invoice logic for the frontend: formatting, totals, validation,
// the API client (real Azure mode) and the in-browser PDF (demo mode).
// The Python backend mirrors these validation rules in
// functions/shared/validation.py — keep the two in sync.

export const MAX_ITEMS = 20;

const pad = (n) => (n < 10 ? '0' : '') + n;

export function isoDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + days));
}

export function todayIso() {
  return isoDate(new Date());
}

/** INV-YYYYMMDD-0001 for today. The backend generates the real id. */
export function defaultInvoiceNumber() {
  const t = new Date();
  return `INV-${t.getFullYear()}${pad(t.getMonth() + 1)}${pad(t.getDate())}-0001`;
}

export function fmt(n) {
  return (
    'PKR ' +
    Number(n || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function fmtNum(n) {
  return Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function prettyDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

const num = (v) => {
  const n = parseFloat(v);
  return Number.isNaN(n) ? 0 : n;
};

/** Totals are always derived, never stored: tax applies after discount. */
export function computeTotals(items, discount, taxPercent) {
  const subtotal = items.reduce((sum, i) => sum + num(i.qty) * num(i.rate), 0);
  const discountValue = Math.max(0, num(discount));
  const taxPct = Math.max(0, num(taxPercent));
  const taxable = Math.max(0, subtotal - discountValue);
  const tax = (taxable * taxPct) / 100;
  return { subtotal, discount: discountValue, taxPercent: taxPct, tax, grand: taxable + tax };
}

const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/**
 * Validate the whole form. Returns { errors, itemErrors } where errors is
 * keyed by field name and itemErrors is an array parallel to items.
 */
export function validateInvoice(form) {
  const errors = {};
  const { seller, buyer, invoiceDate, dueDate, items, discount, taxPercent } = form;

  if (!seller.name.trim()) errors.sellerName = 'Business name is required.';
  if (!emailOk(seller.email.trim())) errors.sellerEmail = 'Enter a valid email address.';
  if (!buyer.name.trim()) errors.buyerName = 'Client name is required.';
  if (!emailOk(buyer.email.trim())) errors.buyerEmail = 'Enter a valid email address.';
  if (!invoiceDate) errors.invoiceDate = 'Invoice date is required.';
  if (!dueDate) errors.dueDate = 'Due date is required.';
  else if (invoiceDate && dueDate < invoiceDate)
    errors.dueDate = 'Due date cannot be before the invoice date.';

  const itemErrors = items.map((item) => {
    const e = {};
    if (!item.description.trim()) e.description = 'Description is required.';
    if (!(num(item.qty) > 0)) e.qty = 'Qty must be more than 0.';
    else if (num(item.qty) > 10000) e.qty = 'Qty is too large.';
    if (item.rate === '' || item.rate === null || item.rate === undefined)
      e.rate = 'Enter a rate.';
    else if (num(item.rate) < 0 || num(item.rate) > 10000000) e.rate = 'Enter a valid rate.';
    return e;
  });
  if (items.length < 1 || items.length > MAX_ITEMS)
    errors.items = `Add between 1 and ${MAX_ITEMS} items.`;

  const { subtotal } = computeTotals(items, discount, taxPercent);
  if (num(discount) < 0) errors.discount = 'Discount cannot be negative.';
  else if (num(discount) > subtotal)
    errors.discount = 'Discount cannot be more than the subtotal.';
  if (num(taxPercent) < 0 || num(taxPercent) > 100)
    errors.taxPercent = 'Tax must be between 0 and 100%.';

  const valid =
    Object.keys(errors).length === 0 && itemErrors.every((e) => Object.keys(e).length === 0);
  return { valid, errors, itemErrors };
}

/** Shape sent to POST /api/invoices (see docs/api-and-data.md). */
export function toApiPayload(form) {
  return {
    seller: {
      name: form.seller.name.trim(),
      email: form.seller.email.trim(),
      phone: form.seller.phone.trim(),
      address: form.seller.address.trim(),
    },
    buyer: {
      name: form.buyer.name.trim(),
      email: form.buyer.email.trim(),
      address: form.buyer.address.trim(),
    },
    invoiceDate: form.invoiceDate,
    dueDate: form.dueDate,
    currency: 'PKR',
    items: form.items.map((i) => ({
      description: i.description.trim(),
      qty: num(i.qty),
      rate: num(i.rate),
    })),
    taxPercent: num(form.taxPercent),
    discount: num(form.discount),
    notes: form.notes.trim(),
  };
}

/** Immutable copy used for the preview sheet and the demo PDF. */
export function takeSnapshot(form, invoiceId) {
  const totals = computeTotals(form.items, form.discount, form.taxPercent);
  return {
    id: invoiceId,
    seller: { ...form.seller },
    buyer: { ...form.buyer },
    invoiceDate: form.invoiceDate,
    dueDate: form.dueDate,
    items: form.items.map((i) => ({
      description: i.description.trim(),
      qty: num(i.qty),
      rate: num(i.rate),
      amount: num(i.qty) * num(i.rate),
    })),
    ...totals,
    notes: form.notes.trim(),
  };
}

// ---------------------------------------------------------------------------
// Real API mode (VITE_API_BASE_URL set): submit -> queue -> poll -> SAS link.
// ---------------------------------------------------------------------------

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export async function submitInvoice(form) {
  const res = await fetch(`${API_BASE}/api/invoices`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toApiPayload(form)),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || 'Could not submit the invoice. Please try again.');
    err.fields = data.fields || null;
    throw err;
  }
  return data; // { invoiceId, status, statusUrl }
}

export async function fetchStatus(invoiceId) {
  const res = await fetch(`${API_BASE}/api/invoices/${encodeURIComponent(invoiceId)}/status`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Could not check the invoice status.');
  return data; // { invoiceId, status, downloadUrl?, expiresInMinutes? }
}

// ---------------------------------------------------------------------------
// Demo mode PDF: a small dependency-free A4 PDF writer, ported from
// prototype.html. In the real flow the Python worker (fpdf2) does this.
// ---------------------------------------------------------------------------

function pdfEscape(s) {
  return String(s)
    .replace(/[^\x20-\x7E]/g, '-')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function buildInvoicePdf(s) {
  const lines = [];
  const text = (x, yTop, size, bold, str, rightEdge) => {
    const w = String(str).length * size * (bold ? 0.58 : 0.52);
    const tx = rightEdge ? rightEdge - w : x;
    lines.push(
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${tx.toFixed(1)} ${(842 - yTop).toFixed(1)} Td (${pdfEscape(str)}) Tj ET`,
    );
  };
  const rect = (x, yTop, w, h, gray) => {
    lines.push(`${gray} g ${x} ${842 - yTop - h} ${w} ${h} re f 0 g`);
  };
  const L = 52;
  const R = 543;

  text(L, 66, 18, true, s.seller.name);
  let y = 86;
  [s.seller.address, s.seller.email, s.seller.phone].filter(Boolean).forEach((m) => {
    text(L, y, 10.5, false, m);
    y += 15;
  });
  text(0, 66, 26, true, 'INVOICE', R);
  text(0, 90, 11, true, s.id, R);
  text(0, 106, 10.5, false, `Issued: ${prettyDate(s.invoiceDate)}`, R);
  text(0, 121, 10.5, false, `Due: ${prettyDate(s.dueDate)}`, R);

  y = Math.max(y, 136) + 34;
  text(L, y, 9, true, 'BILLED TO');
  y += 18;
  text(L, y, 13, true, s.buyer.name);
  y += 16;
  [s.buyer.address, s.buyer.email].filter(Boolean).forEach((m) => {
    text(L, y, 10.5, false, m);
    y += 15;
  });

  y += 16;
  rect(L, y - 14, R - L, 24, '0.07');
  lines.push('1 g');
  text(L + 10, y + 2, 10, true, 'Description');
  text(0, y + 2, 10, true, 'Qty', 360);
  text(0, y + 2, 10, true, 'Rate', 450);
  text(0, y + 2, 10, true, 'Amount', R - 10);
  lines.push('0 g');
  y += 26;
  s.items.forEach((i) => {
    text(L + 10, y, 10.5, false, i.description.length > 42 ? i.description.slice(0, 42) : i.description);
    text(0, y, 10.5, false, String(i.qty), 360);
    text(0, y, 10.5, false, fmt(i.rate), 450);
    text(0, y, 10.5, false, fmt(i.amount), R - 10);
    y += 8;
    rect(L, y, R - L, 0.7, '0.9');
    y += 16;
  });

  y += 10;
  const totalRow = (label, value, bold, size = 11) => {
    text(330, y, size, bold, label);
    text(0, y, size, bold, value, R - 10);
    y += 18;
  };
  totalRow('Subtotal', fmt(s.subtotal), false);
  if (s.discount > 0) totalRow('Discount', `-${fmt(s.discount)}`, false);
  if (s.taxPercent > 0) totalRow(`Tax (${s.taxPercent}%)`, fmt(s.tax), false);
  rect(330, y - 12, R - 330, 1.4, '0.07');
  y += 6;
  totalRow('Grand Total', fmt(s.grand), true, 13);

  if (s.notes) {
    y += 26;
    text(L, y, 9, true, 'NOTES');
    y += 16;
    s.notes.split('\n').forEach((n) => {
      text(L, y, 10.5, false, n);
      y += 15;
    });
  }
  text(0, Math.min(y + 44, 790), 11, false, 'Thank you for your business.', 372);

  const content = lines.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R ' +
      '/Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => {
    pdf += `${('0000000000' + o).slice(-10)} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}
