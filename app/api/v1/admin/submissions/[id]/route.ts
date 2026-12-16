import { NextResponse } from "next/server";
import { requireAdmin } from "@app/lib/adminAuth";
import { deleteCommunitySubmission, updateSubmissionStatus, type SubmissionStatus } from "@app/lib/data";

const validStatuses = new Set<SubmissionStatus>(["pending", "approved", "rejected", "archived"]);

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (admin.error) return admin.error;

  const { id } = await params;
  const submissionId = Number(id);
  if (!Number.isInteger(submissionId) || submissionId <= 0) {
    return NextResponse.json({ error: "Invalid submission ID." }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as { status?: string } | null;
  if (!body?.status || !validStatuses.has(body.status as SubmissionStatus)) {
    return NextResponse.json({ error: "Invalid status." }, { status: 400 });
  }

  try {
    const submission = await updateSubmissionStatus(submissionId, body.status as SubmissionStatus);
    if (!submission) {
      return NextResponse.json({ error: "Submission not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, submission });
  } catch (error) {
    console.error("Admin submission update failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not update submission." }, { status: 503 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (admin.error) return admin.error;

  const { id } = await params;
  const submissionId = Number(id);
  if (!Number.isInteger(submissionId) || submissionId <= 0) {
    return NextResponse.json({ error: "Invalid submission ID." }, { status: 400 });
  }

  try {
    const deleted = await deleteCommunitySubmission(submissionId);
    if (!deleted) {
      return NextResponse.json({ error: "Submission not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin submission delete failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not delete submission." }, { status: 503 });
  }
}
