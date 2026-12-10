import { workStorage as localStorage } from './workStorage';
// My plan's own records: your goal in a sentence, the team you've lined up, and what price your cash can support.
// Kept in this browser like the rest of the plan, and included in progress backups.
import { annualDebtService } from './holdCalc';
import { CORE_TEAM, PRO_GUIDES, type ProKey } from './proGuide';

export const GOAL_KEY = 'deedowl.goal.v1';
export const TEAM_LIST_KEY = 'deedowl.teamlist.v1';
/** Fired after My plan's cash or buy box is changed from another part of the page. */
export const PLAN_EVENT = 'deedowl:plan';

export const cleanGoal = (v: unknown) => (typeof v === 'string' ? v.slice(0, 400) : '');

export interface TeamMember {
  name: string;
  contact: string;
  licenseChecked: boolean;
  fees: string;
}
export type TeamList = Partial<Record<ProKey, TeamMember>>;

/** The roles a first purchase usually needs, in the order you'll usually call them. */
export const TEAM_ROLES: ProKey[] = [...CORE_TEAM, ...PRO_GUIDES.map((g) => g.key).filter((k) => !CORE_TEAM.includes(k))];

export function cleanTeamList(v: unknown): TeamList {
  const out: TeamList = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
  for (const k of TEAM_ROLES) {
    const m = (v as Record<string, unknown>)[k];
    if (!m || typeof m !== 'object') continue;
    const o = m as Record<string, unknown>;
    out[k] = { name: str(o.name, 120), contact: str(o.contact, 160), licenseChecked: o.licenseChecked === true, fees: str(o.fees, 200) };
  }
  return out;
}

export interface PriceAssumptions {
  downPct: number; // down payment, % of the price
  closingPct: number; // closing costs, % of the price
  reserveMonths: number; // months of the full payment the lender wants left in the bank
  ratePct: number; // loan rate, yearly
  taxInsPct: number; // property tax and insurance, % of the price per year
}

export const PRICE_DEFAULTS: PriceAssumptions = { downPct: 25, closingPct: 3, reserveMonths: 6, ratePct: 7, taxInsPct: 1.2 };

/** Cash a purchase at `price` takes: down payment, closing costs, and the reserves left in the bank afterward. */
export function cashForPrice(price: number, a: PriceAssumptions) {
  const down = (price * a.downPct) / 100;
  const closing = (price * a.closingPct) / 100;
  const monthly = annualDebtService(price - down, a.ratePct, 30) / 12 + (price * a.taxInsPct) / 100 / 12;
  const reserves = monthly * a.reserveMonths;
  return { down, closing, monthly, reserves, total: down + closing + reserves };
}

/** The highest price (to the nearest $1,000) whose down payment, closing costs and reserves fit your cash; Infinity when the assumptions set no limit. */
export function priceForCash(cash: number, a: PriceAssumptions = PRICE_DEFAULTS): number {
  if (!(cash > 0)) return 0;
  let lo = 0;
  let hi = 20_000_000;
  if (cashForPrice(hi, a).total <= cash) return Infinity; // nothing in these assumptions limits the price (e.g. 0% down, no costs)
  while (hi - lo > 1000) {
    const mid = (lo + hi) / 2;
    if (cashForPrice(mid, a).total <= cash) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo / 1000) * 1000;
}

/** What you told DeedOwl about yourself (Decide and the cash worksheet), as starting numbers for a new deal. */
export interface InvestorProfile {
  loan: 'yes' | 'cash' | 'unsure' | null;
  /** You plan to live in one unit of a 2-to-4-unit building (Decide's borrow answer): owner-occupant loan terms, not an investor's. */
  ownerOccupant?: boolean;
  manager: boolean | null;
  investable: number;
}

export function investorProfile(): InvestorProfile {
  let answers: Record<string, string> = {};
  let investable = 0;
  try {
    const d = JSON.parse(localStorage.getItem('deedowl.decide.v1') ?? 'null') as { answers?: Record<string, string> } | null;
    if (d?.answers && typeof d.answers === 'object') answers = d.answers;
    const c = JSON.parse(localStorage.getItem('deedowl.cash.v1') ?? 'null') as Record<string, number> | null;
    if (c && typeof c === 'object') {
      const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);
      investable = Math.max(0, n(c.savings) - n(c.spending) * n(c.months) - n(c.promised) - n(c.debt));
    }
  } catch {
    /* storage unavailable */
  }
  const b = answers.borrow;
  const h = answers.hands;
  return {
    loan: b === 'cash' ? 'cash' : b === 'live' || b === 'invest' ? 'yes' : b === 'unsure' ? 'unsure' : null,
    manager: h === 'diy' ? false : h === 'hire' || h === 'none' ? true : null,
    investable,
    ...(b === 'live' ? { ownerOccupant: true } : {}),
  };
}

/** The down payment (% of price) you set in the cash worksheet's planning estimates, or null if you never changed them. */
export function worksheetDownPct(): number | null {
  try {
    // The worksheet's own copy, else the one saved with the buy box (where the worksheet's price went).
    const e = JSON.parse(localStorage.getItem('deedowl.cash.estimates.v1') ?? 'null') as { downPct?: unknown } | null;
    const box = JSON.parse(localStorage.getItem('deedowl.buybox.v1') ?? 'null') as { priceAssumptions?: { downPct?: unknown } } | null;
    const d = e?.downPct ?? box?.priceAssumptions?.downPct;
    // 100% down is no loan at all, and our own 25% example isn't yours: both leave the loan field to the cash/loan answer.
    return typeof d === 'number' && Number.isFinite(d) && d >= 0 && d < 100 && d !== PRICE_DEFAULTS.downPct ? d : null;
  } catch {
    return null;
  }
}

/** Starting numbers for a new rental analysis from your profile; nothing here is an approved loan term. */
/** Commercial income's loan for a listed building, from your plan: a borrower starts at a common 75% (less when your
 * cash worksheet puts more down), paying cash at 0. Used by Analyze, so its cash need matches My plan's price limit. */
export function commercialLoanStart(p: InvestorProfile, offer: boolean): number | null {
  if (!offer) return null;
  if (p.loan === 'cash') return 0;
  if (p.loan !== 'yes') return null;
  const wd = worksheetDownPct();
  return wd !== null ? Math.min(75, Math.round((100 - wd) * 100) / 100) : 75;
}

export function commercialProfileStart(p: InvestorProfile, offer: boolean): Record<string, number> {
  const loan = commercialLoanStart(p, offer);
  return loan === null ? {} : { loanPct: loan };
}

export function profileStart(p: InvestorProfile, offer: boolean): Record<string, number> {
  const out: Record<string, number> = {};
  if (p.loan === 'cash') out.loanPct = 0;
  // Living in it: owner-occupant loans can need less down, so the lender's figure goes in, not an investor's 75%;
  // and you're on site, so no manager is assumed.
  // The down payment you set in the cash worksheet sets the loan, so My plan's price limit and Analyze agree.
  else if (p.loan === 'yes' && offer && worksheetDownPct() !== null) out.loanPct = Math.round((100 - worksheetDownPct()!) * 100) / 100;
  else if (p.loan === 'yes' && offer && !p.ownerOccupant) out.loanPct = 75;
  if (p.ownerOccupant) out.managementPct = 0; // you live there: on site
  else if (p.manager === true) out.managementPct = 8;
  else if (p.manager === false) out.managementPct = 0;
  if (offer && p.investable > 0) out.cashAvailable = Math.round(p.investable);
  return out;
}
