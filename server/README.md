# Countrydle - Server

This is the backend server for Countrydle and its related geography games. It is built using **FastAPI**, **PostgreSQL** (via SQLAlchemy + AsyncPG), and **Qdrant** (Vector Database).

The public site is `https://countrydle.online`. Verification emails use
`https://countrydle.online/api/verify-email`; verification success links to
`/login`. Friend-duel defaults accept HTTPS origins for `countrydle.online` and
`www.countrydle.online`, alongside the existing local development origins.

The root `nginx.conf` expects `countrydle.online.crt`, `countrydle.online.key`,
and `countrydle.online.ca-bundle` under `/etc/ssl/certs/`. Provision valid
certificates covering both public hostnames before deploying that configuration;
production certificates are not managed by this repository.

## 🏗 Project Structure

```text
server/
├── alembic/                # Database migration configurations and versions
├── countrydle/             # Logic specific to the "Country" game
├── powiatdle/              # Logic specific to the "Powiat" game
├── us_statedle/            # Logic specific to the "US State" game
├── wojewodztwodle/         # Logic specific to the "Województwo" game
├── data/                   # Raw data files
│   ├── pages/              # Markdown files containing descriptions/context
│   └── *.csv               # CSV files mapping entities to markdown files
├── db/                     # Database layer
│   ├── models/             # SQLAlchemy ORM models (Tables)
│   ├── repositories/       # CRUD operations for database entities
│   └── base.py             # Database connection and session handling
├── qdrant/                 # Vector Database utilities (Embeddings, Search)
├── schemas/                # Pydantic models (Request/Response validation)
├── scripts/                # Utility scripts for data population and maintenance
├── utils/                  # General utilities (Auth, Email, etc.)
├── app.py                  # Main FastAPI application entry point
└── requirements.txt        # Python dependencies
```

## 🚀 Getting Started

### Prerequisites
1.  **Docker & Docker Compose**: For running PostgreSQL and Qdrant.
2.  **Python 3.11+**: For running the server and scripts.

### Environment Setup
Create a `.env` file in the `server/` directory:

```ini
DATABASE_URL=postgresql+asyncpg://postgres:root@localhost:5432/guess_country
QDRANT_HOST=localhost
QDRANT_PORT=6333
COLLECTION_NAME=countries
EMBEDDING_MODEL=text-embedding-ada-002
EMBEDDING_SIZE=1536
OPENAI_API_KEY=sk-...
QUIZ_MODEL=gpt-4o-mini
SECRET_KEY=...
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
```

### Running Services
Start the database and vector store:
```bash
docker-compose up -d
```

### Running the Server
```bash
uvicorn app:app --reload --port 8080
```

---

## Backend tests

Test placement, focused-run commands, fixture and database rules, and extension
guidance are documented in [`tests/README.md`](tests/README.md). From `server/`,
run a focused group with `python scripts/test_module.py powiatdle` or one test
module with `python -m pytest -q tests/test_powiat_names.py`. Use
`python scripts/test_module.py --list` to inspect groups.

## Container release gate

On pull requests, `.github/workflows/docker-publish.yml` builds the backend,
serving frontend and publisher-capture images locally without GHCR credentials
or pushes. The serving shutdown test runs against that exact local image. A
separate disposable PostgreSQL job rehearses migrations and focused Map Quiz
regressions using the built backend candidate.

Pushes to `main` and `v*` tags promote only after both jobs pass. Promotion
loads the saved candidate images and tags/pushes them without rebuilding; the
frontend and publisher-capture images share matching `sha-<commit>` tags.
Configure publisher refresh with that immutable pair or pinned digests, not
floating tags.

## Economical fallback answers

Templates, the interpretation cache and local fact evaluation retain precedence.
After a valid local miss, Countrydle/continental, US Statedle, Powiatdle and
Województwodle share this path:

```text
fresh target-filtered retrieval
    -> exact target/question/evidence answer-cache hit
    -> otherwise one configured Gemini answer stage
```

`utils/fallback.py` budgets retrieval and answer generation together for 15
seconds (configurable via `FALLBACK_DEADLINE_SECONDS`). Embedding, filtered search,
neighboring-fragment fetch, model requests and eligible HTTP-status retry backoffs
spend the same remaining budget.
There is still at most three answer-model HTTP attempts, not a chain of different
models. The upstream planner and database target lookup are outside this budget.
Blocking SDK calls run in worker threads: cancellation stops the waiting gameplay
operation, but cannot forcibly kill an in-flight SDK call; expired work cannot
start another paid attempt or publish a resolved answer afterward.

`utils/fallback.py` and `db/repositories/fallback_answers.py` reuse only strictly
validated `true`/`false` results from the shared PostgreSQL `fallback_answers`
table. Identity includes mode, canonical target ID/name, exact original/rewritten
question, configured model, rendered prompts, strict-answer schema version,
UTC game date and freshly retrieved context. There is no accent folding,
translation or vector-similarity matching. Player question history is not used
as a cache. Rows contain hashed identities and answer/explanation, not raw prompts,
questions, context or player ownership.

There is no worker-local LRU or five-minute expiry. Reuse survives worker restarts
and lasts within the UTC daily scope while evidence and answer policy match.
Retrieval remains fresh before lookup: changed or unavailable context cannot
reuse an older context's answer. This saves answer-model calls, not embedding or
retrieval calls. Nonempty context is an identity/freshness condition, not proof
that the passage supports every clause. Startup and a 00:10 UTC maintenance job
delete prior-day entries and report blocks.

Null, malformed and failed generations, empty-context general-knowledge answers,
scope-less explicit-target calls and explicit-timeout diagnostics are not cached.
Admin question tests explicitly bypass answer reuse as well as planner caching.
A committed answer report invalidates matching server-owned inputs in the shared
database. Report creation, cache eviction and insertion into `fallback_answer_blocks`
are one transaction: rollback leaves a valid answer reusable; commit prevents
all workers from reusing the disputed signature for that daily scope. Every
lookup excludes blocked signatures, including a late insert racing an uncommitted
report. A different context or a new game date has a different signature.
No database transaction is held across model generation. Every player still gets
a fresh question record/report token and independent normal accounting.

Model selection, predicate policies and EN/PL support are unchanged; Gemini 2.5
fallbacks retain the 1,024-token thinking and 2,048-token total output ceilings.
Reliable general knowledge remains available when retrieval fails or is
irrelevant, while genuinely undetermined answers remain null. No extra LLM judge
or weaker model was introduced. Schema/provider failures and abstention preserve
each mode's no-turn behavior.

Player-facing full-question responses no longer serialize raw `context`.
Question storage, trusted admin diagnostics and report snapshots retain it.
Answer-cache diagnostics identify `provider="answer_cache"`, zero current
provider attempts and no copied token usage. Paid calls retain actual provider
usage; report list-price estimates separately from invoices and do not infer
site-wide savings from a duplicate-request smoke.

From `server/`, regression coverage:

```bash
python -m pytest -q tests/test_fallback_answers.py tests/test_fallback_answer_repository.py \
  tests/test_ai_clients.py tests/test_request_budget.py \
  tests/test_question_context_privacy.py tests/test_countrydle_fallback.py \
  tests/test_question_nonblocking.py tests/test_admin_question_tests.py \
  tests/test_answer_reports.py tests/test_question_accounting.py
```

