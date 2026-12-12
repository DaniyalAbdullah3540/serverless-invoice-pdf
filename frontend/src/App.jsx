import { useEffect, useMemo, useRef, useState } from 'react';
import {
  API_BASE,
  MAX_ITEMS,
  addDays,
  buildInvoicePdf,
  computeTotals,
  defaultInvoiceNumber,
  fetchStatus,
  fmt,
  fmtNum,
  prettyDate,
  submitInvoice,
  takeSnapshot,
  todayIso,
  validateInvoice,
} from './lib/invoice.js';

// Two modes, same UI (see frontend/.env.example):
//  - Real mode: VITE_API_BASE_URL points at the Azure Function App. Submit
//    POSTs the invoice, the backend queues it, a Python worker generates the
//    PDF in Blob Storage, and we poll the status endpoint for the SAS link.
//  - Demo mode (no API base, e.g. the Vercel preview): the queued ->
//    processing -> ready flow is simulated and the PDF is made in-browser.

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let itemSeq = 0;
const newItem = (description = '', qty = 1, rate = '') => ({
  id: `item-${++itemSeq}`,
  description,
  qty,
  rate,
});

function initialForm() {
  const today = todayIso();
  return {
    seller: {
      name: 'Example Store, Lahore',
      email: 'hello@example.com',
      phone: '0300-0000000',
      address: 'Main Boulevard, Lahore',
    },
    buyer: { name: 'Ali Raza', email: 'ali@example.com', address: 'Gulberg, Lahore' },
    invoiceDate: today,
    dueDate: addDays(today, 14),
    items: [newItem('Logo design', 1, 15000), newItem('Business cards printing', 2, 2500)],
    discount: 0,
    taxPercent: 0,
    notes: 'Please pay by bank transfer and share the receipt.',
  };
}

