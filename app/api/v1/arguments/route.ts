import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { addArgument, countTotalArguments, getArguments, participantId, resolveValidPollSlug, utcEdition } from "@app/lib/data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get("slug")?.trim() || "";
  if (!slug) return NextResponse.json({ error: "Poll slug is required." }, { status: 400 });
  let userId: string | null = null;
  try {
    userId = (await auth()).userId;
  } catch {
    userId = null;
  }
  const jar = await cookies();
  const viewerId = userId ? userId.slice(0, 36) : jar.get("st_participant")?.value;
  try {
    const canonicalSlug = await resolveValidPollSlug(slug);
    if (!canonicalSlug) return NextResponse.json({ error: "Poll not found." }, { status: 404 });
    const items = await getArguments(canonicalSlug, utcEdition(), viewerId);
    return NextResponse.json({ arguments: items });
  } catch (error) {
    console.error("Argument read failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Arguments could not be loaded right now." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { slug?: string; side?: string; content?: string } | null;
  const content = body?.content?.trim() || "";
  if (!body?.slug) return NextResponse.json({ error: "Poll not found." }, { status: 404 });
  if (!["yes", "no"].includes(body?.side || "")) return NextResponse.json({ error: "Choose a debate side." }, { status: 400 });
  if (content.length < 8 || content.length > 500) return NextResponse.json({ error: "Arguments must be between 8 and 500 characters." }, { status: 400 });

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
    if (!canonicalSlug) return NextResponse.json({ error: "Poll not found." }, { status: 404 });
    if (!userId && (await countTotalArguments(participant)) >= 1) {
      return NextResponse.json(
        { error: "Anonymous users can post 1 comment. Sign in to comment any number of times." },
        { status: 429 },
      );
    }
    const argument = await addArgument({ slug: canonicalSlug, edition: utcEdition(), participant, side: body.side as "yes" | "no", content });
    const response = NextResponse.json(
      {
        success: true,
        argument: {
          id: argument.id,
          side: body.side,
          content,
          displayName: userId ? "Member" : "Anonymous",
          createdAt: argument.createdAt.toISOString(),
          likes: 0,
          dislikes: 0,
          userReaction: null,
        },
      },
      { status: 201 },
    );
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
    console.error("Argument write failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Argument could not be posted right now." }, { status: 503 });
  }
}
