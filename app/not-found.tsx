import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page-main inner-page">
      <section className="subhero info-page">
        <span className="eyebrow">404 · PAGE NOT FOUND</span>
        <h1>
          This side of the<br />
          table is <em>empty.</em>
        </h1>
        <p>The page you’re looking for doesn’t exist or has been archived.</p>
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginTop: "20px" }}>
          <Link className="hero-cta" href="/" style={{ textDecoration: "none" }}>
            Back to today
          </Link>
          <Link className="submit-top" href="/community" style={{ textDecoration: "none" }}>
            Explore community
          </Link>
        </div>
      </section>
    </main>
  );
}