/** Smoothly count toward the target value (instant if reduced motion). */
function useAnimatedNumber(target) {
  const [value, setValue] = useState(target);
  const fromRef = useRef(target);
  useEffect(() => {
    if (reducedMotion()) {
      fromRef.current = target;
      setValue(target);
      return undefined;
    }
    const from = fromRef.current;
    if (from === target) return undefined;
    const start = performance.now();
    const duration = 450;
    let raf;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = from + (target - from) * eased;
      fromRef.current = current;
      setValue(current);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return value;
}

/** Reveal-on-scroll for the cards below the fold (once, subtle). */
function useReveal() {
  const ref = useRef(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    const els = root.querySelectorAll('.reveal');
    if (reducedMotion() || !('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('revealed'));
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('revealed');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 },
    );
    els.forEach((el) => io.observe(el));
    // Fail-safe: never leave a section hidden if the observer misses it.
    const fallback = setTimeout(
      () => els.forEach((el) => el.classList.add('revealed')),
      2500,
    );
    return () => {
      io.disconnect();
      clearTimeout(fallback);
    };
  }, []);
  return ref;
}

function Field({ id, label, optional, error, children, className = '' }) {
  return (
    <div className={className}>
      <label htmlFor={id}>
        {label} {optional ? <span className="opt">(optional)</span> : null}
      </label>
      {children}
      {error ? (
        <div className="error" id={`err-${id}`}>
          {error}
        </div>
      ) : null}
    </div>
  );
}

function SectionCard({ no, title, hint, desc, children, className = '', delay = 0 }) {
  return (
    <section
      className={`card reveal ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
      aria-label={title}
    >
      <h2>
        <span className="section-no">{no}</span>
        {title} {hint ? <span className="hint">{hint}</span> : null}
      </h2>
      <p className="section-desc">{desc}</p>
      {children}
    </section>
  );
}

const STATUS_LABEL = {
  idle: 'Waiting to generate',
  queued: 'Queued',
  processing: 'Processing',
  ready: 'Ready to download',
  failed: 'Failed',
  timeout: 'Still processing',
};
const PROGRESS = { queued: 33, processing: 66, ready: 100, failed: 100, timeout: 66 };

export default function App() {
  const [form, setForm] = useState(initialForm);
  const [invoiceNumber, setInvoiceNumber] = useState(defaultInvoiceNumber);
  const [errors, setErrors] = useState({});
  const [itemErrors, setItemErrors] = useState([]);
  const [status, setStatus] = useState('idle'); // idle|queued|processing|ready|failed|timeout
  const [snapshot, setSnapshot] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [leavingIds, setLeavingIds] = useState(() => new Set());
  const timersRef = useRef([]);
  const pollRef = useRef(null);
  const statusCardRef = useRef(null);
  const previewRef = useRef(null);
  const formRef = useRef(null);
  const rootRef = useReveal();

  const totals = useMemo(
    () => computeTotals(form.items, form.discount, form.taxPercent),
    [form.items, form.discount, form.taxPercent],
  );
  const animatedGrand = useAnimatedNumber(totals.grand);
  const busy = status === 'queued' || status === 'processing';

  useEffect(
    () => () => {
      timersRef.current.forEach(clearTimeout);
      if (pollRef.current) clearInterval(pollRef.current);
    },
    [],
  );

  const setSeller = (key, value) =>
    setForm((f) => ({ ...f, seller: { ...f.seller, [key]: value } }));
  const setBuyer = (key, value) =>
    setForm((f) => ({ ...f, buyer: { ...f.buyer, [key]: value } }));
  const setItem = (id, key, value) =>
    setForm((f) => ({
      ...f,
      items: f.items.map((i) => (i.id === id ? { ...i, [key]: value } : i)),
    }));

  function addItem() {
    if (form.items.length >= MAX_ITEMS) return;
    const item = newItem('', 1, '');
    setForm((f) => ({ ...f, items: [...f.items, item] }));
    requestAnimationFrame(() => {
      formRef.current
        ?.querySelector(`[data-item-id="${item.id}"] .desc`)
        ?.focus();
    });
  }

  function removeItem(id) {
    if (form.items.length <= 1) return;
    const drop = () =>
      setForm((f) => ({ ...f, items: f.items.filter((i) => i.id !== id) }));
    if (reducedMotion()) {
      drop();
      return;
    }
    setLeavingIds((s) => new Set(s).add(id));
    setTimeout(() => {
      drop();
      setLeavingIds((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
    }, 220);
  }

  function focusFirstError(errs, itemErrs) {
    const fieldOrder = [
      'sellerName', 'sellerEmail', 'buyerName', 'buyerEmail',
      'invoiceDate', 'dueDate', 'discount', 'taxPercent',
    ];
    for (const id of fieldOrder) {
      if (errs[id]) {
        document.getElementById(id)?.focus();
        return;
      }
    }
    const badIndex = itemErrs.findIndex((e) => Object.keys(e).length > 0);
    if (badIndex >= 0) {
      const row = formRef.current?.querySelectorAll('.item-row')[badIndex];
      row?.querySelector('input.invalid')?.focus();
    }
  }

  function scrollToStatus() {
    requestAnimationFrame(() =>
      statusCardRef.current?.scrollIntoView({
        behavior: reducedMotion() ? 'auto' : 'smooth',
        block: 'nearest',
      }),
    );
  }

  function finishReady(snap, url) {
    setSnapshot(snap);
    setDownloadUrl(url);
    setStatus('ready');
    setStatusMessage('');
  }

  function finishFailed(message) {
    setStatus('failed');
    setStatusMessage(message || 'Something went wrong generating the PDF. Please try again.');
  }

  /** Poll the status endpoint every 2s, giving up after 60s (retryable). */
  function pollStatus(invoiceId, snap) {
    const started = Date.now();
    if (pollRef.current) clearInterval(pollRef.current);
    const check = async () => {
      try {
        const data = await fetchStatus(invoiceId);
        if (data.status === 'ready') {
          clearInterval(pollRef.current);
          finishReady(snap, data.downloadUrl || '');
          return;
        }
        if (data.status === 'failed') {
          clearInterval(pollRef.current);
          finishFailed(data.error);
          return;
        }
        setStatus(data.status === 'processing' ? 'processing' : 'queued');
      } catch {
        // Transient network error: keep polling until the 60s budget ends.
      }
      if (Date.now() - started > 60000) {
        clearInterval(pollRef.current);
        setStatus('timeout');
        setStatusMessage('Still processing — check again in a moment.');
      }
    };
    check();
    pollRef.current = setInterval(check, 2000);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const { valid, errors: errs, itemErrors: itemErrs } = validateInvoice(form);
    setErrors(errs);
    setItemErrors(itemErrs);
    if (!valid) {
      focusFirstError(errs, itemErrs);
      return;
    }

    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    setDownloadUrl('');
    setStatusMessage('');
    setStatus('queued');
    scrollToStatus();

    if (API_BASE) {
      // Real serverless flow: HTTP trigger -> queue -> Python worker -> Blob.
      try {
        const { invoiceId } = await submitInvoice(form);
        setInvoiceNumber(invoiceId);
        pollStatus(invoiceId, takeSnapshot(form, invoiceId));
      } catch (err) {
        if (err.fields) {
          // Backend field errors use dotted keys (buyer.name, items[0].qty).
          const keyMap = {
            'seller.name': 'sellerName',
            'seller.email': 'sellerEmail',
            'buyer.name': 'buyerName',
            'buyer.email': 'buyerEmail',
          };
          const mapped = {};
          Object.entries(err.fields).forEach(([key, message]) => {
            mapped[keyMap[key] || key] = message;
          });
          setErrors((prev) => ({ ...prev, ...mapped }));
        }
        finishFailed(err.message);
      }
      return;
    }

    // Demo mode: simulate the queue/worker timings from the prototype.
    const snap = takeSnapshot(form, invoiceNumber);
    timersRef.current.push(setTimeout(() => setStatus('processing'), 1400));
    timersRef.current.push(setTimeout(() => finishReady(snap, ''), 2800));
  }

  function handleDownload() {
    if (!snapshot) return;
    if (downloadUrl) return; // real mode: the anchor href is the SAS link
    const url = URL.createObjectURL(buildInvoicePdf(snapshot));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${snapshot.id}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    previewRef.current?.scrollIntoView({
      behavior: reducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  const inputProps = (id, error) => ({
    id,
    className: error ? 'invalid' : undefined,
    'aria-invalid': error ? 'true' : undefined,
    'aria-describedby': error ? `err-${id}` : undefined,
  });

  return (
    <div className="wrap" ref={rootRef}>
      <header className="hero enter">
        <div className="hero-main">
          <h1>Create your invoice</h1>
          <p className="subtitle">
            Fill in the seller, buyer and item details, check the totals, then generate a
            clean PDF ready to send to your client.
          </p>
          <div className="journey" aria-label="How it works">
            <div className="journey-step" style={{ '--d': '0ms' }}>
              <strong>Fill the details</strong>Seller, buyer and items
            </div>
            <div className="journey-step" style={{ '--d': '250ms' }}>
              <strong>Generate the PDF</strong>One click, ready in seconds
            </div>
            <div className="journey-step" style={{ '--d': '500ms' }}>
              <strong>Download &amp; send</strong>Share it with your client
            </div>
          </div>
        </div>
        <aside className="summary-panel enter" style={{ '--d': '150ms' }} aria-label="Live invoice summary">
          <div className="summary-top">
            <p className="summary-label">Live invoice summary</p>
            <p className="summary-invoice mono">{invoiceNumber}</p>
          </div>
          <p className="summary-total-label">Grand total</p>
          <p className="summary-total">{fmt(animatedGrand)}</p>
          <div className="summary-row">
            <span>Items</span>
            <strong>
              {form.items.length} {form.items.length === 1 ? 'item' : 'items'}
            </strong>
          </div>
          <div className="summary-row">
            <span>Due date</span>
            <strong>{prettyDate(form.dueDate) || '—'}</strong>
          </div>
          <div className="summary-row">
            <span>PDF status</span>
            <span className={`status-pill ${status === 'idle' ? '' : status}`}>
              {STATUS_LABEL[status]}
            </span>
          </div>
        </aside>
      </header>

      <form id="invoiceForm" noValidate onSubmit={handleSubmit} ref={formRef}>
        <div className="layout">
          <div className="col">
            <SectionCard no="01" title="Seller" desc="The business issuing this invoice.">
              <div className="grid2">
                <Field id="sellerName" label="Business name *" error={errors.sellerName}>
                  <input
                    {...inputProps('sellerName', errors.sellerName)}
                    value={form.seller.name}
                    autoComplete="organization"
                    onChange={(e) => setSeller('name', e.target.value)}
                  />
                </Field>
                <Field id="sellerEmail" label="Email *" error={errors.sellerEmail}>
                  <input
                    {...inputProps('sellerEmail', errors.sellerEmail)}
                    type="email"
                    value={form.seller.email}
                    autoComplete="email"
                    onChange={(e) => setSeller('email', e.target.value)}
                  />
                </Field>
                <Field id="sellerPhone" label="Phone" optional>
                  <input
                    id="sellerPhone"
                    type="tel"
                    value={form.seller.phone}
                    autoComplete="tel"
                    onChange={(e) => setSeller('phone', e.target.value)}
                  />
                </Field>
                <Field id="sellerAddress" label="Address" optional>
                  <input
                    id="sellerAddress"
                    value={form.seller.address}
                    autoComplete="street-address"
                    onChange={(e) => setSeller('address', e.target.value)}
                  />
                </Field>
              </div>
            </SectionCard>

            <SectionCard no="02" title="Buyer" desc="The client who will receive and pay it." delay={60}>
              <div className="grid2">
                <Field id="buyerName" label="Client name *" error={errors.buyerName}>
                  <input
                    {...inputProps('buyerName', errors.buyerName)}
                    value={form.buyer.name}
                    autoComplete="name"
                    onChange={(e) => setBuyer('name', e.target.value)}
                  />
                </Field>
                <Field id="buyerEmail" label="Email *" error={errors.buyerEmail}>
                  <input
                    {...inputProps('buyerEmail', errors.buyerEmail)}
                    type="email"
                    value={form.buyer.email}
                    autoComplete="email"
                    onChange={(e) => setBuyer('email', e.target.value)}
                  />
                </Field>
                <Field id="buyerAddress" label="Address" optional className="span2">
                  <input
                    id="buyerAddress"
                    value={form.buyer.address}
                    autoComplete="street-address"
                    onChange={(e) => setBuyer('address', e.target.value)}
                  />
                </Field>
              </div>
            </SectionCard>

            <SectionCard no="03" title="Invoice details" desc="Invoice number, currency and payment dates." delay={120}>
              <div className="grid2">
                <Field id="invoiceNumber" label="Invoice number">
                  <input id="invoiceNumber" readOnly value={invoiceNumber} />
                </Field>
                <Field id="currency" label="Currency">
                  <input id="currency" readOnly value="PKR" />
                </Field>
                <Field id="invoiceDate" label="Invoice date *" error={errors.invoiceDate}>
                  <input
                    {...inputProps('invoiceDate', errors.invoiceDate)}
                    type="date"
                    value={form.invoiceDate}
                    onChange={(e) => setForm((f) => ({ ...f, invoiceDate: e.target.value }))}
                  />
                </Field>
                <Field id="dueDate" label="Due date *" error={errors.dueDate}>
                  <input
                    {...inputProps('dueDate', errors.dueDate)}
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                  />
                </Field>
              </div>
            </SectionCard>

            <SectionCard no="04" title="Items" desc="Add each product or service being billed." delay={180}>
              <div className="item-head" aria-hidden="true">
                <span>Description</span>
                <span className="r">Qty</span>
                <span className="r">Rate (PKR)</span>
                <span className="r">Amount</span>
                <span />
              </div>
              <div>
                {form.items.map((item, index) => {
                  const e = itemErrors[index] || {};
                  const amount = (parseFloat(item.qty) || 0) * (parseFloat(item.rate) || 0);
                  return (
                    <div
                      key={item.id}
                      data-item-id={item.id}
                      className={`item-row ${leavingIds.has(item.id) ? 'leaving' : ''}`}
                    >
                      <div className="desc-wrap">
                        <span className="mini-label">Description</span>
                        <input
                          className={`desc ${e.description ? 'invalid' : ''}`}
                          placeholder="Item description"
                          aria-label="Item description"
                          value={item.description}
                          onChange={(ev) => setItem(item.id, 'description', ev.target.value)}
                        />
                        {e.description ? <div className="error">{e.description}</div> : null}
                      </div>
                      <div className="qty-wrap">
                        <span className="mini-label">Qty</span>
                        <input
                          className={`qty ${e.qty ? 'invalid' : ''}`}
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          aria-label="Quantity"
                          value={item.qty}
                          onChange={(ev) => setItem(item.id, 'qty', ev.target.value)}
                        />
                        {e.qty ? <div className="error">{e.qty}</div> : null}
                      </div>
                      <div className="rate-wrap">
                        <span className="mini-label">Rate (PKR)</span>
                        <input
                          className={`rate ${e.rate ? 'invalid' : ''}`}
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          placeholder="0"
                          aria-label="Rate in PKR"
                          value={item.rate}
                          onChange={(ev) => setItem(item.id, 'rate', ev.target.value)}
                        />
                        {e.rate ? <div className="error">{e.rate}</div> : null}
                      </div>
                      <div className="item-amount">{fmt(amount)}</div>
                      <button
                        type="button"
                        className="remove-btn"
                        aria-label="Remove item"
                        title="Remove item"
                        disabled={form.items.length <= 1}
                        onClick={() => removeItem(item.id)}
                      >
                        &times;
                      </button>
                    </div>
                  );
                })}
              </div>
              {errors.items ? <div className="error">{errors.items}</div> : null}
              <div className="items-foot">
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={form.items.length >= MAX_ITEMS}
                  onClick={addItem}
                >
                  + Add item
                </button>
                <span className="items-count">
                  {form.items.length} / {MAX_ITEMS} items
                </span>
              </div>
            </SectionCard>
          </div>

          <div className="col col-side">
            <SectionCard
              no="05"
              title="Totals"
              desc="Calculated automatically as you type."
              className="totals-card"
            >
              <div className="total-row">
                <span>Subtotal</span>
                <span className="val">{fmt(totals.subtotal)}</span>
              </div>
              <div className="total-row">
                <label htmlFor="discount" style={{ margin: 0 }}>
                  Discount (PKR)
                </label>
                <span className="field">
                  <input
                    {...inputProps('discount', errors.discount)}
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={form.discount}
                    onChange={(e) => setForm((f) => ({ ...f, discount: e.target.value }))}
                  />
                  {errors.discount ? <span className="error">{errors.discount}</span> : null}
                </span>
              </div>
              <div className="total-row">
                <label htmlFor="taxPercent" style={{ margin: 0 }}>
                  Tax (%)
                </label>
                <span className="field">
                  <input
                    {...inputProps('taxPercent', errors.taxPercent)}
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    inputMode="decimal"
                    value={form.taxPercent}
                    onChange={(e) => setForm((f) => ({ ...f, taxPercent: e.target.value }))}
                  />
                  {errors.taxPercent ? <span className="error">{errors.taxPercent}</span> : null}
                </span>
              </div>
              <div className="total-row">
                <span>Tax amount</span>
                <span className="val">{fmt(totals.tax)}</span>
              </div>
              <div className="total-row grand">
                <span>Grand total</span>
                <span className="val">{fmt(animatedGrand)}</span>
              </div>
            </SectionCard>

            <SectionCard no="06" title="Notes" hint="(optional)" desc="Payment terms or bank details for the client." delay={60}>
              <textarea
                id="notes"
                aria-label="Notes"
                placeholder="e.g. Payment terms, bank details…"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </SectionCard>

            <div className="reveal">
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? 'Generating…' : 'Generate Invoice PDF'}
              </button>
              <p className="submit-note">Your PDF will be ready to download in a few seconds.</p>
            </div>

            {status !== 'idle' ? (
              <section
                className={`card ${status}`}
                id="statusCard"
                aria-live="polite"
                ref={statusCardRef}
              >
                <p className="status-title">
                  {busy ? <span className="spinner" /> : null}
                  {status === 'ready' ? <span className="ready-check">✓</span> : null}
                  {status === 'queued' && 'Invoice queued'}
                  {status === 'processing' && 'Processing'}
                  {status === 'ready' && 'Your invoice is ready'}
                  {status === 'failed' && 'Something went wrong'}
                  {status === 'timeout' && 'Still processing'}
                </p>
                <p className="status-text">
                  {status === 'queued' && (
                    <>
                      Invoice <span className="status-id">{invoiceNumber}</span> is queued.
                      Generating your PDF…
                    </>
                  )}
                  {status === 'processing' && (
                    <>
                      Preparing the PDF for invoice{' '}
                      <span className="status-id">{invoiceNumber}</span>…
                    </>
                  )}
                  {status === 'ready' && (
                    <>
                      Invoice <span className="status-id">{snapshot?.id || invoiceNumber}</span>{' '}
                      is ready to download.
                    </>
                  )}
                  {(status === 'failed' || status === 'timeout') && statusMessage}
                </p>
                <div className="progress-track" aria-hidden="true">
                  <div className="progress-bar" style={{ width: `${PROGRESS[status] || 0}%` }} />
                </div>
                <div className="steps">
                  {['queued', 'processing', 'ready'].map((step, i) => {
                    const order = ['queued', 'processing', 'ready'];
                    const current = order.indexOf(status);
                    const cls =
                      status === 'ready' || i < current
                        ? 'done'
                        : i === current
                          ? 'active'
                          : '';
                    return (
                      <span key={step} className={`step ${cls}`}>
                        {step[0].toUpperCase() + step.slice(1)}
                      </span>
                    );
                  })}
                </div>
                {status === 'ready' ? (
                  <div className="ready-actions">
                    {downloadUrl ? (
                      <a className="btn-green" href={downloadUrl} download>
                        Download PDF
                      </a>
                    ) : (
                      <button type="button" className="btn-green" onClick={handleDownload}>
                        Download PDF
                      </button>
                    )}
                    <p className="expiry">Link expires in 15 minutes</p>
                  </div>
                ) : null}
                {status === 'failed' ? (
                  <div className="ready-actions">
                    <button type="submit" className="btn-primary">
                      Try again
                    </button>
                  </div>
                ) : null}
                {status === 'timeout' ? (
                  <div className="ready-actions">
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() =>
                        snapshot && pollStatus(snapshot.id, snapshot)
                      }
                    >
                      Check status
                    </button>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        </div>
      </form>

      {status === 'ready' && snapshot ? (
        <section id="previewSection" aria-labelledby="previewH" ref={previewRef}>
          <h2 id="previewH">Generated invoice preview</h2>
          <p>The A4 invoice created from the form data above.</p>
          <div className="sheet">
            <div className="sheet-top">
              <div>
                <p className="seller-name">{snapshot.seller.name}</p>
                <p className="meta">
                  {[snapshot.seller.address, snapshot.seller.email, snapshot.seller.phone]
                    .filter(Boolean)
                    .join('\n')}
                </p>
              </div>
              <div className="inv-title">
                <p className="big">INVOICE</p>
                <p>
                  <b>{snapshot.id}</b>
                </p>
                <p>Issued: {prettyDate(snapshot.invoiceDate)}</p>
                <p>Due: {prettyDate(snapshot.dueDate)}</p>
              </div>
            </div>
            <div className="billed">
              <p className="lbl">Billed To</p>
              <p className="name">{snapshot.buyer.name}</p>
              <p className="meta">
                {[snapshot.buyer.address, snapshot.buyer.email].filter(Boolean).join('\n')}
              </p>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Description</th>
                  <th className="r">Qty</th>
                  <th className="r">Rate (PKR)</th>
                  <th className="r">Amount (PKR)</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.items.map((item, i) => (
                  <tr key={i}>
                    <td>{item.description}</td>
                    <td className="r">{item.qty}</td>
                    <td className="r">{fmtNum(item.rate)}</td>
                    <td className="r">{fmtNum(item.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="sheet-totals">
              <div className="row">
                <span>Subtotal</span>
                <span>{fmt(snapshot.subtotal)}</span>
              </div>
              {snapshot.discount > 0 ? (
                <div className="row">
                  <span>Discount</span>
                  <span>-{fmt(snapshot.discount)}</span>
                </div>
              ) : null}
              {snapshot.taxPercent > 0 ? (
                <div className="row">
                  <span>Tax ({snapshot.taxPercent}%)</span>
                  <span>{fmt(snapshot.tax)}</span>
                </div>
              ) : null}
              <div className="row grand-row">
                <span>Grand Total</span>
                <span>{fmt(snapshot.grand)}</span>
              </div>
            </div>
            {snapshot.notes ? (
              <div className="sheet-notes">
                <p className="lbl">Notes</p>
                {snapshot.notes}
              </div>
            ) : null}
            <p className="thanks">Thank you for your business.</p>
          </div>
        </section>
      ) : null}
    </div>
  );
}
