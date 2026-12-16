import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { settleVotes } from "../../../../drizzle/schema";
import { getDb, getParticipantVote, getTotals, participantId, resolveValidPollSlug, utcEdition } from "@app/lib/data";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { slug?: string; option?: string } | null;
  if (!body || !body.slug || !["yes", "no"].includes(body.option || "")) {
    return NextResponse.json({ error: "Choose a valid side." }, { status: 400 });
  }

  const edition = utcEdition();
  if (Date.now() >= new Date(`${edition}T00:00:00.000Z`).getTime() + 86_400_000) {
    return NextResponse.json({ error: "This poll has closed." }, { status: 410 });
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
    const canonicalSlug = await resolveValidPollSlug(body.slug);
    if (!canonicalSlug) {
      return NextResponse.json({ error: "Poll not found." }, { status: 404 });
    }
    const db = await getDb();
    const inserted = await db
      .insert(settleVotes)
      .values({
        editionDate: edition,
        pollSlug: canonicalSlug,
        participantId: participant,
        optionKey: body.option as "yes" | "no",
      })
      .onConflictDoNothing()
      .returning({ id: settleVotes.id });

    const vote = inserted.length
      ? (body.option as "yes" | "no")
      : await getParticipantVote(canonicalSlug, edition, participant);
    const results = await getTotals(canonicalSlug, edition);
    const response = NextResponse.json({
      success: true,
      alreadyVoted: !inserted.length,
      poll: { ...results, hasVoted: true, vote },
    });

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
    console.error("Vote write failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Vote could not be saved. Please try again." }, { status: 503 });
  }
}