Set `QUESTION_TEST_DATABASE_URL` to an explicitly disposable PostgreSQL database
to exercise PostgreSQL MVCC/report races and daily accounting. Tests isolate
their schemas; never point this variable at the production database. The cache
tables are installed by Alembic revision `f6a8c2d4e901` during normal startup
migration; no production database migration is performed by the test suite.

## Player suggestions

The public General Suggestion Box at `/contact` saves feedback in PostgreSQL;
it no longer opens the player's email client.

- `POST /suggestions`: guests and signed-in players submit `message` (trimmed,
  1–5000 characters), optional `topic` (`feedback`, `bug`, `feature`, or `data`,
  default `feedback`), optional `name` (up to 100 characters), and optional
  `email` (valid address, up to 254 characters). Blank contact fields become null.
  Unknown fields are rejected. A successful committed submission returns `201`
  with `{ "id": ... }`.
  Submissions have a separate process-local limit of five attempts per client
  network per rolling minute; excess requests return `429` with `Retry-After`
  before writing a suggestion. The limiter uses the existing HMAC network key
  and proxy-trust rules, does not retain raw IP addresses, and does not consume
  the gameplay question limiter's allowance.
- `GET /admin/suggestions?page=1&limit=25`: admin-only, newest first with a stable
  ID tie-breaker; returns `{ "items": [...], "total": ... }`. Page starts at 1 and
  limit is bounded to 1–100. Items contain the full message, topic, submitted
  contact fields, creation time, and signed-in player's username when available.

Alembic revision `9f8e7d6c5b4a` creates `suggestions` after `c3d4e5f6a7b8`.
Normal backend startup applies it automatically. Existing mailto messages
cannot be imported because the old form did not persist them.
Run `python -m pytest -q tests/test_suggestions.py` for persistence, validation,
pagination, and access-control regression coverage.

## 💾 Database & Data Population

### 1. Resetting the Database
If you need to wipe everything and start fresh:

1.  **Drop all SQL tables:**
    ```bash
    python scripts/drop_all_tables.py
    ```
2.  **Clear Qdrant collections:**
    ```bash
    python scripts/clear_qdrant.py
    ```
3.  **Recreate SQL Schema (Migrations):**
    ```bash
    alembic upgrade head
    ```

### 2. Populating Data
The system uses CSV files in `server/data/` to populate the database and generate embeddings for Qdrant.

**CSV Format:**
Files (e.g., `countries.csv`, `us_states.csv`) must have two columns:
*   `name`: The name of the entity.
*   `md_file`: Relative path to the markdown file inside `server/data/` (e.g., `pages/Poland.md`).

**Run the population script:**
```bash
python scripts/populate_all.py
```
*This script reads the CSVs, creates DB entries, reads the Markdown files, chunks them, generates OpenAI embeddings, and upserts them to Qdrant.*

### Województwodle motorway and expressway facts

The `major_roads` relation reads `voivodeship_major_roads` from
`voivodeship_facts.sqlite`. Rebuild it from the existing county road facts with:

```bash
# From server/ on the host or the backend working directory in the container:
python scripts/enrich_voivodeship_facts.py
```

The script aggregates distinct road codes per voivodeship from
`powiat_facts.sqlite`; it replaces the voivodeship road relation, not the county
facts. It prefers the application's `data/` directory and falls back to the
repository-root `data/` directory on the host.

SQLite files are gitignored and deployed in a persistent data volume. Merging
the code does not update that volume: run the script against its existing
county database or transfer the enriched voivodeship database during deployment.

### Country availability and Kosovo rollout

Game eligibility is separate from factual geography and historical results.
Israel is excluded from all country-game targets and guesses. Azerbaijan is
excluded only from Europedle; it remains available worldwide and in Asia.
Kosovo is available worldwide, in Europe, in Flagdle, and in country friend duels.

Countrydle and continental guesses must resolve to a stored canonical or official
country name (trimmed and case-insensitive). A supplied positive country ID must
identify that same country. Unknown text, blank guesses, questions, unknown IDs, and mismatched
names/IDs return HTTP `400` before recording an attempt or changing the guest
cookie, participation totals, or authenticated budget.

Startup applies the PostgreSQL migration and provisions Kosovo's sourced SQLite
facts, CSV entry, and article into the existing mounted data directory. Repeated
startup preserves subsequent fact edits. Unplayed current/future disabled targets
are replaced; past results and recorded play are retained. An already-played
disabled daily target is unavailable for further play rather than silently
changing its answer. Active duels with disabled secrets are interrupted.

After deploying and starting the server, populate Kosovo's retrieval data from
the `server` directory (or inside the backend container):

```bash
python -m scripts.country_additions
```

This requires a funded `OPENAI_API_KEY` and the configured PostgreSQL/Qdrant
services. It generates real embeddings, stores fragments in PostgreSQL, and
upserts them into Qdrant's `countries` collection. Reruns reuse stored embeddings.
Failures are reported rather than replaced with fabricated vectors. This is
separate from startup so an exhausted embedding quota does not prevent the game
server from running. Until it succeeds, Kosovo has local facts but no new RAG
fragments.

---

## Daily question execution and accounting

