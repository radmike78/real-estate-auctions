import { ASTERISK_NOTE } from './disclaimers';
import { readConfirmed, saveConfirmed } from './calcConfirmation';
import { workStorage as localStorage } from './workStorage';
// The deal packet: one page per property you're analyzing that pulls together everything a decision needs and says
// what's still missing. Most of it comes from what's already saved (the deal, its calculators, its evidence log,
// your goal, buy box and team). This file adds the few things nothing else stores: whether it fits your buy box and
// why, the deal's key dates, your questions to professionals and their answers, your earnest money, and the reason
// for your decision with any conditions still open. Kept only in this browser, like the rest.
import { kindLabel, loadDeals, onDealChanged, SALE_KINDS, type Deal } from './analyze';
import { loadOwned } from './owned';
import { costsAtBid, maxSafeBid, offerInputs, redemptionOutcome, ruleOf, totalMonths, proposedPriceOf, resultAtPrice, requiredProfit, sanitizeInputs, stressCases, unenteredCosts, BLANK_INPUTS, DRAW_NOTE, type BidInputs } from './bidCalc';
import { offeredRedemptionRules, redemptionChoicesFor, redemptionPresetsFor } from './stateCosts';
import { cleanBuyBox, EMPTY_BUY_BOX, LIEN_STRATEGY, type BuyBox } from './toolkit';
import { areasFor, GATES, loadLog } from './evidence';
import { commercialAtPrice, commercialMaxBid, COMMERCIAL_DEFAULTS, rentAtPrice, rentStress, RENT_DEFAULTS, LIEN_DEFAULTS, lienYield, sanitizeNumbers, withoutOldValueExample, refiOnExampleValue, refiValueWords, withPlanCash, dscrText, capText, noRealisticPrice, noRealisticAdvice, cashAndPropertyWeak, fhaMonthlyMi, type CommercialInputs, type LienInputs, type RentInputs } from './holdCalc';
import { cleanGoal, GOAL_KEY, investorProfile } from './myPlan';
import { PLAYBOOKS } from './playbooks';
import { proGuideByKey, type ProKey } from './proGuide';
import { countyName } from './regions';
import { dealProgress } from './roadmapState';
import { azCourtPayOpen, azCourtRowOverdue, cancelLeadRow, rescindFollowUp, alsoDueRowsFor, stateNextDay, azCancelFirst, txTypedPast, txTypedAhead, txTypedRowWords, caHoaStillRuns, caHoaPastSafe, caHoaPastWords, caRedeemedSettled, redeemedWhoShown, caCourtAsking, caCourtCertIn, caPickBetween, caPickWindow, caPickAhead, caPickPast, caPastEnds, caPickRowName, caWindowEnds, CA_COURT_END_WORDS, holdMonths, deedDay, rentWaitsForDeed, withEffectiveWindows, sidClosedNote, sidLastOpen, lienPayLater, lienRowUnsure, washoeOpenDay, nvLienDue, irsPayLater, irsPaidLate, irsMonthEnd, lawWindowEnd, deedDateMissing, noDeedDate, windowBeforeDeed, deedRecordedOn, officialRow, officialFirst, alsoDueText, siteSidFirst, sidFutureOpen, sidUnasked, sidAnswered, DEED_ROWS, wayOf, NO_SID_ROW, soldOf, lawRedemptionEnd, withEffectiveEnd, redemptionEnd as redemptionEndFor, redeemedDeal, redemptionOver, dayOf, readerDay, SEALED_ROW, sidBeforePay, treasurerGave, taxPayState, sidFirst, saleOverFor, sealedDay, nvNow, dealNextTask, nvPayDays, paidAtWin, paymentPassed, sellerName, sellerShort, sealedBid, stageLabel, stageOf, afterSale, remindable, behindStage, finishedDeal, prettyDay, redemptionEndFrom, DEED_AFTER_WAIT, redemptionPast, beforeDeed, paidIn, saleOver, liveIn, sidState, forCalendar, notYet, earlyDeedEnd, EARNEST_BACK, recordParts, certificateFirst, REDEEMED_ROW, redeemedIn, contingencyFirst, beforeWhat, firstFullMonth, redeemingNow, TITLE_REVIEWED, INSURED_ROW, WALKTHROUGH_ROW, SID_AFFIDAVIT_SENT, redeemedRowShown, caRedeemedAfterSale, caHoaEndWords, recordLeads, recordLeadsPress, withoutAlso, azOwnerNext, AZ_TURNS, type PlanTask } from './dealStage';

export type Fit = '' | 'fits' | 'no' | 'more';
export const FIT_LABEL: Record<Exclude<Fit, ''>, string> = { fits: 'Fits my buy box', no: 'Doesn’t fit', more: 'Need more evidence' };

export interface PacketDate {
  /** YYYY-MM-DD */
  when: string;
  what: string;
  who: string;
  /** Confirmed handled; older entries stay open until the user reviews them. */
  resolved?: boolean;
  /** A row the reader added with “Add a date”: their own reminder, whatever its name, unless they said which of the sale's own dates it is (as). */
  own?: boolean;
  /** The sale's own date a reader's row stands for, chosen by the reader (“This is the sale's Sale day”). */
  as?: string;
  /** as was set because the reader typed the date's exact name (not by pressing “Yes”): it lasts while the name still reads as that date. */
  asAuto?: boolean;
  /** The reader said it's their own reminder (“It’s my own reminder instead”): its name isn't matched again. */
  notAs?: boolean;
  /** The roadmap step that ticked this row ("~step": it was already handled when the step was marked). */
  step?: string;
  /** calows25, T34-F1: the redemption payoff row, kept through a rename while the reader edits its name (redeemedRowEdit). */
  redeem?: boolean;
  /** xs1, T35-F2: on the redemption payoff row, the stage the deal had when "Someone redeemed it" was pressed, so its Undo
   *  puts the deal back there. */
  from?: string;
}

export interface PacketQA {
  /** A team role key (agent, lender, title, attorney, inspector, insurance), or 'other'. */
  role: string;
  q: string;
  a: string;
  /** YYYY-MM-DD the answer came in. */
  on: string;
}

export interface PacketData {
  fit: Fit;
  fitWhy: string;
  dates: PacketDate[];
  /** Explicit review against the contract or notice for this deal stage. */
  calendarReviewedFor?: string;
  qa: PacketQA[];
  /** Earnest money (or a bidder deposit) you'll put up when you commit; 0 when not known yet. */
  earnest: number;
  /** Separate fee, if applicable; credit is entered only after confirmation from the settlement professional. */
  optionFee?: number;
  depositCredit?: number;
  decisionWhy: string;
  conditions: string;
  /** The sale was postponed: its date (and the registration and payment dates) were cleared for the new ones. */
  postponedSale?: boolean;
  /** A sealed-bid sale: the sale date the bid deadline was filled in from (the deadline follows it while unchanged). */
  sealedFor?: string;
}

export const EMPTY_PACKET: PacketData = { fit: '', fitWhy: '', dates: [], qa: [], earnest: 0, decisionWhy: '', conditions: '' };

/** A count of dates cannot establish that all applicable deadlines have been reviewed. */
/** A date that applies only if something happens (its name says “(if …)”): it can stay undated. */
const ifOnly = (what: string) => /\(if /.test(what);
/** A packet row is this date, even renamed by the reader: its name starts with the date's own (without any “(if …)”). */
/** Other names a closing row goes by in Nevada (close of escrow, COE, settlement). */
const CLOSING_ALIAS = /^(close of escrow|coe|settlement)(\s*($|[(:–—-]|\d)|\s+(on|at|date|day)\b)/i;
const closingAlias = (rowWhat: string, name: string) => /^closing$/i.test(dateBase(name)) && CLOSING_ALIAS.test(rowWhat.trim());
const curly = (s: string) => s.replace(/'/g, '’');
// (A one-word event name, such as Closing or Registration, matches any row that starts with it, except a reader's own
//  task named after it: "Closing costs: ask title" or "Registration of my LLC" is the reader's date, not the sale's.)
const OWN_TASK = /^(closing\s*:?\s*(costs?|statements?|disclosures?|documents?|docs|funds|fees?|package|binder|checklist|walk-?through)|(bidder )?registration\s*:?\s*(of|for (my|our))|bidder registration\s+of)\b/i;
/** A date row, or just its name. */
export type RowRef = string | { what: string; own?: boolean; as?: string; notAs?: boolean };
/** The name a row is matched by: its own name, or for a row the reader added, the sale's date they said it is (none: it's their own reminder). */
// (A row the reader added is always their own reminder: the sale's dates come only from the site's rows, which the
//  reader edits; "Add the usual dates that are missing" adds any the packet lacks.)
const matchText = (r: RowRef): string | null => (typeof r === 'string' ? r : r.own ? null : r.what);
// (A row the reader added is the sale's own event only when named exactly as it: the name, optionally "deadline",
//  "date", "day" or "due", then nothing, a date, or a dated note in parentheses. "Sale day prep", "Payment deadline for HOA dues" and
//  "Closing day walk-through" are the reader's own reminders.)
// (A row the reader added stays their own reminder until they say which of the sale's dates it is. The page offers
//  that choice when the name reads like one: it starts with the date's name, or the site's full name with its note,
//  and every word after only says when ("Sale day Wednesday 10am", "Closing scheduled Dec 5"). "Sale day prep" or
//  "Payment deadline for HOA dues" gets no offer.)
const WHEN_WORDS = new Set('deadline date day days due moved postponed rescheduled new changed extended to at by on from of est estimated expected tentative approx approximately about if required needed applicable business calendar am pm a m p noon st nd rd th the and or scheduled set pt pst pdt hours hour week weeks after before sale deed monday tuesday wednesday thursday friday saturday sunday mon tue tues wed thu thur thurs fri sat sun tbd instrument inst doc number no'.split(' '));
// (The notes the site's own date names carry, copied by a reader: "(dates count from here)", "(check the notice)".)
const SITE_NOTE = /\((if|only|from the|check the|dates count|worked out|affidavit filed|unpaid lien|it can replace)\b[^)]*\)/g;
const MONTH_WORD = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*$/;
/** A name that reads like the sale's own date (offered as “This is the sale's …”, never applied on its own). */
export const ownNamed = (what: string, name: string) => {
  const t = curly(what.trim()).toLowerCase();
  const base = curly(dateBase(name)).toLowerCase();
  const heads = [curly(name).toLowerCase(), base, ...(/\sday$/.test(base) ? [base.replace(/day$/, 'date')] : [])];
  const head = heads.find((h) => t.startsWith(h) && !/[a-z]/.test(t.charAt(h.length)));
  return head !== undefined && (t.slice(head.length).replace(SITE_NOTE, ' ').match(/[a-z]+/g) ?? []).every((w) => WHEN_WORDS.has(w) || MONTH_WORD.test(w));
};
const eventWord = (rowWhat: string, word: RegExp) => { const t = curly(rowWhat.trim()); return word.test(t) && !OWN_TASK.test(t); };
/** A row that is the sale's registration (renamed or not, "Registration deadline", "Bidder registration online"). */
export const registrationRow = (row: RowRef) => { const w = matchText(row); return w !== null && eventWord(w, /^(bidder )?registration\b/i); };
const closingRow = (rowWhat: string) => closingAlias(rowWhat, 'Closing') || eventWord(rowWhat, /^closing\b/i);
export const sameDate = (row: RowRef, name: string) => {
  const rowWhat = matchText(row);
  if (rowWhat === null) return false;
  if (/^(bidder )?registration$/i.test(dateBase(name))) return registrationRow(rowWhat);
  if (/^closing$/i.test(dateBase(name))) return closingRow(rowWhat);
  return closingAlias(rowWhat, name) || curly(rowWhat.trim().toLowerCase()).startsWith(curly(dateBase(name).toLowerCase()));
};
/** A date's name without its trailing note in parentheses ("Bidder registration (if required)" -> "Bidder registration"). */
const dateBase = (name: string) => name.replace(/\s*\([^)]*\)$/, '');
/** A row that is this event itself, not another date that starts with its words ("Closing Disclosure received" isn't
 *  "Closing"): after the name, only the end, a note in parentheses, a colon or dash, a date or "on"/"at". */
export const sameEvent = (row: RowRef, name: string) => {
  const rowWhat = matchText(row);
  if (rowWhat === null) return false;
  // (The site's closing row, renamed: any name that starts with Closing except a task named after it.)
  if (/^closing$/i.test(dateBase(name))) return closingRow(rowWhat);
  if (closingAlias(rowWhat, name)) return true;
  const base = dateBase(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${base}(\\s*($|[(:–—-]|\\d)|\\s+(on|at|date|day)\\b)`, 'i').test(rowWhat.trim());
};

/** A date row filled in: its date and who handles it, or (a date that applies only if something happens) left undated. */
export const dateRowComplete = (d: { when: string; what: string; who: string; resolved?: boolean }) => !!d.what.trim() && (!!d.resolved || (!!d.when && (!!d.who.trim() || /^(offer accepted|acceptance|contract signed)/i.test(d.what.trim()))) || (!d.when && ifOnly(d.what)));
/** Dates counted from a later event (a deed recorded, a period's end): they can stay undated until that event. */
const LATER = ['Redemption money collected', 'Challenge window ends', 'Recovery-suit window ends', 'Redemption period ends', 'Deed delivered (if no one redeemed)', 'Certificate expires', 'Earliest you may act (unpaid lien)', 'Rescission window ends', 'Intent-to-bid window ends', 'Eligible bid deadline (45 days)'];
/** The rows this stage's calendar needs filled in: before the sale, only the dates before it; after, all but those
 *  counted from a later event (they can wait for it). */
/** An open row that is a copy of a date already handled on the same day (the reader added it again): it's done too. */
/** Two SID payoff rows that name the same payee (not blank), ignoring case and spacing. */
/** An SID row's payee, as typed (blank when it names none: empty, or the reader themself, "Me", "You, with…"). */
export const sidPayee = (r: PacketDate): string => {
  const w = (r.who ?? '').trim().replace(/\s+/g, ' ');
  if (w && !/^(me|you)\b/i.test(w)) return w;
  if (!r.own || !sidNamed(r.what) || ownNamed(r.what, 'SID payoff') || ownNamed(r.what, 'SID payment') || ownNamed(r.what, 'SID certificate payoff')) return '';
  // (A payee in the reminder's own words, only where it plainly names one: “SID payoff to City of Las Vegas”, “… for parcel
  //  12 to Clark County”, or a city, county, town or district after a dash, a colon or in parentheses. Anything else names
  //  none, and the row's note asks the reader to type the payee in “Who handles it”.)
  const t = r.what.replace(/\s+/g, ' ').trim().replace(/^(?:SID (?:certificate )?pay(?:off|ment)|(?:pay|paid)(?: the)? SID(?: (?:certificate )?pay(?:off|ment))?)\b/i, '');
  const local = /\b(city|county|town|district)\b/i;
  const inParens = (t.match(/\(([^)]*)\)/g) ?? []).map((x) => x.slice(1, -1).trim()).find((x) => local.test(x)) ?? '';
  const rest = t.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const viaWord = rest.match(/\bto\s+(.+?)\s*$/i)?.[1] ?? rest.match(/\bfor\s+(?!(the )?parcel\b)(.+?)\s*$/i)?.[2] ?? '';
  const viaSep = /^[-:–—]\s*/.test(rest) && local.test(rest) ? rest.replace(/^[-:–—]\s*/, '') : /^([Tt]he\s+)?(([Cc]ity|[Tt]own|[Cc]ounty) of\s+[A-Z]|[A-Z][\w’'.-]*(\s+[A-Z][\w’'.-]*){0,2}\s+([Cc]ounty|[Dd]istrict)\b)/.test(rest) ? rest : '';
  const named = (viaWord || viaSep || inParens).replace(/\s+(\d{1,2}\/\d{1,2}(\/\d{2,4})?|\d{4}-\d{2}-\d{2}|(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?\b\.?|(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2})\b.*$/i, '').replace(/\s+(on|by|due|before|after|via|with|per|at|in)\b.*$/i, '').replace(/\s*[,;–—-]\s.*$/, '').replace(/[.,:;]+$/, '').trim();
  /* (a payee is a city, county or district: capitalized or named as one; never the Treasurer, a date or words like “to be made”) */
  return !named || /^(me|you)\b/i.test(named) || /\btreasurer\b/i.test(named) || /^((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\d)/i.test(named) || !(local.test(named) || /^(the\s+)?[A-Z][a-z]/.test(named)) ? '' : named;
};
/** The words after an own SID reminder's “SID payoff” / “Pay SID” prefix, when they're a capitalized name (“SID payoff Henderson” → “Henderson”); '' otherwise. */
export const sidTail = (what: string): string => { const t = what.replace(/\s+/g, ' ').trim().replace(/^(?:SID (?:certificate )?pay(?:off|ment)|(?:pay|paid)(?: the)? SID(?: (?:certificate )?pay(?:off|ment))?)\b\s*[-:–—]?\s*/i, '').replace(/^(to|for)\s+/i, '').trim(); return /^[A-Z][a-z]+(\s+[A-Z][a-z]+){0,3}$/.test(t) && !/treasurer/i.test(t) ? t : ''; };
/** Two SID rows name the same payee: compared without case, a leading “the”, “city of” / “town of”, or a trailing “county” (“the City of Henderson” = “Henderson”). */
export const sidSamePayee = (a: PacketDate, b: PacketDate): boolean => { const w = (r: PacketDate) => sidPayee(r).toLowerCase().replace(/^the\s+/, '').replace(/^(city|town) of\s+/, '').replace(/,?\s+(nv|nevada)$/, '').replace(/\s+county$/, '').replace(/[.,]+$/, '').trim(); return !!w(a) && w(a) === w(b); };
/** A reader's row named as an SID payoff, by the site's name or its short form (“SID payoff …”). */
export const sidNamed = (w: string): boolean => sameDate(w, 'SID certificate payoff') || /^\s*(SID (certificate )?pay(off|ment)|(pay|paid)( the)? SID)\b/i.test(w);
/** The sale's SID payoff row a reader's own SID reminder belongs to: an open one naming the same payee (or, for a
 *  reminder naming none, the only open one), else the blank placeholder that names no payee (-1: none; the reminder becomes a row of its own). */
export const sidSiteFor = (p: PacketData, x: PacketDate): number => {
  const sid = (y: PacketDate) => y !== x && !y.own && !y.resolved && sameDate(y.what, 'SID certificate payoff');
  const a = p.dates.findIndex((y) => sid(y) && sidSamePayee(x, y));
  if (a >= 0) return a;
  // (A reminder that names no payee, next to the sale's only open SID row: that's the one it's about.)
  const open = p.dates.flatMap((y, k) => (sid(y) ? [k] : []));
  // (Only when the sale has just that one SID row: next to a paid one, a no-payee reminder may be about either.)
  if (!sidPayee(x) && open.length === 1 && p.dates.filter((y) => y !== x && !y.own && sameDate(y.what, 'SID certificate payoff')).length === 1) return open[0];
  const blank = p.dates.findIndex((y) => sid(y) && !y.when && !sidPayee(y));
  if (blank >= 0) return blank;
  // (A named reminder next to the sale's one open SID row that names no payee (“Me”, after “Yes … I'll pay it by …”): that row.)
  const unnamed = p.dates.flatMap((y, k) => (sid(y) && !sidPayee(y) ? [k] : []));
  return !!x.when && unnamed.length === 1 && open.length === 1 ? unnamed[0] : -1;
};
export const handledCopy = (p: PacketData, x: PacketDate): boolean => {
  // (A reader's undated SID payoff reminder to a payee the sale's row marks paid, with no open row to that payee: that payoff, done.)
  // (A reminder marked the reader's own (opted out, or any after the deed) is never one of the sale's payoffs.)
  if (!x.resolved && !x.when && x.own && !x.notAs && sidNamed(x.what) && !!sidPayee(x)) { const to = (y: PacketDate) => y !== x && !y.own && sameDate(y.what, 'SID certificate payoff') && sidSamePayee(x, y); if (p.dates.some((y) => to(y) && !!y.resolved) && !p.dates.some((y) => to(y) && !y.resolved)) return true; }
  if (x.resolved || !x.when) return false;
  // (Only rows that count as one of the sale's dates, by their full name: a reader's own reminder is never a copy.)
  const nb = (w: string) => curly(w.trim().replace(/\s+/g, ' ').toLowerCase());
  const key = (r: PacketDate) => (r.own ? '' : r.what);
  // (An SID payoff is never a copy: a parcel can owe two, to different districts, due the same day.)
  // (A reader's reminder that repeats a handled site row exactly, same name and day, is a duplicate reminder.)
  // (…or, for a recording, deed or window row, one that repeats a handled site row's name on any day: that's done.)
  // (…or an SID payoff to a payee the sale's row already marks paid, and no open row to that payee: "I paid" dates
  //  that row the day it's marked, so the reader's planned day may differ.)
  if (x.own && !x.notAs && sidNamed(x.what)) { const to = (y: PacketDate) => y !== x && !y.own && sameDate(y.what, 'SID certificate payoff') && sidSamePayee(x, y); if (p.dates.some((y) => to(y) && !!y.resolved) && !p.dates.some((y) => to(y) && !y.resolved)) return true; /* (a reminder to a payee no sale row names, next to the sale's only SID row, paid and naming no payee (“Me”): that payment) */ { const sale = p.dates.filter((y) => y !== x && !y.own && sameDate(y.what, 'SID certificate payoff')); /* (only the reader's one SID payoff reminder, dated by the 20-day deadline: two reminders are two payoffs, and a later one isn't that on-time payment) */ const mine = p.dates.filter((y) => !!y.own && !y.notAs && sidNamed(y.what) && !!sidPayee(y)); const dl = sidDeadline(p); /* (a plan next to its own ticked receipt, same payee, paid by the deadline: that payment) */ if (sidPayee(x) && p.dates.some((y) => y !== x && !(y.what === x.what && y.when === x.when && (y.who ?? '') === (x.who ?? '')) && !!y.own && !!y.resolved && !!y.when && sidNamed(y.what) && sidSamePayee(x, y) && (!dl || y.when <= dl))) return true; if (sidPayee(x) && sale.length === 1 && !!sale[0].resolved && !sidPayee(sale[0]) && mine.every((y) => y === x || sidSamePayee(y, x)) && !/\band\b|&/i.test(sidPayee(x)) && (!dl || !x.when || x.when <= dl)) return true; } /* (a reminder naming no payee, once every one of the sale's SID rows is paid) */ const all = p.dates.filter((y) => y !== x && !y.own && sameDate(y.what, 'SID certificate payoff')); if (!sidPayee(x) && all.length >= 1 && all.every((y) => !!y.resolved)) return true; }
  if (x.own) return !!x.when && p.dates.some((y) => y !== x && !y.own && !!y.resolved && nb(y.what) === nb(x.what) && (y.when === x.when || [...RECORDED_ROWS, 'Deed delivered (if no one redeemed)', 'Challenge window ends', 'Recovery-suit window ends'].some((r) => sameDate(y.what, r))));
  if (!key(x) || sameDate(key(x), 'SID certificate payoff')) return false;
  return p.dates.some((y) => y !== x && !!y.resolved && y.when === x.when && !!key(y) && nb(key(x)) === nb(key(y)));
};
/** A blank, open row with a twin that counts as the same date and is dated: the twin stands for it. */
const coveredBlank = (p: PacketData, x: PacketDate) => !x.when && !x.resolved && !x.own && p.dates.some((y) => y !== x && !!y.when && !!y.own && sameDate(y, x.what));
export const calendarRows = (p0: PacketData, stage: string) => {
  const p = { ...p0, dates: p0.dates.filter((x) => !coveredBlank(p0, x)) };
  if (['researching', 'offer'].includes(stage)) return p.dates.filter((x) => !afterSale(x) && !CONTRACT_ROWS.some((n) => sameDate(x, n)) && !(registrationRow(x) && saleOver(p, new Date())));
  // A short sale's dates count from the lender's approval: until it's dated, it and the rows after it can wait.
  const approvalRow = p.dates.find((x) => sameDate(x, 'Approval notice received'));
  const waiting = !!approvalRow && !approvalRow.when;
  const pastBidding = ['contract', 'closed', 'owned'].includes(stage);
  return p.dates.filter((x) => !(pastBidding && (registrationRow(x) || (sameDate(x, 'Sale day') && !!x.when)))).filter((x, _i, rows) => x.when || !(LATER.some((n) => sameDate(x, n)) || (stage === 'contract' && RECORDED_ROWS.some((n) => sameDate(x, n))) || registrationRow(x) || (waiting && rows.indexOf(x) >= rows.indexOf(approvalRow!))));
};
/** A row the calendar review lets wait for a later event (filling it in later needs no new review). */
export const laterRow = (what: RowRef) => LATER.some((n) => sameDate(what, n)) || RECORDED_ROWS.some((n) => sameDate(what, n)) || sameDate(what, 'Redemption money collected');
/** The recording rows at a win: the record task is how they get done (they can stay undated until then). */
/** A Nevada tax sale's SID payoff deadline: 20 days after the sale (NRS 361.595(6)); '' without a sale day. */
export const sidDeadline = (p: PacketData): string => {
  const sd = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when;
  if (!sd) return '';
  const t = new Date(`${sd}T12:00:00`); t.setDate(t.getDate() + 20);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
/** Reminders count an SID payoff dated after its 20-day deadline against the deadline instead. */
export const capSid = (p: PacketData, d: Pick<Deal, 'kind' | 'state'>): PacketData => {
  const dl = d.state === 'NV' && d.kind === 'taxSale' ? sidDeadline(p) : '';
  return dl && p.dates.some((x) => sameDate(x, 'SID certificate payoff') && x.when > dl) ? { ...p, dates: p.dates.map((x) => (sameDate(x, 'SID certificate payoff') && x.when > dl ? { ...x, when: dl } : x)) } : p;
};
/** An offer's contract dates: they start once the offer is accepted (no calendar needed before then). */
export const CONTRACT_ROWS = ['Offer accepted', 'Acceptance', 'Contract signed', 'Earnest money', 'Earnest Money Deposit', 'Inspection period ends', 'Option period ends', 'Seller’s disclosure', 'Seller Disclosure', 'Transfer Disclosure Statement', 'Affidavit of disclosure', 'Defect cancellation', 'HOA resale package', 'Appraisal deadline', 'Loan approval deadline', 'Closing', 'Lienholder approval', 'Approval notice received', 'Feasibility', 'Title and survey', 'Due Diligence', 'Financing & Appraisal', 'Settlement Deadline'];
/** The rows a postponed sale clears for its new dates: the sale day, registration and the payment deadline. */
export const clearsOnPostpone = (what: RowRef) => sameDate(what, 'Sale day') || sameDate(what, 'Sealed bid and full payment due') || registrationRow(what) || sameDate(what, 'Payment deadline');
/** The most dates a packet keeps. */
export const MAX_DATES = 60;
/** A Nevada trustee sale's 90-day limit (NRS 107.080(6)) still ahead of the challenge window's own end, and of today. */
/** A Nevada trustee sale's 90-day limit for anyone not properly notified (NRS 107.080(6)): 90 days after the sale; '' without a sale day. */
export const sale90 = (p: PacketData): string => {
  const sd = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when;
  if (!sd) return '';
  const t = new Date(`${sd}T12:00:00`); t.setDate(t.getDate() + 90);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
/** The ended challenge window's next step and answer: once the 90-day limit is over too, name its end instead of asking whether it still runs. */
export const challengeEnded = (p: PacketData, now: Date, then: string, tick?: string): { then: string; tick?: string } => {
  const ahead = challenge90Ahead(p, now);
  if (ahead) return { then: `ask your title company or attorney whether any suit was filed, and whether everyone entitled to notice was properly notified*. Anyone who wasn’t can still sue until ${prettyDay(ahead)}, 90 days after the sale (NRS 107.080(6)). Until you know, move the end to that date`, tick: 'My attorney or title company confirmed proper notice and no suit*: mark it handled' };
  const s90 = sale90(p);
  return s90 ? { then: `ask your title company or attorney whether any suit was filed in time. The 90-day limit for anyone not properly notified (NRS 107.080(6)) ended ${prettyDay(s90)}. If none was filed, mark it handled`, tick: 'No suit was filed: mark it handled' } : { then: then.replace('If it does, move the end date; if not, mark it handled', 'If none was filed, mark it handled'), tick };
};
export const challenge90Ahead = (p: PacketData, now: Date): string => {
  const s90 = sale90(p);
  if (!s90) return '';
  // (A Nevada trustee sale's 90-day limit counts in Nevada's day.)
  const today = nvNow(now).day;
  return s90 > (p.dates.find((x) => sameDate(x, 'Challenge window ends'))?.when ?? '') && s90 >= today ? s90 : '';
};
export const RECORDED_ROWS = ['Deed recorded', 'Deed or certificate recorded', 'Treasurer’s deed recorded', 'Certificate of sale recorded', 'Certificate of sale received'];
/** A California trustee sale (Civil Code 2924m, leginfo.legislature.ca.gov; in effect until January 1, 2031): on a home of
 *  1–4 units the sale isn't final until eligible bidders' windows pass: 15 days after the sale for a bid or a notice of
 *  intent to bid, and 45 days if one gave notice, each to 5 p.m., or the next business day if that day is a weekend or
 *  holiday (2924m(b); (c)(2)-(4) in the text in force through 2026-12-31). Title stays with the former owner until then
 *  (2924m(f)). For a sale from 2027-01-01 the trustee returns a losing bid within 30 days after the sale is final
 *  (2924m(e)); the earlier text sets no deadline (its (e) is the 48-hour posting rule). */
export const ca2924m = (d: { state?: string; kind?: string }) => d.state === 'CA' && d.kind === 'trustee';
export const CA_INTENT_ROW = 'Intent-to-bid window ends';
export const CA_BID_ROW = 'Eligible bid deadline (45 days)';
/** California's Transfer Disclosure Statement on an offer (Civil Code 1102.3): its own name, never Nevada's “Seller’s disclosure form due”. */
export const CA_TDS_ROW = 'Transfer Disclosure Statement (TDS) received';
/** X1e (TX4-F3, CLX4-1): what to do when the TDS hasn't come (Civil Code 1102.3(c), 1102.13), for its step. X1f (CLX5-3):
 *  said as the case where the date was entered before it came, with the answer to press. Not on a lender's or agency's
 *  resale (CA_TDS_REO_EXEMPT): an exempt seller owes no TDS (1102.2(c), (j)). */
export const CA_TDS_NOT_COME = 'If you entered this date before it came and it hasn’t come yet, press “It hasn’t come”. The time to cancel starts only once it’s delivered (Civil Code 1102.3(c)). The sale stays valid without it, but a seller who willfully or negligently fails to give it is liable for your actual damages (Civil Code 1102.13). Whether you can still cancel, or should close without it, is a question for your agent or attorney*.';
/** X1e (TX4-F3): the row the TDS step records when it hasn't come (a new row; the TDS row is closed, never renamed). X1f
 *  (CLX5-3): recorded open, dated a few days before closing, so it comes back as a step; its Key dates mark reads
 *  "not received" on the TDS row it closed (caTdsNotReceived). */
export const CA_TDS_MISSING_ROW = 'Transfer Disclosure Statement didn’t arrive (ask your agent or attorney before closing, Civil Code 1102.3(c), 1102.13)*';
/** X1f (TX5-F1): on a lender's or government agency's resale, the exemption first (Civil Code 1102.2(c), (j)). */
export const CA_TDS_REO_EXEMPT = 'a lender reselling a home it took back at a foreclosure sale or by a deed in lieu, and a government agency such as HUD or the VA, don’t have to give one (Civil Code 1102.2(c), (j)), and whether a Fannie Mae or Freddie Mac resale is exempt is a legal question*';
/** X1f (CLX5-3, TX5-F2): a TDS row closed by "It hasn't come" (a CA_TDS_MISSING_ROW after its date, or one still open): it
 *  wasn't received, so lists say so instead of "handled". A TDS row re-dated by "It came" (dated on or after the missing
 *  row's date) was received. */
export const caTdsNotReceived = (p: PacketData, x: { what: string; when: string; resolved?: boolean; own?: boolean }): boolean => !x.own && !!x.resolved && sameDate(x, CA_TDS_ROW) && p.dates.some((y) => sameDate(y, CA_TDS_MISSING_ROW) && (!y.resolved || (!!y.when && y.when > x.when)));
/** X1g (TX6-F1): the TDS row is open again with a date (the reader entered the day it came and unticked it) while a
 *  "didn't arrive" note is still open: the TDS row's own step leads, not the note's. */
export const caTdsOpenAgain = (p: PacketData): boolean => p.dates.some((x) => !x.own && !x.resolved && !!x.when && sameDate(x, CA_TDS_ROW)) && p.dates.some((y) => !y.own && !y.resolved && sameDate(y, CA_TDS_MISSING_ROW));
/** A bank's or government agency's resale: often exempt (1102.2(c), (j)), so the row may stay undated. */
export const CA_TDS_REO_ROW = 'Transfer Disclosure Statement (TDS) received (if the seller gives one)';
/** X1f (CLX5-5): the row Arizona's affidavit step records when it hasn't come and the sale needs one (open until closing). */
export const AZ_LAND_MISSING_ROW = 'Affidavit of disclosure didn’t arrive (ask your agent or attorney before closing, A.R.S. 33-422)*';
/** X1g (CLX6-7): the row "It came today" adds after an Arizona affidavit noted as not arrived: the 5th day after it came, the
 *  last day to rescind (A.R.S. 33-422(D)). Its Key dates marks: the due row and the note read "not received" until it. */
export const AZ_LAND_CAME_ROW = 'Affidavit of disclosure: cancel by (5 days after it came, A.R.S. 33-422(D))';
/** X1i (CLX8-1, TX8-F3): the note "I rescinded" records on a deal already marked closed (or with its closing marked handled):
 *  no stage undoes a closing, so the rescission is noted, the cancel-by row handled, and what comes next is the attorney's. */
export const AZ_RESCINDED_ROW = 'Rescinded over the affidavit of disclosure (ask your attorney what comes next)*';
/** X1j (TX9-F2): California's counterpart, the note "I cancelled" records on a deal marked closed (or with its closing marked
 *  handled) while the TDS cancel right still runs (Civil Code 1102.3(c)): the TDS row handled, what comes next the attorney's. */
export const CA_TDS_CANCELLED_ROW = 'Cancelled over the Transfer Disclosure Statement (ask your attorney what comes next)*';
/** X1k (T10-1, CC10-2, CL10-1): the answer "It went ahead after all" to the attorney follow-up after either note above: a new
 *  handled row (the note itself is kept as it is), so the deal's normal steps come back. */
export const RESCIND_WENT_AHEAD_ROW = 'Purchase went ahead after all (after the rescission or cancellation note)';
/** X1l (T11-1, CC11-1, CL11-1): the passed deal's step after "Purchase undone: mark the deal passed": the attorney's written
 *  settlement kept with its records (a new handled row when ticked; no escrow earnest money step after a closing). */
export const RESCIND_SETTLED_ROW = 'Settlement papers kept (after the rescission or cancellation)';
/** X1l: whether an offer deal reached its closing before it was passed, as a rescission or cancellation note shows (only ever
 *  recorded on a deal marked closed or owned, or with its closing marked handled). */
export const reachedClosing = (p: PacketData): boolean => p.dates.some((x) => !x.own && !!x.resolved && (sameDate(x, AZ_RESCINDED_ROW) || sameDate(x, CA_TDS_CANCELLED_ROW)));
/** X1l: a rescission or cancellation note with no "went ahead after all" answer: the purchase was undone. */
export const purchaseUndone = (p: PacketData): boolean => p.dates.some((x) => !x.own && !!x.resolved && (sameDate(x, AZ_RESCINDED_ROW) || sameDate(x, CA_TDS_CANCELLED_ROW))) && !p.dates.some((x) => !x.own && sameDate(x, RESCIND_WENT_AHEAD_ROW));
const plusDaysP = (from: string, n: number): string => { const t = new Date(`${from}T12:00:00`); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
/** X1i (TX8-F5): a day typed in full in a date field that can be the day a disclosure came: a real date, today or earlier, and
 *  no more than about a year back (so the year's first digits, typed one by one, never count as a day). */
export const enteredDay = (v: string, today: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && v <= today && v >= plusDaysP(today, -400);
/** X1i (CX8-F2, CLX8-2): Arizona's one way to record the day the affidavit came: the reader enters that day ("It came on" in
 *  Key dates) and DeedOwl works out the cancel-by day, the 5th day after it (A.R.S. 33-422(D)), adding or moving that row. A
 *  "didn't arrive" note is settled on that day, and the due row, if still open, is handled with its own date kept. */
export const azCameOn = (p: PacketData, came: string): PacketData => {
  const by = plusDaysP(came, 5);
  const dates = p.dates.map((y) => (y.own ? y : sameDate(y, AZ_LAND_MISSING_ROW) ? { ...y, resolved: true, when: came } : !y.resolved && sameDate(y, AZ_LAND_ROW) ? { ...y, resolved: true } : !y.resolved && sameDate(y, AZ_LAND_CAME_ROW) ? { ...y, when: by } : y));
  return { ...p, dates: dates.some((y) => !y.own && !y.resolved && sameDate(y, AZ_LAND_CAME_ROW)) ? dates : [...dates, { when: by, what: AZ_LAND_CAME_ROW, who: 'Me' }] };
};
/** The day "It came on" shows: the open cancel-by row's day less 5, else the settled note's day, else ''. */
export const azCameOnDay = (p: PacketData): string => { const c = p.dates.find((y) => !y.own && !y.resolved && sameDate(y, AZ_LAND_CAME_ROW) && /^\d{4}-\d{2}-\d{2}$/.test(y.when)); return c ? plusDaysP(c.when, -5) : ''; };
/** Where Key dates shows "It came on": the open cancel-by row; with none (none ever added), the affidavit's due row while
 *  it's open or noted as not received. Never once the cancel-by row is answered. */
export const azCameOnRow = (p: PacketData, x: { what: string; resolved?: boolean; own?: boolean }): boolean => {
  if (x.own) return false;
  const came = p.dates.filter((y) => !y.own && sameDate(y, AZ_LAND_CAME_ROW));
  if (sameDate(x, AZ_LAND_CAME_ROW)) return !x.resolved;
  return sameDate(x, AZ_LAND_ROW) && !came.length && (!x.resolved || azLandNotReceived(p, x));
};
/** X1i (TX8-F5): California's TDS row given the day it came while the "didn't arrive" note is open: the note settled that day,
 *  the row re-dated and unticked (its tick came from "It hasn't come"), so the deadline step shows at once. */
export const caTdsCameOn = (p: PacketData, came: string): PacketData => ({ ...p, dates: p.dates.map((y) => (y.own ? y : sameDate(y, CA_TDS_MISSING_ROW) && !y.resolved ? { ...y, resolved: true, when: came } : sameDate(y, CA_TDS_ROW) ? { ...y, when: came, resolved: false } : y)) });
export const azLandNotReceived = (p: PacketData, x: { what: string; resolved?: boolean; own?: boolean }): boolean => !x.own && !!x.resolved && sameDate(x, AZ_LAND_ROW) && p.dates.some((y) => !y.own && sameDate(y, AZ_LAND_MISSING_ROW)) && !p.dates.some((y) => !y.own && sameDate(y, AZ_LAND_CAME_ROW));
/** Arizona's affidavit of disclosure for unsubdivided land in an unincorporated area (A.R.S. 33-422): only for such land, so it may stay undated. */
export const AZ_LAND_ROW = 'Affidavit of disclosure due (if buying unsubdivided land outside city or town limits)';
/** The reader's answer: the trustee says an eligible bidder gave notice of intent (the 45-day window applies). */
export const CA_NOTICE_ROW = 'An eligible bidder gave notice of intent to bid';
/** The reader's answer: an eligible bidder's bid replaced theirs (the deal is passed; the trustee returns the bid). */
export const CA_OUTBID_ROW = 'Outbid by an eligible bidder: get your bid money back from the trustee';
/** A California court (judicial) holiday on this day ('YYYY-MM-DD'), worked out for any year (CCP 135, which takes the
 *  full-day holidays of Gov. Code 6700 except Lunar New Year, Diwali, Genocide Remembrance Day, Admission Day, Columbus
 *  Day and the others it names, and adds the day after Thanksgiving; CCP 12a counts every Saturday as a holiday too):
 *  New Year's Day, Martin Luther King Jr. Day, Lincoln Day (Feb 12), Presidents' Day, March 31 (Farmworkers Day, formerly
 *  Cesar Chavez Day; when March 31 is a Tuesday, Wednesday or Thursday the observed day can move, Gov. Code 6701(c), so
 *  the day the Judicial Council published counts too for the years in CA_FARMWORKERS_DAY; calows20, C28-F1: March 31 itself
 *  stays one, since CCP 135 takes Gov. Code 6700's day, so both count and the later end is used), Memorial Day, Juneteenth, July 4, Labor Day, Native American Day (4th Friday of September),
 *  Veterans Day, Thanksgiving and the day after, and Christmas. A fixed-date holiday on a Sunday is also observed the
 *  Monday after (Gov. Code 6701(a)); one on a Saturday, the Friday before (6701(b) for Veterans Day; for the others the
 *  Judicial Council may pick another day, CCP 135*). Weekends are left to the caller. */
/** Farmworkers Day as the Judicial Council's court holiday list observes it (courts.ca.gov/about/court-holidays, fetched
 *  2026-12-19: Tuesday, March 31, 2026 and Friday, April 9, 2027). March 31 counts in every year (calows20, C28-F1). */
export const CA_FARMWORKERS_DAY: Record<number, string> = { 2026: '2026-03-31', 2027: '2027-04-09' };
/** calows20, C28-F1: the day the courts observed Farmworkers Day when it isn't March 31 ('' otherwise), for a March 31 end. */
export const caFarmworkersMoved = (day: string): string => ((o) => (/-03-31$/.test(day) && o && o !== day ? o : ''))(CA_FARMWORKERS_DAY[Number(day.slice(0, 4))]);
export const caCourtHoliday = (day: string): boolean => {
  const t = new Date(`${day}T12:00:00Z`);
  const y = t.getUTCFullYear(); const m = t.getUTCMonth(); const dd = t.getUTCDate();
  const nth = (mo: number, wd: number, n: number) => { const f = new Date(Date.UTC(y, mo, 1)).getUTCDay(); return 1 + ((wd - f + 7) % 7) + (n - 1) * 7; };
  const last = (mo: number, wd: number) => { const e = new Date(Date.UTC(y, mo + 1, 0)); return e.getUTCDate() - ((e.getUTCDay() - wd + 7) % 7); };
  // (Fixed dates, with next year's New Year's Day, whose Saturday observance can fall on Dec 31.)
  if (CA_FARMWORKERS_DAY[y] === day) return true;
  const fixed = [[y, 0, 1], [y + 1, 0, 1], [y, 1, 12], [y, 2, 31], [y, 5, 19], [y, 6, 4], [y, 10, 11], [y, 11, 25]].some(([yy, mo, d0]) => {
    const h = new Date(Date.UTC(yy, mo, d0));
    const o = h.getUTCDay() === 0 ? new Date(Date.UTC(yy, mo, d0 + 1)) : h.getUTCDay() === 6 ? new Date(Date.UTC(yy, mo, d0 - 1)) : h;
    const same = (x: Date) => x.getUTCFullYear() === y && x.getUTCMonth() === m && x.getUTCDate() === dd;
    return same(h) || same(o);
  });
  const thanks = nth(10, 4, 4);
  return fixed || (m === 0 && dd === nth(0, 1, 3)) || (m === 1 && dd === nth(1, 1, 3)) || (m === 4 && dd === last(4, 1)) || (m === 8 && (dd === nth(8, 1, 1) || dd === nth(8, 5, 4))) || (m === 10 && (dd === thanks || dd === thanks + 1));
};
/** calows21, C29-F3: a Civil Code holiday that isn't a court holiday, for the 2924m windows only: the Civil Code's holidays are
 *  every Gov. Code 6700 holiday (Civ. Code 7, 10), which adds Genocide Remembrance Day (Apr 24), Admission Day (Sep 9, or
 *  the Monday after when it's a Sunday, Gov. Code 6701(a)) and Columbus Day (2nd Monday of October) to caCourtHoliday's.
 *  Lunar New Year and Diwali follow lunar calendars and aren't worked out: the guide row says so (confirm with the trustee*).
 *  calows22, C30-F1: from 2027, Sylvia Mendez Day (Apr 14; CCP 135 as amended by Stats. 2026, Ch. 596, AB 2294, lists it
 *  among the Gov. Code 6700 holidays that aren't court holidays; Gov. Code 6701(a) gives it no Sunday move). The two Eids
 *  (also listed there from 2027) follow the Islamic lunar calendar and aren't worked out either. */
export const caCivilOnlyHoliday = (day: string): boolean => {
  const t = new Date(`${day}T12:00:00Z`);
  const y = t.getUTCFullYear(); const m = t.getUTCMonth(); const dd = t.getUTCDate();
  const sep9Sun = new Date(Date.UTC(y, 8, 9)).getUTCDay() === 0;
  const col = 1 + ((1 - new Date(Date.UTC(y, 9, 1)).getUTCDay() + 7) % 7) + 7;
  return (y >= 2027 && m === 3 && dd === 14) || (m === 3 && dd === 24) || (m === 8 && (dd === 9 || (sep9Sun && dd === 10))) || (m === 9 && dd === col);
};
/** calows22, T30-F1 and CL30-5: what a 2924m window's last counted day is, for the roll note: "a Saturday", "a Sunday", a
 *  Gov. Code 6700 holiday by name ("Columbus Day, a state holiday": a Civ. Code 7 holiday), or a court-only one by name
 *  ("the day after Thanksgiving, a court holiday": CCP 135 or the Judicial Council's observed day, not a Civ. Code 7
 *  holiday). '' for a day neither caCourtHoliday nor caCivilOnlyHoliday counts. */
export const caWindowDayName = (day: string): { name: string; court: boolean } | undefined => {
  const t = new Date(`${day}T12:00:00Z`);
  const y = t.getUTCFullYear(); const m = t.getUTCMonth(); const dd = t.getUTCDate(); const wd = t.getUTCDay();
  if (wd === 6) return { name: 'a Saturday', court: false };
  if (wd === 0) return { name: 'a Sunday', court: false };
  if (!caCourtHoliday(day) && !caCivilOnlyHoliday(day)) return undefined;
  const nth = (mo: number, w: number, n: number) => 1 + ((w - new Date(Date.UTC(y, mo, 1)).getUTCDay() + 7) % 7) + (n - 1) * 7;
  const last = (mo: number, w: number) => { const e = new Date(Date.UTC(y, mo + 1, 0)); return e.getUTCDate() - ((e.getUTCDay() - w + 7) % 7); };
  const state = (name: string) => ({ name: `${name}, a state holiday`, court: false });
  const court = (name: string) => ({ name: `${name}, a court holiday`, court: true });
  // (Fixed dates first, then the days they're observed on: the Monday after a Sunday is a state holiday for the dates
  //  Gov. Code 6701(a) names, and the Friday before a Saturday Nov 11 too, 6701(b); other observed days are the courts'.)
  const fixed: [number, number, string, boolean][] = [[0, 1, 'New Year’s Day', true], [1, 12, 'Lincoln Day', true], [2, 31, 'Farmworkers Day', true], [5, 19, 'Juneteenth', false], [6, 4, 'Independence Day', true], [8, 9, 'Admission Day', true], [10, 11, 'Veterans Day', true], [11, 25, 'Christmas Day', true]];
  for (const [mo, d0, name] of fixed) if (m === mo && dd === d0) return state(name);
  if (y >= 2027 && m === 3 && dd === 14) return state('Sylvia Mendez Day');
  if (m === 3 && dd === 24) return state('Genocide Remembrance Day');
  if (CA_FARMWORKERS_DAY[y] === day) return court('the day the courts observe Farmworkers Day');
  for (const [mo, d0, name, monday] of fixed) {
    for (const yy of [y, y + 1]) {
      const h = new Date(Date.UTC(yy, mo, d0));
      const o = h.getUTCDay() === 0 ? new Date(Date.UTC(yy, mo, d0 + 1)) : h.getUTCDay() === 6 ? new Date(Date.UTC(yy, mo, d0 - 1)) : undefined;
      if (o && o.toISOString().slice(0, 10) === day) return h.getUTCDay() === 0 ? (monday ? state(`the Monday after ${name}`) : court(`the Monday after ${name}`)) : mo === 10 ? state(`the Friday before ${name}`) : court(`the Friday before ${name}`);
    }
  }
  if (m === 0 && dd === nth(0, 1, 3)) return state('Martin Luther King Jr. Day');
  if (m === 1 && dd === nth(1, 1, 3)) return state('Presidents’ Day');
  if (m === 4 && dd === last(4, 1)) return state('Memorial Day');
  if (m === 8 && dd === nth(8, 1, 1)) return state('Labor Day');
  if (m === 8 && dd === nth(8, 5, 4)) return state('Native American Day');
  if (m === 9 && dd === nth(9, 1, 2)) return state('Columbus Day');
  if (m === 10 && dd === nth(10, 4, 4)) return state('Thanksgiving');
  if (m === 10 && dd === nth(10, 4, 4) + 1) return court('the day after Thanksgiving');
  return { name: 'a holiday', court: false };
};
/** A 2924m window's end, counted from the Sale day ('' without one), with the day the count itself lands on: a weekend or
 *  holiday moves the end to the next business day (2924m(b)). The holidays are California court holidays (CCP 135) and the
 *  other Gov. Code 6700 holidays the Civil Code counts (Civ. Code 7, 10; calows21, C29-F3); which holidays count for 2924m
 *  is for the trustee or an attorney to confirm*. */
export const caWindowEndOf = (p: PacketData, days: 15 | 45): { end: string; raw: string } => {
  const sale = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when;
  if (!sale) return { end: '', raw: '' };
  const t = new Date(`${sale}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  const raw = t.toISOString().slice(0, 10);
  while (t.getUTCDay() === 0 || t.getUTCDay() === 6 || caCourtHoliday(t.toISOString().slice(0, 10)) || caCivilOnlyHoliday(t.toISOString().slice(0, 10))) t.setUTCDate(t.getUTCDate() + 1);
  return { end: t.toISOString().slice(0, 10), raw };
};
/** The day a 2924m window ends ('' without a Sale day): see caWindowEndOf. */
export const caWindowEnd = (p: PacketData, days: 15 | 45): string => caWindowEndOf(p, days).end;
/** "15 days after the sale", or, when a weekend or holiday moved the end, "when the 15-day window ends (…)". With `why`
 *  (the law's citation), one parenthesis: "15 days after the sale (why)" or "when … ends (why; its 15th day, …*)".
 *  calows22, CL30-5 and T30-F1: the note names the day (a Saturday, Columbus Day, a state holiday, the day after
 *  Thanksgiving, a court holiday); a court-only day isn't a Civ. Code 7 holiday, so DeedOwl runs it on to be safe*. */
export const caWindowWords = (p: PacketData, days: 15 | 45, why = ''): string => {
  const { end, raw } = caWindowEndOf(p, days);
  if (!end || end === raw) return `${days} days after the sale${why ? ` (${why})` : ''}`;
  return `when the ${days}-day window ends (${caWindowWhy(p, days, why)})`;
};
/** calows23, T31-F1: a moved 2924m end's note, without its parenthesis: "Civ. Code 2924m; its 15th day, …, is …, so it runs
 *  to the next business day*". Every weekday holiday the roll also passes after that day is named too ("…is Thanksgiving, a
 *  state holiday, and Nov 26, 2027, is the day after Thanksgiving, a court holiday, so DeedOwl runs it…"); weekends aren't.
 *  '' when the end didn't move. */
export const caWindowWhy = (p: PacketData, days: 15 | 45, why = ''): string => {
  const { end, raw } = caWindowEndOf(p, days);
  if (!end || end === raw) return '';
  const n = caWindowDayName(raw);
  const also: { day: string; name: string; court: boolean }[] = [];
  for (const t = new Date(`${raw}T12:00:00Z`); ;) {
    t.setUTCDate(t.getUTCDate() + 1);
    const day = t.toISOString().slice(0, 10);
    if (day >= end) break;
    const m = t.getUTCDay() === 0 || t.getUTCDay() === 6 ? undefined : caWindowDayName(day);
    if (m) also.push({ day, ...m });
  }
  const court = !!n?.court || also.some((x) => x.court);
  const rolls = court ? 'so DeedOwl runs it to the next business day to be safe*' : 'so it runs to the next business day*';
  return `${why ? `${why}; ` : ''}its ${days}th day, ${prettyDay(raw)}, is ${n?.name ?? 'a weekend day or holiday'}${also.map((x) => `, and ${prettyDay(x.day)}, is ${x.name}`).join('')}, ${rolls}`;
};
/** calows22, CL30-5: whether a weekend or holiday moved a 2924m window's end (its words then carry the rule). */
export const caWindowRolled = (p: PacketData, days: 15 | 45): boolean => ((w) => !!w.end && w.end !== w.raw)(caWindowEndOf(p, days));
export const caNotice = (p: PacketData) => p.dates.some((x) => sameDate(x, CA_NOTICE_ROW));
/** A won California trustee sale's window rows dated from the Sale day while it's won and not yet bought (never earlier
 *  than the law's end), the 45-day row only once the reader marked that an eligible bidder gave notice: until then, from
 *  the win on, it has no date, so it is never a deadline. Every other packet is returned as it is. */
export const withCaWindows = (d: { state?: string; kind?: string }, p: PacketData, stage: string): PacketData => {
  if (!ca2924m(d) || !['contract', 'closed', 'owned'].includes(stage)) return p;
  // (After the deed stage the windows are behind the sale: only a 45-day date without a notice is cleared.)
  if (stage !== 'contract') { const notice0 = caNotice(p); return notice0 || !p.dates.some((x) => !x.own && !x.resolved && !!x.when && sameDate(x, CA_BID_ROW)) ? p : { ...p, dates: p.dates.map((x) => (!x.own && !x.resolved && x.when && sameDate(x, CA_BID_ROW) ? { ...x, when: '' } : x)) }; }
  const intent = caWindowEnd(p, 15);
  const bid = caWindowEnd(p, 45);
  const notice = caNotice(p);
  let changed = false;
  const dates = p.dates.map((x) => {
    if (x.own || x.resolved) return x;
    const law = sameDate(x, CA_INTENT_ROW) ? intent : sameDate(x, CA_BID_ROW) ? (notice ? bid : '') : null;
    if (law === null) return x;
    const when = !law ? (sameDate(x, CA_BID_ROW) ? '' : x.when) : x.when && x.when > law ? x.when : law;
    if (when === x.when) return x;
    changed = true;
    return { ...x, when };
  });
  return changed ? { ...p, dates } : p;
};

/** Windows that end on their own (no one acted in time): past their date, they ended; they weren't missed. */
const WINDOWS: { name: string; what: string; then: (kind?: string, state?: string, deedFirst?: boolean) => string; tick?: string; ask?: string; cancel?: boolean; /** Only in this state. */ state?: string }[] = [
  // California trustee sale of a home of 1–4 units (Civil Code 2924m(b)): other eligible bidders' windows, never the reader's deadline.
  { name: CA_INTENT_ROW, state: 'CA', what: 'the eligible bidders’ 15-day window', tick: 'No eligible bidder gave notice in time: mark it handled', then: () => 'ask the trustee in writing whether any eligible bidder sent a bid or a notice of intent to bid by then. If none did, your win stands: mark it handled' },
  { name: CA_BID_ROW, state: 'CA', what: 'the eligible bidders’ 45-day window', tick: 'No eligible bid beat mine: mark it handled', then: () => 'ask the trustee in writing whether an eligible bidder outbid you by then. If none did, your win is final: mark it handled' },
  // (Nevada's form and NRS 113.150: never on another state's deal.)
  { name: 'Seller’s disclosure form due', state: 'NV', what: 'the seller’s disclosure deadline', tick: 'It arrived: mark it handled', ask: 'an answer on whether the seller’s disclosure form arrived, noted in its deal packet', then: () => 'did the seller’s disclosure form arrive? If it didn’t and your sale requires one, you can cancel at any time before closing without penalty (NRS 113.150(1)). Whether yours requires one (a bank’s resale, for example) is a question for your agent or attorney;* cancel in writing' },
  // (X1d: California's TDS row is the day it arrives (or is expected); the 3- or 5-day cancel right runs from delivery, Civil Code 1102.3(c).)
  // (X1f, TX5-F1: a lender's or agency's resale leads with its exemption, with no "hasn't come" answer; CX5-F1: mail counts from the mailing.)
  { name: CA_TDS_ROW, state: 'CA', what: 'the TDS date', tick: 'Going ahead: mark it handled', ask: 'your decision (going ahead, or cancelled in writing in time), noted in its deal packet', then: (k) => `${k === 'reo' ? `the seller may not have to give one: ${CA_TDS_REO_EXEMPT}. If the seller is exempt, there’s no TDS cancel right: rely on your inspection period. If it isn’t, and it` : 'if it'} came after you signed your offer, you can cancel by written notice to the seller or the seller’s agent within 3 days after it’s handed to you, or 5 days after it’s mailed (counted from the day it was mailed, not the day you got it), or after it’s sent electronically if you and the seller agreed to handle the sale electronically (Civil Code 1102.3(c)). If you’re going ahead, mark it handled${k === 'reo' ? '' : `. ${CA_TDS_NOT_COME.slice(0, -1)}`}` },
  // (X1e, CLX4-3: Arizona's land affidavit row is the day it's due; once past, what to do, A.R.S. 33-422(D).)
  // (X1h, CLX7-4: "It came today" adds the cancel deadline, as after "It hasn't come".)
  { name: AZ_LAND_ROW, state: 'AZ', what: 'the affidavit of disclosure', tick: 'Going ahead, or my sale doesn’t need one: mark it handled', ask: 'an answer on whether the affidavit of disclosure arrived, noted in its deal packet', then: () => 'did the seller give you the affidavit of disclosure? If it came, you can cancel within 5 days after it was given to you (A.R.S. 33-422(D)): if it came today, press “It came today”; if it came on an earlier day, enter that day under “It came on” on its row in Key dates. Either way, DeedOwl adds that deadline. If you’re going ahead after it, or your sale doesn’t need one, mark it handled. If it hasn’t arrived and your sale needs one, press “It hasn’t come”, and ask your agent or attorney before closing what that means for your right to cancel*' },
  // (X1g, CLX6-7: Arizona's affidavit that came after it was noted as not arrived: 5 days to rescind, A.R.S. 33-422(D).)
  { name: AZ_LAND_CAME_ROW, state: 'AZ', what: 'your right to cancel over the affidavit of disclosure', tick: 'I didn’t cancel: mark it handled', ask: 'your answer on whether you cancelled, noted in its deal packet', cancel: true, then: () => /* (X1h, CX7-F2: 33-422(D) has no writing rule) */ 'if you cancelled in time (A.R.S. 33-422(D); in writing, to be safe), mark the deal passed; if not, mark it handled' },
  { name: 'HOA resale package: cancel by', what: 'your right to cancel over the HOA resale package', tick: 'I didn’t cancel: mark it handled', ask: 'your answer on whether you cancelled, noted in its deal packet', cancel: true, then: () => 'if you cancelled in writing in time, mark the deal passed; if not, mark it handled' },
  { name: 'Defect cancellation deadline', what: 'your right to cancel over a disclosed defect', tick: 'I didn’t cancel: mark it handled', ask: 'your answer on whether you cancelled, noted in its deal packet', cancel: true, then: () => 'if you cancelled in writing in time, mark the deal passed; if not, mark it handled' },
  { name: 'Redemption period ends', what: 'the redemption period', tick: 'No one redeemed: mark it handled',
    // (X1g, CLX6-1: the state's own office; a deed-first sale's buyer already has the deed, so it isn't asked for outside
    //  Nevada; Nevada's text is unchanged in this batch, its own deed-first rows are listed for the owner.)
    then: (k, st, deedFirst) => `ask ${k === 'taxSale' && st === 'TX' ? 'the county tax assessor-collector' : sellerShort(k, st)} in writing whether anyone redeemed. If no one did, mark it handled${deedFirst && st ? '' : ' and ask for the deed'}` },
  { name: 'Challenge window ends', what: 'the challenge window', tick: 'No suit was filed, and the 90-day limit doesn’t apply*: mark it handled', then: () => 'ask your title company or attorney whether any suit was filed, and whether the 90-day limit for anyone not properly notified (NRS 107.080(6)) still runs. If it does, move the end date; if not, mark it handled' },
  { name: 'Recovery-suit window ends', what: 'the recovery-suit window', tick: 'No suit or counterclaim was filed: mark it handled', then: () => 'ask your title company or attorney whether any suit or counterclaim to recover the property was filed. If not, mark it handled' },
  { name: 'Earliest you may act (unpaid lien)', what: 'the wait before you may act on an unpaid lien', tick: 'Still unpaid, and I’ve asked my attorney: mark it handled', then: () => 'if it’s still unpaid, ask your attorney about your next step, or mark it handled' },
];
/** A window past its date: `text` for a sentence ("the challenge window ended 3 days ago"), `short` for a list. */
export const windowEnded = (what: RowRef, daysAgo: number, kind?: string, state?: string, deedFirst?: boolean): { text: string; short: string; then: string; tick?: string; ask?: string; cancel?: boolean } | null => {
  // (X1d: a call without a state, the Key dates list's “ended” mark, keeps matching Nevada's disclosure row as before;
  //  California's windows still need the state there, as before.)
  const w = WINDOWS.find((x) => sameDate(what, x.name) && (!x.state || x.state === (state ?? 'NV')));
  const ago = `ended ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`;
  // (A Nevada tax deed's 2 years run from its delivery, which may come after the recording the date is counted from.)
  // (The TDS row is a day the statement arrives, not a deadline: its date passed; the cancel right runs from delivery.)
  if (w && sameDate(what, CA_TDS_ROW)) return { text: `you recorded the Transfer Disclosure Statement as received ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`, short: `received ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`, then: w.then(kind), tick: w.tick, ask: w.ask };
  if (w && sameDate(what, AZ_LAND_ROW)) return { text: `the affidavit of disclosure was due ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`, short: `due ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`, then: w.then(kind), tick: w.tick, ask: w.ask };
  if (w && sameDate(what, 'Recovery-suit window ends')) return { text: `${w.what} likely ${ago}`, short: `likely ${ago}`, then: 'ask your title company or attorney when it ended (the 2 years run from the deed’s delivery: the Treasurer records the deed, then delivers it to you, so ask the Treasurer when it was delivered*) and whether any suit or counterclaim to recover the property was filed. If none was, mark it handled', tick: w.tick };
  return w ? { text: `${w.what} ${ago}`, short: ago, then: w.then(kind, state, deedFirst), tick: w.tick, ask: w.ask, cancel: w.cancel } : null;
};
export const calendarReady = (p: PacketData, stage: string) => p.dates.length > 0 && calendarRows(p, stage).every(dateRowComplete);
export const calendarComplete = (p: PacketData, stage: string) => p.calendarReviewedFor === stage && calendarReady(p, stage);

const KEY = 'deedowl.dealPacket.v1';
export const PACKET_KEY = KEY;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

/** One deal's packet, cleaned so old or hand-edited storage can't break the page. */
export function cleanPacket(v: unknown): PacketData {
  const o = obj(v);
  const fit = (['fits', 'no', 'more'] as const).find((f) => f === o.fit) ?? '';
  const dates = (Array.isArray(o.dates) ? o.dates : []).slice(0, MAX_DATES + 40).map((d) => {
    const r = obj(d);
    const when = str(r.when, 10);
    // (A void recorded before the row was renamed keeps counting.)
    /* (a tidied SID row carries the reader's whole name inside its own: room for both) */ const what0 = str(r.what, typeof r.what === 'string' && r.what.startsWith('SID certificate payoff (your note: ') ? 380 : 200);
    const what = /^Treasurer: the sale is void/.test(what0) ? 'The sale is void (the Treasurer said so)' : what0;
    return { when: DATE.test(when) ? when : '', what, who: str(r.who, 120), ...(r.resolved === true ? { resolved: true } : {}), ...(r.own === true ? { own: true, ...(r.notAs === true ? { notAs: true } : {}), ...(typeof r.as === 'string' && r.as.trim() ? { as: str(r.as, 120), ...(r.asAuto === true ? { asAuto: true } : {}) } : {}) } : {}), ...(typeof r.step === 'string' && /^~?[a-z-]{1,24}$/.test(r.step) ? { step: r.step } : {}), ...(r.redeem === true && r.own !== true ? { redeem: true } : {}), ...(typeof r.from === 'string' && r.own !== true && ['researching', 'offer', 'contract', 'closed', 'owned', 'passed'].includes(r.from) ? { from: r.from } : {}) };
  });
  const qa = (Array.isArray(o.qa) ? o.qa : []).slice(0, 40).map((d) => {
    const r = obj(d);
    const on = str(r.on, 10);
    return { role: str(r.role, 30), q: str(r.q, 500), a: str(r.a, 1000), on: DATE.test(on) ? on : '' };
  });
  const earnest = typeof o.earnest === 'number' && Number.isFinite(o.earnest) && o.earnest > 0 ? Math.min(o.earnest, 1e9) : 0;
  const amount = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.min(n, 1e9) : 0;
  return { fit, fitWhy: str(o.fitWhy, 600), dates, qa, earnest, ...(amount(o.optionFee) ? { optionFee: amount(o.optionFee) } : {}), ...(amount(o.depositCredit) ? { depositCredit: amount(o.depositCredit) } : {}), ...(str(o.calendarReviewedFor, 30) ? { calendarReviewedFor: str(o.calendarReviewedFor, 30) } : {}), ...(o.postponedSale === true ? { postponedSale: true } : {}), ...(typeof o.sealedFor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.sealedFor) ? { sealedFor: o.sealedFor } : {}), decisionWhy: str(o.decisionWhy, 1000), conditions: str(o.conditions, 1000) };
}

function loadAll(): Record<string, unknown> {
  try {
    return obj(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return {};
  }
}

/** A Nevada tax sale keeps every SID payoff on the sale's own rows. A reader's own date named as an SID payoff
 *  (“SID payoff to City of Henderson”, “Pay SID Las Vegas”) is made one of those rows here, by fixed rules, so no step
 *  has to guess what a hand-typed reminder means:
 *   - the reader's words are always kept, in the row's name: “SID certificate payoff (your note: …)”, and the row can
 *     be turned back into their own reminder (sidUntidy);
 *   - its payee is “Who handles it” when that names a city, county, town or district, else the payee its name plainly
 *     gives; a name the rules can't read names none, and is never put on a row that names a payee;
 *   - a reminder that is only the bare name (“SID payoff”), undated and unticked, adds nothing and is dropped when the
 *     sale already has an SID row; otherwise a reminder fills the open undated row to its payee, else the blank row
 *     that names none, else becomes a row of its own. Nothing is merged across payees.
 *  Rows the reader marked “my own reminder” (notAs) are left alone. */
export const SID_NOTE = /^SID certificate payoff \(your note: ([^)]*)\)$/;
export type SidMove = { from: string; how: 'row' | 'filled' | 'dropped' };
export const sidTidy = (dates: PacketDate[], today: string = new Date().toLocaleDateString('en-CA')): { dates: PacketDate[]; moved: SidMove[]; map: number[] } => {
  const isOwnSid = (x: PacketDate) => !!x.own && !x.notAs && (sidNamed(x.what) || (!!x.as && sameDate(x.as, 'SID certificate payoff')));
  if (!dates.some(isOwnSid)) return { dates, moved: [], map: dates.map((_, k) => k) };
  const out = dates.map((x, k) => ({ row: { ...x }, id: k }));
  const moved: SidMove[] = [];
  const gone = new Map<number, number>(); // (a merged row's old index → the old index of the row it went to)
  const muni = (w: string) => { const t = w.trim().replace(/\s+/g, ' '); return t && /\b(city|county|town|district)\b/i.test(t) && !/\btreasurer\b/i.test(t) ? t : ''; };
  const same = (payee: string, y: PacketDate) => sidSamePayee({ when: '', what: '', who: payee }, { when: '', what: '', who: y.who ?? '' });
  const BARE = /^\s*(SID (certificate )?pay(off|ment)|(pay|paid)( the)? SID( (certificate )?pay(off|ment))?)\s*$/i;
  for (let guard = 0; guard < 200; guard++) {
    const i = out.findIndex((o) => isOwnSid(o.row));
    if (i < 0) break;
    const x = out[i].row;
    const bare = BARE.test(x.what) || sameDate(x.what, 'SID certificate payoff');
    /* (Who names the payee when it reads as a place: a city, county, town or district, a payee another SID row here already names, or a plain place name; a person or firm, like “My attorney”, is kept as a note) */
    const w0 = (x.who ?? '').trim().replace(/\s+/g, ' ');
    const known = !!w0 && !/^(me|you)\b/i.test(w0) && out.some((o, k) => k !== i && !o.row.own && sameDate(o.row.what, 'SID certificate payoff') && same(w0, o.row));
    /* (…a plain name only when the reminder's own name says it too) */ const place = /^[A-Z][a-z]+( [A-Z][a-z]+){0,3}$/.test(w0) && x.what.toLowerCase().includes(w0.toLowerCase()) ? w0 : '';
    const payee = muni(w0) || (known ? w0 : '') || sidPayee({ ...x, who: '', own: true }) || sidTail(x.what) || place;
    const who = payee;
    const by = w0 && !/^(me|you)\b/i.test(w0) && !(payee && (payee === w0 || same(payee, { when: '', what: '', who: w0 }))) ? w0.replace(/[()]/g, '').slice(0, 120) : '';
    const words = `${x.what.replace(/[()]/g, (c) => (c === '(' ? '[' : ']')).replace(/\s+/g, ' ').trim().slice(0, 200)}${by ? `; handled by ${by}` : ''}`;
    const name = `SID certificate payoff (your note: ${words})`;
    const paid = !!x.resolved && (!x.when || x.when <= today);
    const sale = out.flatMap((o, k) => (k !== i && !o.row.own && sameDate(o.row.what, 'SID certificate payoff') ? [k] : []));
    const mine = payee ? sale.filter((k) => same(payee, out[k].row)) : [];
    const blank = sale.find((k) => !out[k].row.resolved && !out[k].row.when && !sidPayee(out[k].row));
    const drop = () => { moved.push({ from: x.what, how: 'dropped' }); out.splice(i, 1); };
    const into = (k: number) => { moved.push({ from: x.what, how: 'filled' }); gone.set(out[i].id, out[k].id); out[k].row = { ...out[k].row, what: name, when: x.when || out[k].row.when, who: sidPayee(out[k].row) ? out[k].row.who : who || out[k].row.who, ...(paid ? { resolved: true } : {}) }; out.splice(i, 1); };
    const own = () => { moved.push({ from: x.what, how: 'row' }); out[i].row = { when: x.when, what: name, who, ...(paid ? { resolved: true } : {}), ...(x.step ? { step: x.step } : {}) }; };
    // (Only ever onto a row with no day and no tick: the open row to its payee, or the blank one. A dated or paid row
    //  is never changed: a second date to the same payee stays a row of its own, and a note on both says so.)
    const empty = payee ? mine.find((k) => !out[k].row.resolved && !out[k].row.when && !SID_NOTE.test(out[k].row.what)) : undefined;
    if (bare && !payee && !by && !x.when && !x.resolved && sale.length) drop();
    else if (empty !== undefined) into(empty);
    else if (blank !== undefined && !SID_NOTE.test(out[blank].row.what)) into(blank);
    else own();
  }
  const at = new Map(out.map((o, k) => [o.id, k]));
  return { dates: out.map((o) => o.row), moved, map: dates.map((_, k) => at.get(k) ?? at.get(gone.get(k) ?? -1) ?? -1) };
};
/** A tidied SID row, back to the reader's own reminder with the words they typed (their choice: it isn't matched again). */
export const sidUntidy = (x: PacketDate): PacketDate => { const m = x.what.match(SID_NOTE); if (!m) return x; const [what, by] = m[1].split('; handled by '); return { when: x.when, what: what.replace(/\[/g, '(').replace(/\]/g, ')'), who: by ?? x.who ?? '', ...(x.resolved ? { resolved: true } : {}), own: true, notAs: true }; };
/** A site row read as removed while a line works out what its Remove would lead to (calows12, T20-F3), or null. */
let readWithout: { dealId: string; row: string } | null = null;
/** The packet as stored, with no tidying (the Key dates editor, while a row is being typed). */
export const loadPacketRaw = (dealId: string): PacketData => {
  const p = cleanPacket(loadAll()[dealId]);
  if (!readWithout || readWithout.dealId !== dealId) return p;
  const k = p.dates.findIndex((x) => !x.own && x.what === readWithout?.row);
  return k < 0 ? p : { ...p, dates: p.dates.filter((_, j) => j !== k) };
};
/** Runs `f` reading the packet as if its site row `row` were removed, as Remove does, without changing what's stored
 *  (savePacket writes nothing meanwhile). */
function asIfRemoved<T>(dealId: string, row: string, f: () => T): T {
  const was = readWithout;
  readWithout = { dealId, row };
  try { return f(); } finally { readWithout = was; }
}
/** Whether this packet belongs to a Nevada tax sale (the only sale with SID payoff rows). */
export const sidTidyFor = (dealId: string): boolean => { const id = dealId.replace(/^analyzed:/, ''); const d = loadDeals().find((x) => x.id === id); /* (after the deed, an “SID …” reminder is more likely the yearly assessment than the sale's payoff: left as the reader's own) */ return !!d && d.state === 'NV' && d.kind === 'taxSale' && !['closed', 'owned', 'passed'].includes(d.stage ?? ''); };
export const sidAfterFor = (dealId: string): boolean => { const id = dealId.replace(/^analyzed:/, ''); const d = loadDeals().find((x) => x.id === id); return !!d && d.state === 'NV' && d.kind === 'taxSale' && ['closed', 'owned', 'passed'].includes(d.stage ?? ''); };
export const loadPacket = (dealId: string): PacketData => { const p = loadPacketRaw(dealId); if (!p.dates.some((x) => !!x.own && !x.notAs)) return p; /* (a Nevada tax sale after the deed, or passed: an “SID …” reminder is the reader's own, and no step reads it as the sale's payoff) */ if (sidAfterFor(dealId)) return p.dates.some((x) => !!x.own && !x.notAs && !x.as && sidNamed(x.what)) ? { ...p, dates: p.dates.map((x) => (!!x.own && !x.notAs && !x.as && sidNamed(x.what) ? { ...x, notAs: true } : x)) } : p; if (!sidTidyFor(dealId)) return p; const t = sidTidy(p.dates); return t.moved.length ? { ...p, dates: t.dates } : p; };

/** Runs after each save (dealStage settles roadmap steps' date rows there). A hoisted function holds the hook, so
 * registering works while the two modules are still loading each other. */
type SaveHook = { hook?: (dealId: string) => void };
export function onPacketSaved(f: (dealId: string) => void) { (onPacketSaved as unknown as SaveHook).hook = f; }
export function savePacket(dealId: string, p: PacketData) {
  // (Never while a packet is read as if a row were removed: that view isn't the reader's data.)
  if (readWithout) return;
  try {
    const all = loadAll();
    all[dealId] = cleanPacket(p);
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable: the packet lasts for this visit */
  }
  // (A California court sale's Fix and sell numbers follow its notice-of-sale answer, given or taken back here.)
  try { if (dealId.startsWith('analyzed:')) { const dd = loadDeals().find((x) => `analyzed:${x.id}` === dealId); if (dd && dd.state === 'CA' && dd.kind === 'court') { followCaCourtAnswer(dd); syncCaCourtNoneRows(dd); } } } catch { /* the numbers stay as they were */ }
  try { (onPacketSaved as unknown as SaveHook).hook?.(dealId); } catch { /* a settle that fails leaves the save as it was */ }
}

export function removePacket(dealId: string) {
  try {
    const all = loadAll();
    if (!(dealId in all)) return;
    delete all[dealId];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable */
  }
}

const isOffer = (d: Pick<Deal, 'kind'>) => d.kind === 'listing' || d.kind === 'reo' || d.kind === 'short';

/** One date to put on the calendar. Texas contract dates also say how each is counted, who acts, what to do and
 * what happens if it's missed, with the form paragraph in `why`. */
export interface DateGuide {
  what: string;
  when?: string;
  who?: string;
  todo?: string;
  missed?: string;
  why?: string;
}

/** Texas earnest money and option fee (20-19, 5A, 5C and 5D). Under a short sale addendum they're still due on time (45-2, C). */
const TX_DEPOSIT_DATES: DateGuide[] = [
  { what: 'Earnest money due', when: 'Within 3 days after the effective date. If the last day is a Saturday, Sunday or legal holiday, the end of the next day that isn’t one.', who: 'You, to the escrow agent (usually the title company)', todo: 'Deliver the amount written in the contract and keep the receipt.', missed: 'The seller can end the contract (or use its other remedies) by notice before you deliver it.', why: 'TREC 20-19, paragraphs 5A and 5C' },
  { what: 'Option fee due', when: 'Same 3 days and the same weekend and holiday rule.', who: 'You, to the escrow agent', todo: 'Deliver it with the earnest money or separately.', missed: 'You don’t get the option period: no right to end the contract for any reason.', why: 'TREC 20-19, paragraphs 5A and 5D' },
];

const TX_OPTION_END: DateGuide = { what: 'Option period ends (5 p.m.)', when: 'The number of days written in the contract after the effective date, by 5 p.m. local time. The weekend rule for payments doesn’t move it.', who: 'You', todo: 'If you want out, give the seller written notice of termination before then.', missed: 'You can’t end the contract for any reason anymore; only the contract’s other conditions remain.', why: 'TREC 20-19, paragraph 5B' };
/** Under a short sale addendum the termination window starts at signing and runs on past the Amended Effective Date (45-2, F). */
const TX_SHORT_OPTION_END: DateGuide = { ...TX_OPTION_END, when: 'Starts when you both sign and keeps running while you wait for the lender; when it ends depends on how paragraph 5’s days are counted after the Amended Effective Date* (45-2, F). Have your agent write the exact date into an amendment.', why: 'TREC 20-19, paragraph 5B; TREC 45-2, paragraph F' };

/** "the effective date", or for a short sale the Amended Effective Date that performance counts from (45-2, D). */
const AMENDED = 'the Amended Effective Date (the day the seller tells you of the lender’s approval, 45-2, D)';
const after = (short: boolean) => (short ? AMENDED : 'the effective date');
const plus45 = (why: string, short: boolean) => (short ? `${why}; TREC 45-2, paragraph D` : why);

/** Texas Seller's Disclosure Notice (20-19, 7B(2)): only when that box is checked. */
const txDisclosureDate = (short: boolean): DateGuide => ({ what: 'Seller’s Disclosure Notice due (only if box 7B(2) is checked)', when: `Within the days written in 7B(2) after ${after(short)}. Your deadline to end the contract is 7 days after you receive it, or closing if that comes first. A lender reselling a home it took back at a foreclosure sale (or by a deed in lieu) doesn’t have to give one (Property Code 5.008(e)(4)), and neither does a government agency such as HUD (5.008(e)(9)), so a bank-owned sale may check box 7B(3) instead.`, who: 'The seller delivers it; you read it', todo: 'Record the day you receive it and put the 7-day deadline on the calendar.', missed: 'If it never comes, you can end the contract any time before closing. Once it comes, you can end it for any reason within 7 days or before closing, whichever is first, with your earnest money back; after that, this right is gone.', why: plus45('TREC 20-19, paragraph 7B; Property Code 5.008(f)', short) });

/** Texas HOA subdivision information (36-11, paragraph A): only with the HOA addendum. */
const txHoaDate = (short: boolean): DateGuide => ({ what: 'HOA subdivision information due (only with the HOA addendum)', when: `Within the days written in paragraph A after ${after(short)}, if box 1 (the seller gets it) or box 2 (you get it) is checked. Your deadline to end the contract is 3 days after you receive it, or closing if that comes first. Under box 2 you count as having received it on the day written in paragraph A even if it comes later, so the 3 days can run from that date. If box 3 is checked and you asked for an updated resale certificate, the seller must deliver it within 10 days after you pay for it, and you can end the contract if it doesn’t come in time.`, who: 'The seller (box 1) or you (box 2) get it from the association', todo: 'Record the day you receive the restrictions, bylaws, rules and resale certificate, read them, and put the 3-day deadline on the calendar. Under box 2, order it right away and treat the day written in paragraph A as your receipt date if it hasn’t come by then.', missed: 'After the 3 days you can’t end the contract over the HOA documents, except if they turn out untrue or change for the worse before closing (paragraph B). Under box 1, if the seller never delivers them, you can end the contract any time before closing.', why: plus45('TREC 36-11, paragraphs A and B', short) });

/** Texas title objections (20-19, 6D). */
const TX_TITLE_DATE: DateGuide = { what: 'Title objections due', when: 'The days written in paragraph 6D after you receive the title commitment, the exception documents and the survey, or the closing date if that’s sooner.', who: 'You (with your agent or attorney)', todo: 'Read the commitment, exception documents and survey, and send the seller written objections to any problem you want fixed.', missed: 'You give up your right to object, except to the requirements in Schedule C of the commitment.', why: 'TREC 20-19, paragraph 6D' };

/** Texas water disclosure (20-19, 7I(2)): only when that box is checked. */
const txWaterDate = (short: boolean): DateGuide => ({ what: 'Seller’s Water Disclosure due (only if box 7I(2) is checked)', when: `Within the days written in 7I(2) after ${after(short)}. Your review deadline is 7 days after you receive it, or closing if that comes first.`, who: 'The seller delivers it; you read it', todo: 'Record the day you receive it and put the 7-day deadline on the calendar.', missed: 'If it never comes, you can end the contract before closing. Once it comes, you can end it within 7 days or before closing, whichever is first, with your earnest money back. With box 1 (already received) or box 3 (not required) there’s no such window.', why: plus45('TREC 20-19, paragraph 7I', short) });

/** Texas financing dates: the appraisal addendum (49-1) and the financing addendum's two approvals (40-11, paragraph 2A and 2B). */
const txAppraisalDate = (short: boolean): DateGuide => ({ what: 'Appraisal addendum deadline (only if you have one)', when: `The days written in box 3 of the addendum, after ${after(short)}.`, who: 'You', todo: 'If the lender’s appraisal comes in under the amount written there, give notice of termination with a copy of the appraisal.', missed: 'You lose that extra right to end the contract; the Property Approval right may still apply.', why: plus45('TREC 49-1, box 3', short) });
const txLoanDates = (short: boolean): DateGuide[] => [
  { what: 'Buyer Approval deadline (only if paragraph 2A’s “subject to Buyer Approval” box is checked)', when: `The days written in paragraph 2A after ${after(short)}.`, who: 'You and your lender', todo: 'If the lender can’t approve you, give notice of termination with the lender’s written statement of the reasons.', missed: 'The contract is no longer subject to your loan approval, so if the loan later falls through, your earnest money is at risk.*', why: plus45('TREC 40-11, paragraph 2A', short) },
  { what: 'Property Approval deadline (only with the financing addendum)', when: 'The 3rd day before the closing date.', who: 'You and your lender', todo: 'If the lender says the property doesn’t meet its requirements (appraisal, insurability or required repairs), give notice of termination with the lender’s written statement. If your appraisal addendum (TREC 49-1) has box 1 checked, or box 2 and the appraisal is at or above the amount written there, a low appraisal alone isn’t a reason you can use, and if the lender then lends less because of the appraisal, you make up the difference in cash at closing (49-1).', missed: 'Property Approval is treated as obtained.', why: 'TREC 40-11, paragraph 2B; TREC 49-1, boxes 1 and 2' },
];

const names = (xs: string[]): DateGuide[] => xs.map((what) => ({ what }));

/** A sale with no owner redemption, in words: Nevada's and Utah's trustee sales are confirmed by statute; others
 *  carry an asterisk. */
export function noRedemptionWords(d: Pick<Deal, 'state' | 'kind'>): string {
  if (d.state === 'NV' && d.kind === 'trustee') return 'Nevada trustee sales are made “without equity or right of redemption” (NRS 107.080(5)).';
  // Utah Code 57-1-28(3) (le.utah.gov): the trustee's deed conveys the title "without right of redemption".
  if (d.state === 'UT' && d.kind === 'trustee') return 'Utah trustee sales convey the title “without right of redemption” (Utah Code 57-1-28(3)).';
  // A.R.S. 33-811(E) (azleg.gov): the trustee's deed conveys title "absolute without right of redemption".
  if (d.state === 'AZ' && d.kind === 'trustee') return 'Arizona trustee sales convey the title “absolute without right of redemption” (A.R.S. 33-811(E)).';
  if (d.state === 'TX' && d.kind === 'trustee') return 'A Texas mortgage foreclosure has no redemption.*';
  return 'This kind of sale doesn’t usually carry a right of redemption.*';
}

/** The same, short, for a line in My deals. */
export function noRedemptionShort(d: Pick<Deal, 'state' | 'kind'>): string {
  if (d.kind === 'trustee' && (d.state === 'NV' || d.state === 'UT' || d.state === 'AZ')) return `${d.state === 'NV' ? 'Nevada' : d.state === 'UT' ? 'Utah' : 'Arizona'} trustee sales carry no right of redemption`;
  if (d.kind === 'trustee' && d.state === 'TX') return 'a Texas mortgage foreclosure has no redemption*';
  return 'this kind of sale doesn’t usually carry a right of redemption*';
}

/**
 * Who can redeem after this deal's sale, for the wait in its Fix and sell numbers, as Fix and sell names it: the United
 * States after a sale that wiped out a junior federal lien, else the owner. Null when the wait is your own what-if on a
 * sale with no owner redemption (a Nevada trustee sale, for one: NRS 107.080(5) sells "without equity or right of
 * redemption").
 */
/** A redeemed property: its purchase numbers are kept as a record, but no longer apply. */
const REDEEMED_NOTE = 'This property was redeemed: you’re repaid your price plus what the law adds, and you don’t get the property. Your purchase numbers stay in Analyze as a record.';
/** A lien certificate the owner paid off. */
const PAID_OFF_NOTE = 'The owner paid off this lien: you’re repaid what you paid plus the interest the law adds. Your purchase numbers stay in Analyze as a record.';
/** calows25, T34-F2: a California court or HOA deal redeemed after the reader sold it: whose money it is is the attorney's
 *  question (as Analyze says), and, once the settle row is ticked, the record only. */
const redeemedNote = (d: Deal) => (d.kind === 'lien' ? PAID_OFF_NOTE : /* (xs1, E7: every state's deal redeemed after the reader sold it) */ !!loadOwned()[d.id]?.sold && caRedeemedAfterSale(d) ? (caRedeemedSettled(d) ? 'This property was redeemed after you sold it, and the redemption money is settled. Your purchase numbers stay in Analyze as a record.' : 'This property was redeemed after you sold it: whether the redemption money is yours or your buyer’s, and what you owe your buyer, are your attorney’s questions*. Your purchase numbers stay in Analyze as a record.') : /* (xs1, E2: a Texas deed came first) */ txRedemption(d) ? 'This property was redeemed: you’re repaid your price plus what the law adds, and it goes back to the former owner. Your purchase numbers stay in Analyze as a record.' : REDEEMED_NOTE);

export function redemptionWho(d: Pick<Deal, 'state' | 'kind'> & { id?: string }, i: BidInputs): string | null {
  const rule = redemptionRule(d, i);
  if (rule === 'usFederal' || rule === 'usCourt') return 'the United States';
  // (After an HOA, sheriff or IRS sale, a junior lienholder can redeem too, not only the owner: NRS 116.31166(3), 21.200; 26 U.S.C. 6337(b)(1).)
  if (rule === 'hoa' || rule === 'sheriff' || rule === 'irs') return 'someone';
  // A sale that usually carries no redemption (the rule it starts from is "none": a trustee's mortgage foreclosure, a
  // Texas execution sale) makes a typed wait your what-if; the special rules it also offers (Texas property tax loans)
  // apply only when picked.
  return rule === 'custom' && redemptionChoicesFor(d.state, d.kind).start === 'none' ? null : 'the owner';
}

/** The redemption rule this deal's Fix and sell numbers follow: the one picked from the menu while its numbers still
 *  match, else the rule those numbers match, else "custom" (your own numbers). */
export function redemptionRule(d: Pick<Deal, 'state' | 'kind'> & { id?: string }, i: BidInputs): string {
  const offered = offeredRedemptionRules(d.state, d.kind);
  const pre = `rulePick_${d.state}_${d.kind}_`;
  const pick = d.id ? [...readConfirmed(`fsf.bid.analyzed-${d.id}.v1`)].find((x) => x.startsWith(pre)) : undefined;
  const pr = pick ? offered[pick.slice(pre.length)] : undefined;
  // (A rule picked from the menu counts while the numbers are still that rule's, as in Fix and sell.)
  const rule = pr && pr.months === i.redemptionMonths && pr.ratePct === i.redemptionRatePct && pr.daily === (i.redemptionDaily ?? 0) && pr.flat === (i.redemptionFlat ?? 0) ? pick!.slice(pre.length) : ruleOf(i, offered);
  return rule;
}

/** The shortest owner redemption period the law sets for this kind of sale (in its menu), in months; 0 when there is none,
 *  or when the menu also offers "No redemption" (a California or Arizona court sale, an IRS sale: the law may set none). */
export function shortestRedemptionMonths(d: Pick<Deal, 'state' | 'kind'>): number {
  if (redemptionChoicesFor(d.state, d.kind).keys.includes('none')) return 0;
  const ms = Object.entries(offeredRedemptionRules(d.state, d.kind)).filter(([k, r]) => !['none', 'usFederal', 'usCourt'].includes(k) && r.months > 0).map(([, r]) => r.months);
  return ms.length ? Math.min(...ms) : 0;
}

/** Your wait, as shown (to a tenth of a month), is under the shortest period the law sets for this sale (0: none). */
export const shorterThanLaw = (months: number, shortest: number): boolean => shortest > 0 && Math.round(months * 10) / 10 < shortest;

/** Your wait in words: "a 3-month redemption wait", or "no redemption wait" for one that shows as 0. */
export const waitWords = (months: number): string => (months > 0 ? `a ${months}-month redemption wait` : 'no redemption wait');

/** The shortest period, in its rule's own words, with months where those are days or years ("180 days (about 6
 *  months)"); "" when there is none (as shortestRedemptionMonths). */
export function shortestRedemptionWords(d: Pick<Deal, 'state' | 'kind'>, inParens = false): string {
  const m = shortestRedemptionMonths(d);
  if (!m) return '';
  const r = Object.entries(offeredRedemptionRules(d.state, d.kind)).find(([k, x]) => !['none', 'usFederal', 'usCourt'].includes(k) && x.months === m)?.[1];
  // (The period in a rule's label: "Tax sale, other property: 180 days, up to +25%…" gives "180 days".)
  const said = r?.label.split(': ')[1]?.split(', ')[0]?.trim() ?? '';
  return !said ? monthsWord(m) : /month/.test(said) ? said : inParens ? `${said}, about ${monthsWord(m)}` : `${said} (about ${monthsWord(m)})`;
}

/** "N months", or "1 month". */
export const monthsWord = (n: number): string => `${n} month${n === 1 ? '' : 's'}`;

/** The redemption rule this deal's saved Fix and sell numbers follow, or null with none saved. */
function savedRule(d: Pick<Deal, 'state' | 'kind'> & { id?: string; plan?: Deal['plan'] }): string | null {
  if (!d.id || d.plan !== 'flip') return null;
  const raw = read(`fsf.bid.analyzed-${d.id}.v1`);
  if (!raw || typeof raw !== 'object') return null;
  const i = sanitizeInputs(raw, BLANK_INPUTS);
  const rule = redemptionRule(d, i);
  // "No redemption" you didn't choose (no wait typed, not confirmed, not picked) isn't set yet: Fix and sell starts
  // from the rule you last picked for this kind of sale, else the sale's own, as it does when it opens.
  const choices = redemptionChoicesFor(d.state, d.kind);
  const typed = readConfirmed(`fsf.bid.analyzed-${d.id}.v1`);
  const pickedHere = choices.keys.find((k) => typed.has(`rulePick_${d.state}_${d.kind}_${k}`));
  // (A California court sale the packet answered "No" for, with no rule picked here: no redemption, as Fix and sell shows it.)
  if (rule === 'none' && !i.redemptionChecked && !typed.has(`rulePick_${d.state}_${d.kind}_custom`) && (pickedHere ? pickedHere !== 'none' : choices.start !== 'none' && !(d.state === 'CA' && d.kind === 'court' && caCourtAnswer(d.id) === 'no'))) return pickedHere ?? choices.start;
  return rule;
}

/** An IRS sale with "No redemption" picked in Fix and sell (a court-ordered sale can allow none): a deed, not a certificate first. */
export const irsWithoutRedemption = (d: Pick<Deal, 'state' | 'kind'> & { id?: string; plan?: Deal['plan'] }): boolean => d.kind === 'irs' && savedRule({ ...d, plan: 'flip' }) === 'none';

/** California (leginfo.legislature.ca.gov): a nonjudicial HOA sale can be redeemed for 90 days (Civil Code 5715(b), CCP
 *  729.035); a court (sheriff's) sale that the judgment makes subject to redemption, for 3 months if the sale paid the
 *  debt with interest and costs, else 1 year (CCP 729.010, 729.030). The levying officer gives a certificate of sale
 *  first (729.040), the deed (or, after an HOA sale, the trustee's deed) only after the period, if no one redeemed
 *  (729.080(a)). A court sale follows the packet's notice-of-sale answer; with none, it counts as having no redemption
 *  only when "No redemption" is set in Fix and sell and confirmed there ("I've checked the records"): an unconfirmed
 *  pick doesn't settle the question, so the steps still ask it (caCourtUnconfirmed) and stay conditional. */
export const caRedemption = (d: { state?: Deal['state']; kind: Deal['kind']; id?: string }): boolean => d.state === 'CA' && (d.kind === 'hoa' || (d.kind === 'court' && (((a) => (a ? a === 'yes' : !caCourtNoneConfirmed(d.id)))(caCourtAnswer(d.id)))));
/** xs1 (E1): an Arizona or Utah court (sheriff's) sale, which gives a certificate of sale first and the deed only after the
 *  redemption period: Arizona 6 months, or 30 days when the judgment found the property abandoned (A.R.S. 12-1282(A),
 *  (B)), then 5 days for each junior lien creditor in turn (12-1282(C)), the deed only after all of them (12-1286(A));
 *  Utah 180 days (URCP 69B(i), 69C(d), (h)). Unless "No redemption" is the rule saved in Fix and sell (read whatever the
 *  plan is now, as an IRS sale's is; the same test puts "Redemption period ends" on its calendar). */
export const courtRedemption = (d: { state?: Deal['state']; kind: Deal['kind']; id?: string; plan?: Deal['plan'] }): boolean => (d.state === 'AZ' || d.state === 'UT') && d.kind === 'court' && savedRule({ state: d.state, kind: 'court', id: d.id, plan: 'flip' }) !== 'none';
/** xs1 (E1): an Arizona court sale whose Fix and sell rule is the 30-day one (the judgment found the property abandoned). */
export const azCourtAbandoned = (d: { state?: Deal['state']; kind: Deal['kind']; id?: string; plan?: Deal['plan'] }): boolean => d.state === 'AZ' && d.kind === 'court' && savedRule({ state: 'AZ', kind: 'court', id: d.id, plan: 'flip' }) === 'azJudicialAbandoned';
/** xs1 (E2): a Texas tax sale or HOA sale, which gives the deed first and leaves the owner a redemption period after it:
 *  a tax sale 2 years (homestead, agricultural land, a mineral interest) or 180 days from the day the deed is filed for
 *  record (Tax Code 34.21(a), (e)); a subdivision HOA sale 180 days after the HOA mails its notice of the sale (Property
 *  Code 209.010(a), 209.011(b)); a condominium association sale 90 days after the sale (82.113(g)). Unless "No
 *  redemption" is the rule in Fix and sell. */
export const txRedemption = (d: { state?: Deal['state']; kind: Deal['kind']; id?: string; plan?: Deal['plan'] }): boolean => d.state === 'TX' && (d.kind === 'taxSale' || d.kind === 'hoa') && savedRule({ state: 'TX', kind: d.kind, id: d.id, plan: 'flip' }) !== 'none';
/** xs1 (E5): the redemption rule a deal follows: the one saved in Fix and sell (read whatever the plan is now), else the
 *  sale's own starting rule. */
export const ruleFor = (d: { state: Deal['state']; kind: Deal['kind']; id?: string }): string => savedRule({ state: d.state, kind: d.kind, id: d.id, plan: 'flip' }) ?? redemptionChoicesFor(d.state, d.kind).start;
/** xs1 (E2): which Texas rule a deal follows: 'long' (2 years) or 'short' (180 days) after a tax sale; 'subdivision' or
 *  'condo' after an HOA sale. A rule not picked in Fix and sell plans for the longer one, as Fix and sell starts. */
export const txRedemptionRule = (d: { state?: Deal['state']; kind: Deal['kind']; id?: string; plan?: Deal['plan'] }): 'long' | 'short' | 'subdivision' | 'condo' | '' => {
  if (!txRedemption(d)) return '';
  const r = savedRule({ state: 'TX', kind: d.kind, id: d.id, plan: 'flip' });
  return d.kind === 'taxSale' ? (r === 'txTaxOther' ? 'short' : 'long') : r === 'txHoaCondo' ? 'condo' : 'subdivision';
};
/** A California court sale whose Fix and sell numbers use "No redemption" and the reader confirmed it there ("I've
 *  checked the records"): with no packet answer, the deed-of-sale steps follow (CCP 701.660). */
function caCourtNoneConfirmed(id?: string): boolean {
  if (!id || savedRule({ state: 'CA', kind: 'court', id, plan: 'flip' }) !== 'none') return false;
  const raw = read(`fsf.bid.analyzed-${id}.v1`);
  return !!raw && typeof raw === 'object' && !!sanitizeInputs(raw, BLANK_INPUTS).redemptionChecked;
}
/** Takes back "No redemption" confirmed in Fix and sell on a California court sale, as Fix and sell's own "Undo" does
 *  (only the confirmation: the rule picked there stays), and restores the packet's redemption rows the confirmation
 *  tidied (syncCaCourtNoneRows). For Analyze on a rent or commercial plan, where Fix and sell (and its Undo) isn't
 *  shown. Returns whether anything changed. Any other deal, or one not confirmed that way: nothing. */
export function undoCaCourtNoneConfirm(id?: string): boolean {
  const d = id ? loadDeals().find((x) => x.id === id) : undefined;
  if (!id || !d || d.state !== 'CA' || d.kind !== 'court' || !caCourtNoneConfirmed(id) || caCourtAnswer(id)) return false;
  const key = `fsf.bid.analyzed-${id}.v1`;
  const raw = read(key);
  if (!raw || typeof raw !== 'object') return false;
  try { localStorage.setItem(key, JSON.stringify({ ...(raw as object), redemptionChecked: 0 })); } catch { return false; }
  try { syncCaCourtNoneRows({ id, state: 'CA', kind: 'court' }); } catch { /* the rows stay as they were */ }
  return true;
}
/** A California court sale whose Fix and sell numbers use "No redemption" without the reader confirming it: the steps
 *  still ask the notice-of-sale question, and say the pick isn't confirmed. */
export function caCourtNoneUnconfirmed(id?: string): boolean {
  return !!id && savedRule({ state: 'CA', kind: 'court', id, plan: 'flip' }) === 'none' && !caCourtNoneConfirmed(id);
}
/** The reader's answer on a California court sale: the notice of sale says the property is sold subject to the right of
 *  redemption (CCP 729.010(b)(1)), so a certificate of sale comes first. */
export const CA_COURT_RED_YES = 'Notice of sale: sold subject to redemption';
/** The reader's answer on a California court sale: the notice of sale doesn't say so, or the levying officer gave a deed
 *  of sale on payment (CCP 701.660); that sale is absolute (701.680). */
export const CA_COURT_RED_NO = 'Notice of sale: no redemption (deed of sale)';
/** A California court sale's answer from its packet ('' until the reader gives one). Once given, it wins over Fix and
 *  sell's rule pick for the deal's steps, Key dates and guide (Fix and sell's own numbers keep the pick). */
export const caCourtAnswer = (id?: string): 'yes' | 'no' | '' => {
  if (!id) return '';
  // (Only a row marked handled is an answer: un-ticking it takes the answer back, and the question returns.)
  const rows = loadPacketRaw(`analyzed:${id}`).dates.filter((x) => !x.own && !!x.resolved);
  return rows.some((x) => sameDate(x, CA_COURT_RED_NO)) ? 'no' : rows.some((x) => sameDate(x, CA_COURT_RED_YES)) ? 'yes' : '';
};
/** Renames the site's rows named `from` to `to`, keeping one row of that name: a handled one first, else a dated one,
 *  else the first, with its date and tick; the others go. The reader's own rows stay as they are. (An answer given,
 *  taken back and given again leaves one recording row, not two.) */
export function renameMerged<T extends { what: string; when: string; own?: boolean; resolved?: boolean }>(rows: T[], from: string, to: string): T[] {
  const hit = (x: T) => !x.own && (sameDate(x, from) || sameDate(x, to));
  const idx = rows.map((x, k) => (hit(x) ? k : -1)).filter((k) => k >= 0);
  if (!idx.length) return rows;
  const keep = idx.find((k) => !!rows[k].resolved) ?? idx.find((k) => !!rows[k].when) ?? idx[0];
  return rows.flatMap((x, k) => (!hit(x) ? [x] : k === keep ? [sameDate(x, to) ? x : { ...x, what: to }] : []));
}
/** The reader's follow-up answer on a California court sale the notice says is subject to redemption (cafix14, T14-F1):
 *  the sale's proceeds covered the debt with interest and costs, so the redemption period is 3 months (CCP 729.030(a)). */
export const CA_COURT_PAID_YES = 'Sale proceeds: covered the debt (3-month redemption)';
/** …or that isn't confirmed (they didn't, or the reader isn't sure): the steps count the 1-year period (CCP 729.030(b)). */
export const CA_COURT_PAID_NO = 'Sale proceeds: not confirmed to cover the debt (1-year redemption)';
/** A California court sale's follow-up answer from its packet, read only with a "Yes" notice-of-sale answer ('' until
 *  given, and once that answer is taken back). Handled rows only, as caCourtAnswer; both somehow marked counts as the
 *  longer period. */
export const caCourtPaidAnswer = (id?: string): 'paid' | 'unpaid' | '' => {
  if (!id || caCourtAnswer(id) !== 'yes') return '';
  const rows = loadPacketRaw(`analyzed:${id}`).dates.filter((x) => !x.own && !!x.resolved);
  return rows.some((x) => sameDate(x, CA_COURT_PAID_NO)) ? 'unpaid' : rows.some((x) => sameDate(x, CA_COURT_PAID_YES)) ? 'paid' : '';
};
/** calows18, CL26-2: a sold deal's "Yes" step answered: the reader asked their attorney about the buyer's title (dated the day they mark it). */
export const CA_COURT_TITLE_ASKED = 'Asked my attorney about my buyer’s title';
/** The answer rows, which are never a date task or the Next line of their own (an un-ticked one is an answer taken back). */
export const CA_COURT_ANSWER_ROWS = [CA_COURT_RED_YES, CA_COURT_RED_NO, CA_COURT_PAID_YES, CA_COURT_PAID_NO, CA_COURT_TITLE_ASKED];
/** The notice-of-sale answer in words, for Fix and sell and the packet. */
export const caCourtAnswerWords = (a: 'yes' | 'no'): string => (a === 'no' ? 'the notice of sale doesn’t say the sale is subject to redemption, or that you got a deed of sale (CCP 701.660)' : 'the notice of sale says the sale is subject to redemption (CCP 729.010)');
/** A California court sale's rule picked by the reader in Fix and sell (a menu pick, or "custom" for a typed wait), or ''. */
export const caCourtPick = (id?: string): string => {
  if (!id) return '';
  const pre = 'rulePick_CA_court_';
  const k = [...readConfirmed(`fsf.bid.analyzed-${id}.v1`)].find((x) => x.startsWith(pre));
  return k ? k.slice(pre.length) : '';
};
/** Marks Fix and sell numbers that follow the packet's answer (not the reader's own pick), so taking the answer back undoes it. */
export const CA_FOLLOWS = 'caCourtFollowsPacket';
/** Whether a redemption rule agrees with the packet's answer: "No" means none; "Yes" means one with a wait. */
export const caRuleAgrees = (a: 'yes' | 'no', rule: string, months: number): boolean => (a === 'no' ? rule === 'none' || Math.round(months * 10) === 0 : rule !== 'none' && Math.round(months * 10) > 0);
/**
 * A California court sale's saved Fix and sell numbers follow its packet answer while the reader hasn't picked a rule
 * there: "No" means no redemption wait; "Yes" keeps a redemption rule (the 1-year one, unless "debt paid" is already
 * set). Taking the answer back returns numbers it changed to the 1-year start. The reader's own pick (or typed wait),
 * or a rule they confirmed there, is never changed: Fix and sell and the packet name the disagreement instead (caCourtConflict). Returns whether the
 * saved numbers changed.
 */
export function followCaCourtAnswer(d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] | string } | undefined): boolean {
  if (!d?.id || d.state !== 'CA' || d.kind !== 'court') return false;
  const key = `fsf.bid.analyzed-${d.id}.v1`;
  const raw = read(key);
  if (!raw || typeof raw !== 'object') return false;
  const typed = readConfirmed(key);
  const i = sanitizeInputs(raw, BLANK_INPUTS);
  // (A rule the reader picked, or confirmed with "I’ve checked the records", is theirs: never changed here.)
  if (caCourtPick(d.id) || i.redemptionChecked) return false;
  const rule = ruleOf(i, offeredRedemptionRules('CA', 'court'));
  const a = caCourtAnswer(d.id);
  const rules = redemptionPresetsFor('CA');
  const to = a === 'no' ? (caRuleAgrees('no', rule, i.redemptionMonths) ? null : 'none') : a === 'yes' ? (caRuleAgrees('yes', rule, i.redemptionMonths) ? null : 'caJudicialShort') : typed.has(CA_FOLLOWS) && rule === 'none' && !i.redemptionChecked ? 'caJudicialShort' : null;
  const mark = a !== '' && (to !== null || typed.has(CA_FOLLOWS));
  if (to) {
    const r = rules[to];
    try { localStorage.setItem(key, JSON.stringify({ ...(raw as object), redemptionMonths: r.months, redemptionRatePct: r.ratePct, redemptionDaily: r.daily, redemptionFlat: r.flat, redemptionFlat2Pct: r.flat2Pct, redemptionChecked: 0 })); } catch { /* storage unavailable */ }
  }
  if (mark !== typed.has(CA_FOLLOWS)) saveConfirmed(key, new Set([...typed].filter((x) => x !== CA_FOLLOWS).concat(mark ? [CA_FOLLOWS] : [])));
  return to !== null;
}
/**
 * A California court sale with no notice-of-sale answer in its packet, whose Fix and sell numbers use "No redemption" and
 * the reader confirmed it there (the deed-of-sale steps, as caRedemption): its rows read as a "No" answer leaves them. The
 * certificate's recording row, while it's still blank and open, becomes the deed's ("Deed or certificate recorded"; one the
 * reader dated or marked keeps its name), and the blank, open "Redemption period
 * ends" and "Deed delivered (if no one redeemed)" rows go (a dated or handled one is the reader's and stays). Once that
 * confirmation is taken back (Undo, or another rule picked) and the packet still has no answer row at all, the recording
 * row named for the deed, while it's still blank, becomes the certificate's again and blank redemption rows come back, as the
 * steps then allow for a redemption period. (A packet with an answer row, even one taken back, or with a recording dated or
 * marked, is left as it is.) Returns whether
 * the packet changed. Any other deal: nothing.
 */
export function syncCaCourtNoneRows(d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] | string } | undefined): boolean {
  if (!d?.id || d.state !== 'CA' || d.kind !== 'court') return false;
  const pid = `analyzed:${d.id}`;
  const p = loadPacketRaw(pid);
  if (!p.dates.length || p.dates.some((x) => !x.own && CA_COURT_ANSWER_ROWS.some((w) => sameDate(x, w)))) return false;
  const RED = ['Redemption period ends', 'Deed delivered (if no one redeemed)'];
  const site = (w: string) => p.dates.some((x) => !x.own && sameDate(x, w));
  let dates = p.dates;
  if (caCourtNoneConfirmed(d.id)) {
    // (A certificate row the reader dated or marked is theirs: it keeps its name, so Undo has nothing to put back.)
    const certKept = p.dates.some((x) => !x.own && sameDate(x, 'Certificate of sale recorded') && (!!x.when || !!x.resolved));
    // (A redemption row is the reader's too once they typed in its "Who handles it": the site leaves that blank, so it stays.)
    dates = (certKept ? dates : renameMerged(dates, 'Certificate of sale recorded', 'Deed or certificate recorded')).filter((x) => x.own || !!x.when || !!x.resolved || !!(x.who ?? '').trim() || !RED.some((w) => sameDate(x, w)));
  } else if (site('Deed or certificate recorded') && !site('Certificate of sale recorded') && p.dates.every((x) => x.own || !sameDate(x, 'Deed or certificate recorded') || (!x.when && !x.resolved))) {
    dates = renameMerged(dates, 'Deed or certificate recorded', 'Certificate of sale recorded');
    // (Each missing row goes back in its usual place: right after the row before it in the usual order, the certificate's
    //  or a kept "Redemption period ends", so a kept row never ends up below the deed that follows it.)
    const chain = ['Certificate of sale recorded', ...RED];
    for (let k = 1; k < chain.length; k++) {
      if (dates.some((x) => !x.own && sameDate(x, chain[k]))) continue;
      let at = -1;
      for (let j = k - 1; j >= 0 && at < 0; j--) at = dates.findIndex((x) => !x.own && sameDate(x, chain[j]));
      dates = [...dates.slice(0, at + 1), { when: '', what: chain[k], who: '' }, ...dates.slice(at + 1)];
    }
  }
  if (JSON.stringify(dates) === JSON.stringify(p.dates)) return false;
  savePacket(pid, { ...p, dates });
  return true;
}
/** A California court sale settled as no redemption (the packet's "No", or "No redemption" confirmed in Fix and sell) that
 *  still has a "Redemption period ends" or "Deed delivered (if no one redeemed)" row: it stays only because the reader dated,
 *  noted or ticked it (syncCaCourtNoneRows and the "No" answer leave those). One plain line under that row says why, or ''. */
export function caCourtKeptRowNote(d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] | string }, x: PacketDate): string {
  // (calows8, T16-F1: the follow-up's answer rows, "Sale proceeds: …", kept after a "No" because the reader changed their
  //  Who, get the same note as a kept redemption row.)
  if (!d.id || d.state !== 'CA' || d.kind !== 'court' || x.own || !['Redemption period ends', 'Deed delivered (if no one redeemed)', CA_COURT_PAID_YES, CA_COURT_PAID_NO].some((w) => sameDate(x, w))) return '';
  if (caRedemption({ state: 'CA', kind: 'court', id: d.id })) return '';
  const who = (x.who ?? '').trim();
  // (The deed row: there is still a deed, the deed of sale (CCP 701.660), so the note points to the row that tracks its
  //  recording, "Deed or certificate recorded", when the packet has it, instead of calling the deed moot.)
  if (sameDate(x, 'Deed delivered (if no one redeemed)')) {
    const rec = loadPacketRaw(`analyzed:${d.id}`).dates.some((r) => !r.own && sameDate(r, 'Deed or certificate recorded')) ? 'Deed or certificate recorded' : '';
    const lead = `There’s no redemption period on this sale, so you get a deed of sale once you pay (CCP 701.660)${rec ? `; its recording is tracked in the “${rec}” row` : ''}.`;
    return x.resolved ? `${lead} This row is kept because you marked it handled; remove it if you no longer need it.`
      : x.when ? `${lead} This row is kept because you entered a date for it: ${rec ? `move the date to the “${rec}” row and remove this one, or mark this row handled once the deed of sale is recorded` : 'mark it handled once the deed of sale is recorded, or remove it if you no longer need it'}.`
      : who ? `${lead} This row is kept because you filled in who handles it (“${who}”); remove it if you no longer need it.` : '';
  }
  // (An answer row is ticked, and given its Who, by the site itself: only a Who the reader typed is theirs. One saved
  //  before a "No" dropped these rows has neither, and just gets the first sentence.)
  if (sameDate(x, CA_COURT_PAID_YES) || sameDate(x, CA_COURT_PAID_NO)) {
    const typed = who && who !== (sameDate(x, CA_COURT_PAID_YES) ? 'The levying officer or my attorney' : 'Me');
    return `There’s no redemption period on this sale, so this row no longer applies to it.${typed ? ` It’s kept because you filled in who handles it (“${who}”); remove it if you no longer need it.` : ' Remove it if you no longer need it.'}`;
  }
  const why = who ? `you filled in who handles it (“${who}”)` : x.when ? 'you entered a date for it' : x.resolved ? 'you marked it handled' : '';
  return why ? `There’s no redemption period on this sale, so this row no longer applies to it. It’s kept because ${why}; remove it if you no longer need it.` : '';
}
/** How the rent/commercial conflict line ends (calows8, CL16-2): Fix and sell isn't shown on these plans and their numbers
 *  (fsf.calc.rent / fsf.calc.commercial) don't read its pick, so a right answer leaves nothing to fix. (calows9, CL17-2:
 *  it names the plan's numbers and the exact answer row to remove, as the other answer lines do: Key dates can hold both
 *  the notice-of-sale row and the "Sale proceeds" row, and removing the wrong one resets the other question too.) */
const caConflictLeave = (dealId: string, row: string, where: 'page' | 'file' = 'page'): string => {
  const plan = loadDeals().find((x) => x.id === dealId)?.plan;
  const nums = plan === 'rent' ? 'your Keep and rent numbers' : plan === 'commercial' ? 'your commercial numbers' : 'this plan’s numbers';
  // (calows10, CL18-1: it says where the row is, below the line's own summary entry of the same name, which can't be
  //  removed, and what happens next. A downloaded file has no "here" and no Remove button: it names the packet's part.)
  const back = caAskBack(dealId, row, where);
  return where === 'file'
    ? `These dates and steps follow your answer in the deal packet, and ${nums} don’t use that pick, so you can leave it. ${caRemoveRow(row, 'file', back)}`
    : `These dates and steps follow your answer here, and ${nums} don’t use that pick, so you can leave it. ${caRemoveRow(row, 'page', back)}`;
};
/** What follows once a California court answer row is removed, as true at the deal's stage (calows11, C19-F1; calows12,
 *  T20-F3 and CL20-2). Where the steps ask now (caCourtAsksNow), the question named by the row it answered comes back in
 *  Your next action when that's what Your next action would show with the row removed (asIfRemoved; dealNextTask leads
 *  with it at Owned before the deed too, as at the certificate stage). Before the win is paid, the
 *  deal packet asks it once it's paid. Every other case says why nothing asks: the redemption period or the deed marked
 *  handled (the steps no longer ask then), Fix and sell's "No redemption" confirmed for the notice-of-sale answer
 *  (without an answer the deal follows it), and the follow-up on a Fix and sell plan (only a rent or commercial plan asks
 *  it; the period follows the Fix and sell pick, caCourtMonths). */
export const caAskBack = (dealId: string, row: string, where: 'page' | 'file' | 'analyze' = 'page'): string => {
  const paidRow = row === CA_COURT_PAID_YES || row === CA_COURT_PAID_NO;
  const q = paidRow ? 'the question on whether the sale paid the debt' : 'the notice-of-sale question';
  // (calows13, T21-F2: Analyze shows its line on a redeemed deal too, where the packet shows none: nothing asks there.)
  if (redeemedIn(loadPacketRaw(`analyzed:${dealId}`))) return `the steps don’t ask ${q} again while Key dates has the “${/* (calows24, CL32-4: as Key dates shows it) */ redeemedRowShown({ id: dealId, state: 'CA', kind: 'court' }, REDEEMED_ROW)}” row`;
  // (calows13, C21-F1: Fix and sell settles these two whatever is marked handled, so their reason comes first.)
  if (paidRow && fixAndSellShown(dealId)) return `the steps then count the redemption period from your rule in Fix and sell (3 months only with “${offeredRedemptionRules('CA', 'court').caJudicialPaid?.label ?? 'debt paid'}” picked there), so there’s nothing more to answer`;
  if (!paidRow && caCourtNoneConfirmed(dealId)) return 'the dates and steps then follow the “No redemption” you confirmed in Fix and sell, so there’s nothing more to answer';
  const marked = loadPacketRaw(`analyzed:${dealId}`).dates.find((x) => !!x.resolved && (sameDate(x, 'Redemption period ends') || sameDate(x, DEED_AFTER_WAIT)));
  if (marked) return `the steps don’t ask ${q} again while “${sameDate(marked, 'Redemption period ends') ? 'Redemption period ends' : DEED_AFTER_WAIT}” is marked handled`;
  // (calows25, CL34-5: a deal the reader sold, at Owned: the packet doesn't wait for a win, so say what removing the row
  //  really does there: the question back in Your next action when that's what it would lead with, else what the steps go by.)
  { const ds = loadDeals().find((x) => x.id === dealId);
    if (ds && stageOf(ds) === 'owned' && !!loadOwned()[dealId]?.sold) {
      const nx = asIfRemoved(`analyzed:${dealId}`, row, () => dealNextTask(ds));
      if (nx && (nx.key === (paidRow ? 'ca-court-paid' : 'ca-court-redemption') || (paidRow ? /^Find out whether .* sale paid off the judgment/ : /^Check the notice of sale for /).test(nx.label))) return `${q} then comes back in Your next action${where === 'page' ? ', at the top of this page' : where === 'analyze' ? ', at the top of the deal packet' : ''}`;
      if (paidRow) return 'the steps then count the longer period, 1 year, and don’t ask the question again on a property you sold';
      if (caCourtCertIn(ds)) return 'the steps then go by the certificate of sale you marked recorded, which means the sale was subject to redemption (CCP 729.040)';
    } }
  if (!caCourtAsksNow(dealId)) return `the deal packet asks ${q} again ${caAsksWhen(dealId)}`;
  const d = loadDeals().find((x) => x.id === dealId);
  const next = d ? asIfRemoved(`analyzed:${dealId}`, row, () => dealNextTask(d)) : undefined;
  // (calows13, CL21-2: on the page, where Your next action is; Analyze is another page, so it names the deal packet.)
  if (!next || next.key === (paidRow ? 'ca-court-paid' : 'ca-court-redemption')) return `${q} then comes back in Your next action${where === 'page' ? ', at the top of this page' : where === 'analyze' ? ', at the top of the deal packet' : ''}`;
  // (Not reached by any deal measured: Your next action leads with the question wherever the steps ask it now. If some
  //  other step ever came first, the line says only what the steps do until it's answered.)
  return paidRow ? `until ${q} is answered, the steps count the redemption period from your earlier pick in Fix and sell` : `until ${q} is answered, the steps allow for a redemption period`;
};
/** "If your answer is wrong, …": where the answer row is and what follows (caAskBack), on the page or in the download. */
const caRemoveRow = (row: string, where: 'page' | 'file', back: string): string =>
  `If your answer is wrong, ${where === 'file' ? `remove the “${row}” row in the deal packet’s Key dates` : `use Remove on the “${row}” row in the list above`}${back ? `; ${back}` : ''}.`;
/** The end of the Fix and sell (flip) conflict line: it names the row and where it is, and what follows (caAskBack), as
 *  the rent/commercial line does, on the page (calows12, T20-F1: no "answer again" where nothing asks) and in the
 *  download (calows11, T19-F2). */
const caFlipRemove = (dealId: string, row: string, where: 'page' | 'file'): string => {
  const back = caAskBack(dealId, row, where);
  return `${where === 'file' ? `remove the “${row}” row in the deal packet’s Key dates` : `use Remove on the “${row}” row in the list above`}${back ? `; ${back}` : ''}.`;
};
/** The reader's own Fix and sell rule disagrees with the packet's answer on a California court sale: one plain line for
 *  Key dates and the download, or ''. The deal's steps and dates follow the answer (caRedemption). `where` 'file' is the
 *  download's wording of the rent/commercial line (calows10, CL18-1); every other line is the same in both. */
export function caCourtConflict(d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, where: 'page' | 'file' = 'page'): string {
  if (!d.id || d.state !== 'CA' || d.kind !== 'court') return '';
  // (calows11, C19-F1: not on a deal that's over, passed or sold, as with a redeemed one below: its dates are kept only as
  //  a record, under "Edit these dates", and the steps no longer ask the question again.)
  { const deal = loadDeals().find((x) => x.id === d.id); if (deal && (stageOf(deal) === 'passed' || finishedDeal(deal))) return ''; }
  const a = caCourtAnswer(d.id);
  const pick = caCourtPick(d.id);
  const raw = read(`fsf.bid.analyzed-${d.id}.v1`);
  if (!a || !raw || typeof raw !== 'object') return '';
  // (Once it was redeemed, Fix and sell's numbers no longer apply: nothing to make agree.)
  if (redeemedIn(loadPacketRaw(`analyzed:${d.id}`))) return '';
  const i = sanitizeInputs(raw, BLANK_INPUTS);
  if (!pick && !i.redemptionChecked) return '';
  const rule = redemptionRule({ state: 'CA', kind: 'court', id: d.id }, i);
  // (cafix14, T14-F1: the follow-up answer on whether the sale paid the debt wins over a period length picked there.)
  const pa = caCourtPaidAnswer(d.id);
  if (a === 'yes' && pa && caRuleAgrees(a, rule, i.redemptionMonths) && (pa === 'paid' ? rule === 'caJudicialShort' : rule === 'caJudicialPaid')) {
    const label = `“${offeredRedemptionRules('CA', 'court')[rule]?.label ?? rule}”`;
    const said = pa === 'paid' ? 'the sale’s proceeds covered the debt with interest and costs (3 months, CCP 729.030)' : 'you haven’t confirmed the sale’s proceeds covered the debt with interest and costs (1 year, CCP 729.030)';
    return fixAndSellShown(d.id) ? `Fix and sell disagrees with your answer: you marked that ${said}, but its numbers (Analyze) use ${label}, the rule you ${pick ? 'picked' : 'confirmed'} there. These dates and steps follow your answer ${where === 'file' ? 'in the deal packet' : 'here'}; pick “${offeredRedemptionRules('CA', 'court')[pa === 'paid' ? 'caJudicialPaid' : 'caJudicialShort']?.label}” in Fix and sell so the numbers agree, or, if the answer is wrong, ${caFlipRemove(d.id, pa === 'paid' ? CA_COURT_PAID_YES : CA_COURT_PAID_NO, where)}`
      : `Your answer ${where === 'file' ? 'in the deal packet' : 'here'} and your earlier Fix and sell pick disagree: you marked that ${said}, but you picked ${label} earlier, in Fix and sell. ${caConflictLeave(d.id, pa === 'paid' ? CA_COURT_PAID_YES : CA_COURT_PAID_NO, where)}`;
  }
  if (caRuleAgrees(a, rule, i.redemptionMonths)) return '';
  const used = rule === 'custom' ? `your own ${waitWords(Math.round(i.redemptionMonths * 10) / 10)}` : `“${offeredRedemptionRules('CA', 'court')[rule]?.label ?? rule}”`;
  // (calows7, CL15-1: on a rent or commercial plan Fix and sell isn't shown, so the line names what the reader did there,
  //  as the follow-up's conflict line above does, and points nowhere else.)
  if (!fixAndSellShown(d.id)) return `Your answer ${where === 'file' ? 'in the deal packet' : 'here'} and your earlier Fix and sell pick disagree: you marked that ${caCourtAnswerWords(a)}, but you ${pick ? 'picked' : 'confirmed'} ${used} earlier, in Fix and sell. ${caConflictLeave(d.id, a === 'no' ? CA_COURT_RED_NO : CA_COURT_RED_YES, where)}`;
  return `Fix and sell disagrees with your answer: you marked that ${caCourtAnswerWords(a)}, but its numbers (Analyze) use ${used}, the rule you ${pick ? 'picked' : 'confirmed'} there. These dates and steps follow the notice of sale; pick ${a === 'no' ? '“No redemption”' : 'the redemption rule that applies'} in Fix and sell so the numbers agree, or, if the answer is wrong, ${caFlipRemove(d.id, a === 'no' ? CA_COURT_RED_NO : CA_COURT_RED_YES, where)}`;
}
/** A California court sale counted as subject to redemption only by default (Fix and sell's rule, not the reader's answer
 *  from the notice of sale): its redemption wording stays conditional, and its steps ask. */
export const caCourtUnconfirmed = (d: { state?: Deal['state']; kind: Deal['kind']; id?: string }): boolean => d.state === 'CA' && d.kind === 'court' && caRedemption(d) && caCourtAnswer(d.id) === '';
/** The loan hint on a won California court sale while the notice-of-sale question is open (caCourtUnconfirmed): the
 *  certificate isn't certain yet, so the hint says which outcome goes with which answer (CCP 729.010, 729.040; a deed of
 *  sale otherwise, 701.660; calows6, C13-F1 and CL13-1). */
export const CA_COURT_LOAN_IF = 'If the notice of sale says the sale is subject to redemption (CCP 729.010), you get a certificate of sale first and the deed of sale only after the redemption period, if no one redeems (CCP 729.040, 729.080); if it doesn’t, the levying officer gives you a deed of sale once you’ve paid (CCP 701.660). Lenders usually won’t lend until you have the deed*, so any loan is a refinance after that. Ask yours about its waiting period.';
/** "If the notice of sale says …": the condition a California court sale's redemption wording carries until it's answered. */
export const CA_COURT_IF = 'only if the notice of sale says the property is sold subject to the right of redemption (CCP 729.010)';
/** A California court sale's redemption period in months (CCP 729.030): the packet's follow-up answer when given (cafix14,
 *  T14-F1: it wins over Fix and sell, as the notice-of-sale answer does), else 3 with "debt paid" picked in Fix and sell,
 *  else 1 year (the longer period, as Analyze starts with). */
export const caCourtMonths = (d: { id?: string }): 3 | 12 => ((pa) => (pa ? (pa === 'paid' ? 3 : 12) : savedRule({ state: 'CA', kind: 'court', id: d.id, plan: 'flip' }) === 'caJudicialPaid' ? 3 : 12))(caCourtPaidAnswer(d.id));
/** Where a California court sale's period length comes from: the packet's follow-up answer, or Fix and sell ('fs', with or
 *  without a "debt paid" pick). */
export const caCourtMonthsFrom = (d: { id?: string }): 'packet' | 'fs' => (caCourtPaidAnswer(d.id) ? 'packet' : 'fs');
/** The 3-month date after a Sale day (CCP 729.030(a)), counted as redemptionEnd counts months. */
export const caThreeMonthDay = (sd: string): string => {
  const t = new Date(`${sd}T12:00:00`);
  const m = (t.getMonth() + 3) % 12;
  t.setMonth(t.getMonth() + 3);
  if (t.getMonth() !== m) t.setDate(0);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
/**
 * cafix14, T14-F1: a California court sale's typed "Redemption period ends" that falls on or after the 3-month date but
 * before the 1-year end the steps count (`law`). That date is lawful when the sale's proceeds covered the debt (CCP
 * 729.030(a)), so it isn't called earlier than the law allows: the note says why the steps count 1 year and how to answer.
 * '' for any other deal or date (then the plain note applies).
 */
export function caCourtThreeMonthNote(d: { id?: string; state?: Deal['state']; kind: Deal['kind']; plan?: Deal['plan'] }, p: PacketData, typed: string, law: string): string {
  if (d.state !== 'CA' || d.kind !== 'court' || !d.id || !typed || !law || typed >= law || !caRedemption(d) || caCourtMonths(d) !== 12) return '';
  const sd = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when;
  if (!sd || typed < caThreeMonthDay(sd)) return '';
  const pa = caCourtPaidAnswer(d.id);
  // (calows7, C15-F1, CL15-3 and T15-F2: the certificate of sale states which period applies (CCP 729.040(c)(3)); the
  //  notice of sale comes before the sale and can't. The pointers follow when the packet asks.)
  const how = pa === 'unpaid' ? `You marked that you haven’t confirmed that (the “${CA_COURT_PAID_NO}” row). If your certificate of sale says 3 months (it states which redemption period applies, CCP 729.040), remove that row and answer again.`
    : fixAndSellShown(d.id, d.plan) ? `${caCertWhen(d.id)} states which redemption period applies (CCP 729.040): if it says 3 months, pick “debt paid” in Fix and sell, and the 3-month end applies.`
    : caCourtAnswer(d.id) === 'yes' ? `${caCertWhen(d.id)} states which redemption period applies (CCP 729.040): if it says 3 months, answer “The sale paid the debt” when the deal packet asks (in Your next action), and the 3-month end applies.`
    : caCourtAsksNow(d.id) ? 'Answer the notice-of-sale question in Your next action first; if the sale is subject to redemption, the deal packet then asks whether the sale paid the debt.'
    : `The deal packet asks what the notice of sale says once you’ve ${caWonUnpaid(d.id) ? '' : 'won and '}paid, then whether the sale paid the debt.`; /* (calows8, CL16-4) */
  return `These steps count the redemption period to ${prettyDay(law)}, 1 year after the Sale day, so this date is earlier. It’s 3 months only if the sale’s proceeds covered the debt with interest and costs (CCP 729.030). ${how} If the date here is a mistake, change it.`;
}

/** A redemption wait typed in Fix and sell for this deal (a what-if its price is built on). */
function typedWait(d: Pick<Deal, 'state' | 'kind'> & { id?: string; plan?: Deal['plan'] }): boolean {
  if (!d.id || d.plan !== 'flip') return false;
  const raw = read(`fsf.bid.analyzed-${d.id}.v1`);
  if (!raw || typeof raw !== 'object') return false;
  const i = sanitizeInputs(raw, BLANK_INPUTS);
  // Only a wait someone can actually redeem in (not your what-if on a sale with no right of redemption).
  return Math.round(i.redemptionMonths * 10) > 0 && redemptionWho(d, i) !== null;
}

/** Whether this deal's Fix and sell numbers (and their rule menu) are on its Analyze page: only on a flip plan. A deal
 *  that can't be found keeps the Fix and sell wording. (calows6, T13-F1: a rent or commercial plan, which may be locked,
 *  isn't pointed to a page it doesn't show.) */
export const fixAndSellShown = (dealId?: string, plan?: Deal['plan']): boolean => {
  const pl = plan ?? (dealId ? loadDeals().find((x) => x.id === dealId)?.plan : undefined);
  return pl === undefined || pl === 'flip';
};
/** Whether a California court deal's packet asks the notice-of-sale question now (caCourtTask: won and paid, or at the
 *  certificate stage), rather than once it's won and paid. */
export const caCourtAsksNow = (dealId?: string): boolean => {
  const d = dealId ? loadDeals().find((x) => x.id === dealId) : undefined;
  if (!d) return false;
  const st = stageOf(d);
  // (cafix14, T14-F2: at Owned, before the deed, the question is asked too, as at the certificate stage.)
  return (st === 'contract' && paidAtWin(d)) || st === 'closed' || (st === 'owned' && !soldOf(d));
};
/** A California court deal won but not paid yet (Under contract, no payment marked): its packet asks once it's paid. */
const caWonUnpaid = (dealId?: string): boolean => {
  const d = dealId ? loadDeals().find((x) => x.id === dealId) : undefined;
  return !!d && stageOf(d) === 'contract' && !paidAtWin(d);
};
/** A California court deal whose win is paid: Under contract with payment marked, or at the certificate stage or Owned.
 *  Its "once you pay" reads "once you’ve paid" (calows8, T16-F2). */
const caPaidIn = (dealId?: string): boolean => {
  const d = dealId ? loadDeals().find((x) => x.id === dealId) : undefined;
  const st = d ? stageOf(d) : undefined;
  return !!d && (st === 'closed' || st === 'owned' || (st === 'contract' && paidAtWin(d)));
};
/** When the packet asks the notice-of-sale question, for a line that points to it before then: "once you’ve won and
 *  paid", or "once you’ve paid" on an unpaid win. */
const caAsksWhen = (dealId?: string): string => `once you’ve ${caWonUnpaid(dealId) ? '' : 'won and '}paid`;
/** "Your certificate of sale" once the win is paid (the levying officer delivers it then, CCP 729.040(a)), else when it
 *  comes. (calows7, C15-F1.) */
const caCertWhen = (dealId?: string): string => {
  const d = dealId ? loadDeals().find((x) => x.id === dealId) : undefined;
  const st = d ? stageOf(d) : undefined;
  return !d || st === 'closed' || st === 'owned' || (st === 'contract' && paidAtWin(d)) ? 'Your certificate of sale' : `The certificate of sale you get once you’ve ${st === 'contract' ? '' : 'won and '}paid`;
};

/** What to do about it, the same in Analyze and the packet. */
export const RENT_WAIT_ADVICE = 'These numbers start the rent right away: count that time’s holding costs, with no rent, in your budget (for example under Possession costs)';

/** Before the deed, a redemption period with no rent you can count on (a certificate of sale first): its words, or null. */
export function rentWaitNote(state: string | null | undefined, kind: string | null | undefined, dealId?: string): string | null {
  const t = rentWaitNote0(state, kind, dealId);
  // (X1c, item 21: a California court or HOA deal the reader sold: what the rents and the redemption money mean is the
  //  attorney's question, as the settle steps say (CCP 729.080(b), (d)); unsold deals keep the words.)
  return t && dealId && state === 'CA' && (kind === 'court' || kind === 'hoa') && soldOf({ id: dealId }) ? t.replace(/but they come off what you’re repaid if someone redeems \(CCP 729\.060, 729\.090\)\*?/, 'but you sold it, so how those rents count if someone redeems (CCP 729.060, 729.090), and whether the redemption money is yours or your buyer’s, are questions for your attorney*') : t;
}
function rentWaitNote0(state: string | null | undefined, kind: string | null | undefined, dealId?: string): string | null {
  // (An IRS sale with "No redemption" picked: none.)
  if (kind === 'irs' && dealId && state && irsWithoutRedemption({ state: state as Deal['state'], kind: 'irs', id: dealId })) return null;
  // (Already over, on a win: no wait left to budget for.)
  if (dealId && ['contract', 'closed', 'owned'].includes(loadDeals().find((x) => x.id === dealId)?.stage ?? '') && SALE_KINDS.some((k) => k.key === kind) && redemptionPast({ kind: kind as Deal['kind'], state: (state || undefined) as Deal['state'], id: dealId })) return null;
  if (state === 'NV' && kind === 'court') return 'After a Nevada sheriff’s sale the owner, or a creditor with a later judgment or mortgage lien, can redeem for 1 year, and whoever lives there may generally keep using the property until then (NRS 21.200, 21.210, 21.240)*. If a tenant rents it, you’re entitled to that rent during the year, but it’s subtracted from what you’re repaid if someone redeems (NRS 21.250).';
  if (state === 'CA' && kind === 'hoa') return 'After a California HOA foreclosure sale the former owner can redeem for 90 days, and the trustee’s deed comes only after that (Civil Code 5715(b); CCP 729.035, 729.080). Until then you’re entitled to the rents or the value of their use, but they come off what you’re repaid if someone redeems (CCP 729.060, 729.090)*.';
  if (state === 'CA' && kind === 'court' && dealId && !caRedemption({ state: 'CA', kind: 'court', id: dealId })) return null;
  if (state === 'CA' && kind === 'court' && dealId && caCourtUnconfirmed({ state: 'CA', kind: 'court', id: dealId })) return `A California court sale has a redemption period ${CA_COURT_IF}: then the former owner can redeem for 1 year, or 3 months if the sale paid the debt with interest and costs, and the deed of sale comes only after that (CCP 729.030, 729.080)${caCourtMonths({ id: dealId }) === 3 ? ' (you picked 3 months in Fix and sell)' : ''}, and until then you’re entitled to the rents or the value of their use, but they come off what you’re repaid if someone redeems (CCP 729.060, 729.090). If the notice doesn’t say so, the levying officer gives you a deed of sale once you${caPaidIn(dealId) ? '’ve paid' : ' pay'} (CCP 701.660): ${fixAndSellShown(dealId) ? 'answer in the deal packet, or pick “No redemption” in Fix and sell and confirm it there with “I’ve checked the records”' : caCourtAsksNow(dealId) ? 'answer the notice-of-sale question in the deal packet' : `the deal packet asks about the notice of sale ${caAsksWhen(dealId)}`}.`; /* (calows8, CL16-4 and T16-F2) */
  // (calows7, CL15-4: once the packet's follow-up is answered, the period it set, not both.)
  // (calows8, C16-F1: "not sure" is the packet's planning default, not the law: the period follows the proceeds, 729.030.)
  if (state === 'CA' && kind === 'court' && dealId && caCourtPaidAnswer(dealId)) return caCourtPaidAnswer(dealId) === 'paid' ? 'After a California court sale subject to redemption the former owner can redeem for 3 months, because you marked in the deal packet that the sale paid the debt with interest and costs (CCP 729.030), and the deed of sale comes only after that (CCP 729.080). Until then you’re entitled to the rents or the value of their use, but they come off what you’re repaid if someone redeems (CCP 729.060, 729.090).'
    : 'After a California court sale subject to redemption, the deed of sale comes only after the redemption period ends (CCP 729.080). The deal packet plans for the longer period, 1 year, because you marked there that you haven’t confirmed the sale paid the debt with interest and costs (it’s 3 months if it did, CCP 729.030). Until the period ends you’re entitled to the rents or the value of their use, but they come off what you’re repaid if someone redeems (CCP 729.060, 729.090).';
  if (state === 'CA' && kind === 'court') return `After a California court sale subject to redemption the former owner can redeem for 1 year, or 3 months if the sale paid the debt with interest and costs, and the deed of sale comes only after that (CCP 729.030, 729.080)${dealId && caCourtMonths({ id: dealId }) === 3 ? (caCourtMonthsFrom({ id: dealId }) === 'packet' ? ' (you marked in the deal packet that the sale paid the debt: 3 months)' : ' (you picked 3 months in Fix and sell)') : ''}. Until then you’re entitled to the rents or the value of their use, but they come off what you’re repaid if someone redeems (CCP 729.060, 729.090).`;
  if (state === 'NV' && kind === 'hoa') return 'After a Nevada HOA sale the former owner, or a lender whose recorded loan ranked below the HOA’s lien, can redeem for 60 days, and you get the deed only after that (NRS 116.31166).';
  if (kind === 'irs') return 'After an IRS sale the owner, or anyone with an interest in the property or a lien on it, can redeem for 180 days, and you get the deed only after that (26 U.S.C. 6337(b), 6338).';
  return null;
}

/** A bank-owned home: its seller may say it's exempt as a sale by foreclosure (NRS 113.130(2)(a)); then the trustee and
 *  lender give written notice of the defects they know of instead (113.130(4)). Whether a resale qualifies is a legal call. */
const reoDisclosure = (g: DateGuide): DateGuide => g.what !== 'Seller’s disclosure form due' ? g : {
  ...g,
  when: 'At least 10 days before closing, if the law requires one. Nevada’s exemption covers the trustee’s foreclosure sale itself; a bank’s later resale generally isn’t exempt, though some banks say it is.* Ask for the form in your offer, and ask your agent what you can do if the bank refuses.',
  missed: 'If a required form doesn’t arrive at least 10 days before closing, you can cancel at any time before closing without penalty (NRS 113.150(1)). Whether the bank’s sale requires one is a legal question:* confirm with your agent or attorney, and cancel in writing.',
  why: 'NRS 113.130(2)(a) and (4), 113.150(1)',
};

/** California's Transfer Disclosure Statement on a home of 1 to 4 units or a condo (Civil Code 1102(a), 1102.3, 1102.13;
 *  B&P 10018.08). Not on the commercial plan's list, which returns earlier. */
const CA_TDS_DATE: DateGuide = { what: CA_TDS_ROW, when: 'As soon as practicable before closing (Civil Code 1102.3(a)). Ask for it with your offer. If it, or a material change to it, arrives after you sign your offer, you can cancel by written notice to the seller or the seller’s agent within 3 days after it’s handed to you, or 5 days after it’s mailed, or after it’s sent electronically if you and the seller agreed to handle the sale electronically (Civil Code 1102.3(c)). It can’t be waived, even in an as-is sale (Civil Code 1102(c), 1102.1(a)).', who: 'The seller delivers it (a seller’s agent completes its own section); you read it', todo: 'Record the day you receive it, with every section filled in, and put the 3- or 5-day cancel deadline on the calendar.', missed: 'Your cancel right ends 3 days after it’s handed to you, or 5 days after it’s mailed, or after it’s sent electronically if you and the seller agreed to handle the sale electronically. If it never comes, the sale stays valid, but a seller who willfully or negligently fails to give it is liable for your actual damages (Civil Code 1102.13). Whether your sale is exempt is a question for your agent or attorney;* ask before you close without it.', why: 'Civil Code 1102, 1102.3 and 1102.13' };
/** A bank's or government agency's resale: exempt if the lender took it back at a foreclosure sale or by a deed in lieu,
 *  or if a government agency sells it (1102.2(c), (j)); Fannie Mae and Freddie Mac are a legal question. */
const CA_TDS_REO: DateGuide = { ...CA_TDS_DATE, what: CA_TDS_REO_ROW, when: 'Often not required: a lender reselling a home it took back at a foreclosure sale or by a deed in lieu, and a government agency such as HUD or the VA, don’t have to give one (Civil Code 1102.2(c), (j)). Whether a Fannie Mae or Freddie Mac resale is exempt is a legal question.* Ask in your offer whether the seller will give one or a disclosure of its own.', missed: 'If the seller is exempt, there’s no TDS cancel right; rely on your inspection period. If one is given after you sign your offer, you can cancel by written notice within 3 days after it’s handed to you, or 5 days after it’s mailed, or after it’s sent electronically if you and the seller agreed to handle the sale electronically (Civil Code 1102.3(c)).', why: 'Civil Code 1102.2(c) and (j), 1102.3' };
/** Arizona: no general seller's disclosure statute; only the affidavit for unsubdivided land in an unincorporated area (A.R.S. 33-422). */
const AZ_LAND_AFFIDAVIT: DateGuide = { what: AZ_LAND_ROW, when: 'At least 7 days before closing, if you’re buying from a seller of 5 or fewer parcels of land that isn’t subdivided, in an unincorporated area of the county (outside city or town limits), or from a later seller of such a parcel (A.R.S. 33-422(A)). Ask your agent whether yours qualifies.*', who: 'The seller delivers it; you sign that you received it', todo: 'Enter the day it’s due (at least 7 days before closing). When it arrives, mark this row handled and add your 5-day cancel deadline, 5 days after the day it’s given to you, as a row of your own.', missed: 'You can cancel the sale within 5 days after it’s given to you (A.R.S. 33-422(D)); after that, this right is gone. If it never arrives and your sale needs one, ask your agent or attorney before closing what that means for your right to cancel.*', why: 'A.R.S. 33-422' };
/** The state's disclosure row after the inspection row: California's TDS, Arizona's land affidavit (X1d). */
const offerDisclosure = (d: Pick<Deal, 'kind' | 'state'>): DateGuide[] => d.state === 'CA' ? [d.kind === 'reo' ? CA_TDS_REO : CA_TDS_DATE] : d.state === 'AZ' ? [AZ_LAND_AFFIDAVIT] : [];

/** Nevada's own deadlines on a home bought by offer (NRS 113.130, 113.150, 116.4109, leg.state.nv.us). */
const NV_OFFER_DATES: DateGuide[] = [
  { what: 'Seller’s disclosure form due', when: 'At least 10 days before closing (not required for some sales, such as a builder’s first sale, certain sales for an owner who has died or can’t act for themselves, or a sale between relatives; ask your agent).*', who: 'The seller or the seller’s agent', todo: 'Read it as soon as it arrives.', missed: 'If it doesn’t arrive at least 10 days before closing, you can cancel at any time before closing without penalty (NRS 113.150(1)); cancel in writing, so there’s a record.', why: 'NRS 113.130 and 113.150(1)' },
  { what: 'Defect cancellation deadline (if a defect is disclosed)', when: '4 working days after you’re told in writing of a defect whose repair your contract doesn’t already limit.', who: 'You', todo: 'To cancel, put it in writing, have it notarized, and serve it on escrow (or on the seller or the seller’s agent if there’s no escrow).', missed: 'You can close and accept the defect as disclosed.', why: 'NRS 113.150(2) and (3)' },
  { what: 'HOA resale package: cancel by (if in an HOA)', when: 'Midnight of the 5th calendar day after you receive it (no package is required on a sale by a government agency, such as HUD or VA, or a court-ordered sale).', who: 'You', todo: 'Write down the day it arrives; to cancel, give written notice.', missed: 'The right to cancel under that law ends.', why: 'NRS 116.4109(2) and 116.4101(2)' },
];

/** The dates most deals of this kind need on the calendar, each with how it works where we have it (Texas contracts). */
export function dateGuide(d: Pick<Deal, 'kind' | 'state'> & { plan?: Deal['plan']; id?: string; county?: string }): DateGuide[] {
  const tx = d.state === 'TX';
  // A commercial building isn't bought on a home contract (Texas: TREC's one-to-four-family form), so no home-form dates.
  if (d.plan === 'commercial' && isOffer(d)) return [
    ...names(['Contract signed', 'Earnest money due', 'Feasibility (due-diligence) period ends', 'Title and survey objections due', ...(d.kind === 'short' ? ['Lienholder approval deadline (from the short sale addendum)'] : []), 'Loan approval deadline', 'Closing']),
  ];
  // Utah's state-approved purchase contract (REPC, section 24) has its own named deadlines.
  if (isOffer(d) && d.state === 'UT') return names([...(d.kind === 'short' ? ['Lienholder approval deadline (from the short sale addendum)'] : []), 'Acceptance (Day 0)', 'Earnest Money Deposit due (4 calendar days after Acceptance, unless the contract says otherwise)', 'Seller Disclosure Deadline', 'Due Diligence Deadline', 'Financing & Appraisal Deadline', 'Settlement Deadline', ...(d.kind === 'reo' ? ['Any dates the bank’s addendum changes (it can replace the REPC’s)'] : [])]);
  if (d.kind === 'short') return [...names(['Contract signed']), ...(tx ? TX_DEPOSIT_DATES : names(['Earnest money due'])), ...names(['Lienholder approval deadline (from the short sale addendum)', 'Approval notice received (dates count from here)']), ...(d.state === 'NV' ? NV_OFFER_DATES : []), ...(tx ? [TX_SHORT_OPTION_END, txDisclosureDate(true), txHoaDate(true), TX_TITLE_DATE, txWaterDate(true), txAppraisalDate(true), ...txLoanDates(true)] : [...names(['Inspection period ends']), ...offerDisclosure(d), ...names(['Loan approval deadline'])]), ...names(['Closing'])];
  // Nevada (leg.state.nv.us): the seller's disclosure form at least 10 days before conveyance (NRS 113.130(1)); rescission
  // if it isn't served (113.150(1)), or within 4 working days, notarized, after a disclosed defect (113.150(2)-(3)); and 5
  // calendar days to cancel after an HOA's resale package arrives (116.4109(2)).
  if (isOffer(d) && d.state === 'NV') return [...names(['Offer accepted (Day 0)', 'Earnest money due', 'Inspection period ends']),
    ...(d.kind === 'reo' ? NV_OFFER_DATES.map(reoDisclosure) : NV_OFFER_DATES),
    ...names(['Appraisal deadline', 'Loan approval deadline', 'Closing'])];
  if (isOffer(d)) return [...names(['Offer accepted (Day 0)']), ...(tx ? TX_DEPOSIT_DATES : names(['Earnest money due'])), ...(tx ? [TX_OPTION_END, txDisclosureDate(false), txHoaDate(false), TX_TITLE_DATE, txWaterDate(false), txAppraisalDate(false), ...txLoanDates(false)] : [...names(['Inspection period ends']), ...offerDisclosure(d), ...names(['Appraisal deadline', 'Loan approval deadline'])]), ...names(['Closing'])];
  // Nevada tax sale (leg.state.nv.us): the Treasurer gives a quitclaim deed and records it at the purchaser's expense (NRS
  // 361.595(5), (7)); no action to recover the land lies unless brought within 2 years after its delivery (361.600).
  // (Eureka County: a sealed-bid sale; the bid and full payment are due the day before, Eureka County Treasurer.)
  const eurekaSealed: DateGuide[] = d.county === 'Eureka' ? [{ what: 'Sealed bid and full payment due', when: 'Delivered to the Treasurer’s office by the deadline in the notice, usually 4 p.m. the day before the sale date; the office is open Monday to Thursday except holidays, so if it’s closed that day the deadline may be earlier*: one bid per parcel on the county’s form, with full payment enclosed.', who: 'You', todo: 'Send it by USPS, FedEx or UPS early enough to arrive in time, or hand-deliver it, with a money order, a cashier’s check or a card (2.5% card fee); emails and faxes aren’t accepted. Put each bid in its own envelope, marked with the parcel number (APN): if one envelope holds more than one bid, the county rejects all of them. A card is charged when your bid wins; keep the full amount plus the fee available until then, because a declined card gives the parcel to the next-highest bidder.', missed: 'A late bid isn’t accepted.', why: 'Eureka County Treasurer sealed-bid sale terms' }] : [];
  if (d.kind === 'taxSale' && d.state === 'NV') return [...eurekaSealed, ...names(d.county === 'Eureka' ? ['Sale day'] : ['Bidder registration deadline', 'Sale day', 'Payment deadline']),
    { what: 'SID certificate payoff (if the Treasurer has an SID affidavit for the parcel)', when: 'Within 20 days after the sale, if a city, town or county gave the Treasurer an affidavit, by 3 business days before the sale, that the parcel has an unpaid special improvement district (SID) certificate of sale. Before you bid, ask the Treasurer whether an SID affidavit is on file for the parcel; if you won, confirm it with the Treasurer after the sale.', who: 'You, with that city, town or county', todo: 'Pay what’s owed on the certificate, get a receipt, and ask it to send the Treasurer its affidavit that you paid; the Treasurer can’t issue your deed until it has it.', missed: 'The tax sale is void, and the Treasurer may keep up to 10% of what you paid.', why: 'NRS 361.595(6)' },
    { what: 'Treasurer’s deed recorded', when: `The county treasurer records the quitclaim deed at your expense after you pay and any SID payoff is settled (NRS 361.595(6), (7)).${d.county === 'Eureka' ? ' Eureka County says it records and mails the quitclaim deed within 30 days of the sale.' : ''}`, who: 'The county treasurer', todo: 'Get a recorded copy, and insure the property right away.', missed: 'Ask the Treasurer when it will be recorded.', why: 'NRS 361.595(5), (6) and (7)' },
    { what: 'Recovery-suit window ends', when: '2 years after the Treasurer’s deed is delivered to you.', who: 'The former owner, or anyone claiming the land', todo: 'Ask your title company when it will insure the title; a quiet title action may let you sell sooner.', missed: 'After it, no one can sue under that law to take the property back from you*.', why: 'NRS 361.600' }];
  // Nevada (NRS 271.595, leg.state.nv.us): redemption within 2 years with a home or other significant permanent
  // improvement, else 120 days, after the certificate of sale (1); a deed only after notice, given after that period, and
  // 60 days with no redemption (3)-(4); the certificate expires 3 years after the period ends (6), with no deed after (7).
  if (d.kind === 'lien' && d.state === 'NV') return [...names(['Registration (check the notice)', 'Sale day']),
    { what: 'Payment deadline', when: d.county === 'Clark' ? 'By 10:00 a.m. Nevada time the business day after the sale (Clark County Treasurer; its office is open Monday to Thursday, so after a Thursday sale that may be the next Monday*). If the winner doesn’t pay, the Treasurer offers the parcel to the first alternate, who pays by 2:00 p.m., then to the second, by 5:00 p.m., unless it sets other times (Clark County Treasurer FAQ). A city’s sale may set its own terms: check its notice*.' : 'Before 10 a.m. Nevada time the day after the sale (NRS 271.560). The notice of sale may give the exact time and form of payment*.', who: 'You, with the city or county treasurer that held the sale', todo: 'Pay the amount due in the form the notice requires, and keep the receipt.', missed: 'The parcel is offered again, or goes to the city or county, and the certificate isn’t yours.', why: d.county === 'Clark' ? 'NRS 271.560; Clark County Treasurer' : 'NRS 271.560' },
    { what: 'Earliest you may act (unpaid lien)', when: 'When the redemption period ends: 2 years after the certificate of sale if there was a home or other significant permanent improvement on the property, as the county or city decides, otherwise 120 days (ask the Treasurer which applies). A deed can follow only after the notice the law requires, given after that, and 60 days with no redemption.', who: 'You, with your attorney', todo: 'Ask your attorney how to demand the deed: the law sets the notice and how it’s given.', missed: 'Nothing happens on its own: watch the date the certificate expires.', why: 'NRS 271.595(1), (3) and (4)' },
    { what: 'Certificate expires', when: '3 years after the redemption period ends (longer only while a court order or stay prevents a deed).', who: 'You, with the treasurer who sold the certificate', todo: 'If the lien isn’t paid, demand the deed from that treasurer before then.', missed: 'The certificate is void, and no deed can be issued to you.', why: 'NRS 271.595(6) and (7)' }];
  if (d.kind === 'lien') return names(['Bidder registration deadline', 'Sale day', 'Payment deadline', 'Earliest date you may act on an unpaid lien']);
  // California homes of one to four units: a win isn't final until eligible bidders' windows close (Civil Code 2924m).
  // Texas: within 15 days the lender or trustee may rescind a sale for the reasons Property Code 51.016(b) lists (statutory
  // requirements not met, default cured before the sale, a bankruptcy stay in effect, and others).
  // Nevada: a sale that didn't substantially follow the law can be voided by a suit filed within 30 days after the trustee's
  // deed is recorded (90 days after the sale for someone who didn't get proper notice); after that, the failure doesn't
  // affect a bona fide purchaser (NRS 107.080(5)-(7)).
  if (d.kind === 'trustee' && d.state === 'NV') return [
    { what: 'Bidder registration (if required)', when: 'Ask the trustee before the sale; each trustee sets its own terms.', who: 'You, with the trustee', todo: 'Confirm how to bid and pay (usually cashier’s checks for the full bid at the sale).', missed: 'You may not be able to bid.' },
    ...names(['Sale day', 'Payment deadline']),
    { what: 'Deed recorded', when: 'The trustee records the deed within 30 days after the sale, or gives it to you within 20 days; then you must record it within 10 days of receiving it.', who: 'The trustee, or you if the trustee gives you the deed', todo: 'Ask the trustee which it will do. If you record it, post a copy on the property within 5 days after recording (your title company or attorney can arrange it).', missed: 'You can be liable for up to $500 plus damages and attorney’s fees, and the challenge window below starts only once the deed is recorded.', why: 'NRS 107.080(10) to (12)' },
    { what: 'Challenge window ends', when: '30 days after the trustee’s deed is recorded (90 days after the sale for someone who didn’t get proper notice).', who: 'The former owner, or anyone entitled to notice of the sale', todo: 'Record your deed right away. Repairs or new contracts before the window passes put that money at risk if someone sues; ask your title company whether it will insure before then and your attorney when to start.*', missed: 'After it, a failure to follow the law in the sale no longer affects the rights of a buyer who paid fair value without knowing of the problem (a “bona fide purchaser”).*', why: 'NRS 107.080(5)-(7)' },
    ...names([...(typedWait(d) ? ['Redemption period ends'] : [])])];
  if (d.kind === 'trustee' && d.state === 'TX') return [
    { what: 'Bidder registration (if required)', when: 'Ask the trustee before the sale.', who: 'You, with the trustee', todo: 'Confirm how to bid and pay (the price is due without delay when your bid is accepted).', missed: 'You may not be able to bid.' },
    ...names(['Sale day', 'Payment deadline']),
    { what: 'Rescission window ends', when: 'For a home of 1 to 4 units, a condo or a co-op unit: within 15 days after the sale.', who: 'The lender (mortgagee), the trustee or a substitute trustee', todo: 'Repairs or new contracts before it passes put that money at risk if the sale is undone. The reasons the law lists include: the sale’s legal requirements weren’t met, the default was cured before the sale, or a bankruptcy stay was in effect.', missed: 'A notice mailed and recorded by day 15 counts even if it reaches you later; after that, the sale can’t be rescinded under that law.*', why: 'Property Code 51.016' },
    ...names(['Deed recorded', ...(typedWait(d) ? ['Redemption period ends'] : [])])];
  if (d.kind === 'trustee' && d.state === 'CA') return [{ what: 'Bidder registration (if required)', when: 'Ask the trustee before the sale; each trustee sets its own terms.', who: 'You, with the trustee', todo: 'Confirm how to bid and pay.', missed: 'You may not be able to bid.' }, ...names(['Sale day', 'Payment deadline']),
    { what: CA_INTENT_ROW, when: 'For a home of 1–4 units. From January 1, 2027, only one sold under a first deed of trust or mortgage. Ends at 5 p.m. on the 15th day after the sale (the next business day if that’s a weekend or holiday). DeedOwl works it out from the Sale day, skipping weekends, court holidays and the state holidays it can work out (Civil Code 7, 10). It doesn’t work out Lunar New Year, Diwali, the two Eids or days the Governor or President appoints, which may also move it, so confirm the date with the trustee*. It’s other bidders’ window, not a deadline of yours.', who: 'Eligible bidders, such as eligible tenants and certain nonprofits and public agencies', todo: 'Ask the trustee whether any eligible bidder sent a bid or a notice of intent to bid; until the window passes, your win isn’t final and title stays with the former owner. Your next action asks for the answer.', missed: 'If none gives notice or bids in time, the sale is final and your win stands (Civil Code 2924m(b)(1) for a sale from January 1, 2027; 2924m(c)(2) for an earlier sale).', why: 'Civil Code 2924m(b), (f) for a sale from January 1, 2027; 2924m(c), (f) for an earlier sale; in effect until January 1, 2031' },
    { what: CA_BID_ROW, when: 'Only if an eligible bidder gave notice of intent: 5 p.m. on the 45th day after the sale (the next business day if that’s a weekend or holiday). Mark the notice in Your next action and DeedOwl works the date out, skipping weekends, court holidays and the state holidays it can work out. It doesn’t work out Lunar New Year, Diwali, the two Eids or days the Governor or President appoints, so confirm the date with the trustee*. Without a notice it stays blank.', who: 'The eligible bidder who gave notice', todo: 'Plan for the chance that a higher eligible bid replaces yours. If it does, for a sale from January 1, 2027 the trustee must return your bid within 30 days after the sale is final (Civil Code 2924m(e)). For an earlier sale, the law in force when it was held set no deadline for returning it, and whether that 30-day rule also covers such a sale once it becomes final on or after January 1, 2027 is unclear*: ask the trustee in writing when you’ll get it back.', missed: 'If no qualifying bid arrives in time, your win stands.', why: 'Civil Code 2924m(b)(3), (e) for a sale from January 1, 2027; 2924m(c)(4) for an earlier sale; in effect until January 1, 2031' },
    ...names(['Deed recorded', ...(typedWait(d) ? ['Redemption period ends'] : [])])];
  // California tax sale (leginfo.legislature.ca.gov): the owner can redeem until the close of business on the last business
  // day before the sale starts (R&T 3707(a)(1)); on full payment the tax collector executes a deed to the buyer (3708).
  if (d.kind === 'taxSale' && d.state === 'CA') return [...names(['Bidder registration deadline']),
    { what: 'Sale day', when: 'The date in the county tax collector’s notice. The owner can still pay off the taxes and redeem until the close of business on the last business day before the sale starts.', who: 'The county tax collector', todo: 'The day before, check that the parcel is still offered: a redeemed parcel drops out of the sale.', missed: 'Once the sale starts, the owner’s right to redeem is over, unless the tax collector approved a credit sale that isn’t paid in full in time, or the parcel doesn’t sell (then it revives).', why: 'Revenue and Taxation Code 3707' },
    ...names(['Payment deadline']),
    { what: 'Deed or certificate recorded', when: 'After you pay the full price: the county tax collector executes a tax deed (the tax collector’s deed) to you. Ask the office when it will be recorded*.', who: 'The county tax collector', todo: 'Get a recorded copy, and insure the property right away.', missed: 'Ask the tax collector’s office when the deed will be recorded.', why: 'R&T 3708' },
    ...names(typedWait(d) ? ['Redemption period ends'] : [])];
  // (A trustee's sale lists registration only if the trustee requires one: the statutes set no registration step.)
  if (d.kind === 'trustee') return [{ what: 'Bidder registration (if required)', when: 'Ask the trustee before the sale; each trustee sets its own terms.', who: 'You, with the trustee', todo: 'Confirm how to bid and pay.', missed: 'You may not be able to bid.' }, ...names(['Sale day', 'Payment deadline', 'Deed recorded', ...(typedWait(d) ? ['Redemption period ends'] : [])])];
  const certFirst = d.kind === 'irs' ? savedRule({ ...d, plan: 'flip' }) !== 'none' : (d.state === 'NV' && (d.kind === 'hoa' || d.kind === 'court')) || caRedemption(d) || courtRedemption(d);
  // California HOA or court sale with a redemption period (caRedemption): its own rows, from the Code of Civil Procedure.
  const caCert = d.state === 'CA' && certFirst && (d.kind === 'hoa' || d.kind === 'court');
  const out = [(d.state === 'NV' && (d.kind === 'hoa' || d.kind === 'court')) || d.kind === 'irs' ? 'Bidder registration (if required)' : 'Bidder registration deadline', 'Sale day', 'Payment deadline', d.kind === 'irs' && certFirst ? 'Certificate of sale received' : certFirst ? 'Certificate of sale recorded' : 'Deed or certificate recorded'];
  const nvCert = d.kind === 'irs' && certFirst
    ? { what: 'Certificate of sale received', when: 'When you pay the full price.', who: 'The IRS', todo: 'Keep it safe: you hand it in for the deed.', missed: 'Ask the IRS office named on the notice of sale.', why: '26 U.S.C. 6338(a)' }
    : caCert
    ? { what: 'Certificate of sale recorded', when: d.kind === 'court' && caCourtUnconfirmed(d) ? 'After you pay the full price, if the notice of sale says the sale is subject to redemption; otherwise you get a deed of sale (see Your next action).' : 'After you pay the full price.', who: d.kind === 'hoa' ? 'The trustee who conducted the sale (the HOA’s agent)' : 'The levying officer (usually the sheriff)', todo: 'Get a recorded copy, and insure your interest right away.', missed: d.kind === 'hoa' ? 'Ask the trustee who ran the sale when it will be recorded.' : 'Ask the sheriff’s civil office when it will be recorded.', why: d.kind === 'hoa' ? 'CCP 729.040 (ask the trustee how it applies to an HOA sale*)' : 'CCP 729.040' }
    : certFirst && d.kind === 'court' && (d.state === 'AZ' || d.state === 'UT')
    ? { what: 'Certificate of sale recorded', when: 'After you pay the full price.', who: 'The sheriff', todo: d.state === 'UT' ? 'Get your certificate of sale and a recorded copy (the officer records a duplicate with the county recorder), and insure your interest right away.' : 'Get your certificate of sale and a recorded copy, keep the original safe (the sheriff asks for it before giving the deed), and insure your interest right away.', missed: 'Ask the sheriff’s civil office when it will be recorded.', why: d.state === 'UT' ? 'Utah Rule of Civil Procedure 69B(i)' : 'A.R.S. 12-1286(A)' }
    : d.state === 'NV' && (d.kind === 'hoa' || d.kind === 'court')
    ? { what: 'Certificate of sale recorded', when: 'After the sale.', who: d.kind === 'hoa' ? 'The person who conducted the sale (the HOA’s agent)' : 'The sheriff', todo: 'Get a recorded copy, and insure the property right away.', missed: d.kind === 'hoa' ? 'Ask the HOA’s agent who ran the sale when it will be recorded.' : 'Ask the sheriff’s civil office when it will be recorded.', why: d.kind === 'hoa' ? 'NRS 116.31166(2)' : 'NRS 21.190' }
    : null;
  // Owners can't redeem after a Nevada, California, Utah or Arizona tax sale (redemption ends before the sale), or after a
  // Texas execution sale; a Texas tax sale has its own redemption period (Tax Code 34.21).
  if ((['hoa', 'irs', 'court'].includes(d.kind) || (d.kind === 'taxSale' && d.state === 'TX')) && redemptionChoicesFor(d.state, d.kind).start !== 'none' && (d.state === 'CA' && d.kind === 'court' ? caRedemption(d) /* (the notice-of-sale answer wins over the pick) */ : savedRule(d.kind === 'irs' || ((d.state === 'AZ' || d.state === 'UT') && d.kind === 'court') || (d.state === 'TX' && (d.kind === 'taxSale' || d.kind === 'hoa')) ? { ...d, plan: 'flip' } : d) !== 'none')) out.push('Redemption period ends');
  // A redemption wait typed in Fix and sell (a what-if the price is built on) puts its end on the calendar too.
  // (Not on a California court sale whose notice of sale has no redemption: the packet's "No" wins over that wait.)
  else if (typedWait(d) && !(d.state === 'CA' && d.kind === 'court' && caCourtAnswer(d.id) === 'no')) out.push('Redemption period ends');
  // Then the deed, if no one redeemed (NRS 116.31166(7); NRS 21.220(4); 26 U.S.C. 6338(b)).
  if (certFirst && out.includes('Redemption period ends')) out.push('Deed delivered (if no one redeemed)');
  const deedRow = caCert ? { what: 'Deed delivered (if no one redeemed)', when: 'After the redemption period, if no one redeemed.', who: d.kind === 'hoa' ? 'The trustee who conducted the sale (the HOA’s agent)' : 'The levying officer (usually the sheriff)', todo: 'Record the deed. Remodeling or selling before a title company will insure puts that money at risk; ask your title company and attorney when to start. If it was redeemed instead, you’re repaid what the law sets (CCP 729.060): press “Someone redeemed it: collect the payoff” in Your next action, then “I was repaid” once you have it.', missed: d.kind === 'hoa' ? 'Ask the trustee who ran the sale when the trustee’s deed will be delivered.' : 'Ask the sheriff’s civil office when the deed of sale will be delivered.', why: 'CCP 729.080(a)' } : certFirst ? { what: 'Deed delivered (if no one redeemed)', when: /* (X1q, CC16-3: every period, A.R.S. 12-1286(A)) */ d.state === 'AZ' && d.kind === 'court' ? 'Once every redemption period has ended (the owner’s, then each later lien creditor’s 5-day turn), if no one redeemed (A.R.S. 12-1282(C), 12-1286(A)).' : `After the redemption period, if no one redeemed${d.kind === 'irs' ? ': hand in the certificate of sale for the deed' : ''}.`, who: d.kind === 'hoa' ? 'The person who conducted the sale (the HOA’s agent)' : d.kind === 'irs' ? 'The IRS' : 'The sheriff', todo: `${/* (X1q, CC16-4: the sheriff records it, A.R.S. 12-1286(B)) */ d.state === 'AZ' && d.kind === 'court' ? 'The sheriff records the original deed and gives you a duplicate original within 30 days after signing it (A.R.S. 12-1286(B)): keep the duplicate, and check that the original is recorded.' : 'Record the deed.'} Remodeling or selling before a title company will insure puts that money at risk; ask your title company and attorney when to start. If it was redeemed instead, you’re repaid your price plus what the law adds: press “Someone redeemed it: collect the payoff” in Your next action, then “I was repaid” once you have it.`, missed: d.kind === 'hoa' ? 'Ask the HOA’s agent who ran the sale when the deed will be delivered.' : d.kind === 'irs' ? 'Ask the IRS sale officer when the deed will be delivered.' : 'Ask the sheriff’s civil office when the deed will be delivered.', why: d.kind === 'hoa' ? 'NRS 116.31166(5) and (7)' : d.kind === 'irs' ? '26 U.S.C. 6338(b)' : d.state === 'AZ' ? 'A.R.S. 12-1286' : d.state === 'UT' ? 'Utah Rule of Civil Procedure 69C(h)' : 'NRS 21.220(4) and (5)' } : null;
  // When the owner's period starts, where the rule says (not under a United States redemption, which has its own).
  const ownerRule = !['usCourt', 'usFederal'].includes(savedRule(d) ?? '');
  // Nevada (leg.state.nv.us): an HOA sale's owner or a junior lienholder may redeem within 60 days (NRS 116.31166(3)), a
  // sheriff's sale's judgment debtor or a later lienholder within 1 year (NRS 21.200, 21.210); a certificate of sale first.
  const nvEnds = d.state === 'NV' && (d.kind === 'hoa' || d.kind === 'court')
    ? { what: 'Redemption period ends', when: d.kind === 'hoa' ? '60 days after the sale.' : '1 year after the sale.', who: d.kind === 'hoa' ? 'The former owner, or a lender whose recorded loan ranked below the HOA’s lien' : 'The former owner (the judgment debtor), or a creditor with a later judgment or mortgage lien', todo: d.kind === 'hoa' ? 'Secure, insure and maintain the property; remodeling before it ends puts that money at risk if someone redeems. Keep receipts for taxes, assessments, payments on earlier liens and upkeep you pay.' : 'Secure, insure and maintain the property; remodeling before it ends puts that money at risk if someone redeems. Keep receipts for taxes, assessments and payments on earlier liens you make: a redemption repays those with interest, but not repairs or upkeep.', missed: 'After it ends, no one can redeem under that law, and the deed can follow if no one redeemed.*', why: d.kind === 'hoa' ? 'NRS 116.31166(2) and (3)' : 'NRS 21.200 and 21.210' }
    : null;
  // California (leginfo.legislature.ca.gov): an HOA sale's 90 days (Civil Code 5715(b), CCP 729.035); a court sale's 3
  // months if the sale paid the debt with interest and costs, else 1 year (CCP 729.030); only the judgment debtor or a
  // successor in interest may redeem (729.020), at the price CCP 729.060 sets.
  // (calows6, T13-F1: "debt paid" can be picked only in Fix and sell, shown on a flip plan; on a rent or commercial plan,
  //  which may be locked, the reader types the 3-month end into the row instead.)
  const caFs = !(d.state === 'CA' && d.kind === 'court') || fixAndSellShown(d.id, d.plan);
  // (cafix14, T14-F1: there, the deal packet asks whether the sale paid the debt once the notice-of-sale answer is "Yes",
  //  and that answer sets the end; a typed date alone doesn't.)
  const caPaid = d.state === 'CA' && d.kind === 'court' ? caCourtPaidAnswer(d.id) : '';
  // (calows7, C15-F1 and CL15-3: the certificate of sale states which period applies (CCP 729.040(c)(3)); the notice of
  //  sale, given before the sale, can't say whether its proceeds covered the debt. Its own sentence, after the period.)
  const caCertDoc = d.state === 'CA' && d.kind === 'court' ? caCertWhen(d.id) : 'Your certificate of sale';
  const caDebtPaidHow = caFs ? `${caCertDoc} states which redemption period applies (CCP 729.040): if it says 3 months, pick “debt paid” in Fix and sell.` : `${caCertDoc} states which redemption period applies (CCP 729.040): if it says 3 months, answer “The sale paid the debt” when the deal packet asks, in Your next action.`;
  const caEnds = caCert
    ? { what: 'Redemption period ends', when: d.kind === 'hoa' ? '90 days after the sale.' : caCourtUnconfirmed(d) ? /* (calows8, C16-F2, CL16-3 and T16-F2: the certificate only under "Only if", the no-redemption case once, and the pointer by stage) */ `Only if the notice of sale says the property is sold subject to the right of redemption (CCP 729.010(b)(1)): then ${caCourtMonths(d) === 3 ? '3 months after the sale (you picked “debt paid” in Fix and sell), or 1 year if the sale’s proceeds didn’t cover the debt with interest and costs.' : `1 year after the sale, or 3 months if the sale’s proceeds covered the debt with interest and costs (CCP 729.030), and ${caCertDoc.charAt(0).toLowerCase()}${caCertDoc.slice(1)} states which (CCP 729.040)${caFs ? '; if it says 3 months, pick “debt paid” in Fix and sell' : ''}.`} If the notice doesn’t say so, there’s no redemption period: the levying officer gives you a deed of sale once you${caPaidIn(d.id) ? '’ve paid' : ' pay'} (CCP 701.660), and the plain deed steps follow. ${caFs ? (caCourtAsksNow(d.id) ? 'Answer the question in Your next action, or pick “No redemption” in Fix and sell and confirm it there with “I’ve checked the records”.' : `The deal packet asks what the notice of sale says ${caAsksWhen(d.id)}, in Your next action; or pick “No redemption” in Fix and sell and confirm it there with “I’ve checked the records”.`) : caCourtAsksNow(d.id) ? 'Answer the question in Your next action; if the sale is subject to redemption, the deal packet then asks whether the sale paid the debt.' : `The deal packet asks what the notice of sale says ${caAsksWhen(d.id)}, then whether the sale paid the debt.`}` : caPaid === 'paid' ? `3 months after the sale (you marked in the deal packet that the sale’s proceeds covered the debt with interest and costs; CCP 729.030). If they didn’t, it’s 1 year: remove the “${CA_COURT_PAID_YES}” row in Key dates and answer again.` : caPaid === 'unpaid' ? `1 year after the sale (you marked in the deal packet that you haven’t confirmed the sale’s proceeds covered the debt with interest and costs; CCP 729.030). If your certificate of sale says 3 months (it states which redemption period applies, CCP 729.040), remove the “${CA_COURT_PAID_NO}” row in Key dates and answer again.` : caCourtMonths(d) === 3 ? '3 months after the sale (you picked “debt paid” in Fix and sell: the sale’s proceeds covered the debt with interest and costs). If they didn’t, it’s 1 year.' : `1 year after the sale, or 3 months if the sale’s proceeds covered the debt with interest and costs (CCP 729.030). ${caDebtPaidHow}`, who: d.kind === 'hoa' ? 'The former owner, or a successor in interest' : 'The former owner (the judgment debtor), or a successor in interest', todo: 'Secure, insure and maintain the property; remodeling before it ends puts that money at risk if someone redeems. Keep receipts for taxes, assessments, fire insurance, upkeep, repairs and payments on earlier liens: a redemption repays reasonable amounts of these with interest, less any rents or the value of your use, which can be offset (CCP 729.060).', missed: `After it ends, no one can redeem under that law, and the ${d.kind === 'hoa' ? 'trustee’s deed' : 'deed of sale'} can follow if no one redeemed (CCP 729.080(a)).`, why: d.kind === 'hoa' ? 'Civil Code 5715(b); CCP 729.035' : 'CCP 729.010, 729.020 and 729.030' }
    : null;
  // An IRS sale: 180 days for the owner or anyone with an interest in it (26 U.S.C. 6337(b)).
  const irsEnds = d.kind === 'irs' ? { what: 'Redemption period ends', when: '180 days after the sale.', who: 'The owner, or anyone with an interest in the property or a lien on it', todo: 'Secure, insure and maintain the property; remodeling before it ends puts that money at risk. A redemption repays your price plus 20% a year, compounded daily, not taxes or upkeep you pay.', missed: 'After it ends, it can’t be redeemed under that law, and the deed can follow.*', why: '26 U.S.C. 6337(b)(1) and (2)' } : null;
  const ends = nvEnds ?? caEnds ?? irsEnds ?? (d.state === 'UT' && d.kind === 'court' && ownerRule
    ? { what: 'Redemption period ends', when: '180 days after the sale (a Saturday, Sunday or legal holiday end may move to the next business day, Utah Code 68-3-7(2); whether that applies to a redemption is a legal question*), or later after a written request for an accounting of rents (69C(i)(2)).', who: 'The former owner (the defendant), or a creditor with a lien junior to the one sold on', todo: 'Secure, insure and maintain the property. Record notice with the county recorder of what you pay for taxes, assessments, insurance, upkeep, repairs and other liens: a redemption repays those plus 6% only with that notice recorded; without it, they aren’t repaid (69C(e)). Rents you collect are yours, but they’re credited against the redemption price (69C(i)). If someone serves you a written request for an accounting of those rents before the period ends, serve a sworn one: the period then runs until 7 days after you serve it; if you don’t serve it within 30 days after the request, they can sue within 60 days after the request to compel one, and the period then runs until 21 days after the court’s order (69C(i)(2)). Remodeling before it ends puts that money at risk if someone redeems.', missed: 'After it ends, the owner can no longer redeem under that rule, and you’re entitled to the deed (69C(h)).*', why: 'Utah Rule of Civil Procedure 69C(d), (e), (h), (i)' }
    : d.state === 'AZ' && d.kind === 'court' && ownerRule && certFirst
      ? { what: 'Redemption period ends', when: `${azCourtAbandoned(d) ? '30 days after the sale (the judgment found the property abandoned and not used mainly for farming or grazing)' : '6 months after the sale, or 30 days if the judgment found the property abandoned and not used mainly for farming or grazing'}; then ${/* (X1r, CL17-2: one name) */ AZ_TURNS.replace(' may then redeem', ' may redeem')}. A written demand for a sworn statement of the rents you received, made before it ends, extends it to 5 days after you give the statement (12-1288(B)); if you don’t give it within a month after the demand, they can sue for an accounting, and it then runs until 15 days after that case is finally decided (12-1288(C)).`, who: 'The former owner (the judgment debtor), then each later lien creditor', todo: 'Secure, insure and maintain the property. Keep receipts for the taxes and assessments you pay: a redemption repays your price plus 8%, plus those with interest, not upkeep or repairs*. Rents you collect from a tenant are yours, but they’re credited against the redemption price (12-1288(A)). Remodeling before the deed puts that money at risk if someone redeems.', missed: 'The sheriff gives the deed only after every redemption period, including the later lien creditors’ 5-day turns, and not sooner: ask the sheriff’s civil office when it will.*', why: 'A.R.S. 12-1282, 12-1285, 12-1286, 12-1288' }
    : d.state === 'TX' && d.kind === 'hoa' && ownerRule
      ? { what: 'Redemption period ends', when: 'A subdivision HOA sale: 180 days after the HOA mails its notice of the sale, which it must send within 30 days after the sale, or later if the owner or a lienholder sends a written request to redeem (to you or the HOA*) by certified mail by the last day: then until 10 days after the HOA and you give them written notice of the amounts to pay (209.011(m)). A condominium association sale: 90 days after the sale.', who: 'The former owner, or (after a subdivision HOA sale) a lienholder of record', todo: 'You get the deed at the sale, but until this ends you can’t sell it to anyone but a redeeming owner (Property Code 209.011(c); 82.113(g) for a condominium). After a subdivision HOA sale, any lease you sign also gives way to the owner if they redeem (209.011(k)). Ask the HOA’s attorney for the date its notice was mailed*. Keep receipts for taxes and assessments you pay and a record of rent you collect (it’s credited against what you’re repaid).', missed: 'After it ends, the owner can no longer redeem under that law.* After a subdivision HOA sale, if no one redeemed, record an affidavit saying so in the county records (209.011(n)).', why: 'Property Code 209.010, 209.011, 82.113(g)' }
    : d.state === 'TX' && d.kind === 'taxSale' && ownerRule
      ? { what: 'Redemption period ends', when: '180 days, or 2 years for the owner’s home (homestead), land designated for agricultural use or a mineral interest, counted from the day your deed is recorded, not from sale day.', who: 'The former owner', todo: 'Secure, insure and maintain the property; remodeling before it ends puts that money at risk if someone redeems. A redemption repays your price, the recording fee, the taxes you paid and costs (insurance, upkeep and only the repairs a code, an ordinance or an existing lease requires), plus a premium (34.21(a), (e), (g)). If the former owner asks in writing for a list of your costs, send one within 10 days: only costs on it are repaid (34.21(i)). The former owner has no right to use it or collect its rent meanwhile (34.21(h)).', missed: 'After it ends, the owner can no longer redeem under that law.*', why: 'Tax Code 34.21' }
      : null);
  const hoaReg = d.state === 'NV' && d.kind === 'hoa' ? { what: 'Bidder registration (if required)', when: 'Ask the HOA’s foreclosure agent before the sale; each sets its own terms.', who: 'You, with the HOA’s foreclosure agent', todo: 'Confirm how to bid and pay.', missed: 'You may not be able to bid.' }
    : d.state === 'NV' && d.kind === 'court' ? { what: 'Bidder registration (if required)', when: 'Ask the sheriff’s civil office before the sale.', who: 'You, with the sheriff’s civil office', todo: 'Confirm how to bid and pay.', missed: 'You may not be able to bid.' } : null;
  // A California court sale with no redemption period (the notice of sale doesn't make it subject to one, or "No
  // redemption" is picked and confirmed in Fix and sell): the levying officer delivers a deed of sale once you pay (CCP 701.660), and the sale is
  // absolute (701.680).
  const caDeed = d.state === 'CA' && d.kind === 'court' && !certFirst
    ? { what: 'Deed or certificate recorded', when: 'After you pay the amount due (including any documentary transfer tax): with no redemption period, the levying officer (usually the sheriff) executes and delivers a deed of sale to you and records a duplicate with the county recorder. Ask the sheriff’s civil office when it will be delivered and recorded*.', who: 'The levying officer (usually the sheriff)', todo: 'Get the deed of sale and a recorded copy, and insure the property right away. Such a sale is absolute: it can’t be set aside for any reason, except that when the judgment creditor was the buyer, the former owner can sue within 90 days after the sale to set it aside (CCP 701.680)*. If the notice of sale says the sale is subject to redemption, a certificate of sale comes first instead (CCP 729.040).', missed: 'Ask the sheriff’s civil office when the deed of sale will be delivered and recorded.', why: 'CCP 701.660, 701.680' }
    : null;
  return names(out).map((g) => (hoaReg && g.what === hoaReg.what ? hoaReg : ends && g.what === 'Redemption period ends' ? ends : nvCert && g.what === nvCert.what ? nvCert : deedRow && g.what === deedRow.what ? deedRow : caDeed && g.what === caDeed.what ? caDeed : g));
}

/** The names of the dates most deals of this kind need on the calendar, to start the list from. */
/** The usual dates for this sale missing from its packet (removed, or added to the site since it was started), past the stage's own: the rows "Add the usual dates that are missing" adds back. */
export function missingUsualDates(deal: Deal, p: PacketData): string[] {
  const behind = wayOf(deal) === 'offer' && ['researching', 'offer'].includes(stageOf(deal)) ? [] : behindStage(deal, finishedDeal(deal) ? 'closed' : stageOf(deal));
  const redeemed = p.dates.some((x) => sameDate(x, REDEEMED_ROW));
  // (A California court sale has one recording row, named for the certificate or the deed as the notice-of-sale answer
  //  goes: either name fills the other's place.)
  const slot = ['CA', 'AZ', 'UT'].includes(deal.state ?? '') && deal.kind === 'court' ? ['Certificate of sale recorded', 'Deed or certificate recorded'] : [];
  const has = (w: string) => p.dates.some((x) => sameDate(x, w)) || (slot.some((r) => sameDate(w, r)) && p.dates.some((x) => slot.some((r) => sameDate(x, r))));
  // (A California trustee sale whose 15-day window closed with no notice, or that 2924m doesn't cover, has no 45-day window.)
  const noBidWindow = deal.state === 'CA' && deal.kind === 'trustee' && !caNotice(p) && p.dates.some((x) => x.resolved && sameDate(x, CA_INTENT_ROW));
  return p.dates.length ? suggestedDates(deal).filter((w) => !has(w) && !(noBidWindow && sameDate(w, CA_BID_ROW)) && (!behind.some((b) => sameDate(w, b)) || (wayOf(deal) !== 'offer' && (sameDate(w, 'Sale day') || RECORDED_ROWS.some((r) => sameDate(w, r)) || sameDate(w, DEED_AFTER_WAIT)))) && !(redeemed && sameDate(w, DEED_AFTER_WAIT)) && !(sidState(deal) === 'void' && (RECORDED_ROWS.some((r) => sameDate(w, r)) || sameDate(w, 'Recovery-suit window ends') || sameDate(w, 'SID certificate payoff'))) && !(sameDate(w, 'SID certificate payoff') && p.dates.some((x) => sameDate(x, NO_SID_ROW)))) : [];
}

/** "Add the usual dates that are missing": each missing row goes after the nearest usual date before it that's still in
 *  the packet, so the list reads as a timeline. (A California court sale's recording row counts under either of its names,
 *  certificate or deed, as in missingUsualDates.) Returns the rows and the index of the first one added. */
export function insertMissingUsual(deal: Pick<Deal, 'kind' | 'state'> & { id?: string }, dates: PacketDate[], missing: string[]): { dates: PacketDate[]; first: number } {
  const usual = suggestedDates(deal);
  const slot = ['CA', 'AZ', 'UT'].includes(deal.state ?? '') && deal.kind === 'court' ? ['Certificate of sale recorded', 'Deed or certificate recorded'] : [];
  const is = (x: PacketDate, w: string) => sameDate(x, w) || (slot.some((r) => sameDate(w, r)) && slot.some((r) => sameDate(x, r)));
  const rows = [...dates];
  let first = -1;
  for (const what of missing) {
    const before = usual.slice(0, usual.indexOf(what)).reverse().map((w) => rows.findIndex((x) => is(x, w))).find((k) => k >= 0);
    const at = before === undefined ? 0 : before + 1;
    rows.splice(at, 0, { when: '', what, who: '' });
    if (first < 0 || at <= first) first = at;
  }
  return { dates: rows, first };
}

export function suggestedDates(d: Pick<Deal, 'kind' | 'state'>): string[] {
  return dateGuide(d).map((g) => g.what);
}

/** One plain line per detailed date, for the text download. */
export function dateGuideLines(d: Pick<Deal, 'kind' | 'state'>): string[] {
  return dateGuide(d).filter((g) => g.when).map((g) => `${g.what}: ${g.when} Who: ${g.who}. To do: ${g.todo} If missed: ${g.missed}${g.why ? ` (${g.why})` : ''}`);
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

const money = (n: number) => `${n < 0 ? '−' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;

/** Which price a Fix and sell result is figured at: the one you entered, or the listing's own. */
/** The name of a price that's no longer a plan: agreed (offer under contract), won (an auction's winning bid) or paid. */
export const fixedPriceName = (d: Deal): string | null => {
  const st = stageOf(d);
  if (['listing', 'reo', 'short'].includes(d.kind)) return st === 'contract' ? 'the agreed price' : ['closed', 'owned'].includes(st) ? 'the price you paid' : null;
  return ['contract', 'closed', 'owned'].includes(st) ? 'your winning bid' : null;
};

/** Where a fixed price stands: agreed (under contract), owed (an auction won, payment maybe still due) or paid. */
export const pricePhase = (d: Deal): 'agreed' | 'owed' | 'paid' | null => {
  const st = stageOf(d);
  // A lien certificate is picked, not bid on, and its price is the amount owed: none of these words fit it.
  if (d.kind === 'lien') return null;
  if (['closed', 'owned'].includes(st)) return 'paid';
  // A won bid already marked paid is paid, not owed; so is any Eureka win (the full payment went in with the sealed bid).
  return st === 'contract' ? (['listing', 'reo', 'short'].includes(d.kind) ? 'agreed' : paidAtWin(d) || sealedBid(d) ? 'paid' : 'owed') : null;
};

/** What to do when a fixed price needs more cash than you have (no advice on what to offer or bid: that's settled). */
export const CASH_SHORT_AFTER: Record<'agreed' | 'owed' | 'paid', string> = {
  agreed: 'If you’re borrowing, talk to your lender before you close. If the cash isn’t there, ask your agent or attorney what your contract’s contingencies allow, before their deadlines.*',
  owed: 'This counts the repairs and holding costs, not only the bid. If you haven’t paid the bid yet, it’s due in full by the sale’s payment deadline, and a loan usually comes only after you own it.* If you can’t cover the bid, contact the official seller and an attorney now. For the repair and holding money, compare a loan with a lender or change the plan: each person’s situation decides which fits.',
  paid: 'You’ve already paid the price, so this is a check, not a limit. If you used a loan, enter it in the calculator so the cash is right, make sure the repair and holding money still ahead is in hand, and update your savings in My plan so your next deal starts from what’s left.',
};

/** Where a fixed price's advice is shown: the kind of sale and state (what a winner who doesn't pay faces), and whether
 * the deed is still ahead (a redemption period: no renting or selling yet). */
export type SettledContext = { kind?: string; state?: string; county?: string; noDeed?: NoDeed; /** A won bid's payment deadline that passed unpaid (its date). */ payOverdue?: string; /** The packet already said the deadline passed, on the line above. */ overdueSaid?: boolean; /** The payment and penalty are said elsewhere on the screen (the result at your price): don't repeat them. */ quiet?: boolean };

/** The context for a deal. */
export const settledCtx = (d: Deal): SettledContext => ({ kind: d.kind, state: d.state, county: d.county, noDeed: noDeedOf(d), payOverdue: pricePhase(d) === 'owed' ? paymentPassed(d) || undefined : undefined });

/** What a Nevada winner who doesn't pay the bid faces, by kind of sale. */
export const defaultWords = (c: SettledContext = {}): string => {
  if (c.state !== 'NV') return '';
  if (c.kind === 'trustee') return 'A winner who doesn’t pay can be held liable for any loss when the property is sold again (NRS 107.083).';
  if (c.kind === 'court') return 'A winner who doesn’t pay can be held liable for any loss when the property is sold again (NRS 21.160).';
  if (c.kind === 'irs') return 'If full payment was required and you didn’t pay it then, the IRS sells the property again right away. If the IRS let you pay part of the price later and you don’t pay it, it can sue for it with 6% interest, or cancel the sale and keep what you paid (26 U.S.C. 6335(e)(3)).';
  // Eureka's sealed-bid sale takes the full payment with the bid: no deposit to lose.
  if (c.kind === 'taxSale' && c.county === 'Eureka') return 'If your sealed bid’s payment wasn’t accepted, ask the Treasurer what happens next.*';
  if (c.kind === 'taxSale' && c.county === 'Clark') return 'At a Clark County tax sale, a winner who doesn’t pay loses the registration deposit and is banned from future auctions (Clark County Treasurer).';
  if (c.kind === 'taxSale') return 'The Treasurer’s sale terms say what happens if you don’t pay; you may lose your deposit and be barred from later sales.*';
  if (c.kind === 'hoa') return 'The foreclosure agent’s terms say what happens if you don’t pay.*';
  return '';
};

const withDefault = (t: string, c?: SettledContext) => { const w = defaultWords(c); return w ? `${t} ${w}` : t; };

/** A won bid short of cash: when the bid alone is more than the cash, say so first (it's the urgent part), then what not
 * paying costs at this kind of sale. */
/** A won bid or picked certificate whose payment deadline passed unpaid: what to do, said once (the packet's intro and its download). */
export const overdueIntro = (d: Deal): string => {
  // Only while picked or won and not yet paid (never at Researching, Passed or after).
  const when = (d.kind === 'lien' ? stageOf(d) === 'contract' && !paidAtWin(d) : pricePhase(d) === 'owed') ? paymentPassed(d) : '';
  // (X1w, CC22-3, CL22-2, T22-2: an Arizona sheriff's sale whose row the count doesn't extend: the count named, asterisked.
  //  X1x, CC23-3, CL23-1: also a later row still open once the count has passed.)
  { const az = d.kind !== 'lien' && pricePhase(d) === 'owed' ? azCourtRowOverdue(d) : ''; if (az) return az; }
  if (!when) return '';
  return d.kind === 'lien'
    ? (d.state === 'NV'
      ? `You were picked, and the payment deadline (${prettyDay(when)}) has passed. If you paid, mark it handled in Key dates. If you didn’t pay, the parcel is offered again or goes to the city or county (NRS 271.560), so the certificate isn’t yours: mark the deal passed${d.county === 'Clark' ? '. If you were an alternate and it went to someone else, mark the deal passed too' : ''}. Ask ${sellerName(d.kind, d.state)} if you’re unsure.`
      : `You were picked, and the payment deadline (${prettyDay(when)}) has passed: mark it handled in Key dates if you paid, or ask ${sellerName(d.kind, d.state)} now whether the certificate is still yours.`)
    : `You won the bid, and the payment deadline (${prettyDay(when)}) has passed: mark it handled in Key dates if you paid, or contact ${sellerName(d.kind, d.state)} and an attorney now.`;
};

/** When the won bid is due: still ahead, passed (with its date), or already said as passed on the line above. */
const dueWords = (c?: SettledContext): string => (c?.overdueSaid ? 'Its payment deadline has passed (above).'
  : c?.payOverdue ? `If you haven’t paid it, the sale’s payment deadline (${prettyDay(c.payOverdue)}) has passed: contact ${sellerName(c.kind, c.state)} and an attorney now.`
  : `If you haven’t paid it yet, it’s due in full by the sale’s payment deadline: contact ${sellerName(c?.kind, c?.state)} and an attorney now.`);

/** CASH_SHORT_AFTER.owed, with the deadline said as passed once it has. */
const owedCash = (c?: SettledContext): string => (c?.overdueSaid || c?.payOverdue
  ? `This counts the repairs and holding costs, not only the bid. ${dueWords(c)} For the repair and holding money, compare a loan with a lender or change the plan: each person’s situation decides which fits.`
  : CASH_SHORT_AFTER.owed.replace('contact the official seller', `contact ${sellerName(c?.kind, c?.state)}`));

export const owedWords = (bidDue: number, limit: number, limitWord: string, c?: SettledContext): string => withDefault(bidDue > 0 && limit > 0 && bidDue > limit
  ? `Your winning bid of ${money(bidDue)} alone is ${money(bidDue - limit)} more than ${limitWord}. ${dueWords(c)}`
  : owedCash(c), c);

/** The cash advice at a fixed price, with what not paying costs when a won bid may still be owed. */
export const cashShortAfter = (phase: 'agreed' | 'owed' | 'paid', c?: SettledContext): string => (phase === 'owed' ? (c?.quiet ? 'The cash at your winning bid, and when it’s due, is shown with your result.' : withDefault(owedCash(c), c)) : CASH_SHORT_AFTER[phase]);

export const OPTIONS = 'talk to your advisors about your options (such as keeping, renting or selling it): each person’s situation decides which fits.';

/** What to do when no price works at a price already agreed, won or paid (no walking away from a won bid). */
export const NO_PRICE_AFTER: Record<'agreed' | 'owed' | 'paid', string> = {
  agreed: 'If the numbers no longer work, ask your agent or attorney what your contract’s contingencies allow, before their deadlines.*',
  owed: `If you haven’t paid the bid yet, it’s still due by the sale’s payment deadline. Check the numbers against evidence, then ${OPTIONS}`,
  paid: `Check the numbers against evidence, then ${OPTIONS}`,
};

/** NO_PRICE_AFTER for this sale: what not paying costs, and no renting or selling before the deed. */
/** One wording for checking the numbers after a win or purchase, and for what to wait for before the deed. */
/** Before the deed: true, or 'if' while a California court sale's notice-of-sale question is open (whether there's a
 *  redemption period at all isn't known yet; calows6, CL13-2). */
export type NoDeed = boolean | 'if';
/** NoDeed for a deal: false once the deed is in hand (or none comes first), 'if' while caCourtUnconfirmed. */
export const noDeedOf = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }): NoDeed => (!beforeDeed(d) ? false : caCourtUnconfirmed(d) ? 'if' : true);
export const checkAdvice = (what: string, noDeed: NoDeed = false): string => (noDeed === 'if'
  ? `Check ${what} against evidence. Until any redemption period ends (the notice of sale says whether there is one) and the deed is yours, ask your attorney before renting, selling or remodeling; once it’s yours, ${OPTIONS}`
  : noDeed
  ? `Check ${what} against evidence. Until the redemption period ends and the deed is yours, ask your attorney before renting, selling or remodeling; once it’s yours, ${OPTIONS}`
  : `Check ${what} against evidence, then ${OPTIONS}`);

export const noPriceAfter = (phase: 'agreed' | 'owed' | 'paid', c?: SettledContext): string => {
  if (phase === 'agreed') return NO_PRICE_AFTER.agreed;
  const check = checkAdvice('the numbers', c?.noDeed);
  return phase === 'owed' && !c?.quiet ? `${withDefault(c?.payOverdue || c?.overdueSaid ? dueWords(c) : 'If you haven’t paid the bid yet, it’s still due by the sale’s payment deadline.', c)} ${check}` : check;
};

/** Pre-sale words (walk away, skip it, no bid fits, the walk-away price) reworded once the price is agreed, won or paid. */
export function settledWords(t: string, phase: 'agreed' | 'owed' | 'paid' | null | undefined, c?: SettledContext): string {
  if (!phase) return t;
  let s = t
    .replace(/Bring more cash(?:, plan a loan with a lender|, line up financing with a lender before the sale \(an auction wants the full amount by its payment deadline\))?, or skip this one\./g, cashShortAfter(phase, c))
    .replace(/Walk away or change your plan\.|Skip this one or change your plan\./g, noPriceAfter(phase, c))
    .replace(/,? or skip this one\./g, '.')
    .replace(/No realistic (?:bid|offer) fits/g, 'No realistic price fits')
    .replace(/No (?:bid|offer) (fits|works)/g, 'No price $1');
  if (phase !== 'agreed') s = s
    .replace(/What-if, at your walk-away price of (\$[\d,]+) \(the most you could have paid, not your price\)/g, 'What-if, at the most this plan could have paid ($1, not your price)')
    .replace(/Walk-away price, set by/g, 'The most this plan could have paid, set by')
    .replace(/\bwalk-away price, set by/g, 'the most this plan could have paid, set by')
    .replace(/Highest price for (an?|our example) ([\d.]+)% return on cost: /g, 'The most this plan could have paid, for $1 $2% return on cost: ')
    .replace(/\bhighest price (\$[\d,]+)/g, 'the most this plan could have paid, $1')
    .replace(/\bwalk-away price (\$[\d,]+)/g, 'the most this plan could have paid, $1')
    .replace(/(the most this plan could have paid, \$[\d,]+), the most you could have paid and still meet/g, '$1, which would still have met')
    .replace(/(the most this plan could have paid, \$[\d,]+), the most your cash covers/g, '$1, set by what your cash covers')
    // (One name for the cash once the price is fixed, and no 'fits' for a price already won or paid.)
    .replace(/No realistic price fits the cash you entered/g, 'Your cash is short')
    .replace(/No price fits the cash you entered/g, 'Your cash is short')

  return s;
}

/** A passed deal's cash part as a record: what was planned, with no advice for a sale you passed on. */
function passedCash(cash: string[], d: Deal): string[] {
  const lines = cash.map((t) => t
    .replace(/ ?(?:Skip this one|Skip it), or [^.]*\./g, '')
    .replace(/^On sale day, at /, 'Planned for sale day, at ')
    .replace(/^By the (IRS notice|terms in the sheriff|deadline in the Treasurer)/, 'Planned by the $1')
    .replace(/^By 5:00 p\.m\. the day after the sale, at /, 'Planned by 5:00 p.m. the day after the sale, at ')
    .replace(/^With your sealed bid, by the notice’s deadline \(usually 4 p\.m\. the day before the sale\*\), at /, 'Planned with your sealed bid, at ')
    .replace(/ on sale day;/g, ' planned for sale day;')
    .replace(/ by the (IRS notice’s terms|sheriff’s notice terms|Treasurer’s notice deadline);/g, ' planned by the $1;')
    .replace(/ by 5:00 p\.m\. the day after the sale;/g, ' planned by 5:00 p.m. the day after the sale;')
    .replace(/with your sealed bid, before the sale/g, 'planned with your sealed bid')
    .replace(/,? or skip this one\./g, '.')
    .trim()).filter((t) => t && !/^Run .* in Analyze/.test(t) && !/^That walk-away price needs/.test(t));
  // (A losing sealed bid's refund is in the stage hint above, so it isn't repeated here.)
  return [sidState(d) === 'void' ? `Kept as a record from the void sale of ${d.name}.` : `Kept as a record from before you passed on ${d.name}.`, ...lines.map((t) => (sealedBid(d) && paidAtWin(d) ? t.replace(/^Planned with your sealed bid/, 'Sent with your sealed bid') : t))];
}

const priceName = (source: 'yours' | 'listed', offer: boolean, cap = false, d?: Deal) => {
  const n = source === 'yours' ? (d && fixedPriceName(d)) || (offer ? 'your offer' : 'your bid') : offer ? 'the asking price' : 'the opening bid';
  return cap ? n[0].toUpperCase() + n.slice(1) : n;
};

/** The plan's own calculator in Analyze, by name. */
export const STRATEGY_LABEL: Record<Deal['plan'], string> = { rent: 'Buy and hold', flip: 'Fix and flip', commercial: 'Commercial income', lien: 'Lien certificate' };

/**
 * The numbers saved for this deal, from the calculator of the strategy it's saved with (its plan) only. Numbers left
 * in another strategy's calculator (say, a Fix and sell walk-away price from before the deal switched to Keep and
 * rent) are never shown: they'd answer a different question.
 */
/** Whether a deal's numbers are its own: the rent (or resale value) typed in, not the calculator's examples left in
 *  place behind one click on "Use the walk-away price". Lien certificates have no such input. */
const lienKey = (d: Deal) => `fsf.calc.lien.${d.id}${d.state === 'AZ' ? '-az' : ''}.v1`;

const GUIDE_FOR: Partial<Record<Deal['kind'], string>> = { trustee: 'foreclosure', taxSale: 'tax', court: 'sheriff', hoa: 'hoa', irs: 'irs', reo: 'reo', short: 'short' };
const LISTING_ROLES: ProKey[] = ['agent', 'lender', 'inspector', 'title', 'attorney', 'insurance', 'property_manager'];
/** A commercial building bought by offer (through a broker, or from a bank): no home inspector; environmental, appraisal and tax help. */
export const COMMERCIAL_OFFER_ROLES: ProKey[] = ['agent', 'lender', 'attorney', 'title', 'environmental', 'appraiser', 'insurance', 'cpa', 'property_manager'];

/**
 * The professionals this kind of sale usually needs (the team Your team shows for it), without a lender when your plan
 * says you're paying cash. Every other role can still be picked for a question.
 */
/** The sale guide for a deal's kind of sale in its state ('' for a regular listing). */
export function guideKeyFor(d: Pick<Deal, 'kind' | 'state'>): string {
  const pre = d.state === 'NV' ? '' : d.state.toLowerCase();
  return d.kind === 'lien' ? (d.state === 'NV' ? 'sid' : 'aztaxlien') : GUIDE_FOR[d.kind] ? `${pre}${GUIDE_FOR[d.kind]}` : '';
}

/** A professional's name for this deal: a commercial building bought by offer has a commercial broker, as Your team says. */
export function roleTitleFor(d: Pick<Deal, 'plan' | 'kind'>, k: ProKey): string {
  if (k === 'agent' && d.plan === 'commercial' && isOffer(d as Deal)) return 'Commercial real estate broker';
  return proGuideByKey(k)?.title ?? k;
}

export function teamRolesFor(d: Deal): ProKey[] {
  // A commercial deal bought by offer: the commercial-offer team (the commercial sale guides are built for auctions).
  const key = d.plan === 'commercial' && isOffer(d) ? '' : guideKeyFor(d);
  const book = key ? PLAYBOOKS.find((p) => p.key === key) : undefined;
  const roles = book ? [...new Set(book.team.map((t) => t.pro).filter((k): k is ProKey => !!k))] : d.plan === 'commercial' && isOffer(d) ? COMMERCIAL_OFFER_ROLES : LISTING_ROLES;
  const cash = investorProfile().loan === 'cash';
  // A rental gets a property manager to compare (a home you'll live in has none).
  const all = d.plan === 'rent' && !roles.includes('property_manager') ? [...roles, 'property_manager' as ProKey] : d.plan === 'flip' ? [...roles.filter((k) => k !== 'property_manager'), ...(roles.includes('contractor') ? [] : ['contractor' as ProKey])] : roles;
  return all.filter((k) => !(cash && (k === 'lender' || k === 'private_lender')) && !(k === 'property_manager' && liveIn(d)));
}

/** A home you'll live in: no rent is counted unless the reader typed one (the calculator shows 0 too). */
export const homeRent = <T extends { monthlyRent: number }>(d: Deal, v: T, typed: ReadonlySet<string>): T => (liveIn(d) && !typed.has('monthlyRent') ? { ...v, monthlyRent: 0 } : v);
export function ownNumbers(d: Deal): boolean {
  const offerKey = isOffer(d) ? '-offer' : '';
  // (A home you'll live in counts no rent unless one is typed: its price is enough.)
  if (d.plan === 'rent') { const t = readConfirmed(`fsf.calc.rent.${d.id}${offerKey}.v1`); return t.has('monthlyRent') || (liveIn(d) && t.has('atPrice')); }
  if (d.plan === 'flip') {
    // The resale value and the repairs (a walk-away price with repairs never entered counts nothing to fix).
    const key = `fsf.bid.analyzed-${d.id}.v1`;
    const typed = readConfirmed(key);
    const raw = read(key) as { repairs?: unknown } | null;
    return typed.has('exitValue') && (typed.has('repairs') || (typeof raw?.repairs === 'number' && raw.repairs > 0));
  }
  if (d.plan === 'commercial') return readConfirmed(`fsf.calc.commercial.${d.id}${offerKey}.v1`).has('monthlyRent');
  if (d.plan === 'lien') return readConfirmed(lienKey(d)).has('price');
  return true;
}

/** A fix-and-sell deal with its resale value typed but its repairs not yet (typed, or 0): the one thing missing. */
export function flipNeedsRepairs(d: Deal): boolean {
  if (d.plan !== 'flip') return false;
  const typed = readConfirmed(`fsf.bid.analyzed-${d.id}.v1`);
  return typed.has('exitValue') && !ownNumbers(d);
}

export function savedNumbers(d: Deal) {
  const offer = isOffer(d);
  // Example numbers aren't the property's numbers: nothing is reported until its own are typed.
  const own = ownNumbers(d);
  let rent: {
    /** No rent typed (a home): your own upkeep isn't in these numbers. */ noRent?: boolean;
    /** FHA mortgage insurance a month, not counted (0: none). */
    mi: number; /** A loan over 80% of the price with no mortgage insurance counted (an investor's). */ miLeftOut?: boolean; /** An investor's offer loan over 85% of the price (under 15% down). */ loanHigh?: boolean; price: number; monthly: number; cashIn: number; allIn: number; repairs: number; possession: number; retained: number; refi: boolean; noLoan: boolean; exampleValue: boolean; refiValue: number; cashLimit: number; cashTyped: boolean; cashOnCash: number | null; target: number; /** The return target was typed (else it's our example). */ targetTyped?: boolean; /** Under the minimum income coverage at this price (investors). */ coverageShort?: boolean; minDscr?: number; dscrTyped?: boolean; stress: { label: string; monthly: number }[] } | null = null;
  let bid: {
    maxBid: number; cashOnDay: number; cashTotal: number; cashPeak: number; exitValue: number; none: boolean; target: number;
    /** No bid works only because of the cash entered: the deal itself works up to `profitBid`. */
    cashBlocked: boolean; profitBid: number;
    /** A profit target was typed (else it's our starting 15%). */
    targetTyped: boolean;
    /** Dollar target left at $0: no target yet (the walk-away is break-even). */
    noTarget: boolean;
    /** A loan pays part of the price or repairs (repair draws aren't modeled, so the cash figures assume the loan pays as costs come due). */
    financed: boolean;
    unentered: string[];
    /** A cash limit entered in Fix and sell (0: none). */
    cashLimit: number;
    /** What sets the walk-away price (your cash, or your profit target). */
    limitedBy: string;
    /** You typed the cash limit (a typed 0: no limit). */
    cashTyped: boolean;
    /** The result at your own price (your offer or bid, or else the asking price or opening bid); null when none is entered. */
    at: { price: number; source: 'yours' | 'listed'; profit: number; cashOnDay: number; cashPeak: number; cashLeft: number } | null;
    /** The redemption wait the walk-away price was built on, and what a redemption at its end returns against what you'd
     *  have spent, at your price (else the walk-away price), as Fix and sell shows it; null with no wait. */
    redeem?: { months: number; price: number; repaid: number; spent: number; net: number; who: string | null; source: 'yours' | 'walk'; /** Your own wait is under every period the law sets for this sale: the shortest (else 0). */ shortest?: number } | null;
    /** Each downside case: the walk-away price, and the profit at your own price (null when no price is entered). */
    stress: { label: string; maxBid: number; profit: number | null; /** The most the deal itself allows in this case, leaving cash aside. */ profitBid?: number }[];
  } | null = null;
  let commercial: {
    maxBid: number; noi: number; capPct: number; cashLeft: number; allIn: number; refi: boolean; none: boolean; noTarget: boolean;
    /** A target return is entered, but no price under $1 billion falls short of it: likely a typo in the rent or costs. */
    overCap: boolean;
    /** What sets the walk-away price: your target return, the cash you can bring, or the lender's minimum coverage (DSCR). */
    limitedBy: CommercialLimit;
    /** Return on cost at the walk-away price (NOI / all in), or null. */
    capOnCost: number | null;
    /** A cash limit entered in Commercial income (0: none). */
    cashLimit?: number;
    /** A cash figure was typed there (a typed 0 means no limit, as the field says). */
    cashTyped?: boolean;
    /** Your own cash needed at your price: all in before an auction's refinance, else the cash you put in. */
    atNeed?: number;
    /** The lender's minimum income coverage (DSCR) you entered. */
    minDscr?: number;
    /** The target cap rate was typed (else it's our example). */
    capTyped?: boolean;
    /** The value once leased, as entered (0: blank). */
    value?: number;
    /** No realistic price fits the cash entered: it doesn't cover the costs, or leaves almost nothing for the price. */
    noRealistic?: boolean;
    /** Cash due on sale day at your bid: the bid plus any buyer's premium (an auction). */
    atSaleDay?: number;
    /** Cash due on sale day at the highest price (an auction). */
    saleDay?: number;
    /** A loan is entered. */
    hasLoan?: boolean;
    /** Cash short and the deal itself supports under a tenth of the value: that price (0: not this case). */
    weakSupported?: number;
    /** The deal's own most, leaving the cash aside (when only the cash is short). */
    uncapped?: number;
    /** The refinance entered costs more a year than the building earns (no bid works with that loan). */
    loanTooBig?: boolean;
    /** The minimum coverage was typed (else our example). */
    dscrTyped?: boolean;
    at?: ReturnType<typeof commercialAtPrice> & { price: number };
    stress: { label: string; maxBid: number | null; limitedBy?: CommercialLimit; capOnCost?: number | null }[];
  } | null = null;
  if (d.plan === 'rent' && own) {
    const rentRaw = read(`fsf.calc.rent.${d.id}${offer ? '-offer' : ''}.v1`);
    if (rentRaw) {
      const key = `fsf.calc.rent.${d.id}${offer ? '-offer' : ''}.v1`;
      const typedRent = readConfirmed(key);
      // The same cash limit Keep and rent uses (My plan's until you type your own).
      const v = homeRent(d, withPlanCash(withoutOldValueExample(sanitizeNumbers(rentRaw, RENT_DEFAULTS) as RentInputs, offer, typedRent), offer, typedRent, investorProfile().investable), typedRent);
      if (v.atPrice > 0) {
        const a = rentAtPrice(v, v.atPrice, offer);
        rent = { noRent: !(v.monthlyRent > 0), mi: liveIn(d) && offer ? fhaMonthlyMi(v)?.monthly ?? 0 : 0, miLeftOut: offer && !liveIn(d) && v.loanPct > 80, loanHigh: offer && !liveIn(d) && Math.round(v.loanPct * 100) / 100 > 85, price: v.atPrice, monthly: a.cashFlow / 12, cashIn: a.cashIn, allIn: a.allIn, repairs: v.repairs * (1 + v.contingencyPct / 100), possession: v.possession, retained: v.reserveCash, refi: !offer && a.loan > 0, noLoan: !(a.loan > 0), exampleValue: refiOnExampleValue(v, offer, typedRent), refiValue: v.value, cashLimit: typedRent.has('cashAvailable') && v.cashAvailable > 0 ? v.cashAvailable : 0, cashTyped: typedRent.has('cashAvailable'), cashOnCash: a.cashOnCash, target: v.targetCocPct, targetTyped: typedRent.has('targetCocPct'), coverageShort: !(offer && liveIn(d)) && !refiOnExampleValue(v, offer, typedRent) && v.minDscr > 0 && a.dscr !== null && a.dscr < v.minDscr, minDscr: v.minDscr, dscrTyped: typedRent.has('minDscr'), stress: rentStress(v, v.atPrice, offer).map((s) => ({ label: s.label, monthly: s.monthly })) };
      }
    }
  } else if (d.plan === 'flip' && own) {
    const bidRaw = read(`fsf.bid.analyzed-${d.id}.v1`);
    if (bidRaw && typeof bidRaw === 'object') {
      const saved: BidInputs = sanitizeInputs(bidRaw, BLANK_INPUTS);
      const i = offer ? offerInputs(saved) : saved;
      if (i.exitValue > 0) {
        const rCap = maxSafeBid(i);
        // Won or bought, the price is fixed: the most this plan could have paid is the deal's own, leaving your cash aside
        // (as Fix and flip shows it then); the cash at your price is checked at that price.
        const uncapAfter = !!pricePhase(d) && pricePhase(d) !== 'agreed' && rCap.limitedBy === 'cash' && !rCap.noBidWorks;
        const r = uncapAfter ? maxSafeBid({ ...i, cashAvailable: 0 }) : rCap;
        const pp = proposedPriceOf(i);
        const at = pp ? { ...resultAtPrice(i, pp.price), source: pp.source } : null;
        // (The downside cases leave the cash aside after a win too, also when the cash doesn't cover the costs at all.)
        const stressUncap = uncapAfter || (!!pricePhase(d) && pricePhase(d) !== 'agreed' && rCap.limitedBy === 'cash' && rCap.profitBid > 0);
        const stress = stressCases(i).map((c) => { const m = maxSafeBid(stressUncap ? { ...c.inputs, cashAvailable: 0 } : c.inputs); return { label: c.label, maxBid: m.maxBid, profitBid: m.profitBid, profit: pp ? resultAtPrice(c.inputs, pp.price).profit : null }; });
        bid = { noTarget: !!i.profitInDollars && !(i.targetProfitMin > 0), targetTyped: (() => { const t = readConfirmed(`fsf.bid.analyzed-${d.id}.v1`); return t.has('targetProfitPct') || t.has('profitInDollars') || !!i.profitInDollars || (t.has('targetProfitMin') && (i.exitValue * i.targetProfitPct) / 100 < i.targetProfitMin); })(), cashBlocked: r.noBidWorks && r.profitBid > 0, profitBid: r.profitBid, maxBid: r.maxBid, cashOnDay: r.cashAtAuction, cashTotal: r.cashToStabilize, cashPeak: r.cashPeak, exitValue: i.exitValue, none: r.noBidWorks, target: requiredProfit(i), at, stress, financed: i.financedPct > 0, limitedBy: r.limitedBy, cashTyped: !offer && readConfirmed(`fsf.bid.analyzed-${d.id}.v1`).has('cashAvailable'), cashLimit: !offer && i.cashAvailable > 0 && readConfirmed(`fsf.bid.analyzed-${d.id}.v1`).has('cashAvailable') ? i.cashAvailable : 0, unentered: unenteredCosts(i, readConfirmed(`fsf.bid.analyzed-${d.id}.v1`), offer), redeem: (() => { // Your own price, else the walk-away price (as Fix and sell shows it; not the opening bid).
        // None when the walk-away price is below the opening bid (no bid there can be placed; My deals says so instead).
        const below = at?.source === 'listed' && r.maxBid < at.price;
        const price = at?.source === 'yours' ? at.price : r.noBidWorks || below ? 0 : r.maxBid;
        // Who redeems, as Fix and sell names it (null: your what-if on a sale with no right of redemption).
        const who = redemptionWho(d, i); const typedNone = (() => { const t = readConfirmed(`fsf.bid.analyzed-${d.id}.v1`); return t.has('redemptionMonths') || t.has(`rulePick_${d.state}_${d.kind}_custom`); })(); const shortest = who === 'the owner' && redemptionRule(d, i) === 'custom' && shorterThanLaw(i.redemptionMonths, shortestRedemptionMonths(d)) && (Math.round(i.redemptionMonths * 10) > 0 || typedNone) ? shortestRedemptionMonths(d) : 0; const o = !offer && price > 0 && Math.round(i.redemptionMonths * 10) > 0 ? redemptionOutcome(i, price) : null; if (!o) return !offer && (Math.round(i.redemptionMonths * 10) > 0 || shortest > 0) ? { months: Math.round(i.redemptionMonths * 10) / 10, price: 0, repaid: 0, spent: 0, net: 0, who, source: 'walk' as const, shortest } : null; return { months: Math.round(i.redemptionMonths * 10) / 10, price, ...o, who, source: at?.source === 'yours' ? 'yours' as const : 'walk' as const, shortest }; })() };
      }
    }
  } else if (d.plan === 'commercial' && own) {
    const raw = read(`fsf.calc.commercial.${d.id}${offer ? '-offer' : ''}.v1`);
    if (raw) {
      const v = sanitizeNumbers(raw, COMMERCIAL_DEFAULTS) as CommercialInputs;
      if (v.monthlyRent > 0) {
        const rCap = commercialMaxBid(v, offer);
        const unc = commercialMaxBid({ ...v, cashAvailable: 0 }, offer);
        // Won or bought, the price is fixed: the most this plan could have paid is the deal's own, leaving your cash aside
        // (as Commercial income shows it then), so no tiny cash-capped figure sits beside your price.
        const uncapAfter = !!pricePhase(d) && pricePhase(d) !== 'agreed' && rCap.limitedBy === 'cash' && !rCap.noBidWorks && !unc.noBidWorks && Number.isFinite(unc.maxBid) && !noRealisticPrice(rCap, unc, v.value);
        const r = uncapAfter ? unc : rCap;
        // No price meets the target return with these numbers: that's a result too, not a missing one.
        if (r.noBidWorks) commercial = { maxBid: 0, noi: r.noi, capPct: v.targetCapPct, cashLeft: 0, allIn: 0, refi: false, none: true, noTarget: false, overCap: false, limitedBy: r.limitedBy, capOnCost: null, stress: [] };
        // No target return (and no loan or cash limit): nothing caps the price yet, so there's no walk-away price.
        // With a target entered, an endless price means the search hit its $1 billion ceiling instead (overCap).
        else if (!Number.isFinite(r.maxBid)) commercial = { maxBid: 0, noi: r.noi, capPct: v.targetCapPct, cashLeft: 0, allIn: 0, refi: false, none: false, noTarget: true, overCap: r.overCap, limitedBy: r.limitedBy, capOnCost: null, stress: [] };
        else {
          // The downside: the same deal with rent 10% lower (null: no price meets the target then; left out when
          // nothing caps the price).
          const low = commercialMaxBid({ ...v, monthlyRent: v.monthlyRent * 0.9, ...(uncapAfter ? { cashAvailable: 0 } : {}) }, offer);
          const stress = low.noBidWorks ? [{ label: 'Rent 10% lower', maxBid: null }] : Number.isFinite(low.maxBid) ? [{ label: 'Rent 10% lower', maxBid: low.maxBid, limitedBy: low.limitedBy, capOnCost: low.capOnCost }] : [];
          commercial = { maxBid: r.maxBid, noi: r.noi, capPct: v.targetCapPct, cashLeft: r.cashLeft, allIn: r.allIn, refi: !offer && r.debtService > 0, none: false, noTarget: false, overCap: false, limitedBy: r.limitedBy, capOnCost: r.capOnCost, stress };
        }
        if (commercial) {
          commercial.cashLimit = v.cashAvailable > 0 ? v.cashAvailable : 0;
          commercial.minDscr = v.minDscr;
          commercial.dscrTyped = readConfirmed(`fsf.calc.commercial.${d.id}${offer ? '-offer' : ''}.v1`).has('minDscr');
          commercial.capTyped = readConfirmed(`fsf.calc.commercial.${d.id}${offer ? '-offer' : ''}.v1`).has('targetCapPct');
          commercial.value = v.value > 0 ? v.value : 0;
          // Only the cash entered is short (Commercial income says "No realistic price fits your cash").
          commercial.noRealistic = noRealisticPrice(rCap, unc, v.value);
          commercial.weakSupported = cashAndPropertyWeak(rCap, unc, v.value) ? unc.maxBid : 0;
          commercial.uncapped = !unc.noBidWorks && Number.isFinite(unc.maxBid) ? unc.maxBid : 0;
          commercial.loanTooBig = !!r.loanTooBig;
          commercial.hasLoan = v.loanPct > 0 && (offer || v.value > 0);
          commercial.saleDay = r.noBidWorks || !Number.isFinite(r.cashAtAuction) ? 0 : r.cashAtAuction;
          commercial.cashTyped = readConfirmed(`fsf.calc.commercial.${d.id}${offer ? '-offer' : ''}.v1`).has('cashAvailable');
        }
        if (commercial && v.atPrice > 0) {
          const a = commercialAtPrice(v, v.atPrice, offer);
          commercial.at = a;
          commercial.atSaleDay = Math.round(v.atPrice * (1 + (offer ? 0 : Math.max(0, v.buyerPremiumPct || 0)) / 100));
          commercial.atNeed = !offer && a.loan > 0 ? a.allIn : a.cashIn;
        }
      }
    }
  }
  // A lien certificate: its yield at the wait you entered, then paid later, from the Lien certificate calculator.
  let lien: { overCap: boolean; price: number; fees: number; months: number; yearly: number | null; profit: number; later: { months: number; yearly: number | null; profit: number } | null; /** Washoe doesn't prorate its 1% a month, and these months include a part month. */ partMonth?: boolean } | null = null;
  if (d.plan === 'lien' && own) {
    const raw = read(lienKey(d)) as Partial<LienInputs> | null;
    if (raw && typeof raw === 'object' && typeof raw.price === 'number' && raw.price > 0) {
      const v = sanitizeNumbers(raw, LIEN_DEFAULTS) as LienInputs;
      const y = lienYield(v);
      // The longest wait worth showing: the end of the owner's time to pay off (Nevada SID: up to 2 years with a
      // building), or Arizona's 3 years before a holder can go to court. Past that you're enforcing, not waiting.
      const laterMonths = d.state === 'NV' ? 24 : 36;
      const l = laterMonths > v.monthsToRedeem ? lienYield({ ...v, monthsToRedeem: laterMonths }) : null;
      lien = { overCap: v.ratePctMonth > (d.state === 'AZ' ? 16 / 12 : 1) + 0.001, price: v.price, fees: v.fees, months: v.monthsToRedeem, yearly: y.yearlyYield, profit: y.profit, later: l ? { months: laterMonths, yearly: l.yearlyYield, profit: l.profit } : null, partMonth: d.state === 'NV' && d.county === 'Washoe' && !Number.isInteger(Math.round(v.monthsToRedeem * 100) / 100) };
    }
  }
  return { rent, bid, commercial, lien };
}

/**
 * The repair and holding budget saved in Fix and sell for a flip, to compare with what you actually pay once you own it
 * (null when it isn't a flip or no repairs or holding costs are saved).
 */
export function flipBudget(d: Deal): { repairs: number; monthly: number; months: number; holding: number; financing: number; price: number; source: 'yours' | 'listed' | null; total: number } | null {
  if (d.plan !== 'flip') return null;
  const raw = read(`fsf.bid.analyzed-${d.id}.v1`);
  if (!raw || typeof raw !== 'object') return null;
  const saved: BidInputs = sanitizeInputs(raw, BLANK_INPUTS);
  const i = isOffer(d) ? offerInputs(saved) : saved;
  // Repairs (with the contingency) and holding don't depend on the price. Loan interest and points do: they're figured
  // at your own saved price (your offer or bid, or else the asking price or opening bid), since you'll pay them each
  // month along with everything else you record.
  const proposed = proposedPriceOf(i);
  const price = proposed?.price ?? 0;
  const c = costsAtBid(i, price);
  if (c.repairs <= 0 && c.holding <= 0 && c.financing <= 0) return null;
  const months = totalMonths(i);
  return { repairs: c.repairs, monthly: months > 0 ? c.holding / months : 0, months, holding: c.holding, financing: c.financing, price, source: proposed?.source ?? null, total: c.repairs + c.holding + c.financing };
}

/**
 * The flip budget in one line for the owned tracker. With no price saved, the loan cost covers the repairs only, so it
 * says so; otherwise it names the price it was figured at (your offer or bid, or the asking price or opening bid).
 */
/**
 * A sold flip in plain words: the sale against the resale value planned, and a rough profit before income tax (the sale,
 * less the price you entered, the costs to buy, what you recorded paying each month and the selling costs), against the
 * profit Fix and sell planned at that price.
 */
/** The price paid (or to pay) is typed in Analyze: Fix and flip's "Check a bid", or Buy and hold's "Your bid". */
export function bidTyped(d: Deal): boolean {
  if (d.plan === 'flip') { const raw = read(`fsf.bid.analyzed-${d.id}.v1`); if (!raw || typeof raw !== 'object') return false; const i = sanitizeInputs(raw, BLANK_INPUTS); return proposedPriceOf(isOffer(d) ? offerInputs(i) : i)?.source === 'yours'; }
  if (d.plan === 'rent') return readConfirmed(`fsf.calc.rent.${d.id}${isOffer(d) ? '-offer' : ''}.v1`).has('atPrice');
  return false;
}

/** Finished months between the purchase and the sale month with no costs recorded, in words ('' when none). */
const unrecordedBeforeSale = (o: ReturnType<typeof loadOwned>[string] | undefined, soldOn: string) => {
  if (!o) return '';
  const out: string[] = []; const end = soldOn.slice(0, 7);
  const thisMo = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  for (let [y, m] = firstFullMonth(o), i = 0; i < 600; i++) { const k = `${y}-${String(m).padStart(2, '0')}`; if (k >= end || k >= thisMo) break; if (!o.months.some((x) => x.month === k)) out.push(k); m += 1; if (m > 12) { m = 1; y += 1; } }
  if (!out.length) return '';
  const mo = (k: string) => new Date(`${k}-15T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const next = (k: string) => { const [y, m] = k.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
  const runOn = out.every((g, i) => i === 0 || next(out[i - 1]) === g);
  const words = out.length === 1 ? `${mo(out[0])} has` : runOn ? `${out.length} months (${mo(out[0])} to ${mo(out[out.length - 1])}) have` : `${out.map(mo).join(', ')} have`;
  return ` ${words} no costs recorded: to count them, press “Undo the sale” below, add those months, then mark it sold again.`;
};
export function flipSaleLine(d: Deal): string | null {
  const sold = loadOwned()[d.id]?.sold;
  if (d.plan !== 'flip' || !sold) return null;
  const head = `Sold on ${prettyDay(sold.on)} for ${money(sold.price)}`;
  const gapsNote = unrecordedBeforeSale(loadOwned()[d.id], sold.on);
  const raw = read(`fsf.bid.analyzed-${d.id}.v1`);
  if (!raw || typeof raw !== 'object') return `${head}. Save its Fix and flip numbers in Analyze, with the price you paid in “Check ${isOffer(d) ? 'an offer' : 'a bid'}”, to see your rough profit; keep the closing statement for your taxes.${gapsNote}`;
  const saved: BidInputs = sanitizeInputs(raw, BLANK_INPUTS);
  const i = isOffer(d) ? offerInputs(saved) : saved;
  const proposed = proposedPriceOf(i);
  const planned = i.exitValue > 0 ? ` (you planned a ${money(i.exitValue)} resale)` : '';
  if (!proposed || proposed.source !== 'yours') return i.exitValue > 0 ? `${head}${planned}. Enter the price you paid in “Check ${isOffer(d) ? 'an offer' : 'a bid'}” under Fix and flip in Analyze to see your rough profit; keep the closing statement for your taxes.${gapsNote}` : `${head}${planned}. In Analyze, under Fix and flip, enter the resale value and costs, then the price you paid in “Check ${isOffer(d) ? 'an offer' : 'a bid'}”, to see your rough profit; keep the closing statement for your taxes.${gapsNote}`;
  const c = costsAtBid(i, proposed.price);
  const buy = c.premium + c.transferTax + c.survivingLiens + c.titleLegal + c.possession;
  const o = loadOwned()[d.id];
  const recorded = !!o && o.months.length > 0;
  // No months recorded: count the planned repairs, holding and loan costs, so it compares with the plan.
  // (Months recorded after the sale month don't belong to this sale: they're left out and named.)
  const monthsAfterSale = recorded ? o!.months.filter((m) => m.month > sold.on.slice(0, 7)) : [];
  // (What you paid, as the tracker shows it; any rent recorded comes back off the profit separately.)
  const paid = recorded ? o!.months.filter((m) => m.month <= sold.on.slice(0, 7)).reduce((t, m) => t + m.costs, 0) : c.repairs + c.holding + c.financing;
  const rentBack = recorded ? o!.months.filter((m) => m.month <= sold.on.slice(0, 7)).reduce((t, m) => t + m.rent, 0) : 0;
  const selling = (sold.price * (i.sellingCostPct || 0)) / 100;
  const profit = sold.price - proposed.price - buy - paid - selling + rentBack;
  const plan = c.total > 0 ? ` You planned about ${money(i.exitValue - c.total)} at your ${money(proposed.price)} ${isOffer(d) ? 'price' : 'bid'} and ${money(i.exitValue)} resale.` : '';
  const budget = c.repairs + c.holding + c.financing;
  // Finished months between the purchase and the sale month with nothing recorded.
  const gaps = (() => {
    if (!o) return [] as string[];
    const out: string[] = [];
    const end = sold.on.slice(0, 7);
    for (let [y, m] = firstFullMonth(o), i = 0; i < 600; i++) {
      const k = `${y}-${String(m).padStart(2, '0')}`;
      // (The sale month is named on its own below.)
      if (k >= end || k >= `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`) break;
      if (!o.months.some((x) => x.month === k)) out.push(k);
      m += 1; if (m > 12) { m = 1; y += 1; }
    }
    return out;
  })();
  const mo = (k: string) => new Date(`${k}-15T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const next = (k: string) => { const [y, m] = k.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
  const runOn = gaps.every((g, i) => i === 0 || next(gaps[i - 1]) === g);
  const gapWords = gaps.length === 1 ? mo(gaps[0]) : runOn ? `${mo(gaps[0])}–${mo(gaps[gaps.length - 1])} (${gaps.length} months)` : gaps.length <= 4 ? gaps.map(mo).join(', ') : `${gaps.length} months between ${mo(gaps[0])} and ${mo(gaps[gaps.length - 1])}`;
  // The sale month (through the sale day), and the days of a purchase month that started after the 1st.
  const thisMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const saleGap = o && !o.months.some((x) => x.month === sold.on.slice(0, 7)) ? sold.on.slice(0, 7) : '';
  const saleWords = saleGap ? `${mo(saleGap)} (the sale month, through ${prettyDay(sold.on)})` : '';
  const n = gaps.length + (saleGap ? 1 : 0);
  const bought = o?.boughtOn ?? '';
  const partNote = recorded && bought && Number(bought.slice(8, 10)) > 1 && bought.slice(0, 7) < sold.on.slice(0, 7) && !o!.months.some((x) => x.month === bought.slice(0, 7)) && !gaps.includes(next(bought.slice(0, 7))) ? ` Costs from ${prettyDay(bought)} to the end of that month count only if you included them in ${mo(next(bought.slice(0, 7)))}.` : '';
  const gapNote = recorded && n ? ` No costs are recorded for ${[gaps.length ? gapWords : '', saleWords].filter(Boolean).join(' or ')}, so this leaves ${n === 1 ? 'it' : 'them'} out. To add ${n === 1 ? 'it' : 'them'}, undo the sale, record the ${n === 1 ? 'month' : 'months'}${saleGap && saleGap >= thisMonth ? ' (the sale month once it ends)' : ''}, then record the sale again.` : '';
  const low = recorded && budget > 0 && paid < budget / 2 ? ` You recorded ${money(paid)} of your ${money(budget)} repairs, holding and loan budget: if you paid more, add those months for a truer figure.` : '';
  const afterNote = monthsAfterSale.length ? ` ${monthsAfterSale.map((m) => mo(m.month)).join(', ')} ${monthsAfterSale.length === 1 ? 'is' : 'are'} recorded after the sale month, so ${monthsAfterSale.length === 1 ? 'it’s' : 'they’re'} left out: check the sale date.` : '';
  const lowOrGaps = (gapNote || low) + partNote + afterNote;
  return `${head}${planned}. Rough profit before income tax: about ${money(profit)} (the sale, less your ${money(proposed.price)} ${isOffer(d) ? 'price' : 'bid'}, about ${money(buy)} to buy it, ${recorded ? `the ${money(paid)} you recorded paying${rentBack > 0 ? ` (less ${money(rentBack)} of rent you recorded)` : ''}` : `your planned repairs, holding and loan costs, about ${money(paid)} (no months recorded: add them for a truer figure)`}, and selling costs at ${i.sellingCostPct || 0}%, about ${money(selling)}).${plan} Your closing statement and your tax advisor have the exact figures.` + lowOrGaps;
}

export function flipBudgetLine(d: Deal): string | null {
  const b = flipBudget(d);
  if (!b) return null;
  const offer = isOffer(d);
  const at = b.source === 'yours' ? `at your ${money(b.price)} ${offer ? 'offer' : 'bid'}` : `at the ${money(b.price)} ${offer ? 'asking price' : 'opening bid'}`;
  const loan = b.financing > 0
    ? b.price > 0
      ? `, loan interest and points about ${money(b.financing)} ${at}`
      : `, loan interest and points on the repairs only (about ${money(b.financing)}); enter your price in Fix and flip to include the purchase loan`
    : '';
  return `Your budget: repairs with contingency ${money(b.repairs)}, holding ${money(b.monthly)} a month for ${b.months} ${b.months === 1 ? 'month' : 'months'} (about ${money(b.holding)})${loan}: ${money(b.total)} in all.`;
}

/** Whether the deal's calculator has numbers to show: a commercial deal without a target return has no price yet. */
export function hasSavedNumbers(n: ReturnType<typeof savedNumbers>): boolean {
  return !!(n.rent || n.bid || n.lien || (n.commercial && !n.commercial.noTarget));
}

const UNCONFIRMED_PLACE = 'Its location isn’t confirmed in Analyze: costs that follow the state and county (transfer tax, insurance, property tax) update once you confirm it there.';

const REPAIRS_NEEDED = (strategy: string) => `Enter the repairs in ${strategy} (type 0 if there truly are none). Until then this deal’s walk-away price doesn’t count them, so it isn’t shown here.`;

const commercialNoTarget = (strategy: string, overCap = false) => overCap
  ? `The price is over $1 billion with the rent and costs you entered in ${strategy}: check them for a typo.`
  : `No target return entered in ${strategy}: enter the cap rate you require to get a walk-away price.`;

type CommercialLimit = 'return' | 'cash' | 'dscr';
const pct1 = (x: number | null | undefined, target = 0) => (x === null || x === undefined ? null : `${capText(x, target)}%`);
/** The commercial walk-away price, worded by what sets it: your target return, your cash, or the lender's coverage. */
/** The calculator's own words for the cash limit: "put in" for a listed property (down payment, closing costs and repairs), "bring" at an auction. */
const cashLimit = (offer: boolean) => (offer ? 'the cash you can put in' : 'the cash you can bring');
function commercialPriceText(capPct: number, maxBid: number, limitedBy: CommercialLimit | undefined, capOnCost: number | null | undefined, offer: boolean, lower = false, noRealistic = false, capTyped = true, dscrTyped = true): string {
  const roc = pct1(capOnCost, capPct);
  // Under a tenth of the value: the cash goes to the costs, leaving almost nothing for the price (as the calculator says).
  if (noRealistic) return `${lower ? 'walk-away price' : 'Walk-away price'}, set by ${cashLimit(offer)}: ${money(maxBid)}, far below what the deal itself supports, so no realistic ${offer ? 'offer' : 'bid'} fits this cash`;
  if (limitedBy === 'cash') return `${lower ? 'walk-away price' : 'Walk-away price'}, set by ${cashLimit(offer)}: ${money(maxBid)}${roc ? ` (return on cost at that price: ${roc})` : ''}`;
  if (limitedBy === 'dscr') return `${lower ? 'walk-away price' : 'Walk-away price'}, set by ${dscrTyped ? 'your' : 'our example'} minimum income coverage (DSCR): ${money(maxBid)}${roc ? ` (return on cost at that price: ${roc})` : ''}`;
  return lower ? `highest price ${money(maxBid)}` : `Highest price for ${capTyped ? `${/^(8|11|18)(\.|$)|^8/.test(String(capPct)) ? 'an' : 'a'}` : 'our example'} ${capPct}% return on cost: ${money(maxBid)}`;
}

export type SectionStatus = 'done' | 'started' | 'missing';
export interface PacketSection {
  key: string;
  title: string;
  status: SectionStatus;
  lines: string[];
  /** What "done" means for this part, when it isn't proof: numbers are calculated from your inputs, not verified. */
  doneLabel?: string;
  /** Where to fill it in, when it's not on the packet page itself. */
  fix?: { label: string; href: string };
  /** Key dates: a date still needs an answer or a value, so the stage's review tick can't finish the part yet. */
  hold?: boolean;
}

// Counted from the deal state's calendar day (the chosen state's, or the reader's own, when no deal is given).
const daysFrom = (iso: string, today: string) => Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);

/** The next date on the deal's calendar that hasn't passed. */
export function nextDate(p: PacketData, now = new Date(), d?: { state?: Deal['state'] }): (PacketDate & { days: number }) | null {
  const today = d ? dayOf(d, now) : readerDay(now);
  const up = p.dates.filter((x) => x.when && !x.resolved).map((x) => ({ ...x, days: daysFrom(x.when, today) }));
  up.sort((a, b) => a.days - b.days);
  return up[0] ?? null;
}

/** Every section of the packet, each with what's in it and whether it's done. */
/** After the purchase, the next action still sends the reader to Key dates (a blank window row, the SID question,
 *  a passed date): the part isn't complete yet. A plain future-date reminder doesn't count. */
export const keyDatesAsked = (d: Deal) => { if (!['closed', 'owned'].includes(stageOf(d))) return false; const t = dealNextTask(d); return !t.done && /\/dates$/.test(t.href) && t.key !== 'redemption-wait' && /* (X1k: the attorney follow-up asks nothing of Key dates' undated rows) */ t.key !== 'rescind-follow' && !(t.key === 'window' && /^Confirm the challenge window’s end/.test(t.label)) && (t.key !== 'date' || (t.days ?? 0) < 0); };
export function packetSections(d: Deal, p: PacketData = loadPacket(`analyzed:${d.id}`), now = new Date()): PacketSection[] {
  const kind = SALE_KINDS.find((k) => k.key === d.kind);
  const offer = isOffer(d);
  const box: BuyBox = cleanBuyBox(read('deedowl.buybox.v1') ?? EMPTY_BUY_BOX);
  const profile = investorProfile();
  const goal = cleanGoal(read(GOAL_KEY));
  const log = loadLog(`analyzed:${d.id}`);
  const { rent, bid, commercial, lien } = savedNumbers(d);
  // An untouched profit target is our starting example, not the reader's goal: say so wherever it's the yardstick.
  const targetW = bid?.noTarget ? 'break-even (no profit target set yet)' : bid && !bid.targetTyped ? 'our example profit target' : 'your profit target';
  const goalW = targetW === 'your profit target' ? 'your goal' : targetW;
  const out: PacketSection[] = [];

  // 1. Your plan and buy box
  const boxLines = [
    `Goal: ${goal || 'not written yet'}`,
    `Investable cash: ${profile.investable > 0 ? money(profile.investable) : 'not worked out yet'}`,
    box.priceMax || box.types.length || box.cashMax || box.strategy ? `Buy box: ${[box.strategy ? box.strategy.charAt(0).toLowerCase() + box.strategy.slice(1) : '', box.types.join(', '), box.priceMax ? `up to ${money(box.priceMax)}${box.strategy === LIEN_STRATEGY ? ' for one certificate' : ''}` : '', box.cashMax ? `${money(box.cashMax)} of cash at most${profile.investable > 0 && box.cashMax > profile.investable ? ` (more than the ${money(profile.investable)} of investable cash you have now: update your buy box if it no longer fits)` : ''}` : '', box.minCashFlow && box.strategy !== 'Fix and flip' && box.strategy !== LIEN_STRATEGY ? `at least ${money(box.minCashFlow)} a month` : ''].filter(Boolean).join('; ')}` : 'Buy box: not set up yet',
    p.fit ? `This property: ${FIT_LABEL[p.fit]}${p.fitWhy ? `, because ${p.fitWhy}` : ''}` : 'This property: not judged against your buy box yet',
  ];
  out.push({ key: 'plan', title: 'Your plan and buy box', status: p.fit && p.fitWhy && goal ? 'done' : p.fit || goal || box.priceMax || box.cashMax || box.strategy || box.types.length ? 'started' : 'missing', lines: boxLines, fix: !goal || !(box.priceMax || box.cashMax) ? { label: 'Goal, cash and buy box in My plan', href: '#/toolkit' } : undefined });

  // 2. The property
  const sale = log.rows.sale;
  out.push({
    key: 'property',
    title: 'The property and the sale',
    status: sale?.done && sale.finding ? 'done' : sale?.done || sale?.finding ? 'started' : 'missing',
    lines: [`${d.name}`, `${kind ? kindLabel(kind, d.state) : d.kind} · ${countyName(d.county)}, ${d.state}`, sale?.finding ? `Verified: ${sale.finding}${sale.source ? ` (source: ${sale.source}${sale.checked ? `, ${prettyDay(sale.checked)}` : ''})` : ''}` : sale?.done ? `Reviewed (no finding written yet): add what the ${isOffer(d) ? 'listing' : 'notice'} says in its evidence log.` : 'Not verified yet: the parcel, who is selling and what exactly is sold, from the official notice or listing.'],
  });

  // 3. Key dates
  const early = ['researching', 'offer'].includes(stageOf(d));
  // A redemption end worked out from the sale day, while its row is blank (and nothing has settled it).
  const workedEnd = (stageOf(d) === 'closed' || (stageOf(d) === 'owned' && !!beforeDeed(d)) || (stageOf(d) === 'contract' && certificateFirst(d) && p.dates.some((x) => sameDate(x, 'Payment deadline') && !!x.resolved))) && !p.dates.some((x) => sameDate(x, 'Redemption period ends') && (x.when || x.resolved)) && !p.dates.some((x) => (sameDate(x, DEED_AFTER_WAIT) || sameDate(x, 'Redemption money collected')) && (x.resolved || sameDate(x, 'Redemption money collected'))) ? redemptionEndFrom(d, p) : '';
  // (calows17, CL25-7: a certificate of sale marked settles the notice-of-sale question where the steps say so, on a sold deal.)
  const certSettled = caCourtAsking(d) && caCourtCertIn(d) && !!loadOwned()[d.id]?.sold && !caCourtAsksNow(d.id);
  // (calows17, C25-F1: a "debt paid" pick's 3-month end has passed, while the debt-paid question is open and a year hasn't.)
  const pickBetween = workedEnd ? caPickBetween(d) : undefined;
  // (calows18, T26-F2 and CL26-5: any "debt paid" pick whose 3-month end passed while its 1-year end hasn't: both ends, shortly.)
  const pickWin = workedEnd ? caPickWindow(d) : undefined;
  // (calows19, T27-F4 and CL27-3: the same pick on a sold "Yes" deal before its 3-month end, or once both ends passed: both ends too.)
  const pickBoth = workedEnd && !pickWin ? caPickAhead(d) ?? caPickPast(d) : undefined;
  // (calows18, CL26-3: a sold deal marked "Yes" with its certificate of sale marked keeps the certificate's words, as its step does.)
  const certYes = !!workedEnd && d.state === 'CA' && d.kind === 'court' && !!loadOwned()[d.id]?.sold && caCourtAnswer(d.id) === 'yes' && caCourtCertIn(d);
  const pk0: PacketData = workedEnd ? { ...p, dates: [...p.dates.filter((x) => !(sameDate(x, 'Redemption period ends') && !x.when)), { when: workedEnd, what: pickWin ? caPickRowName(d, pickWin, certSettled || certYes) : pickBoth ? caPickRowName(d, pickBoth, certSettled || certYes) : certYes ? 'Redemption period ends (worked out from the sale day; your certificate of sale states the period: confirm it)' : caCourtUnconfirmed(d) ? (certSettled ? 'Redemption period ends (worked out from the sale day; your certificate of sale states the period: confirm it)' : 'Redemption period ends (worked out from the sale day, if the notice of sale says the sale is subject to redemption; confirm it)') : pickBetween ? `Redemption period ends (3 months after the sale, from your “debt paid” pick earlier, in Fix and sell; if the sale didn’t pay off the judgment, it ends ${prettyDay(pickBetween.year)}: confirm it)` : 'Redemption period ends (worked out from the sale day; confirm it)', who: '' }] } : p;
  // FLOW-1: a Nevada tax sale's SID payoff deadline, worked out from the sale day, until it's dated or the Treasurer says there's no affidavit.
  // (Not once the Treasurer’s deed is ticked as recorded: it isn’t issued while an SID payoff is owed, NRS 361.595(6).)
  const sidWorked = d.state === 'NV' && d.kind === 'taxSale' && ['contract', 'closed', 'owned'].includes(stageOf(d)) && !p.dates.some((x) => (!!x.resolved && (x.when ? x.when <= nvNow(now).day : !(sidDeadline(p) && sidDeadline(p) >= nvNow(now).day)) && ['Treasurer’s deed recorded', 'Deed recorded', 'Deed or certificate recorded'].some((r) => sameDate(x, r))) || (sameDate(x, 'SID certificate payoff') && (x.when || x.resolved)) || sameDate(x, 'Treasurer confirmed no SID affidavit') || sameDate(x, 'The sale is void') || sameDate(x, 'Treasurer confirmed the sale stands')) ? sidDeadline(p) : '';
  // FLOW-14: a Nevada trustee sale's challenge window, 30 days after the deed was recorded, until its row is dated.
  const deedOn = d.state === 'NV' && d.kind === 'trustee' && (stageOf(d) === 'closed' || (stageOf(d) === 'owned' && !loadOwned()[d.id]?.sold)) && !p.dates.some((x) => sameDate(x, 'Challenge window ends') && (x.when || x.resolved)) ? deedRecordedOn(p, true, now) ?? '' : '';
  const winWorked = deedOn ? (() => { const t = new Date(`${deedOn}T12:00:00`); t.setDate(t.getDate() + 30); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; })() : '';
  const localDayOf = (t: Date) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  // (Nevada dates count in Nevada's day, wherever the reader is: the same day the steps use.)
  const todayHere = dayOf(d, now);
  // (calows18, T26-F3: a sold California court deal whose step asks for its deed: that row's name, while the step leads.)
  const soldDeedAsk = ((t) => (t && (t.key === 'ca-court-sold-no' || t.key === 'ca-court-sold-deed') ? t.tick?.row ?? '' : ''))(d.state === 'CA' && d.kind === 'court' && stageOf(d) === 'owned' && !!loadOwned()[d.id]?.sold ? dealNextTask(d, p, now) : undefined);
  // UX-3: and, while it's ahead, the 90-day limit for anyone not properly notified (NRS 107.080(6)).
  const winEndAt = winWorked || p.dates.find((x) => sameDate(x, 'Challenge window ends') && x.when && !x.resolved)?.when || '';
  const s90w = d.state === 'NV' && d.kind === 'trustee' && (stageOf(d) === 'closed' || (stageOf(d) === 'owned' && !loadOwned()[d.id]?.sold)) && winEndAt && !p.dates.some((x) => sameDate(x, 'Challenge window ends') && x.resolved) && sale90(p) > winEndAt && sale90(p) >= todayHere && !p.dates.some((x) => sameDate(x, 'Challenge window ends') && x.when === sale90(p)) ? sale90(p) : '';
  // FLOW-12: a Nevada SID lien: the owner can redeem 120 days after the certificate (the sale day; 2 years with a building), NRS 271.595(1).
  const lienSale = d.state === 'NV' && d.kind === 'lien' && ['closed', 'owned'].includes(stageOf(d)) && !p.dates.some((x) => sameDate(x, 'Earliest you may act (unpaid lien)') && (x.when || x.resolved)) && !p.dates.some((x) => sameDate(x, 'Redemption money collected')) ? p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when ?? '' : '';
  const lienEnd = lienSale ? (() => { const t = new Date(`${lienSale}T12:00:00`); t.setDate(t.getDate() + 120); return localDayOf(t); })() : '';
  const pk1a: PacketData = s90w ? { ...pk0, dates: [...pk0.dates, { when: s90w, what: '90-day limit for anyone not properly notified ends (90 days after the sale, NRS 107.080(6); confirm it with your title company)', who: '' }] } : pk0;
  const pk1: PacketData = pk1a;
  const pk: PacketData = withCaWindows(d, withEffectiveWindows(d, sidWorked || winWorked ? { ...pk1, dates: [...pk1.dates.filter((x) => !(sidWorked && sameDate(x, 'SID certificate payoff') && !x.when) && !(winWorked && sameDate(x, 'Challenge window ends') && !x.when)), ...(sidWorked ? [{ when: sidWorked, what: 'SID certificate payoff deadline, if there’s an SID affidavit (worked out from the sale day; confirm it with the Treasurer)', who: '' }] : []), ...(winWorked ? [{ when: winWorked, what: 'Challenge window ends (worked out from the deed’s recording; confirm it with your title company)', who: '' }] : [])] } : pk1), stageOf(d));
  // An offer's closing marked handled: the deal is ready to be marked closed.
  const closingDone = stageOf(d) === 'contract' && isOffer(d) && p.dates.some((x) => sameEvent(x, 'Closing') && !!x.resolved && (!x.when || x.when <= todayHere));
  // FLOW-4: before you win, a sale day that has passed asks "did you win?" (no countdown to the rows after the sale).
  const saleDone = early && !isOffer(d) && saleOverFor(d, p, now);
  const nd0 = nvPayDays(d, stageOf(d) === 'passed' || finishedDeal(d) || (closingDone && /* (X1i; X1j: California's TDS too) */ !cancelLeadRow(d, p, now, stageOf(d))) || saleDone ? null : /* (X1i, CLX8-1: Arizona's running cancel-by day leads, as in Your next action) */ azCancelFirst(sidFirst(contingencyFirst(officialFirst(siteSidFirst(remindable(capSid(sidFutureOpen(withEffectiveEnd(d, pk), dayOf(d, now)), d), now, early, [...behindStage(d, stageOf(d)), ...notYet(d, stageOf(d), pk, now), TITLE_REVIEWED, INSURED_ROW, WALKTHROUGH_ROW, SID_AFFIDAVIT_SENT, /* (California trustee sale: the 2924m windows are the Next line only while their step leads, a paid win; unpaid, the payment comes first; after the win, never) */ ...(ca2924m(d) && !(stageOf(d) === 'contract' && paidIn(p, d)) ? [CA_INTENT_ROW, CA_BID_ROW] : []), /* (a California court sale's notice-of-sale answer rows: never the Next line) */ ...(d.state === 'CA' && d.kind === 'court' ? CA_COURT_ANSWER_ROWS : []), /* (calows13, T21-F1: a California court sale settled as no redemption: a kept, dated "Redemption period ends" row is never the Next line, as in Your next action) */ ...(d.state === 'CA' && d.kind === 'court' && !caRedemption(d) ? ['Redemption period ends'] : []), /* (X1g, CLX6-1: a Texas deed-first sale's typed end that has passed: its own Next line below, as Your next action) */ ...(['closed', 'owned'].includes(stageOf(d)) && (txTypedPast(d, p, now) || /* (X1h, CLX7-3) */ txTypedAhead(d, p, now)) ? ['Redemption period ends'] : []), /* (X1g, TX6-F1: an open "didn't arrive" note while the TDS row is open again with a date: the TDS row leads) */ ...(caTdsOpenAgain(p) ? [CA_TDS_MISSING_ROW] : [])], dayOf(d, now)), d, pk, dayOf(d, now)), d, now), pk, now, stageOf(d), d.kind, d.state), pk, d, now), p, d, now, stageOf(d)), now, pk);
  // (X1h, CLX7-7: a Nevada trustee deal whose worked-out challenge window has passed while a dated row of its own leads
  //  Your next action, such as a reader-added "Redemption period ends": the Next line names that row, as the step does.)
  const ndNv = d.state === 'NV' && d.kind === 'trustee' && !!winWorked && !!nd0 && nd0.days < 0 && sameDate(nd0, 'Challenge window ends') && !p.dates.some((x) => sameDate(x, 'Challenge window ends') && !!x.when) ? ((t) => (t.key === 'date' && t.tick && !sameDate(t.tick.row, 'Challenge window ends') ? nextDate({ ...pk, dates: pk.dates.filter((x) => !x.own && sameDate(x, t.tick!.row)) }, now, d) : null))(dealNextTask(d, p, now)) : null;
  // (A redeemed deal: collecting the payoff comes before a date the reader added, as in Your next action.)
  const nd = ndNv ? ndNv : nd0 && !officialRow(d, nd0) && ((certificateFirst(d) && redeemedIn(pk)) || redeemingNow(d)) ? null : nd0;
  // Rows the stage has put behind you read "passed", not "open" (the sale day once won; the offer once accepted).
  const behind = behindStage(d, stageOf(d));
  // (At a win, a row dated after today isn't "passed"; after the closing it's "not needed now".)
  const pastRow = (x: { what: string; when: string }) => !['researching', 'offer'].includes(stageOf(d)) && !(stageOf(d) === 'contract' && x.when && x.when > todayHere) && (['Sale day', 'Bidder registration', 'Registration', 'Offer accepted', 'Acceptance', 'Contract signed'].some((n) => sameDate(x, n)) || (behind.some((n) => sameDate(x, n)) && !sameDate(x, 'Lienholder approval deadline')) || (sameDate(x, 'Approval notice received') && !!x.when && x.when <= todayHere));
  // V-7: a short sale's lienholder deadline, met by an approval on or before it.
  const approvalOn = d.kind === 'short' ? p.dates.find((x) => sameDate(x, 'Approval notice received') && x.when && x.when <= todayHere)?.when ?? '' : '';
  const lienMet = (x: { what: string; when: string }) => !!approvalOn && sameDate(x, 'Lienholder approval deadline') && (!x.when || approvalOn <= x.when);
  // UX-2: an SID payoff dated after its 20-day deadline says so on its own row.
  const sidDl = d.state === 'NV' && d.kind === 'taxSale' ? sidDeadline(p) : '';
  // UX-3: nothing is due, but the contract still has undated rows (a short sale's, once the lender approves): name them.
  // (A Nevada tax or trustee's deed: its recording date, once ticked, is what the 2-year or 30-day window counts from.)
  const taxDeedOn = d.state === 'NV' && d.kind === 'taxSale' ? p.dates.find((x) => DEED_ROWS.tax.some((r) => sameDate(x, r)) && x.when && x.resolved)?.when : undefined;
  const toAdd = stageOf(d) === 'contract' && isOffer(d) && !closingDone ? calendarRows(p, 'contract').filter((x) => !x.when && !x.resolved && x.what.trim() && !/\(if /i.test(x.what)) : stageOf(d) === 'contract' && !isOffer(d) ? p.dates.filter((x) => !x.when && !x.resolved && RECORDED_ROWS.some((r) => sameDate(x, r))) : ['closed', 'owned'].includes(stageOf(d)) && !isOffer(d) && !finishedDeal(d) ? p.dates.filter((x) => !x.when && !x.resolved && ((stageOf(d) === 'closed' && sameDate(x, DEED_AFTER_WAIT) && p.dates.some((y) => sameDate(y, 'Redemption period ends') && y.resolved)) || (sameDate(x, 'Recovery-suit window ends') && !!taxDeedOn))) : [];
  const deedMissNow = deedDateMissing(d, p);
  const recoveryAbout = taxDeedOn ? lawWindowEnd(d, { ...p, dates: [{ when: taxDeedOn, what: 'Treasurer’s deed recorded', who: '', resolved: true }] }, 'Recovery-suit window ends') : '';
  // (A Eureka sealed bid with no bid row yet: the bid deadline, the Treasurer's last open day before the sale, comes before the sale day.)
  const bidDl = sealedBid(d) && ['researching', 'offer'].includes(stageOf(d)) && !p.dates.some((x) => sameDate(x, SEALED_ROW)) && !saleOverFor(d, p, now) && !p.dates.some((x) => sameDate(x, 'Sale day') && !!x.when && x.when <= nvNow(now).day) ? sealedDay(p) : '';
  const bidPast = !!bidDl && (bidDl < nvNow(now).day || (bidDl === nvNow(now).day && nvNow(now).hour >= 16));
  // (A Eureka sale held today in Nevada: named even where the reader's own day has moved on.)
  const eurekaSaleToday = sealedBid(d) && ['researching', 'offer'].includes(stageOf(d)) && !saleOverFor(d, p, now) && p.dates.some((x) => sameDate(x, 'Sale day') && x.when === nvNow(now).day);
  const bidNext = eurekaSaleToday ? 'Next: Sale day, today in Nevada' : bidDl ? (bidPast ? `Next: the sealed bid and full payment were likely due ${prettyDay(bidDl)}, the Treasurer’s last open day before the sale*: see Your next action.` : `Next: the sealed bid and full payment, due ${prettyDay(bidDl)} (usually by 4 p.m. Nevada time, the Treasurer’s last open day before the sale; check the notice*).`) : '';
  const openAfter = early && p.dates.some((x) => x.when && !x.resolved && afterSale(x));
  const dated = pk.dates.filter((x) => x.when && !sameDate(x, 'Winning bid entered in Analyze'));
  // (A typed redemption end that isn't the effective one says what the law's end is, the date "Next" counts to.)
  const effEnd = certificateFirst(d) && !redeemedIn(pk) ? redemptionEndFor(d, pk) : '';
  const lawEnd = effEnd ? lawRedemptionEnd(d, pk) : '';
  // (calows25, CL34-3: a California HOA's end the period may still run past, through DeedOwl's next business day.)
  const hoaRuns = caHoaStillRuns(d, p, todayHere);
  // (xs1, CL35-1: and once DeedOwl's later day has passed too, the rows and Next line count from it.)
  const hoaPast = caHoaPastSafe(d, p, todayHere);
  // (X1t, T19-1: an Arizona or Utah court row typed earlier than the law's end, which the steps count from.)
  const azutTypedEarly = (when: string): boolean => (d.state === 'AZ' || d.state === 'UT') && d.kind === 'court' && !!effEnd && when < effEnd && effEnd === lawEnd;
  const endNote = (x: { what: string; when: string }) => {
    const typedWin = (sameDate(x, 'Challenge window ends') || sameDate(x, 'Recovery-suit window ends')) ? p.dates.find((y) => sameDate(y, x.what) && y.when)?.when : '';
    if (typedWin && typedWin !== x.when) return sameDate(x, 'Recovery-suit window ends') ? ` (the date you entered, ${prettyDay(typedWin)}, is earlier than the law allows: the window ends no earlier than this, 2 years from the deed’s recording; the law counts from its delivery, which comes after*)` : ` (the date you entered, ${prettyDay(typedWin)}, is earlier than the law allows: this is the law’s end, counted from the deed’s recording)`;
    if (!certificateFirst(d) || redeemedIn(pk) || !sameDate(x, 'Redemption period ends')) return '';
    if (!effEnd) return ' (the date you entered; enter the Sale day to check it against the law)';
    const can = effEnd < todayHere ? 'someone could redeem until' : 'someone can redeem until';
    // (cafix14, T14-F1: a California court sale's 3-month date: 1 year only until the reader says the sale paid the debt.)
    // (calows16, T24-F1: the notice-of-sale question still open: the law's end only as its rule, since it applies only if the sale is subject to redemption.)
    if (caCourtAsking(d) && (x.when < effEnd || (!!lawEnd && x.when > lawEnd))) return certSettled ? ` (the date you entered; the law’s end is ${CA_COURT_END_WORDS}, CCP 729.030, and your certificate of sale states which)` : ` (the date you entered; if the notice of sale says the sale is subject to redemption, the law’s end is ${CA_COURT_END_WORDS}, CCP 729.030)`;
    if (x.when < effEnd && caCourtThreeMonthNote(d, pk, x.when, effEnd)) return ` (the date you entered; ${can} ${prettyDay(effEnd)}, 1 year after the sale, unless the sale’s proceeds covered the debt with interest and costs: then 3 months, CCP 729.030)`;
    if (x.when < effEnd) return ` (the date you entered; ${can} ${prettyDay(effEnd)}, the law’s end after this sale)`;
    return lawEnd && x.when > lawEnd ? ` (the date you entered, later than the law’s end of ${prettyDay(lawEnd)})` : '';
  };
  // (A California trustee sale's 2924m window dated by DeedOwl, not by the reader: marked worked out, like the redemption row.)
  const caWorkedName = (x: { what: string; when: string; own?: boolean; resolved?: boolean }) => (ca2924m(d) && !x.own && !x.resolved && !!x.when && (sameDate(x, CA_INTENT_ROW) || sameDate(x, CA_BID_ROW)) && !p.dates.some((y) => !y.own && y.what === x.what && y.when === x.when) ? (sameDate(x, CA_BID_ROW) ? `${x.what.replace(/\s*\(45 days\)\s*$/, '')} (45 days; worked out from the sale day; confirm it with the trustee)` : `${x.what} (worked out from the sale day; confirm it with the trustee)`) : x.what);
  const undatedDone = p.dates.filter((x) => !x.when && x.resolved && x.what.trim());
  // Whether Key dates is complete with this packet (used again with the stage's review tick, to say when that tick is all that's left).
  const keyDatesDone = (pp: PacketData): boolean => !!(!(stageOf(d) === 'owned' && !!beforeDeed(d)) && !keyDatesAsked(d) && ((calendarComplete(forCalendar(d, pp, stageOf(d)), stageOf(d)) && (finishedDeal(d) || ['passed', 'closed', 'owned'].includes(stageOf(d)) || !p.dates.some((y) => y.when && !y.resolved && y.when < todayHere && !/^(offer accepted|acceptance|contract signed|sale day|(bidder )?registration|lienholder approval|approval notice)/i.test(y.what.trim())))) || (offer && ['closed', 'owned'].includes(stageOf(d)) && p.dates.some((x) => x.when) && p.dates.every((x) => x.resolved || !x.when || x.when <= todayHere)) || (stageOf(d) === 'passed' && (calendarReady(p, 'passed') || p.dates.length > 0)) || ((stageOf(d) === 'owned' || finishedDeal(d)) && p.dates.some((x) => x.when) && !p.dates.some((x) => x.when && !x.resolved) && !winWorked && !s90w)) );
  let datesWaiting = false;
  let txTypedWait = false;
  const datesLines: string[] = ((): string[] => { const ln: string[] = dated.length || undatedDone.length
      ? [...[...dated].sort((a, b) => a.when.localeCompare(b.when)).map((x) => `${prettyDay(x.when)}: ${redeemedRowShown(d, caWorkedName(x))}${endNote(x)}${x.who ? ` (${/* (calows25, CL34-6) */ redeemedWhoShown(d, x)})` : ''}${lienPayLater(d, p, x) ? ` — after the law’s payment day (before 10:00 a.m. Nevada time on ${prettyDay(nvLienDue(d, p))}, NRS 271.560${washoeOpenDay(d, nvLienDue(d, p)) !== nvLienDue(d, p) ? `; that’s a weekend day or Nevada holiday, so the steps use ${prettyDay(washoeOpenDay(d, nvLienDue(d, p)))}, the first day after it the Treasurer’s office is likely open*` : ''}); count on it only if the notice of sale, or the treasurer that held the sale in writing, sets it*` : irsPayLater(d, p, x) ? ` — more than 1 month after the sale; an IRS sale can defer part of the price for no more than 1 month (26 U.S.C. 6335(e)): pay by the notice of sale’s date, and no later than ${prettyDay(irsMonthEnd(p))}` : irsPaidLate(d, p, x) ? ` — this date is after the 1-month limit (${prettyDay(irsMonthEnd(p))}, 26 U.S.C. 6335(e)): if you paid after that day, ask the IRS sale officer in writing whether the sale stands*` : ''}${x.resolved ? (/* (X1f, CLX5-3, TX5-F2) */ d.state === 'CA' && caTdsNotReceived(p, x) ? ' — not received (see “Transfer Disclosure Statement didn’t arrive”)' : /* (X1g, CLX6-7: Arizona's affidavit the same way) */ d.state === 'AZ' && azLandNotReceived(p, x) ? ' — not received (see “Affidavit of disclosure didn’t arrive”)' : /* (X1j, TX9-F3: the on-time path, "It came on" or "It came today" with no note: the due row names the day it came, the cancel-by row's day less 5) */ d.state === 'AZ' && !x.own && sameDate(x, AZ_LAND_ROW) && !p.dates.some((y) => !y.own && sameDate(y, AZ_LAND_MISSING_ROW)) && p.dates.some((y) => !y.own && sameDate(y, AZ_LAND_CAME_ROW) && /^\d{4}-\d{2}-\d{2}$/.test(y.when)) ? ` — it came on ${prettyDay(plusDaysP(p.dates.find((y) => !y.own && sameDate(y, AZ_LAND_CAME_ROW) && /^\d{4}-\d{2}-\d{2}$/.test(y.when))!.when, -5))} (see “${AZ_LAND_CAME_ROW}”)`: d.state === 'AZ' && !x.own && p.dates.some((y) => !y.own && sameDate(y, AZ_LAND_CAME_ROW)) && /* (X1h: "after all" only after a "didn't arrive" note) */ p.dates.some((y) => !y.own && sameDate(y, AZ_LAND_MISSING_ROW)) && (sameDate(x, AZ_LAND_ROW) || sameDate(x, AZ_LAND_MISSING_ROW)) ? /* (X1i, CLX8-2: the due row keeps its due day and names the day it came) */ ((c) => (sameDate(x, AZ_LAND_ROW) && c && c !== x.when ? ` — it came on ${prettyDay(c)} (see “${AZ_LAND_CAME_ROW}”)` : ` — it came after all (see “${AZ_LAND_CAME_ROW}”)`))(p.dates.find((y) => !y.own && !!y.resolved && sameDate(y, AZ_LAND_MISSING_ROW) && /^\d{4}-\d{2}-\d{2}$/.test(y.when))?.when ?? '') : d.state === 'CA' && !x.own && sameDate(x, CA_TDS_MISSING_ROW) && p.dates.some((y) => !y.own && sameDate(y, CA_TDS_ROW) && !!y.when && y.when >= x.when) ? ' — it came after all (see “Transfer Disclosure Statement (TDS) received”)' : !x.own && sameDate(x, 'Payment deadline') && x.when > todayHere && !irsPaidLate(d, p, x) ? ' — marked paid (before this deadline)' : d.state === 'NV' && d.kind === 'taxSale' && sameDate(x, 'SID certificate payoff') && x.when > todayHere ? ' — not paid yet: marked paid on a day still to come' : sidDl && sameDate(x, 'SID certificate payoff') && x.when > sidDl ? (p.dates.some((y) => sameDate(y, 'Treasurer confirmed the sale stands')) ? ' — handled, after the 20-day deadline (the Treasurer confirmed the sale stands)' : p.dates.some((y) => sameDate(y, 'The sale is void')) ? ' — handled, after the 20-day deadline (the sale is void)' : ' — handled, after the 20-day deadline (ask the Treasurer whether the sale stands*)') : sameDate(x, 'Redemption period ends') && certificateFirst(d) && !redeemedIn(p) && !redemptionOver(d) ? ' — marked early: someone can still redeem until it ends' : ' — handled') : /* (calows18, CL26-5: no "passed" or "ended" while the 1-year end is ahead) */ pickWin && !x.own && x.what === caPickRowName(d, pickWin, certSettled || certYes) ? (caCourtAsking(d) && !certSettled ? ' — if the notice of sale says the sale is subject to redemption (see Your next action)' : ' — see Your next action') : /* (calows19, CL27-3) */ pickBoth && pickBoth.year < todayHere && caCourtAsking(d) && !certSettled && !x.own && x.what === caPickRowName(d, pickBoth, certSettled || certYes) ? ' — if the notice of sale says the sale is subject to redemption (see Your next action)' : /* (calows18, T26-F3: the deed the sold step asks for, on a date still to come) */ soldDeedAsk && !x.own && !x.resolved && x.when > todayHere && sameDate(x, soldDeedAsk) ? ' — expected: see Your next action' : /* (calows20, T28-F1: the deed of sale the sold “No” step still asks for, its typed day come) */ soldDeedAsk && soldDeedAsk !== DEED_AFTER_WAIT && !x.own && !x.resolved && !!x.when && sameDate(x, soldDeedAsk) ? ' — open: see Your next action' : sidState(d) === 'void' && (RECORDED_ROWS.some((r) => sameDate(x, r)) || sameDate(x, 'Payment deadline')) ? ' — not needed (the sale is void)' : sidState(d) === 'void' && sameDate(x, 'SID certificate payoff') ? ' — not paid in time (the sale is void)' : saleDone && (sameDate(x, 'Sale day') || registrationRow(x)) ? (sameDate(x, 'Sale day') ? (d.kind === 'lien' && d.state === 'NV' ? ' — passed: were you picked?' : ' — passed: did you win?') : ' — passed') : saleDone && sameDate(x, 'Sale day') ? ' — passed: did you win?' : /^SID certificate payoff deadline, if/.test(x.what) && x.when < nvNow(now).day ? ' — ended: ask the Treasurer' : lienMet(x) ? ` — met (approved ${prettyDay(approvalOn)})` : /* (calows13, T21-F1: a California court sale settled as no redemption: nothing ends or is asked on this row; its note in Key dates says why it's kept) */ sameDate(x, 'Redemption period ends') && d.state === 'CA' && d.kind === 'court' && !caRedemption(d) ? ' — no redemption period on this sale' : x.when && x.when < todayHere && windowEnded(x, 1, d.kind) && !(sameDate(x, 'Redemption period ends') && certificateFirst(d) && !(redemptionEndFor(d, p) && redemptionEndFor(d, p) < todayHere)) ? (stageOf(d) === 'passed' || finishedDeal(d) ? (/* (calows25, CL34-3: a sold California HOA deal's period on the days it may still run) */ hoaRuns && sameDate(x, 'Redemption period ends') && x.when === effEnd ? ` — may still run ${hoaRuns === todayHere ? 'today' : `to ${prettyDay(hoaRuns)}`}: see Your next action` : hoaPast && sameDate(x, 'Redemption period ends') && x.when === effEnd ? ` — ${caHoaPastWords(hoaPast, effEnd, todayHere, true)}: see Your next action` : /* (calows15, T23-F2: a sold deal whose notice-of-sale question was never answered) */ stageOf(d) !== 'passed' && sameDate(x, 'Redemption period ends') && caCourtAsking(d) && /* (calows16, CL24-6: the worked-out row's own name carries the condition already; calows17, CL25-7: a certificate of sale settles it) */ !/if the notice of sale says/.test(x.what) && !certSettled ? ' — ended, if the notice of sale says the sale is subject to redemption' : ' — ended') : (sameDate(x, 'Recovery-suit window ends') || sameDate(x, 'Challenge window ends')) && (noDeedDate(d, p) || windowBeforeDeed(d, p)) ? (sameDate(x, 'Recovery-suit window ends') ? ' — can’t be checked yet: its earliest end is worked out from the deed’s recording' : ' — can’t be checked yet: it counts from the deed’s recording') : sameDate(x, 'Recovery-suit window ends') ? ' — likely ended: ask your title company' : sameDate(x, 'Challenge window ends') ? ' — ended: ask your title company' : sameDate(x, 'Redemption period ends') ? (/* (calows25, CL34-3: a California HOA's period on the days it may still run, as the ended step says; X1t, T19-1: an Arizona or Utah court row typed before the law's end takes the law's end's safe day too, as the step and the Next line count it) */ hoaRuns && (x.when === effEnd || azutTypedEarly(x.when)) ? ` — may still run ${hoaRuns === todayHere ? 'today' : `to ${prettyDay(hoaRuns)}`}: see Your next action` : hoaPast && sameDate(x, 'Redemption period ends') && (x.when === effEnd || azutTypedEarly(x.when)) ? ` — ${caHoaPastWords(hoaPast, effEnd, todayHere, true)}: see Your next action` : /* (calows14, T22-F2: the notice-of-sale question still open: the period ended only if the sale is subject to redemption) */ caCourtAsking(d) ? (caCourtAsksNow(d.id) ? ' — if the sale is subject to redemption, this period has ended: answer the notice-of-sale question in Your next action first' : /if the notice of sale says|certificate of sale states/.test(x.what) || certSettled ? ' — ended' : ' — ended, if the notice of sale says the sale is subject to redemption') : pickBetween && /from your “debt paid” pick/.test(x.what) ? ' — passed, if the period was 3 months (see Your next action)' : /* (X1g, CLX6-1) */ !x.own && ['closed', 'owned'].includes(stageOf(d)) && txTypedRowWords(d as Deal, p, now) ? txTypedRowWords(d as Deal, p, now)!.mark : ' — ended: ask whether anyone redeemed') : ' — ended') : stageOf(d) === 'passed' && !redeemedIn(p) && !sameDate(x, EARNEST_BACK) && (!x.when || x.when > todayHere) ? ' — not needed (you passed)' : stageOf(d) === 'passed' && !redeemedIn(p) && x.when && x.when <= todayHere ? ' — passed' : deedMissNow && !x.resolved && DEED_ROWS[deedMissNow].some((r) => sameDate(x, r)) ? (x.when > todayHere ? ' — expected: mark it handled once it’s recorded' : ' — not marked handled: mark it to confirm the recording date') : /* (X1k, CL10-8: California's TDS row on a deal marked closed, or with its closing marked handled, while its decision step leads: open, with that step's days, never "passed") */ d.state === 'CA' && isOffer(d) && !x.own && !x.resolved && sameDate(x, CA_TDS_ROW) && (['closed', 'owned'].includes(stageOf(d)) || closingDone) && cancelLeadRow(d, p, now, stageOf(d))?.when === x.when ? ` — open: ask your attorney now (by ${x.when >= plusDaysP(todayHere, -3) ? `${prettyDay(plusDaysP(x.when, 3))} if it was handed to you, ` : ''}${prettyDay(plusDaysP(x.when, 5))} at the latest)` : pastRow(x) ? (sameDate(x, 'Payment deadline') && !x.resolved && ['closed', 'owned'].includes(stageOf(d)) ? ' — not marked paid: mark it if you paid' : x.when > todayHere && ['closed', 'owned'].includes(stageOf(d)) ? (isOffer(d) && sameEvent(x, 'Closing') ? ' — still ahead: fix the date if it closed earlier' : isOffer(d) ? ' — not needed now (it closed)' : ' — not needed now') : sameDate(x, 'Payment deadline') && !x.resolved ? ' — not marked paid: mark it if you paid' : /^(offer accepted|acceptance|contract signed)/i.test(x.what.trim()) ? ' — done' : ' — passed') : sidDl && (sameDate(x, 'SID certificate payoff') || (!!x.own && !x.notAs && sidNamed(x.what) && !handledCopy(p, x))) && x.when > sidDl ? ' — open, after the 20-day deadline' : paymentPassed(d) === x.when && sameDate(x, 'Payment deadline') ? ' — open, and the deadline has passed' : /* (a reminder the reader added, past its date) */ x.own && x.when < todayHere ? ((n) => ` — open, overdue by ${n} day${n === 1 ? '' : 's'}`)(Math.round((Date.parse(`${todayHere}T12:00:00Z`) - Date.parse(`${x.when}T12:00:00Z`)) / 864e5)) : /* (calows17, CL25-2: a typed end that has passed, while the law's end the steps count to hasn't) */ caCourtAsking(d) && !x.own && sameDate(x, 'Redemption period ends') && x.when < todayHere && !!effEnd && x.when < effEnd && effEnd >= todayHere ? ' — open: your date has passed, but the law’s end may be later' : ' — open'}`), ...undatedDone.map((x) => `No date: ${redeemedRowShown(d, x.what)}${x.who ? ` (${x.who})` : ''}${sameDate(x, 'Redemption period ends') && certificateFirst(d) && !redeemedIn(p) && !redemptionOver(d) ? ' — marked early: someone can still redeem until it ends' : ' — handled'}`), bidNext ? bidNext : /* (an unpaid win past the SID 20 days with no SID answer: the lapsed deadline comes first) */ d.state === 'NV' && d.kind === 'taxSale' && stageOf(d) === 'contract' && sidState(d) !== 'void' && !paidIn(p, d) && !!sidDeadline(p) && sidDeadline(p) < nvNow(now).day && !p.dates.some((x) => (sameDate(x, 'SID certificate payoff') && !!x.resolved) || /^Treasurer confirmed no SID affidavit/.test(x.what)) ? `Next: the 20 days for any SID payoff ended ${prettyDay(sidDeadline(p))}: ${p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when) ? 'if a payoff owed wasn’t paid by then, the sale is void (NRS 361.595(6)); ask the Treasurer in writing whether the sale still stands*' : 'ask the Treasurer in writing whether an SID affidavit was filed and whether the sale still stands*'} (see Your next action), then the winning bid${((w) => w ? (w < nvNow(now).day ? ` (its payment date, ${prettyDay(w)}, has passed)` : `, due by ${prettyDay(w)}`) : '')(p.dates.find((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved)?.when ?? '')}.` : d.state === 'NV' && d.kind === 'taxSale' && stageOf(d) === 'contract' && sidState(d) !== 'void' && !paidIn(p, d) && !!sidDeadline(p) && sidDeadline(p) < nvNow(now).day && p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved) ? `Next: the SID payoff${((rows) => (sidPayee(rows[0]) && rows.every((x) => sidSamePayee(x, rows[0])) ? ` to ${sidPayee(rows[0])}` : ''))(p.dates.filter((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved))}, whose 20 days ended ${prettyDay(sidDeadline(p))} (see Your next action), and the winning bid${((w) => w ? (w < nvNow(now).day ? ` (its payment date, ${prettyDay(w)}, has passed)` : `, due by ${prettyDay(w)}`) : '')(p.dates.find((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved)?.when ?? '')}.` : sidBeforePay(d, p, now) ? (p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved) ? `Next: the SID payoff (by ${prettyDay(sidDeadline(p))}) and the payment (see Your next action).` : 'Next: the payment, and the SID question that comes with it (see Your next action).') : taxPayState(d, p, now).state || (d.state === 'NV' && d.kind === 'taxSale' && !sealedBid(d) && stageOf(d) === 'contract' && !paidIn(p, d) && sidState(d) !== 'void') ? 'Next: the payment, until you mark it paid (see Your next action).' : sidState(d) === 'late' ? `Next: ask the Treasurer in writing whether the sale stands*; the SID payoff was after the 20-day deadline (${prettyDay(sidDl)}).` : sidState(d) === 'void' ? (stageOf(d) === 'passed' || p.dates.some((x) => sameDate(x, 'Refund received from the Treasurer')) ? 'The refund is received: nothing else is due.' : 'Next: ask the Treasurer in writing for the rest of what you paid*.') : nd && nd.days < 0 && /^SID certificate payoff deadline, if/.test(nd.what) ? `Next: the 20 days for any SID payoff ended ${prettyDay(nd.when)}: ask the Treasurer whether an SID affidavit was filed (NRS 361.595(6)).` : nd && (sameDate(nd, 'Challenge window ends') || sameDate(nd, 'Recovery-suit window ends')) && noDeedDate(d, p) ? 'Next: the date the deed was recorded (see Your next action): the window’s end is worked out from it.' : nd && (sameDate(nd, 'Challenge window ends') || sameDate(nd, 'Recovery-suit window ends')) && windowBeforeDeed(d, p) ? (sameDate(nd, 'Recovery-suit window ends') ? 'Next: once the deed is recorded, the window’s earliest end is worked out from its recording date.' : 'Next: once the deed is recorded, the window’s end is worked out from its recording date.') : nd && nd.own && ((l: string) => l.startsWith(`“${nd.what}” for `) || l.includes(`your own reminder “${nd.what}”`))(dealNextTask(d, p, now).label) ? `Next: your own “${nd.what}” reminder (see Your next action).` : nd && nd.days < 0 && windowEnded(nd, -nd.days, d.kind, d.state) ? `Next: ${windowEnded(nd, -nd.days, d.kind, d.state)!.text} (${prettyDay(nd.when)})${windowEnded(nd, -nd.days, d.kind, d.state)!.ask ? '' : ': see Your next action'}.` : nd && sameDate(nd, DEED_AFTER_WAIT) && ['contract', 'closed', 'owned'].includes(stageOf(d)) && earlyDeedEnd(d, p, now, nd.when) ? `Next: the deed date you entered (${prettyDay(nd.when)}) is before the redemption period ends (${prettyDay(earlyDeedEnd(d, p, now, nd.when))}): check it${nd.days <= 7 ? ' (see Your next action)' : ''}.` : nd && nd.days < 0 && ['contract', 'closed', 'owned'].includes(stageOf(d)) && sameDate(nd, DEED_AFTER_WAIT) && certificateFirst(d) && !p.dates.some((x) => sameDate(x, 'Redemption period ends') && x.resolved) && !p.dates.some((x) => sameDate(x, REDEEMED_ROW)) ? (/* (no Sale day: the end can't be worked out yet) */ !p.dates.some((x) => sameDate(x, 'Sale day') && !!x.when) ? 'Next: the Sale day, so the redemption period can be worked out (see Your next action).' : !!redemptionEndFor(d, p) && redemptionEndFor(d, p) > dayOf(d, now) ? `Next: the deed date you entered (${prettyDay(nd.when)}) is before the redemption period ends (${prettyDay(redemptionEndFor(d, p))}): check it (see Your next action).` : 'Next: the redemption period is over: did anyone redeem? (see Your next action).') : nd && stageOf(d) === 'contract' && !offer && !paidIn(p, d) && sidState(d) !== 'void' && (RECORDED_ROWS.some((r) => sameDate(nd, r)) || sameDate(nd, DEED_AFTER_WAIT) || !officialRow(d, nd) || p.dates.some((x) => (lienRowUnsure(d, p, x) || irsPayLater(d, p, x)) && x.what === nd.what && x.when === nd.when)) ? 'Next: the payment, until you mark it paid (see Your next action).' : nd && !officialRow(d, nd) && d.state === 'NV' && d.kind === 'taxSale' && ['contract', 'closed', 'owned'].includes(stageOf(d)) && paidIn(p, d) && sidState(d) !== 'void' && sidUnasked(d) && !sidAnswered(p) ? `Next: the special improvement district (SID) question (see Your next action): if a city, town or county filed an SID affidavit, pay what’s owed on the SID certificate${sidDeadline(p) ? ` by ${prettyDay(sidDeadline(p))} (20 days after the sale)` : ' within 20 days after the sale'}, or the sale is void (NRS 361.595(6)).` : nd && nd.days < 0 && stageOf(d) !== 'researching' && stageOf(d) !== 'offer' && (RECORDED_ROWS.some((r) => sameDate(nd, r)) || sameDate(nd, DEED_AFTER_WAIT)) ? `Next: ${nd.what.replace(/\s*\([^)]*\)\s*$/, '')}, was expected ${prettyDay(nd.when)}: mark it once ${sameDate(nd, 'Certificate of sale received') || sameDate(nd, DEED_AFTER_WAIT) ? 'you have it' : 'it’s recorded'} (see Your next action).` : nd ? `Next: ${(nd as { sidLegal?: boolean }).sidLegal ? 'the 20-day deadline for the SID certificate payoff' : nd.what.replace(/\s*\(worked out [^)]*\)$/, '')}, ${nd.days < 0 && windowEnded(nd, -nd.days, d.kind, d.state) ? `${windowEnded(nd, -nd.days, d.kind, d.state)!.text} (${prettyDay(nd.when)}): see Your next action` : nd.days < 0 && offer && stageOf(d) === 'contract' && sameEvent(nd, 'Closing') ? `date passed ${-nd.days} day${nd.days === -1 ? '' : 's'} ago${d.kind === 'short' && !p.dates.some((x) => sameDate(x, 'Approval notice received') && !!x.when && x.when <= localDayOf(new Date())) ? ' (no approval yet)' : ''}: see Your next action` : nd.days < 0 && offer && stageOf(d) === 'contract' && !nd.own && (sameDate(nd, CA_TDS_MISSING_ROW) || sameDate(nd, AZ_LAND_MISSING_ROW)) ? `${/* (X1g, TX6-F3: the open "didn't arrive" note is a reminder, not a period that ended) */ ((cl) => (cl ? `before closing on ${prettyDay(cl)}` : 'still to ask'))(p.dates.find((x) => !x.own && sameEvent(x, 'Closing') && !!x.when && x.when >= todayHere)?.when ?? '')}: see Your next action` : nd.days < 0 && offer && stageOf(d) === 'contract' ? `${/* (a payment is overdue; a period or window has ended) */ sameEvent(nd, 'Earnest money due') || sameEvent(nd, 'Option fee') ? `overdue by ${-nd.days} day${nd.days === -1 ? '' : 's'}` : `ended ${-nd.days} day${nd.days === -1 ? '' : 's'} ago`}: see Your next action` : (nd as { sealedPast?: boolean }).sealedPast && nd.days < 0 ? `passed (${prettyDay(nd.when)}): see Your next action` : nd.days < 0 && sidDl && sameDate(nd, 'SID certificate payoff') && p.dates.some((x) => !!x.resolved && (x.when ? x.when <= todayHere : sidDl < todayHere) && ['Treasurer’s deed recorded', 'Deed recorded', 'Deed or certificate recorded'].some((r) => sameDate(x, r))) ? 'ended; your deed is recorded: see Your next action' : nd.days < 0 ? `overdue by ${-nd.days} day${nd.days === -1 ? '' : 's'}` : nd.days === 0 ? ((nd as { pastCutoff?: boolean }).pastCutoff ? (d.county === 'Clark' && d.kind === 'lien' ? 'today, and the payment times (10:00 a.m. for the winner, 2:00 or 5:00 p.m. for an alternate unless the Treasurer set others) have passed' : 'today, and the 10 a.m. Nevada time cutoff has passed') : (nd as { sealedPast?: boolean }).sealedPast ? 'today, and 4 p.m. Nevada time has passed: see Your next action' : (nd as { winnerPast?: boolean }).winnerPast ? 'today: the winner’s 10:00 a.m. Nevada time has passed; an alternate offered the parcel pays by 2:00 or 5:00 p.m., unless the Treasurer sets other times' : (nd as { nvDay?: boolean }).nvDay ? 'today in Nevada' : 'today') : nd.days === 1 ? ((nd as { nvDay?: boolean }).nvDay ? 'tomorrow in Nevada' : 'tomorrow') : `in ${nd.days} days`}${nd && sameDate(nd, 'SID certificate payoff') && p.dates.some((x) => sameDate(x, 'SID certificate payoff') && x.when > nd.when) ? ` (the 20-day deadline, ${prettyDay(nd.when)}; your date is later)` : ''}${sameDate(nd, 'SID certificate payoff') && d.state === 'NV' && d.kind === 'taxSale' && !!sidDeadline(p) && !!sidClosedNote(d, p, now) ? (sidLastOpen(d, sidDeadline(p)) >= nvNow(now).day ? ` — ${prettyDay(sidDeadline(p))} is a day county and city offices are likely closed*: pay by ${sidLastOpen(d, sidDeadline(p)) === nvNow(now).day ? 'today' : prettyDay(sidLastOpen(d, sidDeadline(p)))} (see Your next action)` : ` — ${prettyDay(sidDeadline(p))} is a day county and city offices are likely closed*, and the last weekday before it that they were likely open was ${prettyDay(sidLastOpen(d, sidDeadline(p)))}: see Your next action`) : ''}` : (saleDone ? `Next: the sale day has passed: answer “${d.kind === 'lien' && d.state === 'NV' ? 'were you picked?' : 'did you win?'}” in Your next action (postponed? clear the Sale day date and enter the new one).` : closingDone ? 'Next: the closing is marked handled: mark the deal closed (“It closed”).' : openAfter ? 'Nothing is due before the sale; the dates after it come once you win.' : p.postponedSale && p.dates.some((x) => sameDate(x, 'Sale day') && !x.when) ? 'Next: enter the new sale date (the sale was postponed).' : lienEnd ? `Still to add: the date for Earliest you may act (unpaid lien): 2 years after the certificate of sale (the sale day) if the parcel had a home or other significant permanent improvement at the sale, as the city, town or county decides; otherwise 120 days (about ${prettyDay(lienEnd)}${lienEnd < todayHere ? ', passed' : ''}). Plan on 2 years until the Treasurer confirms which applies (NRS 271.595(1))*. After that, the owner can still redeem until 60 days after the notice the law requires (NRS 271.595(3)–(4)): ask your attorney about that notice, and confirm the dates with the Treasurer.` : toAdd.length ? (toAdd.every((x) => RECORDED_ROWS.some((r) => sameDate(x, r))) ? `Later: add the date for ${toAdd.map((x) => (sameDate(x, 'Certificate of sale recorded') && caCourtUnconfirmed(d) ? 'the certificate of sale or deed of sale' /* (the notice-of-sale question is still open: either can come) */ : x.what.replace(/\s*\([^)]*\)$/, ''))).join('; ')} once ${toAdd.every((x) => sameDate(x, 'Certificate of sale received')) ? 'you have it' : 'it’s recorded'}.` : `Still to add: the date${toAdd.length === 1 ? '' : 's'} for ${toAdd.map((x) => `${x.what.replace(/\s*\([^)]*\)$/, '')}${recoveryAbout && sameDate(x, 'Recovery-suit window ends') ? ` (2 years after the deed is delivered, ${recoveryAbout < todayHere ? 'so it likely ended soon after' : 'no earlier than'} ${prettyDay(recoveryAbout)}, 2 years from its recording date, NRS 361.600*${recoveryAbout < todayHere ? '; then ask your title company whether any suit or counterclaim was filed' : ''})` : ''}`).join('; ')}.`) : stageOf(d) === 'passed' && !redeemedIn(p) && !finishedDeal(d) ? 'You passed on this property: its dates are kept for your records.' : redeemingNow(d) ? (wayOf(d) === 'lien' ? (d.state === 'AZ' ? 'Next: collect the payoff from the county treasurer (see Your next action).' : 'Next: collect the payoff from the Treasurer (see Your next action).') : /* (calows25, T33-F2: a California deal whose packet doesn't lead with that step, such as one set to Passed by hand: the row to mark) */ (d.state === 'CA' || /* (xs1, E7: any state's deal redeemed after the reader sold it) */ caRedeemedAfterSale(d)) && dealNextTask(d, p, now).key !== 'payoff' ? `Next: ${caRedeemedAfterSale(d) ? 'settle' : 'collect'} the redemption money, then mark “${redeemedRowShown(d, REDEEMED_ROW)}” handled here.` : /* (calows24, T32-F2) */ caRedeemedAfterSale(d) ? 'Next: settle the redemption money (see Your next action).' : 'Next: collect the redemption money (see Your next action).') : stageOf(d) === 'contract' && !offer && !paidIn(p, d) && sidState(d) !== 'void' ? 'Next: the payment, until you mark it paid (see Your next action).' : p.dates.some((x) => x.when && !x.resolved) || workedEnd || winWorked || s90w || sidWorked ? 'Nothing else is due now.' : p.dates.some((x) => !x.when && !x.resolved) && keyDatesAsked(d) ? `All dated items are marked handled. No date yet: ${p.dates.filter((x) => !x.when && !x.resolved).map((x) => x.what).join('; ')} (see Your next action).` : 'All dated items are marked handled.')]
      : p.dates.length && stageOf(d) === 'passed' && !finishedDeal(d) ? [sidState(d) === 'void' ? 'No dates were filled in before the sale.' : 'No dates were filled in before you passed.'] : p.dates.length ? [`${offer && early ? 'Once your offer is accepted, fill' : 'Fill'} in each date from the ${offer ? 'contract' : 'official notice'}; leave a date marked “(if …)” blank if it doesn’t apply.`] : stageOf(d) === 'passed' && !finishedDeal(d) ? ['No dates were added before you passed.'] : offer && ['closed', 'owned'].includes(stageOf(d)) ? ['No dates were recorded before you bought.'] : loadOwned()[d.id]?.sold || finishedDeal(d) ? ['No dates were added for this property.'] : [`${offer && early ? 'Once your offer is accepted, add' : 'Add'} the dates from the ${offer ? 'contract' : d.kind === 'trustee' && d.state === 'CA' ? 'official notice (the eligible-bidder windows count from the sale day, for homes of 1–4 units)' : d.kind === 'trustee' && d.state === 'NV' ? 'official notice (the challenge window counts from the day the trustee’s deed is recorded)' : d.kind === 'trustee' && d.state === 'TX' ? 'official notice (the rescission window counts from the sale day)' : 'official notice'}: ${suggestedDates(d).join('; ')}.${offer && d.plan === 'commercial' ? ' Commercial contracts vary: take each date from your signed contract.' : ''}${offer && early ? ' For now, nothing needs a date.' : ''}`]; const tickShown = p.dates.length > 0 && !finishedDeal(d) && stageOf(d) !== 'passed' && !soldOf(d) && !(offer && ['researching', 'offer'].includes(stageOf(d))) && sidState(d) !== 'void'; // (Not while a date still needs an answer or a value: the "Next" line points to Your next action, or a date is still to add.)
      // (Rows the packet shows worked out, such as a trustee's challenge window, aren't missing.)
      const req = finishedDeal(d) || stageOf(d) === 'passed' || soldOf(d) ? [] : missingUsualDates(d, pk).filter((w) => !/\(if /.test(w));
      // (A Nevada tax deed always carries the 2-year recovery-suit window, NRS 361.600: once the deed is recorded it isn't optional.)
      const deedOn = taxDeedOn;
      const recovery = deedOn ? req.find((w) => sameDate(w, 'Recovery-suit window ends')) : undefined;
      // (Before the Treasurer's deed is recorded, its row and the recovery window come later, not as optional dates;
      //  from the Deed recorded stage on, a deed with no recorded date is still to add, and holds the part.)
      const miss = deedDateMissing(d, p);
      const taxNoDeed = d.state === 'NV' && d.kind === 'taxSale' && !deedOn && sidState(d) !== 'void' && !['closed', 'owned'].includes(stageOf(d));
      const later = taxNoDeed ? req.filter((w) => sameDate(w, 'Treasurer’s deed recorded') || sameDate(w, 'Recovery-suit window ends')) : [];
      const optional = req.filter((w) => w !== recovery && !later.includes(w) && !(miss && (sameDate(w, 'Challenge window ends') || sameDate(w, 'Recovery-suit window ends') || DEED_ROWS.tax.some((r) => sameDate(w, r)) || DEED_ROWS.trustee.some((r) => sameDate(w, r)))));
      if (miss) {
        const row = p.dates.find((x) => DEED_ROWS[miss].some((r) => sameDate(x, r)));
        const why = miss === 'trustee' ? 'The challenge window is worked out from it (NRS 107.080(5)).' : 'The 2-year recovery-suit window (NRS 361.600) runs from the deed’s delivery, after its recording: the Treasurer records the deed, then delivers it to you*.';
        { const k = ln.indexOf('Nothing else is due now.'); if (k >= 0) ln.splice(k, 1); }
        ln.push(row && row.when && row.when > todayHere ? `Still to add: “${row.what}”, expected ${prettyDay(row.when)}: mark it handled once it’s recorded, with the day it was recorded. ${why}` : row && row.when ? `Still to add: mark “${row.what}” handled to confirm the recording date entered (${prettyDay(row.when)}). ${why}` : row ? `Still to add: the date on the “${row.what}” row${row.resolved ? ' (it’s marked handled without one)' : ', then mark it handled'}. ${why}` : `Still to add: the date the ${miss === 'trustee' ? 'trustee’s' : 'Treasurer’s'} deed was recorded (on its “${DEED_ROWS[miss][0]}” row; if there’s none, press “Add the usual dates that are missing”, then mark it handled). ${why}`);
      }
      else if (!later.length && d.state === 'NV' && d.kind === 'taxSale' && stageOf(d) === 'contract') { const k = ln.findIndex((t) => /^Later: add the date for .*Treasurer’s deed recorded/.test(t)); if (k >= 0) ln[k] = `${ln[k]} The 2-year recovery-suit window (NRS 361.600) then runs from the deed’s delivery, after its recording: the Treasurer records the deed, then delivers it to you*.`; }
      else if (later.length) { const k = ln.findIndex((t) => /^Later: add the date for .*Treasurer’s deed recorded/.test(t)); const rec = '“Recovery-suit window ends” (2 years after the deed is delivered, NRS 361.600)'; if (k >= 0) ln[k] = `${ln[k]} Then add ${rec}.`; else ln.push(later.some((w) => sameDate(w, 'Treasurer’s deed recorded')) ? `Later: once the Treasurer’s deed is recorded, add its date (use “Add the usual dates that are missing” above), then add ${rec}.` : `Later: once the Treasurer’s deed is recorded, add ${rec}.`); }
      if (recovery && deedOn) { const about = lawWindowEnd(d, { ...p, dates: [{ when: deedOn, what: 'Treasurer’s deed recorded', who: '', resolved: true }] }, 'Recovery-suit window ends'); ln.push(about >= todayHere ? `Recovery-suit window ends: 2 years after the Treasurer’s deed is delivered, no earlier than ${prettyDay(about)}, 2 years from its recording date (NRS 361.600)*. Add it to Key dates.` : `Recovery-suit window ends: 2 years after the Treasurer’s deed is delivered, so it likely ended soon after ${prettyDay(about)}, 2 years from its recording date (NRS 361.600)*. Add it to Key dates, then ask your title company whether any suit or counterclaim to recover the property was filed.`); }
      if (optional.length && !offer) { const k = ln.indexOf('All dated items are marked handled.'); const text = `Usual dates for this sale not in this packet: ${optional.join('; ')}; add any that apply.`; if (k >= 0) ln[k] = `Every date entered is marked handled. ${text}`; else if (!offer) ln.push(text); }
      // (Optional usual dates don't hold the part: the reader may have removed ones that don't apply. The recovery window does.)
      // (Your next action about a reader's own reminder: the Next line names it too.)
      // (A SID deadline on a closed day: the Next line counts down to the last open day before it, as the step does.)
      if (d.state === 'NV' && d.kind === 'taxSale' && !!sidDeadline(p) && !!sidClosedNote(d, p, now)) { const left = Math.round((new Date(`${sidLastOpen(d, sidDeadline(p))}T12:00:00`).getTime() - new Date(`${nvNow(now).day}T12:00:00`).getTime()) / 864e5); const k = left < 0 ? -1 : ln.findIndex((t) => /^Next: /.test(t) && t.includes('offices are likely closed*')); if (k >= 0) ln[k] = ln[k].replace(/, (in \d+ days|tomorrow in Nevada|tomorrow|today in Nevada|today)(?=[ ,(—])/, `, ${left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}`); }
      { const t = dealNextTask(d, p, now).label; const r = p.dates.find((x) => !!x.own && (t.startsWith(`“${x.what}” for `) || t.includes(`your own reminder “${x.what}”`))); if (r && !ln.some((x) => /^Next: the 20 days for any SID payoff ended/.test(x))) { const line = `Next: your own “${r.what}” reminder (see Your next action).`; const k = ln.findIndex((x) => /^Next:/.test(x) || x === 'Nothing else is due now.'); if (k >= 0) ln[k] = line; else ln.push(line); } else if (dealNextTask(d, p, now).key === 'sid-affidavit' && !ln.some((x) => /^Next:/.test(x))) { const line = 'Next: the special improvement district (SID) question (see Your next action).'; const k = ln.indexOf('Nothing else is due now.'); if (k >= 0) ln[k] = line; else ln.push(line); } }
      // (An SID row that names a payee but has no day yet isn't in the dated list: say it here, so the list and the download show every payoff.)
      if (d.state === 'NV' && d.kind === 'taxSale' && ['contract', 'closed', 'owned'].includes(stageOf(d)) && sidState(d) !== 'void') {
        const open = p.dates.filter((x) => !x.own && !x.when && !x.resolved && sameDate(x, 'SID certificate payoff') && !!sidPayee(x));
        const extra = open.map((x) => `No date yet: SID certificate payoff to ${sidPayee(x)}: ask the Treasurer whether an SID affidavit was filed for it${sidDeadline(p) ? `; if one was, it’s due by ${prettyDay(sidDeadline(p))} (20 days after the sale, NRS 361.595(6))` : ''}.`).filter((t) => !ln.includes(t));
        if (extra.length) { const k = ln.findIndex((x) => /^Next:/.test(x) || x === 'Nothing else is due now.'); if (k >= 0) ln.splice(k, 0, ...extra); else ln.push(...extra); }
      }
      // (A Nevada tax sale's SID step: the Next line is worked out from Your next action itself, as a pointer with no
      //  date or countdown of its own, so the two can never disagree. A void or late sale keeps its own line.)
      if (d.state === 'NV' && d.kind === 'taxSale' && ['contract', 'closed', 'owned'].includes(stageOf(d)) && sidState(d) !== 'void' && sidState(d) !== 'late') {
        const t = dealNextTask(d, p, now); const acts = JSON.stringify([t.tick, t.redate, t.record, t.undo, t.advance2]);
        /* (the payment step isn't an SID step, though its answers can act on the SID row) */ const payStep = /^(I paid the winning bid|I paid: mark it handled|My sealed bid and payment went in on time)/.test(t.tick?.label ?? '');
        const sidStep = !payStep && (t.key === 'sid-affidavit' || /"(row|removeRow)":"SID certificate payoff/.test(acts) || (!t.label.startsWith('“') && (/^[^.]{0,60}\b(SID certificate payoff|any SID payoff)\b/.test(t.label) || /^[^.:]*: the last open day before the 20-day deadline for the SID certificate payoff\b/.test(t.label))));
        const withPay = !sidStep && !!sidBeforePay(d, p, now) && (t.text ?? t.label).includes(sidBeforePay(d, p, now).trim().slice(0, 40));
        if (sidStep || withPay) { /* (the one fact it adds: whether the 20-day deadline itself has passed) */ const late = !!sidDeadline(p) && sidDeadline(p) < nvNow(now).day ? ', past the 20-day deadline' : ''; const line = withPay ? (late ? 'Next: the SID payoff question, past the 20-day deadline, and the payment (see Your next action).' : 'Next: the payment, and the SID payoff question that comes with it (see Your next action).') : t.key === 'sid-affidavit' ? `Next: the special improvement district (SID) question${late} (see Your next action).` : `Next: the SID certificate payoff${late} (see Your next action).`; const k = ln.findIndex((x) => /^Next:/.test(x) || x === 'Nothing else is due now.'); if (k >= 0) ln[k] = line; else ln.push(line); }
      }
      // (On the sale day Your next action is about the sale: the Next line says so too, and keeps the overdue registration row in view.)
      if (nd && nd.days < 0 && registrationRow(nd) && /^Today in Nevada is the sale day for /.test(dealNextTask(d, p, now).label)) { const k = ln.findIndex((x) => x.startsWith(`Next: ${nd.what}, overdue by `)); if (k >= 0) ln[k] = `Next: Sale day, today in Nevada (${nd.what.replace(/\s*\([^)]*\)\s*$/, '')} is still open)`; }
      // (A California court sale not yet answered: its redemption period's Next line carries the condition, CCP 729.010.)
      // (calows17, CL25-2: a typed end before the law's end the line counts to: which end it counts to. CL25-7: a certificate of sale marked on a sold deal settles the condition.)
      if (caCourtUnconfirmed(d)) { const k = ln.findIndex((x) => /^Next: Redemption period ends/.test(x)); const typedEarly = caCourtAsking(d) && !!effEnd && p.dates.some((x) => !x.own && sameDate(x, 'Redemption period ends') && !!x.when && x.when < effEnd); const counted = typedEarly ? `counted to ${caCourtMonths(d) === 3 ? '3 months' : '1 year'} after the sale, not to the date you entered` : ''; if (k >= 0) ln[k] = certSettled ? (counted ? `${ln[k].replace(/\.$/, '')} (${counted})` : ln[k]) : `${ln[k].replace(/\.$/, '')} (if the notice of sale says the sale is subject to redemption${(stageOf(d) === 'contract' && paidIn(p, d)) || stageOf(d) === 'closed' ? ': see Your next action' : ''}${counted ? `; ${counted}` : ''})`; }
      // (calows24, CL32-5: a California HOA's end on a weekend or holiday: the Next line warns before the day, as the steps do.)
      // (calows25, CL34-3: on the days after the 90th day that the period may still run, the Next line says so, as the step does.)
      // (X1g, CLX6-1: a Texas deed-first sale's typed end that has passed: the Next line says what the wait step does.)
      { const tw = ['closed', 'owned'].includes(stageOf(d)) && !soldOf(d) ? txTypedRowWords(d as Deal, p, now) : undefined; if (tw) { const k = ln.findIndex((x) => /^Next:/.test(x)); /* (X1i: where the line is placed, the part still waits on the redemption period, as when it always pointed to Your next action) */ if (k >= 0 && !/overdue|today/.test(ln[k])) { ln[k] = tw.next; txTypedWait = true; } else if (k < 0) { txTypedWait = true; const j = ln.findIndex((x) => x === 'Nothing else is due now.'); if (j >= 0) ln[j] = tw.next; else ln.push(tw.next); } } }
      if (hoaPast) { const k = ln.findIndex((x) => /^Next: the redemption period ended /.test(x)); if (k >= 0) ln[k] = `Next: the redemption period ${caHoaPastWords(hoaPast, effEnd, todayHere, true)}: see Your next action.`; }
      if (hoaRuns) { const k = ln.findIndex((x) => /^Next: the redemption period ended /.test(x)); if (k >= 0) ln[k] = `Next: the redemption period may still run ${hoaRuns === todayHere ? `today, ${prettyDay(hoaRuns)}` : `to ${prettyDay(hoaRuns)}`}: see Your next action.`; }
      { const w = caHoaEndWords(d, p, todayHere); const k = w ? ln.findIndex((x) => /^Next: Redemption period ends, (today|tomorrow|in \d+ days)$/.test(x)) : -1; if (k >= 0) ln[k] = d.state === 'AZ' ? /* (X1o, CC14-1, CL14-4: Arizona, as the step says it: the owner's period; then each later lien creditor in turn, A.R.S. 12-1282(C)) */ /* (X1r, CL17-2: one name) */ `${ln[k]}: the owner’s redemption period runs until ${w}. If the owner doesn’t redeem, ${AZ_TURNS}.` : `${ln[k]}: someone may still redeem until ${w}.`; }
      // (calows14, T22-F2: a California court sale's ended redemption period while the notice-of-sale question is open: the
      //  question comes first, and the period ended only if the sale is subject to redemption.)
      // (calows17, C25-F1: the debt-paid question open, a "debt paid" pick's 3-month end passed, a year not: both ends, conditionally.)
      if (pickBetween) { const k = ln.findIndex((x) => /^Next: the redemption period ended /.test(x)); if (k >= 0) ln[k] = `Next: whether the sale paid off the judgment (see Your next action): if it did, the redemption period ended on ${prettyDay(pickBetween.three)}; if not, it runs until ${prettyDay(pickBetween.year)}.`; }
      // (calows18, T26-F2: the notice-of-sale question open, a "debt paid" pick's 3-month end passed, a year not: both ends.)
      if (pickWin && !pickBetween && caCourtAsking(d) && !certSettled) { const k = ln.findIndex((x) => /^Next: the redemption period ended /.test(x)); if (k >= 0) ln[k] = caCourtAsksNow(d.id) ? `Next: the notice-of-sale question (see Your next action); if the sale is subject to redemption, ${caWindowEnds(d, pickWin)}.` : `Next: if the notice of sale says the sale is subject to redemption, ${caWindowEnds(d, pickWin)} (see Your next action).`; }
      // (calows19, CL27-3: both ends of a "debt paid" pick passed: both dates.)
      if (pickBoth && pickBoth.year < todayHere) { const k = ln.findIndex((x) => /^Next: the redemption period ended /.test(x)); if (k >= 0) ln[k] = !caCourtAsking(d) || certSettled ? `Next: the redemption period has ended, ${caPastEnds(pickBoth)} (see Your next action).` : caCourtAsksNow(d.id) ? `Next: the notice-of-sale question (see Your next action); if the sale is subject to redemption, the redemption period has ended, ${caPastEnds(pickBoth)}.` : `Next: if the notice of sale says the sale is subject to redemption, the redemption period has ended, ${caPastEnds(pickBoth)} (see Your next action).`; }
      if (caCourtAsking(d) && !certSettled) { const k = ln.findIndex((x) => /^Next: the redemption period ended /.test(x)); const m = k >= 0 ? /^Next: the redemption period ended (.+?)(: see Your next action)?\.$/.exec(ln[k]) : null; if (m) ln[k] = caCourtAsksNow(d.id) ? `Next: the notice-of-sale question (see Your next action); if the sale is subject to redemption, the redemption period ended ${m[1]}.` : `Next: if the notice of sale says the sale is subject to redemption, the redemption period ended ${m[1]}${m[2] ?? ''}.`; }
      // (A won, unpaid California trustee sale: its 2924m windows aren't the Next line, so it names the payment, the usual unpaid line.)
      if (ca2924m(d) && stageOf(d) === 'contract' && !paidIn(p, d) && !ln.some((x) => /^Next:/.test(x))) { const line = 'Next: the payment, until you mark it paid (see Your next action).'; const k = ln.findIndex((x) => x === 'Nothing else is due now.' || /^(Later|Still to add|Usual dates|To finish)/.test(x)); if (k >= 0 && ln[k] === 'Nothing else is due now.') ln[k] = line; else ln.splice(k >= 0 ? k : ln.length, 0, line); }
      // (X1u, CL20-1, T20-1: an Arizona sheriff's sale inside its 5 working days, no Payment deadline dated: the Next line names the day.)
      { const due = azCourtPayOpen(d, p, now); const k = due ? ln.findIndex((x) => x === 'Next: the payment, until you mark it paid (see Your next action).') : -1; if (k >= 0) ln[k] = `Next: the payment, by ${prettyDay(due)}* (see Your next action).`; }
      // (X1o, owner note: a deed or certificate already marked recorded before the payment is marked paid: Your next action is
      //  that row's step, so the Next line names it, not the payment.)
      { const rl = recordLeads(d); const k = rl ? ln.findIndex((x) => /^Next: the payment\b.*\(see Your next action\)\.$/.test(x)) : -1; if (k >= 0) ln[k] = /* (X1p, CL15-4) */ `Next: ${rl.charAt(0).toLowerCase()}${rl.slice(1)}: ${recordLeadsPress(d)}.`; }
      // (A California court sale whose Fix and sell pick disagrees with the notice-of-sale answer: said plainly, on both pages.)
      { const c = caCourtConflict(d); if (c) ln.push(c); }
      const waiting = !!recovery || txTypedWait || keyDatesAsked(d) || /* (X1l, CL11-6: the attorney follow-up waits) */ !!rescindFollowUp(d, p, now, stageOf(d)) || ln.some((t) => /^Still to add/.test(t) || (/^Next:/.test(t) && /Your next action|until you mark|did anyone|ask the Treasurer|collect|enter the new/i.test(t)) || (d.state === 'CA' && /^Next: (settle|collect) the redemption money/.test(t)));
      datesWaiting = waiting;
      // (An unpaid Nevada trustee, HOA, sheriff or IRS win with no date entered yet: the list still says what comes next. Added after the check above, so it holds nothing.)
      if (!dated.length && !undatedDone.length && p.dates.length > 0 && d.state === 'NV' && ['trustee', 'hoa', 'court', 'irs'].includes(d.kind) && stageOf(d) === 'contract' && !paidIn(p, d) && !p.dates.some((x) => sameDate(x, 'Sale day') && !!x.when) && !ln.some((x) => /^Next:/.test(x))) ln.splice(1, 0, 'Next: the payment, until you mark it paid; enter the Sale day to see your deadlines (see Your next action).');
      // (X1j: Arizona's and California's running decision rows, as their steps word them.)
      let leadAlso = false;
      { const lead = cancelLeadRow(d, p, now, stageOf(d)); const k = ln.findIndex((x) => /^Next:/.test(x)); const azShut = d.state === 'AZ' && isOffer(d) && (['closed', 'owned'].includes(stageOf(d)) || closingDone);
        const rel = (w: string) => ((n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? `${-n} day${n === -1 ? '' : 's'} ago` : `in ${n} days`))(Math.round((Date.parse(`${w}T12:00:00Z`) - Date.parse(`${todayHere}T12:00:00Z`)) / 864e5));
        // (CX9-F1: a cancel-by day on a Sunday or an Arizona holiday, passed, through the day it may run to, A.R.S. 1-243(A), 1-301, 1-303.)
        if (k >= 0 && lead && d.state === 'AZ' && lead.when < todayHere) { const nx = stateNextDay('AZ', lead.when); if (nx) ln[k] = `Next: your right to ${azShut ? 'rescind' : 'cancel'} over the affidavit of disclosure ended ${prettyDay(lead.when)}, to be safe*; it may run to ${nx === todayHere ? `today (${prettyDay(nx)})` : prettyDay(nx)}*: see Your next action.`; }
        // (X1k, CL10-4: the decide-by day named, with its date, as the step words it.)
        else if (k >= 0 && lead && d.state === 'AZ') ln[k] = azShut ? `Next: ask your attorney by ${prettyDay(lead.when)} (${rel(lead.when)}) whether you can still rescind over the affidavit of disclosure*: see Your next action.` : `Next: decide by ${prettyDay(lead.when)} (${rel(lead.when)}) whether to cancel over the affidavit of disclosure: see Your next action.`;
        // (X1k, CL10-9: California's names its decide-by days, from the received day on, as the step does.)
        else if (k >= 0 && lead && d.state === 'CA') { const d3 = plusDaysP(lead.when, 3); const d5 = plusDaysP(lead.when, 5); const caShut = ['closed', 'owned'].includes(stageOf(d)) || closingDone; const reo = d.kind === 'reo' ? 'if its seller isn’t exempt, ' : '';
          ln[k] = caShut ? `Next: ${reo}ask your attorney now (by ${todayHere <= d3 ? `${prettyDay(d3)} if it was handed to you, ${prettyDay(d5)} at the latest` : `${prettyDay(d5)} at the latest, if it was mailed or sent electronically`}) whether you can still cancel over the Transfer Disclosure Statement*: see Your next action.`
            : `Next: ${reo}decide on the Transfer Disclosure Statement by ${todayHere <= d3 ? `${prettyDay(d3)} if it was handed to you, ${prettyDay(d5)} at the latest` : `${prettyDay(d5)} at the latest, if it was mailed or sent electronically`}: see Your next action.`; }
        // (CLX9-4: on a closed deal, the statute's word, as its step.)
        else if (k >= 0 && azShut) ln[k] = ln[k].replace(/^Next: your right to cancel over the affidavit of disclosure ended/, 'Next: your right to rescind over the affidavit of disclosure ended');
        // (X1k, T10-4: after a moved day has passed too, both days stay named, as the step names them.)
        if (k >= 0 && !lead && d.state === 'AZ' && isOffer(d)) { const r = p.dates.find((x) => !x.own && !x.resolved && sameDate(x, AZ_LAND_CAME_ROW) && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when < todayHere); const nx = r ? stateNextDay('AZ', r.when) : ''; if (r && nx && nx < todayHere && /^Next: your right to (cancel|rescind) over the affidavit of disclosure ended/.test(ln[k])) ln[k] = ln[k].replace(`(${prettyDay(r.when)})`, `(${prettyDay(r.when)}; it may have run to ${prettyDay(nx)}*)`); }
        // (CLX9-1, TX9-F1: the closing a week or less away while the decision leads: named on the Next line too. X1k, CL10-4:
        //  with the contract's other open rows due tomorrow, today or passed, in date order, each with its date.)
        if (k >= 0 && lead && stageOf(d) === 'contract' && isOffer(d) && !closingDone) {
          const cl = p.dates.filter((x) => !x.own && !x.resolved && sameEvent(x, 'Closing') && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when >= todayHere).map((x) => x.when).sort()[0] ?? ''; const left = cl ? Math.round((Date.parse(`${cl}T12:00:00Z`) - Date.parse(`${todayHere}T12:00:00Z`)) / 864e5) : 99;
          const rows = alsoDueRowsFor(d, p, now, ln[k]).map((x) => ({ what: x.what.replace(/[:;,]\s*$/, ''), when: x.when, days: x.days }));
          const items = [...rows.filter((x) => !(left <= 7 && sameEvent(x, 'Closing') && x.when === cl)), ...(left <= 7 ? [{ what: 'Closing', when: cl, days: left }] : [])].sort((x, y) => x.when.localeCompare(y.when));
          if (items.length) { ln[k] = `${/[.!?”)]$/.test(ln[k].trim()) ? ln[k] : `${ln[k]}.`} Also in Key dates: ${items.map((x) => `${x.what} (${x.days < 0 ? `passed ${prettyDay(x.when)}` : `${rel(x.when)}, ${prettyDay(x.when)}`})`).join('; ')}.`; }
          leadAlso = true; } }
      // (X1k, T10-1: while the attorney follow-up after "I rescinded" or "I cancelled" leads, the Next line points to it.)
      { const k = ln.findIndex((x) => /^Next:/.test(x)); const f = rescindFollowUp(d, p, now, stageOf(d)); const line = `Next: ask your attorney what comes next after your ${p.dates.some((x) => !x.own && !!x.resolved && sameDate(x, AZ_RESCINDED_ROW)) ? 'rescission' : 'cancellation'} note: see Your next action.`;
        if (k >= 0 && f) ln[k] = line;
        // (X1l, CL11-6: a closed or owned deal with no Next line of its own: the follow-up gets one, in place of "All dated items are
        //  marked handled." or "Nothing else is due now.", so Key dates isn't shown complete while the follow-up waits.)
        else if (f) { const j = ln.findIndex((x) => x === 'All dated items are marked handled.' || x === 'Nothing else is due now.'); if (j >= 0) ln[j] = line; else { const m = ln.findIndex((x) => /^(Later|Still to add|Usual dates|To finish|Every date entered)/.test(x)); ln.splice(m >= 0 ? m : ln.length, 0, line); } } }
      // (Under contract: the contract's other open deadlines due tomorrow, today or passed are named on the Next line too.)
      { const k = ln.findIndex((x) => /^Next:/.test(x)); if (k >= 0 && !leadAlso) { const add = alsoDueText(d, p, now, ln[k]); if (add) ln[k] = (/[.!?”)]$/.test(ln[k].trim()) ? ln[k] : `${ln[k]}.`) + add; } }
      /* (X1p, CC15-1, T15-3, CL15-5: Arizona court: the owner's period, then the lien creditors' turns, A.R.S. 12-1282(C)) */ { const k = ln.findIndex((x) => /^Next:/.test(x)); if (k >= 0) ln[k] = azOwnerNext(d, ln[k], effEnd); }
      return tickShown && !waiting && p.calendarReviewedFor !== stageOf(d) && !keyDatesDone(p) && keyDatesDone({ ...p, calendarReviewedFor: stageOf(d) }) ? [...ln, `To finish this part, check the box “I checked every deadline for this stage” in Key dates once the dates match ${offer ? 'your signed contract' : 'the official notices'}.`] : ln; })();
  out.push({
    key: 'dates',
    title: 'Key dates',
    // (A deal you passed on, or that was redeemed and repaid, has no stage left to review its calendar for.)
    // (While a deal is open, a past deadline still unanswered keeps Key dates in progress, on the page and in the download.)
    status: keyDatesDone(p) && !datesWaiting ? 'done' : dated.length ? 'started' : 'missing',
    lines: datesLines,
    hold: datesWaiting,
  });

  // 4. Cash needed, by when (from the deal's own strategy)
  const strategy = STRATEGY_LABEL[d.plan];
  const strategyLine = liveIn(d) && d.plan === 'rent' ? 'a duplex, triplex or fourplex where you’ll live in one unit and rent the others (worked out in Analyze’s Buy and hold tab)' : strategy;
  const cash: string[] = [];
  if (offer) {
    const earnestBack = p.dates.find((x) => sameDate(x, EARNEST_BACK) && !!x.resolved);
    // (Sent: its row ticked, or the roadmap's deposit step marked done for this property, as the deposit-back task counts it.)
    const earnestSent = dealProgress(`analyzed:${d.id}`).done.includes('deposit') || p.dates.some((x) => (sameEvent(x, 'Earnest money due') || sameDate(x, 'Earnest money')) && !!x.resolved);
    cash.push(p.earnest ? (stageOf(d) === 'passed' && !finishedDeal(d) ? (earnestBack ? `Earnest money: ${money(p.earnest)} (returned by escrow${earnestBack.when ? ` on ${prettyDay(earnestBack.when)}` : ''})` : /* (X1l, T11-1: a purchase undone after it reached its closing: no escrow release to ask for) */ reachedClosing(p) ? `Earnest money: ${money(p.earnest)} (${purchaseUndone(p) ? 'the purchase reached its closing before it was undone: whether and how what you paid comes back is part of the settlement your attorney works out*' : 'the purchase reached its closing, where earnest money is usually credited toward the price; confirm with your title or escrow professional'})` : earnestSent ? `Earnest money: ${money(p.earnest)} (if you cancelled in time, ask escrow to return it*)` : `Earnest money: ${money(p.earnest)} planned, not marked sent (if you did send it, add an “Earnest money due” date under Key dates, mark it handled and ask escrow to return it*)`) : ['closed', 'owned'].includes(stageOf(d)) || finishedDeal(d) ? `Earnest money: ${money(p.earnest)} (paid; credited at closing per your closing statement)` : `By the contract’s deposit deadline: ${money(p.earnest)} earnest money`) : stageOf(d) === 'passed' && earnestBack ? `Earnest money: returned by escrow${earnestBack.when ? ` on ${prettyDay(earnestBack.when)}` : ''} (the amount isn’t entered)` : stageOf(d) === 'passed' && earnestSent && reachedClosing(p) ? `Earnest money: sent, amount not entered (${purchaseUndone(p) ? 'the purchase reached its closing before it was undone: whether and how what you paid comes back is part of the settlement your attorney works out*' : 'the purchase reached its closing, where earnest money is usually credited toward the price; confirm with your title or escrow professional'})` : stageOf(d) === 'passed' && earnestSent ? 'Earnest money: sent, amount not entered (if you cancelled in time, ask escrow to return it*)' : p.dates.some((x) => sameEvent(x, 'Earnest money due') && x.resolved) ? 'Earnest money: sent (the amount isn’t entered; add it under Earnest money deposit)' : (['closed', 'owned'].includes(stageOf(d)) || finishedDeal(d)) && earnestSent ? 'Earnest money: sent, amount not entered (credited at closing per your closing statement)' : stageOf(d) === 'passed' || ['closed', 'owned'].includes(stageOf(d)) || finishedDeal(d) ? 'Earnest money: none recorded' : 'By the contract’s deposit deadline: earnest money (enter it in the Cash part of the packet)');
    if (p.optionFee && d.state === 'TX') cash.push(`By the contract's fee deadline, if applicable: ${money(p.optionFee)} option fee, recorded separately from earnest money.`);
    if (!['closed', 'owned', 'passed'].includes(stageOf(d)) && !finishedDeal(d)) cash.push(d.state === 'TX' ? 'A deposit or fee may be credited toward the purchase. Confirm its treatment with your title or escrow professional; do not add an amount twice.' : 'Your earnest money is usually credited toward the purchase at closing. Confirm with your title or escrow professional; don’t count it twice.');
  }
  else if (p.earnest) cash.push(`Before the sale: ${money(p.earnest)} bidder deposit`);
  // Washoe County publishes its tax sale's deposit and payment terms (Treasurer's FAQ, checked 2026-11-03).
  const washoeTax = !offer && d.kind === 'taxSale' && d.state === 'NV' && d.county === 'Washoe';
  if (!offer && d.kind === 'taxSale' && d.state === 'NV' && d.county === 'Clark') cash.push(`Clark County’s tax sale terms (Treasurer’s notice): a $5,000 registration deposit in certified funds, due with your registration form before the sale (the notice gives the date); if you win, the rest of the price (the deposit is credited) by 1:00 p.m. Nevada time on the sale day (4:30 p.m. for a parcel re-auctioned at 2:00 p.m.; the Treasurer’s notice sets the exact times), in cash, cashier’s check, wire or money order. Confirm them in the sale notice.${treasurerGave(p) ? ` The Treasurer gave you a later payment date in writing (${prettyDay(p.dates.find((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved)!.when)}): that date replaces the deadline above.` : ''}`);
  if (washoeTax) cash.push(`Washoe County’s tax sale terms (Treasurer’s FAQ): a $500 pre-bid deposit in certified funds when you register; if you win, a $500 non-refundable deposit (the FAQ doesn’t say whether it’s the pre-bid deposit)* and the balance by 5:00 p.m. Nevada time the day after the sale, in cash, cashier’s check, certified check or money order. Confirm them in the sale notice.${treasurerGave(p) ? ` The Treasurer gave you a later payment date in writing (${prettyDay(p.dates.find((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved)!.when)}): that date replaces the deadline above.` : ''}`);
  // Washoe's balance is due the day after the sale, not all on sale day.
  // Eureka's sealed bids: the full payment goes in with the bid, by the notice's deadline (before the sale).
  const sealed = !offer && sealedBid(d);
  // After a win the sale day has passed: the bid is due by the sale's payment deadline, or already paid.
  const wonPhase = !offer ? pricePhase(d) : null;
  // An open Payment deadline row whose date has passed: said as overdue, not as still ahead.
  const payPassed = wonPhase === 'owed' ? p.dates.find((x) => sameDate(x, 'Payment deadline') && !x.resolved && !!x.when && !lienRowUnsure(d, p, x) && (d.state === 'NV' && (d.kind === 'taxSale' || d.kind === 'lien') ? washoeOpenDay(d, x.when) : x.when) < todayHere) : undefined;
  const saleDay = (at: string, amount: number, end = '') => wonPhase === 'paid' && sealed
    ? `Paid with your sealed bid: ${at} (the full bid; check the receipt or card charge)${end}`
    : wonPhase === 'paid'
    ? `Paid: ${at}, plus any buyer’s premium (check the amount against your receipt)${end}`
    : payPassed
    ? `The sale’s payment deadline (${prettyDay(payPassed.when!)}) has passed, and ${at} isn’t marked paid (what to do is at the top)${end || '.'}`
    : wonPhase === 'owed'
    ? `By the sale’s payment deadline (see Key dates), at ${at}: ${money(amount)} (the full amount, plus any buyer’s premium, in the form the sale requires)${end}`
    : sealed
    ? `With your sealed bid, by the notice’s deadline (usually 4 p.m. the day before the sale*), at ${at}: ${money(amount)} (the full bid, in the form the notice allows)${end}`
    : washoeTax
    ? `By 5:00 p.m. the day after the sale, at ${at}: ${money(amount)} (the full amount by then, in the form the sale requires; see the deposit terms above)${end}`
    : d.state === 'NV' && d.kind === 'irs'
    ? `By the IRS notice of sale’s terms, at ${at}: ${money(amount)} (in full when your bid is accepted, or, if the notice allows deferred payment, the first payment then and the rest within 1 month of the sale)${end}`
    : d.state === 'NV' && d.kind === 'court'
    ? `By the terms in the sheriff’s notice of sale (usually at the sale*), at ${at}: ${money(amount)} (the full bid, in the form the notice allows)${end}`
    : d.state === 'NV' && d.kind === 'taxSale' && d.county !== 'Clark'
    ? `By the deadline in the Treasurer’s sale notice or the online sale’s terms, at ${at}: ${money(amount)} (bid plus any buyer’s premium, in the form the sale requires)${end}`
    : `On sale day, at ${at}: ${money(amount)} (bid plus any buyer’s premium, in the form the sale requires)${end}`;
  let need = 0;
  // The price `need` is figured at, so the investable-cash line after the what-if says which price it means.
  let needAt = '';
  if (rent) {
    if (rent.refi) {
      // A refinance comes later, if at all: until then every dollar of the price and costs is your cash.
      need = rent.allIn;
      needAt = (fixedPriceName(d) === 'the price you paid' ? `At the ${money(rent.price)} you paid` : fixedPriceName(d) ? `At ${fixedPriceName(d)} of ${money(rent.price)}` : `At a ${money(rent.price)} price`);
      cash.push(`From sale day until the refinance closes, all in: ${money(rent.allIn)} at ${fixedPriceName(d) ? `${fixedPriceName(d)}, ${money(rent.price)}` : `a ${money(rent.price)} price`} (from ${strategy}: bid, buying costs and repairs)`);
      cash.push(rent.exampleValue ? `After a refinance: not this property’s yet (${refiValueWords(rent.refiValue)}). Enter the value after repairs in Buy and hold to see what a refinance would return.` : `After a refinance, if approved: ${rent.cashIn > 0 ? `${money(rent.cashIn)} of your cash left in` : 'the loan returns all your cash'}`);
    } else {
      need = rent.cashIn;
      needAt = (fixedPriceName(d) === 'the price you paid' ? `At the ${money(rent.price)} you paid` : fixedPriceName(d) ? `At ${fixedPriceName(d)} of ${money(rent.price)}` : `At a ${money(rent.price)} price`);
      if (offer) {
        // Bought (or finished): the closing statement has the real figures.
        const boughtIt = ['closed', 'owned'].includes(stageOf(d)) || finishedDeal(d);
        const acquisition = Math.max(0, rent.cashIn - rent.repairs - rent.possession);
        cash.push(`Acquisition cash estimate at a ${money(rent.price)} price, before deposit credits: ${money(acquisition)} (${rent.noLoan ? 'the price and modeled buying costs, paying cash' : 'down payment and modeled purchase/loan costs'}; excludes repairs, possession costs and retained reserves).`);
        if (p.depositCredit) {
          const tx = d.state === 'TX';
          cash.push(p.depositCredit <= acquisition && p.depositCredit <= p.earnest + (tx ? p.optionFee ?? 0 : 0)
            ? `After ${money(p.depositCredit)} of confirmed ${tx ? 'deposit/fee' : 'deposit'} credits: ${money(acquisition - p.depositCredit)} remaining acquisition cash in this planning estimate.`
            : `Review the confirmed credit: it exceeds the recorded ${tx ? 'deposit/fee payments' : 'deposit'} or modeled acquisition cash. No remainder is calculated.`);
        }
        cash.push(`Repair spending as work is done: ${money(rent.repairs)}, including the contingency. Possession costs, if needed: ${money(rent.possession)}.`);
        cash.push(`Total modeled acquisition, repairs and possession cash: ${money(rent.cashIn)}.${boughtIt ? '' : ' This is not the amount to wire at closing.'}`);
        if (boughtIt) cash.push('Your closing statement has the actual figures.');
        else cash.push('Ask title/escrow and your lender for the actual cash to close and payment dates. Prepaid costs, escrow funding, prorations, credits and costs paid earlier can change it. ' + (liveIn(d) ? 'Carrying costs while repairs are done also need a separate budget if not included.' : 'Repair/lease-up carrying costs also need a separate budget if not included.'));
      } else cash.push(`From sale day until it’s rented, all in: ${money(rent.cashIn)} at a ${money(rent.price)} price (from ${strategy}: bid, buying costs and repairs)${rentWaitNote(d.state, d.kind, d.id) ? `. ${rentWaitNote(d.state, d.kind, d.id)} ${RENT_WAIT_ADVICE}.` : ''}`);
    }
    cash.push(rent.retained > 0 ? `Retained property reserves: ${money(rent.retained)}, kept separately from the ${money(need)} modeled cash requirement.` : liveIn(d) ? 'Savings for repairs, empty units and surprises: not entered. Set aside a separate amount for unexpected costs.' : 'Retained property reserves: not entered. Set aside a separate amount for vacancies and unexpected costs.');
    if (rent.retained > 0) need += rent.retained;
  } else if (bid?.none && !bid.at) {
    cash.push(bid.cashBlocked ? (pricePhase(d) ? `Your cash doesn’t cover the repairs and costs in ${strategy}: the deal itself could have met ${goalW} up to ${money(bid.profitBid)}, but every cost until you sell takes more than the cash you’re putting in.${pricePhase(d) !== 'agreed' ? ` Enter ${fixedPriceName(d) ?? 'your price'} in Analyze, under ${strategy}, to check the cash at it.` : ''}` : `No bid fits the cash you entered in ${strategy}: the deal itself meets ${goalW} up to ${money(bid.profitBid)}, but every cost until you sell takes more cash than you entered.`) : `No price works with the numbers you entered in ${strategy}: the costs and ${targetW} take up the whole ${money(bid.exitValue)} resale value.`);
  } else if (bid) {
    // Your own price first; the walk-away price is a separate what-if (the most you'd pay), never your price.
    const a = bid.at;
    if (a) {
      // Won or bought with only the opening bid or asking price entered: that price is a what-if, not yours, so no
      // cash or shortfall is stated at it as fact (the section asks for your price instead).
      const listedAfter = a.source === 'listed' && !!pricePhase(d) && (offer || pricePhase(d) !== 'agreed');
      need = listedAfter ? 0 : a.cashPeak;
      const at = a.source === 'yours' && fixedPriceName(d) === 'the price you paid' ? `the ${money(a.price)} you paid` : `${priceName(a.source, offer, false, d)} of ${money(a.price)}`;
      needAt = `At ${at}`;
      // Won or paid with only the opening bid entered: it isn't what you owe or paid, so ask for your winning bid instead.
      if (offer && a.source === 'listed' && pricePhase(d)) cash.push(`Enter ${fixedPriceName(d) ?? 'your price'} in Analyze, under ${strategy}, to check the cash at it.`);
      if (!offer) cash.push(a.source === 'listed' && pricePhase(d) && pricePhase(d) !== 'agreed' ? `Enter ${fixedPriceName(d) ?? 'your price'} in Analyze, under ${strategy}, to check the cash at it.` : saleDay(at, a.cashOnDay));
      cash.push(listedAfter ? `What-if, at ${at} (not your price): about ${money(a.cashPeak)} of cash through repairs and holding until it sells, under these assumptions` : `Estimated cash you’ll put in, at ${at}, under these assumptions (through repairs and holding until it sells): ${money(a.cashPeak)}`);
      if (a.cashLeft < a.cashPeak) cash.push(`Left in once the loan funds, at ${at}: ${money(a.cashLeft)}`);
    } else {
      if (pricePhase(d) && pricePhase(d) !== 'agreed') {
        // Won or bought with no price entered: no cash comparison at the plan's most (it isn't what you owe or paid).
        cash.push(`Enter ${fixedPriceName(d) ?? 'your price'} in Analyze, under ${strategy}, to check the cash at it.`);
      } else {
        need = bid.cashPeak;
        needAt = `At your walk-away price of ${money(bid.maxBid)}`;
        cash.push(`No ${offer ? 'offer or asking price' : 'bid or opening bid'} entered yet: add it in ${strategy} to see the cash at your own price.`);
      }
    }
    // A walk-away price below the opening bid (or asking price) is no price you could pay: say so instead of a what-if.
    if (!bid.none && a?.source === 'listed' && bid.maxBid < a.price && pricePhase(d) && (offer || pricePhase(d) !== 'agreed')) {
      cash.push(`At the ${offer ? 'asking price' : 'opening bid'} of ${money(a.price)} this plan misses ${goalW}: the most it could ${pricePhase(d) === 'agreed' ? 'pay' : 'have paid'} is ${money(bid.maxBid)}. Enter ${fixedPriceName(d) ?? 'your price'} in Analyze, under ${strategy}, to check the cash at it.`);
    } else if (!bid.none && a?.source === 'listed' && bid.maxBid < a.price) {
      cash.push(`No ${offer ? 'offer at or above the asking price' : 'bid at or above the opening bid'} of ${money(a.price)} ${a.profit >= bid.target && bid.limitedBy === 'cash' ? 'fits your cash' : `meets ${goalW}`} as entered: the most that would is ${money(bid.maxBid)}, below it.`);
    } else if (!bid.none && pricePhase(d) && a?.source === 'yours' && bid.limitedBy === 'cash' && bid.maxBid < a.price && bid.profitBid >= a.price) {
      // After a win, a cash-capped what-if far under your price reads as broken math: name the cash instead.
      cash.push(`Leaving your cash aside, the deal itself could have met ${goalW} at prices up to ${money(bid.profitBid)}: at your price, your cash is what’s short.`);
    } else if (!bid.none) {
      const what = `What-if, at your walk-away price of ${money(bid.maxBid)} (the most you could ${fixedPriceName(d) && fixedPriceName(d) !== 'the agreed price' ? 'have paid' : 'pay'}, not your price)`;
      cash.push(offer ? `${what}: estimated cash you’d put in ${money(bid.cashPeak)}` : `${what}: ${money(bid.cashOnDay)} ${sealed ? (wonPhase ? 'with your sealed bid' : 'with your sealed bid, before the sale') : wonPhase ? 'at the sale' : washoeTax ? 'by 5:00 p.m. the day after the sale' : d.state === 'NV' && d.kind === 'irs' ? 'by the IRS notice’s terms' : d.state === 'NV' && d.kind === 'court' ? 'by the sheriff’s notice terms' : d.state === 'NV' && d.kind === 'taxSale' && d.county !== 'Clark' ? 'by the Treasurer’s notice deadline' : 'on sale day'}; estimated cash you’d put in ${money(bid.cashPeak)}`);
      // As Fix and sell says in red: with no cash entered there, the walk-away price can need more than My plan's cash.
      if (!pricePhase(d) && bid.at && bid.at.cashPeak <= profile.investable && !(bid.cashLimit > 0) && !bid.cashTyped && profile.investable > 0 && bid.cashPeak > profile.investable) cash.push(`That walk-away price needs ${money(bid.cashPeak - profile.investable)} more than the ${money(profile.investable)} of investable cash in My plan: ${offer ? 'offer only what fits your cash' : `enter the cash you can bring in ${strategy} to cap the bid at what you have`}.`);
    }
    if (bid.unentered.length) cash.push(`Doesn’t include costs still at $0 because not entered: ${bid.unentered.join('; ')}.`);
    if (bid.financed) cash.push(DRAW_NOTE);
  } else if (commercial?.at) {
    const a = commercial.at;
    need = commercial.atNeed ?? (!offer && a.loan > 0 ? a.allIn : a.cashIn);
    needAt = fixedPriceName(d) === 'the price you paid' ? `At the ${money(a.price)} you paid` : `At ${fixedPriceName(d) ?? 'your actual price'} of ${money(a.price)}`;
    if (!offer) cash.push(saleDay(`${fixedPriceName(d) ?? 'your bid'} of ${money(a.price)}`, commercial.atSaleDay ?? a.price, '.'));
    cash.push(`${needAt}: ${money(need)} needed ${!offer && a.loan > 0 ? 'before a refinance closes (loan fees are paid at refinancing)' : a.loan > 0 ? 'from your own cash, including the loan’s points and fees' : 'from your own cash'}.`);
  } else if (commercial?.noTarget) {
    cash.push(commercialNoTarget(strategy, commercial.overCap));
  } else if (commercial?.noRealistic) {
    cash.push(`No realistic ${offer ? 'offer' : 'bid'} fits the cash you entered in ${strategy}: ${commercial.none ? 'it doesn’t cover the repairs and costs, before any price' : commercial.hasLoan ? `with what’s left for the down payment, the most you could pay is about ${money(commercial.maxBid)}` : `it covers the costs but leaves only about ${money(commercial.maxBid)} for the price`}. ${noRealisticAdvice(offer, !!commercial.hasLoan)}${pricePhase(d) && pricePhase(d) !== 'agreed' && !commercial.at ? ` Enter ${fixedPriceName(d) ?? 'your price'} in Analyze, under ${strategy}, to check the cash at it.` : ''}`);
  } else if (commercial?.none && commercial.weakSupported) {
    cash.push(`The income supports a price of only about ${money(commercial.weakSupported)}, far below the value, and ${pricePhase(d) ? 'the cash you’re putting in' : `the cash you entered in ${strategy}`} doesn’t cover the costs either. Check the rent and costs, or skip this one.`);
  } else if (commercial?.none && commercial.loanTooBig) {
    cash.push(`The refinance you entered costs more a year than the property earns, so no price works with that loan. Try a smaller loan, or run it all cash (in ${strategy}).`);
  } else if (commercial?.none && !(commercial.capPct > 0)) {
    cash.push(`No price works with the income, costs and loan you entered in ${strategy}.`);
  } else if (commercial?.none) {
    cash.push(`No price meets ${commercial.capTyped ? 'your' : 'our example'} ${commercial.capPct}% return on cost with the income and costs you entered in ${strategy}.`);
  } else if (commercial) {
    if (pricePhase(d) && pricePhase(d) !== 'agreed') {
      // Won or bought with no price entered: the plan's most isn't what you owe or paid, so ask for your price.
      cash.push(`Enter ${fixedPriceName(d) ?? 'your price'} in Analyze, under ${strategy}, to check the cash at it.`);
      cash.push(`What-if, at the most this plan could have paid (${money(commercial.maxBid)}, not your price): all in ${money(commercial.allIn)} (from ${strategy})`);
    } else {
    need = commercial.refi ? commercial.allIn : commercial.cashLeft;
    needAt = `At your highest price of ${money(commercial.maxBid)}`;
    if (!offer && (commercial.saleDay ?? 0) > 0) cash.push(saleDay(`your highest price of ${money(commercial.maxBid)}`, commercial.saleDay!, '.'));
    cash.push(commercial.refi
      ? `All in at your highest price, until a refinance closes: ${money(commercial.allIn)}; after a refinance, if approved: ${commercial.cashLeft < 0 ? `none left in (it returns all your cash and ${money(-commercial.cashLeft)} more)` : `${money(commercial.cashLeft)} left in`} (from ${strategy})`
      : `All in at your highest price: ${money(commercial.allIn)}, with ${money(commercial.cashLeft)} of your own cash left in (from ${strategy})`);
    }
  } else if (lien) {
    need = lien.price + lien.fees;
    needAt = 'For the certificate';
    cash.push(paidAtWin(d) || ['closed', 'owned'].includes(stageOf(d)) ? `Certificate price ${money(lien.price)} plus fees ${money(lien.fees)}: ${money(need)}, paid (keep the receipt).` : `Certificate price ${money(lien.price)} plus fees ${money(lien.fees)}: ${money(need)}, ${d.state === 'NV' && (d.county === 'Clark' || d.county === 'Washoe') ? `due by 10:00 a.m. Nevada time the ${d.county === 'Clark' ? 'business day' : 'day'} after the sale (${d.county} County Treasurer; confirm it in the notice of sale)` : d.state === 'AZ' ? 'due by the date the county treasurer sets, no later than 15 days after the sale closes (A.R.S. 42-18116); confirm it in the county’s sale terms' : d.state === 'NV' ? 'due before 10 a.m. Nevada time the day after the sale unless the notice of sale says otherwise* (NRS 271.560)' : 'due by the sale’s payment deadline (confirm the deadline and method in the county’s sale terms)'}.`);
  } else if (d.plan === 'lien') {
    cash.push('The certificate price and fees, from the Lien certificate calculator in Analyze.');
  } else if (flipNeedsRepairs(d)) {
    cash.push(REPAIRS_NEEDED(strategy));
  } else {
    cash.push(sidState(d) === 'void' ? 'Not needed: the sale is void.' : `Run ${strategy} in Analyze to see the cash this deal needs.`);
  }
  // The same limit the calculator uses: the cash you entered there, else My plan's investable cash.
  const entered = rent?.cashLimit || bid?.cashLimit || commercial?.cashLimit || 0;
  const typedNoLimit = !(entered > 0) && (rent?.cashTyped || bid?.cashTyped || commercial?.cashTyped || false);
  const limit = entered > 0 ? entered : typedNoLimit ? 0 : profile.investable;
  const limitWord = entered > 0 ? (pricePhase(d) ? 'the cash you’re putting in' : `the cash you entered in ${strategy}`) : 'your investable cash';
  if (limit > 0 && need > 0) cash.push(need > limit ? pricePhase(d) && !(bid?.at && bid.at.source !== 'yours') ? `${needAt}, the ${money(need)} this needs is ${money(need - limit)} more than ${limitWord}. ${pricePhase(d) === 'paid' && entered > 0 ? `Update your cash in ${strategy} with what you actually put in.` : pricePhase(d) === 'owed' ? owedWords(bid?.at?.source === 'yours' ? bid.at.price : commercial?.at?.price ?? rent?.price ?? 0, limit, limitWord, { ...settledCtx(d), overdueSaid: !!payPassed }) : cashShortAfter(pricePhase(d)!, { ...settledCtx(d), overdueSaid: !!payPassed })}` : pricePhase(d) ? `${needAt}, the ${money(need)} this needs is ${money(need - limit)} more than ${limitWord}. Enter ${fixedPriceName(d) ?? 'your price'} in Analyze, under ${strategy}, to check the cash at it.` : `${needAt}, the ${money(need)} you’d put in is ${money(need - limit)} more than ${limitWord}: the deal doesn’t fit as entered. ${d.stage && !['researching', 'offer', 'passed'].includes(d.stage) ? `Check that you have it, or ${entered > 0 ? `update the cash in ${strategy}` : 'update My plan'}.` : `Skip this one, or ${entered > 0 ? `raise the cash in ${strategy}` : 'update My plan'} if you have more.`}` : `${needAt}, that leaves ${pricePhase(d) && entered > 0 ? `${money(limit - Math.round(need))} of your ${money(limit)} unused` : `${money(limit - Math.round(need))} unallocated from ${limitWord}`}${rent?.retained ? ', after the reserves you keep (above)' : ''}.`);
  // Asked once: a second 'Enter your winning bid … to check/see …' in the same section is dropped.
  { const ask = /(?:^| )Enter [^.]+ in [^.]+ to (?:check|see) [^.]+\./; let asked = false; for (let k = 0; k < cash.length; k++) if (ask.test(cash[k])) { if (asked) cash[k] = cash[k].replace(ask, '').trim(); asked = true; } for (let k = cash.length - 1; k >= 0; k--) if (!cash[k]) cash.splice(k, 1); }
  const hasNums = hasSavedNumbers({ rent, bid, commercial, lien });
  out.push({ key: 'cash', title: 'Cash you’ll need, and when', doneLabel: 'Calculated (not verified)', status: hasNums && !bid?.unentered.length && (!offer || p.earnest) ? 'done' : hasNums || p.earnest || flipNeedsRepairs(d) ? 'started' : 'missing', lines: redeemedDeal(d) ? [redeemedNote(d)] : stageOf(d) === 'passed' ? passedCash(cash, d) : cash.map((t) => settledWords(t, pricePhase(d), settledCtx(d))), fix: hasNums ? undefined : { label: `${strategy} in Analyze`, href: '#/analyze' } });

  // 5. Numbers: base and downside, for the deal's strategy only
  const nums: string[] = ['Returns, profit and cash flow are before income tax; personal taxes and depreciation are not included.', `Strategy: ${strategyLine}. These are the numbers you saved in its calculator; other strategies’ calculators aren’t counted.`];
  // You plan to live in one unit: a monthly loss is what living in your unit costs you (as Keep and rent and My deals say).
  const living = !!rent && offer && liveIn(d);
  if (rent && living) {
    nums.push(`${priceName('yours', true, true, d)}${fixedPriceName(d) ? '' : ' (your actual price)'}: ${money(rent.price)} → ${Math.round(Math.abs(rent.monthly)) === 0 ? 'the other units’ rent about breaks even with every cost' : rent.monthly < 0 ? `living in your unit costs you about ${money(-rent.monthly)} a month${rent.noRent ? '' : ' after the other units’ rent'}${rent.noRent ? `, plus your own upkeep (about ${money(rent.price * 0.01 / 12)} a month at 1% of the price a year*)` : ''}` : `the other units’ rent covers every cost, with about ${money(rent.monthly)} a month to spare`}${rent.mi > 0 ? `, before mortgage insurance (about ${money(rent.mi)} a month on an FHA loan; not counted)` : ''}. Compare that with what you pay to live where you are now; the return target is an investor’s yardstick.`);
    for (const s of rent.stress.slice(1)) nums.push(`  If ${s.label.toLowerCase().replace(/^takes /, 'it takes ')}: ${s.monthly < 0 ? `living in your unit costs about ${money(-s.monthly)} a month` : `${money(s.monthly)} a month to spare`}`);
  } else if (rent) {
    nums.push(`${priceName('yours', offer, true, d)}${fixedPriceName(d) ? '' : ' (your actual price)'}: ${money(rent.price)} → monthly cash flow ${money(rent.monthly)}${rent.exampleValue ? ` (${refiValueWords(rent.refiValue)})` : rent.refi ? ' after the refinance' : ''}; ${rent.exampleValue && rent.refiValue > 0 ? 'return not shown until you enter the value after repairs' : rent.cashOnCash === null ? 'all your cash back' : `${capText(rent.cashOnCash, rent.target)}% a year on your cash`} (${rent.targetTyped ? 'your' : 'our example'} target ${rent.target}%)${rent.coverageShort ? `; income coverage under ${rent.dscrTyped ? 'your' : 'our example'} ${rent.minDscr}× minimum` : ''}`);
    for (const s of rent.stress.slice(1)) nums.push(`  If ${s.label.toLowerCase().replace(/^takes /, 'it takes ')}: ${money(s.monthly)} a month`);
    if (rent.loanHigh) nums.push('Loans for a property you won’t live in usually need 15% to 25% down,* so this loan may be more than a lender would make: ask your lender for their figure. Mortgage insurance isn’t included in these payments either.');
    else if (rent.miLeftOut) nums.push('Mortgage insurance, which most loans add with under 20% down, isn’t included in these payments: ask your lender for it.');
  }
  if (bid) {
    const a = bid.at;
    if (a) nums.push(`${priceName(a.source, offer, true, d)}${a.source === 'yours' && fixedPriceName(d) ? '' : ` (${a.source === 'yours' ? 'your actual price' : offer && !pricePhase(d) ? 'used until you enter your own offer' : pricePhase(d) && (offer || pricePhase(d) !== 'agreed') ? 'a what-if, not your price' : 'the lowest you could pay, used until you enter your own bid'})`}: ${money(a.price)} → estimated profit ${money(a.profit)} (${bid.noTarget ? 'no profit target set yet' : `${bid.targetTyped ? 'your target' : 'our example target'} ${money(bid.target)}`}${a.profit < bid.target ? (bid.noTarget ? ', below break-even' : ', so it falls short') : ''}), based on a ${money(bid.exitValue)} resale value`);
    const belowOpening = !bid.none && a?.source === 'listed' && bid.maxBid < a.price;
    nums.push(bid.none && bid.cashBlocked ? (pricePhase(d) ? `Your cash doesn’t cover the repairs and costs: the deal itself could have met ${goalW} up to ${money(bid.profitBid)}, but every cost until you sell takes more than the cash you’re putting in` : `No bid fits the cash you entered: the deal itself meets ${goalW} up to ${money(bid.profitBid)}, but every cost until you sell takes more cash than that`) : bid.none ? `No price works at a ${money(bid.exitValue)} resale value with these costs and ${targetW}` : pricePhase(d) && a?.source === 'yours' && bid.limitedBy === 'cash' && bid.maxBid < a.price && bid.profitBid >= a.price ? `Leaving your cash aside, the deal itself could have met ${goalW} at prices up to ${money(bid.profitBid)}: at your price, your cash is what’s short` : `What-if: walk-away price ${money(bid.maxBid)}, ${bid.limitedBy === 'cash' ? `the most your cash covers with every cost until you sell (${goalW} alone allows ${money(bid.profitBid)})` : `the most you could ${fixedPriceName(d) && fixedPriceName(d) !== 'the agreed price' ? 'have paid' : 'pay'} and still meet ${goalW}`} (not your actual price)${a ? '' : `, based on a ${money(bid.exitValue)} resale value`}${belowOpening ? `. That’s below the ${offer ? 'asking price' : 'opening bid'} of ${money(a!.price)}, so ${pricePhase(d) && pricePhase(d) !== 'agreed' ? `at the ${offer ? 'asking price' : 'opening bid'} this plan would have missed ${goalW}` : a!.profit >= bid.target && bid.limitedBy === 'cash' ? 'your cash doesn’t cover this deal' : `this deal doesn’t meet ${goalW}`}${pricePhase(d) && pricePhase(d) !== 'agreed' ? '' : ' as entered'}` : ''}`);
    if (bid.redeem && !bid.redeem.who) nums.push(`Built on a ${bid.redeem.months}-month wait you typed as a what-if. ${noRedemptionWords(d)} Check the sale terms with the official seller or an attorney.`);
    // Your own wait, under every period the law sets for this sale: said once, with the shortest.
    const shorter = bid?.redeem?.shortest ? ` That’s shorter than any redemption period the law sets for this sale (the shortest is ${shortestRedemptionWords(d, true)}):* someone can still redeem until it ends.` : '';
    if (bid?.redeem && bid.redeem.who && !(bid.redeem.price > 0) && !redemptionPast(d) && !redeemedDeal(d)) nums.push(bid.redeem.shortest ? `Built on ${waitWords(bid.redeem.months)}.${shorter}` : `Built on a ${bid.redeem.months}-month redemption wait: ${bid.redeem.who} can redeem until it ends.`);
    else if (bid.redeem && bid.redeem.who && !redemptionPast(d) && !redeemedDeal(d)) { const x = bid.redeem; nums.push(`Built on a ${x.months}-month redemption wait.${shorter} If ${x.who} redeems at its end, you’d get back about ${money(x.repaid)}* ${x.source !== 'walk' && !offer && fixedPriceName(d) ? `on your ${money(x.price)} winning bid` : `on a ${money(x.price)} ${offer ? 'offer' : 'bid'}`}${x.source === 'walk' ? (pricePhase(d) && pricePhase(d) !== 'agreed' ? ' (the most this plan could have paid, not your price)' : ' (your walk-away price)') : ''}, having spent about ${money(x.spent)}: about ${money(Math.abs(x.net))} ${x.net < 0 ? 'short' : 'ahead'} (Fix and sell shows how).`); }
    if (bid.unentered.length) nums.push(`Still $0 because not entered: ${bid.unentered.join('; ')}. Until you enter them (or type 0 where there truly is none), these numbers and the downside cases below don’t count them.`);
    const floor = a?.source === 'listed' ? a.price : 0;
    for (const s of bid.stress.slice(1)) {
      const walk = s.maxBid > 0 && floor > 0 && s.maxBid < floor ? `below the ${offer ? 'asking price' : 'opening bid'} (walk-away price ${money(s.maxBid)})` : s.maxBid > 0 ? `walk-away price ${money(s.maxBid)}` : 'no price works';
      nums.push(`  If ${s.label.toLowerCase().replace(/^takes /, 'it takes ')}: ${a && s.profit !== null ? `profit ${money(s.profit)} at ${money(a.price)}; ${walk}` : walk}`);
    }
  }
  if (commercial?.at) {
    const a = commercial.at;
    nums.push(`${priceName('yours', offer, true, d)}${fixedPriceName(d) ? '' : ' (your actual price)'}: ${money(a.price)} → monthly cash flow before income tax ${money(a.cashFlow / 12)}; ${a.cashIn < 0 ? `cash left in: none (the refinance returns all your cash and ${money(-a.cashIn)} more, if approved)` : `cash left in ${money(a.cashIn)}`}; return on total cost ${pct1(a.capOnCost, commercial.capPct)}; ${a.dscr === null ? 'no loan' : `income coverage ${dscrText(a.dscr)}× (${a.loanOk ? 'meets' : 'below'} ${commercial.dscrTyped ? 'your' : 'our example'} ${commercial.minDscr ?? 1.25}× minimum)`}`);
  }
  if (commercial?.noTarget) nums.push(commercialNoTarget(strategy, commercial.overCap));
  else if (commercial?.none && commercial.noRealistic) nums.push(`No realistic ${offer ? 'offer' : 'bid'} fits the cash you entered: it doesn’t cover the repairs and costs, before any price. ${commercial.capPct > 0 ? (pricePhase(d) ? `Leaving your cash aside, the deal could have met ${commercial.capTyped ? 'your' : 'our example'} ${commercial.capPct}% return on cost${commercial.uncapped ? ` at prices up to ${money(commercial.uncapped)}` : ''}` : `Without that cash limit the deal meets ${commercial.capTyped ? 'your' : 'our example'} ${commercial.capPct}% return on cost${commercial.uncapped ? ` up to ${money(commercial.uncapped)}` : ''}`) : pricePhase(d) ? 'Leaving your cash aside, the numbers work' : 'Without that cash limit the numbers work'}`);
  else if (commercial?.none && commercial.weakSupported) nums.push(`The income supports a price of only about ${money(commercial.weakSupported)}, far below the value, and ${pricePhase(d) ? 'the cash you’re putting in' : 'the cash you entered'} doesn’t cover the costs either`);
  else if (commercial?.none && commercial.loanTooBig) nums.push(`The refinance you entered costs more a year than the property earns, so no price works with that loan. Try a smaller loan, or run it all cash (in ${strategy})`);
  else if (commercial?.none && !(commercial.capPct > 0)) nums.push(`No price works with the income, costs and loan you entered in ${strategy}`);
  else if (commercial?.none) nums.push(`No price meets ${commercial.capTyped ? 'your' : 'our example'} ${commercial.capPct}% return on cost with the income and costs you entered`);
  else if (commercial) {
    const priceText = commercialPriceText(commercial.capPct, commercial.maxBid, commercial.limitedBy, commercial.capOnCost, offer, false, !!commercial.noRealistic, !!commercial.capTyped, !!commercial.dscrTyped);
    nums.push(/no realistic/.test(priceText) ? `${priceText}.` : `${priceText}, on ${money(commercial.noi)} a year of net operating income`);
    for (const s of commercial.noRealistic ? [] : commercial.stress) {
      // Cash sets both prices: the lower rent doesn't move it, so say so instead of repeating the same figure as news.
      const same = s.limitedBy === 'cash' && commercial.limitedBy === 'cash' && s.maxBid === commercial.maxBid;
      nums.push(`  If ${s.label.toLowerCase().replace(/^takes /, 'it takes ')}: ${s.maxBid !== null && s.maxBid > 0 ? (same ? `still ${money(s.maxBid)}, set by ${cashLimit(offer)}${pct1(s.capOnCost, commercial.capPct) ? ` (return on cost at that price: ${pct1(s.capOnCost, commercial.capPct)})` : ''}` : commercialPriceText(commercial.capPct, s.maxBid, s.limitedBy, s.capOnCost, offer, true, false, !!commercial.capTyped, !!commercial.dscrTyped)) : 'no price works'}`);
    }
  }
  if (lien) {
    const yr = (y: number | null) => (y === null ? 'no yield' : `${(y * 100).toFixed(1)}% a year`);
    if (lien.overCap) nums.push(`The interest rate entered is more than ${d.state === 'AZ' ? 'Arizona’s legal maximum of 16% a year (1.33% a month)' : 'Nevada’s 1% a month'}, so no yield is shown: enter the monthly rate in Lien certificate.`);
    if (!lien.overCap) nums.push(`Certificate ${money(lien.price)}: if paid off in ${lien.months} months, ${yr(lien.yearly)} on your cash (profit after fees ${money(lien.profit)})${lien.partMonth ? '. Washoe County says its 1% a month “will not be prorated”, so the part month may not earn its share: ask the Treasurer how it’s counted' : ''}`);
    nums.push('  Downside, if it’s never paid off: no payoff comes; your cash stays in until you enforce the lien, which usually takes an attorney and more cost.*');
    if (lien.later && !lien.overCap) nums.push(`  If it takes longer, to ${lien.later.months} months: your ${money(lien.price)} is tied up ${lien.later.months - lien.months} months more, earning ${yr(lien.later.yearly)} (profit after fees ${money(lien.later.profit)}; the yearly rate can read higher because the fees and the wait to be paid are spread over more months, but your money is tied up longer); add any later taxes or assessments you pay to protect the lien.`);
  }
  // A saved deal's state or county changed in Analyze and isn't confirmed yet: its costs still follow the old place.
  if (hasNums && !d.locationConfirmed) nums.push(UNCONFIRMED_PLACE);
  if (!hasNums && flipNeedsRepairs(d)) nums.push(REPAIRS_NEEDED(strategy));
  else if (!hasNums && d.plan === 'rent') nums.push(liveIn(d) ? `No numbers yet: enter the ${['closed', 'owned'].includes(stageOf(d)) ? (['listing', 'reo', 'short'].includes(d.kind) ? 'price you paid' : 'winning bid') : stageOf(d) === 'contract' ? (['listing', 'reo', 'short'].includes(d.kind) ? 'agreed price' : 'winning bid') : 'price you’d pay'}, and the rent from the other units (0 until you know it), in ${strategy}.` : `No numbers yet: type the property’s rent, and the ${['closed', 'owned'].includes(stageOf(d)) ? (['listing', 'reo', 'short'].includes(d.kind) ? 'price you paid' : 'winning bid') : stageOf(d) === 'contract' ? (['listing', 'reo', 'short'].includes(d.kind) ? 'agreed price' : 'winning bid') : 'price you’d pay'}, in ${strategy}. Our example rent doesn’t count.`);
  else if (!hasNums && d.plan === 'commercial') nums.push(`No numbers yet: type the building’s rent in ${strategy}. Our example rent doesn’t count.`);
  else if (!hasNums) nums.push('No numbers yet. Every figure here is your estimate until a source backs it.');
  // Done only once there's a downside to look at, not just the base case.
  const downside = !!lien || (rent && rent.stress.length > 1) || (bid && bid.stress.length > 1) || (commercial && (commercial.none || commercial.stress.length > 0));
  out.push({ key: 'numbers', title: 'Numbers: base case and downside', doneLabel: 'Calculated (not verified)', status: downside && !bid?.unentered.length ? 'done' : hasNums || flipNeedsRepairs(d) ? 'started' : 'missing', lines: redeemedDeal(d) ? [redeemedNote(d)] : nums.map((t) => settledWords(t, pricePhase(d), settledCtx(d))), fix: { label: 'Open in Analyze', href: '#/analyze' } });

  // 6. Evidence
  const areas = areasFor(d.kind, liveIn(d));
  const checked = areas.filter((a) => log.rows[a.key]?.done);
  const open = areas.map((a) => ({ a, r: log.rows[a.key] })).filter(({ r }) => r?.open?.trim() && !r.done);
  out.push({
    key: 'evidence',
    title: 'What you’ve verified, and what’s open',
    status: checked.length === areas.length ? 'done' : checked.length || open.length ? 'started' : 'missing',
    lines: [`${checked.length} of ${areas.length} areas checked${checked.length ? `: ${checked.map((x) => x.title).join(', ')}` : ''}`, ...open.map(({ a, r }) => `Open (${a.title}): ${r.open.trim()}${r.owner?.trim() ? ` (who: ${r.owner.trim()})` : ''}`), ...areas.filter((a) => !log.rows[a.key]?.done && !log.rows[a.key]?.open?.trim()).map((a) => `Not checked: ${a.title}`)],
  });

  // 7. Professionals
  const answered = p.qa.filter((x) => x.q && x.a);
  const waiting = p.qa.filter((x) => x.q && !x.a);
  out.push({
    key: 'pros',
    title: 'Questions for your professionals',
    status: answered.length && !waiting.length ? 'done' : p.qa.length ? 'started' : 'missing',
    lines: p.qa.length
      ? p.qa.filter((x) => x.q).map((x) => `${proGuideByKey(x.role as never) ? roleTitleFor(d, x.role as never) : 'Other'}: ${x.q} → ${x.a ? `${x.a}${x.on ? ` (${prettyDay(x.on)})` : ''}` : 'waiting for an answer'}`)
      : stageOf(d) === 'passed' && !finishedDeal(d) ? [sidState(d) === 'void' ? 'Nothing was recorded here before the sale.' : 'Nothing was recorded here before you passed.'] : stageOf(d) === 'contract' && !isOffer(d) ? [`Nothing was recorded here before ${beforeWhat(d)}. Add a question if you want it on file.`] : ['closed', 'owned'].includes(stageOf(d)) || finishedDeal(d) ? [`Nothing was recorded here before ${beforeWhat(d)}. Add a question if you want it on file.`] : [`Write down the question this deal raises for each of: ${teamRolesFor(d).map((k) => roleTitleFor(d, k)).join(', ')}. Add any other professional you’ll use.`],
  });

  // 8. Decision
  const gate = GATES.find((g) => g.key === log.gate);
  out.push({
    key: 'decision',
    title: 'Your decision',
    // (Passed: moving it to Passed was the decision.)
    // (Investigate, before the sale or offer: a choice with its reason, but Pass or Proceed is still to come, as Your next action says.)
    status: (gate && p.decisionWhy && !(gate.key === 'investigate' && ['researching', 'offer'].includes(stageOf(d)))) || (stageOf(d) === 'passed' && sidState(d) !== 'void' && !finishedDeal(d)) ? 'done' : gate || p.decisionWhy ? 'started' : 'missing',
    lines: [stageOf(d) === 'passed' && sidState(d) !== 'void' && !finishedDeal(d) ? (gate && gate.key === 'proceed' ? `${gate.label}; it’s now Passed` : 'Pass (you moved it to Passed)') : gate ? `${gate.label}: ${gate.when}` : ['closed', 'owned'].includes(stageOf(d)) || finishedDeal(d) || sidState(d) === 'void' || (stageOf(d) === 'contract' && !isOffer(d)) ? `No decision recorded before ${beforeWhat(d)}` : 'Not decided yet', p.decisionWhy ? `Why: ${p.decisionWhy}` : 'Why: not written yet', p.conditions ? `Still to resolve before you commit: ${p.conditions}` : 'Conditions still to resolve: none written'],
  });
  return out;
}

/**
 * The one thing to do next, with where to do it. It follows the deal's stage (dealStage.ts): a candidate you're
 * researching gets research tasks, and the accepted-offer deadlines only come up once it's under contract.
 */
export function nextAction(d: Deal, p: PacketData = loadPacket(`analyzed:${d.id}`), now = new Date()): { text: string; href?: string } {
  /* (X1p, CL15-1: the step and its “You’ll have” first, then the “Also”, as the pages order them: what the step gives is
   *  never read as the answer to the question riding on it. Still one line.) */
  const t = dealNextTask(d, p, now);
  const shown = nextActionShown(d, p, now, t);
  return { text: t.also ? `${/[.!?][”’)]*$/.test(shown) ? shown : `${shown}.`} ${t.also.text}` : shown, href: t.openDeal ? '#/analyze' : undefined };
}

/** X1o (CL14-1): My deals' Next action: nextAction's words without the step's “Also”, which the page shows as its own paragraph
 *  (the download keeps nextAction's one line). */
export function nextActionShown(d: Deal, p: PacketData = loadPacket(`analyzed:${d.id}`), now = new Date(), t: PlanTask = dealNextTask(d, p, now), linked = false): string {
  const label = withoutAlso(t, t.label);
  return t.urgent ? withoutAlso(t, t.text ?? t.label, 'text') : `${label}${/[?.!]$/.test(label) ? '' : '.'} You’ll have ${linked ? producesLinked(t) : t.produces}.`;
}
/** X1q (CL16-3): a step's “You’ll have” on a page that shows only a link to the step, not its buttons (My deals, guided
 *  Learn): the button it names is on its step, so the words never ask to press one the page doesn't have, and the tasks
 *  that follow appear there, not "here". Only DeedOwl's own words for the recorded certificate or deed change. */
export const producesLinked = (t: Pick<PlanTask, 'produces' | 'advance'>): string => t.produces
  /* (X1r, CL17-3: the press now comes first, before the deed's words) */
  .replace(/\bNow press “([^”]+)”(.*?), and the tasks for the wait appear here\./, 'Now, on its step, press “$1”$2, and the tasks for the wait appear there.')
  .replace(/\. Press the button to go on to the new-owner tasks$/, t.advance?.label ? `. On its step, press “${t.advance.label}” to go on to the new-owner tasks` : '. Its step takes it on to the new-owner tasks');
/** The evidence log with a question still open in an unticked area: live work, not a record from before (the page and the download agree). */
export const liveEvidence = (s: { key: string; lines: string[] }): boolean => s.key === 'evidence' && s.lines.some((l) => /^Open \(/.test(l));

/** X1l (T11-2, CL11-2, CC11-4): the downloaded file has no "Your next action" box and no buttons: every pointer names the file's
 *  own heading, NEXT ACTION (above every section), and "press" a button reads "choose" it. The page keeps its own words. */
/*  X1m (CL12-4): a file can't take an answer or a press: "answer “did you win?” in Your next action" (and the California court
 *  sale's "Answer the question in Your next action") read "in its deal packet on DeedOwl", and California's eligible-bidder
 *  notes name the step that asks, not NEXT ACTION (which may be another step, such as the payment). */
export const fileWords = (l: string): string => l
  .replace(/\b([Aa]nswer (?:“[^”]+”|the [a-z-]+ question|the question)) in Your next action\b/g, '$1 in its deal packet on DeedOwl')
  .replace(/\bMark the notice in Your next action\b/g, 'Mark the notice in its deal packet once its eligible-bidder step comes up,')
  .replace(/\bYour next action asks for the answer\b/g, 'Its deal packet asks for the answer on its eligible-bidder step')
  .replace(/\bin Your next action, at the top of (?:this page|the deal packet)/g, 'in NEXT ACTION above')
  .replace(/\b(see|in) Your next action\b/g, '$1 NEXT ACTION above')
  .replace(/\bYour next action\b/g, 'NEXT ACTION above')
  .replace(/\bPress the button\b/g, 'Choose its button in the deal packet')
  .replace(/\bPress “/g, 'Choose “').replace(/\bpress “/g, 'choose “');
/** X1m (T12-1): what the reader typed (their deal's name and notes, Key dates row names and who, questions and answers for
 *  their professionals, the fit's and the decision's Why, the conditions, their goal and the evidence log's entries) appears
 *  in the file exactly as typed: fileWords rewrites only DeedOwl's own wording. Only entries fileWords would change are held. */
const readerTexts = (d: Deal, p: PacketData): string[] => {
  const log = loadLog(`analyzed:${d.id}`);
  const all = [d.name, d.notes, p.fitWhy, p.decisionWhy, p.conditions, cleanGoal(read(GOAL_KEY)), ...p.dates.flatMap((x) => [x.what, x.who]), ...p.qa.flatMap((x) => [x.q, x.a]), ...Object.values(log.rows).flatMap((r) => [r.source, r.finding, r.open, r.owner])];
  return [...new Set(all.filter((x): x is string => typeof x === 'string' && !!x.trim() && fileWords(x) !== x))].sort((x, y) => y.length - x.length);
};
const HOLD = '\u0000';
/** fileWords on a line, with the reader's own entries (readerTexts) kept as typed. */
const fileWordsKeep = (l: string, keep: string[]): string => {
  if (!keep.length || !keep.some((k) => l.includes(k))) return fileWords(l);
  const held: string[] = [];
  let m = l;
  for (const k of keep) if (m.includes(k)) m = m.split(k).join(`${HOLD}${held.push(k) - 1}${HOLD}`);
  return fileWords(m).replace(new RegExp(`${HOLD}(\\d+)${HOLD}`, 'g'), (_, i: string) => held[Number(i)]);
};
/** The whole packet as plain text, to download, print or share with your professionals. */
export function dealPacketText(d: Deal, p: PacketData = loadPacket(`analyzed:${d.id}`), now = new Date()): string {
  // Bought, finished, or a won auction: the parts from before you bought are records (as the page says).
  const pastSale = ['closed', 'owned'].includes(stageOf(d)) || finishedDeal(d) || (stageOf(d) === 'contract' && !isOffer(d)) || sidState(d) === 'void';
  /* (X1m, T12-1: the reader's own entries as typed) */ const keep = readerTexts(d, p); const fw = (l: string) => fileWordsKeep(l, keep);
  const lines = [`DEAL PACKET: ${d.name}`, 'DeedOwl educational worksheet. Every number is your estimate until a source backs it; a checkmark records your review, not a clear title.', ''];
  lines.push(`STAGE: ${stageLabel(stageOf(d), d)}`, ...(overdueIntro(d) ? [`NOW: ${overdueIntro(d)}`] : []), `NEXT ACTION: ${fw(nextAction(d, p, now).text)}`, ...(flipSaleLine(d) ? [`SALE: ${flipSaleLine(d)}`] : []), '');
  // (calows10, CL18-1: the California court conflict line in Key dates, in the download's own wording.)
  const conflict = caCourtConflict(d); const conflictFile = conflict ? caCourtConflict(d, 'file') : '';
  for (const s0 of packetSections(d, p, now)) {
    const s1 = s0.key === 'dates' && conflict ? { ...s0, lines: s0.lines.map((l) => (l === conflict ? conflictFile : l)) } : s0;
    // (xs1, T35-F1: a downloaded file has nothing to mark "here": its Next line names Key dates.)
    const s = s1.key === 'dates' ? { ...s1, lines: s1.lines.map((l) => l.replace(/^(Next: (?:settle|collect) the redemption money, then mark “[^”]+” handled) here\.$/, '$1 in its deal packet’s Key dates.')).map(fw) } : { ...s1, lines: s1.lines.map(fw) };
    const beforeWord = `from before ${beforeWhat(d)}`;
    lines.push(`${s.title.toUpperCase()} [${s.key === 'dates' && isOffer(d) && (['closed', 'owned'].includes(stageOf(d)) || !!loadOwned()[d.id]?.sold) && !p.dates.length ? 'left blank: from before you bought' : s.key === 'dates' && (stageOf(d) === 'passed' || !!loadOwned()[d.id]?.sold || finishedDeal(d)) ? (p.dates.length ? 'kept as a record' : stageOf(d) === 'passed' && !finishedDeal(d) ? 'not needed (you passed)' : 'not needed now') : s.key === 'dates' && isOffer(d) && ['closed', 'owned'].includes(stageOf(d)) && !p.dates.length ? 'left blank: from before you bought' : s.status === 'done' ? (s.doneLabel ?? 'complete').toLowerCase() : stageOf(d) === 'passed' && sidState(d) !== 'void' && !finishedDeal(d) && (s.key !== 'dates' || !p.dates.length) && s.key !== 'decision' ? 'not needed (you passed)' : pastSale && recordParts(d).includes(s.key) ? (s.status === 'missing' ? `left blank: ${beforeWord}` : /* (an open question in an unticked area is still live, not a record from before) */ liveEvidence(s) ? 'partly filled in' : `partly filled in: ${beforeWord}`) : s.status === 'started' ? 'in progress' : 'missing'}]`, ...s.lines);
    if (s.key === 'dates' && stageOf(d) !== 'passed' && !loadOwned()[d.id]?.sold && !finishedDeal(d) && !(isOffer(d) && ['closed', 'owned'].includes(stageOf(d))) && dateGuideLines(d).length) lines.push(`What the less familiar ${d.state === 'TX' ? (isOffer(d) ? 'Texas contract ' : 'Texas ') : ''}dates mean (${isOffer(d) ? 'the signed contract wins' : 'the official notice wins'}):`, ...dateGuideLines(d).map((l) => `- ${fw(l)}`));
    lines.push('');
  }
  const own = loadOwned()[d.id];
  if (own) {
    lines.push('AFTER YOU BUY: ACTUAL RESULTS', `Bought on ${prettyDay(own.boughtOn)}.`);
    // (A rental that waited for its deed: the record starts there, and earlier months are holding time.)
    if (rentWaitsForDeed(d)) { const deedOn = deedDay(p, dayOf(d, now)); const held = holdMonths(d, own, p, dayOf(d, now)); if (deedOn && own.boughtOn >= deedOn) lines.push('This record starts at the deed, not the sale day: the wait before the deed was holding time, not missed rent.'); else if (held > 0) lines.push(`${held === 1 ? 'One recorded month is' : `${held} of the recorded months are`} from before the deed: holding time, when little or no rent was realistic.`); }
    // (Living in one unit with no rent recorded: what each month cost, as the page shows it.)
    const homeCost = liveIn(d) && own.months.every((m) => !(m.rent > 0));
    for (const m of [...own.months].sort((x, y) => x.month.localeCompare(y.month))) lines.push(`${new Date(`${m.month}-15T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}: ${homeCost ? `cost ${money(m.costs)}` : `rent ${money(m.rent)}, paid ${money(m.costs)}, result ${money(m.rent - m.costs)}`}${m.note ? ` (${m.note})` : ''}`);
    if (!own.months.length) lines.push('No months recorded yet.');
    if (own.months.length) lines.push(homeCost ? `Total cost: ${money(own.months.reduce((t, m) => t + m.costs, 0))} over ${own.months.length} month${own.months.length === 1 ? '' : 's'}.` : `Total: ${money(own.months.reduce((t, m) => t + m.rent - m.costs, 0))} over ${own.months.length} month${own.months.length === 1 ? '' : 's'}.`);
    if (own.sold) lines.push(`Sold on ${prettyDay(own.sold.on)} for ${money(own.sold.price)}.`);
    lines.push('');
  }
  // A line marked with an asterisk: say what it means (a downloaded file has no page footer).
  if (lines.some((l) => l.includes('*'))) lines.push(ASTERISK_NOTE);
  return lines.join('\n');
}

// A saved deal whose kind of sale, state, county or plan changed: the old kind's own untouched rows go and the new
// kind's come in; anything typed, renamed or added stays.
onDealChanged((d, was) => {
  const key = `analyzed:${d.id}`;
  const p = loadPacket(key);
  if (!p.dates.length) return;
  const before = suggestedDates(was);
  const after = suggestedDates(d);
  // (Kept: anything you touched, renamed or added, and the usual rows both kinds share. Dropped: the old kind's own rows,
  // untouched. Added: the new kind's own rows; a shared row you deleted stays deleted.)
  const touched = (x: PacketData['dates'][number]) => !!x.when || !!x.who.trim() || !!x.resolved || !before.includes(x.what);
  const keep = p.dates.filter((x) => touched(x) || after.includes(x.what));
  const add = after.filter((w) => !before.includes(w) && !keep.some((x) => sameDate(x, w)));
  if (keep.length === p.dates.length && !add.length) return;
  // (In the new kind's order: each row by its usual place; a row of yours right after the one it followed.)
  const rank = (w: string) => after.findIndex((u) => sameDate(w, u));
  let last = -1;
  const placed = keep.map((x, i) => { const r = rank(x.what); last = r >= 0 ? r : last; return { x, at: r >= 0 ? r : last + 0.5, i }; });
  const rows = [...placed, ...add.map((what, i) => ({ x: { when: '', what, who: '' }, at: rank(what), i: keep.length + i }))].sort((a, b) => a.at - b.at || a.i - b.i).map((r) => r.x);
  savePacket(key, { ...p, dates: rows });
});
