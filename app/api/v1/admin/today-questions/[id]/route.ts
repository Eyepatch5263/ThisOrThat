import { NextResponse } from "next/server";
import { requireAdmin } from "@app/lib/adminAuth";
import { deleteTodayQuestion, setTodayQuestionActive } from "@app/lib/data";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (admin.error) return admin.error;

  const { id } = await params;
  const questionId = Number(id);
  if (!Number.isInteger(questionId) || questionId <= 0) {
    return NextResponse.json({ error: "Invalid question ID." }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as { active?: boolean } | null;
  if (typeof body?.active !== "boolean") {
    return NextResponse.json({ error: "active boolean is required." }, { status: 400 });
  }

  try {
    const updated = await setTodayQuestionActive(questionId, body.active);
    if (!updated) {
      return NextResponse.json({ error: "Question not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, question: updated });
  } catch (error) {
    console.error("Admin today-question update failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not update Today’s question." }, { status: 503 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (admin.error) return admin.error;

  const { id } = await params;
  const questionId = Number(id);
  if (!Number.isInteger(questionId) || questionId <= 0) {
    return NextResponse.json({ error: "Invalid question ID." }, { status: 400 });
  }

  try {
    const deleted = await deleteTodayQuestion(questionId);
    if (!deleted) {
      return NextResponse.json({ error: "Question not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin today-question delete failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not delete Today’s question." }, { status: 503 });
  }
}