- The configured Gemini/OpenAI model names are unchanged. `planner_protocol.py` supplies a nonrecursive JSON Schema: the provider emits an array of predicate/logical nodes with zero-based child indices. Prompts request children before parents and the root last; the compiler still accepts any valid node order. It validates routing, operator arity, allowed relations/entities, a single connected tree, and quantifier item scope before creating the existing executor AST or caching it. Malformed JSON, cycles, reused/unused nodes, and unexpected fields are errors, not repaired interpretations.
- The planner wire format has one decision: `route="local"` requires a plan, `route="fallback"` handles a clear predicate whose facts or required operations are unavailable locally, and `route="clarify"` rejects an underspecified question. Non-local routes require `plan=null`. The existing application/API fields `valid` and `supported` are derived from this decision; callers and HTTP responses retain their contract.
- Plan cache entries are isolated by game mode, normalized question, configured model, and planner contract version. Provider failures and malformed responses are not cached. A cached interpretation is still evaluated against the current target's facts.
- Planner plans are stored only in `data/plan_cache.sqlite` on the persistent backend data volume. Lookups read one indexed row; workers do not preload a model version or retain a second Python copy. Existing cache rows and model/version boundaries are preserved.
- Flagdle stores successfully downloaded SVGs in `data/flag_svg_cache/` on that same volume. Cache files are published atomically and read on demand off the event loop. Upstream-error placeholders are never persisted; a disk-write failure does not hide a successfully downloaded flag.
- Countrydle's strict English templates run before the cache or Gemini. Exact leading target subjects `this country`, `the hidden country`, and `hidden country` reuse the existing `it` skeletons, including coastline questions. Whole-question population/area thresholds accept strict, inclusive, and equality comparisons with grouped or decimal numbers and thousand/million/billion scales. Area uses the stored square-kilometre unit; explicit incompatible units, extra clauses, negation, and temporal qualifiers decline rather than being discarded.
- English capital-name letter-count templates use the existing game convention: spaces and hyphens do not count as letters. They support longer/shorter, equality, and inclusive bounds without adding executor operators. Named-country possessives and unsupported wording retain the model-planner route. Polish templates and other game modes are unchanged.
- Planners allow 2,048 total output tokens. Gemini 2.5 Flash Lite planners use a bounded 1,024-token thinking budget to preserve compound predicates. Countrydle's daily/explicit-target fallback also allows 2,048 total output tokens and a 1,024-token thinking budget for Gemini 2.5 models. This adds latency and billed thought tokens without changing the configured model or adding retries. Other models retain their provider-default thinking settings. Existing usage diagnostics include actual `thought_tokens` when reported by Gemini.
- Generic-mode `any`/`all` binds neighboring entity rows only for configured same-type lists: `borders_powiat`, `borders_voivodeship` in Wojewodztwodle, and `borders_state`. `item.is_city_county`, for example, reads the neighboring county's classification, not its name or the hidden target's classification. Other lists and literal arrays remain primitive values accessible through `item.name`. Nested quantifiers retain the original target and restore the enclosing item scope. Missing facts remain unknown; decisive `and`/`or`/`any`/`all` results short-circuit without turning unknown into false.
- Question validity is independent of local fact and operator coverage: a precise historical, biographical, landmark, or character-position question can be valid but require fallback. Underspecified criteria require clarification; the planner must not invent a numeric threshold. Present membership and past membership remain distinct even when the organization is dissolved.
- Numeric predicates distinguish strict comparisons from `greater_than_or_equal` / `less_than_or_equal`. `has_space` and `has_hyphen` are unary text predicates; a hyphen is not an en/em dash. Country text predicates preserve punctuation and whitespace instead of normalizing punctuation into an empty search string. SQLite numeric boolean values compare numerically with JSON booleans; factual explanations use the stored property rather than the truth of a possibly inverted comparison.
- Country-name hyphen checks also recognize accepted aliases of the resolved name operand, and explanations cite that alias. Capital and literal-text checks use only their actual text, never the target country's aliases. Explanations distinguish named references from the hidden target. Counts that preserve punctuation are labelled characters, excluding spaces and hyphens, rather than letters. Generic-mode explanations stop at the same decisive logical or quantifier boundary as the evaluator; skipped predicates do not become new failures during rendering.
- A valid question outside the local relations can continue through Qdrant retrieval and the existing answer model. Retrieval uses the planner's rewritten question when provided, otherwise the original player text; an omitted optional rewrite must not bypass fragment lookup.
- Countrydle does not pass planner coverage notes to the answer model as factual evidence. Missing SQLite coverage is not proof that a historical association or geographic concept does not exist. Fallback preserves the original predicate and may use reliable general knowledge when retrieved fragments are irrelevant; genuinely undetermined answers remain `null`.
- Country list relations require membership/nonemptiness operators, not scalar `equals`. Unknown historical-union names remain unknown; active organizations such as Benelux use `membership`, not the closed set of dissolved `historical_union` associations. Logical `and` is never rewritten to `or`. Explanations describe the evaluated entity and bound neighbor facts, including under negation.
- Cardinal region aliases retain their regional scope (`East Africa` → `Eastern Africa`), without conflating Southern Africa with the country South Africa. Generic ocean access covers recorded ocean coastlines; a coastline on a sea does not automatically imply a direct coastline on its parent ocean. Area/population comparisons explain the facts of both countries.
- Geographic plan literals match a whole supported category, not a substring: an unknown qualifier is never dropped to obtain a broader region. North/South America use complete continent coverage, and Middle East/Scandinavia retain their own stored classifications. Unrepresented directional quadrants use fallback rather than a guessed union of broad regions.
- Country physical-continent predicates expand unqualified `America`/`Americas` to North America OR South America, and `Eurasia` to Europe OR Asia. Normalization applies inside compound, negated, and neighbor predicates before validation and evaluation; qualified North/South America and stored geographic-area categories remain distinct.
- US Statedle broad Atlantic access includes Gulf of Mexico coastline. Direct bordering/coastline and explicitly direct access still require the named water body itself; Gulf-only states are not classified as East Coast. Templates and provider notes preserve this distinction under negation and conjunction.
- US Census-region questions normalize `north east`, `north-east`, and `Northeast` to the official Northeast region. Exact regional comparisons accept these spelling aliases without conflating Northeast with Mid-Atlantic or New England.
- Planner contract version `27` excludes older interpretations for these semantics without deleting cached rows, rewriting question history, changing fact databases, or marking reports reviewed.
- Current `membership` and dissolved `historical_union` facts are separate. Historical associations are not copied into current memberships by the population script. Language prevalence is not inferred from legal official-language status; underspecified proximity, fame, and importance require clarification rather than an invented criterion.
- Country island status comes from the builder's sourced classification, not absence of land borders: shared-island countries can have borders, while Australia is a continent. The builder also restores active Benelux membership on rebuild.
- Synchronous model, embedding, Qdrant, and local SQLite work runs off the event loop. HTTP/SDK clients reuse connections and close during application shutdown; SQLAlchemy async sessions remain on the event-loop thread.
- Only a valid question with an actual boolean answer consumes a question: both `true` and `false` count. `null`, invalid questions, malformed provider answers, and technical failures do not enter the counted history or spend a turn. Provider strings such as `"false"` are not coerced into accepted answers.
- Countrydle returns HTTP `503` for valid-but-unverified answers and operational/provider failures, without recording a question or charging a turn. These are distinct from genuinely invalid questions, which retain the existing HTTP `200`, `valid=false` rejection response.
- Authenticated question persistence and quota consumption share a PostgreSQL transaction, with a refreshed, locked quota check after provider work. Concurrent requests cannot both consume the last slot. Guesses follow the same rule: the guess, game state, and points commit together under that lock. Guest guess limits are enforced on the signed browser identity's participation row, not the per-mode cookie. Guest imports keep row claims and state updates in the same locked transaction, preventing duplicate imports. Offloading provider work does not itself release request-scoped database connections; read transactions may still remain open while the provider responds.
- Guest sync imports question and guess counts and the result from the server's own participation record, never from submitted counters. Progress the server did not record returns HTTP `400`, and puzzles that have not opened return `404`. Synchronization only claims resolved, unowned question records from the requested day. The client retains snapshots when synchronization fails and does not delete a newer snapshot written while a request was in flight.
- Countydle's player-facing clarification is separate from its private factual explanation. Local clarifications follow only accepted target-county predicates; fallback clarifications are derived from narrowly recognized yes/no wording and remain absent for unsupported wording. Clarifications persist for account refresh/history and guest-question claiming, while factual explanations stay hidden until terminal serialization.
- Flagdle keeps unlimited verified questions, including after the guessing game ends; unresolved attempts still do not count as participation.

Set `QUESTION_TEST_DATABASE_URL` to an explicitly disposable PostgreSQL database
(`FRIEND_TEST_DATABASE_URL` is also accepted). Accounting regressions create and
remove isolated schemas, never using `DATABASE_URL` as a fallback:

```bash
python -m pytest -q tests/test_question_accounting.py tests/test_question_nonblocking.py tests/test_planner_contract.py tests/test_plan_cache.py
```

