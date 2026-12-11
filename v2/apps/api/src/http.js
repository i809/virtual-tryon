import jwt from 'jsonwebtoken';

import { log } from './log.js';

export class ApiError extends Error {
  constructor(status, code, detail = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export function signSession({ userId, brandId }, secret) {
  return jwt.sign({ brand: brandId }, secret, { subject: userId, expiresIn: '2h' });
}

export function requireSession({ secret, brandId }) {
  return (req, _res, next) => {
    const [scheme, token] = (req.get('authorization') || '').split(' ');
    if (scheme !== 'Bearer' || !token) return next(new ApiError(401, 'unauthorized'));
    try {
      const claims = jwt.verify(token, secret);
      if (claims.brand !== brandId || !claims.sub) throw new Error('wrong brand');
      req.shopper = { externalCustomer: claims.sub };
      return next();
    } catch {
      return next(new ApiError(401, 'unauthorized'));
    }
  };
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(error, _req, res, _next) {
  if (error instanceof ApiError) {
    return res.status(error.status).json({ error: error.code, ...error.detail });
  }
  if (error?.name === 'ZodError') {
    return res.status(400).json({
      error: 'invalid_payload',
      issues: error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message
      }))
    });
  }
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'invalid_json' });
  }
  // Log the class only: messages can contain signed URLs or payload fragments.
  log.error({ error: error?.name ?? 'Error' }, 'unhandled request error');
  return res.status(500).json({ error: 'internal_error' });
}
