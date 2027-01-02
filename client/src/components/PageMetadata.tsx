import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { gameCatalog } from '../lib/gameCatalog';
import { MAP_QUIZ_PATHS } from '../lib/mapGameMode';
import { MAP_QUIZ_BY_PATH } from '../lib/mapQuizCatalog';
import { regionalSymbolGames, regionalSymbolLabels, regionalSymbolNouns, regionalSymbolPath } from '../services/api';
import { getEditorialGuide } from '../data/editorialGuides';
import { usePageMetadataOverride, type PageMetadataInput } from '../lib/pageMetadata';

const ORIGIN = 'https://countrydle.online';
const IMAGE = `${ORIGIN}/og-image.png?v=2.6.2`;


type RouteMetadata = PageMetadataInput & { pageType?: string };
const publicPages: Record<string, RouteMetadata> = {
  '/': {
    title: 'Countrydle: Daily Country Guessing and Geography Games',
    description: 'Guess the daily country with yes-or-no questions, then explore geography games featuring flags, coats of arms, continents, regions and friend duels. The daily country resets at 00:00 UTC.',
  },
  '/about': {
    title: 'About Countrydle: Publisher, Geography Data and Limitations',
    description: 'Meet Countrydle’s independent creator and learn how its daily geography games use data, AI interpretation and deduction, including their limitations.',
    pageType: 'AboutPage',
  },
  '/how-it-works': {
    title: 'How Countrydle Works: Questions, Rules and Geography Data',
    description: 'Learn how natural-language questions become geography checks, how daily puzzles and scoring work, and where data and interpretation can be imperfect.',
  },
  '/faq': {
    title: 'Countrydle FAQ: Daily Puzzles, Scoring and Accounts',
    description: 'Answers to common Countrydle questions about daily resets, all geography game modes, flag and heraldry quizzes, map challenges, scoring, guest progress and accounts.',
  },
  '/explore': {
    title: 'Explore Countrydle: Geography Games & Maps',
    description: 'Compare Countrydle’s daily geography modes and explore practical deduction guides for countries, flags, continents, US states and Polish regions.',
    pageType: 'CollectionPage',
  },
  '/guides': {
    title: 'Geography & Deduction Guides | Countrydle',
    description: 'In-depth essays on information-theoretic country deduction, geography edge cases, Polish county heraldry, US hydrography, flag taxonomy, and deterministic verification.',
    pageType: 'CollectionPage',
  },
  '/blog': {
    title: 'Countrydle Geography Blog: Past Puzzle Recaps and Deduction',
    description: 'Explore past Countrydle answers, country facts and community deduction analysis, with clear source and editorial-review information.',
    pageType: 'CollectionPage',
  },
  '/contact': {
    title: 'Contact Countrydle: Support, Corrections and Feedback',
    description: 'Contact the Countrydle publisher about support, geography corrections, privacy questions and feedback on the daily games.',
    pageType: 'ContactPage',
  },
  '/privacy-policy': {
    title: 'Countrydle Privacy Policy: Data, Accounts and Advertising',
    description: 'Read how Countrydle handles account data, guest progress, analytics, advertising consent and your privacy rights.',
  },
  '/terms': {
    title: 'Countrydle Terms of Service: Rules and Responsibilities',
    description: 'Read the terms for playing Countrydle, using an account and submitting questions, including acceptable use and service limitations.',
  },
  '/cookie-policy': {
    title: 'Countrydle Cookie Policy: Storage and Consent Controls',
    description: 'Learn about Countrydle’s browser storage, essential game progress, advertising cookies and available consent controls.',
  },
  '/patch-notes': {
    title: 'Countrydle Patch Notes: Game Updates and Fixes',
    description: 'Read Countrydle’s published release notes covering game improvements, new features and fixes.',
    noindex: true,
  },
  '/research/atlas-link': {
    title: 'Atlas Link Research Notes | Countrydle',
    description: 'How simulations were used to make Atlas Link reward careful reasoning.',
    noindex: true,
  },
};

