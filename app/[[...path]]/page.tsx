import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SettleThisApp from "../components/SettleThisApp";

const STATIC_ROUTES = new Set([
  "/",
  "/community",
  "/debates",
  "/friends",
  "/activity",
  "/submit",
  "/archive",
  "/admin",
  "/about",
  "/rules",
  "/privacy",
  "/guidelines",
  "/contact",
  "/terms",
]);

function isKnownRoute(route: string) {
  if (STATIC_ROUTES.has(route)) return true;
  return (
    (route.startsWith("/poll/") && route.length > "/poll/".length) ||
    (route.startsWith("/challenge/") && route.length > "/challenge/".length) ||
    (route.startsWith("/debates/") && route.length > "/debates/".length)
  );
}

type Props = { params: Promise<{ path?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { path = [] } = await params;
  const route = `/${path.join("/")}`;
  if (!isKnownRoute(route)) {
    return { title: "404 · This or That" };
  }
  const slug = path[path.length - 1] || "";
  const title =
    route === "/"
      ? "This or That — What’s your take?"
      : `${(slug || "Today").replaceAll("-", " ").replace(/\b\w/g, (c) => c.toUpperCase())} · This or That`;
  return {
    title,
    description: "Vote, debate both sides, and see where the internet stands.",
  };
}

export default async function Page({ params }: Props) {
  const { path = [] } = await params;
  const route = `/${path.join("/")}`;
  if (!isKnownRoute(route)) {
    notFound();
  }
  return <SettleThisApp initialPath={route} />;
}
