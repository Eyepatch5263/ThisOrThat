import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { participantId, toggleArgumentReaction } from "@app/lib/data";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const argumentId = Number(id);
  if (!Number.isInteger(argumentId) || argumentId <= 0) {
    return NextResponse.json({ error: "Invalid argument ID." }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as { reaction?: string } | null;
  if (body?.reaction !== "like" && body?.reaction !== "dislike") {
    return NextResponse.json({ error: "Choose like or dislike." }, { status: 400 });
  }

  let userId: string | null = null;
  try {
    userId = (await auth()).userId;
  } catch {
    userId = null;
  }
  const jar = await cookies();
  const existing = jar.get("st_participant")?.value;
  const participant = userId ? userId.slice(0, 36) : participantId(existing);

  try {
    const result = await toggleArgumentReaction(argumentId, participant, body.reaction);
    if (!result) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }
    const response = NextResponse.json({ success: true, ...result });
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
    console.error("Reaction write failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not save reaction right now." }, { status: 503 });
  }
}
