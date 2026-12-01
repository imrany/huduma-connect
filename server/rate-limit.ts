import type {NextFunction, Request, Response} from 'express';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  name: string;
  windowMs: number;
  max: number;
  message?: string;
  skip?: (req: Request) => boolean;
}

const MAX_TRACKED_KEYS = 20_000;

function extractClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  } else if (Array.isArray(forwarded) && forwarded[0]) {
    const first = forwarded[0].split(',')[0]?.trim();
    if (first) return first;
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateLimitBucket>();

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(30_000, Math.min(options.windowMs, 120_000)));
  sweepTimer.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (options.skip && options.skip(req)) {
      next();
      return;
    }

    const now = Date.now();
    const key = `${options.name}:${extractClientIp(req)}`;
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && buckets.size >= MAX_TRACKED_KEYS) {
        for (const [existingKey, existingBucket] of buckets) {
          if (existingBucket.resetAt <= now || buckets.size >= MAX_TRACKED_KEYS) {
            buckets.delete(existingKey);
            if (buckets.size < MAX_TRACKED_KEYS) break;
          }
        }
      }
      bucket = {count: 1, resetAt: now + options.windowMs};
      buckets.set(key, bucket);
    } else {
      bucket.count += 1;
    }

    const remaining = Math.max(0, options.max - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));

    if (bucket.count > options.max) {
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({
        error: options.message || 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }

    next();
  };
}
