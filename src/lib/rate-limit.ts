import { Ratelimit } from "@upstash/ratelimit";
import { kv } from "@vercel/kv";

let limiter: Ratelimit | null = null;

function getLimiter(): Ratelimit | null {
  if (limiter) return limiter;
  if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) return null;
  limiter = new Ratelimit({
    redis: kv,
    limiter: Ratelimit.slidingWindow(10, "60 s"),
    analytics: false,
    prefix: "cleancsv:rl",
  });
  return limiter;
}

export async function checkRateLimit(ip: string): Promise<{ success: boolean; remaining: number; reset: number }> {
  const rl = getLimiter();
  if (!rl) return { success: true, remaining: 999, reset: 0 };
  const result = await rl.limit(ip);
  return { success: result.success, remaining: result.remaining, reset: result.reset };
}