These regressions use controlled provider responses; they do not measure live
model accuracy or latency. SQLite regressions require the normal local fact data
and country-additions provisioning.

### Countrydle planner compaction

Countrydle uses one compact, complete relation catalogue; no extra classifier or
question-specific schema pruning. Its effective cache version includes the
Countrydle-only prompt revision (`compact-v5-t1024`) and configured model in
addition to the shared planner contract. Old interpretations cannot mask the
cutover; other modes retain their cache versions and normalization.


The 1,024-token thinking budget and 2,048-token output ceiling are retained.
Live lower-budget experiments exposed semantic and tree-reference errors.
On the final 20-question prospective EN/PL stress set, both arms used
`gemini-2.5-flash-lite`, temperature zero, application-cache bypass, and the same
read-only fact snapshot:

| Planner-only measure | Original | Compact |
|---|---:|---:|
| Input tokens, mean / p95 | 7,143 / 7,151 | 4,344 / 4,352 |
| Correct meaning/routing | 15/20 | 20/20 |
| Planning latency, mean / p95 | 2.37s / 3.74s | 2.86s / 3.62s |
| Full-input-uncached cost counterfactual per 1,000 calls | $0.992 | $0.784 |
| Observed charge per 1,000 matched provider-warm calls (19 pairs) | $0.427 | $0.429 |

Input decreased 39.2%, but increased thinking erased the saving on the matched
provider-warm cohort. Neither sub-second planning nor a 30% paid-cost saving is
established. Missing cache metadata is unknown, not zero; no provider-cold cohort
was forced. These are curated stress cases, not a production traffic estimate.
A post-tuning 30-case regression also retains a pre-existing membership-alias
failure when the model emits `African Union` instead of `AU`.

The actual ASGI/API smoke used live providers and isolated PostgreSQL: stale
interpretations missed, exact/normalized repeats hit, compound answers and
fallback were correct, and only verified booleans consumed turns. Qdrant was
unavailable; retrieval/indexing failure was observed, not mocked away.
Affected backend regressions: 292 passed.

The opt-in reproducible harness never writes gameplay records or the source fact
database. Report output must not alias the input database, its SQLite WAL/shared-
memory/journal sidecars, corpus, planner source, or credentials file. The CLI
rejects such paths before provider setup, including symlink and hardlink aliases.

Run from `server/`; provider-free gold validation needs no API key:

```bash
python scripts/benchmark_country_planner.py --corpus tests/country_planner_final.json --validate-only --output /tmp/planner-gold.json
python scripts/benchmark_country_planner.py --corpus tests/country_planner_final.json --variant both --baseline-planner /path/to/unchanged/local_planner.py --env-file /path/to/local/.env --output /tmp/planner-comparison.json
```

The complete [research and measurement report](../docs/planner_compaction_research.md)
records corpus hashes, adjudication, budget rejection, cost missingness, projected
gameplay costs, and a measured design-only cultural-relation delta. No new cultural
facts, relation, template, schema, or executor behavior is implemented here.

### Countrydle daily cost measurement

Countrydle question handling stores only UTC-day aggregates for route outcomes
and observed Gemini planner/fallback usage. No question text, prompt, user or
guest identity, retrieval context, or provider response is written. The SQLite
file defaults to `data/countrydle_cost_metrics.sqlite3`. Keep it on the backend's
persistent `/usr/src/app/data` mount, alongside `plan_cache.sqlite`; the repository
production Compose file uses the `backend_data` named volume. Verify the mount
in any separately maintained production deployment. Set `COUNTRYDLE_COST_METRICS_DB`
to override the metrics path when running outside the container.

Administrators can open **Explore → Admin Dashboard → System & Cache → AI Costs**.
The dashboard shows the last 7, 14, or 30 completed UTC days, with manual refresh,
daily requests, completed games, template answers, planner-cache hits, paid
planner calls, USD cost bounds, and cost per 1,000 completed games. Expand a
day's usage disclosure for stage/model token counts, retries, failed attempts,
fallback calls, and unknown-usage counters. Missing measurements appear as
dashes, not zeroes; partial startup days and incomplete known-cost subsets are
labelled explicitly. No aggregate combines days with incompatible coverage.

The dashboard calls `GET /admin/countrydle-costs?days=7` (API range: 1–366).
It requires the existing administrator session cookie: guests receive 401 and
authenticated non-admin users receive 403. It uses the same report assembly as
the CLI below, reads existing aggregates, and never triggers provider requests.
Collection happens automatically when Countrydle questions reach the backend;
there is no report job to schedule. Today is excluded until the next UTC day,
and no historical costs are backfilled when collection first starts.

From `server/`, run:

```bash
python scripts/report_country_costs.py
```

The report defaults to the last seven completed UTC days (`--days N` selects a
different window) and reads completed Countrydle games from the configured
PostgreSQL `DATABASE_URL`. A completed game is a won/lost Countrydle state or an
unlinked guest participation that won or used all three guesses; linked guests
are represented only by their account state. Per-1,000-game values use those
completed games, not question requests.

Request counts begin at the route handler: FastAPI dependency failures, request
body validation failures, and the attempt-rate limiter run before it and are
excluded. Coverage before the metrics database's `started_at` is absent, and
its first date is marked partial; per-1,000 rates are null for that startup day.
No-data days have null cost rather than an inferred zero.
Database read failures, hosting, embeddings, retrieval, and other game modes
are outside this measurement.

Only Gemini 2.5 Flash-Lite is priced (input $0.10, cached input $0.01, output
$0.40 per million tokens). Planner and fallback output cost uses
`total_tokens - input_tokens`, so hidden reasoning is included once. Missing
cached-input counts are shown as cost bounds, never treated as free; absent
usage or an unrecognized model makes overall cost explicitly incomplete/unpriced.
“New planner rate” is uncached planner calls per 1,000 completed games; the report
also gives the fraction of handler-received requests that triggered new planner
calls, alongside the share of observed planner requests.

Countrydle checks an existing guest's daily question quota before local planning
or provider work. This read-only preflight does not consume a question; the final
atomic participation update remains authoritative for concurrent requests.

## County border facts

