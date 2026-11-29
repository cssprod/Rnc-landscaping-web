// @ts-check
/* RNC Landscaping owner quotes inbox — Hanzo IAM OIDC PKCE + Hanzo Base (rnc_quotes). */

export const IAM = {
  issuer: 'https://hanzo.ai',
  authorizationEndpoint: 'https://hanzo.ai/v1/iam/oauth/authorize',
  tokenEndpoint: 'https://hanzo.ai/v1/iam/oauth/token',
  clientId: 'mvee85560-apps',
  scope: 'openid profile email',
};

const STORAGE_AUTH = 'rnc_iam_auth';
const STORAGE_VERIFIER = 'rnc_oauth_verifier';
const STORAGE_STATE = 'rnc_oauth_state';
const STORAGE_REDIRECT = 'rnc_oauth_redirect';
const COLLECTION_URL = '/v1/base/collections/rnc_quotes/records';
const STATUSES = /** @type {const} */ (['new', 'contacted', 'quoted', 'won', 'archived']);
const STATUS_LABEL = { new: 'New', contacted: 'Contacted', quoted: 'Quoted', won: 'Won', archived: 'Archived' };

/** @param {Uint8Array} bytes */
function base64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @param {number} len */
function randomToken(len = 32) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

/** @param {string} verifier */
export async function pkceChallenge(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

function getSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE_AUTH);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || typeof s.access_token !== 'string' || !s.access_token) return null;
    if (s.expires_at && Date.now() >= Number(s.expires_at) - 30000) {
      sessionStorage.removeItem(STORAGE_AUTH);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

async function startSignIn() {
  const verifier = randomToken(32);
  const state = randomToken(16);
  const challenge = await pkceChallenge(verifier);
  const redirectUri = `${window.location.origin}/auth/callback`;
  sessionStorage.setItem(STORAGE_VERIFIER, verifier);
  sessionStorage.setItem(STORAGE_STATE, state);
  sessionStorage.setItem(STORAGE_REDIRECT, redirectUri);
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: IAM.clientId,
    redirect_uri: redirectUri,
    scope: IAM.scope,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  window.location.assign(`${IAM.authorizationEndpoint}?${params.toString()}`);
}

/** @param {string} iso */
function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' });
}

