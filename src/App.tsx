import { loadDeals } from './lib/analyze';
import { adoptLinkedDeal } from './lib/roadmapState';
import AccountPage, { AccountBar } from './components/AccountPage';
import { clearEarlyRedemptionEnds, settleHomes, settleAllSteps } from './lib/dealStage';
import { continueAsGuest, useAccountRuntime } from './lib/account';
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import WelcomeGate, { StateBar } from './components/WelcomeGate';
import { useMyState } from './lib/myState';
import { stateByCode, type StateCode } from './lib/regions';
import { currentRoute, isAppLink, navigate, onNavigate, replaceAddress, rewriteAppLinks, toPath, upgradeLegacyHash } from './lib/nav';
import PageErrorBoundary from './components/PageErrorBoundary';
import { prerendered, releasePrerender } from './lib/firstPaint';
import { strategyBySlug } from './lib/strategies';
import HomePage from './components/HomePage';
import SiteHeader from './components/SiteHeader';
import { proGuideByKey } from './lib/proGuide';
import { lessonByKey } from './lib/lessons';
import { topicBySlug } from './lib/deep/propertyTopics';
import { planParam, prefillParam, type Plan, type Prefill } from './lib/analyze';
import type { AlertsMode } from './components/AlertsPage';
import RoleNotice from './components/RoleNotice';
import { ASTERISK_NOTE, ROLE_SHORT } from './lib/disclaimers';
import { isCategory, type Category } from './lib/pros';
import { SALE_TYPE_LABEL } from './lib/rules';
import { STATUS } from './lib/status';
import type { AcquisitionStatus, SaleType } from './types';
import { outboundAction, sitePageFor } from './lib/siteStats';
import { parseClass, type ClassFilter } from './lib/propertyClass';
import { trackAction, trackPage } from './lib/track';
import { useSiteFeatures } from './lib/siteFeatures';

// Each page loads its own code when first opened, so the first visit downloads only what it shows.
// After a new deploy an open tab may ask for a page file that no longer exists: reload once to get the new files.
const RELOAD_KEY = 'deedowl.chunk-reload';
/** Session storage, or null where the browser blocks site storage (reading it can throw). */
const session = () => { try { return window.sessionStorage; } catch { return null; } };
function page<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().then((m) => { try { session()?.removeItem(RELOAD_KEY); } catch { /* blocked */ } return m; }).catch((err: unknown) => {
    let tried = true; // storage blocked: don't risk a reload loop
    try { const st = session(); if (st) { tried = st.getItem(RELOAD_KEY) === '1'; if (!tried) st.setItem(RELOAD_KEY, '1'); } } catch { /* blocked */ }
    if (!tried) { window.location.reload(); return new Promise<{ default: T }>(() => {}); }
    throw err;
  }));
}
const StrategyPage = page(() => import('./components/StrategyPage'));
const SearchPage = page(() => import('./components/SearchPage'));
const PropertyPage = page(() => import('./components/PropertyPage'));
const AboutPage = page(() => import('./components/AboutPage'));
const LivePage = page(() => import('./components/LivePage'));
const PreForeclosurePage = page(() => import('./components/PreForeclosurePage'));
const ShortSalesPage = page(() => import('./components/ShortSalesPage'));
const BankOwnedPage = page(() => import('./components/BankOwnedPage'));
const BusinessAssetsPage = page(() => import('./components/BusinessAssetsPage'));
const FindAProPage = page(() => import('./components/FindAProPage'));
const AdminPage = page(() => import('./components/AdminPage'));
const AdvertisePage = page(() => import('./components/AdvertisePage'));
const AdvertiseApplyPage = page(() => import('./components/AdvertiseApplyPage'));
const ApplicationConfirmPage = page(() => import('./components/ApplicationConfirmPage'));
const FinancingPage = page(() => import('./components/FinancingPage'));
const ProProfilePage = page(() => import('./components/ProProfilePage'));
const AdvertiserPage = page(() => import('./components/AdvertiserPage'));
const PrivacyPage = page(() => import('./components/PrivacyPage'));
const TermsPage = page(() => import('./components/TermsPage'));
const LessonPage = page(() => import('./components/LessonPage'));
const ReadingPage = page(() => import('./components/ReadingPage'));
const PropertyTypePage = page(() => import('./components/PropertyTypePage'));
const LearnPage = page(() => import('./components/LearnPage'));
const DecidePage = page(() => import('./components/DecidePage'));
const FindDealsPage = page(() => import('./components/FindDealsPage'));
const AnalyzePage = page(() => import('./components/AnalyzePage'));
const PracticePage = page(() => import('./components/PracticePage'));
const DealJourneyPage = page(() => import('./components/DealJourneyPage'));
const PracticeScenarioPage = page(() => import('./components/PracticeScenarioPage'));
const RentalCasePage = page(() => import('./components/RentalCasePage'));
const DrillPage = page(() => import('./components/DrillPage'));
const ToolkitPage = page(() => import('./components/ToolkitPage'));
const PlaybookPage = page(() => import('./components/PlaybookPage'));
const DealsPage = page(() => import('./components/DealsPage'));
const DealPacketPage = page(() => import('./components/DealPacketPage'));
const HomeownerHelpPage = page(() => import('./components/HomeownerHelpPage'));
const GuidesPage = page(() => import('./components/GuidesPage'));
const AlertsPage = page(() => import('./components/AlertsPage'));

