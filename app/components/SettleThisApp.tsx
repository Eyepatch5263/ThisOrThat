"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Show, SignInButton, SignUpButton, UserButton, useAuth } from "@clerk/nextjs";
import AdminReviewDesk from "./AdminReviewDesk";
import ArcWork from "./Loader";
import { ArrowDown, ArrowRight, ArrowUpRight, Check, ChevronDown, Clock3, Flame, Menu, MessageCircle, Plus, Share2, ShieldCheck, Sparkles, ThumbsDown, ThumbsUp, X } from "lucide-react";

type DebateArgument = { id: number; side: "yes" | "no"; content: string; displayName: string; createdAt: string; likes: number; dislikes: number; userReaction: "like" | "dislike" | null };
type ApiResponse = { polls?: Poll[]; communityPolls?: Poll[]; votedCount?: number; error?: string; poll?: Partial<Poll>; arguments?: DebateArgument[]; argument?: DebateArgument };
type Poll = { slug: string; category: string; eyebrow: string; question: string; description: string; yes: string; no: string; closesIn: string; votes?: number; yesPct?: number; hasVoted?: boolean; vote?: "yes" | "no"; closed?: boolean; section?: "today" | "community" };
const nav = [{ label: "Today", href: "/" }, { label: "Community", href: "/community" }, { label: "Debates", href: "/debates" }, { label: "Friends", href: "/friends" }, { label: "My activity", href: "/activity" }];

