import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCommunityPolls, getParticipantVote, getTodayQuestions, getTotals, participantId, recordVisitor, utcEdition } from "@app/lib/data";

export const dynamic = "force-dynamic";

export async function GET() {
  let userId: string | null = null;
  try {
    userId = (await auth()).userId;
  } catch {
    userId = null;
  }

  const jar = await cookies();
  const current = jar.get("st_participant")?.value;
  const participant = userId ? userId.slice(0, 36) : participantId(current);
  const canLookupVotes = Boolean(userId || current);
  const edition = utcEdition();

  try {
    const remaining = Math.max(0, new Date(new Date(`${edition}T00:00:00.000Z`).getTime() + 86_400_000).getTime() - Date.now());
    const closesIn = `${Math.floor(remaining / 3_600_000)}h ${Math.floor((remaining % 3_600_000) / 60_000)}m`;
    const closed = new Date() >= new Date(new Date(`${edition}T00:00:00.000Z`).getTime() + 86_400_000);

    const [rawToday, rawCommunity] = await Promise.all([
      getTodayQuestions(),
      getCommunityPolls(),
      recordVisitor(participant).catch(() => {}),
    ]);
    const hydrate = async (list: Array<(typeof rawToday)[number] | (typeof rawCommunity)[number]>) =>
      Promise.all(
        list.map(async (p) => {
          const vote = canLookupVotes ? await getParticipantVote(p.slug, edition, participant) : undefined;
          if (!vote && !closed) return { ...p, closesIn, hasVoted: false, closed: false };
          const results = await getTotals(p.slug, edition);
          return { ...p, ...results, closesIn, hasVoted: Boolean(vote), vote, closed };
        }),
      );

    const [polls, communityPolls] = await Promise.all([hydrate(rawToday), hydrate(rawCommunity)]);
    const response = NextResponse.json({
      edition,
      polls,
      communityPolls,
      votedCount: polls.filter((p) => p.hasVoted).length,
    });
    if (!userId && !current) {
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
    console.error("Edition read failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Polls are temporarily unavailable." }, { status: 503 });
  }
}