const modeGuides: Record<string, [string, string]> = {
  countrydle: ['World Countries', 'Use regions, coastlines and borders to narrow down the daily world-country puzzle. Learn question limits, data conventions and deduction examples.'],
  flagdle: ['Flags', 'Learn how to combine flag clues and geographic deduction in Countrydle’s daily Flagdle puzzle.'],
  europe: ['European Countries', 'Learn to narrow down Europe’s daily country puzzle using regional geography, borders and careful yes-or-no questions.'],
  asia: ['Asian Countries', 'Explore deduction strategies for Asia’s daily country puzzle using regions, borders and geographic clues.'],
  africa: ['African Countries', 'Explore deduction strategies for Africa’s daily country puzzle using regions, coastlines and neighboring countries.'],
  americas: ['Countries of the Americas', 'Explore deduction strategies for the Americas’ daily country puzzle using regions, coastlines and neighboring countries.'],
  'us-states': ['US States', 'Learn to identify the daily US state using regional geography, coastlines and deduction within its question and guess budgets.'],
  wojewodztwa: ['Polish Voivodeships', 'Learn to distinguish Poland’s voivodeships using borders, regions and geography within the daily puzzle’s question and guess budgets.'],
  powiaty: ['Polish Counties', 'Learn to narrow down Poland’s counties using their voivodeships, roads and registration codes in the daily Powiatdle puzzle.'],
};

const utilityPages: Record<string, [string, string]> = {
  '/login': ['Log In', 'Log in to your Countrydle account.'],
  '/register': ['Create an Account', 'Create a Countrydle account to save your progress.'],
  '/setup-profile': ['Set Up Your Profile', 'Set up your personal Countrydle profile.'],
  '/admin': ['Administration', 'Private Countrydle administration.'],
  '/friends': ['Play a Friend', 'Arrange a live Countrydle duel with a friend.'],
  '/archive': ['Puzzle Archive', 'Browse past Countrydle puzzle answers.'],
  '/game': ['Play Today’s Country', 'Play today’s world-country deduction puzzle.'],
  '/world-challenge': ['World Challenge: Countrydle With Random Rules', 'Deduce a mystery world country under daily or random rule bans like No Continents, No Hemispheres, No Neighbors, and Chaos Roulette.'],
  '/atlas-link': ['Atlas Link: 8-Click Detective Map Game', 'Click countries on the interactive globe or map to uncover their sharpest new link to the hidden target country in 8 clicks.'],
  '/powiaty': ['Play Today’s Polish County', 'Play today’s Polish-county deduction puzzle.'],
  '/us-states': ['Play Today’s US State', 'Play today’s US-state deduction puzzle.'],
  '/countydle': ['Play Today’s English County', 'Play today’s English ceremonial county deduction puzzle.'],
  '/wojewodztwa': ['Play Today’s Voivodeship', 'Play today’s Polish-voivodeship deduction puzzle.'],
  '/europe': ['Play Today’s European Country', 'Play today’s European-country deduction puzzle.'],
  '/asia': ['Play Today’s Asian Country', 'Play today’s Asian-country deduction puzzle.'],
  '/africa': ['Play Today’s African Country', 'Play today’s African-country deduction puzzle.'],
  '/americas': ['Play Today’s Country of the Americas', 'Play today’s country puzzle for the Americas.'],
  '/flagdle': ['Play Today’s Flag', 'Play today’s Flagdle puzzle.'],
  '/flag-shades': ['Flag Shades: Grayscale Flag Challenge', 'Deduce the mystery national flag in shades of grey and unlock a single color hint after 3 guesses.'],
  '/world-plates': ['World License Plates', 'Guess the country or territory from masked front and rear license plate templates across 76 jurisdictions worldwide.'],
  '/world-plates/atlas': ['World License Plates Atlas', 'Browse and study all 76 world license plate templates with front and rear designs, fonts, dimensions, and seals.'],
  '/world-plates/quiz': ['All 76 World License Plates Quiz', 'JetPunk-style grid quiz: identify all 76 world countries and territories from masked front and rear license plates.'],
  '/herby-powiatow': ['County Coats of Arms (Herby Powiatów)', 'Deduce the Polish county by its coat of arms with distance feedback and registration plate hints.'],
  '/quiz-herbow': ['All 380 Polish Coats of Arms Quiz (Quiz Herbów Powiatów)', 'JetPunk-style visual grid quiz: identify all 380 Polish county coats of arms.'],
  '/coats-of-arms-quiz': ['All 380 Polish Coats of Arms Quiz (Quiz Herbów Powiatów)', 'JetPunk-style visual grid quiz: identify all 380 Polish county coats of arms.'],
  '/flagi-powiatow': ['County Flags (Flagi Powiatów)', 'Identify Polish counties from verified county flags in daily and random challenges.'],
  '/quiz-flag-powiatow': ['Polish County Flags Quiz', 'Identify the available verified Polish county flags in a visual grid quiz.'],
  '/quiz-tablic': ['Polish License Plates Map Quiz (Quiz Tablic Rejestracyjnych)', 'Fill all 380 Polish counties on the map by typing their 2- or 3-letter vehicle registration plate codes.'],
  '/license-plates-quiz': ['Polish License Plates Map Quiz (Quiz Tablic Rejestracyjnych)', 'Fill all 380 Polish counties on the map by typing their 2- or 3-letter vehicle registration plate codes.'],
  '/map-quiz/london-boroughs': ['London Boroughs Map Quiz', 'Find 10 daily London boroughs on an interactive label-free map.'],
  '/map-quiz/england-counties': ['English Counties Map Quiz', 'Find 10 daily English ceremonial counties on an interactive label-free map.'],
  '/explore/questions': ['Question Games', 'Play Countrydle and regional yes-or-no deduction puzzles across the world, continents, US states, Poland, and England.'],
  '/explore/maps': ['Interactive Map Quizzes', 'Browse all 39 country region and world city map quizzes with Click Map and Type Names modes.'],
  '/explore/flags': ['Flags & Coats of Arms', 'Play Flagdle, Flag Shades, and daily or full grid quizzes for regional coats of arms and flags.'],
  '/explore/plates': ['License Plates Games', 'Guess 76 world countries from masked license plates, take the full grid quiz, or play Polish county plates.'],
  '/explore/borders': ['Border Hop Games', 'Connect countries, US states, and Polish counties across land borders by typing or clicking the map.'],
  '/border-hop': ['Border Hop', 'Play the Countrydle border-route challenge.'],
};
const modeGuidePaths: Record<string, string> = {
  '/game': '/explore/modes/countrydle',
  '/flagdle': '/explore/modes/flagdle',
  '/flag-shades': '/explore/modes/flagdle',
  '/europe': '/explore/modes/europe',
  '/asia': '/explore/modes/asia',
  '/africa': '/explore/modes/africa',
  '/americas': '/explore/modes/americas',
  '/us-states': '/explore/modes/us-states',
  '/wojewodztwa': '/explore/modes/wojewodztwa',
  '/powiaty': '/explore/modes/powiaty',
  '/border-hop': '/explore/modes/countrydle',
  '/atlas-link': '/explore/modes/countrydle',
};

