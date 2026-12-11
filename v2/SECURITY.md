# Security and privacy — Merfee VTON v2

The system handles two kinds of sensitive data: **faces and bodies of shoppers**,
and **unreleased garments** belonging to brands. Both are treated as confidential
by default, and the design assumes that a mistake in one brand must not touch
another.

---

## 1. Threat model

| Threat | Impact | Mitigation |
|---|---|---|
| Cross-brand data access | Contract breach, legal exposure | Separate databases and buckets; brand-scoped tokens; no shared row store |
| Stolen media URL | Face/body leak | Private bucket, 15-minute signed URLs, no public objects |
| Forged generation request | Free compute, poisoned results | HMAC job tokens scoped to brand + job, 15-minute expiry |
| Forged callback | Fake "ready" state, injected assets | HMAC signature, timestamp window, asset key must match `brand_id/job_id` |
| Prompt injection through product data | Arbitrary instructions to the model | Prompts built from validated structured fields only; raw text never interpolated |
| Malicious upload | Stored XSS, decompression bomb, SSRF | MIME sniffing, size limits, re-encode images, never fetch user-supplied URLs server-side |
| SQL injection | Data loss | Parameterised queries only; no string-built SQL |
| Credential leak via git | Full compromise | Secrets untracked, rotated, scanned in CI |
| Shopper re-identification | Privacy harm | No PII in logs/metrics; retention; deletion on request |
| Model licence violation | Legal exposure | Territory and revenue gates recorded per brand; licence check in CI |

Out of scope for v2: protection against a compromised GPU provider. If Modal is
compromised, plaintext images are exposed during processing. This is accepted and
disclosed; the alternative (confidential computing) is not available at this
budget.

---

## 2. Tenant isolation

Physical, by deployment:

```
Brand A: Postgres A · Mongo A · R2 A · Railway A · Vercel A · secret set A
Brand B: Postgres B · Mongo B · R2 B · Railway B · Vercel B · secret set B
```

There is no shared database, no shared bucket, and no cross-brand query path.
`brand_id` exists in every row and key prefix so that a future consolidation
stays possible and so that exports are unambiguous.

The only shared component is GPU compute. Isolation there is enforced by:

1. **Job tokens.** Signed with the *brand's* `COMPUTE_SECRET`, containing
   `brand_id`, `job_id`, `exp`, and the permitted operation. A container rejects
   a token whose `brand_id` does not match the deployment it is serving.
2. **Server-derived keys.** The container never accepts an object key from the
   caller. Keys are built as `t/{brand_id}/outputs/{job_id}/…` after the token is
   verified.
3. **Scoped credentials.** The container's R2 credential can write only under
   `t/{brand_id}/`.
4. **No database access.** The container cannot read another brand's job state,
   because it cannot read job state at all.
5. **Ephemeral disk.** Container scratch is destroyed after the job; no weights or
   media persist between jobs except the read-only weight volume.

`COMPUTE_SECRET` is per brand. Sharing one secret across brands would collapse
isolation 1 and 2, so the provisioning script generates it per deployment.

---

## 3. Media handling

| Stage | Rule |
|---|---|
| Upload | Client PUTs directly to R2 with a presigned URL; file never transits Express |
| Validation | MIME sniffed from bytes, size capped, images re-encoded to strip EXIF and embedded scripts |
| Storage | Private bucket, SSE enabled, versioning off (so deletion is real) |
| Read | Signed URL, 15 min, per request, per object |
| Processing | Container downloads only the objects named in the token |
| Deletion | Cleanup job removes objects and rows, then records counts |

EXIF is stripped including GPS. Original filenames are never used as keys; keys
are opaque ids.

---

## 4. Consent and shopper rights

- Consent is captured before upload and stored with the policy version and
  timestamp (`tryon_users.consent_version`, `consent_events`). Both live in
  Postgres; MongoDB holds no consent copy.
- The shopper can delete a job (`DELETE /v1/jobs/:id`) and their account; both are
  hard deletes of media, executed by the cleanup job and reported back.
- Reuse of a shopper's photos for a later job is opt-in (`reuse_assets`) and only
  within the same brand deployment; the reusable objects are the latest
  `user_assets` rows per kind. There is no path for reuse across brands, because
  there is no shared store.
- No shopper data is used to train models in v2. If that changes, it becomes a
  separate, explicit consent.

Retention defaults are set per brand at deployment; development keeps everything.
Mechanism is in `DATA_MODEL.md` §4: R2 lifecycle rules plus an evented cleanup
job.

---

## 5. Application security

