"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Show, SignInButton, useAuth, useUser } from "@clerk/nextjs";
import { Check, RotateCcw, ShieldCheck, X } from "lucide-react";
import ArcWork from "./Loader";

type SubmissionStatus = "pending" | "approved" | "rejected";
type Submission = {
  id: number;
  question: string;
  category: string;
  rationale: string | null;
  status: SubmissionStatus;
  createdAt: string;
};

export default function AdminReviewDesk({ onNotify }: { onNotify: (msg: string) => void }) {
  const { isSignedIn } = useAuth();
  const { user } = useUser();
  const isAuthorizedAdmin = Boolean(
    user?.emailAddresses.some((e) => e.emailAddress.toLowerCase() === "pratyushpragyey@gmail.com"),
  );
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [filter, setFilter] = useState<"all" | SubmissionStatus>("pending");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/admin/submissions", { cache: "no-store" });
      const data = (await res.json()) as { submissions?: Submission[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Could not load submissions.");
      setSubmissions(data.submissions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load submissions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSignedIn && isAuthorizedAdmin) void loadSubmissions();
  }, [isSignedIn, isAuthorizedAdmin, loadSubmissions]);

  const counts = useMemo(() => ({
    all: submissions.length,
    pending: submissions.filter((s) => s.status === "pending").length,
    approved: submissions.filter((s) => s.status === "approved").length,
    rejected: submissions.filter((s) => s.status === "rejected").length,
  }), [submissions]);

  const visible = useMemo(
    () => (filter === "all" ? submissions : submissions.filter((s) => s.status === filter)),
    [submissions, filter],
  );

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
      setSubmissions((prev) => prev.map((item) => (item.id === id ? data.submission! : item)));
      onNotify(`Submission marked ${status}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not update submission.");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <>
      <section className="subhero">
        <span className="eyebrow">EDITORIAL DESK</span>
        <h1>Review community<br /><em>submissions.</em></h1>
        <p>Approve strong questions for future editions or reject off-topic entries.</p>
      </section>

      <Show when="signed-out">
        <div className="admin-card">
          <div className="form-note"><ShieldCheck size={16} /> Sign in with an authorized account to review submitted questions.</div>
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
        <div className="discover-toolbar">
          <div className="filter-chips">
            {(["pending", "approved", "rejected", "all"] as const).map((tab) => (
              <button
                key={tab}
                className={filter === tab ? "active" : ""}
                onClick={() => setFilter(tab)}
              >
                {tab[0].toUpperCase() + tab.slice(1)} ({counts[tab]})
              </button>
            ))}
          </div>
          <button className="sort-button" onClick={() => void loadSubmissions()} disabled={loading}>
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
          <div className="admin-card"><p>No {filter === "all" ? "" : `${filter} `}submissions yet.</p></div>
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
                      <Check size={14} /> Approve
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