type Route =
  | { page: 'home' }
  | { page: 'account' }
  | { page: 'search'; q: string; types: SaleType[]; statuses: AcquisitionStatus[]; cls: ClassFilter }
  | { page: 'property'; id: string; section?: string }
  | { page: 'about'; section?: string }
  | { page: 'live' }
  | { page: 'preforeclosures'; q: string; section?: string }
  | { page: 'shortsales'; section?: string }
  | { page: 'bankowned'; section?: string }
  | { page: 'businessassets'; section?: string }
  | { page: 'findpro'; section?: string }
  | { page: 'financing'; q: string }
  | { page: 'pro'; id: string }
  | { page: 'advertise' }
  | { page: 'apply'; category: Category | null }
  | { page: 'applicationConfirm'; token: string }
  | { page: 'admin' }
  | { page: 'advertiser'; token: string | null }
  | { page: 'privacy'; section?: string }
  | { page: 'terms'; section?: string }
  | { page: 'analyze'; plan?: Plan; prefill?: Prefill }
  | { page: 'learn' }
  | { page: 'lesson'; key: string; section?: string; state?: StateCode }
  | { page: 'reading' }
  | { page: 'propertyType'; slug: string }
  | { page: 'strategy'; slug?: string }
  | { page: 'decide' }
  | { page: 'finddeals' }
  | { page: 'deals' }
  | { page: 'dealPacket'; id: string; section?: string }
  | { page: 'homeowner' }
  | { page: 'guides'; q: string }
  | { page: 'alerts'; mode: AlertsMode; token: string; welcome: boolean; add?: string }
  | { page: 'playbook'; key?: string; section?: string }
  | { page: 'practice'; sale?: string }
  | { page: 'practiceRun'; id: string; stage?: string }
  | { page: 'practiceCase'; stage?: string }
  | { page: 'practiceDeal'; chapter?: string }
  | { page: 'drill'; id: string }
  | { page: 'toolkit'; section?: string }
  | { page: 'notFound' };

// The route is the page's path (see lib/nav.ts); "#/" links are opened as paths.
const hashPath = currentRoute;

