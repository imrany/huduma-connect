import type {NextFunction, Request, Response} from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
  keyGenerator?: (req: Request) => string;
  skip?: (req: Request) => boolean;
}

const MAX_BUCKETS_PER_LIMITER = 20_000;

export function getClientIp(req: Request): string {
  const rawIp = req.ip || req.socket.remoteAddress || 'unknown';
  return rawIp.trim() || 'unknown';
}

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, Bucket>();

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (now >= entry.resetAt) {
        buckets.delete(key);
      }
    }
  }, Math.max(30_000, Math.min(options.windowMs, 120_000)));
  sweepTimer.unref();

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    if (options.skip?.(req)) {
      next();
      return;
    }

    const now = Date.now();
    const subject = options.keyGenerator ? options.keyGenerator(req) : getClientIp(req);
    const key = `${options.keyPrefix}:${subject}`;

    let entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      if (buckets.size >= MAX_BUCKETS_PER_LIMITER) {
        for (const [k, v] of buckets.entries()) {
          if (now >= v.resetAt) buckets.delete(k);
        }
        if (buckets.size >= MAX_BUCKETS_PER_LIMITER) {
          const oldest = buckets.keys().next().value;
          if (oldest) buckets.delete(oldest);
        }
      }
      entry = {count: 1, resetAt: now + options.windowMs};
      buckets.set(key, entry);
    } else {
      entry.count += 1;
    }

    const remaining = Math.max(0, options.max - entry.count);
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > options.max) {
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({
        error:
          options.message ||
          `Too many requests. Please wait ${resetSeconds} seconds and try again.`,
      });
      return;
    }

    next();
  };
}
