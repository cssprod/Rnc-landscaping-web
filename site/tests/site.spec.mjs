// @ts-check
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { server } from '../tools/serve.mjs';
import { buildQuotePayload, submitQuoteRecord } from '../src/scripts/main.js';
import { IAM as ADMIN_IAM, pkceChallenge, csvCell } from '../src/scripts/admin.js';
import { IAM as CALLBACK_IAM, decodeJwtPayload } from '../src/scripts/auth-callback.js';

const SITE = fileURLToPath(new URL('..', import.meta.url));
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIST = join(SITE, 'dist');

const allPages = readdirSync(DIST, { recursive: true })
  .map(String)
  .filter((f) => f.endsWith('index.html') && statSync(join(DIST, f)).isFile())
  .map((f) => '/' + f.replace(/index\.html$/, ''));

let baseUrl = '';

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object', 'server should bind to an ephemeral port');
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(() => resolve(undefined)));
});

/** @param {string} path */
async function get(path) {
  return fetch(`${baseUrl}${path}`);
}

describe('generated static site', () => {
  test('every built page loads with HTTP 200, valid landmarks, and no Netlify form/identity hooks', async () => {
    assert.ok(allPages.length >= 59, `expected at least 59 directory pages (+ 404.html), got ${allPages.length}`);
    for (const p of allPages) {
      const res = await get(p);
      assert.equal(res.status, 200, `${p} returned ${res.status}`);
      assert.match(res.headers.get('content-type') || '', /^text\/html/, `${p} content-type`);
      const html = await res.text();
      assert.match(html, /<html lang="en-CA">/, `${p} missing lang`);
      assert.match(html, /<title>[^<]+<\/title>/, `${p} missing title`);
      assert.match(html, /<meta name="description" content="[^"]+"/, `${p} missing description`);
      const h1s = html.match(/<h1[\s>]/g) || [];
      assert.equal(h1s.length, 1, `${p} should have exactly 1 <h1>, found ${h1s.length}`);
      assert.match(html, /<main id="main"/, `${p} missing main landmark`);
      assert.ok(!html.includes('data-netlify'), `${p} must not contain data-netlify`);
      assert.ok(!html.includes('netlify-identity'), `${p} must not contain netlify-identity`);
    }
  });

  test('unknown route serves HTTP 404 with custom 404 page', async () => {
    const res = await get('/does-not-exist-anywhere/');
    assert.equal(res.status, 404);
    const html = await res.text();
    assert.match(html, /<h1[\s>]/);
  });

  test('main navigation, skip link, services panel, and mobile menu markup are wired', async () => {
    const home = await (await get('/')).text();
    assert.match(home, /class="skip-link" href="#main"/);
    assert.match(home, /data-header/);
    assert.match(home, /id="mega-services"/);
    assert.match(home, /data-mega-toggle/);
    assert.match(home, /data-nav-toggle/);
    assert.match(home, /id="site-nav"/);

    for (const path of ['/portfolio/', '/areas/', '/commercial/']) {
      const html = await (await get(path)).text();
      assert.match(html, new RegExp(`href="${path}" aria-current="page"`), `${path} missing aria-current`);
    }

    // Referenced CSS and JS modules resolve cleanly with HTTP 200
    const cssHref = home.match(/<link rel="stylesheet" href="(\/assets\/build\/site\.[^"]+\.css)"/)?.[1];
    const jsSrc = home.match(/<script type="module" src="(\/assets\/build\/main\.[^"]+\.js)"/)?.[1];
    assert.ok(cssHref, 'missing hashed stylesheet');
    assert.ok(jsSrc, 'missing hashed main script');
    assert.equal((await get(cssHref)).status, 200);
    assert.equal((await get(jsSrc)).status, 200);
  });

  test('portfolio page renders all project cards and filter metadata', async () => {
    const html = await (await get('/portfolio/')).text();
    assert.match(html, /data-filters/);
    assert.match(html, /data-project-grid/);
    const cards = [...html.matchAll(/<li class="card project-card" data-service="([^"]+)" data-area="([^"]+)"/g)];
    assert.ok(cards.length >= 16, `expected >= 16 project cards, found ${cards.length}`);
    const irrigation = cards.filter((m) => m[1] === 'irrigation');
    assert.equal(irrigation.length, 4, 'expected 4 irrigation projects');
    const langfordIrrigation = irrigation.filter((m) => m[2] === 'langford');
    assert.equal(langfordIrrigation.length, 1, 'expected 1 Langford irrigation project');
  });
});

