import { NextResponse } from "next/server";
import { suggestRules } from "@/lib/cleaner";
import { checkRateLimit } from "@/lib/rate-limit";

const MAX_FILE_SIZE = 1 * 1024 * 1024;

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

    const contentType = req.headers.get("content-type") ?? "";
    let buffer: Buffer;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!file || !(file instanceof File)) {
        return NextResponse.json({ error: "Missing file in form data" }, { status: 400 });
      }
      const ab = await file.arrayBuffer();
      if (ab.byteLength > MAX_FILE_SIZE) {
        return NextResponse.json({ error: "File too large. Max: 1 MB" }, { status: 400 });
      }
      buffer = Buffer.from(ab);
    } else {
      const body = await req.arrayBuffer();
      if (body.byteLength > MAX_FILE_SIZE) {
        return NextResponse.json({ error: "Body too large. Max: 1 MB" }, { status: 400 });
      }
      buffer = Buffer.from(body);
    }

    const suggestions = suggestRules(buffer);
    return NextResponse.json(suggestions, {
      headers: { "X-RateLimit-Remaining": String(rl.remaining) },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
