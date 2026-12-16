import { drizzle as drizzleProxy } from "drizzle-orm/sqlite-proxy";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import { and, asc, count, desc, eq, gte, inArray, lt } from "drizzle-orm";
import * as schema from "../../drizzle/schema";
import { argumentReactions, community, debateArguments, platformVisitors, questionSubmissions, settleVotes, todayQuestions } from "../../drizzle/schema";

function buildTodaySlug(question: string, editionDate = utcEdition()) {
  const name =
    question
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 75) || "question";
  return `${editionDate}_${name}`.slice(0, 96);
}

export async function archiveExpiredTodayQuestions() {
  const db = await getDb();
  const todayStart = new Date(`${utcEdition()}T00:00:00.000Z`);
  await db
    .update(todayQuestions)
    .set({ active: false })
    .where(and(eq(todayQuestions.active, true), lt(todayQuestions.createdAt, todayStart)));
}

export async function getTodayQuestions() {
  await archiveExpiredTodayQuestions();
  const db = await getDb();
  const todayStart = new Date(`${utcEdition()}T00:00:00.000Z`);
  const rows = await db
    .select()
    .from(todayQuestions)
    .where(and(eq(todayQuestions.active, true), gte(todayQuestions.createdAt, todayStart)))
    .orderBy(desc(todayQuestions.id))
    .limit(4);
  return rows.map((row, index) => ({
    slug: row.slug || buildTodaySlug(row.question, row.createdAt.toISOString().slice(0, 10)),
    category: row.category,
    eyebrow: `${String(index + 1).padStart(2, "0")} · TODAY’S EDITION`,
    question: row.question,
    description: row.description || "Where do you stand? Pick a side and make your case.",
    yes: row.yesLabel,
    no: row.noLabel,
    section: "today" as const,
  }));
}

export async function listAllTodayQuestions() {
  await archiveExpiredTodayQuestions();
  const db = await getDb();
  const rows = await db.select().from(todayQuestions).orderBy(desc(todayQuestions.createdAt), desc(todayQuestions.id));
  if (rows.length === 0) return [];

  const slugs = rows.map((r) => r.slug || buildTodaySlug(r.question, r.createdAt.toISOString().slice(0, 10)));
  const voteRows = await db
    .select({
      pollSlug: settleVotes.pollSlug,
      optionKey: settleVotes.optionKey,
      total: count(),
    })
    .from(settleVotes)
    .where(inArray(settleVotes.pollSlug, slugs))
    .groupBy(settleVotes.pollSlug, settleVotes.optionKey);

  const countMap = new Map<string, { yesVotes: number; noVotes: number }>();
  for (const v of voteRows) {
    const entry = countMap.get(v.pollSlug) ?? { yesVotes: 0, noVotes: 0 };
    if (v.optionKey === "yes") entry.yesVotes = Number(v.total || 0);
    if (v.optionKey === "no") entry.noVotes = Number(v.total || 0);
    countMap.set(v.pollSlug, entry);
  }

  return rows.map((r) => {
    const slug = r.slug || buildTodaySlug(r.question, r.createdAt.toISOString().slice(0, 10));
    const counts = countMap.get(slug) ?? { yesVotes: 0, noVotes: 0 };
    return { ...r, slug, yesVotes: counts.yesVotes, noVotes: counts.noVotes };
  });
}

export async function addTodayQuestion(input: {
  question: string;
  category: string;
  description: string;
  yesLabel: string;
  noLabel: string;
}) {
  const db = await getDb();
  let slug = buildTodaySlug(input.question);
  const existing = await db
    .select({ id: todayQuestions.id })
    .from(todayQuestions)
    .where(eq(todayQuestions.slug, slug))
    .limit(1);
  if (existing.length > 0) {
    slug = `${slug.slice(0, 91)}-${Date.now().toString(36).slice(-4)}`;
  }

  const [row] = await db
    .insert(todayQuestions)
    .values({
      slug,
      question: input.question,
      category: input.category,
      description: input.description || null,
      yesLabel: input.yesLabel || "Yes",
      noLabel: input.noLabel || "No",
    })
    .returning();
  return row;
}