describe('quote form and Hanzo Base lead capture', () => {
  test('quote page exposes 4 steps, Hanzo Base endpoint, reference confirmation, and no-JS mailto fallback', async () => {
    const html = await (await get('/quote/')).text();
    const steps = html.match(/<fieldset class="step" data-step="\d+"/g) || [];
    assert.equal(steps.length, 4);
    assert.match(html, /data-base-endpoint="\/v1\/base\/collections\/rnc_quotes\/records"/);
    assert.match(html, /action="mailto:[^"]+"/);
    assert.match(html, /enctype="text\/plain"/);
    assert.match(html, /data-show-when="area=other"/);
    assert.match(html, /data-quote-ready/);
    assert.match(html, /data-quote-ref/);
    assert.match(html, /data-quote-summary/);
    assert.match(html, /data-mailto/);
  });

  test('buildQuotePayload maps quote form fields to exact rnc_quotes schema', () => {
    const payload = buildQuotePayload({
      services: 'Irrigation, Grounds maintenance',
      propertyType: 'Strata or townhouse complex',
      area: 'Other',
      areaOther: 'Bear Mountain',
      address: '123 Example Rd',
      timing: 'In the next 1 to 3 months',
      details: 'Spring start-up for 40 units and leaking zone 4 valve.',
      name: 'Alex Example',
      email: 'alex@example.ca',
      phone: '250 555 0123',
      contactPreference: 'Phone',
      organization: 'Cedar Ridge Strata',
    }, '/quote/?service=irrigation');

    assert.deepEqual(payload, {
      name: 'Alex Example',
      email: 'alex@example.ca',
      phone: '250 555 0123',
      area: 'Bear Mountain',
      service: 'Irrigation, Grounds maintenance',
      property_type: 'Strata or townhouse complex',
      timeline: 'In the next 1 to 3 months',
      budget: '',
      notes: 'Spring start-up for 40 units and leaking zone 4 valve.\n\nAddress: 123 Example Rd\nOrganization: Cedar Ridge Strata\nPreferred contact: Phone',
      status: 'new',
      source_page: '/quote/?service=irrigation',
    });
  });

  test('submitQuoteRecord POSTs JSON and returns reference ID on success, or null for mailto fallback on error', async () => {
    /** @type {any} */ let captured = null;
    const okFetch = /** @type {typeof fetch} */ (async (url, init) => {
      captured = { url, init };
      return new Response(JSON.stringify({ id: 'rec_01rncquote99', status: 'new' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const payload = buildQuotePayload({ name: 'Jordan Lee', email: 'jordan@example.ca', area: 'Langford', services: 'Irrigation', details: 'Check 6 zones.' });
    const refId = await submitQuoteRecord('/v1/base/collections/rnc_quotes/records', payload, okFetch);
    assert.equal(refId, 'rec_01rncquote99');
    assert.equal(captured.url, '/v1/base/collections/rnc_quotes/records');
    assert.equal(captured.init.method, 'POST');
    assert.equal(captured.init.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(captured.init.body), payload);

    // Server error -> returns null so UI shows mailto: fallback
    const failFetch = /** @type {typeof fetch} */ (async () => new Response('Server error', { status: 503 }));
    assert.equal(await submitQuoteRecord('/v1/base/collections/rnc_quotes/records', payload, failFetch), null);

    // Network offline -> returns null cleanly without throwing
    const offlineFetch = /** @type {typeof fetch} */ (async () => { throw new TypeError('Failed to fetch'); });
    assert.equal(await submitQuoteRecord('/v1/base/collections/rnc_quotes/records', payload, offlineFetch), null);
  });
});

describe('owner inbox (/admin/) and OIDC PKCE callback (/auth/callback/)', () => {
  test('/admin/ and /auth/callback/ exist, are noindex, excluded from sitemap, and load hashed modules', async () => {
    const adminRes = await get('/admin/');
    assert.equal(adminRes.status, 200);
    const adminHtml = await adminRes.text();
    assert.match(adminHtml, /<meta name="robots" content="noindex, nofollow">/);
    assert.match(adminHtml, /data-signin/);
    assert.match(adminHtml, /id="admin-status-filter"/);
    assert.match(adminHtml, /id="admin-search"/);
    assert.match(adminHtml, /data-export-csv/);
    for (const s of ['new', 'contacted', 'quoted', 'won', 'archived']) {
      assert.match(adminHtml, new RegExp(`<option value="${s}">`), `missing status option ${s}`);
    }
    const adminJsSrc = adminHtml.match(/<script type="module" src="(\/assets\/build\/admin\.[^"]+\.js)"/)?.[1];
    assert.ok(adminJsSrc, '/admin/ should load hashed admin.js');
    const adminJsRes = await get(adminJsSrc);
    assert.equal(adminJsRes.status, 200);
    const adminJs = await adminJsRes.text();
    assert.match(adminJs, /\/v1\/base\/collections\/rnc_quotes\/records/);
    assert.match(adminJs, /\?sort=-created&perPage=100/);
    assert.match(adminJs, /method:\s*'PATCH'/);
    assert.match(adminJs, /Bearer /);

    const cbRes = await get('/auth/callback/');
    assert.equal(cbRes.status, 200);
    const cbHtml = await cbRes.text();
    assert.match(cbHtml, /<meta name="robots" content="noindex, nofollow">/);
    assert.match(cbHtml, /data-auth-status/);
    assert.match(cbHtml, /data-auth-error/);
    const cbJsSrc = cbHtml.match(/<script type="module" src="(\/assets\/build\/auth-callback\.[^"]+\.js)"/)?.[1];
    assert.ok(cbJsSrc, '/auth/callback/ should load hashed auth-callback.js');
    const cbJsRes = await get(cbJsSrc);
    assert.equal(cbJsRes.status, 200);
    const cbJs = await cbJsRes.text();
    assert.match(cbJs, /https:\/\/hanzo\.ai\/v1\/iam\/oauth\/token/);
    assert.match(cbJs, /sessionStorage/);
    assert.match(cbJs, /\/admin\//);

    const sitemap = await (await get('/sitemap.xml')).text();
    assert.ok(!sitemap.includes('/admin/'), 'sitemap must exclude /admin/');
    assert.ok(!sitemap.includes('/auth/callback/'), 'sitemap must exclude /auth/callback/');
  });

  test('OIDC PKCE config, RFC 7636 S256 challenge, JWT decoder, and CSV escaping are correct', async () => {
    assert.equal(ADMIN_IAM.issuer, 'https://hanzo.ai');
    assert.equal(ADMIN_IAM.authorizationEndpoint, 'https://hanzo.ai/v1/iam/oauth/authorize');
    assert.equal(ADMIN_IAM.tokenEndpoint, 'https://hanzo.ai/v1/iam/oauth/token');
    assert.equal(ADMIN_IAM.clientId, 'mvee85560-apps');
    assert.equal(ADMIN_IAM.scope, 'openid profile email');
    assert.equal(CALLBACK_IAM.tokenEndpoint, 'https://hanzo.ai/v1/iam/oauth/token');
    assert.equal(CALLBACK_IAM.clientId, 'mvee85560-apps');

    // RFC 7636 Appendix B test vector
    const challenge = await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
    assert.equal(challenge, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');

    // JWT payload decoding
    const payloadB64 = Buffer.from(JSON.stringify({ sub: 'u_1', name: 'Owner', email: 'owner@rnc.ca' })).toString('base64url');
    assert.deepEqual(decodeJwtPayload(`eyJhbGciOiJSUzI1NiJ9.${payloadB64}.sig`), {
      sub: 'u_1', name: 'Owner', email: 'owner@rnc.ca',
    });
    assert.equal(decodeJwtPayload('not-a-jwt'), null);

    // CSV RFC-4180 escaping
    assert.equal(csvCell('plain'), 'plain');
    assert.equal(csvCell('Saanich, BC'), '"Saanich, BC"');
    assert.equal(csvCell('He said "hi"'), '"He said ""hi"""');
    assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
  });
});

describe('capability statement PDF and deploy bundle', () => {
  test('capability statement PDF is served with application/pdf and linked from /commercial/', async () => {
    const res = await get('/downloads/rnc-capability-statement.pdf');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    const buf = Buffer.from(await res.arrayBuffer());
    assert.ok(buf.length > 1000, `PDF should be > 1 KB, got ${buf.length}`);
    assert.equal(buf.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.match(buf.subarray(-32).toString('latin1'), /%%EOF/);

    const commercial = await (await get('/commercial/')).text();
    assert.match(commercial, /href="\/downloads\/rnc-capability-statement\.pdf"\s+download/);
  });

  test('dist/ is well under 16 MiB and hanzo.json + netlify.toml allow Hanzo IAM in CSP', () => {
    let totalBytes = 0;
    for (const f of readdirSync(DIST, { recursive: true })) {
      const p = join(DIST, String(f));
      if (statSync(p).isFile()) totalBytes += statSync(p).size;
    }
    assert.ok(totalBytes < 16 * 1024 * 1024, `dist/ (${totalBytes} B) must be under 16 MiB`);

    assert.ok(existsSync(join(ROOT, 'hanzo.json')), 'hanzo.json should exist at repo root');
    const hanzo = JSON.parse(readFileSync(join(ROOT, 'hanzo.json'), 'utf8'));
    assert.equal(hanzo.build.output, 'site/dist');
    assert.equal(hanzo.base.collections.quotes, 'rnc_quotes');
    assert.equal(hanzo.iam.client_id, 'mvee85560-apps');
    const hanzoCsp = hanzo.headers[0].headers['Content-Security-Policy'];
    assert.match(hanzoCsp, /connect-src[^;]*https:\/\/hanzo\.ai/);

    const toml = readFileSync(join(ROOT, 'netlify.toml'), 'utf8');
    assert.match(toml, /connect-src[^;]*https:\/\/hanzo\.ai/);
  });
});