/** @param {unknown} v */
export function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** @param {any[]} rows */
function exportCsv(rows) {
  const cols = ['id', 'created', 'status', 'name', 'email', 'phone', 'area', 'service', 'property_type', 'timeline', 'budget', 'notes', 'source_page'];
  const lines = [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `rnc-quotes-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** @param {string} tag @param {string} [cls] @param {string} [text] */
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

const root = typeof document !== 'undefined' ? /** @type {HTMLElement|null} */ (document.querySelector('[data-admin-root]')) : null;
if (root) {
  const signedOut = /** @type {HTMLElement} */ (root.querySelector('[data-admin-signed-out]'));
  const app = /** @type {HTMLElement} */ (root.querySelector('[data-admin-app]'));
  const authErr = /** @type {HTMLElement|null} */ (root.querySelector('[data-admin-auth-error]'));
  const userEl = /** @type {HTMLElement|null} */ (root.querySelector('[data-admin-user]'));
  const banner = /** @type {HTMLElement} */ (root.querySelector('[data-admin-banner]'));
  const statsEl = /** @type {HTMLElement} */ (root.querySelector('[data-admin-stats]'));
  const listEl = /** @type {HTMLElement} */ (root.querySelector('[data-admin-list]'));
  const countEl = /** @type {HTMLElement} */ (root.querySelector('[data-admin-count]'));
  const statusFilter = /** @type {HTMLSelectElement} */ (root.querySelector('#admin-status-filter'));
  const searchInput = /** @type {HTMLInputElement} */ (root.querySelector('#admin-search'));
  const signInBtn = /** @type {HTMLButtonElement|null} */ (root.querySelector('[data-signin]'));
  const signOutBtn = /** @type {HTMLButtonElement|null} */ (root.querySelector('[data-signout]'));
  const refreshBtn = /** @type {HTMLButtonElement|null} */ (root.querySelector('[data-refresh]'));
  const exportBtn = /** @type {HTMLButtonElement|null} */ (root.querySelector('[data-export-csv]'));

  /** @type {any[]} */ let leads = [];
  /** @type {any} */ let session = null;

  /** @param {string} msg @param {'info'|'error'|'success'} [tone] */
  const setBanner = (msg, tone = 'info') => {
    banner.hidden = !msg;
    banner.textContent = msg;
    banner.dataset.tone = tone;
  };

  const showSignedOut = (/** @type {string} */ msg = '') => {
    session = null;
    leads = [];
    signedOut.hidden = false;
    app.hidden = true;
    if (authErr) { authErr.hidden = !msg; authErr.textContent = msg; }
  };

  const visibleLeads = () => {
    const st = statusFilter.value;
    const q = searchInput.value.trim().toLowerCase();
    return leads.filter((r) => {
      if (st && (r.status || 'new') !== st) return false;
      if (!q) return true;
      const hay = [r.id, r.name, r.email, r.phone, r.area, r.service, r.property_type, r.timeline, r.budget, r.notes, r.source_page].join(' ').toLowerCase();
      return hay.includes(q);
    });
  };

  const renderStats = () => {
    statsEl.replaceChildren();
    /** @type {Record<string, number>} */ const counts = { '': leads.length };
    for (const s of STATUSES) counts[s] = 0;
    for (const r of leads) {
      const k = STATUSES.includes(r.status) ? r.status : 'new';
      counts[k] = (counts[k] || 0) + 1;
    }
    const items = /** @type {[string, string][]} */ ([['', 'All'], ...STATUSES.map((s) => /** @type {[string, string]} */ ([s, STATUS_LABEL[s]]))]);
    for (const [val, label] of items) {
      const btn = /** @type {HTMLButtonElement} */ (el('button', `chip admin-stat${statusFilter.value === val ? ' is-current' : ''}`));
      btn.type = 'button';
      btn.append(el('span', '', label), el('span', 'admin-stat__n', String(counts[val] || 0)));
      btn.addEventListener('click', () => { statusFilter.value = val; render(); });
      statsEl.append(btn);
    }
  };

  /** @param {any} rec @param {string} next @param {HTMLSelectElement} sel */
  const updateStatus = async (rec, next, sel) => {
    if (!session) return;
    const prev = rec.status || 'new';
    sel.disabled = true;
    setBanner(`Updating status for ${rec.name || rec.id}…`, 'info');
    try {
      const res = await fetch(`${COLLECTION_URL}/${encodeURIComponent(rec.id)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ status: next }),
      });
      if (res.status === 401 || res.status === 403) {
        sessionStorage.removeItem(STORAGE_AUTH);
        showSignedOut('Your session expired or lacks permission. Please sign in again.');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      rec.status = next;
      setBanner(`Saved status "${STATUS_LABEL[/** @type {keyof typeof STATUS_LABEL} */ (next)] || next}" for ${rec.name || rec.id}.`, 'success');
      render();
    } catch (err) {
      sel.value = prev;
      setBanner(`Could not update status: ${err instanceof Error ? err.message : 'network error'}`, 'error');
    } finally {
      sel.disabled = false;
    }
  };

  const render = () => {
    renderStats();
    const rows = visibleLeads();
    countEl.textContent = `${rows.length} quote${rows.length === 1 ? '' : 's'} shown`;
    listEl.replaceChildren();
    if (!rows.length) {
      listEl.append(el('p', 'glass-card admin-empty', leads.length ? 'No quote requests match your current filter.' : 'No quote requests yet. New submissions from /quote/ will appear here automatically.'));
      return;
    }
    for (const r of rows) {
      const st = STATUSES.includes(r.status) ? r.status : 'new';
      const card = el('article', 'glass-card admin-lead');
      const head = el('div', 'admin-lead__head');
      const who = el('div', 'admin-lead__who');
      who.append(el('h3', 'admin-lead__name', r.name || 'Unnamed inquiry'));
      const metaLine = el('p', 'admin-lead__sub');
      metaLine.append(
        el('span', `status-badge status-badge--${st}`, STATUS_LABEL[/** @type {keyof typeof STATUS_LABEL} */ (st)] || st),
        el('span', '', fmtDate(r.created)),
        el('code', 'admin-lead__id', r.id || ''),
      );
      who.append(metaLine);

      const ctl = el('div', 'admin-lead__status');
      const selWrap = el('div', 'select');
      const sel = /** @type {HTMLSelectElement} */ (document.createElement('select'));
      sel.setAttribute('aria-label', `Status for ${r.name || r.id}`);
      for (const s of STATUSES) {
        const opt = document.createElement('option');
        opt.value = s;
        opt.textContent = STATUS_LABEL[s];
        opt.selected = s === st;
        sel.append(opt);
      }
      sel.addEventListener('change', () => updateStatus(r, sel.value, sel));
      const chev = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      chev.setAttribute('class', 'i'); chev.setAttribute('width', '16'); chev.setAttribute('height', '16'); chev.setAttribute('aria-hidden', 'true');
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      use.setAttribute('href', '#i-chevron');
      chev.append(use);
      selWrap.append(sel, chev);
      ctl.append(selWrap);
      head.append(who, ctl);
      card.append(head);

      const dl = el('dl', 'admin-lead__grid');
      /** @param {string} label @param {string} value @param {string} [href] */
      const addFact = (label, value, href) => {
        if (!value) return;
        const wrap = el('div', 'admin-lead__fact');
        wrap.append(el('dt', '', label));
        const dd = el('dd');
        if (href) {
          const a = /** @type {HTMLAnchorElement} */ (document.createElement('a'));
          a.href = href;
          a.textContent = value;
          dd.append(a);
        } else {
          dd.textContent = value;
        }
        wrap.append(dd);
        dl.append(wrap);
      };
      addFact('Service', r.service || '');
      addFact('Area', r.area || '');
      addFact('Property', r.property_type || '');
      addFact('Timeline', r.timeline || '');
      addFact('Budget', r.budget || '');
      addFact('Email', r.email || '', r.email ? `mailto:${r.email}` : '');
      addFact('Phone', r.phone || '', r.phone ? `tel:${String(r.phone).replace(/[^\d+]/g, '')}` : '');
      addFact('Source', r.source_page || '');
      card.append(dl);

      if (r.notes) {
        const notes = el('div', 'admin-lead__notes');
        notes.append(el('span', 'admin-lead__notes-label', 'Project notes'), el('p', '', r.notes));
        card.append(notes);
      }
      listEl.append(card);
    }
  };

  const loadLeads = async () => {
    if (!session) return;
    if (refreshBtn) refreshBtn.disabled = true;
    setBanner('Loading quote requests…', 'info');
    try {
      const res = await fetch(`${COLLECTION_URL}?sort=-created&perPage=100`, {
        headers: { Authorization: `Bearer ${session.access_token}`, Accept: 'application/json' },
      });
      if (res.status === 401 || res.status === 403) {
        sessionStorage.removeItem(STORAGE_AUTH);
        showSignedOut('Your Hanzo session expired or is not authorized for this inbox. Please sign in again.');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      leads = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
      setBanner('', 'info');
      render();
    } catch (err) {
      setBanner(`Unable to load quotes from Hanzo Base: ${err instanceof Error ? err.message : 'network error'}`, 'error');
      render();
    } finally {
      if (refreshBtn) refreshBtn.disabled = false;
    }
  };

  signInBtn?.addEventListener('click', () => {
    startSignIn().catch((err) => showSignedOut(`Could not start Hanzo IAM sign-in: ${err instanceof Error ? err.message : String(err)}`));
  });
  signOutBtn?.addEventListener('click', () => {
    sessionStorage.removeItem(STORAGE_AUTH);
    showSignedOut('');
  });
  refreshBtn?.addEventListener('click', () => { loadLeads(); });
  exportBtn?.addEventListener('click', () => { exportCsv(visibleLeads()); });
  statusFilter.addEventListener('change', render);
  searchInput.addEventListener('input', render);

  session = getSession();
  if (session) {
    signedOut.hidden = true;
    app.hidden = false;
    if (userEl) {
      const who = session.user?.name || session.user?.email || session.user?.sub || 'Signed in';
      userEl.textContent = session.user?.email && session.user?.name ? `${session.user.name} (${session.user.email})` : who;
    }
    loadLeads();
  } else {
    const errParam = new URLSearchParams(window.location.search).get('error');
    showSignedOut(errParam ? `Sign-in was not completed: ${errParam}` : '');
  }
}
