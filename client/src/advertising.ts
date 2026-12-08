import { useEffect, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { EDITORIAL_GUIDE_SLUGS } from './data/editorialGuides';

type ConsentState = 'unknown' | 'granted' | 'denied';
export type PrivacySettingsState = 'idle' | 'opening' | 'unavailable';
interface TCData {
  cmpStatus?: string;
  eventStatus?: string;
  gdprApplies?: boolean;
  tcString?: string;
  purpose?: { consents?: Record<number, boolean>; legitimateInterests?: Record<number, boolean> };
  vendor?: { consents?: Record<number, boolean>; legitimateInterests?: Record<number, boolean> };
}
interface GooglePrivacyMessaging {
  callbackQueue: Array<{ CONSENT_API_READY: () => void }>;
  showRevocationMessage?: () => void;
}
declare global {
  interface Window {
    __COUNTRYDLE_PRERENDER__?: boolean;
    adsbygoogle?: { push: (request: Record<string, never>) => unknown };
    googlefc?: GooglePrivacyMessaging;
    __tcfapi?: (command: 'addEventListener', version: 2, callback: (data: TCData, success: boolean) => void) => void;
    dataLayer?: IArguments[];
  }
}

export const isPublisherCapture = () => window.__COUNTRYDLE_PRERENDER__ === true;
const publisherPattern = /^ca-pub-\d{16}$/;
const verifiedPublisher = document.querySelector<HTMLMetaElement>('meta[name="google-adsense-account"]')?.content || '';
const requestedPublisher = import.meta.env.VITE_GOOGLE_ADSENSE_ID || verifiedPublisher;
const publisher = publisherPattern.test(requestedPublisher) && requestedPublisher === verifiedPublisher ? requestedPublisher : '';
const placements: Record<string, string> = Object.create(null);
try {
  const configured: unknown = JSON.parse(import.meta.env.VITE_ADSENSE_SLOTS || '{}');
  if (configured && typeof configured === 'object' && !Array.isArray(configured)) {
    for (const [key, value] of Object.entries(configured)) {
      // Account-generated identifiers must be supplied as strings, never placement labels.
      if (typeof value === 'string' && /^\d{10}$/.test(value) && !/^0+$/.test(value)) placements[key] = value;
    }
  }
} catch {
  // An invalid or absent inventory configuration cannot authorize serving.
}
const configured = import.meta.env.VITE_ADSENSE_ENABLED === 'true' && Boolean(publisher) && Object.keys(placements).length > 0;
const publicRoutes: Record<string, true> = { '/': true, '/about': true, '/how-it-works': true, '/faq': true, '/guides': true };
const guideModes: Record<string, true> = { countrydle: true, flagdle: true, europe: true, asia: true, africa: true, americas: true, 'us-states': true, us_statedle: true, wojewodztwa: true, powiaty: true };
const routePath = (path: string) => path === '/' ? path : path.replace(/\/$/, '');
const pageKey = () => window.location.pathname + window.location.search;
function requiresLoadedContent(path: string) {
  return path === '/explore' || path === '/blog' || /^\/blog\/[^/]+$/.test(path);
}
function isPublicRoute(pathname: string) {
  const path = routePath(pathname);
  return (
    Object.hasOwn(publicRoutes, path)
    || (path.startsWith('/explore/modes/') && Object.hasOwn(guideModes, path.slice('/explore/modes/'.length)))
    || (path.startsWith('/guides/') && EDITORIAL_GUIDE_SLUGS.has(path.slice('/guides/'.length)))
  );
}

let editorialPage = '';
let editorialEligible = false;
let consent: ConsentState = 'unknown';
let scriptReady = false;
let adsStarted = false;
let googleAnalyticsStarted = false;
let googleConsentGranted = false;
let rybbitStarted = false;
let adsDocument = '';
let navigationPending = false;
let initialized = false;
let cmpPromise: Promise<void> | null = null;
let listenerRegistered = false;
let privacySettingsState: PrivacySettingsState = 'idle';
let privacySettingsAwaitingReadiness = false;
const originalHistory = {
  pushState: window.history.pushState.bind(window.history),
  replaceState: window.history.replaceState.bind(window.history),
};
let revision = 0;
const subscribers = new Set<() => void>();
const publish = () => { revision += 1; subscribers.forEach(notify => notify()); };
const subscribe = (notify: () => void) => { subscribers.add(notify); return () => { subscribers.delete(notify); }; };
function eligible(pathname = window.location.pathname, key = pageKey()) {
  const path = routePath(pathname);
  return !isPublisherCapture() && !navigationPending && configured && consent === 'granted'
    && (isPublicRoute(path) || (requiresLoadedContent(path) && editorialEligible && editorialPage === key));
}

function removeAdArtifacts() {
  // Removing the script alone does not unload Google's runtime. A document boundary below does.
  document.querySelectorAll<HTMLElement>('[data-countrydle-ad="unit"]').forEach(node => { node.style.display = 'none'; });
  document.querySelectorAll('ins.adsbygoogle').forEach(node => node.replaceChildren());
  document.querySelectorAll('script[data-countrydle-ad], iframe[id^="google_ads"], iframe[id^="aswift"], .google-auto-placed').forEach(node => node.remove());
  if (Array.isArray(window.adsbygoogle)) window.adsbygoogle.length = 0;
  scriptReady = false;
}
function leaveAdDocument(url: string, replace = false) {
  const target = new URL(url, window.location.href);
  navigationPending = true;
  editorialEligible = false;
  removeAdArtifacts();
  publish();
  if (target.origin === window.location.origin && target.pathname + target.search === pageKey()) {
    // assign/replace can be fragment-only navigation. Bypass our interception,
    // preserve the requested history entry/hash, then actually unload the SDK.
    originalHistory[replace ? 'replaceState' : 'pushState'](window.history.state, '', target.href);
    window.location.reload();
  } else if (replace) window.location.replace(target.href);
  else window.location.assign(target.href);
}

export function setPageEditorialEligibility(value: boolean) {
  editorialPage = pageKey();
  editorialEligible = value;
  publish();
  if (!value && adsStarted && adsDocument === pageKey() && !navigationPending) leaveAdDocument(window.location.href, true);
}

function consentFromTCData(data: TCData, success: boolean): ConsentState {
  if (success !== true) return 'unknown';
  // A successful non-GDPR TCData response need not contain GDPR-only fields.
  if (data.gdprApplies === false) return 'granted';
  if (data.cmpStatus !== 'loaded' || !['tcloaded', 'useractioncomplete'].includes(data.eventStatus || '')
    || data.gdprApplies !== true || !data.tcString) return 'unknown';
  const purposes = data.purpose;
  const vendors = data.vendor;
  // Google vendor 755: storage and personalized advertising require affirmative consent.
  const personalized = [1, 3, 4].every(id => purposes?.consents?.[id] === true) && vendors?.consents?.[755] === true;
  const supporting = [2, 7, 9, 10].every(id => purposes?.consents?.[id] === true || purposes?.legitimateInterests?.[id] === true);
  const vendorBasis = vendors?.consents?.[755] === true || vendors?.legitimateInterests?.[755] === true;
  return personalized && supporting && vendorBasis ? 'granted' : 'denied';
}
function pushGtag(..._args: unknown[]) {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(arguments);
}
function updateGoogleConsent(state: 'granted' | 'denied') {
  if (!googleAnalyticsStarted) return;
  pushGtag('consent', 'update', {
    analytics_storage: state,
    ad_storage: state,
    ad_user_data: state,
    ad_personalization: state,
  });
}
function startAnalytics() {
  if (isPublisherCapture()) return;
  if (!googleAnalyticsStarted) {
    googleAnalyticsStarted = true;
    pushGtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    pushGtag('js', new Date());
    pushGtag('config', 'G-QQFSC14LRB');
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=G-QQFSC14LRB';
    document.head.appendChild(script);
  }
  const analyticsUrl = import.meta.env.VITE_RYBBIT_SCRIPT_URL;
  const analyticsSite = import.meta.env.VITE_RYBBIT_SITE_ID;
  if (analyticsUrl && analyticsSite && !rybbitStarted) {
    rybbitStarted = true;
    const script = document.createElement('script');
    script.src = analyticsUrl;
    script.dataset.siteId = analyticsSite;
    script.defer = true;
    document.head.appendChild(script);
  }
}
function registerConsentListener() {
  if (isPublisherCapture() || typeof window.__tcfapi !== 'function') return false;
  if (listenerRegistered) return true;
  listenerRegistered = true;
  try {
    window.__tcfapi('addEventListener', 2, (data, success) => {
      consent = consentFromTCData(data || {}, success);
      publish();
      if (!navigationPending && consent !== 'granted' && (adsStarted || googleConsentGranted)) {
        googleConsentGranted = false;
        updateGoogleConsent('denied');
        leaveAdDocument(data?.eventStatus === 'cmpuishown' ? '/cookie-policy#privacy-settings' : window.location.href, true);
      } else if (!navigationPending && consent === 'granted') {
        startAnalytics();
        if (!googleConsentGranted) {
          googleConsentGranted = true;
          updateGoogleConsent('granted');
        }
      }
    });
    return true;
  } catch {
    listenerRegistered = false;
    consent = 'unknown';
    publish();
    return false;
  }
}
function loadPrivacyMessaging(): Promise<void> {
  if (isPublisherCapture() || !publisher) return Promise.reject(new Error('Google privacy messaging is unavailable.'));
  if (typeof window.googlefc?.showRevocationMessage === 'function' && typeof window.__tcfapi === 'function') {
    return registerConsentListener() ? Promise.resolve() : Promise.reject(new Error('Google privacy settings are unavailable.'));
  }
  if (cmpPromise) return cmpPromise;
  cmpPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    const timeout = window.setTimeout(() => finish(new Error('Google privacy messaging did not become ready.')), 10000);
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (error) reject(error);
      else resolve();
    };
    window.googlefc = window.googlefc || { callbackQueue: [] };
    window.googlefc.callbackQueue = window.googlefc.callbackQueue || [];
    window.googlefc.callbackQueue.push({
      CONSENT_API_READY: () => {
        // Provider readiness outlives an individual settings request's timeout.
        // Even an expired callback must establish the single consent subscription.
        if (typeof window.googlefc?.showRevocationMessage !== 'function' || typeof window.__tcfapi !== 'function'
          || !registerConsentListener()) {
          finish(new Error('Google privacy settings are unavailable.'));
          return;
        }
        if (privacySettingsAwaitingReadiness) {
          privacySettingsAwaitingReadiness = false;
          privacySettingsState = 'idle';
          publish();
        }
        finish();
      },
    });
    if (!document.getElementById('countrydle-funding-choices')) {
      const script = document.createElement('script');
      script.id = 'countrydle-funding-choices';
      script.async = true;
      script.src = `https://fundingchoicesmessages.google.com/i/${publisher.slice(3)}?ers=1`;
      script.onerror = () => { script.remove(); finish(new Error('Google privacy messaging could not load.')); };
      document.head.appendChild(script);
    }
  }).catch(error => {
    document.getElementById('countrydle-funding-choices')?.remove();
    cmpPromise = null;
    throw error;
  });
  return cmpPromise;
}