export async function setTodayQuestionActive(id: number, active: boolean) {
  const db = await getDb();
  if (active) {
    const [existing] = await db
      .select({ question: todayQuestions.question })
      .from(todayQuestions)
      .where(eq(todayQuestions.id, id))
      .limit(1);
    if (!existing) return null;
    const [row] = await db
      .update(todayQuestions)
      .set({ active: true, createdAt: new Date(), slug: buildTodaySlug(existing.question) })
      .where(eq(todayQuestions.id, id))
      .returning();
    return row ?? null;
  }
  const [row] = await db
    .update(todayQuestions)
    .set({ active: false })
    .where(eq(todayQuestions.id, id))
    .returning();
  return row ?? null;
}

export async function archiveExpiredCommunityQuestions() {
  const db = await getDb();
  const todayStart = new Date(`${utcEdition()}T00:00:00.000Z`);
  await db
    .update(questionSubmissions)
    .set({ status: "archived" })
    .where(and(eq(questionSubmissions.status, "approved"), lt(questionSubmissions.createdAt, todayStart)));
  await db
    .update(community)
    .set({ active: false })
    .where(and(eq(community.active, true), lt(community.createdAt, todayStart)));
}

async function buildUniqueCommunitySlug(db: BaseSQLiteDatabase<"async", unknown, typeof schema>, question: string, submissionId: number) {
  let slug = buildTodaySlug(question);
  const existing = await db
    .select({ id: community.id, submissionId: community.submissionId })
    .from(community)
    .where(eq(community.slug, slug))
    .limit(1);
  if (existing.length > 0 && existing[0].submissionId !== submissionId) {
    slug = `${slug.slice(0, 91)}-${Date.now().toString(36).slice(-4)}`;
  }
  return slug;
}

export async function getCommunityPolls() {
  await archiveExpiredCommunityQuestions();
  const db = await getDb();
  const todayStart = new Date(`${utcEdition()}T00:00:00.000Z`);

  // Backfill any today-approved submissions that were approved before the community table existed.
  const approvedSubs = await db
    .select()
    .from(questionSubmissions)
    .where(and(eq(questionSubmissions.status, "approved"), gte(questionSubmissions.createdAt, todayStart)));
  for (const sub of approvedSubs) {
    const [found] = await db
      .select({ id: community.id })
      .from(community)
      .where(eq(community.submissionId, sub.id))
      .limit(1);
    if (!found) {
      const slug = await buildUniqueCommunitySlug(db, sub.question, sub.id);
      await db.insert(community).values({
        submissionId: sub.id,
        slug,
        question: sub.question,
        category: sub.category,
        description: sub.rationale,
        active: true,
        createdAt: sub.createdAt,
      });
    }
  }

  const rows = await db
    .select()
    .from(community)
    .where(and(eq(community.active, true), gte(community.createdAt, todayStart)))
    .orderBy(desc(community.id));
  return rows.map((row, index) => ({
    slug: row.slug,
    category: row.category,
    eyebrow: `${String(index + 1).padStart(2, "0")} · COMMUNITY`,
    question: row.question,
    description: row.description || "Community question — pick a side and join the debate.",
    yes: "Yes",
    no: "No",
    section: "community" as const,
  }));
}

async function deletePollData(db: BaseSQLiteDatabase<"async", unknown, typeof schema>, pollSlug: string) {
  const args = await db
    .select({ id: debateArguments.id })
    .from(debateArguments)
    .where(eq(debateArguments.pollSlug, pollSlug));
  if (args.length > 0) {
    await db
      .delete(argumentReactions)
      .where(inArray(argumentReactions.argumentId, args.map((a) => a.id)));
  }
  await db.delete(debateArguments).where(eq(debateArguments.pollSlug, pollSlug));
  await db.delete(settleVotes).where(eq(settleVotes.pollSlug, pollSlug));
}

export async function deleteTodayQuestion(id: number) {
  const db = await getDb();
  const [deleted] = await db
    .delete(todayQuestions)
    .where(eq(todayQuestions.id, id))
    .returning({ id: todayQuestions.id, slug: todayQuestions.slug, question: todayQuestions.question, createdAt: todayQuestions.createdAt });
  if (!deleted) return false;
  await deletePollData(db, deleted.slug || buildTodaySlug(deleted.question, deleted.createdAt.toISOString().slice(0, 10)));
  return true;
}

