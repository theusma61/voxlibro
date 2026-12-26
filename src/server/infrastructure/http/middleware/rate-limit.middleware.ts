import type { NextFunction, Request, Response } from 'express';
import { RateLimitError } from '../../../../shared/domain/errors.js';
import type { AuthenticatedRequest } from './auth.middleware.js';

interface Bucket {
  timestamps: number[];
}

/**
 * Lightweight per-user sliding-window rate limiter designed for multi-user free-tier stability.
 */
export function createRateLimitMiddleware(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, Bucket>();

  // Periodic cleanup prevents unbounded memory growth over long-lived Cloud Run instances
  const cleanupInterval = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [key, bucket] of buckets.entries()) {
      bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
      if (bucket.timestamps.length === 0) {
        buckets.delete(key);
      }
    }
  }, options.windowMs);
  cleanupInterval.unref();

  return (req: Request, _res: Response, next: NextFunction) => {
    const authReq = req as AuthenticatedRequest;
    const key = authReq.clientKey || `ip:${req.ip || 'unknown'}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;

    const bucket = buckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      return next(new RateLimitError());
    }

    bucket.timestamps.push(now);
    buckets.set(key, bucket);
    next();
  };
}
