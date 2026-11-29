## Client runtime and verification

The Vite development server and `npm run build` use the TypeScript/Vite pipeline,
generating both `game-shell.html` and `spa-shell.html` through `scripts/prepare-shells.mjs`.
The production serving image contains Nginx and a Python standard-library read-only
artifact reader, not Chromium or websocket-client. Gameplay route `/game` serves
`game-shell.html` (`X-Robots-Tag: noindex, follow; Cache-Control: no-cache`), delivering
an accessible, truthful initial shell with complete gameplay rules (10 questions,
3 guesses, 195-country playable catalog per game conventions, questions exhausted does not end game,
noJS banner, mode guide links, 00:00 UTC reset) without secret targets or user data,
returning 503 if missing rather than serving a blank SPA fallback. An explicit off-host
one-shot capture image produces matching immutable publisher HTML; private and admin
routes retain `spa-shell.html` with an empty `#root` container. Image builds need no backend
credentials or content service. Bun tests cover gameplay, publisher metadata, content
parsing, editorial conflicts, shell boundary isolation and advertising/consent decisions.

The interface keeps the atlas-inspired ink, sand and emerald palette, the
existing serif headings and geographic imagery while using quieter labels,
controls and motion. Game outcome, urgency and loading cues remain meaningful.
This polish adapts unslop by Damir Sokolovsky
([@heydamir](https://x.com/heydamir)), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Unreleased: next-game discovery

Results place next-game links between the outcome and the statistics, with up
to three choices on desktop and one on mobile. Unplayed daily games come
first, starting with Countrydle, Flagdle, map click quizzes, coats of arms, and
map border hops. The homepage has a prominent **Explore more modes** link
below its recommendations.

## Unreleased: map coloring and game rules

- After the first yes answer marks possible countries blue, later supported yes
  answers turn only explicitly ruled-out blue countries orange. Missing data
  does not clear a blue mark, and manual colors still override automatic colors.
- The US State Map Quiz lists its actual rule: one daily run of 10 states,
  resetting at 00:00 UTC.
- The guides distinguish an exact single-country question that can win
  automatically from a multi-country question that still requires a guess.
  Friend Duels clarify that each player chooses a secret for the other to guess.

## Symbols category modes

The `Symbols` category provides deductive visual puzzle game modes:

- **Flag Shades** (`/flag-shades`): Players identify a mystery national flag rendered entirely in perceptual luminance grayscale within 8 guesses. After 3 guesses, an optional chromatic color hint unlocks that reveals one major color family covering at least 10% of the flag surface. Players receive great-circle distance (km) and compass bearing arrow feedback after each guess.
- **Herby Powiatów / County Coats of Arms** (`/herby-powiatow`): Players deduce one of Poland's 380 counties (land counties and cities with county rights) from its official heraldic coat of arms in vector SVG format (sourced from Wikimedia Commons and Wikidata). Each guess returns centroid distance in kilometers, compass bearing, and voivodeship matching (`🟩` same voivodeship vs `⬛` different). After the 5th wrong guess, the county's official Polish registration plate prefix codes (e.g. `PO · PZ`, `WA`, `KRA`) are automatically revealed in a prominent Polish license-plate styled badge (`EU / PL`). Daily mode restores authoritative state via server token verification (`powiat_heraldry_daily_token_${date}`), and challenge mode supports on-demand randomized games.

Daily county coats award server-calculated points; signed-in players appear on
the monthly and average leaderboards. Guest daily progress can be claimed on
sign-in. Older token-only games and random challenges remain playable but are
unranked; a missing score is not a zero-point loss.

The 380-coat quiz records completed and given-up runs, not abandoned runs.
The quiz shows the overall community run count, but not per-image statistics.
The backend continues to track per-coat solves and active elapsed time; older
untracked plays are not included. Matching and the pause timer remain local and instant.

The county daily first displays a bounded raster preview when available; opening
the inspector requests the credited original SVG. The active image URL remains
opaque and private. County, county-flag and regional-symbol quiz grids use
lazy-loaded, content-versioned WebP renditions; inspectors request originals
only when opened, and retain the preview if the original fails.

On phones, including landscape, image inspectors show only the fitted image
and a close button against an opaque background. Quiz inspectors retain zoom
controls on larger screens; quiz grids and inspectors do not display image
credits. The About page links to available artwork source records as JSON;
these may reveal quiz answers. Daily image attribution remains with the result.

**County Flags** (`/flagi-powiatow`) offers a ranked daily puzzle and an
unranked random challenge with eight guesses, distance and direction feedback,
and registration plate hints after five wrong guesses. Guest daily results can
be claimed on sign-in; the monthly and average flag leaderboards, local tokens,
and scores are separate from county coats and world flags. The active daily
image uses an opaque session asset URL; attribution appears after the result.

The **County Flags Quiz** (`/quiz-flag-powiatow`) loads its available pool from
`/powiatdle/flags/catalog`, rather than assuming all 380 counties have a
verified flag. Land-county seats are not substituted for land-county flags.
The quiz groups only eligible IDs from that catalog, supports instant Polish
name matching, pause and reset, and records completed or given-up runs.
The overall community summary remains visible without per-image statistics.
Missing catalogs and images are reported as unavailable, not replaced with coats.

### Unreleased: regional symbols

The regional symbol pages reuse the county daily, random challenge and quiz
interfaces for Polish voivodeships, London boroughs and modern English
ceremonial counties. Eight guesses are allowed; regional games do not show
Polish county registration-plate hints. Local daily tokens and leaderboards
are separated by geography and symbol type, and guest daily results can be
claimed on sign-in. Each page reports its actual audited target count and the
full set of places accepted as guesses. Quiz completion and community results
cover only the eligible symbols, not every guessable place.
The voivodeship flag and coat catalogs and daily pools each cover all 16
voivodeships. The London borough pool contains 31 of 32 coats; borough flags
are out of scope. The English county-associated pools contain 47 flags and
47 coats among 48 ceremonial counties.
Coverage is not evidence that an unlisted flag does not exist. Consult the
catalogs and source audits for artwork, attribution and remaining gaps.

Regional pages use `/regional-symbols/{scope}/{coat|flag}` and append `/quiz`
for the all-symbol quiz. Availability is driven by the published catalog;
unavailable or single-target pools are not advertised as playable. Artwork
credits, including source components and modifications where recorded, are
shown with daily results and linked as JSON source records from About.
Geographic point sources are credited separately.
Voivodeship inclusion reflects this game's identification use, not blanket
permission for other uses; per-symbol source and restriction notes remain in the
server catalogs and source audit.
English community flags are not flags of ceremonial authority. Other UK nations
and the historic 39 English counties are not part of these games; the City of
London is not a borough.

The admin overview lists modes in searchable rows, with prominent participant
counts and links to date- and mode-filtered sessions. Browser navigation restores
the selection. Participants are active accounts and guest browsers, not unique
people: one person may use several browsers, cookies expire after 48 hours, and
guest play may not be linked to a later login. Solo play counts accepted actions;
symbol and quiz sessions have their own participation records. Saved session
counts may include zero-move states and unidentified legacy histories.
The 14-day history is not a cohort-retention or visitor report.
Real production traffic, Google Search Console crawl errors, AdSense crawler/WAF
access logs, and live analytics dashboards are not accessible in the local
repository environment. Operators must perform precise checks directly in live
account consoles and server logs rather than expecting local traffic telemetry.
The cost card is the previous completed UTC day's measured Countrydle Gemini
planner and fallback usage, not total platform spend; coverage and cost details
remain available from the dashboard.
Finished quiz sessions expose their recorded solved coats and client-reported
active elapsed times; they do not invent wrong guesses or replay timestamps.
County SVG normalization preserves existing viewBoxes and converts absolute
physical dimensions to CSS pixels when a viewBox must be derived. Corrected
assets and their source metadata are published together in the atomic
`powiat_herb_cache/{id}.v2.json` entry. Legacy unversioned SVG and metadata
files are not read; a cache miss fetches the canonical source again. If the
source or cache publication is unavailable, the image endpoint returns 503
rather than serving a potentially damaged legacy asset.

The daily coat endpoint negotiates gzip for clients that accept it and varies
responses by `Accept-Encoding`. One measured daily SVG used about 91% fewer wire
bytes with gzip; actual savings vary by image and do not guarantee lower latency.

## Unreleased: focused game navigation

The header's green Play button opens Countrydle; the adjacent disclosure offers
Countrydle, Flagdle, Flag Shades, US Statedle and an amber Play with you friend
link to `/friends`, plus a link to the homepage directory of all modes. The
directory link scrolls to and focuses its heading for keyboard navigation.
Desktop utilities are split between Explore and About
disclosures, with Blog as a standalone link. Independent desktop controls are
spaced while Play and its adjacent disclosure stay joined. Regional symbols
appear only when their published catalogs are playable.

## Public mobile layout

Below 1280px, navigation uses a compact header and a native modal dialog instead
of expanding the page header. The Play control, Blog, Leaderboard and account
actions remain accessible; guides, help and privacy use disclosures. The
dialog scrolls independently, restores focus on dismissal, and
closes on route changes, Escape, backdrop clicks and desktop resize. The
technical version badge is desktop-only. The compact footer contains Privacy,
Cookies, Terms of Use, Contact and Privacy settings; games, blog, guides and help
remain in the header.

Phone map controls use 36px buttons and a compact vertical stack for zoom, reset,
clear, reference lines and the revealed-target action. Desktop sizing is unchanged.

Phone gameplay uses compact map and notebook spacing with bottom safe-area
insets. The coat quiz keeps its input and controls visible while scrolling;
Flag Shades, County Coats and Border Hop also use compact phone layouts.

The homepage leads with Countrydle's daily country puzzle, its 10-question and
3-guess limits, and the spinning globe on phones and desktop. Guest progress
controls the play/continue/result label only when its date and loading state are
current. An always-visible directory shares `src/lib/gameCatalog.ts` with the
header and organizes games by gameplay category, then geography: Worldwide,
Continents, Poland, United States and UK (England and London). Empty geography
sections are omitted. Rules and device progress remain in disclosures; the page
also links to the blog and explains the 00:00 UTC reset.
The globe supports horizontal drag, tap and keyboard-operable pause/resume;
vertical touch gestures can scroll the page, and reduced-motion mode starts paused.

Application labels are English. English and Polish questions and geographic
aliases remain valid inputs; native names, player-authored questions and saved
history are preserved verbatim. New model-generated explanations and clarifications
are requested in English, although model responses can vary.

The country journal keeps search visible and groups continent, difficulty and
sorting controls in one disclosure.
Articles use the country-name hero card and treat stored editorial Markdown
as the canonical narrative: when Markdown body is present, no separate summary
or subtitle lead is rendered in the hero, eliminating repeated introductory
sentences or paragraphs when historical metadata duplicates the body text.
When the Markdown body is empty, cleaned summary or subtitle copy serves as the
visible hero fallback. Fast facts cards precede a neutral "Country context"
section (replacing the hardcoded "Two things worth knowing" heading to accurately
accommodate two or three curated curiosities). Facts and curiosities precede optional
daily statistics and two independently ranked question lists: "Recorded in-game
questions (all players)" and "Recorded in-game questions (winning runs)", explicitly
labelled as gameplay match logs from active games on that date rather than verified
catalog facts, using `Game log: YES/NO` badges. Counts are submissions, not unique
players, and percentages are not displayed. Empty lists report that recorded log data
is unavailable.
Geographic & Deductive Analysis includes dynamic deterministic analysis (`deduction_analysis`)
computed from the read-only country catalog (`country_facts.sqlite`). Its provenance is stated
explicitly with a disclaimer that the candidate funnel is an illustrative deduction model based
on present catalog facts, not a recorded single-player walkthrough or human-reviewed proof.
Candidate filtering retains unknown or unrecorded relations (continent, subregion, marine/inland
coastline, borders) at every step rather than silently dropping them. Caspian-littoral states
are categorized as inland endorheic water rather than marine coastline. Identical candidates
remain ambiguous without forced unique=1 claims. Playable eligibility reflects 195 countries
per Countrydle game conventions. For past public recaps, an annotated read-only comparison map
highlights the past target and matched common misguesses with reference locations, tooltips,
legend, and fit-to-selected geometry, handling absent geometry honestly without game-store
mutation; it is never rendered for current or future preview. Stored article content is not
silently rewritten by this presentation, and review gates remain unchanged without mass regeneration.
Trivia appears only when a real quiz was recorded; no distractors are invented.
Public and editor response contracts share `src/blogContent.ts` Zod schemas.
When `game_debrief` is present, the native API payload must contain both
`top_questions` and `top_winner_questions`; there is no old-payload rollout shim.
Public visibility and advertising eligibility are subject to the editorial and
consent prerequisites below.
The question inspector stacks its tabs on phones and confines JSON/SQL scrolling
to labelled, focusable code panels.
The Americas filter includes articles tagged North America, South America or
Americas, while still combining with the search and difficulty filters.

## Publisher content and consent prerequisites

Public blog lists, article pages, related posts, sitemap entries and publisher
captures must expose only eligible past-day articles with a recorded editorial
approval. When none qualify, the journal is empty; it is not filled with
unreviewed material. The 55 archived articles cannot be approved automatically:
the publisher must deliberately accept responsibility for each saved article
after considering its content, source checking and limitations, with necessary
corrections made before publication. Source checking may be human or AI-assisted;
AI-assisted source checking must not be presented as a personal human fact-check.
Saving edits or regenerating an article withdraws its approval and requires a new
approval. Today's and future articles remain private.
The private admin preview uses the same article renderer as the public page,
including its Markdown, but shows the last loaded saved version, not unsaved
edits. Save changes to update it; a conflict can leave the loaded version stale,
so reload and inspect the latest saved version before reviewing. Reloading a
dirty draft requires confirmation before discarding edits. Ads and sharing are
disabled in preview, and preview is not publication. If stored fields cannot be
rendered, correct and save them first. Sources must have actually been consulted;
adding a URL alone does not verify a claim, and the editor form does not fetch
sources. The editorial note should accurately disclose AI assistance and source
limitations rather than claiming that every fact was verified.

Approved articles render their stored Markdown, not a reconstructed or
silently rewritten article. Publication attribution, source links and
AI-assistance disclosure must reflect recorded provenance rather than invented
credentials or approval. Article language labels describe the stored content;
they do not promise that historical content has been translated. The homepage's
worked Poland example is explicitly illustrative, not a clue to today's answer.

Google Analytics starts only after the configured consent service reports the
required Google consent or explicitly determines that GDPR does not apply.
Optional Rybbit is separate: pending its own consent integration it starts only
on an explicit non-GDPR determination, not on Google consent. Unknown, denied
or unavailable permission does not start these analytics. The external Rybbit
endpoint currently returns HTTP 503, but it remains optional and configured for
future use; restoring it is not a prerequisite for Google Analytics or this release.
These measures do not guarantee
advertising approval or complete operational compliance. This work is local only;
deployment and publication require separate approval.

### Draft next release notes (unpublished)

Title: Publisher content and privacy improvements

- The country journal now shows only articles with a recorded editorial review,
  including their reviewed content and source attribution.
- Added a clearly illustrative example to the homepage and clarified article
  language and provenance.
- Analytics respects the configured consent service before loading.

This draft is not a release manifest or a publication. Assign a version and update
the server release manifest only when a future release is approved; the current
version's immutable release notes must not be overwritten.

Earlier mobile-layout verification used real Chromium rendering and interactions at 320, 390, 430,
768, 1024 and 1440px in English and Polish for home, journal, article and world
game, plus narrow public-route and landscape/short-viewport checks. Expanded
navigation, long usernames, filters/search/reset, trivia, clipboard sharing,
guest-state transitions, globe gestures/reduced motion and all eight inspector
examples across three panels were exercised. API responses were controlled
fixtures because no Countrydle backend was running; live backend content, native
device sharing and physical-device keyboard/notch behavior were not verified.

## Admin workspace

`/admin` provides fourteen direct destinations: Overview, Sessions, Live feed,
Users, Suggestions, Friend duels, Blogs, Question audit, Player reports, Question
testing, Template audit, Facts editor, Cache, and AI Costs. Desktop uses one sidebar grouped into
Players, Knowledge & QA, and System; narrow layouts use a labelled native page
selector. Each destination has one page heading. Styles are scoped to
`.admin-workspace`, with visible keyboard focus and 44px primary controls; public
game and contact layouts retain their own styling.

- Sessions put the target, four summary metrics, and player list before optional
  strategy analysis. Replays retain recorded chronological questions and guesses;
  strategy lists show six entries initially.
- Question audit uses six summary columns on desktop and equivalent cards on
  phones. Details preserve complete questions, explanations, context, identifiers,
  and invalidation actions. Filters and pagination do not present old rows as new
  results while a query is pending or has failed.
- Live feed supports paused, 10-second, and 30-second refresh. Automatic refresh
  waits for completion before scheduling another request. Failed refreshes retain
  an explicitly stale snapshot without changing the last-success timestamp;
  switching modes clears the old snapshot.
- Reports and template divergences retain review/reopen and QA handoffs. Question
  testing uses current data/models, not a historical replay, and does not consume
  attempts or change player progress. It offers the nine API-supported test modes.
- Facts are selected by entity name and writes use the returned SQLite entity ID,
  not the unrelated PostgreSQL selector ID. Saves, list additions, and deletions
  take effect immediately; pending writes disable editing and failures remain visible.
- Friend-duel agreements are comparisons, not verified truth. Cache counters are
  scoped to one backend process and describe question plans, not target answers.

Admin interface copy is English. Recorded player text, fact relation names, and
technical identifiers retain their original values.

## General Suggestion Box

`/contact` hosts the General Suggestion Box for guests and signed-in players.
Choose general feedback, a bug report, a feature request, or a data correction;
name and email are optional. Submissions are stored through `POST /suggestions`.
The form confirms success only after the backend returns `201`, prevents repeat
submits while pending, and preserves the draft on failure. Public copy is English.
Direct email support remains a separate link.
Character limits count Unicode code points consistently with the backend.
Submission cooldowns show a localized message and retain the draft for retry.

In `/admin`, open **Players → Suggestions** to read the full message,
topic, submission time, guest/player identity, and any provided contact details.
The list is newest first, has 25 suggestions per page, and supports refresh and
retry. Backend authorization protects the messages and contact information;
they are not exposed in a public feed.

## Daily game question chat

`src/components/QuestionChat.tsx` renders the shared conversation for the world,
continental, US state, powiat, and voivodeship game pages. Pages provide questions
in chronological order and retain ownership of scrolling and game state.
Player questions appear on the right; replies and answer status appear on the left.
Valid explanations are not mounted until the game is over. Local Countrydle,
continental and Flagdle template explanations then include the country name and
readable stored facts. Their active API responses also omit factual explanations,
not merely hide them in the DOM. Invalid/unverified feedback remains available
immediately, with target-free guidance rather than provider facts or target-bearing
rewrites. Post-game answer reports retain their mode and question identifiers.
`QuestionInput.tsx` and `GuessInput.tsx` supply the shared forms;
`GameActionComposer.tsx` hosts the active form in the chat footer.

On desktop, the question form restores typing focus after a submission and after
mouse clicks or right-clicks on the map. Map interaction during a pending request
restores focus when the response arrives and the input is available again.
The draft and caret survive map clicks; rejected submissions retain the draft.
Map controls, keyboard navigation, guess forms, and touch interactions do not
trigger this focus restoration. Nothing is focused automatically on page load.

`FactProvenance.tsx` retains the read-only evidence renderer for completed Countrydle
and continental questions; source links accept only HTTP(S) URLs. It does not restore
the hardening facts-editor controls. Completed guest history refreshes explanations
for its own stored question IDs without replacing browser-owned progress. Active
chat and result history never mount valid factual explanations or evidence.

Returned question responses keep the loading animation visible until at least
1,000 ms after submission. Responses taking one second or longer incur no extra
display delay. HTTP/network errors retain the existing immediate error feedback.

In daily games, the top `Questions`/`Guesses` tabs choose both displayed history and
active input; no second selector appears by the composer. Phone labels are shortened
to `Ask`/`Guess`, with attempt counts. Friend-duel controls remain in their chat footer.

Player questions, including pending and rejected submissions, remain text-selectable
and each has a copy control that copies the original text. Map tooltips stay anchored
to the hovered feature instead of following the pointer. Desktop tiles refresh
during pan; phone tiles wait for pan to settle. Existing background tiles remain
visible during zoom before fresh detail appears.

Rejected questions, duplicate guesses, and submission failures appear as chat
notices with the submitted text, a reason, and a next step instead of expiring
toasts. Notices open the question chat and remain for the current in-memory game
session, including same-day state refreshes and later successful submissions.
They clear on a new puzzle, game reset, or page reload. Notices are separate from
accepted questions/guesses: they do not consume attempts or enter guest sync.
Failed submissions retain their input for editing. Network/server failures do not
claim that a submission was rejected; they advise checking history before retrying.
Warnings are attributed to Countrydle and start expanded; their title toggles the
reason and next-step details with mouse, touch, or keyboard. New warnings expose
their reason and next step as accessible alerts without making the entire
conversation a live region. Conversation ordering
treats timezone-naive API question timestamps as UTC, keeping warnings between
the questions that precede and follow them rather than grouping warnings last.

The Guess input recognizes question prefixes, including `do …`, and switches back
to Question with a chat notice rather than submitting a guess. Countrydle and
continental APIs also reject text that is not a known country, so bypassing the
client guard cannot consume an attempt. Selecting a valid country can still use
the preserved final guess.

## Daily results explorer

World, continental, US state, powiat, and voivodeship results share
`ShareResultCard.tsx`. The card owns modal scrolling; neither its dialog overlay
nor its wrapper adds a second scrollbar. Outcome, score, attempt counts, the
next-puzzle countdown, and share actions precede the geographic details.
Sharing uses native sharing when available and otherwise copies spoiler-free
result text; Copy Card always copies that text.

Location Field Notes is the initial explorer panel. Question History appears
only when both the question count and saved question list are nonzero. Tabs
support Left/Right, Home/End, and normal keyboard activation. Both panels remain
in server-rendered markup, with the inactive panel hidden from display and the
accessibility tree. Results use `ResultsQuestionHistory.tsx`, not the live-game
chat bubbles: wrapped question/answer rows start collapsed, and selecting a row
reveals its complete explanation, copy action, and report controls. Only one row
expands at a time. Notices retain chronological ordering and their full details.
Facts, neighbors, and expanded explanations use the card's sole scrollbar;
the page behind the modal is scroll-locked until dismissal. Answer reports
retain their original mode and question identifiers. Regional modes use the
returned daily Border Hop
target rather than treating a county or voivodeship as a country.

The footer retains cross-game navigation and Close and View Map, with mobile
safe-area padding. Interface labels are English.

## Mobile layout

- Daily map games use a full-width, 44px status row immediately below the app
  header, with question count, guess count, and labelled `Guide` action sharing
  equal-width sections. It remains visible with either the map or notebook open.
  Active duels use two rows to retain player counts, countdown, and secret controls.
- Daily map games and friend duels open a full-height action panel on phones,
  filling the game area below the status row. A high-contrast, 44px `Back to map`
  (`Wróć do mapy`) button collapses the notebook;
  `Ask`/`Guess` restores the corresponding history and input.
- Opening or switching histories scrolls to the newest response or guess. History
  scrolls independently above the pinned composer; manual scrolling remains
  unchanged until a new entry arrives or the selected history changes.
- The shared fullscreen shell tracks `visualViewport` through `--app-height`,
  accounting for browser chrome and reduced keyboard space. At 560px viewport
  height or less on phones, quick-question suggestions hide to leave room for the input
  and history. Expanded active duels retain their turn status and countdown;
  at reduced heights, `Back to map` moves into the status row and the redundant notebook
  heading and optional composer hint hide so the input stays visible.
- The mobile version badge uses readable text on a dark background and respects
  the bottom safe area without intercepting taps. The client version comes from
  `package.json`, including when Vite is launched directly rather than through npm.
  Desktop keeps the compact map-return icon and subdued version label.
- Phone map taps mark red; repeating a tap removes the mark. The colour picker
  is desktop-only. Zoom, reset, reference-line, clear and revealed-target controls
  form a left column with 44px touch targets. Regional maps also expose reset view;
  resetting the view preserves markings, while the eraser clears them.
- Mobile inputs use 16px text; question and answer text uses 14px. Navigation,
  autocomplete options and primary actions retain 44px touch targets. Dialogs and
  lists scroll within the available height, with safe-area padding on bottom controls.
- The phone menu fits narrow screens and restores focus to its trigger on Escape.
  Archive uses a grouped mode selector; leaderboard rows retain rank, player, and
  score without requiring horizontal scrolling.
- Desktop map panels and multi-column browsing layouts retain their existing
  breakpoint behavior. The dark palette, typography, routes, and gameplay rules are
  unchanged.

## Map interaction and loading

Daily pages load game state and entities through their mode's Zustand store, then
mount the world/continental or regional map. Friend duels supply the same controlled
maps with their own interaction state.

- `src/lib/mapData.ts` shares parsed GeoJSON and in-flight requests by URL across
  map mounts. County geometry no longer uses a timestamp cache-buster. Failed
  downloads are not cached, so an explicit retry can recover.
- `src/hooks/useMapData.ts` ignores results from unmounted/obsolete loads and hides
  old geometry when the asset URL changes. `MapLoading.tsx` preserves the caller's
  map dimensions, announces loading/failure, and offers an English retry control.
- All four maps use 60px wheel sensitivity and half-level zoom buttons. Wheel/pinch
  zoom stays fractional, without snapping on release. Phone double-tap zoom is
  disabled so quick repeat taps toggle a mark without moving the camera; desktop
  double-click zoom remains enabled.
- Tile buffers retain two rows instead of eight/twelve. Desktop pan loading uses
  a 200ms update interval; phones use idle updates. Intermediate pinch zoom levels
  are not requested, and existing tiles stay visible while moving.
- Phone zoom, reset, clear, reference-line, and revealed-target controls have
  44px hit targets; desktop controls retain their compact sizing.
- `src/hooks/useMapZoomSync.ts` keeps the active background tile level synchronized
  with the borders during zoom. Other tile levels wait until the animation ends;
  late CSS transforms finish before new detail becomes visible.
- `src/lib/mapRenderer.ts` gives each map its own Leaflet Canvas renderer. Zoom
  transforms a prepainted border bitmap rather than complex SVG strokes. A
  half-viewport buffer is refreshed during movement, before the visible camera
  reaches its edge; redraw no longer waits solely for `moveend`. Continuous
  pinch-out also rebases the bitmap before it shrinks below the viewport. The
  small Leaflet 1.9 bounds/projection/update adapter is isolated in this file.
  Same-size redraws reuse the backing bitmap and replace the context transform,
  avoiding both bitmap reallocation and accumulated retina scaling. An unchanged
  camera skips the duplicate movement-end redraw; view resets and viewport resizing
  still refresh the renderer.
- Collapsed desktop notebooks use content width instead of the expanded 28rem
  width. Phone Ask/Guess bars remain full-width.
- Stable GeoJSON style callbacks avoid redrawing borders when only the selected
  marker color or unrelated game state changes. Latest interaction props are
  published in `useLayoutEffect`, not during render; markings and reveals still
  update layer styles immediately.
- `src/lib/mapView.ts` replaces long fly-to sequences with short view transitions,
  adds reveal padding, and respects reduced motion. Navigation requested during
  Leaflet's animated zoom waits for that zoom to finish; the latest request wins.
- Regional reset controls restore their original center/zoom without clearing
  markings. Country/continental maps retain reset and reference-line controls.

Regression checks: `bun test tests/mapData.test.ts tests/mapGeometry.test.ts`.
Browser verification must also cover pan/zoom in both directions (wheel and phone
pinch), in-motion border/background alignment, painted border pixels on the newly
exposed side while a drag is still held, resize at normal/retina pixel ratios,
reset during zoom, mark/unmark, reveal,
map-asset failures, and collapsed desktop/phone layouts; unit checks alone do not
prove usability.

## Display geometry

`scripts/simplify-map-geometry.mjs` regenerates display-only GeoJSON through pinned
Mapshaper 0.7.76, without adding a runtime dependency. It jointly simplifies shared
boundaries in EPSG:3857; intervals are projected metres, not ground distances.
Always use an unsimplified source asset, never a previously generated output:

```sh
bun scripts/simplify-map-geometry.mjs /path/to/original/wojewodztwa.geojson public/wojewodztwa.geojson 200
```

The generator preserves feature IDs/properties/order, polygon parts, holes, and
winding. Wrapped/dateline features, polar rings outside Web Mercator, and existing
zero-area rings remain unchanged. Shared anchors and original zero-width boundary
spurs are restored on both sides so selectable strokes are not silently removed.

| Asset | Projected interval (m) | Vertices before → after |
| --- | ---: | ---: |
| `countries_50m.geojson` | 300 | 94,718 → 90,257 |
| `europe.geojson` | 500 | 22,640 → 21,727 |
| `asia.geojson` | 500 | 30,552 → 28,137 |
| `africa.geojson` | 500 | 12,980 → 10,448 |
| `americas.geojson` | 500 | 28,868 → 27,264 |
| `wojewodztwa.geojson` | 200 | 76,881 → 18,198 |
| `powiaty-min.geojson` | 75 | 18,931 → 18,829 |
| `us-states.geojson` | 100 | 3,539 → 3,517 |

Generation checks measured less than 2 CSS pixels of original-vertex-to-output-edge
error at each map's maximum zoom, with unchanged entity/part/hole counts and shared
entity-pair boundaries. Leaflet's runtime simplification is separate from this
generation error budget. County/state sources were already coarse, so their
reductions are deliberately small.

Voivodeship vertices decreased 76.3%, and its payload decreased from 1,368,743 to
325,437 bytes (76.2%). Six synchronous zoom changes in the same desktop browser
measured a median 38.45ms with the original asset versus 15.05ms with the generated
asset using the previous SVG renderer. This isolates geometry projection/redraw
cost, not current Canvas performance or an FPS guarantee.
Fact databases, entity names, and server answering are unchanged.

## Friend duels

Create a duel at `/friends`; invitations open `/duel/:code`.

The create/join entry backdrop is confined to the game area below the navbar.
Entry is a labelled page region, not a modal dialog; desktop navigation and
the mobile menu remain available while choosing a geography or guest name.
Geography uses a grouped native select with entity counts; the browser/device
picker is not clipped by the entry card and supports keyboard and touch selection.

- Questions and guesses have no per-match limit. Daily-mode quotas do not apply.
- Each question or guess spends one turn; turn timers and final-reply rules still apply.
- The HUD displays cumulative counts as `Q:<questions> G:<guesses>`, not used/max quotas. The active-turn composer and rules explain that both action types are unlimited.
- A final reply allows one guess or a pass, not another question.

## Result sharing icons

`src/components/ShareResultCard.tsx` uses inline SVG brand marks for WhatsApp and X,
from [Simple Icons](https://github.com/simple-icons/simple-icons) (CC0), rather than
text placeholders or font-dependent glyphs. The decorative icons inherit button
colors; accessible names remain on the share buttons. Sharing URLs are unchanged.

## Remembered login

The login page offers an unchecked-by-default **Remember me** checkbox for both
password and Google login. `POST /login` accepts the optional form field
`remember_me`; `POST /google-signin` accepts the same boolean in its JSON body.
Omitting it keeps the ordinary `ACCESS_TOKEN_EXPIRE_MINUTES` lifetime (60 minutes
by default). Google registration also keeps the ordinary lifetime.

Remembered logins use `REMEMBER_ME_EXPIRE_DAYS` (90 days by default). The HttpOnly
`access_token` cookie and signed JWT expire together. Authenticated requests
renew the selected idle window, including `/users/me` and profile updates;
activity never downgrades a remembered login to one hour. Cookies use
`SameSite=Lax`, `Path=/`, and `Secure` on HTTPS requests. TLS-terminating deployments
must pass the original HTTPS scheme through a trusted proxy.

Logout removes the cookie on this device. Browser cookie deletion, private
browsing, and inactivity beyond the selected window still require login again.
Tokens remain in HttpOnly cookies, not localStorage; the existing localStorage
entry contains only user display data. Use remembered login only on private
devices: as with existing stateless JWT authentication, logout does not revoke
copies of a token obtained elsewhere before its expiry.

## About and FAQ content

`src/pages/AboutPage.tsx` and `src/pages/FAQPage.tsx` describe the nine daily modes,
friend duels, mode-specific scoring, AI/data limitations, guest persistence and
sync, archive/profile coverage, and remembered login. Translated headings live in
`src/i18n.ts`; update those alongside the page fallbacks.

Keep these claims aligned with `server/game_logic.py`, the per-mode API routes,
authentication settings, data builders, and actual analytics/ad loading. Do not
promise error-free AI answers, local-only guest activity, or lossless sync.
Content-only updates should be checked in the browser at desktop/mobile widths,
including FAQ search, topic filters, and keyboard accordion controls.

## Contact and feedback

The `/contact` page uses `melzacki.jakub@gmail.com` for direct support and feedback submissions. Keep this address aligned with support contacts in server email templates.

## Legal document presentation

`/terms`, `/privacy-policy`, and `/cookie-policy` share
`src/components/LegalDocument.tsx`: a left-aligned serif title, update date,
readable document column, and thin section dividers matching the public pages.
The component owns section, paragraph, list, and link styling; each policy page
owns its wording, links, and update date. Presentation-only changes must preserve
those values. Cookie Policy retains the existing `PrivacySettingsButton` and
Google CMP behavior described below.

Use **Countrydle** as the project name and `https://countrydle.online` for
public-site links. Keep personal author attribution and the support address
`melzacki.jakub@gmail.com` distinct from the project branding.

The October 6, 2026 disclosure update distinguishes browser expiry from server
retention, covers guest-to-account linking, Gemini question processing and
OpenAI retrieval embeddings, and identifies persistent question-plan storage.
Daily history, participation, answer reports, suggestions and planner-cache
records have no general automatic expiry. Friend-duel cleanup remains subject
to the existing 30/90-day rules and unresolved-work exceptions. Do not describe
guest identifiers as anonymous or promise self-service account deletion.

Keep the storage inventory aligned with `server/users/utils.py`,
`server/utils/guest_session.py`, `server/friend_matches/routes.py`,
`src/stores/gameStore.ts`, `src/stores/authStore.ts` and
`src/lib/guestHistory.ts`. Login durations are configurable defaults; local
history has no automatic expiry. Legal pages remain English-language documents,
as before. Verify all three routes at desktop and mobile widths after copy edits.

These disclosures do not establish deployment compliance. The operator must
verify analytics collection/storage, provider account terms and international
transfer arrangements, operational retention/deletion procedures (including
logs and backups), and actual audience/children's-data handling. Do not add
AdinPlay recipients or cookie entries until an integration actually exists.

## Publisher delivery, editorial review and advertising

### Readable initial HTML and operational readiness

Readable initial HTML covers the homepage, help and policy pages, Explore, all
nine mode guides, the journal index, published past-day recaps, and the initial
gameplay shell for `/game`. Responses contain route-specific titles, descriptions,
production canonical URLs and structured data. Capture suppresses authentication,
guest synchronization, advertising, CMP and analytics; it omits decorative globe
interaction and states the reset time as 00:00 UTC. Browser gameplay and globe
interaction are unchanged.

The build process (`client/scripts/prepare-shells.mjs`) parses built `index.html` via
bounded comment markers (`<!-- GAME_SHELL_START -->` / `<!-- GAME_SHELL_END -->`
and head styles) to generate `game-shell.html` and `spa-shell.html`.
`game-shell.html` delivers an accessible, responsive initial shell for `/game`
containing complete gameplay rules (10 questions, 3 guesses, 195-country playable
catalog per game conventions, questions exhausted does not end game if guesses
remain), noJS banner, mode guide links, and 00:00 UTC reset notice without leaking
secret targets or user data. Nginx (`client/nginx.conf`) and the Python runtime
(`client/scripts/publisher-runtime.py`) serve `/game` via `try_files /game-shell.html =503;`
with `X-Robots-Tag: noindex, follow; Cache-Control: no-cache`. If missing, it returns
503, never falling back to an empty SPA. `spa-shell.html` contains an empty `<div id="root"></div>`
with zero game markup residue, serving private and admin routes with `X-Robots-Tag: noindex, follow`.
React 19 `createRoot` cleanly mounts over and replaces the initial static content in the `#root` container.
With JavaScript enabled, the initial game shell is replaced visually by a
loading message until React mounts; without JavaScript, the rules remain visible.
Serving and capture are separate. The serving container runs Nginx plus the
stdlib-only reader on `127.0.0.1:8765`, with the snapshot host directory mounted
read-only. It never launches Chrome or captures on production startup. The
`publisher-capture` image explicitly runs a one-shot worker, publishing a
validated immutable `release-<uuid>` and atomically switching `current`.
Artifacts must match the deployed SPA assets/build fingerprint. Unchanged route
versions reuse validated HTML; changed articles, related links and Explore
metadata are captured incrementally. An entirely unchanged capture reuses its
release UUID without launching Chrome. Failed routes have explicit manifest 503
status, not stale successful HTML or captured error pages.

The reader polls public blog and mode metadata independently. A changed version
returns 503/noindex until matching HTML arrives; a bad article affects its route
and dependent versions, not unrelated static pages. Blog metadata failure makes
blog routes unavailable; mode failure makes Explore unavailable. A failed poll
invalidates that group immediately. Even without a reported failure, successful
metadata expires after `max(2 × poll interval, poll interval + 20 seconds)`
(120 seconds with the default 60-second poll). This is not a 10-minute stale-HTML
allowance: affected routes may remain 503 until the next capture succeeds.
Previously validated homepage/help/guides remain usable during backend or worker
failure. `/healthz` reports matching artifact/mandatory static HTML and SPA-shell
readiness, not global blog/Explore freshness or capture-job success. Missing
initial mandatory static HTML returns 503, never an empty successful SPA.
An authoritative zero-post journal retains its introduction, is noindex and has
no ads. Unknown/deleted posts return 404 when authoritative metadata is available;
unavailable metadata cannot establish a deletion. Today/future recaps remain
private. Published date aliases return 308 to the canonical slug.

#### Development Compose bootstrap

`docker-compose-dev.yml` uses the same separate serving/capture targets and shared
snapshot directory: reader read-only, opt-in worker writable. From the repository
root, with the backend environment configured:

```bash
docker compose -f docker-compose-dev.yml --profile publisher-capture build backend frontend publisher-capture
docker compose -f docker-compose-dev.yml up -d backend
# Wait for the backend's public blog and Explore endpoints to be ready.
docker compose -f docker-compose-dev.yml --profile publisher-capture run --rm publisher-capture
docker compose -f docker-compose-dev.yml up -d frontend
curl --fail http://localhost:5173/healthz
curl --fail http://localhost:5173/faq
```

Both targets must share build arguments; recapture after asset/content changes.
Default startup never launches Chromium. Before a first compatible artifact,
publisher routes and health return 503. Keep the default canonical
`PUBLISHER_ORIGIN=https://countrydle.online` even when browsing locally; captured
HTML rejects loopback origins.

#### Operator setup and scheduled refresh

1. Build/publish the paired immutable GHCR images from the same commit:
   `ghcr.io/<owner>/<repo>-frontend:sha-<40-character commit>` and
   `ghcr.io/<owner>/<repo>-publisher:sha-<same commit>` (or pinned corresponding
   digests). `.github/workflows/docker-publish.yml` shares both targets' build
   arguments: `VITE_API_URL=/api`, `VITE_RYBBIT_SCRIPT_URL`,
   `VITE_RYBBIT_SITE_ID`, `VITE_GOOGLE_ADSENSE_ID`, `VITE_ADSENSE_ENABLED`
   (default `false`) and `VITE_ADSENSE_SLOTS` (default `{}`). Changing public
   build arguments requires a newly matching pair/artifact, not floating `latest`.
2. Prepare an absolute host snapshot directory and set `PUBLISHER_SNAPSHOT_DIR`
   in Compose to it (default `./publisher-snapshots`). The frontend mounts it at
   `/var/run/countrydle-publisher:ro`. Before directing traffic to a new bundle,
   prepare its first compatible artifact and a running candidate serving
   container with that directory mounted. The transport validates inside the
   running container; it cannot bootstrap against an absent container or one
   still using incompatible assets. Coordinate candidate validation, artifact
   promotion and traffic cutover explicitly. This is not an automatic frontend
   deployment or a promise of zero downtime.
3. Configure the existing `.github/workflows/publisher-refresh.yml`: it runs
   every 10 minutes and supports `workflow_dispatch`, with non-interrupting
   concurrency. Required repository variables are `PUBLISHER_CAPTURE_IMAGE`
   (immutable matching `-publisher:sha-…` or digest), `PUBLISHER_BACKEND_URL`
   (real public HTTPS API base), `PUBLISHER_ORIGIN` (public HTTPS origin without
   a path), `PUBLISHER_REMOTE_DIR` (the absolute host directory from step 2),
   `PUBLISHER_CONTAINER_ENGINE` (`docker` or explicitly `podman`) and
   `PUBLISHER_FRONTEND_CONTAINER` (actual running serving container name/ID).
   Optional `PUBLISHER_SSH_PORT` defaults to `22`. The workflow requires
   `contents: read` and `packages: read`; its `GITHUB_TOKEN` must be able to pull
   the chosen GHCR package. Configure build workflow variables separately.
4. Supply secrets `PUBLISHER_SSH_HOST`, `PUBLISHER_SSH_USER`,
   `PUBLISHER_SSH_KEY` and `PUBLISHER_SSH_KNOWN_HOSTS`. Verify the host key
   independently and provide the matching known-hosts entry, including the port
   form if nonstandard; strict host verification is never disabled. The SSH
   account needs host Python 3/rsync, write/traverse access to the snapshot
   directory, and permission to inspect/exec the selected Docker/Podman
   container. Directories must be traversable and HTML/manifests readable by
   the serving user (transport uses directories 0755/files 0644).

The runner pulls the capture image, restores a cache isolated by immutable
image/API/origin, captures and validates, then uses
`client/scripts/publish-snapshots.sh` for SSH/rsync staging. The serving image's
validator is executed in the running container with `--assets-dir
/usr/share/nginx/html` before atomic promotion, including same-artifact retries.
Interrupted uploads or incompatible bundles must not replace `current`.
The runner cache retains current plus two validated archives. Remote retirement
retains current plus two compatible archives, prioritizing the previous release,
and additionally preserves any release held by a live reader's shared manifest
lease. This grace is lease-based, not a fixed time: exit or switching releases
releases the lease, and a subsequent promotion can retire the archive.

| Runtime setting | Default | Purpose |
|---|---|---|
| `PUBLISHER_BACKEND_URL` | `http://backend:8080` | Public API base reachable from the serving container; workflow uses the external HTTPS base |
| `PUBLISHER_ORIGIN` | `https://countrydle.online` | Canonical production origin |
| `PUBLISHER_POLL_SECONDS` | `60` | Reader metadata poll interval, allowed 5–3600 seconds |
| `PUBLISHER_CAPTURE_TIMEOUT` | `45` | Capture-only per-route timeout, allowed 5–300 seconds |

Both Compose configurations keep local capture behind the explicit
`publisher-capture` profile; normal production startup does not enable it.
`npm run publisher:build` is also an explicit standalone capture command, not
an implicit dependency of `npm run build`. Scheduled off-host refresh is the
normal operational path, not manual-only refresh. The entrypoint supervises
Nginx and the reader: loss of either terminates the container. It derives Nginx
resolver addresses from actual `/etc/resolv.conf`, validating IPv4/IPv6 entries
rather than hardcoding Docker's `127.0.0.11` or Podman's address.
The supervisor handles the Nginx base image's default `SIGQUIT`, plus TERM/INT.
It first gracefully stops Nginx, keeping the reader alive until active responses
finish, then stops the reader. Allow sufficient container stop grace for those
requests; exhausted grace can still force termination. Image-publishing CI runs
a native held-response shutdown check against the exact serving image digest.
`/sitemap.xml` comes from FastAPI through Nginx/Vite; `robots.txt` advertises it.

### Editorial workflow

Apply the normal startup migrations before serving the new API. Existing recaps
start unreviewed; source links are not fabricated and historical articles are not
automatically approved. An authenticated administrator opens Blogs, edits the
text/facts/deduction/real source links, and saves. Every edit, regeneration and
explicit revocation clears reviewer attribution and advertising eligibility.
Review requires a substantive sourced past-day article and deliberate
confirmation after personally checking the claims. These are internal safety
checks, not a claimed Google word-count threshold or approval.
There is no automated bulk-fix or mass regeneration of production articles:
each article requires deliberate administrative review and verification before
becoming publicly visible or advertising-eligible.

The server records the signed-in reviewer's public username and UTC review time.
Both PATCH saves and reviews require `expected_updated_at`: send the exact raw
stored `updated_at` string, including microseconds, not a display-formatted date.
Stale versions return 409 without mutation. Save conflicts retain all draft
fields; explicitly reload (cancelling preserves the draft), inspect the latest
article and deliberately reapply corrections before saving or reviewing.
Regeneration uses compare-and-swap against the original version and atomically
clears review fields even when originally null; a concurrent review/change
cannot be silently overwritten. Slow provider generation holds no database
connection. Every successful content change needs a fresh deliberate review.

Malformed nested facts/quizzes, non-finite browser numbers, unsafe source URLs
and URLs exceeding the normalized limit are rejected before mutation. Incomplete
historical or display-identical quiz answers show an honest unavailable/repair
notice while preserving factual article text and raw editable JSON for admin
repair; no answers or distractors are fabricated. Unknown historical `created_at`
stays null and omits `datePublished` from metadata rather than inventing a date.
Real `updated_at` remains available in metadata and the admin workflow.
Quiz nonblank validation uses the client's display-whitespace set: U+FEFF-only
fields cannot be saved or approved from historical storage. Heading annotations
retain their whole qualified section, including repeated facts; ordinary
unannotated duplicate claims are still removed. Generated fallback drafts
avoid geographic contradictions (such as asserting coastal access along landlocked
territory). Dynamic deductive analysis retains unknown and unrecorded relations
across all filtering criteria rather than silently discarding them; identical
candidates stay ambiguous without forced unique=1 claims.
Public recaps display recorded source links, article Markdown, editorial notes,
AI assistance and actual review attribution. Publication requires both reviewer
attribution and a review timestamp for a past UTC puzzle date; draft records
remain available only through authenticated admin endpoints and preview.

### Explicit inventory and consent

`index.html` retains the publisher ownership meta tag, not an unconditional
AdSense SDK. `public/ads.txt` must match the deployed account. Advertising is
disabled by default and requires all of:

- `VITE_ADSENSE_ENABLED=true` at image/build time.
- `VITE_GOOGLE_ADSENSE_ID` matching the verified publisher
  `ca-pub-3937273134876300`.
- `VITE_ADSENSE_SLOTS`: a JSON object mapping placement names to actual
  account-generated, nonzero ten-digit slot IDs supplied as strings. Available
  names: `about-page-footer`, `how-it-works-footer`, `mode-guide-footer`,
  `explore-hub-footer`, `blog-list-footer`, `countrydle-blog-post-footer`.
  Missing, malformed or unconfigured inventory does not authorize serving.
- A substantive eligible public page and determinate permission from Google's
  Funding Choices / Privacy & messaging service.

Eligible screens are curated public help/guides and loaded substantive Explore
or reviewed journal content. Games, game results/share controls, authentication,
admin/private pages, legal/contact pages, unknown routes, loading/error/empty
screens and unreviewed articles do not load the ad SDK. The journal list cannot
authorize advertising until its loaded content satisfies editorial eligibility.
When an advertising runtime has loaded, route changes and revocation cross a
fresh-document boundary so Google Auto ads cannot linger on an excluded screen.
Check account-level Auto ads formats and placement exclusions before enabling.

Unknown, rejected or unavailable consent does not authorize ad requests.
EEA permission requires a loaded supported TCF state and affirmative Google
vendor/purpose consent; a determinate non-GDPR state is handled separately.
CMP readiness registers the single consent listener independently of a request's
ten-second timeout. Legitimate late readiness recovers automatically without
manual retry or reopening the expired privacy dialog. Readiness failures clear
on recovery; an actual dialog failure remains visible. Failed loading can be
retried, and revocation removes serving permission. Privacy settings are in the
footer, navigation and Cookie Policy; unavailable provider state reports that
no choices were changed.
Old `cookie-consent` localStorage values are not consent. Optional Rybbit remains
configured for future use, starts only after an explicit non-GDPR determination,
and is suppressed during publisher capture. Its availability does not gate Google
Analytics. Verify its collection, retention and legal basis before expanding use.

**Account prerequisite:** In AdSense → Privacy & messaging → European
regulations, configure and publish the message for `countrydle.online`, with
`https://countrydle.online/privacy-policy`, required consent/refusal choices and
languages. Verify a fresh EEA visit, acceptance, refusal, reopening and
revocation with the real account. Google's documented preview URL
`https://countrydle.online/?fc=alwaysshow&fctype=gdpr` requires a published
message. Repository code does not publish a CMP message, validate account
eligibility, submit review or guarantee approval. The private rejection details,
real inventory and account settings must be checked by the operator.

Operational checks required before requesting review:
1. Google Search Console: Verify URL Inspection and index coverage for `/game`,
   `/explore`, mode guides, and reviewed journal articles; verify no unexpected 404/503 crawl errors.
2. Google AdSense Policy Center & Crawlers: Inspect server access logs for Mediapartners-Google
   and Googlebot to ensure 200 responses on substantive public articles, verify no crawler
   blocks in WAF/reverse proxy, and ensure `https://countrydle.online/ads.txt` is served
   with authorized publisher ID `ca-pub-3937273134876300`.
3. CMP Consent & Message: Verify live European regulations message behavior (acceptance, refusal,
   and revocation via footer Privacy settings) from a verified EEA IP.
4. Telemetry and Analytics: Real production traffic, Google Search Console data, AdSense crawler /
   WAF logs, and analytics dashboards are not accessible in the local repository environment.
   Do not fabricate claims of nonexistent traffic growth or phantom log verification. Account
   owners must inspect live Google Search Console, Google AdSense Policy Center, and server access
   logs directly.

### Verification evidence and remaining limits

The initial integration's offline backend run passed **11,363 tests**, with
165 skipped and eight credential-dependent live Gemini cases deselected
(195.95 seconds). Focused PostgreSQL generation/editorial suites passed 108
tests, including single-slot pools, simultaneous generation, review-clearing
CAS and 409 conflicts. Frontend tests passed 138 cases, including 19 real
React/happyDOM consent cases; publisher tests passed 42. Focused changed-file
lint passed apart from 36 existing `api.ts` `any` errors outside the blog
contract. Node 20 paired serving/capture image builds and Node 22 host production
compilation passed. These are local checks, not evidence of GitHub Action runs.
Full-repository lint still reports 80 errors and 14 warnings in inherited code;
it is not a fully green repository-wide lint gate.

The content-quality and AdSense remediation suite verified the following durable behaviors:
1. **Deterministic Backend Regressions (`pytest server/tests/test_recap_deduction.py server/tests/test_blog.py`)**:
   - 195-playable country eligibility (excluding non-playable catalog entries).
   - Monotonic candidate funnel narrowing using present catalog relations from `country_facts.sqlite`.
   - Caspian Sea categorized as inland endorheic water rather than marine open sea.
   - Retention of unknown/unrecorded relations (continents, subregions, marine status, borders)
     at every filter step rather than silently dropping candidate countries.
   - Wrong-guess comparison generation with shared traits, distinctions, and attribute tables.
   - Explicit error propagation on malformed catalog schemas without silent suppression.
   - Date privacy boundaries: current/future preview suppresses deduction analysis; past-day recaps expose it.
2. **Client Components & Shell Isolation (`bun test client/tests/blogDeductionRecap.test.tsx client/tests/gameCrawlAccessibility.test.ts client/tests/blogArticlePreview.test.tsx`)**:
   - Single canonical narrative: stored editorial Markdown renders without intro duplication
     (when Markdown body is present, hero renders no separate summary or subtitle lead, yielding
     a visible sentence count of 1 for Namibia-shaped data; summary/subtitle acts as hero lead fallback
     only when body Markdown is empty).
   - Neutral "Country context" curiosities heading replacing the hardcoded two-curiosity title.
   - Match log provenance: "Recorded in-game questions (all players)" and "Recorded in-game questions
     (winning runs)" with explicit disclaimer and `Game log: YES/NO` badges.
   - Bounded shell extraction: `client/scripts/prepare-shells.mjs` cleanly partitions built output
     into `game-shell.html` (accessible initial shell with complete rules: 10 questions, 3 guesses,
     195-country playable catalog, questions exhausted does not end game if guesses remain, noJS banner,
     mode guide links, 00:00 UTC reset) and `spa-shell.html` (bare `<div id="root"></div>`, zero leaked
     game markup or shell tags).
   - Crawler readiness: `robots.txt` and `index.html` robot access declarations for `Mediapartners-Google`
     and `Googlebot`.
3. **Isolated Runtime & Browser Scenario Verification**:
   - Real isolated recap API (`GET /blog/{slug}`) → `BlogPostPage` rendered in real browser viewports
     at desktop (1280×800) and mobile (375×667).
   - Observed one canonical editorial narrative; no separate lead when body exists, curiosity count, gameplay log badges, candidate funnel
     narrowing, target vs common wrong-guess comparison table, and read-only `RecapComparisonMap`
     annotating target and matched common misguesses with reference locations, tooltips built with DOM
     `textContent`, legend, fit-to-selected geometry, visible error/retry state on map loading failures,
     absent target warning, keying by article slug to prevent stale tooltips across navigation, and Esri
     tile attribution, without game-store mutation.
   - Initial game shell GET `/game` returning `game-shell.html`: verified truthful rules (10 questions,
     3 guesses, 195-country playable catalog, questions exhausted does not end game), noJS banner,
     mode guide links, 00:00 UTC reset, zero secret targets or user data, and React 19 `createRoot`
     cleanly mounting over and replacing `#root`.
   - Advertising exclusion: verified zero ad units or ad SDK tags on `/game` and private/admin routes.
   - Educational content corrections verified: `ExplorePage.tsx` Powiatdle 66/314 split (yes eliminates
     314 = 82.6%; no eliminates 66 = 17.4%), removed unsupported global landmass fractions/averages;
     `ModeGuidePage.tsx` Asia 8,000m peaks (Himalayas and Karakoram), Africa coastal access (separates
     16 inland nations from 38 coastal states), Brazil borders (9 of 11 South American sovereign nations
     plus France via French Guiana), and US Statedle river boundaries (divide, not bisect).
   - ExplorePage and mode guides (including continental modes, US Statedle, and Powiatdle) browsed
     at 1280×800 desktop and 375×667 mobile with zero horizontal overflow or runtime console errors.

### Operational limitations and required deployment steps

- **Local Fixtures Only**: Synthetic local telemetry fixtures were used for the local smoke test and
  are never represented as production evidence or real player traffic.
- **AdSense & CMP Mocking**: Disposable CMP/SDK fixtures make no real Google network calls or ad impressions.
- **Unavailable Production Data**: Real production traffic, Google Search Console data, AdSense crawler /
  WAF access logs, and live analytics dashboards are not accessible in the local repository environment.
  No claims of nonexistent traffic growth or phantom log verification are made.
- **Deployment Prerequisites**: Live Google credentials, Google account CMP approval, and human editorial
  review cannot be validated locally. Deploy, manual editorial review of historical articles, and AdSense
  account setup are still required before launch.
No push, merge or deployment authorization is implied. Operators must configure
the workflow and host prerequisites, curate historical recaps and inspect the
real production surface before requesting review; repository checks cannot
guarantee approval.

# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## Player profiles

`/profile/:username` shows daily-game statistics for Countrydle, Flagdle,
Europe, Asia, Africa, the Americas, Powiatdle, US States, and Województwa.
The selector groups them as World, Continents, and Regional, with casual
friend matches under Just for fun. Daily games played counts actual activity;
win rate is wins divided by completed games, average points uses completed
games, average winning guesses uses successful games, and streaks follow
consecutive puzzle dates. Recent history is supplied newest first by the API,
which also keeps unreleased target names concealed for public visitors.

Friend matches show finished casual match counts, outcomes, win rate, and
recent history. They have no points and do not affect public leaderboard
rankings. Nickname editing, the server's change restriction, URL replacement,
and separate missing-player and retryable-error states remain supported.
Profile labels live under `profile` in `src/i18n.ts`.


## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```
