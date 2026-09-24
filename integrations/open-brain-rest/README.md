# Open Brain REST Gateway

`open-brain-rest` is the Supabase Edge Function used by the Next.js dashboard for the non-Agent-Memory OB1 surfaces:

- Dashboard stats and recent thoughts
- Thoughts browse/detail/edit/delete
- Search
- Workflow kanban updates
- Duplicate review
- Audit review
- Add to Brain

Agent Memory stays in `integrations/agent-memory-api`. This gateway only handles the base `thoughts` operational surface.

## Prerequisites

A working Open Brain Supabase project with the database shape below and the Supabase CLI.

## Required Secrets

Set these as Supabase function secrets:

| Secret | Use |
| --- | --- |
| `MCP_ACCESS_KEY` | Dashboard/API access key, sent as `x-brain-key` |
| `OPENROUTER_API_KEY` | Embeddings and metadata extraction |
| `SUPABASE_URL` | Provided automatically by Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Provided automatically by Supabase |

## Required Database Shape

Apply the base OB1 schema plus:

- `schemas/enhanced-thoughts/schema.sql`
- `schemas/workflow-status/migration.sql`

The function expects `thoughts.id` to be a UUID. The dashboard now treats thought IDs as strings end to end.

## Endpoints

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/health` | GET | Auth/API health check |
| `/stats` | GET | Aggregate count, type, and topic stats |
| `/thoughts` | GET | Paginated thought browse with filters |
| `/device-feed` | GET | Bounded five-capture feed using a separate read-only device token |
| `/thought/:id` | GET/PUT/DELETE | Detail, edit, delete |
| `/capture` | POST | Save one thought |
| `/search` | POST | Semantic or text search |
| `/duplicates` | GET | Near-duplicate scan |
| `/thought/:id/connections` | GET | Metadata-overlap connections |
| `/thought/:id/reflection` | GET/POST | Reflection reads/writes when the optional table exists |
| `/ingestion-jobs` | GET | Smart-ingest placeholder for dashboard compatibility |
| `/ingest` | POST | Current v1 fallback captures input as one thought |

## Deploy

1. From a Supabase workdir, copy or symlink this folder to `supabase/functions/open-brain-rest`.
2. Set the required secrets above and deploy:

```bash
supabase functions deploy open-brain-rest --no-verify-jwt --use-api --project-ref YOUR_PROJECT_REF
```

The dashboard should point `NEXT_PUBLIC_API_URL` at:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/open-brain-rest
```

**Expected outcome:** authenticated requests reach the dashboard routes; requests without the required key return 401.

## Smoke Test

Run the live smoke harness against a deployed function:

```bash
OB1_REST_URL="https://YOUR_PROJECT_REF.supabase.co/functions/v1/open-brain-rest" \
OB1_REST_KEY="YOUR_MCP_ACCESS_KEY" \
node integrations/open-brain-rest/smoke/live-smoke.mjs
```

The smoke creates three temporary rows, verifies health, capture, browse, stats, text search, workflow update, duplicate scan, and audit filtering, then deletes the rows. Pass `--keep` only when you intentionally want to inspect the created rows.

## Dashboard Demo Seed

To seed the same data story used by the screenshot/PDF/video walkthrough:

```bash
OB1_REST_URL="https://YOUR_PROJECT_REF.supabase.co/functions/v1/open-brain-rest" \
OB1_REST_KEY="YOUR_MCP_ACCESS_KEY" \
node integrations/open-brain-rest/smoke/seed-dashboard-demo.mjs --apply
```

Run without `--apply` first for a dry run. The seed writes through `/capture`, so it exercises the real dashboard gateway and embedding path.

## Notes

### Read-only desk screen

The optional `/device-feed` route uses `x-ob1-device-token`, not `MCP_ACCESS_KEY`. Enroll only the SHA-256 digest in `device-keys.ts` or `OB1_DEVICE_TOKEN_SHA256`; remove it and redeploy to revoke access. The raw token is a randomly generated `ob1d_`-prefixed 32-byte value kept only with its device. An empty digest list disables access.

This route is dispatched separately before the original dashboard router. It accepts only GET without query parameters, returns at most five recent standard-sensitivity captures, and caps each body at 2,048 UTF-8 bytes. Both column-level and metadata sensitivity values are checked. It returns no embeddings or raw metadata. The device token does not authorize any original dashboard route. Existing dashboard authentication and behavior are preserved.

See [OB1 Desk Screen](../ob1-desk-screen/) for provisioning, firmware, testing, and flashing. Include `device-feed.mjs` and `device-keys.ts` when deploying this gateway. Never put a raw device token, project secret, or dashboard key into the repository.

Run `node --test integrations/open-brain-rest/device-feed.test.mjs` for the isolated authentication and payload tests. For the broader OB1 tool surface, see the [MCP Tool Audit & Optimization Guide](../../docs/05-tool-audit.md). Open Brain originates with [Nate B. Jones](https://natebjones.com), whose [newsletter](https://substack.com/@natesnewsletter) shares the underlying workflows.

- Duplicate review uses a local token-similarity scan in v1. It is intentionally simple and cheap for solo/small-team OB1 deployments.
- Semantic search and capture require `OPENROUTER_API_KEY`.
- Reflection and smart-ingest routes are compatibility surfaces. If the optional tables/workers are missing, the dashboard still works for the core thoughts/workflow/search/audit surfaces.

## Troubleshooting

- **401:** check the dashboard `x-brain-key` against `MCP_ACCESS_KEY`, or enroll the device digest for `/device-feed`.
- **Missing column or relation:** apply the required database migrations listed above.
- **Capture or semantic search failure:** verify the OpenRouter secret and embedding configuration.
