# Settle This — requirements

## Product
Settle This is a global, English-language, account-free polling and debate product. The core loop is vote, debate, and share. The visual direction follows the supplied references: restrained editorial light UI, precise typography, thin borders, reusable components, and accessible, purposeful motion.

## Voting rules
- Publish four featured polls per daily edition, with editions opening at 00:00 UTC and polls closing at the next 00:00 UTC.
- Anonymous participants may cast one vote per poll. The server is authoritative, votes cannot be changed, and results are withheld until the participant has voted or the poll has closed.
- Closed polls disable voting, reveal final results, and remain accessible in the archive.
- No participant account is required. Browser identity/history may be lost when local browser data is cleared or on another device.

## Product surfaces
- Today: edition title, four polls, time remaining, progress, trending debates, and question-submission CTA.
- Poll detail: question, choices, post-vote result breakdown, YES/NO debate sections, argument posting/replies/upvotes, and sharing.
- Discovery/archive: ongoing, most-divided, most-discussed, recently closed, categories, and prior editions.
- Friends: challenge links; never reveal the inviter's answer before the recipient votes; compare only once both votes exist.
- Activity: anonymous local participant history, streak and reset/deletion explanation.
- Submit: anonymous, rate-limited, moderated question submissions; no automatic publishing.
- Editorial administration and utility/legal content routes.

## Trust, privacy and safety
- The server controls eligibility and vote result visibility; responses to unvoted participants do not include totals or percentages.
- Question and debate content must be validated, length-limited and reportable; pending submissions are not public.
- The product clearly explains browser-bound anonymous identity and provides an identity reset/deletion path.
- Do not claim the illustrative starter questions or sample discussions are live community data.

## Platform decisions
- Use Next.js App Router as requested, with server-rendered pages and Next.js route handlers. Do not use Express or tRPC for product routes.
- Use Cloudflare Workers via OpenNext and Cloudflare D1 (SQLite) with Drizzle. D1 is configured as a Wrangler binding; no connection URL is used.
- Preserve the existing pnpm 10.18.0 package-manager pin and the standard managed port 3000.
- No external image asset is needed for this text-first product interface.

## First implementation milestone
Ship the responsive brand shell and daily edition/poll journey first, including server-authoritative anonymous vote locking and post-vote results. Include connected discovery, archive, friends/challenge, activity, submission and editorial surfaces, while distinguishing illustrative content from live data. Validate TypeScript/build, poll/vote business logic, and HTTP readiness. Keep publication separate unless explicitly requested.
