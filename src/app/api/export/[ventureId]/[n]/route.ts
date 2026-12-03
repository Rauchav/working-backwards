import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadMinutes, minutesCsv, minutesDoc } from "@/lib/minutes";

export async function GET(req: NextRequest, { params }: { params: Promise<{ ventureId: string; n: string }> }) {
  const { ventureId, n } = await params;
  const supabase = await createClient();
  const m = await loadMinutes(supabase, ventureId, Number(n));
  if (!m) return NextResponse.json({ error: "No disponible" }, { status: 404 });
  const base = `acta-fase-${n}`;
  return req.nextUrl.searchParams.get("format") === "doc"
    ? new NextResponse(minutesDoc(m), { headers: { "Content-Type": "application/msword; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.doc"` } })
    : new NextResponse(minutesCsv(m), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.csv"` } });
}