export async function deleteCommunitySubmission(id: number) {
  const db = await getDb();
  const [deletedCommunity] = await db
    .delete(community)
    .where(eq(community.submissionId, id))
    .returning({ slug: community.slug });
  const [deleted] = await db.delete(questionSubmissions).where(eq(questionSubmissions.id, id)).returning({ id: questionSubmissions.id });
  if (!deleted && !deletedCommunity) return false;
  if (deletedCommunity?.slug) {
    await deletePollData(db, deletedCommunity.slug);
  }
  await deletePollData(db, `submission-${id}`);
  return true;
}

export async function resolveValidPollSlug(slug: string): Promise<string | null> {
  const db = await getDb();
  const todayStart = new Date(`${utcEdition()}T00:00:00.000Z`);

  const todayRows = await db
    .select({ id: todayQuestions.id, slug: todayQuestions.slug, question: todayQuestions.question, createdAt: todayQuestions.createdAt })
    .from(todayQuestions)
    .where(and(eq(todayQuestions.active, true), gte(todayQuestions.createdAt, todayStart)));

  for (const row of todayRows) {
    const canonical = row.slug || buildTodaySlug(row.question, row.createdAt.toISOString().slice(0, 10));
    if (slug === canonical || slug === `today-${row.id}`) {
      return canonical;
    }
  }

  const communityRows = await db
    .select({ slug: community.slug })
    .from(community)
    .where(and(eq(community.slug, slug), eq(community.active, true), gte(community.createdAt, todayStart)))
    .limit(1);
  if (communityRows.length > 0) return communityRows[0].slug;

  const subMatch = /^submission-(\d+)$/.exec(slug);
  if (subMatch) {
    const id = Number(subMatch[1]);
    const [communityBySub] = await db
      .select({ slug: community.slug })
      .from(community)
      .where(and(eq(community.submissionId, id), eq(community.active, true), gte(community.createdAt, todayStart)))
      .limit(1);
    if (communityBySub) return communityBySub.slug;
  }

  return null;
}

export async function isValidPollSlug(slug: string) {
  return (await resolveValidPollSlug(slug)) !== null;
}

export type ReactionType = "like" | "dislike";

export async function getArguments(slug: string, edition: string, viewerParticipantId?: string) {
  const db = await getDb();
  const rows = await db
    .select({
      id: debateArguments.id,
      side: debateArguments.side,
      content: debateArguments.content,
      createdAt: debateArguments.createdAt,
    })
    .from(debateArguments)
    .where(and(eq(debateArguments.pollSlug, slug), eq(debateArguments.editionDate, edition)))
    .orderBy(desc(debateArguments.createdAt), desc(debateArguments.id));

  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const reactionCounts = await db
    .select({
      argumentId: argumentReactions.argumentId,
      reaction: argumentReactions.reaction,
      total: count(),
    })
    .from(argumentReactions)
    .where(inArray(argumentReactions.argumentId, ids))
    .groupBy(argumentReactions.argumentId, argumentReactions.reaction);

  const countMap = new Map<number, { likes: number; dislikes: number }>();
  for (const row of reactionCounts) {
    const entry = countMap.get(row.argumentId) ?? { likes: 0, dislikes: 0 };
    if (row.reaction === "like") entry.likes = Number(row.total || 0);
    if (row.reaction === "dislike") entry.dislikes = Number(row.total || 0);
    countMap.set(row.argumentId, entry);
  }

  const viewerMap = new Map<number, ReactionType>();
  if (viewerParticipantId) {
    const viewerRows = await db
      .select({ argumentId: argumentReactions.argumentId, reaction: argumentReactions.reaction })
      .from(argumentReactions)
      .where(and(inArray(argumentReactions.argumentId, ids), eq(argumentReactions.participantId, viewerParticipantId)));
    for (const row of viewerRows) {
      viewerMap.set(row.argumentId, row.reaction);
    }
  }

  return rows.map((row) => {
    const counts = countMap.get(row.id) ?? { likes: 0, dislikes: 0 };
    return {
      id: row.id,
      side: row.side,
      content: row.content,
      displayName: "Anonymous",
      createdAt: row.createdAt.toISOString(),
      likes: counts.likes,
      dislikes: counts.dislikes,
      userReaction: viewerMap.get(row.id) ?? null,
    };
  });
}

