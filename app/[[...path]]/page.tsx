import type { Metadata } from "next";
import SettleThisApp from "../components/SettleThisApp";
const questions:Record<string,string>={"phone-passwords":"Should couples share their phone passwords?","pineapple-pizza":"Is pineapple on pizza actually good?","remote-work":"Is working from home making people less productive?","college-optional":"Should college attendance be optional?"};
type Props={params:Promise<{path?:string[]}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const {path=[]}=await params;
  const route=`/${path.join("/")}`;
  const slug=path[path.length-1]||"";
  const question=questions[slug];
  const title=question?`${question} · This or That`:route==="/"?"This or That — What’s your take?":`${(slug||"Today").replaceAll("-"," ").replace(/\b\w/g,c=>c.toUpperCase())} · This or That`;
  return {title,description:question?`${question} Vote, debate both sides, and see where the internet stands.`:"Four questions. Two sides. Endless conversations. Vote, debate, settle."};
}
export default async function Page({params}:Props){const {path=[]}=await params;return <SettleThisApp initialPath={`/${path.join("/")}`}/>;}