export default function Home({ initialPath = "/" }: { initialPath?: string }) {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const [active, setActive] = useState(initialPath);
  const [toast, setToast] = useState("");
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState("Trending");
  const [menu, setMenu] = useState(false);
  const [argument, setArgument] = useState("");
  const [argumentSide, setArgumentSide] = useState<"yes" | "no">("yes");
  const [formCategory, setFormCategory] = useState("Relationships");
  const [rationale, setRationale] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [formQuestion, setFormQuestion] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactSubject, setContactSubject] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [contactSending, setContactSending] = useState(false);
  const [contactSent, setContactSent] = useState(false);
  const [localVotes, setLocalVotes] = useState<Record<string, string>>({});

  const editionQueryKey = ["edition", "today", userId ?? "anon"] as const;
  const editionQuery = useQuery({
    queryKey: editionQueryKey,
    queryFn: async () => {
      const r = await fetch("/api/v1/edition/today", { cache: "no-store" });
      if (!r.ok) throw new Error("Failed to load edition");
      return (await r.json()) as ApiResponse;
    },
  });

  const polls = useMemo(
    () => (editionQuery.data?.polls ?? []).map((p) => ({ ...p, closesIn: p.closesIn || "23h 59m" })),
    [editionQuery.data?.polls],
  );
  const communityPolls = useMemo(
    () => (editionQuery.data?.communityPolls ?? []).map((p) => ({ ...p, closesIn: p.closesIn || "23h 59m" })),
    [editionQuery.data?.communityPolls],
  );
  const pollsLoaded = !editionQuery.isLoading;

  useEffect(() => {
    setActive(window.location.pathname);
    try { setLocalVotes(JSON.parse(localStorage.getItem("this-or-that-votes") || "{}")); } catch { /* empty */ }
  }, []);

  useEffect(() => {
    if (!editionQuery.data) return;
    const combined = [...(editionQuery.data.polls ?? []), ...(editionQuery.data.communityPolls ?? [])];
    const known = Object.fromEntries(combined.filter((p) => p.vote).map((p) => [p.slug, p.vote as string]));
    setLocalVotes(known);
    try { localStorage.setItem("this-or-that-votes", JSON.stringify(known)); } catch { }
  }, [editionQuery.data]);

  const allPolls = useMemo(() => [...polls, ...communityPolls], [polls, communityPolls]);
  const votedCount = useMemo(() => polls.filter(p => p.hasVoted || Boolean(localVotes[p.slug])).length, [polls, localVotes]);
  const setPage = (path: string) => { window.history.pushState({}, "", path); setActive(path); setSubmitted(false); document.title = path === "/" ? "This or That — What’s your take?" : `${path.split("/").filter(Boolean).at(-1)?.replaceAll("-", " ") || "This or That"} · This or That`; setMenu(false); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const detailSlug = active.startsWith("/poll/") ? active.slice("/poll/".length) : active.startsWith("/challenge/") ? active.slice("/challenge/".length) : active.startsWith("/debates/") ? active.slice("/debates/".length) : "";
  const selected = detailSlug ? allPolls.find(p => p.slug === detailSlug) : allPolls[0];
  const isDetailRoute = active.startsWith("/poll/") || active.startsWith("/challenge/") || active.startsWith("/debates/");

  const argumentsQuery = useQuery<DebateArgument[]>({
    queryKey: ["arguments", selected?.slug],
    enabled: Boolean(selected?.slug && isDetailRoute),
    queryFn: async () => {
      const r = await fetch(`/api/v1/arguments?slug=${encodeURIComponent(selected!.slug)}`, { cache: "no-store" });
      if (!r.ok) throw new Error("Failed to load arguments");
      const data = (await r.json()) as ApiResponse;
      return data.arguments ?? [];
    },
  });
  const loadingArgs = argumentsQuery.isLoading;
  const tell = (message: string) => { setToast(message); window.setTimeout(() => setToast(""), 2800); };

  const voteMutation = useMutation({
    mutationFn: async ({ slug, option }: { slug: string; option: "yes" | "no" }) => {
      const response = await fetch("/api/v1/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, option }),
      });
      const data = (await response.json()) as ApiResponse;
      if (!response.ok) throw new Error(data.error || "Vote could not be recorded");
      return { slug, option, data };
    },
  });

  const vote = async (poll: Poll, option: "yes" | "no") => {
    if (localVotes[poll.slug] || poll.hasVoted) { tell("Your vote is already locked in."); return; }

    const prevEdition = queryClient.getQueryData<ApiResponse>(editionQueryKey);
    const prevLocalVotes = localVotes;
    const prevTotal = poll.votes ?? 0;
    const prevYesCount = Math.round(((poll.yesPct ?? 50) / 100) * prevTotal);
    const nextTotal = prevTotal + 1;
    const nextYesPct = Math.round(((prevYesCount + (option === "yes" ? 1 : 0)) * 100) / nextTotal);

    const patchEditionCache = (patch: Partial<Poll>) => {
      queryClient.setQueryData<ApiResponse>(editionQueryKey, (old) => {
        if (!old) return old;
        const updateList = (list?: Poll[]) => list?.map((p) => (p.slug === poll.slug ? { ...p, ...patch } : p));
        return { ...old, polls: updateList(old.polls), communityPolls: updateList(old.communityPolls) };
      });
    };

    patchEditionCache({ votes: nextTotal, yesPct: nextYesPct, hasVoted: true, vote: option });
    const optimisticLocal = { ...prevLocalVotes, [poll.slug]: option };
    setLocalVotes(optimisticLocal);
    try { localStorage.setItem("this-or-that-votes", JSON.stringify(optimisticLocal)); } catch { }
    tell("Vote locked. Here’s where the internet stands.");

    try {
      const { data } = await voteMutation.mutateAsync({ slug: poll.slug, option });
      const finalVote = data.poll?.vote ?? option;
      patchEditionCache({ ...data.poll, hasVoted: true, vote: finalVote });
      if (finalVote !== option) {
        const synced = { ...prevLocalVotes, [poll.slug]: finalVote };
        setLocalVotes(synced);
        try { localStorage.setItem("this-or-that-votes", JSON.stringify(synced)); } catch { }
      }
    } catch (e) {
      if (prevEdition) queryClient.setQueryData(editionQueryKey, prevEdition);
      setLocalVotes(prevLocalVotes);
      try { localStorage.setItem("this-or-that-votes", JSON.stringify(prevLocalVotes)); } catch { }
      tell(e instanceof Error ? e.message : "Couldn’t save that vote. Try again.");
    }
  };
  const share = async (path: string) => { try { await navigator.clipboard.writeText(`${location.origin}${path}`); tell("Link copied. Send it to someone who disagrees."); } catch { tell("Your share link is ready to copy from the address bar."); } };
  const reactToArgument = async (slug: string, argumentId: number, reaction: "like" | "dislike") => {
    const prevArgs = queryClient.getQueryData<DebateArgument[]>(["arguments", slug]);
    const previousItem = prevArgs?.find((item) => item.id === argumentId);
    if (!previousItem) return;

    const prevReaction = previousItem.userReaction;
    const nextReaction = prevReaction === reaction ? null : reaction;
    const nextLikes = Math.max(
      0,
      previousItem.likes + (nextReaction === "like" ? 1 : 0) - (prevReaction === "like" ? 1 : 0),
    );
    const nextDislikes = Math.max(
      0,
      previousItem.dislikes + (nextReaction === "dislike" ? 1 : 0) - (prevReaction === "dislike" ? 1 : 0),
    );

    queryClient.setQueryData<DebateArgument[]>(["arguments", slug], (old) =>
      (old ?? []).map((item) =>
        item.id === argumentId ? { ...item, likes: nextLikes, dislikes: nextDislikes, userReaction: nextReaction } : item,
      ),
    );

    try {
      const r = await fetch(`/api/v1/arguments/${argumentId}/reaction`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reaction }),
      });
      const d = (await r.json()) as { likes?: number; dislikes?: number; userReaction?: "like" | "dislike" | null; error?: string };
      if (!r.ok) throw new Error(d.error || "Could not save reaction.");
      queryClient.setQueryData<DebateArgument[]>(["arguments", slug], (old) =>
        (old ?? []).map((item) =>
          item.id === argumentId
            ? { ...item, likes: d.likes ?? item.likes, dislikes: d.dislikes ?? item.dislikes, userReaction: d.userReaction ?? null }
            : item,
        ),
      );
    } catch (e) {
      if (prevArgs) queryClient.setQueryData(["arguments", slug], prevArgs);
      tell(e instanceof Error ? e.message : "Could not save reaction.");
    }
  };
  const pollCard = (poll: Poll, index: number, featured = false) => <article className={`poll-card ${featured ? "featured" : ""}`} key={poll.slug}>
    <div className="poll-top"><span className="eyebrow">{poll.eyebrow || `${String(index + 1).padStart(2, "0")} · ${poll.category.toUpperCase()}`}</span><span className="timer"><Clock3 size={13} />{poll.closesIn} left</span></div>
    <button className="question-link" onClick={() => setPage(`/poll/${poll.slug}`)}>{poll.question}<ArrowUpRight size={18} /></button>
    <p className="poll-desc">{poll.description}</p>
    {poll.hasVoted || localVotes[poll.slug] || poll.closed ? <div className="result-box">
      <div className="result-heading"><span><Check size={14} /> Vote locked · results revealed</span><strong>{(poll.votes ?? 0).toLocaleString()} votes</strong></div>
      <div className="meter"><div className="meter-yes" style={{ width: `${poll.yesPct ?? 50}%` }} /></div>
      <div className="result-labels"><span><b>YES</b> {poll.yesPct ?? 50}%</span><span>{100 - (poll.yesPct ?? 50)}% <b>NO</b></span></div>
      <button className="text-action" onClick={() => setPage(`/poll/${poll.slug}`)}>See the debate <ArrowRight size={15} /></button>
    </div> : <>
      <div className="choices"><button disabled={voteMutation.isPending} className="choice yes" onClick={() => vote(poll, "yes")}><span className="choice-mark">Y</span><span><b>YES</b><small>{poll.yes}</small></span><ArrowRight size={16} /></button><button disabled={voteMutation.isPending} className="choice no" onClick={() => vote(poll, "no")}><span className="choice-mark">N</span><span><b>NO</b><small>{poll.no}</small></span><ArrowRight size={16} /></button></div>
      <p className="privacy-note"><ShieldCheck size={13} /> Vote to reveal the results. One vote, locked in.</p>
    </>}
  </article>;

  const header = <header className="site-header"><div className="header-inner"><button className="brand" onClick={() => setPage("/")} aria-label="This or That home"><span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 40 40"><rect x="3" y="3" width="26" height="26" rx="2" /><path d="M10 11h12M16 11v11" /><rect x="13" y="13" width="24" height="24" rx="2" /><path d="M20 21h11M25.5 21v11" /></svg></span><span className="brand-name">THIS OR<br />THAT</span></button><nav className="desktop-nav">{nav.map(n => <button key={n.href} className={active === n.href ? "nav-link selected" : "nav-link"} onClick={() => setPage(n.href)}>{n.label}</button>)}</nav><div className="header-right"><span className="streak"><Flame size={15} /> {String(votedCount).padStart(2, "0")} / {String(polls.length).padStart(2, "0")} voted</span><button className="submit-top" onClick={() => setPage("/submit")}>Submit a question <Plus size={15} /></button><div className="auth-controls"><Show when="signed-out"><SignInButton mode="modal"><button className="auth-link">Sign in</button></SignInButton><SignUpButton mode="modal"><button className="auth-button">Sign up</button></SignUpButton></Show><Show when="signed-in"><UserButton /></Show></div><button className="mobile-menu" onClick={() => setMenu(!menu)} aria-label="Toggle menu">{menu ? <X /> : <Menu />}</button></div></div>{menu && <nav className="mobile-nav">{nav.map(n => <button key={n.href} onClick={() => setPage(n.href)}>{n.label}</button>)}<button onClick={() => setPage("/submit")}>Submit a question</button><Show when="signed-out"><SignInButton mode="modal"><button>Sign in</button></SignInButton><SignUpButton mode="modal"><button>Sign up</button></SignUpButton></Show></nav>}</header>;
  const footer = <footer className="footer"><div className="footer-brand">THIS OR THAT<span>.</span><p>The internet has an opinion.<br />What’s yours?</p></div><div className="footer-links"><button onClick={() => setPage("/about")}>About</button><button onClick={() => setPage("/rules")}>Rules</button><button onClick={() => setPage("/privacy")}>Privacy</button><button onClick={() => setPage("/guidelines")}>Guidelines</button><button onClick={() => setPage("/contact")}>Contact</button></div><small>© 2026 This or That. Different sides, same table.</small></footer>;
  const side = <aside className="side-rail"><div className="progress-panel"><div className="eyebrow">YOUR DAILY PROGRESS</div><div className="progress-number">{String(votedCount).padStart(2, "0")}<span> / {String(polls.length).padStart(2, "0")}</span></div><div className="progress-track"><div style={{ width: `${polls.length ? Math.min((votedCount * 100) / polls.length, 100) : 0}%` }} /></div><p>{polls.length === 0 ? "No approved questions yet." : votedCount >= polls.length ? "All caught up. See you tomorrow." : `${polls.length - votedCount} ${polls.length - votedCount === 1 ? "question" : "questions"} left in today’s edition.`}</p></div><div className="rail-section"><div className="rail-title"><span className="eyebrow">THE CONVERSATION</span><span className="live-dot" /></div>{polls.slice(0, 3).map((p, i) => <button key={p.slug} className="trending-item" onClick={() => setPage(`/poll/${p.slug}`)}><span className="trend-rank">0{i + 1}</span><span><b>{p.question}</b><small>{p.category}</small></span><ArrowUpRight size={15} /></button>)}<button className="rail-link" onClick={() => setPage("/debates")}>Explore all debates <ArrowRight size={14} /></button></div><div className="rail-quote"><span className="quote-mark">“</span><p>The point isn’t to win the argument. It’s to understand why it matters.</p><span className="quote-by">A GOOD DEBATE RULE</span></div><div className="rail-cta"><span className="eyebrow">GOT A QUESTION?</span><h3>Some things need<br />the internet’s verdict.</h3><button onClick={() => setPage("/submit")}>Pitch your question <ArrowRight size={15} /></button></div></aside>;

  const todayCategories = ["All", ...Array.from(new Set(polls.map((p) => p.category)))];
  const cycleTodayCategory = () => {
    const idx = todayCategories.indexOf(category);
    setCategory(todayCategories[(idx + 1) % todayCategories.length] || "All");
  };

  const home = <><div className="edition-bar"><div className="edition-left"><span className="edition-tag"><Sparkles size={12} /> TODAY’S EDITION</span><span className="edition-date">{new Intl.DateTimeFormat("en", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date())}</span></div><div className="edition-right"><span className="edition-live"><i /> GLOBAL · ANONYMOUS · DAILY</span></div></div><section className="hero"><div className="hero-copy"><div className="hero-kicker"><span className="orange-rule" /> {String(polls.length).padStart(2, "0")} QUESTIONS. TWO SIDES. ENDLESS CONVERSATIONS.</div><h1>The internet has<br />an opinion. <em>What’s<br />yours?</em></h1><p>Cast your vote, defend your opinion, and see where the internet stands. No account. No fence-sitting.</p><button className="hero-cta" onClick={() => document.getElementById("polls")?.scrollIntoView({ behavior: "smooth" })}>Make your first vote <ArrowDown size={15} /></button></div><div className="hero-stamp"><div className="stamp-ring"><span>VOTE</span><span>DEBATE</span><span>SETTLE</span><b>•</b></div><small>THE DAILY<br />OPINION CLUB</small></div></section><div className="stats-row"><div><b>{String(polls.length).padStart(2, "0")}</b><span>DAILY QUESTIONS</span></div><div><b>24<span>h</span></b><span>TO MAKE YOUR CASE</span></div><div><b>00</b><span>ACCOUNTS REQUIRED</span></div><div><b>02</b><span>SIDES TO EVERY STORY</span></div></div><section className="edition-content" id="polls"><div className="poll-column"><div className="section-heading"><div><span className="eyebrow">PICK A SIDE, ANY SIDE</span><h2>Today’s questions<span>.</span></h2></div><button className="filter-button" onClick={cycleTodayCategory}>{category} <ChevronDown size={15} /></button></div>{!pollsLoaded ? <div className="loader-box"><ArcWork size={72} color="#e65e36" label="Loading today’s questions" /><span>Loading today’s questions…</span></div> : polls.length === 0 ? <div className="admin-card"><p>No Today questions published yet. Check back soon or explore the <button className="text-action" onClick={() => setPage("/community")}>Community section</button>.</p></div> : polls.filter(p => category === "All" || p.category === category).map((p, i) => pollCard(p, i, i === 0))}<div className="all-debates"><div className="all-debates-icon"><MessageCircle size={19} /></div><div><span className="eyebrow">THE CONVERSATION CONTINUES</span><b>Done voting? Don’t stop there.</b><p>Jump into the debates and hear the other side.</p></div><button onClick={() => setPage("/debates")}>Explore debates <ArrowRight size={15} /></button></div></div>{side}</section><section className="manifesto"><span className="eyebrow">THIS OR THAT</span><h2>Not every disagreement<br />needs a <em>winner.</em></h2><p>Sometimes the best answer is hearing why someone else sees it differently. That’s the whole point.</p><button onClick={() => setPage("/about")}>A little more about us <ArrowRight size={15} /></button><span className="manifesto-number">ST—01</span></section></>;

  const filteredDebates = allPolls
    .filter((p) => category === "All" || p.category === category)
    .slice()
    .sort((a, b) =>
      sort === "Most divided"
        ? Math.abs(50 - (a.yesPct ?? 50)) - Math.abs(50 - (b.yesPct ?? 50))
        : (b.votes ?? 0) - (a.votes ?? 0),
    );
  const debateRows = filteredDebates.map((p, i) => <div className="debate-row" key={p.slug}><span className="debate-index">{String(i + 1).padStart(2, "0")}</span><div><span className="eyebrow">{p.category.toUpperCase()}</span><button onClick={() => setPage(`/poll/${p.slug}`)}>{p.question}</button><small>{(p.votes ?? 0).toLocaleString()} votes</small></div><div className="mini-split"><span>Y</span><div><i style={{ width: `${p.yesPct ?? 50}%` }} /></div><span>N</span></div><ArrowUpRight size={17} /></div>);

  const activeArguments = selected
    ? (argumentsQuery.data ?? [])
        .filter((a) => a.side === argumentSide)
        .slice()
        .sort((a, b) =>
          sort === "Newest"
            ? new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            : (b.likes - b.dislikes) - (a.likes - a.dislikes),
        )
    : [];
  const isCommunityDetail = Boolean(selected && (selected.section === "community" || communityPolls.some((p) => p.slug === selected.slug)));
  const detail = selected ? <><div className="detail-head"><button className="back-link" onClick={() => setPage(isCommunityDetail ? "/community" : "/")}>{isCommunityDetail ? "← Community" : "← Today’s edition"}</button><span className="eyebrow">{isCommunityDetail ? "COMMUNITY QUESTION" : "TODAY’S QUESTION"} · {selected.category.toUpperCase()}</span><h1>{selected.question}</h1><p>{selected.description}</p><span className="detail-expiry"><Clock3 size={14} /> Closes in {selected.closesIn}</span><div className="detail-votes">{selected.hasVoted || localVotes[selected.slug] ? <div className="detail-results"><h3>Here’s where the internet stands<span>.</span></h3><p>Your vote is locked. Thanks for weighing in.</p><div className="result-bar"><span style={{ width: `${selected.yesPct ?? 50}%` }} /></div><div className="result-labels"><span>YES · {selected.yesPct ?? 50}%</span><span>NO · {100 - (selected.yesPct ?? 50)}%</span></div></div> : <><span className="eyebrow">CHOOSE YOUR SIDE</span><div className="choices large"><button className="choice yes" onClick={() => vote(selected, "yes")}><span className="choice-mark">Y</span><span><b>YES</b><small>{selected.yes}</small></span><ArrowRight /></button><button className="choice no" onClick={() => vote(selected, "no")}><span className="choice-mark">N</span><span><b>NO</b><small>{selected.no}</small></span><ArrowRight /></button></div><p className="privacy-note"><ShieldCheck size={13} /> Results unlock after your vote. No take-backs.</p></>}</div><div className="share-line"><button onClick={() => share(`/poll/${selected.slug}`)}><Share2 size={15} /> Share this question</button><span>Challenge a friend to vote before you reveal your answer.</span><button onClick={() => setPage(`/challenge/${selected.slug}`)}>Challenge <ArrowRight size={14} /></button></div></div><section className="debate-section"><div className="debate-title"><span className="eyebrow">THE DEBATE</span><h2>Make your case<span>.</span></h2><p>You can argue either side—even if it isn’t the one you voted for.</p></div><div className="debate-tabs"><button className={argumentSide === "yes" ? "tab-yes" : ""} onClick={() => setArgumentSide("yes")}>YES SIDE</button><button className={argumentSide === "no" ? "tab-yes" : ""} onClick={() => setArgumentSide("no")}>NO SIDE</button><select value={sort} onChange={e => setSort(e.target.value)}><option>Trending</option><option>Newest</option></select></div><div className="arguments-grid">{loadingArgs ? <div className="loader-box"><ArcWork size={48} color="#e65e36" label="Loading arguments" /><span>Loading arguments…</span></div> : activeArguments.length === 0 ? <div className="argument-card"><p>No arguments on the {argumentSide.toUpperCase()} side yet. Be the first to add yours below.</p></div> : activeArguments.map((a) => <div className="argument-card" key={a.id}><div className={`argument-meta ${a.side === "no" ? "no-meta" : ""}`}><b>{a.side.toUpperCase()} SIDE</b><span>{new Date(a.createdAt).toLocaleDateString()} · {a.displayName.toUpperCase()}</span></div><p>{a.content}</p><div className="argument-reactions"><button className={a.userReaction === "like" ? "reaction-active like" : ""} onClick={() => void reactToArgument(selected.slug, a.id, "like")}><ThumbsUp size={13} /> {a.likes ?? 0}</button><button className={a.userReaction === "dislike" ? "reaction-active dislike" : ""} onClick={() => void reactToArgument(selected.slug, a.id, "dislike")}><ThumbsDown size={13} /> {a.dislikes ?? 0}</button></div></div>)}</div><div className="write-argument"><span className="eyebrow">ADD YOUR VOICE ({argumentSide.toUpperCase()} SIDE)</span><textarea maxLength={500} value={argument} onChange={e => setArgument(e.target.value)} placeholder={`Make a thoughtful argument for the ${argumentSide.toUpperCase()} side…`} /><div><span>{argument.length}/500 · <Show when="signed-out">Anonymous: 1 comment total. Sign in to comment anytime.</Show><Show when="signed-in">Keep it kind and on point.</Show></span><button disabled={argument.trim().length < 8} onClick={async () => { try { const r = await fetch("/api/v1/arguments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: selected.slug, side: argumentSide, content: argument }) }); const d = await r.json() as ApiResponse; if (!r.ok || !d.argument) throw new Error(d.error || "Could not post"); queryClient.setQueryData<DebateArgument[]>(["arguments", selected.slug], (old) => [d.argument!, ...(old ?? [])]); setSubmitted(true); setArgument(""); tell("Your argument is in the conversation.") } catch (e) { tell(e instanceof Error ? e.message : "Could not post argument.") } }}>{submitted ? "Submitted" : "Post your argument"} <ArrowRight size={15} /></button></div></div></section></> : <div className="detail-head"><button className="back-link" onClick={() => setPage("/")}>← Today’s edition</button>{pollsLoaded ? <p>Poll not found.</p> : <div className="loader-box"><ArcWork size={72} color="#e65e36" label="Loading poll" /><span>Loading poll…</span></div>}</div>;

  const contentForPage = () => {
    if (active === "/" || isDetailRoute) return active === "/" ? home : detail;
    if (active === "/community") return (
      <>
        <section className="subhero">
          <span className="eyebrow">COMMUNITY QUESTIONS</span>
          <h1>Questions from<br /><em>the community.</em></h1>
          <p>Post 1 question per day anonymously, or sign in to post up to 4 per day. Vote, react, and debate.</p>
          <button className="hero-cta" onClick={() => setPage("/submit")}>Submit a question <Plus size={15} /></button>
        </section>
        <div className="discover-toolbar">
          <div className="filter-chips">{["All", "Relationships", "Food", "Entertainment", "Lifestyle", "Work", "Technology", "Education"].map(c => <button className={category === c ? "active" : ""} key={c} onClick={() => setCategory(c)}>{c}</button>)}</div>
        </div>
        {!pollsLoaded ? (
          <div className="loader-box"><ArcWork size={72} color="#e65e36" label="Loading community questions" /><span>Loading community questions…</span></div>
        ) : communityPolls.length === 0 ? (
          <div className="admin-card"><p>No approved community questions yet. Be the first to submit one!</p></div>
        ) : (
          <div style={{ marginTop: "24px" }}>{communityPolls.filter(p => category === "All" || p.category === category).map((p, i) => pollCard(p, i, false))}</div>
        )}
      </>
    );
    if (active === "/debates") return <><section className="subhero"><span className="eyebrow">IDEAS IN THE WILD</span><h1>Pick a debate.<br /><em>Change your mind.</em></h1><p>Explore the questions people can’t stop talking about.</p></section><div className="discover-toolbar"><div className="filter-chips">{["All", "Relationships", "Food", "Entertainment", "Lifestyle", "Work", "Technology", "Education"].map(c => <button className={category === c ? "active" : ""} key={c} onClick={() => setCategory(c)}>{c}</button>)}</div><button className="sort-button" onClick={() => setSort(sort === "Trending" ? "Most divided" : "Trending")}>{sort} <ChevronDown size={14} /></button></div><div className="debates-list">{debateRows.length ? debateRows : <div className="admin-card"><p>No debates match this category yet.</p></div>}</div><button className="load-more">That’s the latest · Check back soon</button></>;
    if (active === "/friends") return <><section className="subhero"><span className="eyebrow">YOU VS. YOUR FRIEND</span><h1>Same question.<br /><em>Different takes?</em></h1><p>Pick a poll, send a challenge link, and see if you land on the same side.</p></section><div className="friend-card"><div className="friend-card-top"><span className="eyebrow">START A FRIEND CHALLENGE</span><span>01 / {String(allPolls.length).padStart(2, "0")}</span></div><h2>Choose a question to settle together.</h2>{allPolls.map(p => <button className="friend-poll" key={p.slug} onClick={() => share(`/challenge/${p.slug}`)}><span>{p.question}</span><Share2 size={16} /></button>)}<div className="friend-note"><ShieldCheck size={16} /> Your answer stays hidden until your friend votes.</div></div></>;
    if (active === "/activity") return <><section className="subhero"><span className="eyebrow">YOUR CORNER OF THE CONVERSATION</span><h1>Your takes.<br /><em>Your browser.</em></h1><p>This activity is saved to this browser. Clear your cookies or switch devices, and this anonymous history may not follow.</p></section><div className="activity-grid"><div className="activity-stat"><span className="eyebrow">QUESTIONS ANSWERED</span><b>{Object.keys(localVotes).length}</b><small>out of {allPolls.length} live</small></div><div className="activity-stat"><span className="eyebrow">YOUR YES / NO SPLIT</span><b>{Object.values(localVotes).filter(v => v === "yes").length} <i>·</i> {Object.values(localVotes).filter(v => v === "no").length}</b><small>YES votes · NO votes</small></div><div className="activity-stat"><span className="eyebrow">CURRENT STREAK</span><b>{String(votedCount).padStart(2, "0")} <Flame size={22} /></b><small>voted in today’s edition</small></div></div><div className="activity-list"><span className="eyebrow">YOUR RECENT VOTES</span>{allPolls.filter(p => localVotes[p.slug]).map(p => <div className="activity-vote" key={p.slug}><span>{p.question}</span><b>{localVotes[p.slug]?.toUpperCase()}</b></div>)}{Object.keys(localVotes).length === 0 && <p>No votes on this browser yet. Your next take can start today.</p>}</div><button className="reset-button" onClick={() => { localStorage.removeItem("this-or-that-votes"); setLocalVotes({}); tell("Local history cleared. Server-side data deletion requires a deletion request.") }}>Reset browser history</button></>;
    if (active === "/submit") return <><section className="subhero"><span className="eyebrow">COMMUNITY QUESTION BOX</span><h1>What should we<br /><em>settle next?</em></h1><p>Great questions make room for thoughtful disagreement. Share one that’s on your mind.</p></section><form className="submit-form" onSubmit={async e => { e.preventDefault(); if (formQuestion.trim().length >= 12) { try { const r = await fetch("/api/v1/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: formQuestion, category: formCategory, rationale }) }); const d = await r.json() as ApiResponse; if (!r.ok) throw new Error(d.error || "Submission could not be saved"); setSubmitted(true); setFormQuestion(""); setRationale(""); tell("Question sent for editorial review. It won’t publish automatically.") } catch (err) { tell(err instanceof Error ? err.message : "Submission failed. Please try again.") } } }}><label>Your question <span>12–140 characters</span><input required minLength={12} maxLength={140} value={formQuestion} onChange={e => setFormQuestion(e.target.value)} placeholder="Should people be allowed to use phones during movies?" /></label><label>Category<select value={formCategory} onChange={e => setFormCategory(e.target.value)}><option>Relationships</option><option>Food</option><option>Entertainment</option><option>Lifestyle</option><option>Work</option><option>Technology</option><option>Social norms</option><option>Education</option></select></label><label>Why is this worth debating? <span>Optional</span><textarea maxLength={400} value={rationale} onChange={e => setRationale(e.target.value)} placeholder="What makes this a question people might see differently?" /></label><div className="form-note"><ShieldCheck size={15} /> <Show when="signed-out">Anonymous: 1 question per day. Sign in to submit up to 4 per day.</Show><Show when="signed-in">Signed in: up to 4 questions per day. All questions are reviewed before publication.</Show></div><button className="form-submit" type="submit">{submitted ? "Submitted for review" : "Send for review"} <ArrowRight size={15} /></button></form></>;
    if (active === "/archive") return <><section className="subhero"><span className="eyebrow">THE RECORD</span><h1>Past editions.<br /><em>Still up for debate.</em></h1><p>Closed questions keep their results and their arguments. The conversation doesn’t expire.</p></section><div className="archive-card"><span className="eyebrow">TODAY’S EDITION</span>{polls.map(p => <button className="archive-row" key={p.slug} onClick={() => setPage(`/poll/${p.slug}`)}><span>{p.question}</span><span>FINAL RESULTS <ArrowRight size={14} /></span></button>)}</div></>;
    if (active === "/admin") return <AdminReviewDesk onNotify={tell} />;
    if (active === "/contact") return (
      <>
        <section className="subhero">
          <span className="eyebrow">CONTACT &amp; MODERATION</span>
          <h1>Something feel off?<br /><em>Let us know.</em></h1>
          <p>Reach us directly at <a href="mailto:support@thisorthat.pratyushworks.tech">support@thisorthat.pratyushworks.tech</a> or send a message below.</p>
        </section>
        <form className="submit-form" onSubmit={async (e) => {
          e.preventDefault();
          setContactSending(true);
          try {
            const r = await fetch("/api/v1/contact", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ email: contactEmail, subject: contactSubject, message: contactMessage }),
            });
            const d = (await r.json()) as ApiResponse;
            if (!r.ok) throw new Error(d.error || "Could not send your message.");
            setContactSent(true);
            setContactEmail("");
            setContactSubject("");
            setContactMessage("");
            tell("Message sent to support@thisorthat.pratyushworks.tech.");
          } catch (err) {
            tell(err instanceof Error ? err.message : "Could not send your message.");
          } finally {
            setContactSending(false);
          }
        }}>
          <label>Your email <span>For replies</span>
            <input type="email" required maxLength={160} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="you@example.com" />
          </label>
          <label>Subject <span>3–120 characters</span>
            <input required minLength={3} maxLength={120} value={contactSubject} onChange={(e) => setContactSubject(e.target.value)} placeholder="Moderation appeal, bug report, or feedback" />
          </label>
          <label>Your concern <span>10–2000 characters</span>
            <textarea required minLength={10} maxLength={2000} value={contactMessage} onChange={(e) => setContactMessage(e.target.value)} placeholder="Share the poll link or details so we can look into it…" />
          </label>
          <button className="form-submit" type="submit" disabled={contactSending}>
            {contactSending ? "Sending…" : contactSent ? "Message sent" : "Send message"} <ArrowRight size={15} />
          </button>
        </form>
      </>
    );
    const info: Record<string, [string, string, string]> = { "/about": ["ABOUT THIS OR THAT", "A place to take a side. And hear the other one.", "Four questions a day. Two sides to every story. No accounts, no pile-ons, no prize for being the loudest. We think disagreement gets more interesting when you get curious about why someone sees it differently."], "/rules": ["COMMUNITY RULES", "Make your point. Leave room for theirs.", "Be curious, not cruel. Critique ideas, not people. Don’t post personal information, threats, spam, or hateful content. Report content that crosses the line. Votes are private until you choose to share them."], "/privacy": ["PRIVACY", "Anonymous means browser-bound.", "No account is required. An anonymous browser token helps enforce one vote per poll and connect your activity. Clearing browser data or changing devices can make your history unrecoverable. Do not submit private or identifying information in arguments."], "/guidelines": ["QUESTION & ARGUMENT GUIDELINES", "Good questions leave room for both sides.", "Ask one clear, open question. Avoid targeting private individuals or groups. Arguments should explain a reason, not just repeat a verdict. Question submissions are anonymous and reviewed before publication."], "/terms": ["TERMS OF SERVICE", "A few ground rules for the conversation.", "Use the product respectfully. You are responsible for content you submit. This or That is provided as an early product experience; poll examples and displayed counts may be illustrative and not represent live community results."] };
    const entry = info[active];
    if (!entry) {
      return (
        <section className="subhero info-page">
          <span className="eyebrow">404 · PAGE NOT FOUND</span>
          <h1>This side of the<br />table is <em>empty.</em></h1>
          <p>The page you’re looking for doesn’t exist or has been archived.</p>
          <button className="hero-cta" onClick={() => setPage("/")}>Back to today <ArrowRight size={15} /></button>
        </section>
      );
    }
    const [tag, title, body] = entry;
    return <section className="subhero info-page"><span className="eyebrow">{tag}</span><h1>{title}</h1><p>{body}</p><button className="hero-cta" onClick={() => setPage("/")}>Back to today <ArrowRight size={15} /></button></section>;
  };
  return <><div className="top-note"><span>NO SIGN-UP. NO FENCE-SITTING.</span><span>THE DAILY OPINION CLUB <b>↗</b></span></div>{header}<main className={`page-main ${active !== "/" ? "inner-page" : ""}`}><div className="page-wrap">{contentForPage()}</div></main>{footer}{toast && <div className="toast"><Check size={15} />{toast}</div>}</>;
}