export async function toggleArgumentReaction(argumentId: number, participant: string, reaction: ReactionType) {
  const db = await getDb();
  const [target] = await db
    .select({ id: debateArguments.id })
    .from(debateArguments)
    .where(eq(debateArguments.id, argumentId))
    .limit(1);
  if (!target) return null;

  const [existing] = await db
    .select({ id: argumentReactions.id, reaction: argumentReactions.reaction })
    .from(argumentReactions)
    .where(and(eq(argumentReactions.argumentId, argumentId), eq(argumentReactions.participantId, participant)))
    .limit(1);

  let userReaction: ReactionType | null = reaction;
  if (existing) {
    if (existing.reaction === reaction) {
      await db.delete(argumentReactions).where(eq(argumentReactions.id, existing.id));
      userReaction = null;
    } else {
      await db.update(argumentReactions).set({ reaction }).where(eq(argumentReactions.id, existing.id));
    }
  } else {
    await db.insert(argumentReactions).values({ argumentId, participantId: participant, reaction });
  }

  const reactionCounts = await db
    .select({ reaction: argumentReactions.reaction, total: count() })
    .from(argumentReactions)
    .where(eq(argumentReactions.argumentId, argumentId))
    .groupBy(argumentReactions.reaction);

  const likes = Number(reactionCounts.find((r) => r.reaction === "like")?.total || 0);
  const dislikes = Number(reactionCounts.find((r) => r.reaction === "dislike")?.total || 0);
  return { likes, dislikes, userReaction };
}

export function utcEdition() { return new Date().toISOString().slice(0, 10); }
export function participantId(cookieValue?: string) { return cookieValue && /^[0-9a-f-]{36}$/i.test(cookieValue) ? cookieValue : crypto.randomUUID(); }
const DEFAULT_D1_DATABASE_ID = "4a916a35-37b3-4618-b9fe-a031488c3d28";

type D1RawResponse = {
  success: boolean;
  errors?: Array<{ message?: string }>;
  result?: Array<{ success?: boolean; results?: { rows?: unknown[][] } }>;
};

