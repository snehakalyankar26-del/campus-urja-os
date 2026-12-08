# Security Policy — CampusUrja OS

## Supported Versions

| Version        | Supported | Deployment                         |
| -------------- | --------- | ---------------------------------- |
| `2.x` (`main`) | Yes       | https://campus-urja-os.netlify.app |
| `< 2.0`        | No        | Upgrade to `main`                  |

## Security Architecture Summary

- **Zero Secrets / Zero Paid APIs:** No API keys, tokens, or PII databases are stored in code or browser storage.
- **Strict XSS Prevention:** All DOM rendering uses `textContent` and `document.createElementNS`; raw `innerHTML` is never used.
- **Strict Input Validation & Whitelisting:** Shared validators (`src/js/validators.mjs`) enforce numeric bounds, regex whitelists, and length caps on both client and serverless API.
- **Serverless Hardening (`netlify/functions/optimize.mjs`):**
  - `16 KB` request body limit (`413 Payload Too Large`)
  - Strict `application/json` Content-Type check on POST (`415 Unsupported Media Type`)
  - Sliding-window per-IP rate limiting with stale-bucket pruning (`60 req/min`, `429 Too Many Requests`)
  - Strict CORS origin allowlist (`403 Forbidden` on disallowed origins)
  - Generic error payloads (no stack traces or internal paths leaked)
- **Content Security Policy & Transport:** Enforced via `netlify.toml` (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`).

## Reporting a Vulnerability

If you discover a security issue, please **do not** open a public GitHub issue with exploit details.

1. Email the maintainer via GitHub profile (`@snehakalyankar26-del`) or Netlify project contact.
2. Include reproduction steps, affected endpoint/file, and expected vs. actual behavior.
3. Initial acknowledgment within **48 hours**; critical fixes patched within **72 hours**.