export async function openPrivacySettings(): Promise<void> {
  privacySettingsState = 'opening';
  privacySettingsAwaitingReadiness = false;
  let messagingReady = false;
  publish();
  try {
    if (isPublisherCapture()) throw new Error('Privacy messaging is disabled during publisher capture.');
    if (adsStarted) {
      leaveAdDocument('/cookie-policy#privacy-settings');
    } else {
      await loadPrivacyMessaging();
      messagingReady = true;
      if (typeof window.googlefc?.showRevocationMessage !== 'function') throw new Error('Google privacy settings are unavailable.');
      window.googlefc.showRevocationMessage();
    }
    privacySettingsState = 'idle';
    publish();
  } catch (error) {
    privacySettingsAwaitingReadiness = !messagingReady;
    privacySettingsState = 'unavailable';
    publish();
    throw error;
  }
}

export function usePrivacySettingsState(): PrivacySettingsState {
  return useSyncExternalStore<PrivacySettingsState>(subscribe, () => privacySettingsState, () => 'idle');
}

export function initializeAdvertisingPolicy() {
  if (initialized || isPublisherCapture()) return;
  initialized = true;
  startAnalytics();
  // Advertising and Google Consent Mode updates require a CMP decision.
  void loadPrivacyMessaging().catch(() => { consent = 'unknown'; publish(); });
  // History interception runs before React Router. Once ads are active, every page change
  // uses a fresh document, including reviewed -> loading/unreviewed blog transitions.
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = originalHistory[method];
    window.history[method] = (state: unknown, unused: string, url?: string | URL | null) => {
      const target = url == null ? new URL(window.location.href) : new URL(url, window.location.href);
      if (adsStarted && (target.pathname + target.search !== adsDocument)) {
        leaveAdDocument(target.href, method === 'replaceState');
        return;
      }
      original(state, unused, url);
      if (target.pathname + target.search !== editorialPage) editorialEligible = false;
      publish();
    };
  }
  window.addEventListener('popstate', () => {
    if (adsStarted && pageKey() !== adsDocument) leaveAdDocument(window.location.href, true);
    else {
      if (editorialPage !== pageKey()) editorialEligible = false;
      publish();
    }
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted && adsStarted) leaveAdDocument(window.location.href, true);
  });
  if (routePath(window.location.pathname) === '/cookie-policy' && window.location.hash === '#privacy-settings') {
    // Failure is retained in subscribed state even if no privacy button has mounted yet.
    void openPrivacySettings().catch(() => { /* The privacy controls consume the stored failure. */ });
  }
}

