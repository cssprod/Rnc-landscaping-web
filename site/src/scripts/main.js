// @ts-check
/* RNC Landscaping: progressive-enhancement islands. Every page works without this file. */

/* ---------- analytics (typed by event-schema.yaml; no-op unless a launch build turned Plausible on) ---------- */
/** @typedef {import('../../event-schema').AnalyticsEvents} AnalyticsEvents */
const isBrowser = typeof document !== 'undefined' && typeof window !== 'undefined';
const hasPlausible = isBrowser && !!document.querySelector('script[data-domain][src*="plausible"]');
if (hasPlausible) {
  // @ts-ignore queue stub documented by Plausible
  window.plausible = window.plausible || function () { (window.plausible.q = window.plausible.q || []).push(arguments); };
}
/**
 * @template {keyof AnalyticsEvents} K
 * @param {K} name @param {AnalyticsEvents[K]} [props]
 */
export function track(name, props) {
  if (!isBrowser) return;
  // @ts-ignore
  const p = window.plausible;
  if (!hasPlausible || typeof p !== 'function') return;
  p(name, props && Object.keys(props).length ? { props } : {});
}

/**
 * Build a Hanzo Base `rnc_quotes` record payload from collected form values.
 * @param {Record<string, string>} vals
 * @param {string} [sourcePage]
 */
export function buildQuotePayload(vals, sourcePage = '/quote/') {
  const service = vals.services || vals.service || '';
  const area = vals.areaOther || vals.area || '';
  const extraNotes = [
    vals.address ? `Address: ${vals.address}` : '',
    vals.organization ? `Organization: ${vals.organization}` : '',
    vals.contactPreference ? `Preferred contact: ${vals.contactPreference}` : '',
  ].filter(Boolean);
  const notes = extraNotes.length ? `${vals.details || ''}\n\n${extraNotes.join('\n')}`.trim() : (vals.details || '');
  return {
    name: vals.name || '',
    email: vals.email || '',
    phone: vals.phone || '',
    area,
    service,
    property_type: vals.propertyType || vals.property_type || '',
    timeline: vals.timing || vals.timeline || '',
    budget: vals.budget || '',
    notes,
    status: 'new',
    source_page: sourcePage,
  };
}

/**
 * Submit a quote payload to Hanzo Base (`rnc_quotes`). Returns the created record id, or null on error/offline.
 * @param {string} endpoint
 * @param {Record<string, string>} payload
 * @param {typeof fetch} [fetchImpl]
 */
export async function submitQuoteRecord(endpoint, payload, fetchImpl = typeof fetch === 'function' ? fetch : undefined) {
  if ((typeof location !== 'undefined' && location.protocol === 'file:') || typeof fetchImpl !== 'function') return null;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl?.signal,
    });
    if (!res.ok) return null;
    const rec = await res.json().catch(() => ({}));
    return typeof rec?.id === 'string' && rec.id ? rec.id : 'submitted';
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

if (isBrowser) {
document.addEventListener('click', (e) => {
  const a = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-track]'));
  if (!a) return;
  const ev = a.dataset.track;
  const location = a.dataset.trackLocation || 'unknown';
  if (ev === 'call_clicked') track('call_clicked', { location });
  else if (ev === 'email_clicked') track('email_clicked', { location });
  else if (ev === 'capability_statement_downloaded') track('capability_statement_downloaded');
});

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const DESKTOP = matchMedia('(min-width: 1120px)');

