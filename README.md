# RNC Landscaping website

Static site for RNC Landscaping (Greater Victoria, BC), built in a "Liquid Glass" design system: full-bleed photography under translucent glass navigation and cards, Inter with optical sizing, and a fir-green palette with light and dark appearances.

Hosted natively on **Hanzo.app** (`https://cssprod-rnc-landscaping-web.hanzo.app`) backed by **Hanzo Base** (live quote lead capture) and **Hanzo IAM** (owner leads inbox sign-in).

## Architecture & Hosting (Hanzo.app + Hanzo Base + Hanzo IAM)

- **Static bundle (`site/dist/`)**: zero-dependency Node 22 ESM generator producing 60 pages, 19 vector illustrations, content-hashed CSS/JS assets, and `downloads/rnc-capability-statement.pdf`. Configured in [`hanzo.json`](./hanzo.json) (`netlify.toml` is retained harmlessly for static header compatibility).
- **Live quote lead capture (`/quote/`)**: submitting the 4-step quote form POSTs JSON directly to same-origin `/v1/base/collections/rnc_quotes/records` (routed automatically by Hanzo.app host-as-project-ref to the `rnc_quotes` collection with public `createRule: ""`) and displays a confirmation with the saved reference ID. If offline, opened from a local file, or if the network call fails (or JavaScript is disabled), the form falls back cleanly to `mailto:` plus a copyable plain-text summary.
  - Fields written to `rnc_quotes`: `name` (required), `email`, `phone`, `area`, `service`, `property_type`, `timeline`, `budget`, `notes`, `status` (`"new"`), `source_page`.
- **Owner leads inbox (`/admin/` & `/auth/callback/`)**:
  - Signs in with **Hanzo IAM OIDC PKCE** (`issuer: https://hanzo.ai`, `authorization_endpoint: https://hanzo.ai/v1/iam/oauth/authorize`, `token_endpoint: https://hanzo.ai/v1/iam/oauth/token`, `client_id: mvee85560-apps`, `redirect_uri: <origin>/auth/callback`, `scope: openid profile email`).
  - `/auth/callback/index.html` exchanges the PKCE authorization code for tokens, stores the session in `sessionStorage`, and redirects to `/admin/`.
  - Signed-in owners view `GET /v1/base/collections/rnc_quotes/records?sort=-created&perPage=100`, filter by status/search, update lead status (`new` / `contacted` / `quoted` / `won` / `archived`) via `PATCH /v1/base/collections/rnc_quotes/records/{id}`, and export filtered leads to CSV.

## Repository Layout

- `site/`: zero-dependency Node 22 site generator, static checks, tests, and default assets (`site/static/downloads/rnc-capability-statement.pdf`). See [`site/README.md`](./site/README.md).
- `content/`: all page copy as JSON.
- `brand/`: logo, icons, self-hosted fonts, design tokens (`tokens.json` -> `tokens.css`), brand guide (`brand.md`).
- `media/`: image slots and credits. `research/`: competitors, keywords, local facts.
- `hanzo.json`: Hanzo.app static build, Base/IAM metadata, and security headers (CSP).
- `CONTRACT.md`: shared spec (slugs, tokens, content formats).

## Build, Check & Test

```bash
cd site
node build.mjs                  # showcase build -> site/dist/
node tools/check-all.mjs        # rebuild + tokens, links, HTML, placeholders, size budgets
node --test tests/site.spec.mjs # end-to-end static server, quote capture, OIDC PKCE & PDF tests
```

Bracket placeholders (`[PHONE]` and so on) and `sample: true` content are intentional in the default showcase edition and render as labelled chips so zero placeholders break the build. A launch build (`SITE_MODE=launch node build.mjs`) fails until all placeholders and sample items are replaced; see [`site/LAUNCH-CHECKLIST.md`](./site/LAUNCH-CHECKLIST.md).
