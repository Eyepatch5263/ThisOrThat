# This or That

Anonymous daily polling and debate app built with Next.js App Router, React, TypeScript, Drizzle ORM, Cloudflare Workers, and Cloudflare D1 (SQLite).

## Prerequisites

- Node.js 20.9+
- pnpm 10 (project lockfile uses pnpm 10)
- A Cloudflare account only for remote deployment; local D1 runs via Wrangler

## Database configuration

D1 does **not** use a conventional database URL. The app obtains a `DB` binding from the Cloudflare Worker runtime (`wrangler.jsonc`) and passes it to Drizzle's D1 driver. For local development, Wrangler supplies a local D1 database. To deploy remotely, create a D1 database and replace the placeholder `database_id` in `wrangler.jsonc` with the ID returned by Cloudflare. No D1 URL or database password is required.

The active product uses `drizzle/schema.ts`, SQLite migrations in `migrations/`, and the `DB` Worker binding. The inherited server-side account-auth scaffold is not used by the active Next.js routes. There is no account sign-in in the active product; votes are associated with a pseudonymous browser cookie.

## Local setup

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm exec wrangler d1 migrations apply this-or-that-db --local
pnpm dev
```

Open <http://localhost:3000>. Wrangler stores local D1 state under `.wrangler/`. For an end-to-end Cloudflare Worker preview (closer to the deployed runtime):

```sh
pnpm preview:cf
```

## Connect a Cloudflare D1 database

1. Authenticate Wrangler: `pnpm exec wrangler login`.
2. Create a database: `pnpm exec wrangler d1 create this-or-that-db`.
3. Copy the returned database UUID into the `database_id` field in `wrangler.jsonc`. Keep `binding: "DB"` unchanged.
4. Apply migrations to the remote database: `pnpm db:migrate:remote`.
5. Deploy: `pnpm deploy:cf`.

For local D1 migration/application use `pnpm db:migrate:local`. Check `wrangler.jsonc` and verify the target before using remote migration commands. A fresh D1 database is initialized from this repo's SQLite migration; MySQL data is not automatically converted or copied.

## Schema workflow

Edit `drizzle/schema.ts`, generate a new SQL migration, apply locally, then deploy it remotely:

```sh
pnpm db:generate
pnpm db:migrate:local
pnpm db:migrate:remote
```

Commit every generated file under `migrations/`. D1 migrations are SQL files tracked by Wrangler's `d1_migrations` table.

## Commands and environment

- `pnpm dev` — Next.js local development; `PORT` is optional and defaults to 3000.
- `pnpm preview:cf` — build and run the OpenNext Worker preview.
- `pnpm deploy:cf` — build and deploy to Workers.
- `pnpm check`, `pnpm test`, `pnpm build` — typecheck, tests, and Next.js build.
- `pnpm cf:typegen` — regenerate `cloudflare-env.d.ts` after changing Wrangler bindings.

There is no `DATABASE_URL` for D1. Wrangler binding config is in `wrangler.jsonc`; `.dev.vars` sets `NEXTJS_ENV=development` for local Next.js env loading. Add secrets with Wrangler/Cloudflare secret management, not in committed files.

## Product scope

Seed questions and sample debate cards are illustrative. Votes, arguments, and question submissions use D1; several other UI surfaces remain prototype or partly browser-local. D1 is a regional SQLite database with Cloudflare-managed replication/consistency characteristics, not a drop-in MySQL/PostgreSQL service; assess workload and region needs before production scale.
