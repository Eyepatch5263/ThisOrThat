"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Show, SignInButton, useAuth, useUser } from "@clerk/nextjs";
import { Check, Plus, RotateCcw, ShieldCheck, Trash2, X } from "lucide-react";
import ArcWork from "./Loader";

type SubmissionStatus = "pending" | "approved" | "rejected" | "archived";
type Submission = {
  id: number;
  question: string;
  category: string;
  rationale: string | null;
  status: SubmissionStatus;
  createdAt: string;
};
type TodayQuestion = {
  id: number;
  question: string;
  category: string;
  description: string | null;
  yesLabel: string;
  noLabel: string;
  active: boolean;
  createdAt: string;
  yesVotes?: number;
  noVotes?: number;
};
type AdminStats = {
  uniqueVisitors: number;
  todayYesVotes: number;
  todayNoVotes: number;
  todayTotalVotes: number;
};

const CATEGORIES = ["Relationships", "Food", "Entertainment", "Lifestyle", "Work", "Technology", "Social norms", "Education"];

export default function AdminReviewDesk({ onNotify }: { onNotify: (msg: string) => void }) {
  const { isSignedIn } = useAuth();
  const { user } = useUser();
  const queryClient = useQueryClient();
  const isAuthorizedAdmin = Boolean(
    user?.emailAddresses.some((e) => e.emailAddress.toLowerCase() === "pratyushpragyey@gmail.com"),
  );

  const [newQuestion, setNewQuestion] = useState("");
  const [newCategory, setNewCategory] = useState("Relationships");
  const [newDescription, setNewDescription] = useState("");
  const [newYesLabel, setNewYesLabel] = useState("Yes");
  const [newNoLabel, setNewNoLabel] = useState("No");
  const [publishing, setPublishing] = useState(false);

  const [filter, setFilter] = useState<"all" | SubmissionStatus>("pending");
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const adminQueryKey = ["admin", "dashboard"] as const;
  const adminQuery = useQuery({
    queryKey: adminQueryKey,
    enabled: Boolean(isSignedIn && isAuthorizedAdmin),
    queryFn: async () => {
      const [subRes, todayRes] = await Promise.all([
        fetch("/api/v1/admin/submissions", { cache: "no-store" }),
        fetch("/api/v1/admin/today-questions", { cache: "no-store" }),
      ]);
      const subData = (await subRes.json()) as { submissions?: Submission[]; stats?: AdminStats; error?: string };
      const todayData = (await todayRes.json()) as { questions?: TodayQuestion[]; error?: string };
      if (!subRes.ok) throw new Error(subData.error || "Could not load submissions.");
      if (!todayRes.ok) throw new Error(todayData.error || "Could not load Today’s questions.");
      return {
        submissions: subData.submissions ?? [],
        stats: subData.stats ?? null,
        todayQuestions: todayData.questions ?? [],
      };
    },
  });

  const submissions = adminQuery.data?.submissions ?? [];
  const stats = adminQuery.data?.stats ?? null;
  const todayQuestions = adminQuery.data?.todayQuestions ?? [];
  const loading = adminQuery.isLoading || adminQuery.isFetching;
  const error = adminQuery.error instanceof Error ? adminQuery.error.message : "";
  const loadData = () => adminQuery.refetch();

  const counts = useMemo(() => ({
    all: submissions.length,
    pending: submissions.filter((s) => s.status === "pending").length,
    approved: submissions.filter((s) => s.status === "approved").length,
    archived: submissions.filter((s) => s.status === "archived").length,
    rejected: submissions.filter((s) => s.status === "rejected").length,
  }), [submissions]);

  const visible = useMemo(
    () => (filter === "all" ? submissions : submissions.filter((s) => s.status === filter)),
    [submissions, filter],
  );

  const publishToday = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishing(true);
    try {
      const res = await fetch("/api/v1/admin/today-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: newQuestion,
          category: newCategory,
          description: newDescription,
          yesLabel: newYesLabel,
          noLabel: newNoLabel,
        }),
      });
      const data = (await res.json()) as { question?: TodayQuestion; error?: string };
      if (!res.ok || !data.question) throw new Error(data.error || "Could not publish question.");
      queryClient.setQueryData<{ submissions: Submission[]; stats: AdminStats | null; todayQuestions: TodayQuestion[] }>(adminQueryKey, (old) =>
        old ? { ...old, todayQuestions: [data.question!, ...old.todayQuestions] } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["edition", "today"] });
      setNewQuestion("");
      setNewDescription("");
      setNewYesLabel("Yes");
      setNewNoLabel("No");
      onNotify("Published to Today’s edition.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not publish question.");
    } finally {
      setPublishing(false);
    }
  };

  const toggleTodayActive = async (id: number, active: boolean) => {
    try {
      const res = await fetch(`/api/v1/admin/today-questions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });
      const data = (await res.json()) as { question?: TodayQuestion; error?: string };
      if (!res.ok || !data.question) throw new Error(data.error || "Update failed.");
      queryClient.setQueryData<{ submissions: Submission[]; stats: AdminStats | null; todayQuestions: TodayQuestion[] }>(adminQueryKey, (old) =>
        old ? { ...old, todayQuestions: old.todayQuestions.map((q) => (q.id === id ? { ...q, ...data.question! } : q)) } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["edition", "today"] });
      onNotify(active ? "Question restored to Today." : "Question archived from Today.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not update question.");
    }
  };

  const updateStatus = async (id: number, status: SubmissionStatus) => {
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/v1/admin/submissions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json()) as { submission?: Submission; error?: string };
      if (!res.ok || !data.submission) throw new Error(data.error || "Update failed.");
      queryClient.setQueryData<{ submissions: Submission[]; stats: AdminStats | null; todayQuestions: TodayQuestion[] }>(adminQueryKey, (old) =>
        old ? { ...old, submissions: old.submissions.map((item) => (item.id === id ? data.submission! : item)) } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["edition", "today"] });
      onNotify(`Community submission marked ${status}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not update submission.");
    } finally {
      setUpdatingId(null);
    }
  };

  const deleteToday = async (id: number) => {
    try {
      const res = await fetch(`/api/v1/admin/today-questions/${id}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Delete failed.");
      queryClient.setQueryData<{ submissions: Submission[]; stats: AdminStats | null; todayQuestions: TodayQuestion[] }>(adminQueryKey, (old) =>
        old ? { ...old, todayQuestions: old.todayQuestions.filter((q) => q.id !== id) } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["edition", "today"] });
      onNotify("Today question and its votes deleted.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not delete question.");
    }
  };

  const deleteSubmission = async (id: number) => {
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/v1/admin/submissions/${id}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Delete failed.");
      queryClient.setQueryData<{ submissions: Submission[]; stats: AdminStats | null; todayQuestions: TodayQuestion[] }>(adminQueryKey, (old) =>
        old ? { ...old, submissions: old.submissions.filter((item) => item.id !== id) } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["edition", "today"] });
      onNotify("Community question and its votes deleted.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not delete submission.");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <>
      <section className="subhero">
        <span className="eyebrow">EDITORIAL DESK</span>
        <h1>Publish Today &amp; review<br /><em>Community.</em></h1>
        <p>Only admins can publish questions to Today. Approved user submissions appear in the Community section.</p>
      </section>

      <Show when="signed-out">
        <div className="admin-card">
          <div className="form-note"><ShieldCheck size={16} /> Sign in with an authorized account to manage Today and review Community submissions.</div>
          <SignInButton mode="modal">
            <button className="hero-cta">Sign in to review</button>
          </SignInButton>
        </div>
      </Show>

      <Show when="signed-in">
        {!isAuthorizedAdmin ? (
          <div className="admin-card">
            <div className="form-note"><ShieldCheck size={16} /> Admin access is restricted to authorized editors.</div>
          </div>
        ) : (
          <>
            {stats && (
              <div className="activity-grid" style={{ marginBottom: "28px" }}>
                <div className="activity-stat">
                  <span className="eyebrow">UNIQUE VISITORS</span>
                  <b>{stats.uniqueVisitors.toLocaleString()}</b>
                  <small>all-time platform visitors</small>
                </div>
                <div className="activity-stat">
                  <span className="eyebrow">TODAY’S TOTAL VOTES</span>
                  <b>{stats.todayTotalVotes.toLocaleString()}</b>
                  <small>across Today &amp; Community</small>
                </div>
                <div className="activity-stat">
                  <span className="eyebrow">TODAY’S YES / NO SPLIT</span>
                  <b>{stats.todayYesVotes.toLocaleString()} <i>·</i> {stats.todayNoVotes.toLocaleString()}</b>
                  <small>YES votes · NO votes</small>
                </div>
              </div>
            )}
            <form className="submit-form" onSubmit={(e) => void publishToday(e)}>
              <span className="eyebrow">TODAY’S EDITION (ADMIN ONLY)</span>
              <h2 style={{ margin: "6px 0 18px" }}>Publish a Today question</h2>
              <label>Question <span>12–140 characters</span>
                <input required minLength={12} maxLength={140} value={newQuestion} onChange={(e) => setNewQuestion(e.target.value)} placeholder="Should couples share their phone passwords?" />
              </label>
              <label>Category
                <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
                  {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label>Description <span>Optional</span>
                <textarea maxLength={400} value={newDescription} onChange={(e) => setNewDescription(e.target.value)} placeholder="Brief context for voters…" />
              </label>
              <div className="choices" style={{ marginBottom: "16px" }}>
                <label style={{ margin: 0 }}>YES label
                  <input maxLength={80} value={newYesLabel} onChange={(e) => setNewYesLabel(e.target.value)} placeholder="Yes" />
                </label>
                <label style={{ margin: 0 }}>NO label
                  <input maxLength={80} value={newNoLabel} onChange={(e) => setNewNoLabel(e.target.value)} placeholder="No" />
                </label>
              </div>
              <button className="form-submit" type="submit" disabled={publishing}>
                <Plus size={15} /> {publishing ? "Publishing…" : "Publish to Today"}
              </button>
            </form>

            {todayQuestions.length > 0 && (
              <div className="admin-list" style={{ marginBottom: "36px" }}>
                <span className="eyebrow">PUBLISHED TODAY QUESTIONS</span>
                {todayQuestions.map((q) => (
                  <article className="admin-item" key={`today-${q.id}`}>
                    <div className="admin-item-meta">
                      <span className="eyebrow">{q.category.toUpperCase()}</span>
                      <span className={`status-pill ${q.active ? "status-approved" : "status-rejected"}`}>
                        {q.active ? "LIVE IN TODAY" : "ARCHIVED"}
                      </span>
                    </div>
                    <h3>{q.question}</h3>
                    {q.description && <p className="admin-rationale">{q.description}</p>}
                    <div className="admin-item-foot">
                      <small>
                        Yes: {(q.yesVotes ?? 0).toLocaleString()} · No: {(q.noVotes ?? 0).toLocaleString()}
                      </small>
                      <div className="admin-actions">
                        <button className="admin-btn" onClick={() => void toggleTodayActive(q.id, !q.active)}>
                          {q.active ? "Archive" : "Restore"}
                        </button>
                        <button className="admin-btn reject" onClick={() => void deleteToday(q.id)}>
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}

            <div className="discover-toolbar">
              <div className="filter-chips">
                {(["pending", "approved", "archived", "rejected", "all"] as const).map((tab) => (
                  <button
                    key={tab}
                    className={filter === tab ? "active" : ""}
                    onClick={() => setFilter(tab)}
                  >
                    {tab[0].toUpperCase() + tab.slice(1)} ({counts[tab]})
                  </button>
                ))}
              </div>
              <button className="sort-button" onClick={() => void loadData()} disabled={loading}>
                {loading ? "Refreshing…" : "Refresh"}
              </button>
            </div>

            {error && <div className="admin-card"><p>{error}</p></div>}

            {loading && submissions.length === 0 && (
              <div className="loader-box">
                <ArcWork size={64} color="#e65e36" label="Loading submissions" />
                <span>Loading submissions…</span>
              </div>
            )}

            {!error && !loading && visible.length === 0 && (
              <div className="admin-card"><p>No {filter === "all" ? "" : `${filter} `}community submissions yet.</p></div>
            )}

            <div className="admin-list">
              {visible.map((item) => (
                <article className="admin-item" key={item.id}>
                  <div className="admin-item-meta">
                    <span className="eyebrow">{item.category.toUpperCase()}</span>
                    <span className={`status-pill status-${item.status}`}>{item.status.toUpperCase()}</span>
                  </div>
                  <h3>{item.question}</h3>
                  {item.rationale && <p className="admin-rationale">{item.rationale}</p>}
                  <div className="admin-item-foot">
                    <small>{new Date(item.createdAt).toLocaleString()}</small>
                    <div className="admin-actions">
                      {item.status !== "approved" && (
                        <button className="admin-btn approve" disabled={updatingId === item.id} onClick={() => void updateStatus(item.id, "approved")}>
                          <Check size={14} /> Approve to Community
                        </button>
                      )}
                      {item.status !== "rejected" && (
                        <button className="admin-btn reject" disabled={updatingId === item.id} onClick={() => void updateStatus(item.id, "rejected")}>
                          <X size={14} /> Reject
                        </button>
                      )}
                      {item.status !== "pending" && (
                        <button className="admin-btn" disabled={updatingId === item.id} onClick={() => void updateStatus(item.id, "pending")}>
                          <RotateCcw size={14} /> Pending
                        </button>
                      )}
                      <button className="admin-btn reject" disabled={updatingId === item.id} onClick={() => void deleteSubmission(item.id)}>
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </Show>
    </>
  );
}
