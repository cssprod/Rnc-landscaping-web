// @ts-check
/* OAuth 2.0 / OIDC PKCE callback handler for Hanzo IAM (/auth/callback/). */

export const IAM = {
  issuer: 'https://hanzo.ai',
  tokenEndpoint: 'https://hanzo.ai/v1/iam/oauth/token',
  clientId: 'mvee85560-apps',
};

const STORAGE_AUTH = 'rnc_iam_auth';
const STORAGE_VERIFIER = 'rnc_oauth_verifier';
const STORAGE_STATE = 'rnc_oauth_state';
const STORAGE_REDIRECT = 'rnc_oauth_redirect';

/** Decode JWT payload claims without verifying signature (display metadata only). @param {string} token */
export function decodeJwtPayload(token) {
  try {
    const part = String(token || '').split('.')[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

const statusEl = typeof document !== 'undefined' ? /** @type {HTMLElement|null} */ (document.querySelector('[data-auth-status]')) : null;
const errWrap = typeof document !== 'undefined' ? /** @type {HTMLElement|null} */ (document.querySelector('[data-auth-error]')) : null;
const errMsg = typeof document !== 'undefined' ? /** @type {HTMLElement|null} */ (document.querySelector('[data-auth-error-msg]')) : null;

/** @param {string} msg */
function fail(msg) {
  if (statusEl) statusEl.hidden = true;
  if (errMsg) errMsg.textContent = msg;
  if (errWrap) errWrap.hidden = false;
}

async function completeCallback() {
  const params = new URLSearchParams(window.location.search);
  const error = params.get('error');
  const errorDesc = params.get('error_description');
  if (error) {
    fail(errorDesc || `Authorization failed (${error}).`);
    return;
  }

  const code = params.get('code');
  const state = params.get('state');
  const expectedState = sessionStorage.getItem(STORAGE_STATE);
  const verifier = sessionStorage.getItem(STORAGE_VERIFIER);
  const redirectUri = sessionStorage.getItem(STORAGE_REDIRECT) || `${window.location.origin}/auth/callback`;

  sessionStorage.removeItem(STORAGE_VERIFIER);
  sessionStorage.removeItem(STORAGE_STATE);
  sessionStorage.removeItem(STORAGE_REDIRECT);

  if (!code) {
    fail('No authorization code was returned. Start sign-in again from the Owner Quotes Inbox.');
    return;
  }
  if (!verifier) {
    fail('PKCE sign-in session expired or opened in a different tab. Please try signing in again.');
    return;
  }
  if (expectedState && state !== expectedState) {
    fail('Sign-in state did not match. Please try signing in again.');
    return;
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: IAM.clientId,
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });

  const res = await fetch(IAM.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    fail(data?.error_description || data?.error || `Token exchange failed (HTTP ${res.status}).`);
    return;
  }

  const claims = decodeJwtPayload(data.id_token) || decodeJwtPayload(data.access_token) || {};
  const expiresIn = Number(data.expires_in) || 3600;
  const session = {
    issuer: IAM.issuer,
    access_token: data.access_token,
    id_token: data.id_token || '',
    token_type: data.token_type || 'Bearer',
    expires_at: Date.now() + expiresIn * 1000,
    user: {
      sub: claims.sub || '',
      name: claims.name || claims.preferred_username || '',
      email: claims.email || '',
    },
  };
  sessionStorage.setItem(STORAGE_AUTH, JSON.stringify(session));
  window.location.replace('/admin/');
}

if (statusEl) {
  completeCallback().catch((err) => {
    fail(`Could not finish sign-in: ${err instanceof Error ? err.message : String(err)}`);
  });
}
