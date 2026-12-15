import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import { drizzle as drizzleProxy } from "drizzle-orm/sqlite-proxy";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import { and, asc, count, desc, eq, gte } from "drizzle-orm";
import * as schema from "../../drizzle/schema";
import { debateArguments, questionSubmissions, settleVotes } from "../../drizzle/schema";

export async function getApprovedPolls() {
  const db = await getDb();
  const rows = await db
    .select()
    .from(questionSubmissions)
    .where(eq(questionSubmissions.status, "approved"))
    .orderBy(asc(questionSubmissions.id))
    .limit(4);
  return rows.map((row, index) => ({
    slug: `submission-${row.id}`,
    category: row.category,
    eyebrow: `${String(index + 1).padStart(2, "0")} · ${row.category.toUpperCase()}`,
    question: row.question,
    description: row.rationale || "Where do you stand? Pick a side and make your case.",
    yes: "Yes",
    no: "No",
  }));
}

export async function isApprovedPollSlug(slug: string) {
  const match = /^submission-(\d+)$/.exec(slug);
  if (!match) return false;
  const id = Number(match[1]);
  const db = await getDb();
  const rows = await db
    .select({ id: questionSubmissions.id })
    .from(questionSubmissions)
    .where(and(eq(questionSubmissions.id, id), eq(questionSubmissions.status, "approved")))
    .limit(1);
  return rows.length > 0;
}

export async function getArguments(slug: string, edition: string) {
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
  return rows.map((row) => ({
    id: row.id,
    side: row.side,
    content: row.content,
    displayName: "Anonymous",
    createdAt: row.createdAt.toISOString(),
  }));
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
  try {
    const { env } = await getCloudflareContext({ async: true });
    const dbBinding = (env as { this_or_that_db?: Parameters<typeof drizzle>[0] } | undefined)?.this_or_that_db;
    if (dbBinding) {
      return drizzle(dbBinding, { schema });
    }
  } catch {
    // Not running in a Cloudflare Workers / OpenNext context (e.g., Vercel).
  }

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID || DEFAULT_D1_DATABASE_ID;
  if (accountId && apiToken) {
    return createD1HttpDb(accountId, apiToken, databaseId);
  }

  throw new Error("D1 binding unavailable and CLOUDFLARE_ACCOUNT_ID/CLOUDFLARE_API_TOKEN are not set.");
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
export type SubmissionStatus = "pending" | "approved" | "rejected";
export async function listSubmissions(status?: SubmissionStatus) {
  const db = await getDb();
  const query = db.select().from(questionSubmissions);
  return (status ? query.where(eq(questionSubmissions.status, status)) : query)
    .orderBy(desc(questionSubmissions.createdAt), desc(questionSubmissions.id));
}
export async function updateSubmissionStatus(id: number, status: SubmissionStatus) {
  const db = await getDb();
  const [row] = await db.update(questionSubmissions).set({ status }).where(eq(questionSubmissions.id, id)).returning();
  return row ?? null;
}