function loadAds() {
  if (!eligible() || adsStarted) return;
  adsStarted = true;
  adsDocument = pageKey();
  const script = document.createElement('script');
  script.id = 'countrydle-adsense';
  script.dataset.countrydleAd = 'script';
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${publisher}`;
  script.onload = () => { if (eligible() && adsDocument === pageKey()) { scriptReady = true; publish(); } };
  script.onerror = () => { scriptReady = false; publish(); };
  document.head.appendChild(script);
}

export function useAdvertisingPolicy() {
  useSyncExternalStore(subscribe, () => revision, () => 0);
  const location = useLocation();
  const capture = isPublisherCapture();
  const contentRoute = isPublicRoute(location.pathname) || (requiresLoadedContent(routePath(location.pathname)) && editorialEligible && editorialPage === location.pathname + location.search);
  const allowed = eligible(location.pathname, location.pathname + location.search);
  useEffect(() => {
    if (!capture && configured && contentRoute) void loadPrivacyMessaging().catch(() => { consent = 'unknown'; publish(); });
    if (allowed) loadAds();
  }, [capture, contentRoute, allowed]);
  return { eligible: allowed, configured, consent, scriptReady, capture };
}
export function useAdvertisingEligibility(): boolean {
  return useAdvertisingPolicy().eligible;
}
export function getAdvertisingUnit(placement: string): { client: string; slot: string } | null {
  if (!configured || !Object.hasOwn(placements, placement)) return null;
  return { client: publisher, slot: placements[placement] };
}
export function requestAdvertisingUnit(element: HTMLElement, placement: string): boolean {
  if (!eligible() || !scriptReady || !getAdvertisingUnit(placement) || !element.isConnected || element.dataset.adsbygoogleStatus) return false;
  try {
    (window.adsbygoogle ||= [] as Record<string, never>[]).push({});
    return true;
  } catch {
    return false;
  }
}
