import { NextResponse } from "next/server";
import { parseUpload } from "@/lib/parse-upload";
import { clean } from "@/lib/cleaner";

const MAX_FILE_SIZE = 4.5 * 1024 * 1024; // 4.5 MB

export async function POST(req: Request) {
  try {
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
      headers: { "Content-Type": result.contentType },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
