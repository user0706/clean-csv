import { NextResponse } from "next/server";
import { parseUpload } from "@/lib/parse-upload";
import { clean } from "@/lib/cleaner";
import { checkRateLimit } from "@/lib/rate-limit";

const MAX_FILE_SIZE = 1 * 1024 * 1024; // 1 MB

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1";
    const rl = await checkRateLimit(ip);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Rate limit exceeded", remaining: rl.remaining, reset: rl.reset },
        { status: 429, headers: { "Retry-After": String(Math.ceil((rl.reset - Date.now()) / 1000)) } },
      );
    }

    const upload = await parseUpload(req, MAX_FILE_SIZE);
    const result = clean(upload.buffer, {
      format: upload.format,
      dedupBy: upload.dedup.dedupBy,
      strategy: upload.dedup.strategy,
      fuzzy: upload.dedup.fuzzy,
      threshold: upload.dedup.threshold,
      normalize: upload.dedup.normalize,
      preview: upload.dedup.preview,
      encoding: upload.encoding,
      nullHandling: upload.nullHandling,
      nullsEqual: upload.dedup.nullsEqual,
      nullRepresentation: upload.nullRepresentation,
      filterInvalidEmails: upload.filterInvalidEmails,
      emailColumns: upload.emailColumns,
    });

    return new Response(result.body, {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "X-RateLimit-Remaining": String(rl.remaining),
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