function normalizePath(path: string): string {
  return `/${path.split('/').filter(Boolean).join('/')}`;
}

function routeMetadata(path: string, search = ''): RouteMetadata {
  const isTypingVariant = path.endsWith('/type');
  const basePath = isTypingVariant ? path.slice(0, -'/type'.length) : path;
  const mapEntry = MAP_QUIZ_BY_PATH[basePath];
  if (mapEntry) {
    return {
      title: isTypingVariant
        ? `${mapEntry.title} · Type All | Countrydle`
        : `${mapEntry.title} | Countrydle`,
      description: isTypingVariant
        ? `Type all ${mapEntry.entityCount} ${mapEntry.shortName} regions on an interactive map (${mapEntry.acceptedLanguages}).`
        : mapEntry.metaDescription,
      noindex: true,
    };
  }
  const isMapQuiz = path === MAP_QUIZ_PATHS.powiaty || path === MAP_QUIZ_PATHS.us_states;
  if (isMapQuiz || path === '/map-border-hop') {
    const isUSStates = path === MAP_QUIZ_PATHS.us_states ||
      (path === '/map-border-hop' && new URLSearchParams(search).get('mode') === 'us_states');
    const region = isUSStates ? 'US state' : 'Polish powiat';
    const regionTitle = isUSStates ? 'US State' : 'Powiat';
    const game = isMapQuiz ? 'Map Quiz' : 'Map Border Hop';
    return {
      title: `${regionTitle} ${game} | Countrydle`,
      description: isMapQuiz
        ? `Find the named ${region.toLowerCase()} on the map and earn a point for each correct answer.`
        : `Build a border route between ${region.toLowerCase()}s by typing neighboring regions on the map.`,
      noindex: true,
    };
  }
  if (publicPages[path]) return publicPages[path];
  for (const { scope, flags } of regionalSymbolGames) {
    const base = regionalSymbolPath(scope, flags);
    if (path === base || path === `${base}/quiz`) {
      const name = `${regionalSymbolLabels[scope]} ${flags ? 'Flags' : 'Coats of Arms'}`;
      return {
        title: `${name}${path.endsWith('/quiz') ? ' Quiz' : ''} | Countrydle`,
        description: `Identify verified ${regionalSymbolNouns[scope]} ${flags ? 'flags' : 'coats of arms'} in ${path.endsWith('/quiz') ? 'a visual grid quiz' : 'daily and random eight-guess puzzles'}.`,
        noindex: true,
      };
    }
  }
  if (path.startsWith('/explore/modes/')) {
    const modeId = path.slice('/explore/modes/'.length);
    const normalizedId = modeId === 'us_statedle' ? 'us-states' : modeId;
    const mode = modeGuides[normalizedId];
    if (mode) return {
      title: `${mode[0]} Deduction Guide | Countrydle`,
      description: mode[1],
      canonicalPath: `/explore/modes/${normalizedId}`,
    };
  }
  if (path.startsWith('/guides/')) {
    const guideSlug = path.slice('/guides/'.length);
    const guide = getEditorialGuide(guideSlug);
    if (guide) {
      return {
        title: `${guide.title} | Countrydle`,
        description: guide.description,
        canonicalPath: `/guides/${guide.slug}`,
        editorialGuide: {
          publishedAt: guide.publishedDate,
          updatedAt: guide.updatedDate,
          authorName: guide.author,
          category: guide.category,
        },
      };
    }
    return {
      title: 'Guide Not Found | Countrydle',
      description: 'The requested Countrydle geography guide does not exist.',
      noindex: true,
    };
  }
  const utility = utilityPages[path];
  if (utility) return {
    title: `${utility[0]} | Countrydle`,
    description: utility[1],
    canonicalPath: modeGuidePaths[path],
    noindex: true,
  };
  if (/^\/profile\/[^/]+$/.test(path)) return {
    title: 'Player Profile | Countrydle', description: 'View a Countrydle player profile.', noindex: true,
  };
  if (/^\/duel\/[^/]+$/.test(path)) return {
    title: 'Live Duel | Countrydle', description: 'Join a live Countrydle duel.', noindex: true,
  };
  if (/^\/blog\/[^/]+$/.test(path)) return {
    title: 'Loading Geography Recap | Countrydle',
    description: 'The requested past-puzzle recap is not yet available.',
    noindex: true,
  };
  return { title: 'Page Not Found | Countrydle', description: 'This Countrydle page does not exist.', noindex: true };
}