Powiatdle uses the repository snapshot `powiatdle/local_kb/borders.json`, derived
from full-resolution [GUGiK/PRG county polygons](https://www.geoportal.gov.pl/pl/dane/panstwowy-rejestr-granic-prg/).
Counties are joined by their four-digit TERYT codes, not map feature IDs or
potentially ambiguous names. A border requires a shared line of positive length;
point contacts do not count. Polygon holes and detached parts are preserved.
The snapshot records the WFS URL, response timestamp and source SHA-256.

**Before deploying this change against an existing SQLite database**, run from
`server/` with that environment's actual fact database mounted:

```bash
python scripts/build_powiat_facts_sqlite.py --refresh-borders --output data/powiat_facts.sqlite
```

This validates the snapshot against the complete county catalog, then replaces
county borders, derived borders with other voivodeships, the name-alias index and
coverage markers. Other facts and manual edits to them are preserved. The default
builder without `--refresh-borders` recreates the whole database instead; use it
only when a full rebuild is intended. Deploying code alone does not update an
existing mounted SQLite file.

Exact county references accept catalog-derived Polish inflections such as
`częstochowskim` and `pszczyńskim`. City counties remain distinct from the
surrounding land counties. Ambiguous or unrecognized names and unverified border
lists are not interpreted as negative facts by the local evaluator; the existing
fallback policy applies. Verified empty cross-voivodeship lists can answer `false`.

Questions about a neighboring county's properties use a quantified predicate,
not merely `exists(borders_powiat)`: the latter only proves that some neighbor
exists. A city-or-city-neighbor question combines the target's `is_city_county`
with `any` neighbor whose `is_city_county` is true. Rural county names retain
their adjective and `Powiat` prefix; a county's seat must not replace its identity.

To regenerate the snapshot from a new official response:

```bash
curl --fail --location --output /tmp/prg-powiaty.gml \
  'https://mapy.geoportal.gov.pl/wss/service/PZGIK/PRG/WFS/AdministrativeBoundaries?service=WFS&version=2.0.0&request=GetFeature&typeNames=ms%3AA02_Granice_powiatow&count=380&srsName=urn%3Aogc%3Adef%3Acrs%3AEPSG%3A%3A2180'
python scripts/build_powiat_borders.py --input /tmp/prg-powiaty.gml
python scripts/build_powiat_facts_sqlite.py --refresh-borders
python -m pytest -q tests/test_powiat_borders.py tests/test_powiat_names.py tests/test_powiat_border_source.py
```

## Answer Reports

After a game ends (win or loss), players can report a saved question result from its history card in any game mode. Reporting controls are hidden while the game is in progress. A report requires a comment of 1–2,000 characters after trimming whitespace; reporting does not change the answer, score, or remaining turns.

- `POST /answer-reports` accepts `mode`, `question_id`, `comment`, and an optional `report_token`. Modes are `countrydle`, `us_statedle`, `powiatdle`, and `wojewodztwodle`. Success returns only `{ "id": ... }`, never the hidden target or diagnostic context.
- Question responses include a signed `report_token` for guests. The token is bound to the mode and saved question ID and remains usable after guest progress is synced to an account. An authenticated question owner can also report without a token. Older guest histories without a token cannot be reported; synthetic unsaved error responses are not reportable.
- The server snapshots the original and interpreted question, validity, answer, explanation, retrieval context, game date, target, and recorded server version from the database. Clients cannot supply or override this context.
- Each saved question can have one report. Repeat or concurrent submissions return `409`; inaccessible or missing questions return `404`.
- Admin's **Reports** tab lists reports with status/mode filters and pagination. `GET /admin/answer-reports` supports `status=open|reviewed|all`, optional `mode`, `page`, and `limit` (maximum 100). `PATCH /admin/answer-reports/{id}` accepts `{ "reviewed": true }` to mark reviewed or `false` to reopen. Both endpoints require admin authentication.

The `answer_reports` table is created by Alembic revision `4c9f2a1b8d60`, applied through the existing startup migration process. Report tokens use `SECRET_KEY`; keep it stable across replicas. Rotating it invalidates previously issued guest report tokens.

### Admin live feed

`GET /admin/live-feed` requires administrator authentication (anonymous requests
return `401`; signed-in non-administrators return `403`). Optional `mode` selects
a game mode. Questions and guesses remain separate recent-event lists, each
including the target name and optional subtitle. Question records retain source,
validity, nullable answer, and explanation; guesses retain their correctness.
The UI's source label describes the answering path, not verified truth.

### Admin question tests

The admin **Test pytań** tab evaluates a question against an explicitly selected entity in any of the nine game modes. **Testuj pytanie** on a report prefills its original question and selects the target only when its name matches exactly one entity. Historical and current results are shown separately; automatic comparison requires the same mode, uniquely matched target, and original question.

- `GET /admin/question-tests/entities?mode=...` lists entity names and actual PostgreSQL IDs, with continent-specific membership where applicable.
- `POST /admin/question-tests` accepts `{ "mode": "powiatdle", "entity_id": 123, "question": "Czy ten powiat ma tablice ST?" }`. The entity ID must be a positive integer; questions are trimmed, nonempty, and limited to 100 characters. Both endpoints require admin authentication.
- Evaluation reuses the daily question pipeline with fresh, uncached planning and current facts/models. Flagdle remains local-only. The response includes validity, answer, interpretation, explanation, source, context, structured plan, server version, and duration. Operational failures return an error rather than a fabricated answer.
- `diagnostics` exposes measured planner, local evaluation, retrieval, and fallback durations in milliseconds. Model diagnostics include provider/model, planner contract version, cache hit status, and token usage when supplied by the provider. Missing measurements remain `null`; token counts are not estimated from text. The **Czasy etapów i zużycie tokenów (JSON)** disclosure displays these values without prompts, messages, credentials, or raw provider responses.
- Tests do not create daily targets or save questions, attempts, progress, points, report status, or Qdrant data. They do not replay a historical server version and require no new database migration.

### Admin cache monitoring

The admin **Cache** tab displays planner-cache hits, misses, hit rate, persistent stored-plan count, and SQLite storage from the aggregate `GET /cache-stats` endpoint. It is read-only: no entries, question text, or cache-clearing controls are exposed. The old RAM-capacity and occupancy display is removed.

- Automatic refresh runs 15 seconds after each completed request while the tab is open. It can be paused; manual refresh remains available. Requests time out after 10 seconds and are cancelled when leaving the tab.
- Empty counters show no hit rate rather than an artificial success/failure score. Failed refreshes retain the last successful values with a stale-data warning and the last-read timestamp.
- Lookup counters are process-local, not aggregated across workers, and reset on process restart or cache clearing. Stored-plan count covers all modes and versions in the shared SQLite database; plans survive restarts and have no TTL or automatic eviction. SQLite pages can still enter Linux's reclaimable filesystem cache; disk-backed storage is not a guarantee of zero RAM use.
- A hit avoids planner generation, but a cached plan may still require AI fallback. A miss does not guarantee a paid model call. Admin question tests and friend-duel questions bypass this cache, and these counters do not measure Google's token caching or billing.

---

## Player profiles

`GET /users/{username}/stats` exposes daily statistics for Countrydle, Powiatdle,
US Statedle, Województwodle, Flagdle, and each continent, plus casual friend-match
results. Daily mode objects include active games, completed games, wins, points,
win rate, current and best streaks, averages, and completed-game history ordered
newest puzzle date first. Today's and future targets are hidden from public
profiles using the UTC puzzle date. Friend-match history includes only finished
solved, forfeit, and draw results; it has no points or leaderboard ranking.

## Patch notes

The public **More → Patch notes** page at `/patch-notes` shows English release history stored in PostgreSQL. Entries display their release version, title, plain-text changes, and UTC publication date; historical entries do not imply which version is currently running.

- `GET /patch-notes?page=1&limit=10` returns `{ "items": [...], "total": 0, "page": 1, "limit": 10 }`. Each item has `id`, `version`, `title`, `body`, and `published_at`. Pages start at 1; the maximum page size is 50. Entries are ordered newest-first with a stable ID tiebreak.
- `patch_notes` has one immutable publication per version. Identical publication retries preserve its original timestamp; conflicting content is rejected. There is no public write endpoint.
- `server/release_notes.json` contains the English release text and must match `SERVER_VERSION`. Application startup and migrations never publish release announcements.
- Public release titles and changes must describe player-facing features, fixes, and gameplay improvements. Exclude admin dashboards, moderation or QA tools, internal diagnostics, database migrations, deployment details, and test-suite maintenance. Keep those details in developer documentation, not `server/release_notes.json` or published patch notes.
- Migration `f1e2d3c4b5a6` creates the table without inserting release history. Exact operational instructions are deliberately kept in the ignored, local-only `DEPLOY.local.md`, not in tracked documentation.

---

## Active participation counts

Blog player statistics use `db/repositories/participation.py`. Solo-game
participants have an accepted question or guess; merely opening the game or
having a daily state created by the streak job does not count as participation.
Quiz and symbol-game sessions have their own session records. Blog statistics
are scoped to the article's Countrydle puzzle date and are recomputed when an
existing article is fetched, without rewriting its text.

Guests are identified by a signed, HttpOnly, SameSite=Lax `guest_identity` cookie
with a two-day lifetime (Secure on HTTPS). Opening a solo game's state endpoint
establishes the cookie but creates no participation row. Accepted actions update
`guest_participations` in the same database transaction as the saved action.
Countrydle, Continental, and Flagdle store that browser identity on question and
guess rows, so Admin can build a daily timeline using `guest_id` and `day_id`.
Older guesses without an identity cannot be assigned to individual browsers.
Guest-to-account sync links that browser's puzzle when possible.
Participation records do not use IP addresses or browser fingerprints.
Question-abuse throttling separately uses a short-lived keyed hash of the source
network.

The admin overview covers the daily challenges and symbol games. Its participant
total counts distinct participating accounts and guest browser identities across
modes; wins and win rates are calculated per puzzle played, not per unique person.
These are browser/account counts, not a claim to identify real people: clearing
or expiring cookies, using multiple browsers, or sharing a browser affects uniqueness.
Historical anonymous gameplay events have no usable player identity and are
**not** backfilled. Older guest participation counts remain, but those daily
question and guess sequences cannot be reconstructed.

Alembic revision `d9e0f1a2b3c4` adds guest participation tracking;
`c3d4e5f6a7b8` adds guest IDs to Countrydle events, and `1a2b3c4d5e6f`
adds guest IDs to Continental guesses. Apply migrations through normal startup.
The PostgreSQL regression tests require an explicitly disposable
`PARTICIPATION_TEST_DATABASE_URL`; they create and remove isolated schemas:

```bash
python -m pytest -q tests/test_guest_participation.py tests/test_guest_participation_routes.py tests/test_participation_reporting.py tests/test_blog.py
```

## Question rate limits

All natural-language question endpoints share a limit of 30 attempts per source network per rolling 60 seconds. Both valid and invalid questions count, and the limit is shared across game modes. Exceeding it returns HTTP `429` with a `Retry-After` header; opening a private browser or clearing site data does not reset the server-side counter.

The limiter keeps only keyed hashes in process memory; raw IP addresses are neither retained nor logged by it. IPv4 addresses are limited individually; IPv6 addresses are grouped by `/64`. Users behind one public IP (for example, a shared network) share the allowance.

`QUESTION_RATE_LIMIT_TRUST_X_REAL_IP` is disabled by default. Production enables it because Nginx sets `X-Real-IP` from the connected client address. Only enable it behind a trusted reverse proxy that overwrites this header; otherwise callers can spoof their address.

Counters are process-local and reset when the backend restarts. The current backend runs one worker. If deploying multiple workers or replicas, use a shared rate-limit store before scaling; otherwise each process has a separate allowance.

### Leaderboards

The leaderboard page covers Countrydle, Powiatdle, US States, Województwa,
Europe, Asia, Africa, Americas, and Flagdle. A compact game picker groups the
nine daily challenges into World & flags, Continents, and Regional games.
Username search covers every eligible player, not just the current 25-row page,
and preserves global ranks. Signed-in players can use **Find me** to jump to
their highlighted row.

Daily-game endpoints accept `type=monthly|average`:

- `/countrydle/statistics/leaderboard`
- `/powiatdle/leaderboard`, `/us_statedle/leaderboard`, `/wojewodztwodle/leaderboard`
- `/continental/{europe|asia|africa|americas}/leaderboard`
- `/flagdle/leaderboard`
- `/powiatdle/heraldry/leaderboard` (daily county coats)
- `/powiatdle/flags/leaderboard` (daily county flags)

Rows contain `id`, `username`, total `points`, `wins`, `games_played`, and
`average_points`. Monthly rankings include actual play in the current UTC
calendar month, including active zero-point players; empty daily states do not
qualify. Average rankings use completed, active games in the current UTC month,
with at least five games required for the classic modes, Flagdle, and daily
heraldry, or three for each continental mode. The selected score determines rank, then wins, then user ID.
Continental totals are isolated by continent.

Friend games are casual: no points awards and no public leaderboard or ranked
win-rate competition. Their match results remain part of the friend-game flow,
separate from daily-game scoring and rankings.

Rankings remain account-based. Guest participation contributes to statistics,
not anonymous ranked entries.

Daily heraldry is an eight-guess, question-free challenge. Its ranked daily
sessions are persisted for guests and accounts; custom-seed practice and
pre-existing stateless tokens remain playable but unranked. Wins use the same
base, guess, server-observed speed, and daily streak scoring function as
Flagdle; losses score zero. Guests see their computed score immediately, and
`POST /powiatdle/heraldry/sync` claims only the signed browser's persisted daily
session for an account. Existing account progress takes precedence, and old
stateless history is never promoted into ranked results.

The 380-coat quiz remains unranked. `POST /powiatdle/heraldry/quiz/runs`
starts a tracked run; `/quiz/runs/{run_id}/finish` validates the submitted
answers against the county catalog and records completed or given-up runs once.
`GET /powiatdle/heraldry/quiz/stats` reports, for each county, the number of
finished runs that solved it and the mean client-reported active elapsed time
from quiz start among those solves. The percentage denominator is all finished
runs; abandoned runs are excluded and no historical quiz runs are inferred.

County coat display images use the opaque token-bound `/coat-asset` URL with
`private, no-store`; no county identifier or source hash is present in that
URL. On the first rendition cache miss the server fetches a thumbnail for the
packaged county-to-Commons filename, bounds both dimensions to 512 pixels and
stores a WebP alongside the existing local image cache. Subsequent requests
read that rendition locally. A first miss still depends on Commons; if it fails,
the server uses a cached original when available or reports the upstream
failure. Full SVG and its attribution use the same filename and are fetched on
inspection or after the result. Existing cached originals retain their recorded
source identity. Pillow is required for this one-time raster encoding.
While an original cache file is unchanged, its source filename is memoized by
file identity, size and modification/change timestamps, so a warm preview does
not repeatedly parse the full SVG. Replacing that file invalidates the memo.

Quiz catalogs expose `thumbnail_asset_url` alongside the original
`flag_asset_url`. Public rendition URLs are versioned by the SHA-256 of their
actual bytes and served immutable; original images remain available for
inspection. Generate the packaged regional and county-flag WebP renditions and
the county-coat grid assets using `python3 scripts/build_symbol_thumbnails.py`
with system GI Rsvg/cairo and Pillow (WebP support); the build is offline and
rejects external SVG resources. Renditions retain the catalog's original and
component credits and disclose rasterization/resizing. Rebuild them whenever
an audited source asset changes; their source hashes must match the catalog.
County-flag and regional daily display images use separately packaged
512-pixel renditions behind their existing private token URLs; `full=true`
retrieves the original when the player opens the inspector. Missing preview
files fall back to the corresponding original, never to a different entity.

County flags use the same eight-guess daily and custom-seed rules at
`/powiatdle/flags/challenge`, `/guess` and `/sync`. Daily guess options include
all 380 canonical counties, but targets and the all-flags quiz are limited to
the packaged eligible flags. Flag and coat sessions, tokens, claims, streaks,
leaderboards, quiz runs and statistics are separate. A legacy stateless coat
token remains unranked and cannot be used in the flag game.

`GET /powiatdle/flags/catalog` lists eligible IDs, versioned public image URLs
and source attribution, license links and any recorded modification for the
quiz. `/flags/counties` lists all canonical guess options. The
daily challenge uses a private token-bound `/flags/flag-asset` URL so its
active target is not disclosed through the asset URL. Quiz runs use
`/powiatdle/flags/quiz/runs`, `/runs/{id}/finish` and `/stats`; completion
requires the complete eligible ID set, not a fixed count. Statistics use all
finished runs as the denominator and the mean client-reported active elapsed
time since start among correct solves.

`powiatdle/flags_catalog.json` and `flag_assets/` are immutable packaged build
data; `flags_source_audit.json` records the source outcome for each canonical
county. The initial published catalog contains 365 verified assets; the 15
unverified counties are not assertions that they lack official flags. Each
included file has Commons source, licensing and checksum metadata. Four SVGs
have an added root namespace for browser compatibility; their original source
and delivered byte checksums and the modification are recorded separately. Missing,
unpublished or invalid catalog data returns 503 rather than falling back to
coats or silently changing eligibility. Updating the catalog requires
verifying all included assets and provenance before publishing it atomically;
asset hashes version the public URLs. `flags_daily_v1.json` is the frozen daily
target pool: do not modify it when adding future catalog entries, or existing
date-to-target determinism changes.

Alembic revision `h3e4a5b6c7d8` adds the symbol mode with a `coat` default and
preserves existing coat rows. **Rollback constraint:** after flag rows exist in
the shared tables, older application binaries that do not filter symbol mode
will mix flags with coats even if they can read the new schema. The migration
refuses downgrade before changing the schema if either table has non-coat
history; coat-only databases can downgrade. Keep a symbol-aware application
during rollback planning; do not delete game data as an implicit rollback.

### Daily Powiat map quiz

The map quiz is separate from Powiatdle scoring and has no public leaderboard.
Dates and the shared 10-target set use UTC. The first session created for a date
persists its 10-Powiat target snapshot; guest and account sessions for that date
reuse it. `GET /powiatdle/map-quiz/daily` restores or creates the owner's session
and exposes only the current target, never future targets.

`POST /powiatdle/map-quiz/daily/answer` accepts only
`{"guess_id": 123, "expected_round": 0}`. `guess_id` must be the database
`Powiat.id` (available from `GET /powiatdle/powiaty`), not a GeoJSON or client
catalog ID. The server checks correctness and updates score/progress; an
identical retry is idempotent, while a conflicting replay or future round
returns `409`.

`GET /powiatdle/map-quiz/history` returns completed results only for the
authenticated owner and/or the same signed guest identity; it exposes no other
players' history or usernames. `GET /powiatdle/map-quiz/daily/stats` returns only
aggregate `completed_count`, `average_score`, and `score_distribution` once at
least five sessions have completed; all three values are null below that
threshold. No identities are returned.
`POST /powiatdle/map-quiz/daily/claim` transfers today's signed guest session
to an account when the account has no answered session; existing account
progress takes precedence.

The API requires Alembic revision `2d4f6a8b0c1e` (after
`1a2b3c4d5e6f`), which creates `powiat_map_quiz_sessions`. Apply it through the
normal migration process before using these endpoints.

### Unreleased: scoped regional symbols

Regional symbol APIs use `/regional-symbols/{scope}/{mode}`, where `scope` is
`voivodeships`, `london_boroughs`, or `england_counties`, and `mode` is `coat`
or `flag`. The England universe is the 48 modern ceremonial counties, including
the City of London; London boroughs are the 32 boroughs, excluding the City.
The full entity list is available for guesses, while `/catalog` and the quiz
contain only audited eligible targets. A missing, unpublished, or single-target
pool is unavailable rather than replaced by a different symbol. Each game shows
the actual eligible target count.
Both voivodeship catalogs and their daily pools now include all 16 regions.
Inclusion is specific to this game's identification use: artwork licensing does
not itself waive regional symbol restrictions, and the per-symbol catalogs and
source audit retain applicable restrictions and unresolved use-rights notes.
The English county pools contain 47 flags and 47 coats for 48 ceremonial
counties. The London borough coat pool contains 31 coats for 32 boroughs.
Borough flags are out of scope and are not a playable pool.
Wikipedia was used first for identification and Commons file records for
artwork, licences and attribution, with source-specific
historical notes and component credits in the catalogs. Where Commons raster
renditions are packaged, the original and packaged asset hashes are recorded
separately. Redbridge's Wikipedia coat image is non-free and is not packaged;
unlisted flags are not evidence of absence. Inclusion does not imply official
permission or endorsement.



The scoped challenge, guess, sync, leaderboard, asset, and quiz endpoints share
the county engine. Eight guesses, daily points, UTC dates, account claims, and
finished-run quiz statistics follow the county rules. Regional games do not
offer Polish county registration-plate hints. Distance and bearing use the
representative points documented in each geography's `entities.json`; those
points are not necessarily centroids. Image source, author, licence,
modifications and component-artwork credits are recorded per asset and exposed
with results and the quiz catalog; `source_audit.json` records inclusion and
unresolved use-rights decisions. English community flags are not presented as
flags of ceremonial authority. Verify asset use rights and geographic data
terms before release.

The geographically scoped, symbol-specific daily pools under
`regional_symbols/data/` are versioned. Expanding the voivodeship, English
county and London borough v1 pools changes the answers selected for past UTC
dates; existing saved sessions and histories retain their recorded targets.
Further changes to an existing pool also change its historic selection.
Migration `h4f5a6b7c8d9` defaults existing rows to
`county`, isolates daily uniqueness and quiz statistics by scope, and refuses
downgrade if regional history exists. Older binaries do not understand the
scope column and must not run against a database containing regional history.
Legacy county token namespaces and selection are unchanged.

Admin overview and session drilldowns use UTC dates and show completed sessions.
Unidentified legacy actions remain available in aggregate activity, but do not
create a player session. Guest sessions use saved participation counts when
older guess rows cannot be attributed to a browser. Player totals count account
and guest-browser identities, not unique people or traffic. Quiz session details
show persisted successful coats and client-reported active elapsed time, not
fictional incorrect attempts. Heraldry and quiz have no applicable AI cost; the
separate Countrydle cost report covers its measured planner and fallback usage.

### Daily-game scoring and guest sync

Streak bonuses count consecutive winning puzzle dates in the same game (and
the same continent), ending yesterday. The current win is excluded from the
history before its bonus is calculated; losses and missing dates break the
streak. Playing another mode does not increase that mode's scoring bonus.

Guest sync awards points only for a win the server recorded for the same signed
browser identity. Imported games receive no speed bonus: the server does not
independently measure how long the guest played. Flagdle shows estimated guest
points and refreshes authenticated results from the persisted server state.
Repeating a completed sync does not award points again.

These corrections apply to new scoring and sync operations; historical
awards are not recalculated.

---

## 🛠 How to Add a New Game

To add a new game mode (e.g., "Cities"), follow these steps:

### 1. Prepare Data
1.  Add `cities.csv` to `server/data/`. Columns: `name`, `md_file`.
2.  Add corresponding Markdown files to `server/data/pages/`.

### 2. Create Database Models
Create `server/db/models/city.py` and `server/db/models/citydle.py`.
*   **Entity Model (`city.py`)**: The table storing the list of cities.
*   **Game Models (`citydle.py`)**:
    *   `CitydleDay`: Which city is the target for a specific date.
    *   `CitydleState`: User progress for that day.
    *   `CitydleGuess`: History of user guesses.
    *   `CitydleQuestion`: History of user questions (RAG).
*   **Export**: Add them to `server/db/models/__init__.py`.

### 3. Create Schemas
Create `server/schemas/citydle.py`. Define Pydantic models for:
*   `CityGuessCreate` / `CityGuessDisplay`
*   `CityQuestionCreate` / `CityQuestionDisplay`
*   `CitydleStateResponse`

### 4. Create Repositories
Create `server/db/repositories/citydle.py`. Implement classes for:
*   `CityRepository`: `get_all`, `get_by_name`.
*   `CitydleDayRepository`: `get_today`, `generate_new`.
*   `CitydleStateRepository`: `get_state`, `create_state`.
*   `CitydleGuessRepository`: `add_guess`.
*   `CitydleQuestionRepository`: `create_question`.

### 5. Implement Game Logic (RAG)
Create `server/citydle/utils.py`.
*   Implement `enhance_question`: Uses LLM to validate/rephrase user input.
*   Implement `ask_question`:
    1.  Calls `qdrant.utils.get_fragments_matching_question` filtering by `city_id`.
    2.  Sends retrieved context + question to LLM.
    3.  Returns the answer.

### 6. Create Population Script
Create `server/scripts/populate_cities.py`.
*   Read `cities.csv`.
*   Insert into SQL DB.
*   Read Markdown -> Split -> Embed -> Upsert to Qdrant (Payload: `city_id`, `fragment_text`).
*   Import and add this function to `server/scripts/populate_all.py`.

### 7. Database Migration
Generate the new tables:
```bash
alembic revision --autogenerate -m "add_citydle"
alembic upgrade head
```

### 8. API Router
Create `server/citydle/__init__.py` (Router).
*   Define endpoints: `/state`, `/guess`, `/question`.
*   Register the router in `server/app.py`.

---

## 🧠 Key Concepts

### RAG (Retrieval-Augmented Generation)
The game uses RAG to answer "True/False" questions about entities.
1.  **Ingestion**: Markdown files are split into chunks and vectorized (OpenAI Embeddings). Stored in Qdrant.
2.  **Retrieval**: When a user asks a question, it is vectorized. We search Qdrant for the most similar chunks **filtered by the specific entity ID** (e.g., `us_state_id=5`).
3.  **Generation**: The retrieved text chunks are passed as "Context" to GPT-4o-mini, which answers the user's question based *only* on that context.

### Game State
*   **Day Table**: Determines the "Answer" for the current 24h period.
*   **State Table**: Tracks a specific user's progress (guesses made, questions asked, won/lost) for that specific Day.

## Selective application-hardening rollback

The replacement retains the English template planner and factual-explanation
features, including later operand/reference and strict Boolean alias corrections.
Ordinary application hardening and its CI-only repairs are removed. Signing,
proxy headers, worker startup, CORS and daily scheduling use the pre-hardening
policy; no runtime-configuration/topology module or CI bootstrap is required.

### Retained factual-explanation dependencies

`schemas/fact_provenance.py` and `country_fact_provenance.py` define selected
membership/hemisphere evidence. The additive SQLite table, existing fact builder,
source file and fact editors preserve unchanged evidence and invalidate evidence
when the underlying value/set changes. Unknown dates remain null rather than
being inferred from a build timestamp. Read-only legacy SQLite files yield
explicit unknown evidence; readers do not create tables or change facts.

Accepted Countrydle/continental questions persist only answer-used evidence.
Flagdle retains its natural-question table/model/repository/API history so
post-game explanations are available again and can inform subsequent questions.
Admin fact controls, question evaluation and answer-report snapshots retain
canonical explanations and evidence. No historical answers are reconstructed.

Public active Countrydle, continental and Flagdle question/state responses hide
factual explanations, evidence and provider rewrites. Terminal serialization
reveals the stored explanation and only evidence used by that answer. Private
retrieval context remains excluded. Invalid/unverified feedback uses target-free
fixed guidance and the player's original input, even in terminal history.
Country/continental guest question history uses the existing production guest
identity/participation mechanism; Flagdle keeps its existing per-game cookie.
Only a win or exhausted guesses unlocks guest facts, not exhausted questions.
No new durable guess identity, locked guest claims or signing policy is retained.

### Migration and verification boundary

The never-deployed guest-identity (`a7b8c9d0e1f2`) and UTC-default
(`b8c9d0e1f2a3`) migrations remain removed. The retained explanation migration
`c9d0e1f2a3b4` now follows deployed `f6a8c2d4e901` directly: it adds evidence
columns, the forward-only Flagdle question table and only the continental
question guest identity/index needed for private guest post-game history.
All already-applied revisions remain in the chain. Do not downgrade or stamp
production. Upgrade and exercise this chain only on a disposable copy first.

From `server/`, with the normal backend environment configured:

```bash
python -m pytest -q tests/test_countrydle_factual_explanations.py tests/test_countrydle_semantic_preservation.py tests/test_countrydle_english_corpus.py tests/test_local_mode_explanation_facts.py tests/test_question_context_privacy.py tests/test_fact_provenance.py tests/test_flagdle.py tests/test_guest_system.py
alembic history
alembic upgrade head
```

For a runtime smoke test on a disposable database, start the unchanged Uvicorn
entry point behind the existing production proxy policy. In a fresh guest
browser, ask a verified English question in Countrydle, a continental mode and
Flagdle: active JSON/history must contain no target facts, source links, private
context or provider rewrite. Exhaust questions without exhausting guesses and
confirm facts remain hidden. Win or exhaust guesses, then fetch state again:
the matching stored question IDs must expose factual explanations/evidence.
Reload the completed browser and, in Flagdle, ask another verified question:
its factual explanation must remain available. Repeat with an account and with
unverified questions. The replacement is not approved by these instructions;
record actual test, migration and browser results before replacing production.
