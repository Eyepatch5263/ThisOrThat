import type { Metadata } from "next";
import SettleThisApp from "../components/SettleThisApp";

type Props = { params: Promise<{ path?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { path = [] } = await params;
  const route = `/${path.join("/")}`;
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
  return <SettleThisApp initialPath={`/${path.join("/")}`} />;
}
