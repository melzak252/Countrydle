export interface GuideTable {
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface GuideSection {
  id: string;
  heading: string;
  paragraphs: string[];
  callout?: string;
  table?: GuideTable;
}

export interface GuideSource {
  label: string;
  url: string;
}

export interface EditorialGuide {
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  category: 'Strategy' | 'Physical Geography' | 'Regional Atlases' | 'Vexillology' | 'Engineering';
  publishedDate: string;
  updatedDate: string;
  readingTimeMinutes: number;
  author: string;
  summary: string;
  sections: GuideSection[];
  relatedModes: { label: string; guidePath: string; playPath: string }[];
  sources: GuideSource[];
}

export const EDITORIAL_GUIDES: EditorialGuide[] = [
  {
    slug: 'optimal-binary-split-world-geography',
    title: 'Information Theory in World Geography: Partitioning 195 Countries in 10 Yes/No Questions',
    subtitle: 'Why balanced binary splits beat lucky guesses—and how uneven geographical buckets skew real games.',
    description:
      'Apply binary search and Shannon entropy to Countrydle’s 195-country catalog. Learn which yes/no questions actually halve the board, when hemisphere splits mislead, and how to conserve turns.',
    category: 'Strategy',
    publishedDate: '2026-12-08',
    updatedDate: '2026-12-08',
    readingTimeMinutes: 7,
    author: 'Jakub Melzacki',
    summary:
      'A quantitative look at question budgets in 20-Questions geography: why 10 binary bits theoretically cover 1,024 outcomes, why real-world continents are lopsided, and which follow-up splits cut candidate pools fastest.',
    sections: [
      {
        id: 'why-ten-questions-should-be-enough',
        heading: '1. The Mathematics of 10 Yes/No Questions',
        paragraphs: [
          'In pure information theory, a single yes/no answer delivers at most one bit of information—and it only achieves that full bit when the "yes" and "no" sets are equal in size. Across 10 questions, an idealized binary search can distinguish 2^10 = 1,024 distinct items. Because Countrydle’s playable catalog holds 195 countries, log2(195) is roughly 7.61 bits. In theory, eight perfectly balanced splits would pinpoint any sovereign state on Earth with two questions to spare.',
          'Real geography refuses to divide so neatly. Continents vary wildly in size: Africa accounts for 54 playable nations in Countrydle’s pool, Europe and Asia hold roughly 44 to 48 depending on transcontinental boundary rules, the Americas hold 35, and Oceania contains only 14. Worse still, countries overlap hemispheres, straddle continents, or share asymmetric border networks. Asking "Is it in Oceania?" gives a clean 14-versus-181 split, which yields only 0.39 bits of expected information instead of 1.00 bit—meaning 93% of the time you spend a question merely confirming the target is somewhere in the remaining 181 countries.',
          'Countrydle’s scoring curve rewards solving with as few questions as possible (up to +1,500 question-efficiency points on top of the 500-point win base). Maximizing expected information gain per turn—rather than fishing for one narrow region—turns desperate 10-question scrambles into controlled 5- or 6-question solves.',
        ],
        table: {
          caption: 'Expected Information Gain of Common Countrydle Opening Questions (195-Country Pool)',
          headers: ['Opening Predicate', 'Approx. Yes / No Split', 'Expected Entropy (Bits)', 'Diagnostic Assessment'],
          rows: [
            ['Northern Hemisphere vs. not', '~151 / 44', '0.77 bits', 'Decent, though heavily skewed north'],
            ['Eastern Hemisphere vs. not', '~146 / 49', '0.81 bits', 'Moderate split; watch trans-meridian states'],
            ['Europe or Asia combined', '~86 / 109', '0.99 bits', 'Near-optimal 1-bit opening partition'],
            ['Landlocked (no marine access)', '~44 / 151', '0.77 bits', 'High-leverage follow-up inside a continent'],
            ['Population over 10 million', '~88 / 107', '0.99 bits', 'Strong numerical bisector across all continents'],
            ['Is the country in Oceania?', '~14 / 181', '0.39 bits', 'Low expected gain; better tested indirectly'],
          ],
        },
      },
      {
        id: 'building-balanced-two-step-trees',
        heading: '2. Combining Compound Continents and Numeric Thresholds',
        paragraphs: [
          'The fastest way to avoid lopsided openings is to group continents into roughly half the catalog on Turn 1. Because Europe and Asia together account for nearly 45% of playable nations (and Africa plus Europe sits near 50%), asking "Is the country in Europe or Asia?" behaves almost like an ideal coin flip. Whether the answer comes back Yes or No, you eliminate roughly half the board on the spot without committing to a tiny bucket.',
          'Once a compound continent question narrows the field, population and land-area thresholds provide orthogonal cuts that ignore coastlines and political blocs. Across the globe, median country population sits close to 10 million and median land area hovers near 110,000 km². In Europe, for instance, a population threshold of 10 million cleanly separates giants like Germany, France, Poland, Spain, and Ukraine from smaller states like Austria, Portugal, Estonia, and the microstates.',
          'Maritime access works even better as a Turn 2 or Turn 3 filter inside continental pools. Around 44 sovereign states worldwide lack open marine access (including Caspian littoral states like Kazakhstan and Azerbaijan). Asking whether the country is landlocked inside Africa (16 of 54), Europe (14 of 44), or Asia (12 of 48) trims the surviving list sharply and immediately shapes which border checks to ask next.',
        ],
        callout:
          'Rule of thumb: Never spend a full turn asking about a category holding fewer than 20% of your remaining candidates unless you are one step away from guessing.',
      },
      {
        id: 'using-three-guesses-as-triangulation',
        heading: '3. Treating Your 3 Guesses as Distance Instruments',
        paragraphs: [
          'Unlike pure 20 Questions, Countrydle grants 3 guesses alongside 10 questions—and every incorrect guess returns great-circle distance in kilometres plus a directional bearing arrow toward the hidden target. Running out of questions does not end your game as long as guesses remain. That turns your first wrong guess into a potent geometric measurement tool when two or three neighbors look indistinguishable.',
          'Consider an island cluster in the Lesser Antilles or Micronesia where 5 tiny states share identical continent, ocean, and population brackets. Spending 3 more questions testing capital initial letters or driving sides wastes precious efficiency points. Instead, submitting a central candidate inside that cluster yields a precise bearing and distance vector that points straight at the remaining island on Guess 2.',
          'Finally, watch out for direct identity questions late in the round. Asking "Is it Poland?" counts as a question, and an affirmative answer resolves the game immediately—whereas asking "Is it Poland or Czechia?" still requires you to spend a guess slot once it returns Yes. Save compound identity checks for situations where you have plenty of questions left and only one guess remaining.',
        ],
      },
    ],
    relatedModes: [
      { label: 'Countrydle Mode Guide', guidePath: '/explore/modes/countrydle', playPath: '/game' },
      { label: 'Europedle Mode Guide', guidePath: '/explore/modes/europe', playPath: '/europe' },
      { label: 'Africadle Mode Guide', guidePath: '/explore/modes/africa', playPath: '/africa' },
    ],
    sources: [
      { label: 'CIA World Factbook — Country Comparisons', url: 'https://www.cia.gov/the-world-factbook/references/guide-to-country-comparisons/' },
      { label: 'UN Statistics Division — Standard Country or Area Codes (M49)', url: 'https://unstats.un.org/unsd/methodology/m49/' },
      { label: 'Shannon, C. E. — A Mathematical Theory of Communication (Entropy)', url: 'https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf' },
    ],
  },
  {
    slug: 'tricky-geography-edge-cases',
    title: 'Landlocked Seas, Transcontinental Borders & Enclaves: Geography Edge Cases That Break Intuition',
    subtitle: 'Why Kazakhstan is landlocked, why France borders Brazil, and how Australia differs from island nations.',
    description:
      'Explore the real geographical edge cases that trip up puzzle players: endorheic seas, doubly landlocked states, transcontinental bridges, overseas territories, and split islands.',
    category: 'Physical Geography',
    publishedDate: '2026-12-08',
    updatedDate: '2026-12-08',
    readingTimeMinutes: 8,
    author: 'Jakub Melzacki',
    summary:
      'Every daily geography puzzle eventually lands on a rule-bender: a landlocked country with a coastline, a European power bordering South America, or an island nation with land frontiers. Knowing these exceptions turns traps into instant solves.',
    sections: [
      {
        id: 'endorheic-seas-vs-marine-access',
        heading: '1. Endorheic Seas: Coastline Without Ocean Access',
        paragraphs: [
          'The single most common source of confusion in world geography games is the Caspian Sea. Spanning over 371,000 km², it looks like a true sea on any atlas and supports ports, navies, and coastal fisheries across five littoral states: Azerbaijan, Iran, Kazakhstan, Russia, and Turkmenistan. Yet geographers classify the Caspian as the world’s largest inland endorheic basin because it has no natural outflow to the global ocean.',
          'Because marine access requires a navigable sea route connected to the World Ocean (even via straits like Gibraltar or the Bosporus), Kazakhstan, Azerbaijan, and Turkmenistan are legally and geographically landlocked—even though Russia and Iran reach open oceans through completely separate coasts on the Baltic/Arctic/Black Seas and the Persian Gulf respectively. The same rule applies to the shrinking Aral Sea (Kazakhstan and Uzbekistan) and the Dead Sea (Jordan).',
          'In Countrydle’s structured catalog, water access and marine access are tracked separately for this exact reason. Asking "Does it border the Caspian Sea?" returns Yes for Azerbaijan, while "Is it landlocked?" also returns Yes. Treating those two facts as mutually exclusive is one of the fastest ways to accidentally eliminate Central Asian or Caucasian targets.',
        ],
        table: {
          caption: 'Key Edge Cases in Countrydle’s Geographic Classification',
          headers: ['Country', 'Common Intuition Trap', 'Actual Geographic / Catalog Rule'],
          rows: [
            ['Kazakhstan & Azerbaijan', 'Caspian Sea coast means not landlocked', 'Endorheic basin; both are classified as landlocked'],
            ['Uzbekistan & Liechtenstein', 'Normal landlocked states', 'Doubly landlocked: every neighbor is also landlocked'],
            ['France', 'Bordered only by European states', 'Borders Brazil & Suriname via French Guiana (plus Netherlands in Saint Martin)'],
            ['United Kingdom & Ireland', 'Island nations have zero land borders', 'Both are island countries that share a land border on Ireland'],
            ['Australia', 'World’s largest island', 'Classified as a continental landmass, not an island country'],
            ['Egypt', 'Transcontinental in Africa and Asia', 'Countrydle places it in Africa; Asiadle excludes it'],
          ],
        },
      },
      {
        id: 'doubly-landlocked-and-enclaves',
        heading: '2. Doubly Landlocked States and Complete Enclaves',
        paragraphs: [
          'Among the roughly 44 landlocked countries on Earth, exactly two are doubly landlocked: reaching an open sea from Uzbekistan or Liechtenstein requires crossing at least two international land borders. Liechtenstein sits wedged between landlocked Austria and landlocked Switzerland along the upper Rhine. Uzbekistan is surrounded by Afghanistan, Kazakhstan, Kyrgyzstan, Tajikistan, and Turkmenistan—not one of which opens onto the World Ocean (Kazakhstan and Turkmenistan only touch the endorheic Caspian).',
          'Complete enclaves form another tight signature. San Marino and Vatican City sit entirely inside Italy; Lesotho sits entirely inside South Africa. Any border query asking whether a hidden country shares a frontier with only one neighbor isolates that tiny cohort immediately alongside peninsula/island single-border states like Portugal (Spain), Canada (United States), Ireland (United Kingdom), Monaco (France), Qatar (Saudi Arabia), and Brunei (Malaysia).',
        ],
      },
      {
        id: 'overseas-territories-and-split-islands',
        heading: '3. Overseas Departments, Hemispheres & Split Islands',
        paragraphs: [
          'Sovereign borders do not end at continental coastlines. Under standard geopolitical mapping conventions, French Guiana is an integral overseas department of France rather than an independent country, while Gibraltar is associated with the United Kingdom and Western Sahara with Morocco. Consequently, France shares a 730-kilometre land border with Brazil—its longest international border anywhere—and spans both the Eastern and Western Hemispheres.',
          'Island status also produces unexpected border pairs. Players often assume "island nation" implies zero land neighbors, yet at least ten sovereign island states share islands with neighbors: the United Kingdom and Ireland; Haiti and the Dominican Republic on Hispaniola; Indonesia, Malaysia, and Brunei on Borneo (with Indonesia also bordering Papua New Guinea on New Guinea and East Timor on Timor); and Cyprus (which borders UK Sovereign Base Areas or the UN buffer zone depending on dataset scope). Conversely, Australia has zero land borders but is treated physically as a continent rather than an island.',
        ],
        callout:
          'When an island question returns Yes, never skip checking land borders—especially in the Caribbean, Southeast Asia, and Northwestern Europe.',
      },
    ],
    relatedModes: [
      { label: 'Asiadle Mode Guide', guidePath: '/explore/modes/asia', playPath: '/asia' },
      { label: 'Americadle Mode Guide', guidePath: '/explore/modes/americas', playPath: '/americas' },
      { label: 'Border Hop Mode', guidePath: '/explore/modes/countrydle', playPath: '/border-hop' },
    ],
    sources: [
      { label: 'Britannica — Caspian Sea Endorheic Basin', url: 'https://www.britannica.com/place/Caspian-Sea' },
      { label: 'CIA World Factbook — Landlocked & Boundary Notes', url: 'https://www.cia.gov/the-world-factbook/field/coastline/' },
      { label: 'IGN France — French Guiana Boundary Overview', url: 'https://www.ign.fr/' },
    ],
  },
  {
    slug: 'polish-powiat-heraldry-guide',
    title: 'Reading Polish Powiat Coats of Arms: Eagles, Rivers, Keys, and Regional Heraldic Traditions',
    subtitle: 'How historical provinces, city rights, and local geography show up on Poland’s 380 county emblems.',
    description:
      'A practical guide to Polish municipal and county heraldry for Countrydle’s Herby Powiatów, Powiatdle, and license-plate quizzes—from Piast eagles to maritime griffins and Silesian tools.',
    category: 'Regional Atlases',
    publishedDate: '2026-12-08',
    updatedDate: '2026-12-08',
    readingTimeMinutes: 8,
    author: 'Jakub Melzacki',
    summary:
      'Poland’s 380 counties (314 land powiats and 66 city counties) encode centuries of regional history inside their coats of arms. Recognizing half-eagles, Pomeranian griffins, and Silesian mining picks turns visual guessing into regional deduction.',
    sections: [
      {
        id: 'administrative-split-land-vs-city',
        heading: '1. Land Counties vs. Cities with County Rights',
        paragraphs: [
          'Poland’s 1999 administrative reform established 16 voivodeships (województwa) and 380 second-tier counties (powiaty). Crucially for puzzle players, those 380 units split into two distinct legal forms: 314 land counties (powiaty ziemskie) made up of surrounding rural and urban municipalities, and 66 cities with county rights (miasta na prawach powiatu), such as Kraków, Gdańsk, Wrocław, Poznań, and Łódź.',
          'Because a statutory city and its surrounding land county are legally separate entities, they carry separate coats of arms, separate vehicle registration codes, and separate targets in Powiatdle and Herby Powiatów. In visual heraldry, city counties frequently display older medieval civic emblems—fortified city walls, open gates, patron saints, or the royal crowned eagle—whereas modern land counties created in 1999 often combine a regional voivodeship charge (like a half-eagle) with local agricultural, river, or forest motifs.',
          'In Katowice’s Upper Silesian conurbation alone, Śląskie holds 19 cities with county rights—more than any other voivodeship—creating dense clusters where a wrong guess may land less than 15 kilometres from the target.',
        ],
        table: {
          caption: 'Major Regional Charges in Polish County Heraldry',
          headers: ['Heraldic Charge', 'Primary Historical Region / Voivodeships', 'Typical Visual Clues'],
          rows: [
            ['Gold Eagle on Blue (with or without crescent)', 'Upper Silesia & Opole (Śląskie, Opolskie)', 'Often paired with crossed mining picks (pyrlik i żelazko) or gears'],
            ['Black Eagle with Silver Crescent Band', 'Lower Silesia (Dolnośląskie)', 'Frequently halved vertically with red/white checkerboard or mountain waves'],
            ['Red Griffin (usually on silver/white)', 'Western Pomerania (Zachodniopomorskie)', 'Winged lion-eagle hybrid; sea ports add anchors, fish, or ship hulls'],
            ['Black Griffin or Sea Lion', 'Eastern Pomerania / Kashubia (Pomorskie)', 'Crowned black griffin on gold, or black bear/stag in coastal forests'],
            ['White Eagle & Bear / Crossed Keys', 'Greater Poland (Wielkopolskie) & Kuyavia', 'Red shield with uncrowned white eagle or black half-eagle + silver lion'],
            ['Crosses, Stars, Crescents & Crowns', 'Lesser Poland & Subcarpathia (Małopolskie, Podkarpackie)', 'Crowned white eagle on red, Leliwa star-and-crescent, or Carpathian peaks'],
          ],
        },
      },
      {
        id: 'decoding-regional-emblems',
        heading: '2. Reading Voivodeship Lineage on the Shield',
        paragraphs: [
          'Polish heraldic law places heavy weight on historical continuity, overseen by the Heraldic Commission (Komisja Heraldyczna). As a result, shields carry clear regional fingerprints. A red griffin rampant on a white field almost immediately signals Zachodniopomorskie, echoing the medieval House of Griffins (Gryfici) that ruled the Duchy of Pomerania. Swap to a black griffin on gold, and you shift east into Kashubia and Pomorskie.',
          'Silesia splits just as cleanly along its historical upper and lower halves. Lower Silesia (Dolnośląskie) uses a black Piast eagle bearing a silver crescent across its breast and wings, often paired with the red-and-white Silesian checkerboard or river waves for the Odra. Upper Silesia and Opolskie favor the golden eagle on a deep azure field, frequently flanked by crossed mining hammers, cogwheels, or blast-furnace motifs reflecting centuries of coal and zinc extraction.',
          'In central and eastern Poland, look for dimidiated (split down the center) eagles combined with local noble family arms (herby szlacheckie). Kujawsko-Pomorskie county shields regularly fuse a black half-eagle with a silver half-lion under one crown—the classic Kuyavian-Łęczyca hybrid—while Podlaskie and Lubelskie borrow the Lithuanian Pogoń (charging knight) or leaping white stag.',
        ],
      },
      {
        id: 'pairing-plates-and-distance-hints',
        heading: '3. Pairing Heraldry Clues with Registration Plates and Distance',
        paragraphs: [
          'In Countrydle’s Herby Powiatów mode, players receive eight guesses with distance and bearing feedback after each miss, plus an optional vehicle registration prefix hint after five wrong guesses. Understanding Poland’s plate system turns that late hint into a guaranteed finish: the very first letter always identifies the voivodeship (for example, D for Dolnośląskie, G for Pomorskie, K for Małopolskie, P for Wielkopolskie, S for Śląskie, and W for Mazowieckie).',
          'Second, count the letters in the registration prefix. Two letters (such as KR, PO, GD, WR, WA) belong almost exclusively to cities with county rights, whereas three letters (KRA, PZP, GDA, DWR, WPR) denote the surrounding land counties. Combining visual heraldic lineage early with distance triangulation and plate syntax makes even obscure 380-county puzzles solvable without guesswork.',
        ],
        callout:
          'Remember: a city county and its surrounding land county often share the same opening two letters (e.g., KR for Kraków vs. KRA for powiat krakowski), so check both shields carefully.',
      },
    ],
    relatedModes: [
      { label: 'Powiatdle Mode Guide', guidePath: '/explore/modes/powiaty', playPath: '/powiaty' },
      { label: 'County Coats of Arms', guidePath: '/explore/modes/powiaty', playPath: '/herby-powiatow' },
      { label: 'License Plates Map Quiz', guidePath: '/explore/modes/powiaty', playPath: '/quiz-tablic' },
    ],
    sources: [
      { label: 'GUS (Statistics Poland) — TERYT Administrative Division Registry', url: 'https://eteryt.stat.gov.pl/' },
      { label: 'MSWiA — Komisja Heraldyczna (Polish Heraldic Commission)', url: 'https://www.gov.pl/web/mswia/komisja-heraldyczna' },
      { label: 'Powiatdle Regional Symbol Source Catalog (JSON)', url: 'https://countrydle.online/api/powiatdle/flags/catalog' },
    ],
  },
  {
    slug: 'us-state-deduction-hydrology-and-borders',
    title: 'Mastering US State Geography: Census Divisions, Watershed Divides, and Border Extremes',
    subtitle: 'How 4 regions, 8 Great Lakes states, and major river borders divide all 50 states in 8 questions.',
    description:
      'Break down US Statedle’s 50-state puzzle using official US Census Bureau regions, Atlantic/Gulf/Pacific coastlines, Great Lakes freshwater access, and state border counts.',
    category: 'Regional Atlases',
    publishedDate: '2026-12-08',
    updatedDate: '2026-12-08',
    readingTimeMinutes: 7,
    author: 'Jakub Melzacki',
    summary:
      'With only 8 questions for 50 states, US Statedle punishes aimless regional guessing. Dividing the country along Census regions, freshwater Great Lakes, ocean basins, and Mississippi-system rivers settles almost any state by Turn 5.',
    sections: [
      {
        id: 'census-bureau-regions-as-first-cut',
        heading: '1. Using the Four Census Bureau Regions Without Overlap',
        paragraphs: [
          'Unlike informal labels such as "the Sun Belt" or "the Heartland," the four official US Census Bureau regions—Northeast (9 states), Midwest (12 states), South (16 states), and West (13 states)—partition all 50 states cleanly with zero ambiguity or overlap. Confirming one of the four regions immediately reduces your candidate pool by 68% to 82%.',
          'Notice a common surprise in the Census taxonomy: the South includes Delaware, Maryland, Kentucky, West Virginia, Oklahoma, and Texas alongside the Deep South, while the Midwest extends as far west as North Dakota, South Dakota, Nebraska, and Kansas. Memorizing the exact boundaries along the Mason–Dixon line, the Ohio River, and the Missouri–Arkansas border prevents costly misclassifications on Turn 2.',
          'Once a Census region is established, each region splits along a second crisp division: New England (6) vs. Middle Atlantic (3) in the Northeast; East North Central (5) vs. West North Central (7) in the Midwest; South Atlantic (8) vs. East/West South Central (8) in the South; and Mountain (8) vs. Pacific (5) in the West.',
        ],
        table: {
          caption: 'US Census Regions & High-Leverage Sub-Splits (50 States)',
          headers: ['Census Region (Count)', 'Natural Sub-Split inside Region', 'Remaining States After Split'],
          rows: [
            ['Northeast (9)', 'Coastal ocean access vs. inland', '7 Atlantic coastal vs. 2 inland (VT, PA)'],
            ['Midwest (12)', 'Borders a Great Lake vs. does not', '6 Great Lakes states vs. 6 Plains/interior states'],
            ['South (16)', 'Atlantic vs. Gulf of Mexico vs. landlocked', 'FL borders both; 4 Gulf-only; 7 Atlantic-only; 4 landlocked'],
            ['West (13)', 'Pacific Ocean coast vs. Mountain interior', '5 Pacific states (CA, OR, WA, AK, HI) vs. 8 Mountain states'],
          ],
        },
      },
      {
        id: 'great-lakes-vs-marine-coasts',
        heading: '2. Freshwater Great Lakes vs. Open Marine Coastlines',
        paragraphs: [
          'Twenty-three US states reach open oceanic waters—including the Arctic Ocean (Alaska), Pacific Ocean (California, Oregon, Washington, Alaska, Hawaii), Gulf of Mexico (Texas, Louisiana, Mississippi, Alabama, Florida), and Atlantic Ocean (14 eastern seaboard states, with Florida touching both the Atlantic and the Gulf).',
          'The remaining 27 states lack marine ocean access, yet eight northern states—Minnesota, Wisconsin, Illinois, Indiana, Michigan, Ohio, Pennsylvania, and New York—border the Laurentian Great Lakes (Superior, Michigan, Huron, Erie, and Ontario). Just as the Caspian Sea separates inland littoral countries from marine coastal states worldwide, Great Lakes access forms a surgical filter inside the Midwest and Northeast without conflating freshwater shoreline with ocean coastlines.',
        ],
      },
      {
        id: 'rivers-and-neighbor-extremes',
        heading: '3. River Boundaries and Border-Count Signatures',
        paragraphs: [
          'Major US rivers trace over half of the interior state lines east of the Rockies. The Mississippi River touches 10 states from Minnesota down to Louisiana; the Ohio River separates Ohio, Indiana, and Illinois from Kentucky and West Virginia; and the Columbia River forms much of the Washington–Oregon border. In Border Hop and US Statedle alike, knowing which side of the Mississippi a state lies on splits the contiguous 48 states nearly down the middle.',
          'Interstate neighbor counts also create memorable endpoints. Tennessee and Missouri tie for the most bordering states at 8 neighbors apiece. At the opposite extreme, Alaska and Hawaii have zero US state neighbors, Maine borders only New Hampshire, and Rhode Island, Washington, California, and Florida sit near the low end with only 2 to 3 interstate borders (ignoring international borders with Canada or Mexico).',
        ],
        callout:
          'Tip for the South (16 states): checking Gulf of Mexico access first leaves just five states—TX, LA, MS, AL, FL—and Florida is the only one also facing the Atlantic.',
      },
    ],
    relatedModes: [
      { label: 'US Statedle Mode Guide', guidePath: '/explore/modes/us-states', playPath: '/us-states' },
      { label: 'US State Map Quiz', guidePath: '/explore/modes/us-states', playPath: '/us-state-map-quiz' },
      { label: 'US Map Border Hop', guidePath: '/explore/modes/us-states', playPath: '/map-border-hop?mode=us_states' },
    ],
    sources: [
      { label: 'US Census Bureau — Census Regions and Divisions of the United States', url: 'https://www2.census.gov/geo/pdfs/maps-data/maps/reference/us_regdiv.pdf' },
      { label: 'USGS — National Hydrography & Great Lakes Basin Facts', url: 'https://www.usgs.gov/' },
    ],
  },
  {
    slug: 'vexillology-proportions-and-color-families',
    title: 'Vexillology for Puzzle Solvers: Proportions, Luminance, and Regional Flag Families',
    subtitle: 'How to read Flagdle’s hidden tiles and recognize monochrome bands in Flag Shades.',
    description:
      'Master visual flag deduction across Flagdle and Flag Shades: understand aspect ratios, grayscale luminance contrast, Pan-African/Pan-Arab/Pan-Slavic palettes, and lookalike tricolors.',
    category: 'Vexillology',
    publishedDate: '2026-12-08',
    updatedDate: '2026-12-08',
    readingTimeMinutes: 7,
    author: 'Jakub Melzacki',
    summary:
      'Stripping color from a flag in Flag Shades or hiding 11 of 12 tiles in Flagdle forces you to look at geometry, tonal contrast, and regional design lineages instead of memorized snapshots.',
    sections: [
      {
        id: 'geometry-and-luminance',
        heading: '1. Reading Proportions and Grayscale Luminance',
        paragraphs: [
          'Human perception recognizes national flags primarily by color, which is why Countrydle’s Flag Shades mode feels unexpectedly difficult at first. When a flag is converted to pure grayscale, red, green, and blue often collapse into surprisingly close mid-gray values depending on their exact RGB shade, while yellow and white stay bright and black anchors the bottom of the scale.',
          'Under grayscale, geometry becomes your primary anchor. Start with aspect ratio and symmetry: Switzerland and Vatican City are square (1:1); Nepal is a double pennant; Nordic crosses (Denmark, Sweden, Norway, Finland, Iceland) shift their vertical bar noticeably toward the hoist rather than centering it like England or Georgia; and triangle-at-hoist flags (Czechia, Philippines, Cuba, Puerto Rico/Bahamas/Sudan/Jordan/South Africa) create sharp diagonal brightness transitions across the left third.',
          'Next, inspect relative luminance ordering across stripes. On a white-centered horizontal tricolor, pure white sits near 100% brightness while saturated red or green reads noticeably darker. In contrast, a bright yellow middle band (as in Spain’s 1:2:1 fess, Ecuador, or Colombia’s wide top yellow band) reads nearly as bright as white—and uneven stripe widths (like Colombia’s 2:1:1 or Spain’s 1:2:1) separate them instantly from equal 1:1:1 tricolors.',
        ],
        table: {
          caption: 'Major Color Families & Classic Lookalike Pairs',
          headers: ['Flag Family / Pattern', 'Core Palette & Structure', 'Key Distinguishing Details'],
          rows: [
            ['Nordic Cross', 'Off-center hoist cross on solid field', 'Norway & Iceland use fimbriated inner crosses; Sweden & Finland are plain bicolors'],
            ['Pan-African', 'Green, yellow/gold, red (+ black)', 'Ethiopia/Ghana/Cameroon (horizontal); Mali/Guinea/Senegal (vertical); stars break ties'],
            ['Pan-Arab', 'Black, white, green, red', 'Red hoist triangle/chevron (Jordan, Sudan, Palestine) vs. central eagle/stars (Egypt, Iraq, Syria)'],
            ['Pan-Slavic', 'White, blue, red horizontal stripes', 'Order differs: Russia (W-B-R), Serbia (R-B-W + arms), Slovakia (W-B-R + arms), Slovenia (W-B-R + Triglav)'],
            ['Vertical Tricolor Twins', 'Blue/Yellow/Red or Green/White/Orange', 'Romania vs. Chad (nearly identical); Ireland (G-W-O) vs. Ivory Coast (O-W-G)'],
          ],
        },
      },
      {
        id: 'triage-in-flagdle-12-tiles',
        heading: '2. Using Unlimited Helper Questions in Flagdle',
        paragraphs: [
          'Flagdle reveals 1 tile per guess out of 12 (a 3×4 grid), giving 12 attempts total. Unlike standard Countrydle, helper yes/no questions in Flagdle do not deduct from your guess budget. Players who click guesses blindly without asking helper questions miss a huge mathematical edge.',
          'Whenever only one or two edge tiles are uncovered, check three fast axes with helper questions: first, confirm continent or region so a blue-white-red corner cannot pull you between Europe, South America, and Southeast Asia; second, query whether an unrevealed primary color (such as yellow, green, or black) appears anywhere on the flag; third, verify emblems like stars, crescents, coats of arms, or suns hidden in the center tiles.',
        ],
      },
      {
        id: 'disambiguating-notorious-twins',
        heading: '3. Disambiguating Notorious Flag Twins',
        paragraphs: [
          'Several sovereign flags look almost identical even when fully revealed: Indonesia and Monaco (both red over white, differing primarily in 2:3 vs. 4:5 proportions); Romania and Chad (blue, yellow, red vertical stripes with slightly darker indigo on Chad); Luxembourg and the Netherlands (cyan sky blue vs. cobalt blue); and New Zealand vs. Australia (four red-centered white stars vs. five white stars plus the large seven-pointed Commonwealth Star under the Union Jack).',
          'In Flagdle, checking geographic region or hemisphere separates Romania (Europe) from Chad (Africa) and Indonesia (Asia) from Monaco (Europe) in one helper question. In Flag Shades, pay close attention to aspect ratio, blue luminance (Luxembourg’s pale blue appears visibly lighter in grayscale than the Netherlands’ dark blue), and subtle emblem silhouettes.',
        ],
        callout:
          'In Flag Shades, your 3rd wrong guess unlocks a single color hint—save your first three guesses for high-information guesses on continent and layout family.',
      },
    ],
    relatedModes: [
      { label: 'Flagdle Mode Guide', guidePath: '/explore/modes/flagdle', playPath: '/flagdle' },
      { label: 'Flag Shades Challenge', guidePath: '/explore/modes/flagdle', playPath: '/flag-shades' },
      { label: 'Countrydle Mode Guide', guidePath: '/explore/modes/countrydle', playPath: '/game' },
    ],
    sources: [
      { label: 'Flag Institute — Principles of Vexillology & Proportions', url: 'https://www.flaginstitute.org/' },
      { label: 'Britannica — National Flags of the World', url: 'https://www.britannica.com/topic/flag-of-the-World' },
    ],
  },
  {
    slug: 'deterministic-geography-verification',
    title: 'Zero-Hallucination Geography: How Countrydle Evaluates Natural-Language Questions Against Structured Facts',
    subtitle: 'Inside the hybrid slot-template compiler, AST query planner, and SQLite fact engine.',
    description:
      'A transparent engineering breakdown of how Countrydle parses English and Polish geography questions into deterministic AST predicates over local SQLite tables—and when it falls back to RAG.',
    category: 'Engineering',
    publishedDate: '2026-12-08',
    updatedDate: '2026-12-08',
    readingTimeMinutes: 7,
    author: 'Jakub Melzacki',
    summary:
      'Asking an LLM directly "Does the secret country border Germany?" risks hallucinations, inconsistent edge-case rules, or accidental name leaks. Countrydle flips the pipeline: natural language compiles into an auditable query plan executed deterministically against local SQLite tables.',
    sections: [
      {
        id: 'why-not-pure-llm-qa',
        heading: '1. Why Raw LLM Answering Breaks 20-Questions Games',
        paragraphs: [
          'If you pass a player’s yes/no question and a secret country name straight to a general-purpose language model, three failure modes appear quickly. First, models occasionally misremember whether a specific country borders a sea or neighbor, or contradict themselves between two players asking the same question in English and Polish. Second, pure LLM prompts struggle to enforce subtle game-catalog conventions—such as treating Caspian states as landlocked or excluding a country from one regional mode while keeping it in another. Third, models can accidentally leak the hidden country’s name inside an explanation.',
          'To keep daily puzzles fair and consistent across all players, Countrydle separates language understanding from factual truth. No LLM is allowed to answer a supported geographic predicate from memory when a structured fact table already covers that relation.',
        ],
        table: {
          caption: 'Countrydle’s Three-Tier Question Evaluation Pipeline',
          headers: ['Pipeline Tier', 'Mechanism', 'Latency & Determinism', 'When Used'],
          rows: [
            ['Tier 0: Slot Template Compiler', 'Normalizes EN/PL text, masks entity slots ([COUNTRY], [WATER_BODY], [NUMBER]), O(1) skeleton hash lookup', '<5 ms, zero LLM cost, 100% deterministic', 'Common structured questions in English or Polish'],
            ['Tier 1: Plan Cache + Gemini Planner', 'Translates novel phrasing into a strict JSON AST over supported SQLite relations (never outputs the answer)', 'Cached hit <5 ms; planner ~1 s', 'Unseen phrasings, compound AND/OR logic, comparisons'],
            ['Tier 2: Vector RAG + Guarded Fallback', 'Qdrant retrieval over country text fragments + spoiler-sanitized LLM evaluation', '~1.5–2.5 s, provenance tracked', 'Open trivia outside structured SQLite columns (e.g., history, culture)'],
          ],
        },
      },
      {
        id: 'ast-planning-and-sqlite-execution',
        heading: '2. From Natural Language to Deterministic AST Execution',
        paragraphs: [
          'Whether handled by the Polish/English morphological slot compiler or the structured Gemini query planner, a question is compiled into a small abstract syntax tree (AST) supporting operators such as equals, contains, greater_than, less_than, north_of, south_of, east_of, west_of, exists, and boolean combinators (and, or, any, all).',
          'For example, "Czy graniczy z Niemcami?" or "Does it border Germany?" compiles to a predicate checking whether "Germany" appears in target_country.borders_country. A compound question like "Is it in Europe and landlocked?" compiles to an AND over contains(target_country.continent, "Europe") and not(exists(target_country.marine_access)). Open-ended prompts like "What is the capital?" are rejected before consuming a player’s turn.',
          'Once compiled, a deterministic Python evaluator runs the AST directly against read-only SQLite databases (country_facts.sqlite, us_state_facts.sqlite, voivodeship_facts.sqlite, and powiat_facts.sqlite), emitting an exact boolean answer, a spoiler-safe player clarification, and stored provenance.',
        ],
      },
      {
        id: 'limits-and-transparency',
        heading: '3. Honest Boundaries & Handling Errors Safely',
        paragraphs: [
          'Deterministic execution makes answers reproducible, though any database is only as accurate as its underlying records—built from REST Countries, CIA World Factbook profiles, US Census tables, and Polish GUS/heraldic records. Questions about obscure cultural events, historical treaties, or subjective groupings still route through the Qdrant RAG fallback, where retrieved passages are checked and sanitized to avoid revealing the hidden answer.',
          'Just as importantly, server middleware protects active games against provider timeouts or transient network failures: if a question cannot be validated or verified, the backend returns a graceful error notice and leaves the player’s remaining question count untouched.',
        ],
        callout:
          'Spotted a missing river, outdated population, or disputed border entry? Use the Contact & Suggestions form with the mode, puzzle date, and source link to submit a correction.',
      },
    ],
    relatedModes: [
      { label: 'How Questions Work', guidePath: '/how-it-works', playPath: '/game' },
      { label: 'About & Data Sources', guidePath: '/about', playPath: '/explore' },
      { label: 'Powiatdle Mode Guide', guidePath: '/explore/modes/powiaty', playPath: '/powiaty' },
    ],
    sources: [
      { label: 'Countrydle How It Works — Hybrid Pipeline Overview', url: 'https://countrydle.online/how-it-works' },
      { label: 'CIA World Factbook (factbook.json)', url: 'https://github.com/factbook/factbook.json' },
      { label: 'REST Countries Open Dataset', url: 'https://restcountries.com/' },
    ],
  },
];

export const EDITORIAL_GUIDE_SLUGS = new Set(EDITORIAL_GUIDES.map((guide) => guide.slug));

export function getEditorialGuide(slug: string | undefined): EditorialGuide | undefined {
  if (!slug) return undefined;
  return EDITORIAL_GUIDES.find((guide) => guide.slug === slug);
}
