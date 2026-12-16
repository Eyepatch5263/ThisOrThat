import { NextResponse } from "next/server";
import { requireAdmin } from "@app/lib/adminAuth";
import { getAdminStats, listSubmissions, type SubmissionStatus } from "@app/lib/data";

export const dynamic = "force-dynamic";

const validStatuses = new Set<SubmissionStatus>(["pending", "approved", "rejected", "archived"]);

export async function GET(request: Request) {
  const admin = await requireAdmin();
  if (admin.error) return admin.error;

  const statusParam = new URL(request.url).searchParams.get("status");
  const status = statusParam && validStatuses.has(statusParam as SubmissionStatus)
    ? (statusParam as SubmissionStatus)
    : undefined;

  try {
    const [submissions, stats] = await Promise.all([listSubmissions(status), getAdminStats()]);
    return NextResponse.json({ submissions, stats });
  } catch (error) {
    console.error("Admin submissions read failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Could not load submissions." }, { status: 503 });
  }
}