function setMeta(attribute: 'name' | 'property', key: string, content: string | null) {
  const elements = document.head.querySelectorAll<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  const element = elements[0] ?? document.createElement('meta');
  elements.forEach((duplicate) => { if (duplicate !== element) duplicate.remove(); });
  if (content === null) {
    element.remove();
    return;
  }
  element.setAttribute(attribute, key);
  element.content = content;
  if (!element.parentElement) document.head.appendChild(element);
}

function structuredData(metadata: RouteMetadata, path: string, url: string) {
  if (metadata.noindex) return null;
  const page = {
    '@context': 'https://schema.org',
    '@type': metadata.pageType ?? 'WebPage',
    '@id': `${url}#page`,
    url,
    name: metadata.title,
    description: metadata.description,
    isPartOf: { '@type': 'WebSite', name: 'Countrydle', url: `${ORIGIN}/` },
  };
  if (metadata.editorialGuide) {
    const guide = metadata.editorialGuide;
    return {
      ...page,
      '@type': 'Article',
      headline: metadata.title,
      articleSection: guide.category,
      mainEntityOfPage: url,
      datePublished: guide.publishedAt,
      dateModified: guide.updatedAt ?? guide.publishedAt,
      publisher: { '@type': 'Organization', name: 'Countrydle', url: `${ORIGIN}/about` },
      author: { '@type': 'Person', name: guide.authorName, url: `${ORIGIN}/about` },
    };
  }
  if (metadata.article) {
    const article = metadata.article;
    return {
      ...page,
      '@type': 'Article',
      headline: metadata.title,
      mainEntityOfPage: url,
      ...(article.publishedAt ? { datePublished: article.publishedAt } : {}),
      dateModified: article.updatedAt ?? article.publishedAt,
      temporalCoverage: article.puzzleDate,
      about: { '@type': 'Place', name: article.countryName },
      publisher: { '@type': 'Organization', name: 'Countrydle', url: `${ORIGIN}/about` },
      author: { '@type': 'Person', name: article.authorName || 'Jakub Melzacki', url: `${ORIGIN}/about` },
      ...(article.reviewedBy ? { reviewedBy: { '@type': 'Person', name: article.reviewedBy } } : {}),
    };
  }
  if (path === '/') return {
    ...page,
    '@type': 'WebApplication',
    name: 'Countrydle',
    applicationCategory: 'GameApplication',
    operatingSystem: 'Web browser',
    isAccessibleForFree: true,
    featureList: ['Daily country guessing', ...gameCatalog.flatMap(({ games }) => games.map(({ name }) => name))],
    author: { '@type': 'Person', name: 'Jakub Melzacki', url: `${ORIGIN}/about` },
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };
  return page;
}