/* ---------- header: scrolled state and glass tint over the hero ---------- */
const header = /** @type {HTMLElement|null} */ (document.querySelector('[data-header]'));
const heroEl = /** @type {HTMLElement|null} */ (document.querySelector('.hero'));
if (header) {
  let ticking = false;
  const update = () => {
    ticking = false;
    header.classList.toggle('is-scrolled', scrollY > 8);
    if (heroEl) header.classList.toggle('is-over-media', heroEl.getBoundingClientRect().bottom > 76);
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

/* ---------- mobile navigation sheet ---------- */
const toggle = /** @type {HTMLButtonElement|null} */ (document.querySelector('[data-nav-toggle]'));
const nav = document.getElementById('site-nav');
if (toggle && nav) {
  const label = /** @type {HTMLElement|null} */ (toggle.querySelector('.nav-toggle__label'));
  const set = (/** @type {boolean} */ open) => {
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    document.documentElement.classList.toggle('nav-open', open);
    header?.classList.toggle('is-open', open);
    if (label) label.textContent = open ? 'Close' : 'Menu';
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
  };
  toggle.setAttribute('aria-label', 'Menu');
  toggle.addEventListener('click', () => set(toggle.getAttribute('aria-expanded') !== 'true'));
  // A tap on the dimmed page behind the sheet closes it.
  header?.addEventListener('click', (e) => { if (e.target === header && toggle.getAttribute('aria-expanded') === 'true') set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { set(false); toggle.focus(); } });
  DESKTOP.addEventListener('change', () => set(false));
}

/* ---------- services panel (disclosure pattern) ---------- */
for (const item of document.querySelectorAll('[data-mega]')) {
  const btn = /** @type {HTMLButtonElement} */ (item.querySelector('[data-mega-toggle]'));
  const panel = /** @type {HTMLElement} */ (item.querySelector('[data-mega-panel]'));
  const set = (/** @type {boolean} */ open) => { btn.setAttribute('aria-expanded', String(open)); panel.classList.toggle('is-open', open); };
  btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
  item.addEventListener('keydown', (e) => {
    if (/** @type {KeyboardEvent} */ (e).key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') { e.stopPropagation(); set(false); btn.focus(); }
  });
  item.addEventListener('focusout', (e) => { const to = /** @type {FocusEvent} */ (e).relatedTarget; if (DESKTOP.matches && (!to || !item.contains(/** @type {Node} */ (to)))) set(false); });
  document.addEventListener('click', (e) => { if (DESKTOP.matches && !item.contains(/** @type {Node} */ (e.target))) set(false); });
}

/* ---------- glass highlight that follows the pointer ---------- */
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  document.addEventListener('pointermove', (e) => {
    if (reduceMotion.matches) return;
    const el = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest?.('.glass-card, .tile__link, .btn--glass, .btn--light'));
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
    el.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
  }, { passive: true });
}

/* ---------- portfolio filters ---------- */
const filters = /** @type {HTMLFormElement|null} */ (document.querySelector('[data-filters]'));
if (filters) {
  const grid = document.querySelector('[data-project-grid]');
  const cards = /** @type {HTMLElement[]} */ ([...(grid?.children || [])]);
  const count = /** @type {HTMLElement} */ (filters.querySelector('[data-filters-count]'));
  const empty = /** @type {HTMLElement|null} */ (document.querySelector('[data-filters-empty]'));
  const area = /** @type {HTMLSelectElement} */ (filters.elements.namedItem('area'));
  const service = () => /** @type {HTMLInputElement|null} */ (filters.querySelector('input[name=service]:checked'))?.value || '';
  const q = new URLSearchParams(location.search);
  const qs = q.get('service');
  if (qs) { const r = /** @type {HTMLInputElement|null} */ (filters.querySelector(`input[name=service][value="${CSS.escape(qs)}"]`)); if (r) r.checked = true; }
  if (q.get('area')) area.value = q.get('area') || '';
  const apply = () => {
    const s = service(), a = area.value;
    let n = 0;
    for (const c of cards) { const show = (!s || c.dataset.service === s) && (!a || c.dataset.area === a); c.hidden = !show; if (show) n++; }
    count.textContent = `${n} project${n === 1 ? '' : 's'} shown`;
    if (empty) empty.hidden = n > 0;
    const u = new URL(location.href); s ? u.searchParams.set('service', s) : u.searchParams.delete('service'); a ? u.searchParams.set('area', a) : u.searchParams.delete('area');
    history.replaceState(null, '', u);
  };
  filters.addEventListener('change', apply);
  filters.addEventListener('submit', (e) => { e.preventDefault(); apply(); });
  apply();
}

/* ---------- before / after slider ---------- */
for (const ba of document.querySelectorAll('[data-ba]')) {
  const range = /** @type {HTMLInputElement} */ (ba.querySelector('[data-ba-range]'));
  const set = () => { /** @type {HTMLElement} */ (ba).style.setProperty('--pos', `${range.value}%`); range.setAttribute('aria-valuetext', `${100 - Number(range.value)}% after image shown`); };
  ba.classList.add('is-enhanced');
  range.addEventListener('input', set);
  set();
}

/* ---------- form validation helpers ---------- */
/** @param {Element} f */
function fieldValid(f) {
  const wrap = /** @type {HTMLElement} */ (f);
  const err = /** @type {HTMLElement|null} */ (wrap.querySelector('.field__error'));
  const errText = /** @type {HTMLElement|null} */ (err?.querySelector('span') || err);
  /** @type {string|null} */ let msg = null;
  const gate = /** @type {HTMLElement|null} */ (wrap.closest('[data-show-when]'));
  if (gate?.hidden) { if (err) err.hidden = true; return true; }
  if (wrap.hasAttribute('data-any')) {
    const boxes = /** @type {HTMLInputElement[]} */ ([...wrap.querySelectorAll('input')]);
    if (!boxes.some((b) => b.checked)) msg = wrap.dataset.msg || 'Choose at least one option.';
  } else {
    const inputs = /** @type {(HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement)[]} */ ([...wrap.querySelectorAll('input, select, textarea')]);
    const bad = inputs.find((i) => !i.checkValidity());
    if (bad) msg = (bad.validity.valueMissing && wrap.dataset.msg) || (bad.validity.tooShort && wrap.dataset.msg) || (bad.validity.typeMismatch ? (bad.type === 'email' ? 'Enter an email address like name@example.ca.' : bad.validationMessage) : wrap.dataset.msg) || bad.validationMessage;
    inputs.forEach((i) => i.setAttribute('aria-invalid', String(!!bad)));
  }
  if (err && errText) { err.hidden = !msg; if (msg) errText.textContent = msg; }
  wrap.classList.toggle('has-error', !!msg);
  return !msg;
}
/** Conditional fields (data-show-when="name=value") and the phone-needed rule. @param {HTMLFormElement} form */
function conditionals(form) {
  const gates = /** @type {HTMLElement[]} */ ([...form.querySelectorAll('[data-show-when]')]);
  const sync = () => {
    for (const g of gates) {
      const [k, v] = (g.dataset.showWhen || '=').split('=');
      const ctl = /** @type {HTMLInputElement|null} */ (form.elements.namedItem(k));
      const on = ctl?.value === v;
      g.hidden = !on;
      for (const i of /** @type {HTMLInputElement[]} */ ([...g.querySelectorAll('input')])) i.required = on;
    }
  };
  form.addEventListener('change', sync); sync();
  const phone = /** @type {HTMLInputElement|null} */ (form.querySelector('[data-phone-error]'));
  const emailInput = /** @type {HTMLInputElement|null} */ (form.querySelector('input[name=email]'));
  if (phone || emailInput) {
    const pref = () => /** @type {HTMLInputElement|null} */ (form.querySelector('input[name=contactPreference]:checked'))?.value;
    const rule = () => {
      const p = pref();
      if (phone) phone.required = p === 'phone';
      if (emailInput) emailInput.required = p === 'email';
    };
    form.addEventListener('change', rule); rule();
    if (phone) {
      const f = /** @type {HTMLElement|null} */ (phone.closest('[data-field]'));
      if (f) f.dataset.msg = phone.dataset.phoneError || '';
    }
  }
}
/** @param {Element} root */
const validateAll = (root) => {
  const fields = [...root.querySelectorAll('[data-field]')];
  const bad = fields.filter((f) => !fieldValid(f));
  if (bad[0]) /** @type {HTMLElement|null} */ (bad[0].querySelector('input, select, textarea'))?.focus();
  return bad.length === 0;
};
/** Re-validate a field once it has shown an error. @param {HTMLFormElement} form */
function liveFix(form) {
  form.addEventListener('input', (e) => { const f = /** @type {HTMLElement} */ (e.target).closest('[data-field]'); if (f?.classList.contains('has-error')) fieldValid(f); });
  form.addEventListener('change', (e) => { const f = /** @type {HTMLElement} */ (e.target).closest('[data-field]'); if (f?.classList.contains('has-error')) fieldValid(f); });
}

/* ---------- quote stepper: posts to Hanzo Base (rnc_quotes) with mailto: fallback ---------- */
const quote = /** @type {HTMLFormElement|null} */ (document.querySelector('form[data-stepper]'));
if (quote) {
  quote.noValidate = true; liveFix(quote); conditionals(quote);
  const steps = /** @type {HTMLFieldSetElement[]} */ ([...quote.querySelectorAll('[data-step]')]);
  const progress = /** @type {HTMLElement} */ (quote.querySelector('[data-stepper-progress]'));
  const status = /** @type {HTMLElement} */ (quote.querySelector('[data-stepper-status]'));
  const submitRow = /** @type {HTMLElement} */ (quote.querySelector('[data-submit-row]'));
  const submitBtn = /** @type {HTMLButtonElement|null} */ (quote.querySelector('[data-submit-btn]'));
  const submitLabel = /** @type {HTMLElement|null} */ (submitBtn?.querySelector('span') || null);
  const ready = /** @type {HTMLElement} */ (quote.querySelector('[data-quote-ready]'));
  const refWrap = /** @type {HTMLElement|null} */ (quote.querySelector('[data-quote-ref-wrap]'));
  const refEl = /** @type {HTMLElement|null} */ (quote.querySelector('[data-quote-ref]'));
  const okHeading = /** @type {HTMLElement|null} */ (quote.querySelector('[data-ready-heading-ok]'));
  const fbHeading = /** @type {HTMLElement|null} */ (quote.querySelector('[data-ready-heading-fallback]'));
  const okBody = /** @type {HTMLElement|null} */ (quote.querySelector('[data-ready-body-ok]'));
  const fbBody = /** @type {HTMLElement|null} */ (quote.querySelector('[data-ready-body-fallback]'));
  const copyBtn = /** @type {HTMLButtonElement|null} */ (quote.querySelector('[data-copy]'));
  const summary = /** @type {HTMLTextAreaElement} */ (quote.querySelector('[data-quote-summary]'));
  const mailto = /** @type {HTMLAnchorElement} */ (quote.querySelector('[data-mailto]'));
  const mailtoLabel = /** @type {HTMLElement|null} */ (mailto?.querySelector('[data-mailto-label]') || null);
  const endpoint = quote.dataset.baseEndpoint || '/v1/base/collections/rnc_quotes/records';
  const to = /^\[/.test(quote.dataset.email || '') ? '' : (quote.dataset.email || '');
  let current = 0, started = false, submitting = false;
  const pre = new URLSearchParams(location.search).get('service');
  if (pre) { const r = /** @type {HTMLInputElement|null} */ (quote.querySelector(`input[name=services][value="${CSS.escape(pre)}"], input[name=service][value="${CSS.escape(pre)}"]`)); if (r) r.checked = true; }
  quote.classList.add('is-stepped');
  const show = (/** @type {number} */ i, /** @type {boolean} */ focus) => {
    current = i;
    steps.forEach((s, n) => { s.hidden = n !== i; });
    [...progress.children].forEach((li, n) => { li.classList.toggle('is-current', n === i); li.classList.toggle('is-done', n < i); n === i ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current'); });
    submitRow.hidden = i !== steps.length - 1;
    status.textContent = `Step ${i + 1} of ${steps.length}: ${steps[i].querySelector('legend')?.textContent?.replace(/^\s*Step \d+ of \d+\s*/, '')}`;
    if (focus) { const l = /** @type {HTMLElement} */ (steps[i].querySelector('legend')); l.tabIndex = -1; l.focus(); }
  };
  steps.forEach((s, i) => {
    const navRow = /** @type {HTMLElement} */ (s.querySelector('[data-step-nav]'));
    if (i < steps.length - 1) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn--primary'; b.textContent = quote.dataset.labelNext || 'Next'; b.dataset.next = '';
      b.addEventListener('click', () => { if (validateAll(s)) { track('quote_step_completed', { step: i + 1 }); show(i + 1, true); } });
      navRow.append(b);
    }
    if (i > 0) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn--secondary'; b.textContent = quote.dataset.labelBack || 'Back'; b.addEventListener('click', () => show(i - 1, true)); navRow.append(b); }
  });
  quote.addEventListener('focusin', () => { if (!started) { started = true; track('quote_started'); } }, { once: true });
  quote.addEventListener('keydown', (e) => { // Enter in a text input moves forward instead of submitting early
    const t = /** @type {HTMLElement} */ (e.target);
    if (e.key === 'Enter' && t.tagName === 'INPUT' && current < steps.length - 1) { e.preventDefault(); /** @type {HTMLButtonElement} */ (steps[current].querySelector('[data-next]')).click(); }
  });

  /** Read the current values from the quote form for both Hanzo Base JSON and email fallback. */
  const collect = () => {
    const lines = ['Free quote request', ''];
    /** @type {Record<string, string>} */ const vals = {};
    for (const f of /** @type {HTMLElement[]} */ ([...quote.querySelectorAll('[data-field]')])) {
      if (f.closest('[data-show-when]')?.hasAttribute('hidden')) continue;
      const key = f.dataset.field || '';
      const label = f.dataset.summary || '';
      const picked = /** @type {HTMLInputElement[]} */ ([...f.querySelectorAll('input:checked')]).map((i) => i.closest('label')?.querySelector('.choice__label')?.textContent?.trim() || i.value);
      const sel = /** @type {HTMLSelectElement|null} */ (f.querySelector('select'));
      const txt = /** @type {HTMLInputElement|HTMLTextAreaElement|null} */ (f.querySelector('input:not([type=radio]):not([type=checkbox]), textarea'));
      const value = picked.length ? picked.join(', ') : sel ? (sel.value ? sel.selectedOptions[0].textContent?.trim() || '' : '') : (txt?.value.trim() || '');
      if (!value) continue;
      if (key) vals[key] = value;
      if (txt?.tagName === 'TEXTAREA') lines.push('', `${label}:`, value, '');
      else lines.push(`${label}: ${value}`);
    }
    const payload = buildQuotePayload(vals, `${location.pathname}${location.search}`);
    lines.push('', 'Sent from the quote form on the RNC Landscaping website.');
    const subject = `Free quote request${payload.service ? `: ${payload.service}` : ''}${payload.area ? ` in ${payload.area}` : ''}`;
    return { subject, body: lines.join('\n').replace(/\n{3,}/g, '\n\n'), payload };
  };

  let sent = false;
  quote.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitting) return;
    for (let i = 0; i < steps.length; i++) if (!validateAll(steps[i])) { show(i, false); validateAll(steps[i]); return; }
    submitting = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.setAttribute('aria-busy', 'true'); }
    if (submitLabel) submitLabel.textContent = 'Sending…';
    const { subject, body, payload } = collect();
    const refId = await submitQuoteRecord(endpoint, payload);
    submitting = false;
    if (submitBtn) { submitBtn.disabled = false; submitBtn.removeAttribute('aria-busy'); }
    if (submitLabel) submitLabel.textContent = quote.dataset.labelSubmit || 'Send quote request';

    const ok = !!refId;
    const href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(ok ? `Reference ID: ${refId}\n\n${body}` : body)}`;
    summary.value = `${ok ? `Reference ID: ${refId}\n` : ''}Subject: ${subject}\n\n${body}`;
    mailto.href = href;
    if (refWrap && refEl) { refWrap.hidden = !ok; refEl.textContent = refId || ''; }
    if (okHeading) okHeading.hidden = !ok;
    if (fbHeading) fbHeading.hidden = ok;
    if (okBody) okBody.hidden = !ok;
    if (fbBody) fbBody.hidden = ok;
    if (copyBtn) { copyBtn.classList.toggle('btn--primary', ok); copyBtn.classList.toggle('btn--secondary', !ok); }
    mailto.classList.toggle('btn--primary', !ok);
    mailto.classList.toggle('btn--secondary', ok);
    if (mailtoLabel) mailtoLabel.textContent = ok ? 'Also send via email' : 'Open email app';

    if (!sent) track('quote_step_completed', { step: steps.length });
    sent = true;
    track('quote_submitted', { service: /** @type {any} */ ((/** @type {HTMLInputElement[]} */ ([...quote.querySelectorAll('input[name=services]:checked, input[name=service]:checked')])).length === 1 ? /** @type {HTMLInputElement} */ (quote.querySelector('input[name=services]:checked, input[name=service]:checked')).value : 'not-sure') });
    steps.forEach((s) => { s.hidden = true; });
    progress.hidden = true; submitRow.hidden = true; ready.hidden = false;
    ready.focus();
  });
  quote.querySelector('[data-copy]')?.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLButtonElement} */ (e.currentTarget);
    const lab = /** @type {HTMLElement} */ (btn.querySelector('[data-copy-label]'));
    const was = lab.textContent;
    try { await navigator.clipboard.writeText(summary.value); lab.textContent = quote.dataset.labelCopied || 'Copied'; }
    catch { summary.select(); }
    setTimeout(() => { lab.textContent = was; }, 2000);
  });
  quote.querySelector('[data-restart]')?.addEventListener('click', () => {
    quote.reset(); sent = false; ready.hidden = true; progress.hidden = false;
    if (refWrap) refWrap.hidden = true;
    quote.querySelectorAll('[data-show-when]').forEach((g) => { /** @type {HTMLElement} */ (g).hidden = true; });
    show(0, true);
  });
  show(0, false);
}
}