| Control | Implementation |
|---|---|
| Authentication | Short-lived shopper JWT; hashed brand API keys; platform key for metrics |
| Authorisation | Every job read checks `user_id`; admin routes require the brand key |
| Input validation | zod schemas from `packages/contracts` on every body, param and callback |
| Rate limiting | Per IP and per user on job creation and upload signing |
| CORS | Allow-list of the brand's registered origins; no `*` |
| Headers | `helmet` defaults, HSTS in production, no `X-Powered-By` |
| CSRF | Not applicable to token-auth JSON APIs; session cookie, if used, is `SameSite=Lax` |
| SSRF | No endpoint fetches a caller-supplied URL; catalogue imports use an allow-list of configured sources |
| Upload safety | Re-encode, strip metadata, cap pixels, reject SVG |
| SQL | Parameterised statements only; no dynamic identifiers from input |
| Dependency risk | `npm audit` in CI; lockfile committed; new deps require a stated reason |

---

## 6. Secrets

Current state: seven env files are tracked in git — `admin/.env`, `backend.env`,
`backend/.env`, `backend/backend.env`, `frontend.env`, `frontend/.env`,
`frontend/.env.example`. Treat every value in them as compromised.

Required actions before the first deploy (tracked as Phase 0 acceptance):

1. Add `.env`, `.env.*`, `*.env` to `.gitignore` and untrack the files
   (`git rm --cached`).
2. Rotate every credential that appeared in them: database passwords, Cloudinary
   keys, JWT secret, any API keys.
3. Purge history if the repository is shared outside the team (`git filter-repo`
   or BFG), and force-push only after coordinating with everyone who cloned it.
4. Move values to Railway/Vercel environment settings and the platform secret
   store.
5. Add a CI check (`gitleaks` or equivalent) that fails on new secret patterns.

Local development uses `.env.local`, which is never committed.

---

## 7. Model and licence compliance

Licences affect what we are allowed to deploy, so they are part of security in the
broad sense and are enforced in code.

| Model | Constraint | Enforcement |
|---|---|---|
| Qwen-Image-Edit-2511 | Apache-2.0 | Ship `LICENSE`/`NOTICE` with weights |
| FoxBaze try-on LoRA | Apache-2.0 | Same |
| Wan 2.2 (5B/14B) | Apache-2.0 | Same |
| Wan Animate 2 | Apache-2.0 | Same |
| HunyuanVideo 1.5 | Not licensed in EU, UK, South Korea | `brand_config.territory` check before enabling |
| LTX-2.5 | Paid licence at ≥ $10M revenue | `brand_config.revenueBand` (`gte_10m_lt_20m` or above); disabled until a paid licence is recorded |
| MiniMax H3 | Excluded: EU, UK, South Korea, USA; written authorisation ≥ $20M revenue; UI attribution | `territory` + `revenueBand` check; attribution string rendered if enabled |
| ArcFace weights (InsightFace zoo) | Non-commercial | **Development only**; production must use an open-licence face model (licence check enforces) |

The CI licence check reads `packages/contracts/models.json` and fails if a model
has no licence, no source URL, or a territory-restricted model is enabled for a
brand outside its territory.

Missing licence data is a build failure, not a warning. This is the check that
would have caught the earlier LoRA blocker automatically.

---

## 8. Logging and data minimisation

- Structured logs whitelist: `job_id`, `brand_id`, `state`, `stage`, `duration_ms`,
  metric values, error codes. No emails, no external customer ids, no image data.
- Request bodies are not logged. Errors are logged with a code and a redacted
  message.
- Metric labels never contain shopper identifiers; only `brand_id` and coarse
  buckets.
- Traces carry span names and timings, not payloads.
- A single `logger.ts` helper is the only way to log, so a rule change is one edit.

---

## 9. Incident response

| Incident | Immediate action | Follow-up |
|---|---|---|
| Secret leaked | Rotate, revoke sessions, redeploy | Audit access logs for the window |
| Media URL shared publicly | Revoke by rotating the signing key; signed URLs die | Check how the URL left the system |
| Cross-brand suspicion | Pause the shared compute queue, audit job tokens | Verify no shared credential exists |
| Model produces harmful output | Disable the model config row for the brand | Add the case to the eval set |
| Licence challenge | Disable the model across the fleet | Legal review before re-enable |

Each brand's admin view exposes a "pause generation" switch that sets
`features.generation = false` without a deploy.

---

## 10. Security acceptance for Phase 0

- [ ] Env files untracked; credentials rotated; CI secret scan active
- [ ] R2 bucket private; signing path tested; unsigned access returns 403
- [ ] Job token rejected when `brand_id` is tampered with
- [ ] Callback with a bad signature rejected and logged
- [ ] Job read by another user within the same brand returns 404
- [ ] Upload of an SVG, a 40 MB file, and a PNG with a script chunk all rejected
- [ ] `DELETE /v1/jobs/:id` removes objects and rows, verified in R2
- [ ] Licence check fails the build when a model entry is missing its licence
- [ ] `/metrics` returns 401 without the platform key