export default function PageMetadata() {
  const { pathname, search } = useLocation();
  const loaded = usePageMetadataOverride();
  const path = normalizePath(pathname);
  const defaults = routeMetadata(path, search);
  let metadata: RouteMetadata = loaded?.pathname === pathname
    ? { ...defaults, ...loaded.metadata, noindex: loaded.metadata.noindex ?? false }
    : defaults;
  // Unknown, invalid or current-day dates must not expose a secret in metadata.
  if (metadata.article) {
    const date = metadata.article.puzzleDate;
    const timestamp = Date.parse(`${date}T00:00:00Z`);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(timestamp) &&
      new Date(timestamp).toISOString().slice(0, 10) === date;
    if (!validDate || date >= new Date().toISOString().slice(0, 10)) {
      metadata = {
        title: 'Geography Recap Unavailable | Countrydle',
        description: 'Only published past-day Countrydle recaps are available.',
        noindex: true,
      };
    }
  }
  const canonicalPath = normalizePath(metadata.canonicalPath ?? path);
  const url = `${ORIGIN}${canonicalPath}`;
  const schema = JSON.stringify(structuredData(metadata, path, url));

  const isArticleSchema = Boolean(metadata.article || metadata.editorialGuide);
  const publishedTime = metadata.article?.publishedAt ?? metadata.editorialGuide?.publishedAt ?? null;
  const modifiedTime = metadata.article?.updatedAt ?? metadata.article?.publishedAt ?? metadata.editorialGuide?.updatedAt ?? metadata.editorialGuide?.publishedAt ?? null;
  const authorName = metadata.article?.authorName ?? metadata.editorialGuide?.authorName ?? 'Jakub Melzacki';

  useLayoutEffect(() => {
    document.title = metadata.title;
    setMeta('name', 'description', metadata.description);
    setMeta('name', 'robots', metadata.noindex ? 'noindex, follow' : 'index, follow');
    setMeta('property', 'og:title', metadata.title);
    setMeta('property', 'og:description', metadata.description);
    setMeta('property', 'og:url', url);
    setMeta('property', 'og:type', isArticleSchema ? 'article' : 'website');
    setMeta('property', 'og:site_name', 'Countrydle');
    setMeta('property', 'og:image', IMAGE);
    setMeta('property', 'article:published_time', publishedTime);
    setMeta('property', 'article:modified_time', modifiedTime);
    setMeta('name', 'twitter:card', 'summary_large_image');
    setMeta('name', 'twitter:title', metadata.title);
    setMeta('name', 'twitter:description', metadata.description);
    setMeta('name', 'twitter:image', IMAGE);
    // The shell's author described its operator, not every article's author.
    setMeta('name', 'author', authorName);
    const canonicals = document.head.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]');
    const canonical = canonicals[0] ?? document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = url;
    if (!canonical.parentElement) document.head.appendChild(canonical);
    canonicals.forEach((duplicate) => { if (duplicate !== canonical) duplicate.remove(); });
    const existing = document.getElementById('countrydle-page-schema');
    if (schema === 'null') {
      existing?.remove();
    } else {
      const script = existing ?? document.createElement('script');
      script.id = 'countrydle-page-schema';
      script.setAttribute('type', 'application/ld+json');
      script.textContent = schema.replace(/</g, '\\u003c');
      if (!script.parentElement) document.head.appendChild(script);
    }
  }, [metadata.title, metadata.description, metadata.noindex, isArticleSchema, publishedTime, modifiedTime, authorName, path, url, schema]);

  return null;
}