function createD1HttpDb(accountId: string, apiToken: string, databaseId: string) {
  return drizzleProxy(
    async (sql, params, method) => {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/raw`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sql,
            params: params.map((p) => (p instanceof Date ? p.getTime() : p)),
          }),
          cache: "no-store",
        },
      );
      const data = (await response.json()) as D1RawResponse;
      if (!response.ok || !data.success) {
        const msg = data.errors?.[0]?.message || `D1 HTTP query failed (${response.status})`;
        throw new Error(msg);
      }
      const rawRows = data.result?.[0]?.results?.rows ?? [];
      if (method === "get") {
        return { rows: (rawRows[0] ?? undefined) as unknown as unknown[] };
      }
      if (method === "run") {
        return { rows: [] };
      }
      return { rows: rawRows };
    },
    { schema },
  );
}

export async function getDb(): Promise<BaseSQLiteDatabase<"async", unknown, typeof schema>> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID || DEFAULT_D1_DATABASE_ID;
  if (!accountId || !apiToken) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set.");
  }
  return createD1HttpDb(accountId, apiToken, databaseId);
}
export async function getTotals(slug: string, edition: string) {
  const db = await getDb();
  const rows = await db.select({ optionKey: settleVotes.optionKey, total: count() }).from(settleVotes)
    .where(and(eq(settleVotes.pollSlug, slug), eq(settleVotes.editionDate, edition))).groupBy(settleVotes.optionKey);
  const yes = Number(rows.find(r => r.optionKey === "yes")?.total || 0);
  const no = Number(rows.find(r => r.optionKey === "no")?.total || 0);
  const total = yes + no;
  return { votes: total, yesPct: total ? Math.round(yes * 100 / total) : 50 };
}
export async function getParticipantVote(slug: string, edition: string, participant: string) {
  const db = await getDb();
  const rows = await db.select({ optionKey: settleVotes.optionKey }).from(settleVotes)
    .where(and(eq(settleVotes.pollSlug, slug), eq(settleVotes.editionDate, edition), eq(settleVotes.participantId, participant))).limit(1);
  return rows[0]?.optionKey;
}
export async function countTotalArguments(participant: string) {
  const db = await getDb();
  const rows = await db.select({ total: count() }).from(debateArguments)
    .where(eq(debateArguments.participantId, participant));
  return Number(rows[0]?.total || 0);
}
export async function addArgument(input: { slug: string; edition: string; participant: string; side: "yes" | "no"; content: string }) {
  const db = await getDb();
  const [row] = await db.insert(debateArguments).values({ pollSlug: input.slug, editionDate: input.edition, participantId: input.participant, side: input.side, content: input.content }).returning({ id: debateArguments.id, createdAt: debateArguments.createdAt });
  return row;
}
export async function countRecentSubmissions(participant: string, since: Date) {
  const db = await getDb();
  const rows = await db.select({ total: count() }).from(questionSubmissions)
    .where(and(eq(questionSubmissions.participantId, participant), gte(questionSubmissions.createdAt, since)));
  return Number(rows[0]?.total || 0);
}
export async function addSubmission(input: { participant: string; question: string; category: string; rationale: string }) {
  const db = await getDb();
  const [row] = await db.insert(questionSubmissions).values({ participantId: input.participant, question: input.question, category: input.category, rationale: input.rationale || null }).returning({ id: questionSubmissions.id });
  return row;
}
export type SubmissionStatus = "pending" | "approved" | "rejected" | "archived";
export async function listSubmissions(status?: SubmissionStatus) {
  await archiveExpiredCommunityQuestions();
  const db = await getDb();
  const query = db.select().from(questionSubmissions);
  return (status ? query.where(eq(questionSubmissions.status, status)) : query)
    .orderBy(desc(questionSubmissions.createdAt), desc(questionSubmissions.id));
}
export async function updateSubmissionStatus(id: number, status: SubmissionStatus) {
  const db = await getDb();
  const now = new Date();
  const [row] = await db
    .update(questionSubmissions)
    .set(status === "approved" ? { status, createdAt: now } : { status })
    .where(eq(questionSubmissions.id, id))
    .returning();
  if (!row) return null;

  if (status === "approved") {
    const slug = await buildUniqueCommunitySlug(db, row.question, row.id);
    const [existing] = await db
      .select({ id: community.id })
      .from(community)
      .where(eq(community.submissionId, row.id))
      .limit(1);
    if (existing) {
      await db
        .update(community)
        .set({
          slug,
          question: row.question,
          category: row.category,
          description: row.rationale,
          active: true,
          createdAt: now,
        })
        .where(eq(community.id, existing.id));
    } else {
      await db.insert(community).values({
        submissionId: row.id,
        slug,
        question: row.question,
        category: row.category,
        description: row.rationale,
        active: true,
        createdAt: now,
      });
    }
  } else {
    await db.update(community).set({ active: false }).where(eq(community.submissionId, row.id));
  }

  return row;
}

export async function recordVisitor(visitorId: string) {
  const db = await getDb();
  const [updated] = await db
    .update(platformVisitors)
    .set({ lastSeenAt: new Date() })
    .where(eq(platformVisitors.visitorId, visitorId))
    .returning({ id: platformVisitors.id });
  if (updated) return;

  await db.insert(platformVisitors).values({ visitorId }).onConflictDoNothing();
}

export async function getAdminStats() {
  const db = await getDb();
  const edition = utcEdition();
  const [visitorRow] = await db.select({ total: count() }).from(platformVisitors);
  const voteRows = await db
    .select({ optionKey: settleVotes.optionKey, total: count() })
    .from(settleVotes)
    .where(eq(settleVotes.editionDate, edition))
    .groupBy(settleVotes.optionKey);

  const uniqueVisitors = Number(visitorRow?.total || 0);
  const todayYesVotes = Number(voteRows.find((r) => r.optionKey === "yes")?.total || 0);
  const todayNoVotes = Number(voteRows.find((r) => r.optionKey === "no")?.total || 0);
  return {
    uniqueVisitors,
    todayYesVotes,
    todayNoVotes,
    todayTotalVotes: todayYesVotes + todayNoVotes,
  };
}