function parseHash(): Route {
  const full = hashPath();
  const [h, query = ''] = full.split('?');
  let params = new URLSearchParams();
  try {
    params = new URLSearchParams(query);
  } catch {
    /* ignore malformed query */
  }
  const q = params.get('q')?.slice(0, 100) ?? '';
  // Only known sale types / statuses are accepted from the URL.
  const list = (k: string) => (params.get(k) ?? '').split(',').filter(Boolean);
  if (h === '') return { page: 'home' };
  if (h === 'account') return { page: 'account' };
  if (h === 'search') {
    return {
      page: 'search',
      q,
      types: list('type').filter((t): t is SaleType => Object.prototype.hasOwnProperty.call(SALE_TYPE_LABEL, t)),
      statuses: list('status').filter((t): t is AcquisitionStatus => Object.prototype.hasOwnProperty.call(STATUS, t)),
      cls: parseClass(params.get('class')),
    };
  }
  const m = h.match(/^property\/([^/]+)(?:\/([a-z-]+))?$/);
  if (m) return { page: 'property', id: m[1], section: m[2] };
  // Pages split into sections take an optional /section suffix.
  const sub = h.match(/^(about|pre-foreclosures|short-sales|bank-owned|business-assets|disclaimer|privacy|terms)(?:\/([a-z-]+))?$/);
  if (sub?.[1] === 'about') return { page: 'about', section: sub[2] };
  if (h === 'live') return { page: 'live' };
  if (sub?.[1] === 'pre-foreclosures') return { page: 'preforeclosures', q, section: sub[2] };
  if (sub?.[1] === 'short-sales') return { page: 'shortsales', section: sub[2] };
  if (sub?.[1] === 'bank-owned') return { page: 'bankowned', section: sub[2] };
  if (sub?.[1] === 'business-assets') return { page: 'businessassets', section: sub[2] };
  // Your deal team (the Your team tab): #/pros, and #/pros/<kind of professional>. Other #/pros/<id> are advertiser profiles.
  const fp = h.match(/^(?:pros|find-a-pro)(?:\/([a-z_]+))?$/);
  if (fp && (!fp[1] || fp[1] === 'all' || fp[1] === 'build' || proGuideByKey(fp[1]))) return { page: 'findpro', section: fp[1] };
  // The old license-check page now lands on the agent section of Your team.
  if (h === 'agents' || h === 'agents/short-sales') return { page: 'findpro', section: 'agent' };
  if (h === 'financing') return { page: 'financing', q };
  const pro = h.match(/^pros\/([A-Za-z0-9]{1,64})$/);
  if (pro) return { page: 'pro', id: pro[1] };
  if (h === 'advertise') return { page: 'advertise' };
  const apply = h.match(/^(?:advertise\/apply(?:\/([a-z_]+))?|agents\/join)$/);
  if (apply) return { page: 'apply', category: h === 'agents/join' ? 'agent' : isCategory(apply[1]) ? apply[1] : null };
  const confirm = h.match(/^advertise\/confirm(?:\/([A-Za-z0-9_-]+))?$/);
  if (confirm) return { page: 'applicationConfirm', token: confirm[1] ?? '' };
  if (h === 'admin') return { page: 'admin' };
  if (h === 'calculator' || h === 'analyze') return { page: 'analyze', plan: planParam(params.get('plan')), prefill: prefillParam(params) };
  if (h === 'learn') return { page: 'learn' };
  const lesson = h.match(/^learn\/([a-z-]{1,30})$/);
  if (h === 'learn/reading') return { page: 'reading' };
  const strat = h.match(/^learn\/strategies(?:\/([a-z-]{1,40}))?$/);
  if (strat && (!strat[1] || strategyBySlug(strat[1]))) return { page: 'strategy', slug: strat[1] };
  const ptype = h.match(/^learn\/types\/([a-z-]{1,30})$/);
  if (ptype && topicBySlug(ptype[1])) return { page: 'propertyType', slug: ptype[1] };
  if (lesson && lessonByKey(lesson[1])) {
    const section = params.get('section') ?? '';
    const state = stateByCode(params.get('state') ?? '')?.code as StateCode | undefined;
    return { page: 'lesson', key: lesson[1], section: /^[a-z0-9-]{1,80}$/.test(section) ? section : undefined, state };
  }
  if (h === 'decide') return { page: 'decide' };
  if (h === 'find-deals') return { page: 'finddeals' };
  if (h === 'deals') return { page: 'deals' };
  const packet = h.match(/^deals\/packet\/(d[a-z0-9]{1,20})(?:\/(plan|dates|cash|evidence|pros|decision|owned|sale-day|next))?$/);
  if (packet) return { page: 'dealPacket', id: packet[1], section: packet[2] };
  if (h === 'homeowner-help') return { page: 'homeowner' };
  if (h === 'guides') return { page: 'guides', q };
  const al = h.match(/^alerts(?:\/(confirm|manage|unsubscribe)(?:\/([A-Za-z0-9._-]{1,100}))?)?$/); // no token: the page reads it from this tab
  if (al) return { page: 'alerts', mode: (al[1] as AlertsMode | undefined) ?? 'signup', token: al[2] ?? '', welcome: params.get('welcome') === '1', add: params.get('add')?.slice(0, 210) ?? undefined };
  if (h === 'practice') {
    const sale = params.get('sale') ?? undefined;
    return { page: 'practice', sale: sale && /^[a-z]{2,12}$/.test(sale) ? sale : undefined };
  }
  const tk = h.match(/^toolkit(?:\/(buy-box|cash|team|paperwork|roadmap|backup|next))?$/);
  if (tk) return { page: 'toolkit', section: tk[1] };
  const drill = h.match(/^practice\/drills\/([a-z0-9-]{2,40})$/);
  if (drill) return { page: 'drill', id: drill[1] };
  if (h === 'practice/drills') return { page: 'practice' };
  const pd = h.match(/^practice\/deal(?:\/([a-z-]{2,30}))?$/);
  if (pd) return { page: 'practiceDeal', chapter: pd[1] };
  const pc = h.match(/^practice\/case(?:\/([a-z-]{2,20}))?$/);
  if (pc) return { page: 'practiceCase', stage: pc[1] };
  const pr = h.match(/^practice\/([a-z]{2,12}-[a-z-]{2,30})(?:\/([a-z]{2,20}))?$/);
  if (pr) return { page: 'practiceRun', id: pr[1], stage: pr[2] };
  const pb = h.match(/^playbooks(?:\/([a-z]+)(?:\/([a-z-]+))?)?$/);
  if (pb) return { page: 'playbook', key: pb[1], section: pb[2] };
  if (sub?.[1] === 'disclaimer') {
    // Merged into How DeedOwl works: show it at its own address, so there's one page for search engines.
    if (typeof window !== 'undefined') replaceAddress(`/about${sub[2] ? `/${sub[2]}` : ''}`);
    return { page: 'about', section: sub[2] };
  }
  if (sub?.[1] === 'privacy') return { page: 'privacy', section: sub[2] };
  if (sub?.[1] === 'terms') return { page: 'terms', section: sub[2] };
  const adv = h.match(/^advertiser(?:\/login\/([A-Za-z0-9_-]+))?$/);
  if (adv) return { page: 'advertiser', token: adv[1] ?? null };
  return { page: 'notFound' };
}

