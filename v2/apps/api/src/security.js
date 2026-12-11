import crypto from 'node:crypto';

/**
 * Mirrors services/gpu/security.py. The token format must stay byte-compatible:
 * base64url(JSON claims) + "." + base64url(HMAC-SHA256(secret, JSON)).
 *
 * Claims are { brand_id, job_id, exp } with sorted keys and no whitespace.
 */

function b64encode(buffer) {
  return buffer.toString('base64url');
}

export function mintJobToken({ brandId, jobId, secret, ttlSeconds = 900, now = Math.floor(Date.now() / 1000) }) {
  const claims = { brand_id: brandId, job_id: jobId, exp: now + ttlSeconds };
  const raw = Buffer.from(JSON.stringify(claims));
  const signature = crypto.createHmac('sha256', secret).update(raw).digest();
  return `${b64encode(raw)}.${b64encode(signature)}`;
}

export function signCallback(secret, timestamp, body) {
  const message = Buffer.concat([Buffer.from(`${timestamp}.`), Buffer.from(body)]);
  return `sha256=${crypto.createHmac('sha256', secret).update(message).digest('hex')}`;
}

export function verifyCallbackSignature({ secret, timestamp, signature, body, now = Math.floor(Date.now() / 1000) }) {
  if (!timestamp || !signature) return false;
  if (Math.abs(now - Number(timestamp)) > 300) return false;
  const expected = signCallback(secret, timestamp, body);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
