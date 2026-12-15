# This or That — Architecture

The active product is a Next.js 16 App Router application deployed to Cloudflare Workers through OpenNext. Cloudflare D1 is the relational store; Drizzle ORM uses its SQLite dialect and the Worker `DB` binding. Wrangler manages local and remote D1 migrations from `migrations/`.

API route handlers access D1 through `getCloudflareContext()` and create request-scoped Drizzle clients (no global pool). Anonymous participant IDs are stored in HttpOnly cookies. A unique D1 constraint locks one vote per participant, poll, and UTC edition. Before voting, result totals remain private.

Use `pnpm dev` with Wrangler's local D1 binding for local work; use `pnpm preview:cf` to test the generated Worker runtime. The remote database ID belongs in `wrangler.jsonc`. There is no D1 connection URL or MySQL schema in the active Drizzle configuration.