/** After an in-app page change, move focus to the new page once it has rendered (a lazy page can take a moment): to
 *  its main heading, or, when the page scrolled to a section, to that section's heading (so the next Tab stays there).
 *  Focus a page set itself (a field, a step) is left alone; focus left behind in the header or footer is moved. */
function focusNewPage(backOrForward = false) {
  let tries = 0;
  let seen = false;
  // The page being left: its heading may still be there for a moment while the new page loads.
  const old = document.querySelector<HTMLElement>('main h1');
  const go = () => {
    const a = document.activeElement;
    if (a && a !== document.body && document.contains(a) && a.closest('main')) return;
    const h = document.querySelector<HTMLElement>('main h1');
    // (The same heading can stay when only the section changes, so it counts after a few tries.)
    // (Up to about 8 seconds: a page's code can be slow to load on a phone.)
    if (!h || (h === old && tries < 6)) { if (tries++ < 160) setTimeout(go, 50); return; }
    // One more short wait once the page is there: a page scrolls to its section just after it renders.
    if (!seen) { seen = true; setTimeout(go, 120); return; }
    const tries2: HTMLElement[] = [];
    // Back and Forward restore where you were: deep in the page, focus stays put (the title is off screen); near the
    // top, it goes to the title.
    if (backOrForward && window.scrollY > 40) {
      // Deep in the page: the first section heading in view below the sticky header (never a card's name), so a screen
      // reader says where you are and the next Tab continues from there; else the title.
      const top = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
      // Only what's really shown and not covered (by the sticky header, say): not inside a closed <details>, hidden or
      // aria-hidden, and on top at its own spot; each tried until focus sticks.
      const seen = (x: HTMLElement) => {
        if (!((typeof x.checkVisibility === 'function' ? x.checkVisibility() : x.offsetParent !== null) && !x.closest('[hidden], [aria-hidden="true"]'))) return false;
        const r = x.getBoundingClientRect();
        if (!(r.height > 0 && r.top >= top && r.top < window.innerHeight * 0.7)) return false;
        const at = document.elementFromPoint(Math.min(r.left + 6, window.innerWidth - 1), r.top + Math.min(r.height / 2, 10));
        return !!at && (x === at || x.contains(at));
      };
      const tryFocus = (els: HTMLElement[]) => {
        for (const t of els.slice(0, 6)) {
          if (t.tagName !== 'SUMMARY' && t.tagName !== 'A' && t.tagName !== 'BUTTON' && !t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
          t.focus({ preventScroll: true });
          if (document.activeElement === t) return true;
        }
        return false;
      };
      // The topmost heading, link or button in view, so the next Tab continues from where you are (not below it).
      const topOf = (x: HTMLElement) => x.getBoundingClientRect().top;
      if (tryFocus([...document.querySelectorAll<HTMLElement>('main h2, main summary, main h3, main a[href], main button')].filter(seen).sort((x, y) => topOf(x) - topOf(y)))) return;
      // Else the section heading just above the view.
      const above = [...document.querySelectorAll<HTMLElement>('main h2, main summary')].filter((x) => { const r = x.getBoundingClientRect(); return r.height > 0 && r.top < top; }).pop();
      if (above) {
        if (above.tagName !== 'SUMMARY' && !above.hasAttribute('tabindex')) above.setAttribute('tabindex', '-1');
        above.focus({ preventScroll: true });
        if (document.activeElement === above) return;
      }
    }
    // The section the address names (/toolkit/cash, /playbooks/…/<section>, ?section=…): its heading, whether the page
    // scrolled to it or opened it in place (the title doesn't change then).
    const q = new URLSearchParams(window.location.search).get('section');
    const segs = window.location.pathname.split('/').filter(Boolean);
    const sec = !backOrForward && (q || segs.length > 1) ? document.getElementById(q ?? segs[segs.length - 1]) : null;
    // (A heading only screen readers see is skipped: the page title already names that section.)
    // The section's own first heading; one only screen readers see means the title already names it: the title then.
    const first = sec && sec.closest('main') ? (sec.matches('h2, h3, summary') ? sec : sec.querySelector<HTMLElement>('h2, h3, summary')) : null;
    const head = first && !first.classList.contains('sr-only') ? first : null;
    if (head) tries2.push(head);
    // Scrolled to a section with no id of its own: the first section heading in view (never a card's name).
    else if (!backOrForward && window.scrollY > 40) tries2.push(...[...document.querySelectorAll<HTMLElement>('main h2, main summary')].filter((x) => { const r = x.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.top < window.innerHeight * 0.6; }).slice(0, 3));
    tries2.push(h);
    // The first one that takes focus (a heading can refuse it).
    for (const t of tries2) {
      if (t.tagName !== 'SUMMARY' && !t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
      t.focus({ preventScroll: true });
      if (document.activeElement === t) return;
    }
  };
  setTimeout(go, 60);
}

export default function App() {
  const features = useSiteFeatures();
  const account = useAccountRuntime(!!features?.accounts);
  const [chosenState] = useMyState();
  const [route, setRoute] = useState<Route>(parseHash);
  const [path, setPath] = useState(hashPath);
  // Counts real navigations. Search rewrites its own URL (replaceState) as filters change, so the route
  // alone can look unchanged when someone clicks back to plain #/search; this makes that a fresh page.
  const [nav, setNav] = useState(0);
  // The prerendered first page is only right until the reader moves to another page.
  useEffect(() => { if (nav > 0) releasePrerender(); }, [nav]);

  useEffect(() => { try { settleHomes(); clearEarlyRedemptionEnds(); for (const d of loadDeals()) settleAllSteps(`analyzed:${d.id}`); } catch { /* storage unavailable */ } }, []);
  useEffect(() => {
    const onNav = (e?: Event) => {
      releasePrerender(); // the first page's prerendered copy belongs to that page only
      upgradeLegacyHash(); // an old "#/x" address set by anything still writing hashes
      setRoute(parseHash());
      setPath(hashPath());
      setNav((n) => n + 1);
      window.scrollTo(0, 0);
      // A screen reader or keyboard user lands on the new page's title (focus would otherwise drop to the page body).
      // Pages that move focus themselves (a step or a field in the address) win: only focus still on the body moves.
      focusNewPage(e?.type === 'popstate');
    };
    // Links inside the app open without reloading the page.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || !isAppLink(a)) return;
      e.preventDefault();
      const to = toPath(a.getAttribute('href')!);
      if (to === `${window.location.pathname}${window.location.search}`) {
        // Already here: a link to a section of this page (e.g. /toolkit/buy-box) scrolls to it; others go to the top.
        // A link to a roadmap step on this page (Continue again): the roadmap opens the step and focuses it.
        if (new URLSearchParams(to.split('?')[1] ?? '').get('step')) { window.dispatchEvent(new CustomEvent('deedowl:navigate')); return; }
        /* (X1s, CL18-3: a link to the step's buttons on this page (My plan's "Not sure where to start?" Start →): it lands again) */
        if (/\/next$/.test(to.split('?')[0])) { window.dispatchEvent(new CustomEvent('deedowl:navigate')); return; }
        const requestedSection = new URLSearchParams(to.split('?')[1] ?? '').get('section');
        const sec = document.getElementById(requestedSection ?? to.split('?')[0].split('/').pop() ?? '');
        for (let p = sec; p; p = p.parentElement) if (p instanceof HTMLDetailsElement) p.open = true;
        if (!sec) return window.scrollTo(0, 0);
        sec.scrollIntoView();
        // Focus follows: to the section's heading, so the next Tab is there (not back at the link).
        const head = sec.matches('h2, h3, summary') ? sec : sec.querySelector<HTMLElement>('h2, h3, summary');
        const t = head ?? sec;
        if (t.tagName !== 'SUMMARY' && !t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
        t.focus({ preventScroll: true });
        return;
      }
      // A step link that names a property opens on that property (only when clicked: a reload keeps your own pick).
      if (/[?&]deal=/.test(to)) adoptLinkedDeal(to.split('?')[1] ?? '');
      navigate(to);
    };
    // Show every "#/x" link as a real "/x" address, now and whenever the page changes.
    rewriteAppLinks();
    const mo = new MutationObserver(() => rewriteAppLinks());
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
    document.addEventListener('click', onClick);
    const off = onNavigate(onNav);
    return () => {
      off();
      mo.disconnect();
      document.removeEventListener('click', onClick);
    };
  }, []);
  // The canonical address follows the page, so a shared or indexed page points at itself.
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    // Same form as the sitemap and the crawlable copies: a trailing slash ("/learn/red-flags/").
    // The old /calculator address shows Analyze, so it points there.
    const pathname = window.location.pathname.replace(/^\/calculator\/?$/, '/analyze/');
    if (link) link.href = `${window.location.origin}${pathname.replace(/\/?$/, '/')}`;
    // A page that doesn't exist shouldn't be indexed.
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (route.page === 'notFound' || route.page === 'account') {
      if (!robots) {
        robots = document.createElement('meta');
        robots.name = 'robots';
        document.head.appendChild(robots);
      }
      robots.content = 'noindex';
    } else robots?.remove();
  }, [path, route.page]);

  // Anonymous site stats: one page view per navigation (section name only), and which kinds of
  // outside sources people go on to check.
  useEffect(() => {
    const page = sitePageFor(route.page);
    if (page) trackPage(page);
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  // Each page gets its own browser-tab title from its main heading (bookmarks, history, screen readers).
  useEffect(() => {
    const set = () => {
      const h1 = document.querySelector('main:not(.prerender-hold) h1')?.textContent?.trim();
      // Still loading (no heading yet): keep the title the page arrived with, rather than the generic one.
      if (route.page !== 'home' && !h1) return;
      document.title = route.page === 'home' ? 'DeedOwl · Learn real estate investing, step by step' : `${h1!.slice(0, 70)} · DeedOwl`;
    };
    const t = window.setTimeout(set, 60);
    // A page whose code is still loading gets its title once its heading appears (watched for a few seconds).
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(set);
    mo?.observe(document.body, { childList: true, subtree: true });
    const stop = window.setTimeout(() => mo?.disconnect(), 8000);
    return () => { window.clearTimeout(t); window.clearTimeout(stop); mo?.disconnect(); };
  }, [path, chosenState]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]');
      const action = a ? outboundAction((a as HTMLAnchorElement).href) : null;
      if (action && sitePageFor(route.page)) trackAction(action);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [route.page]);

  return (
    <div className={`app${route.page === 'home' ? ' app-home' : ''}`}>
      <a className="skip-link" href="#content" onClick={(e) => { e.preventDefault(); const m = document.querySelector('main'); if (m) { m.setAttribute('tabindex', '-1'); m.focus(); } }}>Skip to content</a>
      <SiteHeader key={account.account?.id ?? 'guest'} current={path} nav={nav} />
      <AccountBar />
      <RoleNotice key={account.account?.id ?? 'guest'} />
      <PageErrorBoundary key={`${nav}:${account.account?.id ?? 'guest'}:${account.status === 'locked'}`}>
      <Suspense fallback={prerendered() ? <main className="page prerender-hold" aria-busy="true" dangerouslySetInnerHTML={{ __html: prerendered()! }} /> : <main className="page"><p className="muted" role="status">Loading…</p></main>}>
      {account.status === 'loading' && !['account','privacy','terms','admin','advertiser','apply','applicationConfirm','advertise','alerts'].includes(route.page) ? <main className="page"><h1>Opening your workspace</h1><p role="status">Checking your sign-in and saved work…</p>{!account.account && <button className="btn btn-secondary" onClick={continueAsGuest}>Continue without an account</button>}</main> : account.status === 'locked' && !['account','privacy','terms','admin','advertiser','apply','applicationConfirm','advertise','alerts'].includes(route.page) ? <main className="page"><h1>Keep your unsaved work safe</h1><p>{account.message}</p><a className="btn" href="#/account">Download work or reopen your account</a></main> : !chosenState && route.page === 'home' ? (
        <WelcomeGate />
      ) : <>
      {!chosenState && !['account', 'privacy', 'terms', 'admin', 'advertiser', 'apply', 'applicationConfirm', 'advertise', 'notFound'].includes(route.page) && <StateBar />}
      {route.page === 'home' && <HomePage />}
      {route.page === 'account' && <AccountPage />}
      {route.page === 'notFound' && (
        <main className="page empty-page">
          <img className="owl-empty" src="/logo.svg" alt="" width={128} height={128} />
          <h1>We couldn’t find that page</h1>
          <p>Even owls miss one sometimes. The link may be old or mistyped.</p>
          <p className="row"><a className="btn" href="#/">Go to the home page</a> <a className="btn btn-secondary" href="#/find-deals">Find deals</a></p>
        </main>
      )}
      {route.page === 'search' && (
        <SearchPage key={`${nav}|${route.q}|${route.types}|${route.statuses}|${route.cls}`} initialLocation={route.q} initialSaleTypes={route.types} initialStatuses={route.statuses} initialClass={route.cls} />
      )}
      {route.page === 'property' && <PropertyPage key={route.id} id={route.id} section={route.section} />}
      {route.page === 'about' && <AboutPage section={route.section} />}
      {route.page === 'live' && <LivePage />}
      {route.page === 'preforeclosures' && <PreForeclosurePage key={route.q} initialQuery={route.q} section={route.section} />}
      {route.page === 'shortsales' && <ShortSalesPage section={route.section} />}
      {route.page === 'bankowned' && <BankOwnedPage section={route.section} />}
      {route.page === 'businessassets' && <BusinessAssetsPage section={route.section} />}
      {route.page === 'financing' && <FinancingPage key={route.q} initialLocation={route.q} />}
      {route.page === 'pro' && <ProProfilePage id={route.id} />}
      {route.page === 'advertise' && <AdvertisePage />}
      {route.page === 'apply' && <AdvertiseApplyPage key={route.category ?? ''} initialCategory={route.category} />}
      {route.page === 'applicationConfirm' && <ApplicationConfirmPage token={route.token} />}
      {route.page === 'admin' && <AdminPage />}
      {route.page === 'privacy' && <PrivacyPage section={route.section} />}
      {route.page === 'terms' && <TermsPage section={route.section} />}
      {route.page === 'analyze' && <AnalyzePage plan={route.plan} prefill={route.prefill} />}
      {route.page === 'learn' && <LearnPage />}
      {route.page === 'reading' && <ReadingPage />}
      {route.page === 'propertyType' && <PropertyTypePage slug={route.slug} />}
      {route.page === 'strategy' && <StrategyPage key={route.slug ?? ''} slug={route.slug} />}
      {route.page === 'lesson' && <LessonPage key={`${route.key}:${route.state ?? ''}`} lessonKey={route.key} section={route.section} state={route.state} />}
      {route.page === 'decide' && <DecidePage />}
      {route.page === 'finddeals' && <FindDealsPage />}
      {route.page === 'deals' && <DealsPage />}
      {route.page === 'dealPacket' && <DealPacketPage key={route.id} dealId={route.id} section={route.section} />}
      {route.page === 'homeowner' && <HomeownerHelpPage />}
      {route.page === 'guides' && <GuidesPage key={`${nav}|${route.q}`} initialQuery={route.q} />}
      {route.page === 'alerts' && <AlertsPage key={`${route.mode}${route.token}${route.add ?? ''}`} mode={route.mode} token={route.token} welcome={route.welcome} add={route.add} />}
      {route.page === 'practice' && <PracticePage key={route.sale ?? ''} sale={route.sale} />}
      {route.page === 'toolkit' && <ToolkitPage section={route.section} />}
      {route.page === 'drill' && <DrillPage key={route.id} id={route.id} />}
      {route.page === 'practiceRun' && <PracticeScenarioPage key={route.id} id={route.id} stageKey={route.stage} />}
      {route.page === 'practiceCase' && <RentalCasePage stageKey={route.stage} />}
      {route.page === 'practiceDeal' && <DealJourneyPage chapterKey={route.chapter} />}
      {route.page === 'playbook' && <PlaybookPage key={route.key ?? ''} playbook={route.key} section={route.section} />}
      {route.page === 'advertiser' && <AdvertiserPage key={route.token ?? ''} token={route.token} />}
      {route.page === 'findpro' && <FindAProPage key={route.section ?? ''} section={route.section} />}
      </>}
      </Suspense>
      </PageErrorBoundary>
      <footer className="footer">
        <span className="footer-note">{ROLE_SHORT} Our guides are general education, not legal, tax or financial advice.</span>
        <span className="footer-note">{ASTERISK_NOTE}</span>
        <nav aria-label="Footer">
          {features?.accounts && <a href="#/account">Save work (optional account)</a>}
          {features?.email && <a href="#/alerts">Email alerts</a>}
          <a href="#/homeowner-help">Homeowners: free help</a>
          <a href="#/about">How DeedOwl works</a>
          <a href="#/advertise">For professionals</a>
          <a href="#/privacy">Privacy</a>
          <a href="#/terms">Terms</a>
        </nav>
      </footer>
    </div>
  );
}
