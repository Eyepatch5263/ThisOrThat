import { NextResponse } from "next/server";
import { requireAdmin } from "@app/lib/adminAuth";
import { addTodayQuestion, listAllTodayQuestions } from "@app/lib/data";

export const dynamic = "force-dynamic";

const categories = new Set(["Relationships", "Food", "Entertainment", "Lifestyle", "Work", "Technology", "Social norms", "Education"]);

export async function GET() {
  const admin = await requireAdmin();
  if (admin.error) return admin.error;

  try {
    const questions = await listAllTodayQuestions();
    return NextResponse.json({ questions });
  } catch (error) {
    console.error("Admin today-questions read failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not load Today’s questions." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (admin.error) return admin.error;

  const body = (await request.json().catch(() => null)) as {
    question?: string;
    category?: string;
    description?: string;
    yesLabel?: string;
    noLabel?: string;
  } | null;

  const question = body?.question?.trim() || "";
  const category = body?.category?.trim() || "";
  const description = body?.description?.trim() || "";
  const yesLabel = body?.yesLabel?.trim() || "Yes";
  const noLabel = body?.noLabel?.trim() || "No";

  if (question.length < 12 || question.length > 140) {
    return NextResponse.json({ error: "Question must be between 12 and 140 characters." }, { status: 400 });
  }
  if (!categories.has(category)) {
    return NextResponse.json({ error: "Choose a valid category." }, { status: 400 });
  }
  if (description.length > 400) {
    return NextResponse.json({ error: "Description must be 400 characters or fewer." }, { status: 400 });
  }
  if (yesLabel.length > 80 || noLabel.length > 80) {
    return NextResponse.json({ error: "Option labels must be 80 characters or fewer." }, { status: 400 });
  }

  try {
    const created = await addTodayQuestion({ question, category, description, yesLabel, noLabel });
    return NextResponse.json({ success: true, question: created }, { status: 201 });
  } catch (error) {
    console.error("Admin today-question write failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not publish Today’s question." }, { status: 503 });
  }
}
