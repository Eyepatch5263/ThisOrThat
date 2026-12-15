import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { addSubmission, countRecentSubmissions, participantId } from "@app/lib/data";

const categories = new Set(["Relationships", "Food", "Entertainment", "Lifestyle", "Work", "Technology", "Social norms", "Education"]);

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { question?: string; category?: string; rationale?: string } | null;
  const question = body?.question?.trim() || "";
  const category = body?.category?.trim() || "";
  const rationale = body?.rationale?.trim() || "";
  if (question.length < 12 || question.length > 140) return NextResponse.json({ error: "Question must be between 12 and 140 characters." }, { status: 400 });
  if (!categories.has(category)) return NextResponse.json({ error: "Choose a valid category." }, { status: 400 });
  if (rationale.length > 400) return NextResponse.json({ error: "Context must be 400 characters or fewer." }, { status: 400 });

  let userId: string | null = null;
  try {
    userId = (await auth()).userId;
  } catch {
    userId = null;
  }
  const jar = await cookies();
  const existing = jar.get("st_participant")?.value;
  const participant = userId ? userId.slice(0, 36) : participantId(existing);
  const dailyLimit = userId ? 4 : 1;

  try {
    if (await countRecentSubmissions(participant, new Date(Date.now() - 24 * 60 * 60 * 1000)) >= dailyLimit) {
      return NextResponse.json(
        {
          error: userId
            ? "You’ve reached today’s limit of 4 submissions. Try again tomorrow."
            : "Anonymous users can submit 1 question per day. Sign in to submit up to 4 per day.",
        },
        { status: 429 },
      );
    }
    const submission = await addSubmission({ participant, question, category, rationale });
    const response = NextResponse.json({ success: true, status: "pending", id: submission.id }, { status: 201 });
    if (!userId && !existing) {
      response.cookies.set("st_participant", participant, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
      });
    }
    return response;
  } catch (error) {
    console.error("Question submission failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Submission could not be saved right now." }, { status: 503 });
  }
}
