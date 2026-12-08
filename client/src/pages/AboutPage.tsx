import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import AdSenseUnit from '../components/AdSenseUnit';

export default function AboutPage() {
  const { t } = useTranslation();

  return (
    <div className="mx-auto max-w-5xl bg-app-canvas pb-8 text-app-text">
      <header className="border-b border-app-border pb-8 md:pb-10">
        <p className="mb-4 font-mono text-xs text-app-accent">
          {t('about.badge', 'Educational Geography Platform')}
        </p>
        <h1 className="font-serif text-4xl leading-tight tracking-tight text-app-text sm:text-5xl">
          {t('about.title', 'About Countrydle')}
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-app-text-secondary">
          {t('about.subtitle', 'Making geographical discovery engaging, educational, and accessible through daily deductive puzzles.')}
        </p>
      </header>

      <section aria-labelledby="about-mission" className="grid gap-5 border-b border-app-border py-8 md:grid-cols-[1fr_2fr] md:gap-12 md:py-10">
        <h2 id="about-mission" className="text-xl font-semibold text-app-text">{t('about.missionTitle', 'Our Mission')}</h2>
        <div className="space-y-4 text-base leading-7">
          <p>Countrydle was created by developer and geography enthusiast <strong className="font-semibold text-app-text">Jakub Melzacki</strong> to transform geographic learning from static memorization into dynamic, hypothesis-driven deduction.</p>
          <p>Inspired by the simplicity of <em>Wordle</em> and the strategic depth of <em>20 Questions</em>, Countrydle challenges players to ask smart yes/no questions about hemispheres, borders, coastlines, and demographics to deduce mystery locations across the globe.</p>
        </div>
      </section>

      <section aria-labelledby="about-learning" className="grid gap-5 border-b border-app-border py-8 md:grid-cols-[1fr_2fr] md:gap-12 md:py-10">
        <h2 id="about-learning" className="text-xl font-semibold text-app-text">{t('about.pedagogyTitle', 'Educational & Deductive Play')}</h2>
        <div className="space-y-4 text-base leading-7">
          <p>Every daily challenge exercises spatial reasoning, deductive logic, and global awareness. Rather than relying on simple multiple-choice quizzes, players build their own elimination strategies.</p>
          <p>Whether played by classrooms learning world geography or puzzle fans testing their knowledge over morning coffee, our goal is to foster genuine curiosity about world cultures, borders, and administrative structures.</p>
        </div>
      </section>

      <section aria-labelledby="about-modes" className="grid gap-5 border-b border-app-border py-8 md:grid-cols-[1fr_2fr] md:gap-12 md:py-10">
        <div>
          <h2 id="about-modes" className="text-xl font-semibold text-app-text">{t('about.modesTitle', 'Daily Modes, Quizzes & Friend Duels')}</h2>
          <p className="mt-3 text-sm leading-6 text-app-text-muted">Daily puzzles span world countries, flags, continents, and regional maps, alongside visual heraldry quizzes, map click challenges, border chains, and live friend duels.</p>
        </div>
        <div className="divide-y divide-app-border">
          <div className="pb-5">
            <h3 className="mb-2 font-semibold text-app-text">World Countries (Countrydle)</h3>
            <p className="text-base leading-7">Find the daily target among 195 playable countries worldwide. You have 10 questions and 3 guesses to narrow it down using facts such as borders, capitals, languages, coastlines, and flag designs.</p>
          </div>
          <div className="py-5">
            <h3 className="mb-2 font-semibold text-app-text">Four Continental Modes</h3>
            <p className="text-base leading-7">Europedle, Asiadle, Africadle, and Americadle focus on Europe, Asia, Africa, and the Americas respectively. Each has its own daily target, with 8 questions and 3 guesses.</p>
          </div>
          <div className="py-5">
            <h3 className="mb-2 font-semibold text-app-text">Flagdle &amp; Flag Shades</h3>
            <p className="text-base leading-7">In Flagdle, identify a country from its partially revealed flag within 12 guesses, with optional yes/no helper questions. Flag Shades removes color completely, challenging you to recognize a national flag from grayscale luminance and proportions alone (unlocking a single color hint after 3 guesses).</p>
          </div>
          <div className="py-5">
            <h3 className="mb-2 font-semibold text-app-text">United States (US Statedle)</h3>
            <p className="text-base leading-7">Explore all 50 US states with 8 questions and 3 guesses. Clues can involve regions, neighboring states, water access, and statehood history.</p>
          </div>
          <div className="py-5">
            <h3 className="mb-2 font-semibold text-app-text">Polish Voivodeships (Województwodle)</h3>
            <p className="text-base leading-7">Find one of Poland&apos;s 16 voivodeships with 5 questions and 2 guesses. Investigate regional geography, internal and international borders, and Baltic coastline access.</p>
          </div>
          <div className="py-5">
            <h3 className="mb-2 font-semibold text-app-text">Polish Counties (Powiatdle)</h3>
            <p className="text-base leading-7">A local challenge covering 380 Polish counties, with 15 questions and 3 guesses. Clues include vehicle registration codes, city-county status, roads, and rivers.</p>
          </div>
          <div className="py-5">
            <h3 className="mb-2 font-semibold text-app-text">Heraldry, Regional Flags &amp; Visual Grid Quizzes</h3>
            <p className="text-base leading-7">Deduce Polish counties and regional entities from verified coats of arms and flags in daily 8-guess challenges with distance feedback, or test your memory across full JetPunk-style visual grid quizzes.</p>
          </div>
          <div className="py-5">
            <h3 className="mb-2 font-semibold text-app-text">Map Quizzes &amp; Border Hop</h3>
            <p className="text-base leading-7">Locate named Polish counties (daily 10-target challenge) or US states directly on the interactive map, or build a continuous border-to-border chain across countries, Polish counties, or US states in Border Hop.</p>
          </div>
          <div className="pt-5">
            <h3 className="mb-2 font-semibold text-app-text">Play with a Friend</h3>
            <p className="text-base leading-7">Each player chooses a secret location, then takes turns asking questions or guessing. Players answer each other&apos;s questions. There is no total question or guess limit, but each action spends a turn; timers and the final-reply rule still apply.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="about-scoring" className="grid gap-5 border-b border-app-border py-8 md:grid-cols-[1fr_2fr] md:gap-12 md:py-10">
        <div>
          <h2 id="about-scoring" className="text-xl font-semibold text-app-text">{t('about.scoringTitle', 'Dynamic Competitive Scoring')}</h2>
          <p className="mt-3 text-sm leading-6 text-app-text-muted">{t('about.scoringSubtitle', 'Reward skill, speed, and daily consistency')}</p>
        </div>
        <div>
          <p className="mb-6 text-base leading-7">Account scores in Countrydle, the continental modes, US Statedle, Województwodle, and Powiatdle use five components for a successful solve. Guest scores are previews; streak bonuses are calculated from saved account results.</p>
          <dl className="divide-y divide-app-border border-y border-app-border">
            <div className="py-4">
              <dt className="font-medium text-app-text">1. Base Win Floor (+500 pts)</dt>
              <dd className="mt-1 text-sm leading-6 text-app-text-secondary">The starting score for a successful daily solve. Unsolved puzzles earn no win points.</dd>
            </div>
            <div className="py-4">
              <dt className="font-medium text-app-text">2. Question Efficiency (Up to +1,500 pts)</dt>
              <dd className="mt-1 text-sm leading-6 text-app-text-secondary">A nonlinear curve rewards solving with fewer questions.</dd>
            </div>
            <div className="py-4">
              <dt className="font-medium text-app-text">3. Guess Precision (Up to +500 pts)</dt>
              <dd className="mt-1 text-sm leading-6 text-app-text-secondary">+500 pts for a 1st-try guess win, scaled down on subsequent attempts.</dd>
            </div>
            <div className="py-4">
              <dt className="font-medium text-app-text">4. Speed Bonus (Up to +300 pts)</dt>
              <dd className="mt-1 text-sm leading-6 text-app-text-secondary">Decreases by one point per elapsed second, reaching zero after 5 minutes. Speed contributes to the score rather than acting as a separate leaderboard tie-break.</dd>
            </div>
            <div className="py-4">
              <dt className="font-medium text-app-text">5. Daily Streak Bonus (Up to +500 pts)</dt>
              <dd className="mt-1 text-sm leading-6 text-app-text-secondary">+50 pts per consecutive day solved in the same mode, capped at +500 pts.</dd>
            </div>
            <div className="py-4">
              <dt className="font-medium text-app-text">Category Bonuses</dt>
              <dd className="mt-1 text-sm leading-6 text-app-text-secondary">+500 pts difficulty bonus for Powiaty (380 counties); +200 pts for US States.</dd>
            </div>
          </dl>
          <p className="mt-5 text-base leading-7">These components total up to 3,300 points before the category bonuses: up to 3,800 for Powiatdle and 3,500 for US Statedle.</p>
          <p className="mt-4 text-base leading-7"><strong className="font-semibold text-app-text">Flagdle is scored separately:</strong> +500 for a win, a guess bonus ranging from +1,500 on the first guess to +50 on the twelfth, a speed bonus of up to +300 that decays over 3 minutes, and a streak bonus of up to +500. It has no question-efficiency component.</p>
          <p className="mt-4 text-base leading-7">Daily leaderboards are separate by mode, with monthly points and all-time average rankings. Rankings use points or average score, then wins; friend duels are separate from these daily-game scores.</p>
        </div>
      </section>

      <section aria-labelledby="about-data" className="grid gap-5 border-b border-app-border py-8 md:grid-cols-[1fr_2fr] md:gap-12 md:py-10">
        <div>
          <h2 id="about-data" className="text-xl font-semibold text-app-text">{t('about.dataTitle', 'Data Sources & Answer Limitations')}</h2>
          <p className="mt-3 text-sm leading-6 text-app-text-muted">{t('about.dataSubtitle', 'Local facts, AI interpretation, and transparent limitations')}</p>
        </div>
        <div className="space-y-5 text-base leading-7">
          <p>Supported question templates can create evaluation plans without an AI planner. Other wording uses cached interpretations or AI planning. When a question maps to supported facts, the game evaluates the plan against local fact tables. Other questions may use an AI fallback with retrieved article text or general knowledge. Interpretations and answers can be wrong, incomplete, or outdated; neither local data nor AI guarantees factual accuracy. Friend duels are distinct: players answer each other&apos;s questions.</p>
          <ul className="list-disc space-y-3 pl-5 marker:text-app-accent">
            <li><strong className="font-semibold text-app-text">Country facts</strong>: REST Countries data, CIA World Factbook profiles distributed through the factbook.json project, and curated additions.</li>
            <li><strong className="font-semibold text-app-text">US and Polish regional facts</strong>: Local article text and infoboxes, geographic classification tables, static lists, and manual corrections. These are not exclusively direct official-statistics feeds.</li>
            <li><strong className="font-semibold text-app-text">AI-assisted extraction</strong>: Some facts, including selected rivers and water-access relationships, are extracted from Wikipedia article text using AI.</li>
            <li><strong className="font-semibold text-app-text">Maps and globe</strong>: Bundled boundary files and Natural Earth-derived globe data are separate from the tables used to answer questions.</li>
          </ul>
          <div>
            <h3 className="font-semibold text-app-text">Artwork source records (JSON)</h3>
            <p className="mt-2">These catalogs contain per-image author, source, licence, modification, context and component credit records where recorded. They include quiz answers and do not cover all artwork.</p>
            <ul className="mt-2 list-disc pl-5 marker:text-app-accent">
              <li><a className="text-app-accent underline underline-offset-4" href="/api/powiatdle/flags/catalog">Polish county flags</a></li>
              <li><a className="text-app-accent underline underline-offset-4" href="/api/regional-symbols/voivodeships/coat/catalog">Polish voivodeship coats of arms</a></li>
              <li><a className="text-app-accent underline underline-offset-4" href="/api/regional-symbols/voivodeships/flag/catalog">Polish voivodeship flags</a></li>
              <li><a className="text-app-accent underline underline-offset-4" href="/api/regional-symbols/london_boroughs/coat/catalog">London borough coats of arms</a></li>
              <li><a className="text-app-accent underline underline-offset-4" href="/api/regional-symbols/england_counties/coat/catalog">English ceremonial county coats of arms</a></li>
              <li><a className="text-app-accent underline underline-offset-4" href="/api/regional-symbols/england_counties/flag/catalog">English ceremonial county flags</a></li>
            </ul>
          </div>
          <p>The playable-country catalog is a game convention, not a list of only UN member states or a judgment about diplomatic recognition. Kosovo is included; Israel is currently excluded from playable targets and guesses while its geography facts remain available. Continental pools use stored physical-continent associations and additional eligibility rules. Map boundaries, factual relationships and playable candidates are separate.</p>
          <p>See the <Link to="/explore/modes/countrydle" className="text-app-accent underline underline-offset-4">mode guides and worked examples</Link> for country, water-access and continental conventions, or read <Link to="/how-it-works" className="text-app-accent underline underline-offset-4">how the hybrid answer engine works</Link>. To request a correction, <Link to="/contact" className="text-app-accent underline underline-offset-4">contact us</Link> with the mode, date, exact question, answer, explanation and supporting source. Avoid posting today&apos;s hidden target publicly.</p>
        </div>
      </section>

      <section aria-labelledby="about-editorial" className="grid gap-5 border-b border-app-border py-8 md:grid-cols-[1fr_2fr] md:gap-12 md:py-10">
        <div>
          <h2 id="about-editorial" className="text-xl font-semibold text-app-text">Editorial &amp; Content Standards</h2>
          <p className="mt-3 text-sm leading-6 text-app-text-muted">Long-form human guides vs. automated post-game match recaps</p>
        </div>
        <div className="space-y-4 text-base leading-7">
          <p>Countrydle separates long-form editorial articles from automated daily match recaps. Our <Link to="/guides" className="text-app-accent underline underline-offset-4">Geography &amp; Deduction Guides</Link> are authored, fact-checked against our underlying SQLite datasets and official external registries (CIA World Factbook, US Census Bureau, Polish TERYT/GUS, and heraldic records), and maintained as permanent reference essays.</p>
          <p>Past-day puzzle recaps in the journal summarize logged community questions, solve rates, and catalog traits from completed rounds. Unreviewed or template-assembled recaps are kept excluded from search engine sitemaps and marked <code className="font-mono text-sm">noindex</code> so search visitors and readers only encounter substantive, reviewed geography writing.</p>
        </div>
      </section>

      <section aria-labelledby="about-privacy" className="grid gap-5 py-8 md:grid-cols-[1fr_2fr] md:gap-12 md:py-10">
        <h2 id="about-privacy" className="text-xl font-semibold text-app-text">{t('about.privacyTitle', 'Player Privacy & Open Access')}</h2>
        <div>
          <p className="text-base leading-7">No account is required to play. For daily games, guest progress is stored in your browser; clearing site data or changing devices can make that progress unavailable. Accepted guest gameplay activity is also recorded server-side using a short-lived pseudonymous browser identifier.</p>
          <p className="mt-4 text-base leading-7">Advertising is limited to eligible publisher pages when enabled and when the configured consent service permits it; gameplay, results, account and contact screens are excluded. Analytics such as Rybbit may be enabled by deployment settings. See the <Link to="/privacy-policy" className="text-app-accent underline underline-offset-4 hover:text-app-accent-hover">Privacy Policy</Link> and <Link to="/cookie-policy" className="text-app-accent underline underline-offset-4 hover:text-app-accent-hover">Cookie Policy</Link> for details about data, cookies and privacy controls.</p>
          <p className="mt-5 text-sm text-app-text-muted">Built for the global geography community</p>
        </div>
      </section>

      <AdSenseUnit slot="about-page-footer" className="max-w-2xl mx-auto pt-6" />
    </div>
  );
}
