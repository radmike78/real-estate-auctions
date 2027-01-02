import { workStorage as localStorage } from './workStorage';
import { getMyState } from './myState';
import { nvHoliday, azHoliday, utHoliday, txHoliday } from './time';
// Where a saved deal stands (researching, preparing an offer or bid, under contract or won, closed, owned and
// operating, or passed) and the tasks that belong to that stage. The stage picks the deal's next action in My plan:
// a new candidate gets research and verification tasks, and the accepted-offer deadlines only appear once the seller
// has accepted. Each task says what you'll have when it's done, and links the lessons and practice that help.
//
// Site rules: tasks never involve contacting a homeowner, an occupant or a former owner. Official sellers, your own
// team, public records and the county only.
import { CURRENT_KEY, DEAL_STAGES, isDealStage, loadDeals, saveDeals, type Deal, type DealStage } from './analyze';
import { investorProfile } from './myPlan';
import { cleanBuyBox, EMPTY_BUY_BOX } from './toolkit';
import { caTdsOpenAgain, AZ_RESCINDED_ROW, CA_TDS_CANCELLED_ROW, RESCIND_WENT_AHEAD_ROW, RESCIND_SETTLED_ROW, reachedClosing, purchaseUndone, AZ_LAND_CAME_ROW, AZ_LAND_ROW, AZ_LAND_MISSING_ROW, CA_TDS_ROW, CA_TDS_REO_EXEMPT, CA_TDS_MISSING_ROW as CA_TDS_MISSING, bidTyped, caCourtAsksNow, caCourtKeptRowNote, CONTRACT_ROWS, calendarReady, calendarRows, dateRowComplete, sale90, capSid, challenge90Ahead, challengeEnded, sidDeadline, flipSaleLine, savePacket, irsWithoutRedemption, caRedemption, courtRedemption, azCourtAbandoned, txRedemption, txRedemptionRule, ruleFor, noRedemptionShort, caCourtMonths, caCourtUnconfirmed, caCourtNoneUnconfirmed, CA_COURT_RED_YES, CA_COURT_RED_NO, CA_COURT_ANSWER_ROWS, CA_COURT_PAID_YES, CA_COURT_PAID_NO, CA_COURT_TITLE_ASKED, caCourtHoliday, caFarmworkersMoved, caCourtAnswer, caCourtPaidAnswer, fixAndSellShown, ca2924m, caWindowEnd, caWindowWords, caWindowRolled, caWindowWhy, caWindowDayName, caCivilOnlyHoliday, caNotice, withCaWindows, CA_INTENT_ROW, CA_BID_ROW, CA_NOTICE_ROW, CA_OUTBID_ROW, RECORDED_ROWS, sameEvent, windowEnded, sameDate, registrationRow, ownNamed, handledCopy, sidSiteFor, sidSamePayee, sidPayee, sidNamed, type RowRef, roleTitleFor, loadPacket, calendarComplete, nextDate, savedNumbers, hasSavedNumbers, flipBudget, suggestedDates, type PacketData, onPacketSaved } from './dealPacket';
import { areasFor, loadLog, type EvidenceLog } from './evidence';
import { loadOwned, type Owned } from './owned';
import { proGuideByKey } from './proGuide';
import { dealProgress, focusDealId, progressChanged } from './roadmapState';

export { DEAL_STAGES, isDealStage, type DealStage };

type Way = 'offer' | 'auction' | 'lien';
/** How the property is bought: an offer on a listing, a bid at an auction, or a lien certificate. */
export const wayOf = (d: Pick<Deal, 'kind'>): Way => (d.kind === 'lien' ? 'lien' : d.kind === 'listing' || d.kind === 'reo' || d.kind === 'short' ? 'offer' : 'auction');

/** A certificate of sale first, the deed only after the redemption period, if no one redeems: a Nevada HOA sale (60 days,
 *  NRS 116.31166(3), (7)), a Nevada sheriff's sale (1 year, NRS 21.210, 21.220(4)), an IRS sale (180 days, 26 U.S.C.
 *  6337(b), 6338), a California HOA sale (90 days) or court sale subject to redemption (3 months or 1 year; caRedemption),
 *  and (xs1, E1) an Arizona or Utah court sale (courtRedemption). */
export const certificateFirst = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }): boolean => (d.kind === 'irs' && !irsWithoutRedemption({ state: d.state ?? 'NV', kind: d.kind, id: d.id, plan: d.plan })) || (d.state === 'NV' && (d.kind === 'hoa' || d.kind === 'court')) || caRedemption(d) || courtRedemption(d);
const waitWord = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }) => (d.state === 'AZ' && d.kind === 'court' ? (azCourtAbandoned(d) ? '30 days' : '6 months') : d.state === 'UT' && d.kind === 'court' ? '180 days' : d.state === 'CA' && d.kind === 'hoa' ? '90 days' : d.state === 'CA' && d.kind === 'court' ? (caCourtMonths(d) === 3 ? '3 months' : '1 year') : d.kind === 'hoa' ? '60 days' : d.kind === 'irs' ? '180 days' : '1 year');
/** The packet's date row for the deed after the wait (dateGuide names it the same). */
export const DEED_AFTER_WAIT = 'Deed delivered (if no one redeemed)';
/** A rental won at a sale with a redemption period (a certificate first: a Nevada sheriff's or HOA sale, an IRS sale).
 *  Rent can realistically start once the deed is in hand, so its monthly record starts there, not on the sale day:
 *  the wait before the deed is holding time, not missed rent. (A flip records its costs from the day it paid.) */
/*  (xs1, E1: not a Utah court sale: the purchaser is entitled to the rents, or the value of the use, from the sale until
 *  redemption, credited against the redemption price, URCP 69C(i); so its record starts when it was paid for, as other auctions.
 *  X1c, CX3-F1: nor an Arizona one, by the same rule there, A.R.S. 12-1288(A).) */
export const rentWaitsForDeed = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }): boolean => d.plan !== 'flip' && wayOf(d) === 'auction' && certificateFirst(d) && !(d.kind === 'court' && (d.state === 'UT' || d.state === 'AZ'));
/** X1c (CX3-F1): on an Arizona or Utah court sale with a certificate first, the rents collected before the deed, credited against
 *  the redemption price (A.R.S. 12-1288(A); URCP 69C(i)): a sentence ('' for other deals). */
export const courtRentCredit = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }): string => (d.kind === 'court' && (d.state === 'AZ' || d.state === 'UT') && certificateFirst(d) ? `Rents you collect before the deed are yours, but they’re credited against the redemption price if someone redeems (${d.state === 'AZ' ? 'A.R.S. 12-1288(A)' : 'URCP 69C(i)'}).` : '');
/** The deed's date in Key dates (its row marked handled, dated today or earlier), else ''. */
export const deedDay = (p: PacketData, today: string): string => p.dates.filter((x) => sameDate(x, DEED_AFTER_WAIT) && !!x.resolved && !!x.when && x.when <= today).map((x) => x.when).sort()[0] ?? '';
/**
 * The owned-property tracker's starting "Bought on" date (the reader can change it; a saved one is never rewritten).
 * A rental that waits for its deed starts at the deed's date (today when the deed is marked with no date). Any other
 * auction starts the day it was paid for (else the sale day); an offer at its closing; else today.
 */
export function trackerStart(d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }, p: PacketData, today: string): string {
  if (rentWaitsForDeed(d)) { const deed = deedDay(p, today); if (deed) return deed; if (p.dates.some((x) => sameDate(x, DEED_AFTER_WAIT) && !!x.resolved)) return today; }
  // An auction: you bought it when you paid (the money went in at the sale, not when the deed came).
  if (wayOf(d) !== 'offer') { const paid = p.dates.filter((x) => x.when && x.resolved && sameDate(x, 'Payment deadline')).map((x) => x.when).sort().pop() ?? p.dates.find((x) => x.when && sameEvent(x, 'Sale day'))?.when; if (paid && paid <= today) return paid; }
  const rows = p.dates.filter((x) => x.when && (x.resolved || sameEvent(x, 'Closing')) && ['Closing', 'Deed recorded', 'Treasurer’s deed recorded', 'Certificate of sale recorded', 'Sale day'].some((n) => sameEvent(x, n)));
  const latest = rows.map((x) => x.when).sort().pop();
  return latest && latest <= today ? latest : today;
}
/** Recorded months that came before the deed on a rental that waits for it (every recorded month while there's no deed
 *  date yet): holding time, when little or no rent was realistic, so they aren't a fair test of the plan. */
export const holdMonths = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }, o: { months: { month: string }[] } | undefined, p: PacketData, today: string): number => {
  if (!o || !rentWaitsForDeed(d)) return 0;
  const deed = deedDay(p, today);
  if (!deed) return p.dates.some((x) => sameDate(x, DEED_AFTER_WAIT) && !!x.resolved) ? 0 : o.months.length;
  return o.months.filter((m) => m.month < deed.slice(0, 7)).length;
};
/** “Do you live in one unit?”: only for a duplex, triplex or fourplex where the investor lives in one unit and rents the rest. */
export const LIVE_IN_ASK = 'Will you live in one unit of this property?';
export const LIVE_IN_NOTE = 'This applies only to a duplex, triplex or fourplex (2 to 4 units) where you live in one unit and rent out the rest. For any other property, choose No.';
export const LIVE_IN_YES = 'Yes, it has 2 to 4 units and I’ll live in one';
export const LIVE_IN_NO = 'No, I won’t live there';
/** A date in the packet with its date entered, passed and marked handled. */
/** A date for a sentence: 2027-01-18 -> "Jan 18, 2027". */
export const prettyDay = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : iso);
const localDay = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
/** Today in the deal's state (its own time zone), so a deadline ends at that state's midnight wherever the reader is;
 * the reader's own day when the state isn't known. */
const ZONE: Record<string, string> = { NV: 'America/Los_Angeles', CA: 'America/Los_Angeles', AZ: 'America/Phoenix', UT: 'America/Denver', TX: 'America/Chicago' };
/** Today in the reader's chosen state, for checks that don't know the deal (the reader's own day when none is chosen). */
export const readerDay = (now: Date) => dayOf({ state: getMyState() ?? undefined }, now);
/*  (xs1, E16: El Paso and Hudspeth counties keep Mountain time, as regions.ts's timeZoneFor says.) */
export const dayOf = (d: { state?: string; county?: string } | null | undefined, now: Date) => { const z = d?.state === 'TX' && (d.county === 'El Paso' || d.county === 'Hudspeth') ? 'America/Denver' : d?.state ? ZONE[d.state] : undefined; if (!z) return localDay(now); const f = new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now); const g = (t: string) => f.find((x) => x.type === t)?.value ?? ''; return `${g('year')}-${g('month')}-${g('day')}`; };
const handled = (p: PacketData, what: string, now: Date, d?: { state?: string; kind?: Deal['kind']; id?: string; plan?: Deal['plan'] }) => {
  const today = d ? dayOf(d, now) : readerDay(now);
  // (An undated redemption end ticked early counts only once the worked-out end has passed: until then someone can redeem.)
  const isEnd = !!d?.kind && sameDate(what, 'Redemption period ends') && certificateFirst({ kind: d.kind, state: d.state as Deal['state'], id: d.id, plan: d.plan });
  const eff = isEnd ? redemptionEnd({ kind: d!.kind!, state: (d!.state ?? 'NV') as Deal['state'], id: d!.id, plan: d!.plan }, p) : '';
  // (A certificate-first win's end counts once its effective end has passed; with none worked out, it doesn't yet.)
  return p.dates.some((x) => sameDate(x, what) && !!x.resolved && (isEnd ? !!eff && eff < today : !x.when || x.when < today));
};
/** The redemption end row ticked, and its date (if any) already behind in the deal's day: no one can redeem any more. */
const endPassed = (d: { id?: string; state?: string; kind?: Deal['kind']; plan?: Deal['plan'] }) => !!d.id && handled(loadPacket(`analyzed:${d.id}`), 'Redemption period ends', new Date(), d);
/** A duplex, triplex or fourplex where the investor lives in one unit and rents the rest: bought by offer to keep, by a
 *  reader who said so in Decide, unless this property is marked "I won't live there". The reader says so for each property. */
export function liveIn(d: { kind: Deal['kind']; plan?: Deal['plan']; id?: string; home?: Deal['home'] }): boolean {
  if (!d.id) return false;
  if (d.plan !== 'rent' || wayOf(d) !== 'offer') return false;
  const home = (d.id ? loadDeals().find((x) => x.id === d.id)?.home : undefined) ?? d.home;
  if (home) return home === 'live';
  // (Rent that covers the costs doesn't change it on its own: the tracker asks whether you still live there.)
  return !!investorProfile().ownerOccupant;
}
/** Decide answered how you'll pay and live (its borrow question): it can say home or rental. */
export const decideAnswered = () => { try { const dc = JSON.parse(localStorage.getItem('deedowl.decide.v1') ?? 'null'); return !!dc?.answers?.borrow; } catch { return false; } };
/** Whether to ask LIVE_IN_ASK for this property: one bought by offer to keep. */
export const asksHome = (d: { kind: Deal['kind']; plan?: Deal['plan']; id?: string; home?: Deal['home'] }) => {
  if (d.plan !== 'rent' || wayOf(d) !== 'offer') return false;
  if (investorProfile().ownerOccupant) return true;
  // An answer the reader gave, or a home filled in from the plan, keeps the question (an investor's rental filled in as a rental doesn't).
  const st = d.id ? loadDeals().find((x) => x.id === d.id) : undefined;
  const home = st?.home ?? d.home;
  const from = st ? st.homeFrom : (d as { homeFrom?: string }).homeFrom;
  // (Decide skipped and no answer yet: no way to know, so ask, with neither choice picked.)
  if (!home) return !decideAnswered();
  return from !== 'plan' || home === 'live';
};
const HOMES_SETTLED_KEY = 'deedowl.homes-settled.v1';
/** Homes already bought with no answer yet keep the one they have now (so a later Decide change doesn't switch them). */
/**
 * Older data could mark "Redemption period ends" handled before the period ended (Key dates now refuses that). Such a
 * tick isn't an answer to "did anyone redeem?", so while the period still runs it goes back to open, keeping its date:
 * once the period ends, the reader is asked, with both answers.
 */
/**
 * Whether marking "Redemption period ends" or the deed after it must wait, for a certificate-first win: '' when it may be
 * marked; otherwise why not ('no-sale': no Sale day to count from; or the date the period runs until). A typed end earlier
 * than the law's period counts from the law's end.
 */
/** The packet with a certificate-first win's "Redemption period ends" row dated at its effective end (none without a Sale
 *  day), so reminders and "Next:" lines count from the same end as everything else. */
export const withEffectiveEnd = (d: Deal, p: PacketData): PacketData => {
  if (!certificateFirst(d)) return p;
  const eff = redemptionEnd(d, p);
  // (An undated row stays undated: the worked-out end has its own question.)
  return p.dates.some((x) => sameDate(x, 'Redemption period ends') && x.when && x.when !== eff) ? { ...p, dates: p.dates.map((x) => (sameDate(x, 'Redemption period ends') && x.when ? { ...x, when: eff } : x)) } : p;
};

/**
 * A won auction's Sale day that can't be right next to its other dates ('' when they fit): after today (in the deal
 * state's day), or after a date that comes from the sale. Advice only, shown on the Key dates row: either date may be
 * the wrong one.
 */
export function saleDayOdd(d: Deal, p: PacketData, now: Date = new Date()): string {
  if (wayOf(d) !== 'auction' || !['contract', 'closed', 'owned'].includes(stageOf(d)) || finishedDeal(d)) return '';
  const sd = p.dates.find((x) => sameEvent(x, 'Sale day') && x.when)?.when;
  if (!sd) return '';
  if (sd > dayOf(d, now)) return `This Sale day is after today${d.state === 'NV' ? ' in Nevada' : ''}, but the sale is marked won: check the date.`;
  const row = p.dates.find((y) => y.when && y.when < sd && ['Payment deadline', 'Certificate of sale recorded', 'Certificate of sale received', 'Trustee’s deed recorded', 'Deed recorded', 'Treasurer’s deed recorded'].some((r) => sameDate(y, r)));
  return row ? `This Sale day is after “${row.what}” (${prettyDay(row.when)}), which comes from the sale: check both dates. If the sale was postponed, change the older date too.` : '';
}

/** The law's redemption end for a certificate-first win, worked out from the Sale day whatever date is typed ('' when unknown). */
export const lawRedemptionEnd = (d: Deal, p: PacketData): string => {
  if (!certificateFirst(d)) return '';
  const rest = p.dates.filter((x) => !sameDate(x, 'Redemption period ends'));
  // (Counted only from the Sale day, as the law counts it: with none, the end can't be worked out.)
  return redemptionEnd(d, { ...p, dates: rest });
};

export function redemptionMarkWait(d: Deal, p: PacketData, now: Date = new Date()): string {
  if (!certificateFirst(d) || redeemedIn(p)) return '';
  const typed = p.dates.find((x) => sameDate(x, 'Redemption period ends') && x.when)?.when ?? '';
  const law = lawRedemptionEnd(d, p);
  // (Without a Sale day the law's end can't be worked out, so a typed end alone isn't enough: the Sale day comes first.)
  if (!law) return 'no-sale';
  const end = typed && typed > law ? typed : law;
  return end >= dayOf(d, now) ? end : '';
}

/**
 * A certificate-first win's redemption rows made consistent with the law (null when nothing changes): while someone can
 * still redeem (or with no Sale day to count from), a ticked end
 * or "Deed delivered" row goes back to open, keeping its date. Not on a redeemed deal.
 */
export function fixRedemptionRows(d: Deal, p: PacketData, now: Date = new Date()): PacketData | null {
  if (!certificateFirst(d) || redeemedIn(p)) return null;
  let changed = false;
  let dates = p.dates;
  const wait = redemptionMarkWait(d, p, now);
  if (wait) dates = dates.map((x) => ((sameDate(x, 'Redemption period ends') || sameDate(x, DEED_AFTER_WAIT)) && x.resolved ? ((changed = true), { ...x, resolved: false }) : x));
  return changed ? { ...p, dates } : null;
}

/**
 * Whether a Nevada challenge or recovery-suit window row must wait before it's marked handled ('' when it may be): the
 * trustee's 30-day challenge window after the deed is recorded (NRS 107.080(5)), or the tax deed's 2-year recovery-suit
 * window (NRS 361.600). Returns the end date while it runs, or 'no-deed' when there's no recorded deed to count from.
 */
export function windowMarkWait(d: Deal, p: PacketData, what: RowRef, now: Date = new Date()): string {
  const at = now;
  const trustee = d.state === 'NV' && d.kind === 'trustee' && sameDate(what, 'Challenge window ends');
  const tax = d.state === 'NV' && d.kind === 'taxSale' && sameDate(what, 'Recovery-suit window ends');
  if (!trustee && !tax) return '';
  const typed = p.dates.find((x) => sameDate(x, typeof what === 'string' ? what : what.what) && x.when)?.when;
  const deed = deedRecordedOn(p, trustee, at);
  let worked = '';
  if (deed) { const t = new Date(`${deed}T12:00:00`); if (trustee) t.setDate(t.getDate() + 30); else t.setFullYear(t.getFullYear() + 2); worked = localDay(t); }
  const end = typed && worked ? (typed > worked ? typed : worked) : typed || worked;
  if (!end) return 'no-deed';
  return end >= dayOf(d, now) ? end : '';
}

/** The names a Nevada trustee's or Treasurer's deed recording row goes by. */
export const DEED_ROWS = { trustee: ['Deed recorded', 'Trustee’s deed recorded'], tax: ['Treasurer’s deed recorded', 'Deed recorded'] };
/** The deed's recording date the window counts from: a ticked row's, else a dated row's not yet ticked (the window
 *  is never read as ending before the law's end from a date the reader typed). */
export function deedRecordedOn(p: PacketData, trustee: boolean, now: Date = new Date()): string | undefined {
  const rows = p.dates.filter((x) => x.when && DEED_ROWS[trustee ? 'trustee' : 'tax'].some((r) => sameDate(x, r)));
  // (An expected date still ahead isn't a recording yet: nothing counts from it.)
  return (rows.find((x) => x.resolved) || rows.find((x) => x.when <= nvParts(now).day))?.when;
}
/** A Nevada trustee or tax deal at Deed recorded or later whose deed has no ticked, dated recording row, while its window
 *  isn't answered yet: the 30-day or 2-year window is counted from that date ('' when nothing is missing). */
export function deedDateMissing(d: Deal, p: PacketData, stage: DealStage = stageOf(d)): '' | 'trustee' | 'tax' {
  if (d.state !== 'NV' || (d.kind !== 'trustee' && d.kind !== 'taxSale') || !['closed', 'owned'].includes(stage) || finishedDeal(d) || sidState(d) === 'void') return '';
  const tr = d.kind === 'trustee';
  if (p.dates.some((x) => x.when && x.resolved && DEED_ROWS[tr ? 'trustee' : 'tax'].some((r) => sameDate(x, r)))) return '';
  if (p.dates.some((x) => x.resolved && sameDate(x, tr ? 'Challenge window ends' : 'Recovery-suit window ends'))) return '';
  return tr ? 'trustee' : 'tax';
}
/** No date to count a Nevada window from: the deed's recording date is missing while its window is unanswered. */
export const noDeedDate = (d: Deal, p: PacketData, stage: DealStage = stageOf(d)): boolean => !!deedDateMissing(d, p, stage) && !deedRecordedOn(p, d.kind === 'trustee');
/** One of this sale's own dates (its usual dates and the ones the site adds), not one the reader added. */
/** The date on the SID payoff row a step is about (its own row, by name and payee: a parcel can owe two). */
const sidOwnOn = (p: PacketData, nd: { what: string; who?: string }): string => (p.dates.find((x) => sameDate(x, 'SID certificate payoff') && !x.resolved && !!x.when && x.what === nd.what && (x.who ?? '') === (nd.who ?? '')) ?? p.dates.find((x) => sameDate(x, 'SID certificate payoff') && !x.resolved && !!x.when))?.when ?? '';
/** This sale's own date names: its usual dates and the ones the site adds. */
export const officialNames = (d: Pick<Deal, 'kind' | 'state'>): string[] => [...suggestedDates(d), ...(wayOf(d) === 'offer' ? CONTRACT_ROWS : []), 'Bidder registration', 'Registration', ...RECORDED_ROWS, 'Payment deadline', 'SID certificate payoff', 'Redemption period ends', 'Challenge window ends', 'Recovery-suit window ends', DEED_AFTER_WAIT, 'Sale day', SEALED_ROW];
// (Other names readers use for the sale's dates, and the usual date each stands for.)
/** Payment names that mean the sale's payment only on their own sale kind, and only before the deed or closing ("Pay the HOA" after buying is the dues). */
const SALE_PAY_ALIASES: [string, string[]][] = [['Pay the HOA', ['hoa']], ['Pay HOA', ['hoa']], ['Pay the Treasurer', ['taxSale']], ['Pay Treasurer', ['taxSale']], ['Pay the IRS', ['irs']], ['Pay IRS', ['irs']], ['Deposit due', ['trustee', 'hoa', 'court', 'taxSale', 'irs', 'lien']]];
const EVENT_ALIASES: [string, string][] = [['Close of escrow', 'Closing'], ['COE', 'Closing'], ['Settlement', 'Closing'], ['Earnest money deposit', 'Earnest money'], ['Earnest money', 'Earnest money'], ['EMD', 'Earnest money'], ['Acceptance', 'Offer accepted'], ['Auction day', 'Sale day'], ['Auction', 'Sale day'], ['Date of sale', 'Sale day'], ['Sale date', 'Sale day'], ['Sale', 'Sale day'], ['Won auction', 'Sale day'], ['Won the auction', 'Sale day'], ['Auction won', 'Sale day'], ['Sheriff’s sale', 'Sale day'], ['Sheriff sale', 'Sale day'], ['Trustee’s sale', 'Sale day'], ['Trustee sale', 'Sale day'], ['Tax sale', 'Sale day'], ['Foreclosure auction', 'Sale day'], ['Foreclosure sale', 'Sale day'], ['HOA sale', 'Sale day'], ['IRS sale', 'Sale day'], ['Payment due', 'Payment deadline'], ['Payment', 'Payment deadline'], ['Challenge window', 'Challenge window ends'], ['Recovery-suit window', 'Recovery-suit window ends'], ['Redemption period', 'Redemption period ends'], ['Redemption ends', 'Redemption period ends'], ['Deed recording', 'Deed recorded'], ['Deed recorded', 'Treasurer’s deed recorded'], ['Bidder registration', 'Registration'], ['Registration', 'Registration'], ['Bank approval', 'Lienholder approval deadline'], ['Lender approval', 'Lienholder approval deadline'], ['Certificate of sale', 'Certificate of sale'], ['SID payoff', 'SID certificate payoff'], ['Redemption deadline', 'Redemption period ends'], ['Pay by', 'Payment deadline'], ['Balance due', 'Payment deadline'], ['Pay balance', 'Payment deadline'], ['Pay the balance', 'Payment deadline'], ['Pay the trustee', 'Payment deadline'], ['Pay trustee', 'Payment deadline'], ['Pay the sheriff', 'Payment deadline'], ['Pay sheriff', 'Payment deadline'], ['Deposit due', 'Earnest money'], ['Tax auction', 'Sale day'], ['HOA auction', 'Sale day'], ['Sheriff auction', 'Sale day'], ['IRS auction', 'Sale day'], ['Recording date', 'Deed recorded'], ['Inspection deadline', 'Inspection period ends'], ['Inspection', 'Inspection period ends'], ['Appraisal', 'Appraisal deadline'], ['Loan approval', 'Loan approval deadline'], ['Loan commitment', 'Loan approval deadline'], ['Due diligence', 'Inspection period ends'], ['Feasibility period', 'Feasibility'], ['Funds due', 'Payment deadline'], ['Sealed bid', 'Sealed bid'], ['Seller’s disclosure', 'Seller’s disclosure'], ['Seller disclosure', 'Seller’s disclosure'], ['HOA resale package', 'HOA resale package'], ['Resale package', 'HOA resale package'], ['Deed recorded', 'Deed'], ['Deed recorded', 'Certificate of sale recorded']];
/** The sale's own date a reader's row reads like ("Sale day 10am" → "Sale day"), to offer, never to apply on its
 *  own: always one of this kind of sale's usual dates, by the name its steps look for. */
export const eventFor = (d: Pick<Deal, 'kind' | 'state'>, what: string): string => {
  const usual = suggestedDates(d);
  const direct = usual.find((n) => ownNamed(what, n));
  if (direct) return direct;
  const w = what.trim().replace(/['‘]/g, '’');
  // (An SID payoff named with its payee or a note: “SID payoff to City of Las Vegas”.)
  if (/^(SID (certificate )?pay(off|ment)|(pay|paid)( the)? SID)\b/i.test(w)) { const hit = usual.find((n) => sameDate(n, 'SID certificate payoff')); if (hit) return hit; }
  // (The deed, in a reader's words: “Deed date”, “Deed received”, “Sheriff’s deed”, “Got the deed”.)
  // (Receiving the deed is the deed-after-the-wait row only; a recording row's date is the recording, which comes first.)
  if (/^(got (the |my )?deed|deed (received|in hand|delivered))\b/i.test(w)) { const hit = usual.find((n) => sameDate(n, DEED_AFTER_WAIT)); if (hit) return hit; }
  if (/^(deed date|(sheriff|trustee|treasurer|irs)’?s? deed)\b/i.test(w)) { const hit = usual.find((n) => sameDate(n, DEED_AFTER_WAIT)) ?? usual.find((n) => /deed recorded/i.test(n)); if (hit) return hit; }
  for (const [alias, canon] of EVENT_ALIASES) if (ownNamed(what, alias) && !(canon === 'Sale day' && /\bdeed\b/i.test(what))) { const hit = usual.find((n) => sameDate(n, canon)); if (hit) return hit; }
  if (!['closed', 'owned', 'passed'].includes((d as Partial<Deal>).stage ?? '')) for (const [alias, kinds] of SALE_PAY_ALIASES) if (kinds.includes(d.kind) && ownNamed(what, alias)) { const hit = usual.find((n) => sameDate(n, 'Payment deadline')); if (hit) return hit; }
  return '';
};

/** This sale's usual date a reader's row is named exactly as ("Sale day", "closing", "Bidder registration"), or ''. */
export const usualExact = (d: Pick<Deal, 'kind' | 'state'>, what: string): string => {
  const n = (w: string) => w.trim().replace(/\s+/g, ' ').replace(/'/g, '’').toLowerCase();
  return suggestedDates(d).find((u) => n(u) === n(what) || n(u.replace(/\s*\([^)]*\)$/, '')) === n(what)) ?? '';
};
/** An automatic match still holds while the name, its notes in parentheses aside, still reads as that date. */
export const autoStillHolds = (what: string, as: string): boolean => ownNamed(what.replace(/\([^)]*\)/g, ' '), as);
export const officialRow = (d: Pick<Deal, 'kind' | 'state'>, what: RowRef): boolean => officialNames(d).some((n) => sameDate(what, n));
/** The next date, with this sale's own dates first: one due within a week (or passed) leads any date the reader
 *  added; otherwise the nearest date of any kind. Your next action and Key dates both use it. */
/** A sale SID payoff ticked with a date still to come isn't paid yet: it stays open for the steps (the tick is refused in Key dates now). */
export const sidFutureOpen = (p: PacketData, today: string): PacketData => p.dates.some((x) => !x.own && !!x.resolved && !!x.when && x.when > today && sameDate(x, 'SID certificate payoff')) ? { ...p, dates: p.dates.map((x) => (!x.own && !!x.resolved && !!x.when && x.when > today && sameDate(x, 'SID certificate payoff') ? { ...x, resolved: false } : x)) } : p;
/** A Nevada tax sale's next date never comes from a reader's own SID payoff reminder that one of the sale's SID rows can hold (that row and its step track the payoff); one no sale row can hold (a payee no row names) stays (Your next action and Key dates alike). */
/** Where to enter the Sale day: on the reader's own dated "Sale day" reminder (its Make or Move button) when there is one, else the usual row. */
const saleDayWhere = (d: Pick<Deal, 'kind' | 'state'>, p: PacketData): string => { const mine = p.dates.find((x) => !!x.own && !!x.when && !x.notAs && sameDate(eventFor(d, x.what) || '-', 'Sale day')); return mine ? `(you typed it on your own reminder “${mine.what}”, ${prettyDay(mine.when)}: press “${p.dates.some((y) => !y.own && sameDate(y, 'Sale day')) ? 'Move this date to the sale’s Sale day row' : 'Make this the sale’s Sale day row'}” on it)` : `(if there’s no Sale day row, press “${p.dates.length ? 'Add the usual dates that are missing' : 'Start with the usual dates for this sale'}” in Key dates)`; };
export const siteSidFirst = (rem: PacketData, d: Pick<Deal, 'kind' | 'state'>, all: PacketData = rem, today = '', stage?: DealStage): PacketData => { const soon = (w: string) => !today || (!!w && Math.round((Date.parse(`${w}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5) <= 7); const st = stage ?? stageOf(d as Deal); const behind = behindStage(d as Deal, st); const isPay = (w: string) => sameDate(eventFor(d, w) || '-', 'Payment deadline'); /* (the day the win was paid, else the Sale day: a reader's own payment row dated after it is something else, such as a contractor's bill) */ const payAnchor = all.dates.filter((y) => !y.own && !!y.resolved && !!y.when && sameDate(y, 'Payment deadline')).map((y) => y.when).sort().pop() || all.dates.find((y) => !y.own && sameDate(y, 'Sale day') && !!y.when)?.when || ''; return { ...rem, dates: rem.dates.filter((x) => !(d.state === 'NV' && d.kind === 'taxSale' && x.own && /* (one marked the reader's own, or any after the deed, is an ordinary reminder) */ !x.notAs && sidNamed(x.what) && (sidSiteFor(all, x) >= 0 || !soon(x.when) || (!!today && siteSidSoon(all, today)) || all.dates.some((y) => sameDate(y, NO_SID_ROW) || sameDate(y, SID_VOID_ROW)))) && /* (the win is paid: a reader's own payment row is done) */ !(x.own && st === 'contract' && paidIn(all, d as Deal) && isPay(x.what) && (!x.when || (!!payAnchor && x.when <= payAnchor))) && /* (a reader's past row named like a date the stage is past, such as a Closing after buying: done, not overdue) */ !(x.own && !!today && !!x.when && x.when < today && ((ev) => !!ev && behind.some((b) => sameDate(ev, b)) && !(sameDate(ev, 'Payment deadline') && (!payAnchor || x.when > payAnchor)))(eventFor(d, x.what)))) }; };
export const officialFirst = (rem: PacketData, d: Pick<Deal, 'kind' | 'state'>, now: Date) => {
  const off = nextDate({ ...rem, dates: rem.dates.filter((x) => officialRow(d, x)) }, now, d);
  return off && off.days <= 7 ? off : nextDate(rem, now, d);
};
/** Before the deed stage (at Won), a Nevada trustee or tax deal with no ticked, dated recording: a window has nothing to count from. */
export const windowBeforeDeed = (d: Deal, p: PacketData, stage: DealStage = stageOf(d)): boolean => d.state === 'NV' && (d.kind === 'trustee' || d.kind === 'taxSale') && ['researching', 'offer', 'contract'].includes(stage) && !p.dates.some((x) => x.when && x.resolved && DEED_ROWS[d.kind === 'trustee' ? 'trustee' : 'tax'].some((r) => sameDate(x, r)));
/** Whether a window row's tick must wait (as windowMarkWait), and 'no-deed' while there's no deed date to count from. */
export function windowTickWait(d: Deal, p: PacketData, what: RowRef, now: Date = new Date()): string {
  const own = (d.kind === 'trustee' && sameDate(what, 'Challenge window ends')) || (d.kind === 'taxSale' && sameDate(what, 'Recovery-suit window ends'));
  return own && d.state === 'NV' && (deedDateMissing(d, p) || windowBeforeDeed(d, p)) ? 'no-deed' : windowMarkWait(d, p, what, now);
}
/** The law's end of a Nevada challenge or recovery-suit window, worked out from the recorded deed ('' when unknown). */
export function lawWindowEnd(d: { state?: Deal['state']; kind: Deal['kind'] }, p: PacketData, what: RowRef, now: Date = new Date()): string {
  const trustee = d.state === 'NV' && d.kind === 'trustee' && sameDate(what, 'Challenge window ends');
  const tax = d.state === 'NV' && d.kind === 'taxSale' && sameDate(what, 'Recovery-suit window ends');
  if (!trustee && !tax) return '';
  const deed = deedRecordedOn(p, trustee, now);
  if (!deed) return '';
  const t = new Date(`${deed}T12:00:00`);
  if (trustee) t.setDate(t.getDate() + 30); else t.setFullYear(t.getFullYear() + 2);
  return localDay(t);
}
/** The packet with a window row typed earlier than the law's end read at the law's end (the reader's date is kept on disk
 *  and shown in Key dates with a note), so every step, hint and summary counts from the same end. */
export const withEffectiveWindows = (d: { state?: Deal['state']; kind: Deal['kind'] }, p: PacketData): PacketData => {
  if (d.state !== 'NV' || (d.kind !== 'trustee' && d.kind !== 'taxSale')) return p;
  let changed = false;
  const dates = p.dates.map((x) => { const law = x.when ? lawWindowEnd(d, p, x) : ''; if (law && x.when < law) { changed = true; return { ...x, when: law }; } return x; });
  return changed ? { ...p, dates } : p;
};

/** Older data (and dates edited before the law's end was known): see fixRedemptionRows. */
export function clearEarlyRedemptionEnds(now: Date = new Date()) {
  for (const d of loadDeals()) {
    let q = fixRedemptionRows(d, loadPacket(`analyzed:${d.id}`), now) ?? loadPacket(`analyzed:${d.id}`);
    // (A challenge or recovery-suit window ticked before it ended goes back to open, keeping its date.)
    const early = q.dates.some((x) => x.resolved && (sameDate(x, 'Challenge window ends') || sameDate(x, 'Recovery-suit window ends')) && windowMarkWait(d, q, x.what, now));
    if (early) q = { ...q, dates: q.dates.map((x) => (x.resolved && (sameDate(x, 'Challenge window ends') || sameDate(x, 'Recovery-suit window ends')) && windowMarkWait(d, q, x.what, now) ? { ...x, resolved: false } : x)) };
    if (early || fixRedemptionRows(d, loadPacket(`analyzed:${d.id}`), now)) savePacket(`analyzed:${d.id}`, q);
  }
}

export function settleHomes() {
  // Once per device: later Decide changes never relabel a bought property.
  if (localStorage.getItem(HOMES_SETTLED_KEY)) return;
  // (Decide skipped: wait until it's answered, then keep what it says.)
  if (!decideAnswered()) return;
  localStorage.setItem(HOMES_SETTLED_KEY, '1');
  const all = loadDeals();
  const fix = all.filter((d) => (d.stage === 'closed' || d.stage === 'owned') && !d.home && d.plan === 'rent' && wayOf(d) === 'offer');
  if (fix.length) saveDeals(all.map((d) => (fix.includes(d) ? { ...d, home: liveIn(d) ? 'live' as const : 'rent' as const, homeFrom: 'plan' as const } : d)));
}
/** The tracker asks "Do you still live there?": rent recorded covers the costs, and this property has no answer yet. */
export const trackerAsksHome = (d: { id: string; kind: Deal['kind']; plan?: Deal['plan']; home?: Deal['home'] }) => {
  const st = loadDeals().find((x) => x.id === d.id);
  if ((st?.home && st.homeFrom !== 'plan') || !asksHome(d)) return false;
  const ms = loadOwned()[d.id]?.months ?? [];
  return ms.some((m) => m.rent > 0) && ms.reduce((t, m) => t + m.rent, 0) >= ms.reduce((t, m) => t + m.costs, 0);
};
/** Mark a property lived in (one unit of a 2-to-4-unit building) or not lived in. */
export function setDealHome(id: string, home: 'live' | 'rent') {
  const all = loadDeals();
  if (!all.some((d) => d.id === id)) return;
  saveDeals(all.map((d) => (d.id === id ? { ...d, home, homeFrom: undefined } : d)));
  try {
    const cur = JSON.parse(localStorage.getItem(CURRENT_KEY) ?? 'null') as Deal | null;
    if (cur && cur.id === id) localStorage.setItem(CURRENT_KEY, JSON.stringify({ ...cur, home, homeFrom: undefined }));
  } catch {
    /* storage unavailable */
  }
  progressChanged();
}

/** Dates that only matter once you've won (they come after the sale): no reminder for them before then. */
const AFTER_SALE = ['SID certificate payoff', 'Certificate of sale recorded', 'Certificate of sale received', 'Redemption period ends', DEED_AFTER_WAIT, 'Deed recorded', 'Deed or certificate recorded', 'Treasurer’s deed recorded', 'Recovery-suit window ends', 'Challenge window ends', 'Rescission window ends', 'Intent-to-bid window ends', 'Eligible bid deadline (45 days)', 'Earliest you may act (unpaid lien)', 'Certificate expires'];
export const afterSale = (what: RowRef) => AFTER_SALE.some((n) => sameDate(what, n));
/** The packet's dates that can be a reminder now: before winning, not the post-sale ones; never a sale day that has
 *  passed; and once the deed is ticked, not the redemption period. */
/** A contract window that ended (a cancel-by date, the seller's disclosure) doesn't lead over an inspection, appraisal
 * or loan deadline in the next 2 days: Your next action and Key dates both use this. */
/** A Nevada tax sale's open SID payoff comes before the deed's recording: the Treasurer can't issue the deed until it's paid
 *  (NRS 361.595(6)), and missing it voids the sale. Its date is capped at the 20-day deadline. */
export function sidFirst<T extends { what: string; when: string; days: number }>(nd: T | null, p: PacketData, d: Pick<Deal, 'state' | 'kind'>, now: Date): T | (PacketData['dates'][number] & { days: number }) | null {
  if (!nd || d.state !== 'NV' || d.kind !== 'taxSale' || !RECORDED_ROWS.some((r) => sameDate(nd, r))) return nd;
  const sp = p.dates.find((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved);
  if (!sp) return nd;
  const dl = sidDeadline(p);
  const when = dl && sp.when > dl ? dl : sp.when;
  return { ...sp, when, days: Math.round((Date.parse(`${when}T12:00:00Z`) - Date.parse(`${dayOf(d, now)}T12:00:00Z`)) / 86400000) };
}
export function contingencyFirst<T extends { what: string; when: string; days: number }>(nd: T | null, p: PacketData, now: Date, stage: string, kind?: string, state?: Deal['state']): T | (PacketData['dates'][number] & { days: number }) | null {
  const today = state ? dayOf({ state }, now) : readerDay(now);
  if (!nd || nd.days >= 0 || stage !== 'contract' || !windowEnded(nd, -nd.days, kind, state)?.ask) return nd;
  const soon = p.dates.filter((x) => !x.resolved && x.when && x.when >= today && ['Inspection period ends', 'Option period ends', 'Appraisal deadline', 'Loan approval deadline'].some((n) => sameEvent(x, n))).sort((x, y) => x.when.localeCompare(y.when))[0];
  const days = soon ? Math.round((new Date(`${soon.when}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 864e5) : 99;
  /* (a closing date that has already passed comes before a deadline still ahead: it closed, or its date moved) */ const closed = soon && days <= 2 ? p.dates.filter((x) => !x.resolved && !!x.when && x.when < today && sameEvent(x, 'Closing')).sort((x, y) => x.when.localeCompare(y.when))[0] : undefined;
  if (closed) return { ...closed, days: Math.round((new Date(`${closed.when}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 864e5) };
  return soon && days <= 2 ? { ...soon, days } : nd;
}
/** At a certificate-first win, the redemption end and the deed are ahead: not reminders yet (and not behind you). */
export const notYet = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }, stage: string, p?: PacketData, now: Date = new Date()) => (stage === 'contract' && wayOf(d) !== 'offer' && certificateFirst(d) ? [DEED_AFTER_WAIT, 'Redemption period ends'].filter((n) => !(p?.dates.some((x) => sameDate(x, n) && x.when && x.when < dayOf(d, now)))) : []);
/** A deed date typed before the redemption ends (the end typed or worked out, still ahead): that end, else ''. */
export const earlyDeedEnd = (d: Pick<Deal, 'kind' | 'state'> & { id?: string; plan?: Deal['plan'] }, p: PacketData, now: Date, deedOn = p.dates.find((x) => sameDate(x, DEED_AFTER_WAIT) && x.when && !x.resolved)?.when ?? '') => { if (!certificateFirst(d) || ticked(p, 'Redemption period ends') || !deedOn) return ''; const e = redemptionEnd(d, p); return e && e >= dayOf(d, now) && deedOn < e ? e : ''; };
/** An offer's earnest money marked sent on the roadmap counts as its date row handled (one answer, not two). */
const STEP_ROWS: Record<string, string[]> = { deposit: ['Earnest money due'], inspect: ['Inspection period ends', 'Option period ends'], 'loan-approval': ['Loan approval deadline'], appraise: ['Appraisal deadline'] };
let settling = false;
/** Every roadmap step marked done (or, but for the deposit, "doesn't apply") for this offer ticks one date row of its
 * kind, once: when it's marked, or when that row is added or dated later. The row carries the step's name, so the
 * answer travels with the packet (backups too), survives a rename, and a row you untick stays unticked. */
export function settleAllSteps(dealKey: string) {
  if (settling || !dealKey.startsWith('analyzed:')) return;
  settling = true;
  try {
    // (An earlier build kept which row each step ticked in its own store: move that onto the rows, once.)
    try {
      const old = JSON.parse(localStorage.getItem('deedowl.stepRows.v1') ?? 'null') as Record<string, Record<string, string>> | null;
      const mine = old && typeof old === 'object' ? old[dealKey] : undefined;
      if (mine && typeof mine === 'object') {
        let pk = loadPacket(dealKey);
        for (const [id, what] of Object.entries(mine)) {
          if (!STEP_ROWS[id] || pk.dates.some((x) => x.step === id || x.step === `~${id}`)) continue;
          const exact = what === '(already handled)' ? pk.dates.findIndex((x) => x.resolved && STEP_ROWS[id].some((n) => sameEvent(x, n))) : pk.dates.findIndex((x) => x.what === what);
          // (Renamed, or ticked by hand first: mark the first row of its kind as settled, leaving its tick as it is.)
          const k = exact >= 0 ? exact : pk.dates.findIndex((x) => STEP_ROWS[id].some((n) => sameEvent(x, n)));
          // (The step's own tick: the step can undo it. A row you unticked, or ticked yourself: yours.)
          if (k >= 0) pk = { ...pk, dates: pk.dates.map((x, i) => (i === k ? { ...x, step: what !== '(already handled)' && (exact >= 0 || x.resolved) ? id : `~${id}` } : x)) };
        }
        savePacket(dealKey, pk);
        const { [dealKey]: _done, ...rest } = old!;
        if (Object.keys(rest).length) localStorage.setItem('deedowl.stepRows.v1', JSON.stringify(rest)); else localStorage.removeItem('deedowl.stepRows.v1');
      }
    } catch { /* an unreadable old record: nothing to move */ }
    const prog = dealProgress(dealKey);
    for (const id of Object.keys(STEP_ROWS).filter((k) => prog.done.includes(k) || (k !== 'deposit' && prog.status[k] === 'na'))) {
      const p = loadPacket(dealKey);
      if (p.dates.some((x) => x.step === id || x.step === `~${id}`)) continue;
      const own = p.dates.findIndex((x) => x.resolved && STEP_ROWS[id].some((n) => sameEvent(x, n)));
      if (own >= 0) { savePacket(dealKey, { ...p, dates: p.dates.map((x, k) => (k === own ? { ...x, step: `~${id}` } : x)) }); continue; }
      settleStepRow(dealKey, id);
    }
  } finally {
    settling = false;
  }
}
/** A roadmap step set back (to do, or a deposit that doesn't apply): untick the row it ticked; let it settle again later. */
export function unsettleStep(dealKey: string, stepId: string) {
  const p = loadPacket(dealKey);
  if (!p.dates.some((x) => x.step === stepId || x.step === `~${stepId}`)) return;
  settling = true;
  try {
    savePacket(dealKey, { ...p, dates: p.dates.map((x) => (x.step === stepId ? (({ step: _s, ...rest }) => ({ ...rest, resolved: false }))(x) : x.step === `~${stepId}` ? (({ step: _s, ...rest }) => rest)(x) : x)) });
  } finally {
    settling = false;
  }
}
onPacketSaved(settleAllSteps);
/** A roadmap step marked done on an offer: tick its one date row in the packet (the row named for it, else the
 * earliest open one of that kind), so the table, Key dates and the reminders all agree. */
export function settleStepRow(dealKey: string, stepId: string): string {
  const names = STEP_ROWS[stepId];
  if (!names || !dealKey.startsWith('analyzed:')) return '';
  const d = loadDeals().find((x) => `analyzed:${x.id}` === dealKey);
  if (!d || wayOf(d) !== 'offer') return '';
  const p = loadPacket(dealKey);
  const open = p.dates.map((x, k) => ({ x, k })).filter(({ x }) => !x.resolved && names.some((n) => sameEvent(x, n)));
  const pick = open.find(({ x }) => names.some((n) => x.what.trim() === n)) ?? [...open].sort((a, b) => (a.x.when || '9999').localeCompare(b.x.when || '9999'))[0];
  if (!pick) return '';
  savePacket(dealKey, { ...p, dates: p.dates.map((x, k) => (k === pick.k ? { ...x, resolved: true, step: stepId } : x)) });
  return pick.x.what;
}
/** The first month to record: the purchase month if bought on the 1st (or it's already recorded), else the next one. */
export const firstFullMonth = (o: { boughtOn: string; months: { month: string }[] }): [number, number] => { let [y, m] = o.boughtOn.slice(0, 7).split('-').map(Number); if (Number(o.boughtOn.slice(8, 10)) > 1 && !o.months.some((x) => x.month === o.boughtOn.slice(0, 7))) { m += 1; if (m > 12) { m = 1; y += 1; } } return [y, m]; };
/** What the records came before: the sale (void), being picked (a lien), the win (an auction won or redeemed), else the purchase. */
export const beforeWhat = (d: Deal) => (sidState(d) === 'void' ? 'the sale' : d.kind === 'lien' ? 'you were picked' : wayOf(d) !== 'offer' && (stageOf(d) === 'contract' || redeemedOf(d) || (certificateFirst(d) && !!d.id && (redeemedIn(loadPacket(`analyzed:${d.id}`)) || (['closed', 'owned'].includes(stageOf(d)) && !ticked(loadPacket(`analyzed:${d.id}`), DEED_AFTER_WAIT))))) ? 'you won' : 'you bought');
/** The packet parts that, at this stage, are records from before you bought (the page and the download agree). */
export const recordParts = (d: Deal) => (sidState(d) === 'void' || ['closed', 'owned'].includes(stageOf(d)) || finishedDeal(d) ? ['plan', 'property', 'cash', 'numbers', 'evidence', 'pros', 'decision'] : stageOf(d) === 'contract' && !paidAtWin(d) ? ['plan', 'property', 'numbers', 'pros', 'decision'] : ['plan', 'property', 'cash', 'numbers', 'pros', 'decision']);
/** A passed offer's earnest money, back from escrow. */
export const EARNEST_BACK = 'Earnest money returned';
/** Rows an offer's buyer records from the closing tasks (or the roadmap step does instead). */
export const TITLE_REVIEWED = 'Title commitment reviewed';
export const INSURED_ROW = 'Insurance in place';
export const WALKTHROUGH_ROW = 'Final walkthrough done';
/** A task recorded by its own row: the row decides (unticked, it's open again); without one, the roadmap step does. */
const recordDone = (p: PacketData, row: string, step: boolean) => { const r = p.dates.find((x) => sameDate(x, row)); return r ? !!r.resolved : step; };
/** Set while a finished deal looks for the next open one (its tasks never look again). */
let findingNext = false;
/** The open property to go on to after another is finished or passed: one with a date that has passed, then one with
 *  something waiting, else the most recently updated (My plan and the packet both use this). */
export function nextOpenDeal(fromId: string): Deal | undefined {
  const others = loadDeals().filter((x) => x.id !== fromId && !x.practice && stageOf(x) !== 'passed' && !finishedDeal(x) && !soldOf(x)).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  if (!others.length) return undefined;
  const outer = !findingNext;
  findingNext = true;
  try {
    // (Then the one My plan would focus on among them: a property under way before one you're only researching.)
    const focus = focusDealId(others);
    // (The most serious first, the same order My plan's "Another property needs your attention" uses.)
    const pressing = others.filter((x) => needsAnswerNow(dealNextTask(x))).sort((a, b) => pressingWeight(dealNextTask(a)) - pressingWeight(dealNextTask(b)) || (dealNextTask(a).days ?? 99) - (dealNextTask(b).days ?? 99));
    return pressing[0] ?? others.find((x) => dealNextTask(x).urgent) ?? others.find((x) => `analyzed:${x.id}` === focus) ?? others[0];
  } finally { if (outer) findingNext = false; }
}
/** The row a Nevada tax-sale buyer records once the city or county has sent the Treasurer its SID payment affidavit. */
export const SID_AFFIDAVIT_SENT = 'SID payment affidavit sent to the Treasurer';
export const remindable = (p: PacketData, now: Date, early: boolean, behind: string[] = [], saleToday = readerDay(now)): PacketData => {
  const deed = ticked(p, DEED_AFTER_WAIT);
  // (Every row counts in the deal's day, wherever the reader is: callers pass that day as saleToday.)
  const past = (x: { when: string; what: string }) => !!x.when && x.when < saleToday;
  return { ...p, dates: p.dates.filter((x) => !(early && afterSale(x)) && !(EVENTS.some((n) => sameDate(x, n)) && (past(x) || !early)) && !(!early && BEFORE_SALE.some((n) => sameDate(x, n))) && !((deed || redeemedIn(p)) && sameDate(x, 'Redemption period ends')) && !(redeemedIn(p) && [DEED_AFTER_WAIT, REDEEMED_ROW, 'Earliest you may act (unpaid lien)', 'Certificate expires'].some((n) => sameDate(x, n))) && !behind.some((n) => sameDate(x, n)) && !(!x.resolved && [...RECORDED_ROWS, DEED_AFTER_WAIT].some((r) => sameDate(x, r) && p.dates.some((y) => y !== x && y.resolved && !!y.when && sameDate(y, r)))) && !handledCopy(p, x)) };
};
/** The usual dates a stage has put behind you: once it's closed or owned, the ones before closing and the recording rows. */
export const behindStage = (d: Pick<Deal, 'kind' | 'state'> & { plan?: Deal['plan']; id?: string }, stage: DealStage): string[] =>
  (stage === 'researching' || stage === 'offer') && wayOf(d) === 'offer' ? CONTRACT_ROWS.filter((n) => n !== 'Offer accepted' && n !== 'Acceptance') : stage === 'contract' && wayOf(d) !== 'offer' ? ['Bidder registration', 'Registration', 'Sale day', ...(paidAtWin(d) ? ['Payment deadline'] : [])] : stage === 'contract' && d.kind === 'short' && approvedOn(d) && approvedOn(d) <= dayOf(d, new Date()) && d.id && loadPacket(`analyzed:${d.id}`).dates.every((x) => !sameDate(x, 'Lienholder approval deadline') || !x.when || approvedOn(d) <= x.when) ? ['Lienholder approval deadline'] : stage === 'closed' || stage === 'owned' ? [...suggestedDates(d).filter((n) => !afterSale(n) || RECORDED_ROWS.some((r) => sameDate(n, r))), ...(stage === 'owned' && certificateFirst(d) && deedInHand(d) ? ['Redemption period ends', DEED_AFTER_WAIT] : [])] : [];
/** Rows that mark an event, not a deadline: once their date has passed, they aren't a reminder. */
const EVENTS = ['Sale day', 'Contract signed', 'Offer accepted (Day 0)', 'Acceptance (Day 0)', 'Approval notice received'];
/** Registration rows: past the bidding (won, closed), they're behind you. */
const BEFORE_SALE = ['Registration', 'Bidder registration', 'Sealed bid and full payment due'];
/** Sale day is marked handled, or its date has passed: time to say whether you won. */
export const saleOver = (p: PacketData, now: Date) => p.dates.some((x) => sameDate(x, 'Sale day') && (x.when ? x.when < readerDay(now) || (!!x.resolved && x.when <= readerDay(now)) : !!x.resolved));
/** The same for a Nevada sale, counted in Nevada's day (its steps run in Nevada days, wherever the reader is). */
export const saleOverFor = (d: { state?: Deal['state']; kind?: Deal['kind']; county?: string }, p: PacketData, now: Date) => { if (d.state !== 'NV') return saleOver(p, now); const today = nvParts(now).day; return p.dates.some((x) => sameDate(x, 'Sale day') && (x.when ? x.when < today || (!!x.resolved && x.when <= today) : !!x.resolved)); };
/** A row marked handled, with or without its date (the deed: you have it). */
const ticked = (p: PacketData, what: string) => p.dates.some((x) => sameDate(x, what) && !!x.resolved);
/** A Nevada tax sale's answer from the Treasurer that no SID affidavit was filed (NRS 361.595(6)). */
export const NO_SID_ROW = 'Treasurer confirmed no SID affidavit';
/** A redemption: the row for its payoff, added by "It was redeemed". */
export const REDEEMED_ROW = 'Redemption money collected';
export const redeemedIn = (p: PacketData) => p.dates.some((x) => sameDate(x, REDEEMED_ROW));
/** Who pays a redemption's money: you, or the sheriff for you (NRS 21.230(1), (3)); an HOA sale's, you (NRS 116.31166(3));
 *  an IRS sale's, you, or the IRS if you can't be found in the county (26 U.S.C. 6337(b)(2)). */
const payoffRow = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string }) => ({ when: '', what: REDEEMED_ROW, who: d.state === 'CA' && d.kind === 'court' ? (/* (calows22, C30-F2: a sold deal's money may be the buyer's) */ soldOf(d) ? 'The levying officer (usually the sheriff), who holds the redemption money' : 'The levying officer (usually the sheriff), who holds the redemption money for you') : d.state === 'CA' && d.kind === 'hoa' ? 'The trustee who ran the sale, or the person who redeemed' : d.kind === 'court' && d.state === 'UT' ? 'The person who redeemed' : d.kind === 'court' ? 'The person who redeemed, or the sheriff for them' : d.kind === 'taxSale' && d.state === 'TX' ? 'The former owner, or the county tax assessor-collector for them' : d.kind === 'irs' ? 'The person who redeemed (the IRS, if you couldn’t be found)' : 'The person who redeemed' });
/** On a task about something else: the redemption is a different event, so the button names it. */
const redeemLabel = (d: Pick<Deal, 'kind' | 'state'> & { id?: string; plan?: Deal['plan'] }, p: PacketData, now: Date = new Date()) => { const e = redemptionEnd(d, p); /* (X1f, CLX5-7: an Arizona or Utah court sale's closed last day: both days, in the wait step's words) */ const z = !redeemedSold(d) ? azutClosedEnd(d, p) : undefined; const today = dayOf(d, now); return `${redeemedSold(d) ? REDEEMED_SOLD_LABEL : 'Someone redeemed it: collect the payoff'}${/* (X1m, CL12-6: Arizona's closed last day: a short button; the date note goes in the step's text, azRedeemNote) */ z && today <= z.end && (d.state === 'AZ' || /* (X1u, CL20-4: Utah's too) */ d.state === 'UT') ? '' : z && today <= z.end ? ` (the redemption period runs until ${soldWaitUntil(d, p, { end: z.end, last: z.next }, today)})` : e && e >= dayOf(d, now) ? (caCourtUnconfirmed(d) ? ` (if the sale is subject to redemption, the period runs until ${prettyDay(e)})` : ` (${/* (X1p, CL15-5: Arizona's court sale, the owner's period) */ d.state === 'AZ' && d.kind === 'court' ? 'the owner’s redemption period' : 'the redemption period'} runs until ${/* (X1c, item 17: a California HOA's 90th day on a weekend or holiday, in the wait step's own words, caHoaUntil) */ d.state === 'CA' && d.kind === 'hoa' && !redeemedSold(d) && e === lawRedemptionEnd(d as Deal, p) && caHoaNextDay(e) ? caHoaUntil(e, dayOf(d, now), true) : prettyDay(e)})`) : ''}`; };
/** calows24, T32-F2: the button on a California court or HOA deal the reader sold: the step it leads to settles the money. */
const REDEEMED_SOLD_LABEL = 'Someone redeemed it after I sold it: settle the money';
const redeemButton = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string }, label = redeemedSold(d) ? REDEEMED_SOLD_LABEL : 'Someone redeemed it: collect the payoff') => ({ stage: 'closed' as DealStage, label, addRow: payoffRow(d) });
/** X1m (CL12-6), X1u (CL20-4, Utah too): an Arizona or Utah court sale whose last redemption day is a closed day: the button is just "Someone redeemed it:
 *  collect the payoff", and the step it rides on says until when the owner's redemption period runs (once: not if the step names that day). */
const azRedeemNote = (t: PlanTask, d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }, p: PacketData, now: Date): PlanTask => {
  /* (X1u, CL20-4: a Utah court sale's closed last day the same way: the button stays short, the date note goes in the step) */
  const z = (d.state === 'AZ' || d.state === 'UT') && !redeemedSold(d) ? azutClosedEnd(d, p) : undefined; const today = dayOf(d, now);
  if (!z || today > z.end || (t.text ?? t.label).includes(prettyDay(z.end))) return t;
  /* (X1n, CC13-1: the owner's period; lien creditors' 5-day turns come after it, A.R.S. 12-1282(C)) */ const add = ` ${d.state === 'AZ' ? 'The owner’s redemption period' : 'The redemption period'} runs until ${soldWaitUntil(d, p, { end: z.end, last: z.next }, today)}.`;
  const join = (w: string) => (/[.!?”)]$/.test(w.trim()) ? w : `${w}.`) + add;
  return { ...t, label: join(t.label), ...(t.text ? { text: join(t.text) } : {}) };
};
/** A flip's recorded sale (in its packet's owned section). */
export const soldOf = (d: { id?: string }) => (d.id ? loadOwned()[d.id]?.sold : undefined);
/** calows21, T29-F1: a redeemed California court or HOA deal the reader had sold: what they may owe their buyer is the
 *  attorney's question (it depends on their sale contract*). '' otherwise; else a sentence without its full stop. */
/*  calows22, C30-F2 and CL30-3: the redemption ends the buyer's ownership (CCP 729.080(d)), and the levying officer pays the
 *  money to "the purchaser" (729.080(b)): whether that is the reader or their buyer is the attorney's question too*. */
/** calows23, T31-F2 and CL31-2: whether a California court or HOA deal was redeemed after the reader sold it (caRedeemedSold). */
export const caRedeemedAfterSale = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string }): boolean => !!d.id && redeemedIn(loadPacket(`analyzed:${d.id}`)) && !!redeemedSold(d);
/** calows24, T32-F3: a redeemed deal whose redemption money is marked collected or settled (REDEEMED_ROW ticked). */
export const redeemedFinished = (d: { id?: string }): boolean => redeemedOf(d);
/** calows25, T33-F2: whether a redeemed deal's packet shows the settle or collect step as Your next action (not at Passed
 *  set by hand, for one), so a line elsewhere points to it only when it's there. */
export const payoffStepShown = (id?: string): boolean => { const d = id ? loadDeals().find((x) => x.id === id) : undefined; return !!d && dealNextTask(d).key === 'payoff'; };
/** calows24, CL32-2: such a deal with its redemption money marked settled (the settle press ticks REDEEMED_ROW). */
export const caRedeemedSettled = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string }): boolean => caRedeemedAfterSale(d) && redeemedOf(d);
/** calows24, CL32-4: how the REDEEMED_ROW row reads on a California court or HOA deal redeemed after the reader sold it
 *  (Key dates, the download): "Redemption money settled". The stored row keeps its name, so every step still finds it;
 *  redeemedRowStored turns the shown words back when the reader edits them. Other deals: unchanged. */
export const REDEEMED_SOLD_ROW = 'Redemption money settled';
export const redeemedRowShown = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string }, what: string): string => (sameDate(what, REDEEMED_ROW) && caRedeemedAfterSale(d) ? what.replace(/^(\s*)redemption money collected/i, `$1${REDEEMED_SOLD_ROW}`) : what);
/*  (T33-F1: keyed on the deal (sold, California court or HOA), not on the saved row, which the first keystroke of an edit
 *  already renamed; a row the reader added themselves keeps whatever they type.) */
export const redeemedRowStored = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string }, what: string, own?: boolean): string => (!own && /^\s*redemption money settled/i.test(what) && !!redeemedSold(d) ? what.replace(/^(\s*)redemption money settled/i, `$1${REDEEMED_ROW}`) : what);
/** calows25, T34-F1: a Key dates name edit. Only the row that is (or, mid-edit, was) the redemption row maps the shown
 *  "Redemption money settled" back to its stored name: the row keeps that identity (`redeem`) from its first keystroke,
 *  while its name still reads as REDEEMED_ROW (rows saved by earlier builds carry no marker, and get it then), so a
 *  delete-and-retype keeps the record, and another row renamed to those words stays as typed. A row the reader added
 *  keeps whatever they type. The marker is written only where the mapping applies (sold California court or HOA deals). */
export const redeemedRowEdit = <T extends { what: string; own?: boolean; redeem?: boolean }>(d: { kind?: Deal['kind']; state?: Deal['state']; id?: string }, y: T, typed: string): T => {
  const was = !y.own && (!!y.redeem || sameDate(y.what, REDEEMED_ROW)) && !!redeemedSold(d);
  return was ? { ...y, what: redeemedRowStored(d, typed), redeem: true } : { ...y, what: typed };
};
/** calows25, CL34-6: the redemption row's Who as Key dates and the download show it on a deal redeemed after the reader sold
 *  it: the levying officer the site wrote, without "who holds the redemption money" or a parenthesis inside the row's own.
 *  A Who the reader typed, and every other row and deal, shows as stored. */
export const redeemedWhoShown = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string }, x: { what: string; who?: string; own?: boolean }): string => (!x.own && sameDate(x.what, REDEEMED_ROW) && /^The levying officer \(usually the sheriff\), who holds the redemption money( for you)?$/.test(x.who ?? '') && caRedeemedAfterSale(d) ? 'The levying officer, usually the sheriff' : x.who ?? '');
/*  xs1 (E7): every state's sale with a redemption period after which the reader can have sold (a certificate first, or a
 *  Texas deed-first redemption): the same attorney question. California's sentence keeps its own law (CCP 729.080(d)). */
const redeemedSold = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }): string => ((so) => (!so || !d.kind ? '' : d.state === 'CA' && (d.kind === 'court' || d.kind === 'hoa') ? `Someone redeemed it after you sold it on ${prettyDay(so.on)}, which ends your buyer’s ownership: ask your attorney now whether the redemption money is yours or your buyer’s, and what you owe your buyer*` : certificateFirst({ kind: d.kind, state: d.state, id: d.id, plan: d.plan }) || txRedemption({ kind: d.kind, state: d.state, id: d.id, plan: d.plan }) ? `Someone redeemed it after you sold it on ${prettyDay(so.on)}: ask your attorney now what that means for your buyer, whether the redemption money is yours or your buyer’s, and what you owe your buyer*` : ''))(soldOf(d));
/** A deal whose redemption payoff is marked collected in its packet. */
const redeemedOf = (d: { id?: string }) => !!d.id && ticked(loadPacket(`analyzed:${d.id}`), REDEEMED_ROW);
/** A certificate-first deal that was redeemed, with its payoff not yet collected. */
export const redeemingNow = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }) => !!d.id && (certificateFirst(d) || /* (xs1, E2) */ txRedemption(d) || (wayOf(d) === 'lien' && (d.state === 'NV' || /* (xs1, E6) */ d.state === 'AZ'))) && redeemedIn(loadPacket(`analyzed:${d.id}`)) && !redeemedOf(d);
/** "The owner paid": starts a Nevada SID lien's payoff (its stage stays). */
const lienPaidButton = (d: Deal, stage: DealStage) => (d.state === 'AZ' ? /* (xs1, E6) */ { stage, label: `The owner paid for ${d.name || 'this lien'}: collect it from the county treasurer`, addRow: { when: '', what: REDEEMED_ROW, who: 'The county treasurer that sold the lien' } } : { stage, label: `The owner paid for ${d.name || 'this lien'}: collect it from the Treasurer`, addRow: { when: '', what: REDEEMED_ROW, who: 'The Treasurer who sold the certificate' } });
/** A Nevada SID lien paid off: the Treasurer pays the certificate holder what the owner paid (NRS 271.595(2)). */
const lienPayoff = (d: Deal, p: PacketData) => task({ key: 'payoff', label: `Collect the payoff for ${d.name || 'this lien'} from the ${d.state === 'AZ' ? 'county treasurer' : 'Treasurer'}`, produces: d.state === 'AZ' ? /* (xs1, E6) */ 'the redemption money from the county treasurer, which pays it on demand when you surrender the certificate of purchase (A.R.S. 42-18155(A)): the lien amount with interest at the certificate’s rate, plus later taxes you paid that were endorsed on the certificate, with interest (42-18153). Get a receipt. Then mark it finished' : 'the payoff the owner paid, from the Treasurer who sold the certificate (NRS 271.595(2)), with a receipt. Then mark it finished', href: packetHref(d, 'dates'), tick: { label: `I was repaid for ${d.name || 'this lien'}: mark it finished`, row: REDEEMED_ROW, then: 'passed' }, undo: { label: 'Not paid after all? Undo', removeRow: REDEEMED_ROW }, answer: true, support: [L.pro('cpa')], done: ticked(p, REDEEMED_ROW) });
/** xs1 (E1, E2): what a redemption repays, in the payoff step, where the state's law has its own words ('' for the others). */
const payoffAmount = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }): string => d.kind === 'court' && d.state === 'AZ' ? 'your price plus 8%, plus the taxes and assessments you paid after the sale, with interest (A.R.S. 12-1285(A)), less the rents you received, which are credited against it (12-1288(A)): have your receipts and your record of the rents ready'
  : d.kind === 'court' && d.state === 'UT' ? 'the sale price plus 6%, plus the taxes, assessments, insurance, upkeep, repairs and other liens you paid and recorded notice of with the county recorder, plus 6% (URCP 69C(e)), less the rents you received, which are credited against it (69C(i)): have your receipts and recorded notices ready'
  : txRedemptionRule(d) === 'long' || txRedemptionRule(d) === 'short' ? `your price, the deed recording fee, and the taxes, penalties, interest and costs you paid (costs include insurance, upkeep and repairs a code, an ordinance or an existing lease requires), plus a premium of ${txRedemptionRule(d) === 'long' ? '25% in the first year or 50% in the second' : 'up to 25%'} (Tax Code 34.21(a), (e), (g)); if the former owner asked in writing for a list of your costs, only the costs on the list you sent count (34.21(i)): have your receipts ready`
  : txRedemptionRule(d) === 'subdivision' ? 'your price, the deed recording fee, and the HOA assessments, taxes, penalties and interest you paid after the sale, plus the court costs of any eviction suit (Property Code 209.011(e)(2)); rent you collected is credited against it (209.011(i)): have your receipts ready'
  : txRedemptionRule(d) === 'condo' ? 'your bid plus 6% a year interest, the assessments you paid after the sale, and reasonable costs you incurred as owner, such as upkeep and leasing; rent you collected is credited against it (Property Code 82.113(g)): have your receipts ready'
  : '';
/** xs1 (E1, E2): who pays the redemption money, where the state's law has its own words ('' for the others). */
const payoffHow = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }): string => d.kind === 'court' && d.state === 'AZ' ? 'The person who redeemed pays you, or pays the sheriff who made the sale (A.R.S. 12-1285(B)): ask the sheriff’s civil office whether it holds the money.'
  : d.kind === 'court' && d.state === 'UT' ? 'The person who redeemed pays you and serves you with the papers the rule lists (URCP 69C(c)); you then sign a certificate of redemption for them, which they record (69C(g)).'
  : d.kind === 'taxSale' && txRedemption(d) ? 'The owner pays you, or pays the county tax assessor-collector with an affidavit, who pays you on demand (Tax Code 34.21(f), (f-1)). The owner will expect a quitclaim deed from you (34.21(f), (j)): have your attorney review it*.'
  : d.kind === 'hoa' && txRedemption(d) ? (txRedemptionRule(d) === 'condo' ? 'The owner (or a lienholder) pays you, and you then sign a deed back to them right away (Property Code 82.113(g)).' : /* (X1c, CX3-F2: a buyer other than the HOA gets the HOA's paid affidavit before deeding back, 209.011(j)) */ 'The owner (or a lienholder) pays you. Before you sign a deed back to them, get the HOA’s affidavit that the amounts owed it were paid (Property Code 209.011(j)), then sign the deed right away (209.011(e), (f)).')
  : '';
/** xs1 (E7): who the redemption money goes to on a deal the reader sold, in each state's words (California keeps its own text). */
const soldPayoffHow = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }): string => d.kind === 'irs' ? 'The person who redeemed pays the purchaser at the IRS sale (you, on its records), or the IRS if the purchaser can’t be found in the county (26 U.S.C. 6337(b)(2)).'
  : d.kind === 'court' && d.state === 'AZ' ? 'The person who redeemed pays the purchaser at the sheriff’s sale (you, on its records), or pays the sheriff (A.R.S. 12-1285(B)): ask the sheriff’s civil office whether it holds the money.'
  : d.kind === 'court' && d.state === 'UT' ? 'The person who redeemed pays the purchaser at the sheriff’s sale (you, on its records) and serves the papers the rule lists (URCP 69C(c)); a certificate of redemption is then signed and recorded (69C(g)).'
  : d.kind === 'court' ? 'The person who redeemed pays the purchaser at the sheriff’s sale (you, on its records), or pays the sheriff (NRS 21.230): ask the sheriff’s civil office whether it holds the money.'
  : d.kind === 'taxSale' && d.state === 'TX' ? 'The owner pays the purchaser, or pays the county tax assessor-collector with an affidavit, who pays the purchaser on demand (Tax Code 34.21(f), (f-1)).'
  : d.kind === 'hoa' && d.state === 'TX' ? `The owner pays the purchaser at the sale, who signs a deed back to them (Property Code ${txRedemptionRule(d) === 'condo' ? '82.113(g)' : '209.011(e), (f)'}).`
  : 'The person who redeemed pays the purchaser at the HOA sale (you, on its records) (NRS 116.31166(3)).';
/** xs1 (E4): when an unpaid win was due, outside Nevada, in the state's own words where its law says (asterisked where not). */
export const latePayRule = (d: Pick<Deal, 'kind'> & { state?: Deal['state'] }): string => d.kind === 'trustee' && d.state === 'AZ' ? 'Arizona trustee sales are paid by 5:00 p.m. Mountain Standard Time the day after the sale, not counting a Saturday or legal holiday (A.R.S. 33-811(A))'
  : d.kind === 'trustee' && d.state === 'UT' ? 'A Utah trustee sale is paid as the trustee directs (Utah Code 57-1-28(1)(a)), usually at the sale or soon after*'
  : d.kind === 'trustee' && d.state === 'TX' ? 'A Texas trustee sale is paid without delay when the bid is accepted, unless the trustee agreed to a reasonable time (Property Code 51.0075(f))'
  /* (X1t, CC19-2: an Arizona sheriff's sale: the law sets the deadline, as the Won stage line says it) */
  : d.kind === 'court' && d.state === 'AZ' ? 'An Arizona sheriff’s sale is paid in full, with the statutory fees, within 5 working days after the sale, unless the sheriff agrees in writing to more time (A.R.S. 12-1624)'
  : d.kind === 'taxSale' ? 'The sale notice, or the auction’s terms of sale, sets when payment is due*'
  : 'The seller sets the payment deadline, usually in the sale notice*';
/** xs1 (E4): what a winner who doesn't pay risks, outside Nevada, where the state's law says it ('' elsewhere). */
const latePayRisk = (d: Pick<Deal, 'kind'> & { state?: Deal['state'] }): string => d.kind === 'trustee' && d.state === 'AZ' ? '; a winner who doesn’t pay forfeits the deposit and is liable for the loss, including attorney fees (A.R.S. 33-811(A))'
  : d.kind === 'trustee' && d.state === 'UT' ? '; a bidder who refuses to pay forfeits the deposit and is liable for the loss, including interest, costs and attorney fees (Utah Code 57-1-27(1)(j))'
  : d.kind === 'court' && d.state === 'UT' ? '; a bidder who refuses to pay is liable for the difference between the bid and the final sale price (URCP 69B(f))'
  : '';
/** xs1 (E5): a completed sale with no owner redemption after it, outside Nevada: an Arizona, Utah, Texas or California
 *  trustee's sale under the "No redemption" rule (A.R.S. 33-811(E); Utah Code 57-1-28(3); a Texas mortgage foreclosure*;
 *  California has no owner redemption after a trustee's sale), or a Utah tax sale (the owner can redeem only before it,
 *  Utah Code 59-2-1346(1)). */
const noOwnerRedemption = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string }): boolean => !!d.state && ((d.kind === 'trustee' && ['CA', 'AZ', 'UT', 'TX'].includes(d.state) && ruleFor({ state: d.state, kind: 'trustee', id: d.id }) === 'none') || (d.kind === 'taxSale' && d.state === 'UT'));
/** X1c (CX3-F6): the United States' own right after such a sale wiped out a junior federal tax lien: 120 days, or the local
 *  redemption period if longer (26 U.S.C. 7425(d)(1)); as Analyze and the guides say it. */
/*  X1f (CX5-F1): mail counts from the day it was mailed, not the day it came ("five days after delivery by deposit in the
 *  mail"), so the received-day date is given only as the latest it can be; CLX5-3: the heading is the decision and its day
 *  (Home and My plan show it alone), on the received day too; TX5-F1: a lender's or agency's resale (kind reo) leads with
 *  its exemption (1102.2(c), (j)) and has no "hasn't come" answer. `open`: a cancel day still runs ("I cancelled"). */
/*  X1k: CC10-5, the clock starts once the TDS is delivered with Sections I and II (and III, if the seller has an agent)
 *  completed (1102.3(c): "commences when Sections I and II, and, if the seller is represented by an agent in the transaction,
 *  then also Section III … are completed and delivered"); CL10-3, a closing on or before the latest decide-by day gets
 *  Arizona's near-closing warning (`closing`: the open closing day, today or later, '' if none); CC10-3, on a closed deal the
 *  heading never names a day later than the in-person one without it, and the 3/5-day body is hedged ("if the right still
 *  applies*"); CL10-10, shorter (every fact kept): one sentence per way it was delivered, the "hasn't come" facts in one. */
const caTdsText = (when: string, today: string, n: string, reo: boolean, closedWord = '', closing = ''): { text: string; open: boolean } | undefined => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(when) || when > today) return undefined;
  const d3 = plusDaysOf(when, 3); const d5 = plusDaysOf(when, 5);
  const till = (x: string) => (today > x ? `which ended ${prettyDay(x)}` : `until ${prettyDay(x)}`);
  const got = when === today ? `today, ${prettyDay(when)}` : `on ${prettyDay(when)}`;
  const shut = !!closedWord && today <= d5;
  // (X1g, CLX6-4: one short sentence per way it was delivered, in place of one long sentence.)
  const days = `you ${today > d5 ? 'could' : 'can'} cancel by written notice to the seller or the seller’s agent (Civil Code 1102.3(c)). The days count from when it’s delivered with the seller’s sections completed (and the seller’s agent’s, if the seller has one). Handed to you: 3 days, ${till(d3)}. Sent electronically, where you and the seller agreed to handle the sale that way: 5 days, ${till(d5)}. Mailed: 5 days after the postmark (the day it was mailed), so ${prettyDay(d5)} at the latest. How weekends and holidays count is a legal question*.${today > d5 ? ' All of these have ended.' : ''}`;
  const came = `If ${reo ? 'it isn’t exempt, and it' : 'it'} came after you signed your offer${shut ? ' and the right still applies*' : ''}, ${days}`;
  const notCome = 'Not really here yet? Press “It hasn’t come”. The sale stays valid without it, but a seller who willfully or negligently fails to give it is liable for your actual damages (Civil Code 1102.13). Whether to cancel or close without it is a question for your agent or attorney*.';
  const close = today > d5 ? 'If you’re going ahead, mark it handled.' : 'Going ahead: mark it handled. Cancelled in writing in time: mark the deal passed.';
  const warn = !closedWord && closing && today <= d5 && closing <= d5 ? ` Closing is ${closing === today ? `today (${prettyDay(closing)})` : `on ${prettyDay(closing)}`}${closing === d5 ? ', your latest deadline' : `, before your latest deadline (${prettyDay(d5)})`}, so your right to cancel may still be open at closing: ask your agent or attorney now whether to move the closing or decide before it*.` : '';
  // (X1g, CX6-F1: through the 3rd day the heading gives the in-person date and the mail rule (5 days after the postmark,
  //  which can be earlier than 5 days after it came), never a date later than the law allows for a mailed copy. CLX6-5: a
  //  lender's or agency's resale leads with the decision and its day too, if its seller isn't exempt, and says when it's over.
  //  X1h, CLX7-5: electronic delivery named too, with no date for it or for mail, so no date in it is ever later than the law's.)
  const head = today <= d3 ? `${reo ? `If ${n}’s seller isn’t exempt, decide whether to cancel over its TDS` : `Decide whether to cancel ${n} over its Transfer Disclosure Statement`} by ${prettyDay(d3)} if handed to you, or 5 days after mailing or electronic delivery.`
    : today <= d5 ? `${reo ? `If ${n}’s seller isn’t exempt, decide by ${prettyDay(d5)} at the latest whether to cancel over its TDS` : `Decide by ${prettyDay(d5)} at the latest whether to cancel ${n} over its Transfer Disclosure Statement`}, if it was mailed or sent electronically.`
    : `${reo ? `If ${n}’s seller wasn’t exempt, the time to cancel over its TDS, received ${got}, has ended` : `The time to cancel ${n} over its Transfer Disclosure Statement, received ${got}, has ended`}: if you’re going ahead, mark it handled.`;
  const rec = today <= d5 ? ` You recorded it as received ${got}.` : '';
  // (X1j, TX9-F2: on a deal marked closed, or with its closing marked handled, while the right still runs: no "mark the deal
  //  passed"; whether it still applies, and how, is the attorney's question, as Arizona's affidavit step.)
  if (shut) {
    const by = today <= d3 ? `now (by ${prettyDay(d3)} if it was handed to you, ${prettyDay(d5)} at the latest)` : `now (by ${prettyDay(d5)} at the latest, if it was mailed or sent electronically)`;
    const chead = `${reo ? `If ${n}’s seller isn’t exempt, ask` : 'Ask'} your attorney ${by} whether you can still cancel the purchase of ${n} over its Transfer Disclosure Statement*.`;
    const cbody = ` Now that ${closedWord}, whether the right to cancel still applies, and how, is a question for your attorney*. You recorded it as received ${got}.`;
    const cclose = 'If you’re going ahead, mark it handled; if you cancel, record it with “I cancelled” and follow your attorney’s advice.';
    if (reo) return { open: true, text: `${chead}${cbody} Its seller may not have to give one: ${CA_TDS_REO_EXEMPT}. ${came} ${cclose}` };
    return { open: true, text: `${chead}${cbody} ${came} ${cclose} If you entered this date before it came and it hasn’t come yet, press “It hasn’t come”.` };
  }
  // (X1l, CL11-4: the near-closing warning straight after the decision and its day, as Arizona's.)
  if (reo) return { open: today <= d5, text: `${head}${rec}${warn} Its seller may not have to give one: ${CA_TDS_REO_EXEMPT}. If the seller is exempt, there’s no TDS cancel right: rely on your inspection period. ${came} ${close}` };
  return { open: today <= d5, text: `${head}${rec}${warn} ${came} ${notCome}${today > d5 ? '' : ` ${close}`}` };
};
export { CA_TDS_MISSING_ROW } from './dealPacket';
/** X1f (CLX5-3): the day "It hasn't come" dates its open row: 3 days before a dated closing still ahead (else the closing,
 *  else today), and always after the TDS row's own date, so the note comes back as a step before closing. */
const caTdsMissWhen = (p: PacketData, tdsWhen: string, today: string): string => {
  const cl = p.dates.find((x) => !x.own && sameEvent(x, 'Closing') && !!x.when)?.when ?? '';
  const c3 = cl ? plusDaysOf(cl, -3) : '';
  // (X1g, CLX6-6: with closing 3 days away or less, today, so the reminder leads now, never on the closing day.)
  const w = c3 && c3 > today ? c3 : today;
  return /^\d{4}-\d{2}-\d{2}$/.test(tdsWhen) && w <= tdsWhen ? plusDaysOf(tdsWhen, 1) : w;
};
/** X1f (CLX5-3): that open row's step: ask before closing; "It came today" restores the received step (a new cancel deadline). */
const caTdsMissText = (p: PacketData, n: string, today: string, az = false, closedWord = ''): string => {
  const cl = p.dates.find((x) => !x.own && sameEvent(x, 'Closing') && !!x.when && x.when >= today)?.when ?? '';
  // (X1j, TX9-F2: on a deal marked closed, or with its closing marked handled, there's no "before closing": the attorney's question.)
  if (closedWord) return az
    ? `${n}’s affidavit of disclosure hasn’t come, and ${closedWord}: ask your attorney what that means for your right to rescind*. A seller the law covers must give it to you at least 7 days before the transfer (A.R.S. 33-422(A)), and you can rescind within 5 days after it’s given to you (33-422(D)). If it comes, press “It came today” to add the day that right ends, the 5th day after it came (if it came on an earlier day, enter that day under “It came on” on its “Affidavit of disclosure due” row in Key dates instead).`
    : `${n}’s Transfer Disclosure Statement hasn’t come, and ${closedWord}: ask your attorney what that means for you*. The time to cancel starts only once it’s delivered (Civil Code 1102.3(c)), and the sale stays valid without it, but a seller who willfully or negligently fails to give it is liable for your actual damages (Civil Code 1102.13). If it comes, press “It came today” to see your deadline to cancel (if it came on an earlier day, enter that day on its “${CA_TDS_ROW}” row in Key dates instead).`;
  // (X1f, CLX5-5: Arizona's affidavit, A.R.S. 33-422(A), (D).)
  if (az) return `${n}’s affidavit of disclosure hasn’t come: before closing${cl ? ` on ${prettyDay(cl)}` : ''}, ask your agent or attorney what that means for your right to cancel*. A seller the law covers must give it to you at least 7 days before the transfer (A.R.S. 33-422(A)), and you can cancel within 5 days after it’s given to you (33-422(D)). If it comes, press “It came today” to add your deadline to cancel, the 5th day after it came (if it came on an earlier day, enter that day under “It came on” on its “Affidavit of disclosure due” row in Key dates instead).`;
  return `${n}’s Transfer Disclosure Statement hasn’t come: before closing${cl ? ` on ${prettyDay(cl)}` : ''}, ask your agent or attorney whether to cancel or close without it*. The time to cancel starts only once it’s delivered (Civil Code 1102.3(c)), and the sale stays valid without it, but a seller who willfully or negligently fails to give it is liable for your actual damages (Civil Code 1102.13). If it comes, press “It came today” to see your deadline to cancel (if it came on an earlier day, enter that day on its “${CA_TDS_ROW}” row in Key dates instead).`;
};
/** X1h (CX7-F1, CLX7-1, TX7-F1, CLX7-4, TX7-F5): Arizona's affidavit of disclosure (A.R.S. 33-422). "It came today" adds the
 *  cancel-by row, the 5th day after it came (33-422(D): "for a period of five days after the affidavit of disclosure is
 *  furnished"), not moved for a weekend (the earlier day is never later than the law). Offered wherever the due step shows
 *  and, while the "didn't arrive" note is open, on whatever step leads (azAffidavitAny). */
const azCameRecord = (today: string, closes: string): NonNullable<PlanTask['record']> => ({ label: 'It came today: record it', row: { when: plusDaysOf(today, 5), what: AZ_LAND_CAME_ROW, who: 'Me' }, closes, ...(closes === AZ_LAND_MISSING_ROW ? { closesAt: today } : {}) });
/** An open closing on or before the cancel-by day (and not past): the right may still be open at closing (33-422(D)), and the
 *  seller had to give it at least 7 days before the transfer (33-422(A)). '' otherwise. */
const azCancelAtClosing = (p: PacketData, cancelBy: string, today: string, n: string, lead: boolean): string => {
  const cl = p.dates.find((x) => !x.own && !x.resolved && sameEvent(x, 'Closing') && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when >= today)?.when ?? '';
  if (!cl || cl > cancelBy) return '';
  // (X1i, TX8-F3: "Closing is today" on the closing day, and the right named once there. X1j, CLX9-5: both days named, so
  //  nothing refers back to a date said only in the heading.)
  return lead ? `Closing is ${cl === today ? `today (${prettyDay(cl)})` : `on ${prettyDay(cl)}`}${cl === cancelBy ? ', the same day as that deadline' : `, before the ${prettyDay(cancelBy)} deadline`}, so your right to cancel may still be open at closing: ask your agent or attorney now whether to move the closing or decide before it* (a seller the law covers must give it to you at least 7 days before the transfer, 33-422(A)).`
    : `Your right to cancel ${n} over its affidavit of disclosure runs until ${prettyDay(cancelBy)}${cl === cancelBy ? ', the closing day' : `, after closing on ${prettyDay(cl)}`} (A.R.S. 33-422(D)), and a seller the law covers must give it to you at least 7 days before the transfer (33-422(A)): before closing, ask your agent or attorney whether to move the closing or decide before it*.`;
};
/** X1i (CLX8-1, TX8-F1, TX8-F3): which decision step the open cancel-by row gets. 'closed': the deal is marked closed (or
 *  owned), or its closing is marked handled: no "mark the deal passed" on a closed deal, the attorney answers whether the
 *  right still applies. 'late': under contract with a closing date that has passed unmarked. 'open': otherwise. */
type AzCancelWay = 'open' | 'late' | 'closed';
const azCancelWay = (d: Pick<Deal, 'state'>, p: PacketData, now: Date, stage: DealStage): AzCancelWay => {
  if (stage === 'closed' || stage === 'owned' || closingDoneIn(p, now, d)) return 'closed';
  const today = dayOf(d, now);
  return p.dates.some((x) => !x.own && !x.resolved && sameEvent(x, 'Closing') && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when < today) && !p.dates.some((x) => !x.own && !x.resolved && sameEvent(x, 'Closing') && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when >= today) ? 'late' : 'open';
};
/** The cancel-by row's step while its day hasn't passed: the decision and its day, as California's TDS step. (X1i, CX8-F2,
 *  CLX8-2: the day it came is corrected one way only, "It came on" in Key dates, so the reader never counts the 5 days.) */
const AZ_CAME_HOW = (cancelBy: string) => `You can cancel within 5 days after it’s given to you: Key dates has that as ${prettyDay(cancelBy)}, the 5th day after the day you recorded it came (if it came on an earlier day, enter that day under “It came on” on that row in Key dates). How weekends and holidays count is a legal question*.`;
/** X1j (CLX9-5): the same, shorter, for the step that also names a closing on or before that day. */
const AZ_CAME_HOW_SHORT = (cancelBy: string) => `Key dates counts it to ${prettyDay(cancelBy)}, 5 days after the day you recorded it came (“It came on” in Key dates corrects that day); how weekends and holidays count is a legal question*.`;
/** X1j (CX9-F1): the day a cancel-by day on a Sunday or an Arizona holiday may run to: A.R.S. 1-243(A) leaves out a last day
 *  that is a holiday, and 1-301(A)(1) makes every Sunday one; X1k (CC10-1): 1-303 lets it be done on the next business day,
 *  so a Saturday after a Friday holiday is skipped too. '' when it doesn't move. */
const azCancelMovedTo = (cancelBy: string): string => stateNextDay('AZ', cancelBy);
/** X1j (CX9-F1): that cancel-by day has passed but the day it may run to hasn't: "ended <day>, to be safe*; whether it runs to
 *  <next day> is a legal question*", worded for the deal's stage, as the Arizona and Utah redemption ends are. */
const azMovedText = (p: PacketData, cancelBy: string, next: string, today: string, n: string, way: AzCancelWay, closedWord: string): string => {
  const to = next === today ? `today (${prettyDay(next)})` : prettyDay(next);
  // (X1k, CL10-6: the one reason that applies, a Sunday or a holiday, said once. CC10-1: A.R.S. 1-303, the next business day.)
  const sunday = new Date(`${cancelBy}T12:00:00`).getDay() === 0;
  const why = `${prettyDay(cancelBy)} (the 5th day after the day you recorded it came) was ${sunday ? 'a Sunday, a holiday under Arizona law (A.R.S. 1-301)' : 'an Arizona legal holiday (A.R.S. 1-301)'}. Arizona law leaves out a last day that is a holiday (1-243(A)) and lets something due on a holiday be done on the next business day (1-303), here ${prettyDay(next)}*.`;
  // (X1k, CL10-7: the heading leads with what to do today, and names both days.)
  if (way === 'closed') return `Ask your attorney today whether you can still rescind the purchase of ${n} over its affidavit of disclosure*: to be safe, count that right as ended ${prettyDay(cancelBy)}; whether it runs to ${to} is a legal question*. ${why} Now that ${closedWord}, how you would rescind is a question for your attorney too* (A.R.S. 33-422(D)). If you’re going ahead, mark it handled; if you rescind, record it with “I rescinded” in its deal packet and follow your attorney’s advice.`;
  const head = `Ask your agent or attorney today whether you can still cancel ${n} over its affidavit of disclosure*: to be safe, count that right as ended ${prettyDay(cancelBy)}; whether it runs to ${to} is a legal question*. ${why}`;
  if (way === 'late') { const cl = p.dates.filter((x) => !x.own && !x.resolved && sameEvent(x, 'Closing') && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when < today).map((x) => x.when).sort().pop() ?? ''; return `${head} Closing (${prettyDay(cl)}) has passed: if it closed, mark it closed; whether you can still rescind after closing, and how, is a question for your attorney*. If it hasn’t closed and they say you still can cancel*, cancel in writing and keep proof of the day you sent it: if you’re going ahead, mark this handled; if you cancelled, mark the deal passed.`; }
  return `${head} If they say you still can and you want to cancel, cancel in writing and keep proof of the day you sent it. If you’re going ahead, mark it handled; if you cancelled, mark the deal passed.`;
};
const azCameText = (p: PacketData, cancelBy: string, today: string, n: string, way: AzCancelWay = 'open', closedWord = 'it’s marked closed'): string => {
  const next = today > cancelBy ? azCancelMovedTo(cancelBy) : '';
  if (next && today <= next) return azMovedText(p, cancelBy, next, today, n, way, closedWord);
  // (X1j, CLX9-3: a short heading; what the closing changes, in the body. "note it here" named where: its deal packet.)
  if (way === 'closed') return `Ask your attorney by ${prettyDay(cancelBy)} whether you can still rescind the purchase of ${n} over its affidavit of disclosure*. Now that ${closedWord}, whether that right still applies, and how, is a question for your attorney*. The law gives you 5 days after it’s given to you to rescind (A.R.S. 33-422(D)): Key dates has that as ${prettyDay(cancelBy)}, the 5th day after the day you recorded it came (if it came on an earlier day, enter that day under “It came on” on that row in Key dates). How weekends and holidays count is a legal question*. If you’re going ahead, mark it handled; if you rescind, record it with “I rescinded” in its deal packet and follow your attorney’s advice.`;
  const head0 = `Decide by ${prettyDay(cancelBy)} whether to cancel ${n} over its affidavit of disclosure (A.R.S. 33-422(D)).`;
  const head = `${head0} ${AZ_CAME_HOW(cancelBy)}`;
  if (way === 'late') { const cl = p.dates.filter((x) => !x.own && !x.resolved && sameEvent(x, 'Closing') && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when < today).map((x) => x.when).sort().pop() ?? ''; return `${head} Closing (${prettyDay(cl)}) has passed: if it closed, mark it closed; whether you can still rescind after closing, and how, is a question for your attorney*. If it hasn’t closed, cancel in writing, to be safe, and keep proof of the day you sent it: if you’re going ahead, mark this handled; if you cancelled in time, mark the deal passed.`; }
  // (X1j, CLX9-5: a closing on or before that day: the shorter body, the closing named with both days.)
  const atClosing = azCancelAtClosing(p, cancelBy, today, n, true);
  if (atClosing) return `${head0} ${AZ_CAME_HOW_SHORT(cancelBy)} ${atClosing} Cancel in writing, to be safe, keeping proof of the day you sent it. Going ahead: mark it handled. Cancelled in time: mark the deal passed.`;
  return `${head} Cancel in writing, to be safe, and keep proof of the day you sent it. If you’re going ahead, mark it handled; if you cancelled in time, mark the deal passed.`;
};
/** X1i: the answer "I rescinded" on a closed deal: noted, the cancel-by row handled, the attorney asked (no stage undoes a closing). */
const azRescindRecord = (today: string, row: string): NonNullable<PlanTask['record']> => ({ label: 'I rescinded: note it, then ask my attorney', row: { when: today, what: AZ_RESCINDED_ROW, who: 'Me', resolved: true }, closes: row });
/** X1j (TX9-F2): California's answer "I cancelled" on a closed deal, as Arizona's: noted, the TDS row handled, the attorney asked. */
const caCancelRecord = (today: string, row: string): NonNullable<PlanTask['record']> => ({ label: 'I cancelled: note it, then ask my attorney', row: { when: today, what: CA_TDS_CANCELLED_ROW, who: 'Me', resolved: true }, closes: row });
/** X1i (CLX8-1, TX8-F1, TX8-F3): Arizona's open cancel-by row while its day hasn't passed leads Your next action and the Key
 *  dates Next line, ahead of any other date (a 5-day right set by law, A.R.S. 33-422(D), is the most time-critical), under
 *  contract and after closing alike. X1j (CX9-F1): a cancel-by day on a Sunday or an Arizona holiday leads through the day it
 *  may run to (A.R.S. 1-243(A), 1-301), counted as today ("days" 0), so its step says it ended that day, to be safe. */
export const azCancelRow = (d: Pick<Deal, 'state' | 'kind'>, p: PacketData, now: Date, stage: string): (PacketData['dates'][number] & { days: number }) | null => {
  if (d.state !== 'AZ' || wayOf(d) !== 'offer' || !['contract', 'closed', 'owned'].includes(stage)) return null;
  const today = dayOf(d, now);
  const runs = (w: string) => w >= today || ((nx) => !!nx && today <= nx)(azCancelMovedTo(w));
  const c = p.dates.filter((x) => !x.own && !x.resolved && sameDate(x, AZ_LAND_CAME_ROW) && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && runs(x.when)).sort((x, y) => x.when.localeCompare(y.when))[0];
  return c ? { ...c, days: Math.max(0, Math.round((Date.parse(`${c.when}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5)) } : null;
};
/** X1j (TX9-F1, TX9-F2): California's counterpart: the TDS received row, dated today or earlier and not answered, while its
 *  cancel right still runs (Civil Code 1102.3(c): 3 days after delivery in person, 5 days after deposit in the mail or
 *  electronic delivery, so through the 5th day), leads ahead of earlier or overdue rows, under contract and after closing. */
export const caTdsLeadRow = (d: Pick<Deal, 'state' | 'kind'>, p: PacketData, now: Date, stage: string): (PacketData['dates'][number] & { days: number }) | null => {
  if (d.state !== 'CA' || wayOf(d) !== 'offer' || !['contract', 'closed', 'owned'].includes(stage)) return null;
  const today = dayOf(d, now);
  const c = p.dates.filter((x) => !x.own && !x.resolved && sameDate(x, CA_TDS_ROW) && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when <= today && today <= plusDaysOf(x.when, 5)).sort((x, y) => y.when.localeCompare(x.when))[0];
  return c ? { ...c, days: Math.round((Date.parse(`${c.when}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5) } : null;
};
/** X1j: the decision row that leads (Arizona's cancel-by row, else California's TDS row), or null. */
export const cancelLeadRow = (d: Pick<Deal, 'state' | 'kind'>, p: PacketData, now: Date, stage: string) => azCancelRow(d, p, now, stage) ?? caTdsLeadRow(d, p, now, stage);
export function azCancelFirst<T extends { what: string; when: string; days: number }>(nd: T | null, p: PacketData, d: Pick<Deal, 'state' | 'kind'>, now: Date, stage: string): T | (PacketData['dates'][number] & { days: number }) | null {
  return cancelLeadRow(d, p, now, stage) ?? nd;
}
/** While the "didn't arrive" note is open, or the cancel-by row runs past closing: whatever step leads says so (and offers
 *  "It came today" when it has room for the button). X1i (CLX8-5, TX8-F4): California's TDS the same way. */
const azAffidavitAny = (t: PlanTask, d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask => {
  if ((d.state !== 'AZ' && d.state !== 'CA') || wayOf(d) !== 'offer' || stage !== 'contract') return t;
  const today = dayOf(d, now); const n = d.name || 'this property';
  const join = (w: string, add: string) => (/[.!?”)]$/.test(w.trim()) ? w : `${w}.`) + add;
  const withSentence = (x: PlanTask, add: string): PlanTask => ({ ...x, label: join(x.label, add), ...(x.text ? { text: join(x.text, add) } : {}) });
  if (d.state === 'CA') {
    // (X1i, CLX8-5: from the day "It hasn't come" is pressed, as Arizona: the sentence and "It came today", which re-dates
    //  the TDS row to today, unticks it and settles the note, on whatever step leads; the note's own step keeps its own.)
    const caNote = p.dates.some((x) => !x.own && !x.resolved && sameDate(x, CA_TDS_MISSING));
    const own = (t.tick && sameDate(t.tick.row, CA_TDS_MISSING)) || (t.redate && sameDate(t.redate.row, CA_TDS_ROW));
    if (!caNote || own || !p.dates.some((x) => !x.own && sameDate(x, CA_TDS_ROW))) return t;
    const how = !t.redate ? 'press “It came today” (or, if it came on an earlier day, enter that day on its “Transfer Disclosure Statement (TDS) received” row in Key dates)' : 'enter the day it came on its “Transfer Disclosure Statement (TDS) received” row in Key dates';
    return withSentence({ ...t, ...(!t.redate ? { redate: { label: 'It came today: record it', row: CA_TDS_ROW, when: today, closes: CA_TDS_MISSING } } : {}) }, ` The Transfer Disclosure Statement hasn’t come yet: when it does, ${how} for your deadline to cancel (Civil Code 1102.3(c)).`);
  }
  const noteOpen = p.dates.some((x) => !x.own && !x.resolved && sameDate(x, AZ_LAND_MISSING_ROW));
  const offers = [t.record, t.record2].some((r) => !!r && sameDate(r.row, AZ_LAND_CAME_ROW));
  if (noteOpen && !offers) {
    const rec = azCameRecord(today, AZ_LAND_MISSING_ROW);
    const add = !t.record ? { record: rec } : !t.record2 ? { record2: rec } : null;
    const how = add ? 'press “It came today” (or, if it came on an earlier day, enter that day under “It came on” on its “Affidavit of disclosure due” row in Key dates)' : 'enter the day it came under “It came on” on its “Affidavit of disclosure due” row in Key dates';
    return withSentence({ ...t, ...(add ?? {}) }, ` The affidavit of disclosure hasn’t come yet: when it does, ${how} for your deadline to cancel, 5 days after it’s given to you (A.R.S. 33-422(D)).`);
  }
  const came = p.dates.find((x) => !x.own && !x.resolved && sameDate(x, AZ_LAND_CAME_ROW) && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when >= today);
  if (came && !(t.tick && sameDate(t.tick.row, AZ_LAND_CAME_ROW))) { const c = azCancelAtClosing(p, came.when, today, n, false); if (c) return withSentence(t, ` ${c}`); }
  return t;
};
/*  X1f (CLX5-4): dated: 120 days from the Sale day (the owner's own period, when there is one, is shorter in every case
 *  this is shown for: none after a trustee's sale, 60 days after a Nevada HOA sale, NRS 116.31166(3), and 90 days after a
 *  California one, Civil Code 5715(b)), in the past tense once that day has passed; with no Sale day, "120 days after the
 *  sale". X1f (CX5-F4): Nevada and California HOA sales too, with the owner's shorter period named. `lower`: inside a
 *  parenthesis, after a semicolon (the before-remodel step). `open`: the window hasn't passed (or has no date). */
const fedRedeem = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; county?: string }, lower = false, now: Date = new Date()): { text: string; open: boolean } => {
  const hoa = d.kind === 'hoa' && d.state === 'NV' ? 60 : d.kind === 'hoa' && d.state === 'CA' ? 90 : 0;
  const sd = d.id ? loadPacket(`analyzed:${d.id}`).dates.find((x) => sameDate(x, 'Sale day') && !!x.when)?.when ?? '' : '';
  const end = /^\d{4}-\d{2}-\d{2}$/.test(sd) ? plusDaysOf(sd, 120) : '';
  const longer = hoa ? `, longer than the owner’s ${hoa} days` : '';
  const open = !end || end >= dayOf(d, now);
  const t = !end ? `If the sale wiped out a junior federal tax lien, the United States can still redeem for 120 days after the sale (${hoa ? `longer than the owner’s ${hoa} days, ` : ''}26 U.S.C. 7425(d))`
    : open ? `If the sale wiped out a junior federal tax lien, the United States can still redeem until ${prettyDay(end)} (120 days after the sale${longer}, 26 U.S.C. 7425(d))`
    : `If the sale wiped out a junior federal tax lien, the United States could redeem until ${prettyDay(end)} (120 days after the sale${longer}, 26 U.S.C. 7425(d)), and that time has passed`;
  return { text: lower ? `${t.charAt(0).toLowerCase()}${t.slice(1).replace(/ \(([^()]*\([a-z]\)[^()]*)\)/, ', $1')}` : t, open };
};
/** X1g (CLX6-8): Analyze's 7425(d) sentence, dated from the deal's Sale day as the packet does ('' with no Sale day: the line keeps
 *  its "120 days after the sale" words), with its leading space. */
/*  X1h (TX7-F4): a Sale day still to come: the sale hasn't happened, so "can redeem for 120 days after the sale", with the day
 *  it would end if the sale goes ahead then (not "can still redeem until"). Nevada's line is unchanged in this batch. */
export const fedSaleWords = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; county?: string }, now: Date = new Date()): string => { const sd = d.id ? loadPacket(`analyzed:${d.id}`).dates.find((x) => sameDate(x, 'Sale day') && !!x.when)?.when ?? '' : ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(sd)) return ''; /* (X1i: on the Sale day itself too, unless the deal is marked won, so the sale has happened) */ /* (X1j, CX9-F2: a Texas trustee line that also names an owner buy-back, a property tax loan foreclosure's: 120 days or the
   local redemption period, whichever is longer, 26 U.S.C. 7425(d)(1). CLX9-7: on the Sale day itself, "today". X1k, CL10-11:
   after "No owner buy-back after a Texas mortgage foreclosure*", the longer case is named: a property tax loan foreclosure,
   whose buy-back runs 180 days or 2 years (Tax Code 32.06(k), (k-1)); once 120 days have passed, that isn't read as final.
   X1m, CC12-2: the statute's own words, "land designated for agricultural use"; CL12-5: the longer case as its own sentence,
   with who can tell whether the sale is one. X1n, CL13-1: that period and who can tell now go in Analyze's first Texas
   point, txLoanBuyBack; this one refers back to it.) */ const own = d.state === 'TX' && d.kind === 'trustee'; const end = plusDaysOf(sd, 120); const on = sd === dayOf(d, now) ? `today, ${prettyDay(sd)}` : `on ${prettyDay(sd)}`;
  if (sd > dayOf(d, now) || (sd === dayOf(d, now) && !((w) => !!w && ['contract', 'closed', 'owned'].includes(stageOf(w)))(loadDeals().find((x) => x.id === d.id)))) return own ? /* (X1n, CL13-1: the date in a sentence of its own, so neither runs past 50 words) */ ` If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale, or possibly longer* if this sale turns out to be a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period. If the sale goes ahead ${on}, the 120 days end ${prettyDay(end)}.` : ` If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale (until ${prettyDay(end)} if the sale goes ahead ${on}; 26 U.S.C. 7425(d)).`;
  if (own) return end >= dayOf(d, now) ? ` If the sale wiped out a junior federal tax lien, the United States can still redeem until ${prettyDay(end)} (120 days after the sale), or possibly longer* if this sale was a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period.` : ` If the sale wiped out a junior federal tax lien, the United States could redeem until ${prettyDay(end)} (120 days after the sale), or possibly longer* if this sale was a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period. The 120 days have passed.`;
  return ` ${fedRedeem(d, false, now).text}.`; };
/** X1n (CL13-1): a Texas trustee sale's timing for Analyze's lines: from its Sale day as fedSaleWords counts it, or, with no
 *  Sale day (CC13-2), from its stage (researching or making an offer, or no saved deal: before the sale; else after it). */
const txTrusteeWhen = (d: { id?: string; state?: Deal['state'] }, now: Date): 'before' | 'after' | 'past' => {
  const deal = d.id ? loadDeals().find((x) => x.id === d.id) : undefined;
  const sd = d.id ? loadPacket(`analyzed:${d.id}`).dates.find((x) => sameDate(x, 'Sale day') && !!x.when)?.when ?? '' : '';
  /* (X1o, CC14-3, T14-3: a deal passed before it was won, from researching or an offer, has no win on record (passedFrom is
   *  set only when passed from Won, Closed or Owned): with no Sale day, the reader never bought, so it reads as before the sale) */
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sd)) return !deal || ['researching', 'offer'].includes(stageOf(deal)) || (stageOf(deal) === 'passed' && !deal.passedFrom) ? 'before' : 'after';
  /* (the same day fedSaleWords counts from) */ const today = dayOf({ state: d.state ?? 'TX' }, now);
  if (sd > today || (sd === today && !(deal && ['contract', 'closed', 'owned'].includes(stageOf(deal))))) return 'before';
  return plusDaysOf(sd, 120) >= today ? 'after' : 'past';
};
/** X1n (CL13-1): Analyze's first Texas trustee point: the owner buy-back a property tax loan foreclosure has, how long it
 *  runs (Tax Code 32.06(k), (k-1)), and who can say whether this sale is one; the federal point refers back to it. */
export const txLoanBuyBack = (d: { id?: string; state?: Deal['state'] }, now: Date = new Date()): string => { const w = txTrusteeWhen(d, now); return `though a property tax loan foreclosure has one: 180 days after the purchaser’s deed is filed, or 2 years for a residence homestead, land designated for agricultural use or a mineral interest (Tax Code 32.06(k), (k-1)). ${w === 'before' ? 'Ask the trustee or your attorney whether this sale is one.' : w === 'after' ? 'Your title company or your attorney can tell you whether it was one.' : 'Your title company or your attorney can tell you whether it was one and, if it was, whether that period has ended.'}`; };
/** X1n (CC13-2): the federal point's words with no Sale day, by the same timing. */
export const txFedNoSaleDay = (d: { id?: string; state?: Deal['state'] }, now: Date = new Date()): string => (txTrusteeWhen(d, now) === 'before'
  ? ' If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale, or possibly longer* if this sale turns out to be a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period.'
  : ' If the sale wiped out a junior federal tax lien, the United States can still redeem for 120 days after the sale, or possibly longer* if this sale was a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period.');
/** The stage line's sentence: what to do while it runs. */
const fedLine = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; county?: string }): string => { const f = fedRedeem(d); return `${f.text}${f.open ? `: ask your title company${d.kind === 'hoa' ? ' before you remodel' : ''}` : ''}.`; };
const noOwnerRedemptionWhy = (d: Pick<Deal, 'kind'> & { state?: Deal['state'] }): string => d.kind === 'taxSale' ? 'no owner buy-back after a Utah tax sale: the owner can redeem only before it, Utah Code 59-2-1346(1)' : d.state === 'CA' ? 'no owner buy-back after a California trustee’s sale' : noRedemptionShort({ state: d.state ?? 'NV', kind: d.kind });
/** Who delivers a certificate-first sale's deed. */
const deedWho = (d: Pick<Deal, 'kind'> & { state?: Deal['state'] }) => (d.state === 'CA' && d.kind === 'hoa' ? 'The trustee who conducted the sale (the HOA’s agent)' : d.state === 'CA' && d.kind === 'court' ? 'The levying officer (usually the sheriff)' : d.kind === 'hoa' ? 'The person who conducted the sale (the HOA’s agent)' : d.kind === 'irs' ? 'The IRS' : 'The sheriff');
/** A Nevada HOA, sheriff or IRS sale's redemption end, counted from its sale day (60 days; 1 year; 180 days). */
export const redemptionEndFrom = (d: Pick<Deal, 'kind' | 'state'> & { id?: string; plan?: Deal['plan'] }, p: PacketData) => redemptionEnd(d, p);
export const redemptionEnd = (d: Pick<Deal, 'kind' | 'state'> & { id?: string; plan?: Deal['plan'] }, p: PacketData) => {
  // (An IRS sale with "No redemption" picked has none: it isn't certificate-first.)
  if (!certificateFirst(d)) return '';
  // The effective end: the later of a typed end and the law's end counted from the Sale day (someone can redeem until
  // both have passed). With no Sale day the law's end can't be worked out, so there's none.
  const own = p.dates.find((x) => sameDate(x, 'Redemption period ends') && x.when)?.when;
  const sd = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when;
  if (!sd || !(d.kind === 'irs' || (d.state === 'NV' && (d.kind === 'hoa' || d.kind === 'court')) || caRedemption(d) || courtRedemption(d))) return '';
  const t = new Date(`${sd}T12:00:00`);
  // (xs1, E1: Arizona 6 months, or 30 days for a judgment that found it abandoned, A.R.S. 12-1282(A), (B); Utah 180 days, URCP 69C(d).)
  if (d.kind === 'court' && d.state === 'AZ') { if (azCourtAbandoned(d)) t.setDate(t.getDate() + 30); else { const m = (t.getMonth() + 6) % 12; t.setMonth(t.getMonth() + 6); if (t.getMonth() !== m) t.setDate(0); } const law = localDay(t); return own && own > law ? own : law; }
  if (d.kind === 'court' && d.state === 'UT') { t.setDate(t.getDate() + 180); const law = localDay(t); return own && own > law ? own : law; }
  // (California: an HOA sale's 90 days (Civil Code 5715(b)); a court sale's 3 months or 1 year (CCP 729.030).)
  if (d.state === 'CA' && d.kind === 'hoa') t.setDate(t.getDate() + 90);
  else if (d.state === 'CA' && d.kind === 'court') { const add = caCourtMonths(d); const m = (t.getMonth() + add) % 12; t.setMonth(t.getMonth() + add); if (t.getMonth() !== m) t.setDate(0); }
  else if (d.kind === 'court') { const m = t.getMonth(); t.setFullYear(t.getFullYear() + 1); if (t.getMonth() !== m) t.setDate(0); } else t.setDate(t.getDate() + (d.kind === 'hoa' ? 60 : 180));
  const law = localDay(t);
  return own && own > law ? own : law;
};
const plusDaysOf = (from: string, n: number): string => { const t = new Date(`${from}T12:00:00`); t.setDate(t.getDate() + n); return localDay(t); };
const plusYearsOf = (from: string, n: number): string => { const t = new Date(`${from}T12:00:00`); const m = t.getMonth(); t.setFullYear(t.getFullYear() + n); if (t.getMonth() !== m) t.setDate(0); return localDay(t); };
/** xs1 (E15): the day each state's rule moves a period's last day to, when that day is closed ('' when it doesn't move):
 *  Arizona excludes a last day that is a holiday, and every Sunday is one (A.R.S. 1-243(A), 1-301), and an act due on a day
 *  that "falls on a holiday" "may be performed on the next ensuing business day" (1-303; X1k, CC10-1: so a Saturday after a
 *  Friday holiday is skipped too, Jan 1, 2027 to Jan 4; a Saturday last day itself isn't a holiday and doesn't move); Utah a Saturday,
 *  Sunday or legal holiday (Utah Code 68-3-7(2), 63G-1-301); Texas a Saturday, Sunday or legal holiday (Gov. Code
 *  311.014(b), 662.021). */
/*  (X1c, CX3-F4: `txTax`, a Texas tax sale: Tax Code 1.06 makes an act due on a Saturday, Sunday or "legal state or national
 *  holiday" timely on the next regular business day; the state holidays include Dec 24 and 26, Gov. Code 662.003(b)(7), (8).) */
export const stateNextDay = (state: string | undefined, end: string, txTax = false): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return '';
  if (state === 'AZ') { const a = new Date(`${end}T12:00:00`); if (!azHoliday(a)) return ''; do a.setDate(a.getDate() + 1); while (azHoliday(a) || a.getDay() === 6); return localDay(a); }
  const closed = state === 'UT' ? (t: Date) => t.getDay() === 6 || utHoliday(t) : state === 'TX' ? (t: Date) => t.getDay() === 0 || t.getDay() === 6 || txHoliday(t) || (txTax && t.getMonth() === 11 && (t.getDate() === 24 || t.getDate() === 26)) : null;
  if (!closed) return '';
  const t = new Date(`${end}T12:00:00`);
  if (!closed(t)) return '';
  do t.setDate(t.getDate() + 1); while (closed(t));
  return localDay(t);
};
const dayKind = (state: string | undefined, end: string): string => { const t = new Date(`${end}T12:00:00`); return t.getDay() === 0 ? 'a Sunday' : t.getDay() === 6 ? 'a Saturday' : `${state === 'AZ' ? 'an Arizona' : state === 'UT' ? 'a Utah' : 'a Texas'} legal holiday`; };
/** xs1 (E15): the note for an Arizona, Utah or Texas redemption end that falls on a closed day, asterisked: whether the
 *  state's rule reaches a redemption period is a legal question. '' otherwise, and once the next day has passed. */
export const stateEndNote = (state: string | undefined, end: string, today: string): string => {
  const next = stateNextDay(state, end);
  if (!next || today > next) return '';
  const law = state === 'AZ' ? 'Arizona law leaves out a last day that is a holiday (A.R.S. 1-243(A), 1-301) and lets something due on a holiday be done on the next business day (1-303), so the period may run to' : state === 'UT' ? 'Utah law moves a last day that is a Saturday, Sunday or legal holiday to the next day that isn’t one (Utah Code 68-3-7(2)), here' : 'Texas law moves the end of a period that falls on a Saturday, Sunday or legal holiday to the next day that isn’t one (Gov. Code 311.014(b)), here';
  return ` ${prettyDay(end)} is ${state === 'AZ' ? azutWas('AZ', end, false, next) : dayKind(state, end)}: ${law} ${prettyDay(next)}${next === today ? ', today' : ''}. Whether that covers a redemption is a legal question*.`;
};
/** X1b (TX1-F2): an Arizona or Utah court sale's law redemption end, unmarked, that falls on a day the state's rule moves
 *  (stateNextDay): its last day (`end`) and the day it may run to (`next`); undefined otherwise. As California's HOA end,
 *  only the law's end the steps count to (a typed end keeps its own step). */
export const azutClosedEnd = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }, p: PacketData): { end: string; next: string } | undefined => {
  if (d.kind !== 'court' || (d.state !== 'AZ' && d.state !== 'UT') || !d.id || !certificateFirst(d) || ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT) || redeemedIn(p)) return undefined;
  const end = redemptionEnd({ ...d, state: d.state }, p);
  if (!end || end !== lawRedemptionEnd(d as Deal, p)) return undefined;
  const next = stateNextDay(d.state, end);
  return next ? { end, next } : undefined;
};
/** X1b (TX1-F2): what such a last day was, and the rule that moves it, in each state's words. */
/*  X1u (CL20-5): `next`, the day it may run to: a weekday legal holiday between the two (Presidents' Day after a Sunday last day)
 *  is named, so the reader sees why the next day isn't the one it runs to. */
export const azutWas = (state: string | undefined, end: string, inList = false, next = ''): string => `${state === 'AZ' && new Date(`${end}T12:00:00`).getDay() === 0 ? (inList ? 'a Sunday (a holiday under Arizona law)' : 'a Sunday, a holiday under Arizona law') : dayKind(state, end)}${!inList && azutSkipped(state, end, next) ? `, and ${azutSkipped(state, end, next)}` : ''}`;
/** X1u (CL20-5): the weekday legal holidays after a closed last day and before the day it may run to, in words ("Monday, Feb 15,
 *  2027, is an Arizona legal holiday"), '' if none (a weekend alone needs no words). */
export const azutSkipped = (state: string | undefined, end: string, next: string): string => {
  if ((state !== 'AZ' && state !== 'UT') || !/^\d{4}-\d{2}-\d{2}$/.test(end) || !/^\d{4}-\d{2}-\d{2}$/.test(next)) return '';
  const out: string[] = []; const t = new Date(`${end}T12:00:00`);
  for (;;) { t.setDate(t.getDate() + 1); const s = localDay(t); if (s >= next) break; if (t.getDay() !== 0 && t.getDay() !== 6 && (state === 'AZ' ? azHoliday(t) : utHoliday(t))) out.push(`${t.toLocaleDateString('en-US', { weekday: 'long' })}, ${prettyDay(s)},`); }
  return out.length ? `${out.join(' and ')} ${out.length === 1 ? 'is' : 'are'} ${state === 'AZ' ? (out.length === 1 ? 'an Arizona legal holiday' : 'Arizona legal holidays') : (out.length === 1 ? 'a Utah legal holiday' : 'Utah legal holidays')}` : '';
};
/** X1u (CL20-5): the same, in brackets after the day it may run to, for the "runs until …, or the next business day, <day>" form. */
const azutSkipNote = (state: string | undefined, end: string, next: string): string => ((w) => (w ? ` (${w})` : ''))(azutSkipped(state, end, next));
/*  (X1k, CC10-1: Arizona's day is the next business day too, A.R.S. 1-303.) */
const azutNextWords = (_state: string | undefined): string => 'the next business day';
const azutLaw = (state: string | undefined): string => (state === 'AZ' ? 'A.R.S. 1-243(A), 1-301, 1-303' : 'Utah Code 68-3-7(2)');
/** X1b (TX1-F2): on the days after such a last day through the day it may run to, the step's first sentence (as California's
 *  caNextCourtDayNote): the period may still run, so what to ask waits until after that day. '' otherwise. */
const azutDayNote = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }, p: PacketData, today: string): string => {
  const z = azutClosedEnd(d, p);
  if (!z || !(z.end < today && today <= z.next)) return '';
  return `The redemption period’s last day, ${prettyDay(z.end)}, was ${azutWas(d.state, z.end, false, z.next)}, so it may run to ${azutNextWords(d.state)}, ${prettyDay(z.next)}${z.next === today ? ', today' : ''} (${azutLaw(d.state)}; whether it applies to a redemption is a legal question*).`;
};
/** X1c (CLX3-2, CLX3-4): the whole step for such an end on those days, led by what to do and when, so Home and My plan get
 *  an action as the heading: "Wait until after <day> to ask whether anyone redeemed <n>: <the note> After that day, <then>."
 *  The same on the law's end worked out and on a saved "Redemption period ends" row with that date. '' otherwise. */
const azutAskLead = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }, p: PacketData, today: string, n: string, then: string): string => {
  const z = azutClosedEnd(d, p); const note = azutDayNote(d, p, today);
  if (!z || !note) return '';
  return `Wait until after ${z.next === today ? `today, ${prettyDay(z.next)},` : `${prettyDay(z.next)},`} to ask whether anyone redeemed ${n}: ${note[0].toLowerCase()}${note.slice(1)} After that day, ${then}.`;
};
/** X1c (CX3-F1, CX3-F2): an Arizona or Utah court sale's period runs longer after a written demand for a sworn statement of the
 *  rents (A.R.S. 12-1288(B): 5 days after it is given) or a written request for an accounting of them (URCP 69C(i)(2): 7 days
 *  after it is served), made before it ends: a sentence for the step that asks whether anyone redeemed ('' otherwise). */
const courtRentExt = (d: Pick<Deal, 'kind'> & { state?: Deal['state'] }): string => (d.kind === 'court' && d.state === 'AZ' ? ' If the owner or a creditor demanded in writing, before the period ended, a sworn statement of the rents you received, the redemption period instead runs until 5 days after you gave it (A.R.S. 12-1288(B)); if you didn’t give it within a month after the demand, they can sue for an accounting, and the period then runs until 15 days after that case is finally decided (12-1288(C)).' : d.kind === 'court' && d.state === 'UT' ? ' If someone served you a written request for an accounting of rents before the period ended, the redemption period instead runs until 7 days after you serve the accounting; if you didn’t serve it within 30 days after the request, they can sue within 60 days after the request to compel one, and the period then runs until 21 days after the court’s order (URCP 69C(i)(2)).' : '');
/** X1e (CLX4-4): courtRentExt put before what to mark ("If no one did, mark it handled…"), so the reader learns the period may
 *  still run before being told to mark it; appended when the text has no such sentence. */
const withRentExt = (text: string, d: Pick<Deal, 'kind'> & { state?: Deal['state'] }): string => { const x = courtRentExt(d); if (!x) return text; const at = text.indexOf(' If no one did, mark it handled'); return at < 0 ? text + x : text.slice(0, at) + x + /* (X1f, CLX5-1: after the extension sentence "did" would point at the request, so the subject is said again) */ text.slice(at).replace(' If no one did, mark it handled', ' If no one redeemed, mark it handled'); };
/** X1b (TX1-F2): the wait step's heading for such an end, before it (both days) and after it (the day it may run to). '' otherwise. */
const azutWaitLabel = (d: Deal, p: PacketData, now: Date, n: string): string => {
  const z = azutClosedEnd(d, p); const today = dayOf(d, now);
  if (!z) return '';
  // (X1u, CL20-2: once that day has passed too, the list names it as every other surface does: ended, to be safe.)
  if (today > z.next) return `Wait out ${n}’s redemption period (ended ${prettyDay(z.next)}, to be safe*; its last day was ${prettyDay(z.end)})`;
  return today <= z.end ? `Wait out ${n}’s redemption period until ${prettyDay(z.end)}, ${azutWas(d.state, z.end, true)}, or ${azutNextWords(d.state)}, ${prettyDay(z.next)}${azutSkipNote(d.state, z.end, z.next)}, if ${d.state === 'AZ' ? /* (X1l, CC11-3: 1-303 is what moves it past a Saturday) */ 'A.R.S. 1-303' : 'Utah Code 68-3-7(2)'} applies*`
    : `Wait out ${n}’s redemption period until ${azutNextWords(d.state)}, ${prettyDay(z.next)}${z.next === today ? ', today' : ''}. The period’s last day, ${prettyDay(z.end)}, was ${azutWas(d.state, z.end, false, z.next)} (${azutLaw(d.state)}*).`;
};
/** X1b (TX1-F2): the day such an end may still run to, while today is after its last day and not after that day ('' otherwise). */
export const azutStillRuns = (d: Deal, p: PacketData, today: string): string => { const z = ['closed', 'owned'].includes(stageOf(d)) ? azutClosedEnd(d, p) : undefined; return z && z.end < today && today <= z.next ? z.next : ''; };
/** The "Where it stands" caution's last sentence for a certificate-first deal moved to Owned before its deed (`when`: before
 *  "the deed", or before "then", a date just named). California: a redemption repays reasonable repairs (CCP 729.060(b)(2)),
 *  so remodeling is what's at risk. X1b (TX1-F5): Utah repays repairs only with notice recorded with the county recorder
 *  (URCP 69C(e)); Arizona repays the price, 8% and taxes and assessments only (A.R.S. 12-1285), so it keeps the general words. */
export const moveRiskWords = (d: Pick<Deal, 'kind'> & { state?: Deal['state'] }, when: 'deed' | 'then'): string => d.state === 'CA' && (d.kind === 'court' || d.kind === 'hoa') ? `Remodeling or a sale before ${when === 'deed' ? 'the deed' : 'then'} puts that money at risk if someone redeems.*`
  : d.state === 'UT' && d.kind === 'court' ? `Repairs are repaid only if you record notice of them with the county recorder (URCP 69C(e)), and a sale before ${when === 'deed' ? 'the period ends' : 'then'} is still subject to redemption*.`
  : `Repairs or a sale before ${when === 'deed' ? 'the deed' : 'then'} put that money at risk if someone redeems.*`;
/** X1b (TX1-F2): the "Where it stands" caution for such a deal moved to Owned while its period may still run ('' otherwise). */
export const azutMoveRuns = (d: Deal): string => { if (!d.id) return ''; const p = loadPacket(`analyzed:${d.id}`); const z = azutClosedEnd(d, p); const today = dayOf(d, new Date()); return z && z.end < today && today <= z.next ? `The redemption period’s last day, ${prettyDay(z.end)}, was ${azutWas(d.state, z.end, false, z.next)}, so it may still run to ${prettyDay(z.next)}${z.next === today ? ', today' : ''}*, and you don’t have the deed yet: after that day, confirm no one redeemed and get the deed first.` : ''; };
/** X1b (TX1-F2): Analyze's "The right to buy it back" line for such a deal while its period may still run ('' otherwise). */
export const azutRunsWords = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string }): string => { const full = d.id ? loadDeals().find((x) => x.id === d.id) : undefined; if (!full || (full.state !== 'AZ' && full.state !== 'UT')) return ''; const p = loadPacket(`analyzed:${full.id}`); const z = azutClosedEnd(full, p); const today = dayOf(full, new Date()); return z && ['closed', 'owned'].includes(stageOf(full)) && z.end < today && today <= z.next ? `the redemption period’s last day, ${prettyDay(z.end)}, was ${azutWas(full.state, z.end, false, z.next)}, so it may run to ${prettyDay(z.next)}${z.next === today ? ', today' : ''}*: after that day, confirm in writing that no one redeemed before you spend on repairs.` : ''; };
/** X1u (CC20-2): the same line once "No one redeemed" is marked on a day the period may still run (the certificate note says
 *  "may run to <day>, today*" then): asked of the packet as it was before the mark, with the mark said last ('' otherwise). */
export const azutMarkedRunsWords = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string }): string => { const full = d.id ? loadDeals().find((x) => x.id === d.id) : undefined; if (!full || (full.state !== 'AZ' && full.state !== 'UT')) return ''; const p0 = loadPacket(`analyzed:${full.id}`); if (!ticked(p0, 'Redemption period ends')) return ''; const p = untickRow(p0, 'Redemption period ends'); const z = azutClosedEnd(full, p); const today = dayOf(full, new Date()); return z && ['closed', 'owned'].includes(stageOf(full)) && z.end < today && today <= z.next ? `the redemption period’s last day, ${prettyDay(z.end)}, was ${azutWas(full.state, z.end, false, z.next)}, so it may run to ${prettyDay(z.next)}${z.next === today ? ', today' : ''}*: after that day, confirm in writing that no one redeemed before you spend on repairs. You marked it handled in Key dates already.` : ''; };
/** X1b (TX1-F2): that day, once it has passed too (unmarked): "ended" counts from it, to be safe ('' otherwise). */
export const azutPastSafe = (d: Deal, p: PacketData, today: string): string => { const z = ['closed', 'owned'].includes(stageOf(d)) ? azutClosedEnd(d, p) : undefined; return z && z.next < today ? z.next : ''; };
/** xs1 (E15): an IRS sale's 180th day on a weekend or a federal holiday: no rule is applied, only a question to ask. */
export const irsEndHedge = (end: string, today: string): string => { const t = new Date(`${end}T12:00:00`); const wk = t.getDay() === 0 || t.getDay() === 6; return !wk || today > plusDaysOf(end, 2) ? '' : ` ${prettyDay(end)} is ${t.getDay() === 0 ? 'a Sunday' : 'a Saturday'}: ask the IRS sale officer whether the period moves to the next business day before counting on it*.`; };
/** xs1 (E2): a Texas deed-first redemption's end: `last` the law's last day (or a typed later one; after a subdivision HOA
 *  sale, a typed date from the HOA's notice counts if it isn't before the earliest end), `end` the day DeedOwl counts to
 *  (a closed day moved on, E15), `base` the date it counts from (the deed's recording after a tax sale, else the sale).
 *  All '' when there's nothing to count from. */
export const txRedemptionEnd = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }, p: PacketData): { end: string; last: string; base: string } => {
  const r = txRedemptionRule(d);
  if (!r) return { end: '', last: '', base: '' };
  const typed = p.dates.find((x) => sameDate(x, 'Redemption period ends') && x.when)?.when ?? '';
  const sale = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when ?? '';
  let base = ''; let last = '';
  if (r === 'long' || r === 'short') { base = p.dates.filter((x) => !!x.when && !!x.resolved && RECORDED_ROWS.some((n) => sameDate(x, n))).map((x) => x.when).sort()[0] ?? ''; if (base) last = r === 'long' ? plusYearsOf(base, 2) : plusDaysOf(base, 180); }
  else if (sale) { base = sale; last = r === 'condo' ? plusDaysOf(sale, 90) : plusDaysOf(sale, 210); }
  if (!last) return { end: '', last: '', base };
  if (typed && (r === 'subdivision' ? typed >= plusDaysOf(sale, 180) : typed > last)) last = typed;
  return { end: stateNextDay('TX', last, r === 'long' || r === 'short') || last, last, base };
};
/** xs1 (E2): how a Texas end is worked out, for the wait step. */
const txEndWords = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }, p: PacketData, e: { end: string; last: string; base: string }): string => {
  const r = txRedemptionRule(d); const typed = p.dates.find((x) => sameDate(x, 'Redemption period ends') && x.when)?.when ?? '';
  const how = typed && typed === e.last ? 'the date you entered' : r === 'long' ? '2 years after your deed was recorded' : r === 'short' ? '180 days after your deed was recorded' : r === 'condo' ? '90 days after the sale' : '180 days after the HOA mails its notice of the sale, counted from the latest day it may mail it, 30 days after the sale*';
  return `${how}${e.end !== e.last ? ', moved past a closed day*' : ''}`;
};
/** xs1 (E15): the Texas closed-day sentence, for the wait step's body (a heading keeps it short). */
/*  (X1e, TX4-F1: Dec 24 and Dec 26 are Texas state holidays (Gov. Code 662.003(b)(7), (8)) but not legal holidays (662.021 takes
 *  only (b)(1) to (6)); whether Tax Code 1.06's "legal state or national holiday" reaches them is a legal judgment, so a last
 *  day on one, a weekday, is named as a state holiday and the next business day is counted to be safe*.) */
const txStateOnly = (end: string): string => { const t = new Date(`${end}T12:00:00`); return t.getMonth() === 11 && (t.getDate() === 24 || t.getDate() === 26) && t.getDay() !== 0 && t.getDay() !== 6 ? (t.getDate() === 24 ? '(7)' : '(8)') : ''; };
const txRollWords = (e: { end: string; last: string }, tax = false): string => (e.end !== e.last ? (tax && txStateOnly(e.last) ? `Its last day, ${prettyDay(e.last)}, is a Texas state holiday (Gov. Code 662.003(b)${txStateOnly(e.last)}), though not a legal holiday (662.021). Texas tax law makes an act due on a Saturday, Sunday or legal state or national holiday on time on the next regular business day (Tax Code 1.06); whether that reaches a state holiday is unclear, so DeedOwl counts to the next business day, ${prettyDay(e.end)}, to be safe*. Whether that covers a redemption is a legal question*. ` : tax ? `${prettyDay(e.last)} is ${dayKind('TX', e.last)}, and Texas tax law makes an act due on a Saturday, Sunday or legal state or national holiday on time on the next regular business day (Tax Code 1.06), so DeedOwl counts to ${prettyDay(e.end)}. Whether that covers a redemption is a legal question*. ` : `${prettyDay(e.last)} is ${dayKind('TX', e.last)}, and Texas law moves the end of a period that falls on a Saturday, Sunday or legal holiday to the next day that isn’t one (Gov. Code 311.014(b)), so DeedOwl counts to ${prettyDay(e.end)}. Whether that covers a redemption is a legal question*. `) : '');
/** X1f (CLX5-2): after a Texas subdivision HOA sale, the reader's answers that a written request to redeem was sent by the last
 *  day, and the day the written notice of the amounts to pay was given (Property Code 209.011(m)). */
export const TX_REQUEST_ROW = 'Written request to redeem was sent (the period runs until 10 days after the amounts notice, Property Code 209.011(m))';
export const TX_NOTICE_ROW = 'Written notice of the amounts to redeem given (Property Code 209.011(m))';
/** xs1 (E2): the Texas redemption wait, while the former owner can still redeem (or with its end not yet answered). */
function txWaitTask(d: Deal, p: PacketData, now: Date, n: string): PlanTask | undefined {
  if (!txRedemption(d) || redeemedIn(p)) return undefined;
  const r = txRedemptionRule(d); const e = txRedemptionEnd(d, p); const today = dayOf(d, now);
  const endRow = p.dates.find((x) => sameDate(x, 'Redemption period ends'));
  const done = !!endRow?.resolved && (!e.end || e.end < today);
  const tax = r === 'long' || r === 'short';
  // (X1c, CLX3-5 and CX3-F3: short; the payoff formula is in the payoff step and the Key dates row. Only costs on the list
  //  sent within 10 days of the owner's written request count, Tax Code 34.21(i).)
  const keep = tax ? 'receipts for the taxes, insurance and upkeep you pay (a redemption repays those, and only the repairs a code, an ordinance or an existing lease requires, Tax Code 34.21(g)). If the former owner asks in writing for your costs, list them within 10 days: only listed costs are repaid (34.21(i)). Remodeling puts that money at risk'
    : r === 'condo' ? 'receipts for the assessments and taxes you pay and your upkeep and leasing costs, and a record of the rent you collect (a redemption repays your bid plus 6% a year, the assessments you paid and reasonable costs, less that rent, Property Code 82.113(g)). Until it ends you can’t sell it to anyone but a redeeming owner (82.113(g)), and remodeling puts that money at risk if the owner redeems*'
    : 'receipts for the assessments and taxes you pay, and a record of the rent you collect (a redemption repays your price, the recording fee and those, less that rent, not repairs or upkeep, Property Code 209.011(e), (i)). Until it ends you can’t sell it to anyone but a redeeming owner (209.011(c)), a lease you sign gives way to the owner if they redeem (209.011(k)), and remodeling puts that money at risk';
  const ask = tax ? 'the county tax assessor-collector whether a redemption was paid there, and your title company whether a redemption receipt or deed was recorded (Tax Code 34.21(f-1))' : `your title company whether a deed or affidavit of redemption was recorded in the county records (Property Code ${r === 'condo' ? '82.113(g)' : '209.011(h)'})`;
  if (!e.end) return task({ key: 'redemption-wait', label: tax ? `Enter the date ${n}’s deed was recorded in Key dates: the former owner can redeem for ${r === 'long' ? '2 years' : '180 days'} after it (Tax Code 34.21)` : `Enter the Sale day for ${n} in Key dates: the former owner’s redemption period is counted from it`, produces: `the date in Key dates, marked handled, so the redemption period’s end is worked out. Until it ends, keep ${keep}`, href: packetHref(d, 'dates'), advance2: redeemButton(d), support: [L.pro('attorney')], done });
  // (X1c, CX3-F2: after a subdivision HOA sale a written request to redeem, sent by certified mail by the last day, extends
  //  the period (209.011(m)); it reaches the buyer, not the county records, so the reader is asked. No one redeemed: the buyer
  //  records an affidavit saying so (209.011(n)). X1e, CX4-F1: 209.011(m) doesn't say who receives the request, so the
  //  reader asks the HOA's attorney or trustee too, and who must receive it is asterisked.)
  // (X1f, CLX5-2: the answer "a request was sent" keeps the period open: the next action is the written notice of the
  //  amounts, and the period then runs until the 10th day after it (209.011(m)); "No one redeemed" only once no request was.)
  if (r === 'subdivision' && e.end < today && !done) {
    const note = p.dates.find((x) => !x.own && sameDate(x, TX_NOTICE_ROW) && /^\d{4}-\d{2}-\d{2}$/.test(x.when));
    if (note) {
      // (X1g, CX6-F2, TX6-F2: its 10th day moves past a Saturday, Sunday or legal holiday as the main end does (Gov. Code
      //  311.014(b), asterisked), and "No one redeemed" dates the row on that moved day, so the wait never comes back.
      //  CLX6-3: a short wait heading, with the counting in its body; the ended heading leads with what to do.)
      const ext10 = plusDaysOf(note.when, 10); const extM = stateNextDay('TX', ext10) || ext10;
      // (X1h, TX7-F3: a request extends the period (209.011(m)), never ends it before its own end: a notice given so early that
      //  its 10th day comes first leaves the main end, and the step is worded from it.)
      /* (X1i, CX8-F1: decided by the unmoved days, so "came earlier" is said only of a 10th day before the period's last day; the end used is the later of the two moved days) */ const mainLater = ext10 < e.last; const ext = extM > e.end ? extM : e.end; const moved = mainLater ? e.end !== e.last : ext !== ext10; const lastDay = mainLater ? e.last : ext10;
      const counted = `under Property Code 209.011(m) it runs until the 10th day after the written notice of the amounts to pay was given, counted from the day you recorded, ${prettyDay(note.when)}*: ${prettyDay(ext10)}${moved ? `. ${txRollWords({ end: ext, last: ext10 }).trim().replace(/\.$/, '')}` : ''}`;
      if (today <= ext) return task({ key: 'redemption-wait', headSplit: true, label: `You own ${n}, but whoever asked to redeem it can redeem until ${prettyDay(ext)}${moved ? ', to be safe*' : '*'}`, produces: `the end date on its calendar (${counted}), the property insured and maintained, ${keep}. Once it has passed, ask ${ask}`, href: packetHref(d, 'dates'), advance2: redeemButton(d), support: [L.pro('attorney')], done: false });
      // (X1h, CLX7-6: the title company is named once: the heading asks it, the next sentence says what it checks.)
      const checks = `It can check whether a deed or affidavit of redemption was recorded in the county records (Property Code 209.011(h))`;
      if (mainLater) return task({ key: 'redemption-wait', headSplit: true, label: `Ask your title company whether anyone redeemed ${n}: its redemption period ended ${prettyDay(ext)}${moved ? `, to be safe*; its last day was ${prettyDay(lastDay)}` : ''}. The 10th day after the written notice of the amounts to pay was given on ${prettyDay(note.when)}* came earlier, ${prettyDay(ext10)}, and a written request to redeem extends the period (Property Code 209.011(m)), so DeedOwl counts to the later day*. ${checks}; if no one redeemed, record an affidavit that no one redeemed (209.011(n)) and mark “Redemption period ends” handled.`, produces: 'a written answer on whether anyone redeemed and, if no one did, your affidavit saying so, recorded in the county records (Property Code 209.011(n)), noted in its deal packet', href: packetHref(d, 'dates'), tick: { label: 'No one redeemed: mark it handled', row: 'Redemption period ends', when: ext, who: 'My title company' }, advance2: redeemButton(d), answer: true, support: [L.pro('title')], done: false });
      return task({ key: 'redemption-wait', headSplit: true, label: `Ask your title company whether anyone redeemed ${n}: its redemption period under Property Code 209.011(m) ended ${prettyDay(ext)}${moved ? `, to be safe*; its last day was ${prettyDay(lastDay)}` : ''}, the 10th day after the written notice of the amounts to pay was given on ${prettyDay(note.when)}*. ${checks}; if no one redeemed, record an affidavit that no one redeemed (209.011(n)) and mark “Redemption period ends” handled.`, produces: 'a written answer on whether anyone redeemed and, if no one did, your affidavit saying so, recorded in the county records (Property Code 209.011(n)), noted in its deal packet', href: packetHref(d, 'dates'), tick: { label: 'No one redeemed: mark it handled', row: 'Redemption period ends', when: ext, who: 'My title company' }, advance2: redeemButton(d), answer: true, support: [L.pro('title')], done: false });
    }
    if (p.dates.some((x) => !x.own && sameDate(x, TX_REQUEST_ROW))) return task({ key: 'redemption-wait', headSplit: true, label: `Give written notice of the amounts to pay to redeem ${n}: a written request to redeem was sent by ${prettyDay(e.end)}, so the redemption period runs until the 10th day after the HOA and you give the redeeming party that notice (Property Code 209.011(m)). Have the HOA’s attorney or trustee, or your own attorney, work it out and send it, keep proof of the day it was given, and record that day here (if it was given on an earlier day, record it, then change that day on its row in Key dates).`, produces: 'the written notice of the amounts to pay, given with the HOA’s attorney or trustee, and its day recorded in its deal packet', href: packetHref(d, 'dates'), record: { label: 'The notice was given today: record it', row: { when: today, what: TX_NOTICE_ROW, who: 'Me', resolved: true } }, advance2: redeemButton(d), answer: true, support: [L.pro('attorney')], done: false });
  }
  if (e.end < today && !done) return task({ key: 'redemption-wait', headSplit: true, label: r === 'subdivision' ? `Ask the HOA’s attorney or trustee in writing whether a written request to redeem ${n} was sent: its redemption period ended ${prettyDay(e.end)}${e.end !== e.last ? `, to be safe*; its last day was ${prettyDay(e.last)}` : ''}, and a request the owner or a lienholder sent by certified mail by then extends it (Property Code 209.011(m)). It may have gone to you or to the HOA (the law doesn’t say who receives it*). If one was sent, the period runs until 10 days after the HOA and you give the redeeming party written notice of the amounts to pay (209.011(m)). If not, ask ${ask}; if none was, record an affidavit that no one redeemed (209.011(n)) and mark “Redemption period ends” handled.` : `Ask whether anyone redeemed ${n}: its redemption period ended ${prettyDay(e.end)}${/* (X1f, CLX5-6: a moved end names the law's last day, as Arizona, Utah and California do) */ e.end !== e.last ? `, to be safe*; its last day was ${prettyDay(e.last)}` : ''}. Ask ${ask}. If no one redeemed, mark “Redemption period ends” handled.`, produces: r === 'subdivision' ? 'a written answer on whether anyone redeemed and, if no one did, your affidavit saying so, recorded in the county records (Property Code 209.011(n)), noted in its deal packet' : 'a written answer on whether anyone redeemed, noted in its deal packet', href: packetHref(d, 'dates'), tick: { label: r === 'subdivision' ? 'No request was sent, and no one redeemed: mark it handled' : 'No one redeemed: mark it handled', row: 'Redemption period ends', when: e.end, who: tax ? 'The county tax assessor-collector' : 'My title company' }, ...(r === 'subdivision' ? { record: { label: 'A request to redeem was sent: keep the period open', row: { /* (X1g, CLX6-2: the request had to be sent by the period's last day, by the owner or a lienholder) */ when: e.end, what: TX_REQUEST_ROW, who: 'The owner or a lienholder', resolved: true } } } : {}), advance2: redeemButton(d), answer: true, support: [L.pro('title')], done: false });
  return task({ key: 'redemption-wait', label: `You own ${n}, but the former owner can redeem it until ${prettyDay(e.end)} (${txEndWords(d, p, e)})`, produces: `the end date on its calendar${r === 'subdivision' ? ' (if the owner or a lienholder sends a written request to redeem, by certified mail, by then, to you or the HOA*, it runs until 10 days after the HOA and you give them written notice of the amounts to pay, Property Code 209.011(m))' : ''}, the property insured and maintained, ${keep}. ${/* (X1h, CLX7-2: what comes next, not a tick that would skip the questions after the end) */ r === 'subdivision' ? /* (X1i, CLX8-3: the day named; X1j, CLX9-3: and where, its deal packet, since My deals and the download show the step too) */ `After ${prettyDay(e.end)}, DeedOwl asks in its deal packet first whether a written request to redeem was sent, then whether anyone redeemed` : `After ${prettyDay(e.end)}, DeedOwl asks in its deal packet whether anyone redeemed`}${txRollWords(e, tax) ? `. ${txRollWords(e, tax).trim().replace(/\.$/, '')}` : ''}`, href: packetHref(d, 'dates'), advance2: redeemButton(d), support: [L.pro('attorney')], done });
}
/** xs1 (E10): a Texas trustee's sale of a home of 1 to 4 units, a condo or a co-op unit can be rescinded by the lender,
 *  trustee or substitute trustee for 15 calendar days after the sale, for a reason the law lists (Property Code 51.016(a),
 *  (b), (c)): its end worked out from the Sale day, and the step while it runs or once it ended unanswered. */
export const txRescissionEnd = (d: Pick<Deal, 'kind'> & { state?: Deal['state'] }, p: PacketData): string => { if (d.state !== 'TX' || d.kind !== 'trustee') return ''; const sd = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when; return sd ? plusDaysOf(sd, 15) : ''; };
function txRescissionTask(d: Deal, p: PacketData, now: Date, n: string): PlanTask | undefined {
  const end = txRescissionEnd(d, p); if (!end) return undefined;
  const row = p.dates.find((x) => sameDate(x, 'Rescission window ends'));
  const today = dayOf(d, now);
  if (row?.resolved && end < today) return undefined;
  const cover = 'if it’s a home of 1 to 4 units, a condo or a co-op unit';
  if (end < today) return task({ key: 'window', label: `${n}’s rescission window ended ${prettyDay(end)}, 15 days after the sale: ask your title company whether a notice of rescission was recorded (Property Code 51.016(c)). If none was, mark “Rescission window ends” handled.`, produces: 'a written answer from your title company on whether a notice of rescission was recorded, noted in its deal packet', href: packetHref(d, 'dates'), tick: { label: 'No rescission: mark it handled', row: 'Rescission window ends', when: end, who: 'My title company' }, answer: true, support: [L.pro('title')], done: false });
  return task({ key: 'window', label: `Wait out ${n}’s rescission window (ends ${prettyDay(end)}, 15 days after the sale; Property Code 51.016)`, produces: `repairs and new contracts held until it ends, ${cover}: until then the lender or trustee can rescind the sale for a reason the law lists, such as a sale that didn’t meet the law’s requirements, a default cured before the sale, or a bankruptcy stay (51.016(b)). If it does, the lender returns your bid within 5 days (51.016(e)). Once it has passed, ask your title company whether a notice was recorded`, href: packetHref(d, 'dates'), support: [L.pro('title')], done: false });
}
/** xs1 (E2): a Texas deed-first redemption that still runs (or has ended without an answer): '' when none, else its end ('unknown' without one). */
export const txWaiting = (d: Deal, p: PacketData, now: Date = new Date()): string => { const t = txWaitTask(d, p, now, ''); return !t || t.done ? '' : txRedemptionEnd(d, p).end || 'unknown'; };
/** X1g (CLX6-1): a Texas deed-first sale's (tax, HOA) open "Redemption period ends" row with a typed date that has passed:
 *  not a date reminder of its own (whose generic step asks for a deed the buyer already has), so the redemption wait step
 *  (txWaitTask) leads after it as before it, with the Texas end (a closed last day moved on, a 209.011(m) request). */
export const txTypedPast = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan']; county?: string }, p: PacketData, now: Date = new Date()): boolean => txRedemption(d) && p.dates.some((x) => !x.own && sameDate(x, 'Redemption period ends') && !x.resolved && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when < dayOf(d, now));
/** X1h (CLX7-3): any open typed "Redemption period ends" row on such a sale, before its date too: never a generic date
 *  reminder ("In 4 days: Redemption period ends"), so the wait step, with its Texas end and its answers, leads throughout. */
export const txTypedOpen = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan']; county?: string }, p: PacketData): boolean => txRedemption(d) && p.dates.some((x) => !x.own && sameDate(x, 'Redemption period ends') && !x.resolved && /^\d{4}-\d{2}-\d{2}$/.test(x.when));
/** X1h (CLX7-3): such a row still to come whose period runs past its date (a closed last day moved on, or the law's later
 *  end): Key dates' mark and Next line give that end too, as the wait step does. */
export const txTypedAhead = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan']; county?: string }, p: PacketData, now: Date = new Date()): boolean => { if (!txTypedOpen(d, p) || txTypedPast(d, p, now)) return false; const w = p.dates.find((x) => !x.own && sameDate(x, 'Redemption period ends') && !x.resolved && /^\d{4}-\d{2}-\d{2}$/.test(x.when))!.when; const e = txRedemptionEnd(d, p); return !!e.end && e.end > w; };
/** X1g (CLX6-1): that row's Key dates mark and Next line, in the wait step's words (undefined otherwise). */
export const txTypedRowWords = (d: Deal, p: PacketData, now: Date = new Date()): { mark: string; next: string } | undefined => {
  if (!(txTypedPast(d, p, now) || txTypedAhead(d, p, now)) || redeemedIn(p)) return undefined;
  const e = txRedemptionEnd(d, p); const today = dayOf(d, now);
  // (X1i, TX8-F2, CLX8-4: no end worked out yet (no deed or Sale day): the row's own words, never a blank date; and "see Your
  //  next action" only while the wait step is the one there, else the row and its day alone.)
  const see = dealNextTask(d, p, now).key === 'redemption-wait' ? ': see Your next action' : '';
  if (!e.end) { const r = txRedemptionRule(d); const what = r === 'long' || r === 'short' ? `the date ${d.name || 'this property'}’s deed was recorded` : 'the Sale day'; return { mark: ` — enter ${what} first${see}`, next: `Next: ${what}, so the redemption period’s end can be worked out${see}.` }; }
  if (e.end >= today) { const when = e.end === today ? `today, ${prettyDay(e.end)}` : `to ${prettyDay(e.end)}`; const star = e.end !== e.last ? '*' : ''; return { mark: ` — may still run ${when}${star}${see}`, next: `Next: the redemption period may still run ${when}${star}${see}.` }; }
  if (txRedemptionRule(d) === 'subdivision' && p.dates.some((x) => !x.own && sameDate(x, TX_REQUEST_ROW))) return { mark: ` — extended by a written request to redeem (Property Code 209.011(m))${see}`, next: `Next: the redemption period, extended by a written request to redeem (Property Code 209.011(m))${see}.` };
  return { mark: ` — ended${see}`, next: `Next: the redemption period ended ${prettyDay(e.end)}${e.end !== e.last ? ', to be safe*' : ''}${see}.` };
};
/** A certificate-first deal's redemption end (typed or worked out) when it is already past, else ''. */
const endedOn = (d: Pick<Deal, 'kind'> & { plan?: Deal['plan']; state?: Deal['state']; id?: string }) => { if (!d.id) return ''; const e = redemptionEnd({ ...d, state: d.state ?? 'NV' }, loadPacket(`analyzed:${d.id}`)); return e && e < dayOf(d, new Date()) ? e : ''; };
/** A deal's dated "Challenge window ends" row. */
const windowEndOf = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }) => (d.id ? (d.kind ? withEffectiveWindows({ state: d.state, kind: d.kind }, loadPacket(`analyzed:${d.id}`)) : loadPacket(`analyzed:${d.id}`)).dates.find((x) => sameDate(x, 'Challenge window ends') && x.when)?.when ?? '' : '');
/** A Nevada tax sale's answer from the Treasurer that the sale stands, after an SID payoff dated past its 20 days. */
export const SID_STANDS_ROW = 'Treasurer confirmed the sale stands';
/** …or that the sale is void (the payoff wasn't made within 20 days). */
export const SID_VOID_ROW = 'The sale is void';
const VOID_SAID = `${SID_VOID_ROW} (the Treasurer said so)`;
const VOID_UNPAID = `${SID_VOID_ROW} (the SID payoff wasn’t made within 20 days, NRS 361.595(6))`;
/** Whether the reader recorded the void from their own unpaid answer (not the Treasurer's). */
export const voidByLaw = (p: PacketData) => p.dates.some((x) => sameDate(x, VOID_UNPAID));
/** The reader entered the price paid at the win in Analyze (and said so). */
export const WON_BID_ROW = 'Winning bid entered in Analyze';
/** The packet as the calendar review sees it: a paid win's undated payment row is behind you. */
/** The rows a stage's calendar check counts (an accepted offer's calendar needs its closing date, even before that row is added). */
export const forCalendar = (d: { id?: string; kind: Deal['kind']; state?: Deal['state']; plan?: Deal['plan']; county?: string }, p: PacketData, stage: string): PacketData => calendarFor(d, caCourtKeptOut(d, p), stage);
/** calows14, CL22-1: a California court sale settled as no redemption leaves out of the calendar review the open rows kept
 *  only because the reader dated or noted them, which no longer apply ("Redemption period ends" and the follow-up's answer
 *  rows: their note says so, caCourtKeptRowNote); the deed row, which the deed of sale still uses, stays. */
const caCourtKeptOut = (d: { id?: string; kind: Deal['kind']; state?: Deal['state'] }, p: PacketData): PacketData => (d.state === 'CA' && d.kind === 'court' && !!d.id && !caRedemption(d) && p.dates.some((x) => !x.resolved && !sameDate(x, DEED_AFTER_WAIT) && !!caCourtKeptRowNote(d, x)) ? { ...p, dates: p.dates.filter((x) => x.resolved || sameDate(x, DEED_AFTER_WAIT) || !caCourtKeptRowNote(d, x)) } : p);
const calendarFor = (d: { id?: string; kind: Deal['kind']; state?: Deal['state']; plan?: Deal['plan']; county?: string }, p: PacketData, stage: string): PacketData => (stage === 'contract' && wayOf(d) !== 'offer' && (paidAtWin(d) || !!taxPayState(d, p, new Date()).state) ? { ...p, dates: p.dates.filter((x) => !(sameDate(x, 'Payment deadline') && !x.when)) } : stage === 'contract' && wayOf(d) === 'offer' && !p.dates.some((x) => sameEvent(x, 'Closing') || /close of escrow|settlement|\bCOE\b/i.test(x.what)) ? { ...p, dates: [...p.dates, { when: '', what: 'Closing', who: '' }] } : p);
/** At a won auction, the payment is made (its evidence ticked, or its row handled). */
/** Eureka County's tax sale is sealed-bid: full payment goes in with the bid (Eureka County Treasurer). */
export { nvHoliday };
/** Eureka's sealed-bid row: the bid and full payment go in together, the day before the sale. */
export const SEALED_ROW = 'Sealed bid and full payment due';
export const sealedBid = (d: { state?: Deal['state']; kind?: Deal['kind']; county?: string }) => d.state === 'NV' && d.kind === 'taxSale' && d.county === 'Eureka';
export const paidAtWin = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind']; county?: string }) => !!d.id && paidIn(loadPacket(`analyzed:${d.id}`), d);
/** A Clark or Washoe tax sale's payment, in Nevada time: Clark by 1:00 p.m. on the sale day, Washoe by 5:00 p.m. the day
 *  after (Treasurer notice and FAQ). 'due' until then, 'late' after, '' when paid, dated by the reader or not applicable. */
/** The reader's answer that the Treasurer gave a later Clark/Washoe payment date in writing: that date then counts. */
export const TREASURER_DATE_ROW = 'Treasurer confirmed the later payment date in writing';
/** That answer, for the open typed Payment deadline it names ("Treasurer, for <date>"): changing or clearing the date ends it. */
export const treasurerGave = (p: PacketData) => { const typed = p.dates.find((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved)?.when; return !!typed && p.dates.some((x) => sameDate(x, TREASURER_DATE_ROW) && !!x.resolved && x.who.includes(prettyDay(typed))); };
export const taxPayState = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind']; county?: string }, p: PacketData, now: Date): { state: '' | 'due' | 'late'; due: string; lawDue?: string; sale: string; afterOne?: boolean } => {
  const none = { state: '' as const, due: '', sale: '' };
  if (d.state !== 'NV' || d.kind !== 'taxSale' || (d.county !== 'Clark' && d.county !== 'Washoe') || stageOf(d as Deal) !== 'contract' || paidIn(p, d as Deal) || p.dates.some((x) => sameDate(x, SID_VOID_ROW))) return none;
  const sale = p.dates.find((x) => sameDate(x, 'Sale day') && !!x.when)?.when ?? '';
  const nv = nvParts(now);
  if (!sale || nv.day < sale) return none;
  const due = d.county === 'Clark' ? sale : (() => { const t = new Date(`${sale}T12:00:00`); t.setDate(t.getDate() + 1); return t.toLocaleDateString('en-CA'); })();
  // (A Payment deadline typed in as the county's own date, or a later one, keeps these steps; an earlier one replaces them.)
  if (p.dates.some((x) => sameDate(x, 'Payment deadline') && !!x.when && x.when < due) || treasurerGave(p)) return none;
  // (Clark: most parcels by 1:00 p.m., a 2:00 p.m. re-auction by 4:30 p.m.; nothing is called late before 4:30.)
  const cut = d.county === 'Clark' ? 16 * 60 + 30 : 17 * 60;
  const mins = (() => { const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now); return Number(f.find((x) => x.type === 'hour')?.value ?? 0) * 60 + Number(f.find((x) => x.type === 'minute')?.value ?? 0); })();
  const lateFrom = washoeOpenDay(d, due);
  return { state: nv.day < lateFrom || (nv.day === lateFrom && mins < cut) ? 'due' : 'late', due: lateFrom, lawDue: due, sale, afterOne: d.county === 'Clark' && nv.day === due && mins >= 13 * 60 };
};
/** X1u (CL20-1, T20-1): the last day to pay at an Arizona sheriff's sale, "within five working days after the sale" (A.R.S.
 *  12-1624): the sale day isn't counted (1-243(A)), then 5 days that aren't a Saturday, a Sunday or an Arizona holiday
 *  (1-301, as observed). A.R.S. 12-1624 doesn't define "working day" (X1v, CC21-1: 40-360.21(27) defines it, for its own
 *  article only), so the site asterisks the day it counts. '' without a sale day. */
export const azCourtPayDay = (sale: string): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sale)) return '';
  const t = new Date(`${sale}T12:00:00`); let n = 0;
  while (n < 5) { t.setDate(t.getDate() + 1); if (t.getDay() !== 6 && !azHoliday(t)) n++; }
  return localDay(t);
};
/** X1v (CC21-3): a skipped weekday Arizona holiday in words, as X1u's azutSkipped writes them: "Monday, Jan 18, 2027, is an
 *  Arizona legal holiday", or, for a day observed in place of a listed one (1-301(B): a Sunday holiday the Monday after;
 *  1-301(C): a Saturday New Year's Day, Independence Day, Veterans' Day or Christmas the Friday before), "Friday, Jul 3, 2026,
 *  is observed as Independence Day, an Arizona legal holiday (A.R.S. 1-301(C))". '' for none. */
export const azHolidayWords = (days: string[]): string => {
  const named: [number, number, string][] = [[0, 1, 'New Year’s Day'], [6, 4, 'Independence Day'], [10, 11, 'Veterans’ Day'], [11, 25, 'Christmas Day']];
  const own: string[] = []; const obs: string[] = [];
  for (const s of days) {
    const t = new Date(`${s}T12:00:00`); const w = `${t.toLocaleDateString('en-US', { weekday: 'long' })}, ${prettyDay(s)},`;
    const shift = t.getDay() === 1 ? -1 : t.getDay() === 5 ? 1 : 0; const h = new Date(t); h.setDate(h.getDate() + shift);
    const hit = shift ? named.find(([m, dd]) => h.getMonth() === m && h.getDate() === dd && !(t.getMonth() === m && t.getDate() === dd)) : undefined;
    if (hit) obs.push(`${w} is observed as ${hit[2]}, an Arizona legal holiday (A.R.S. 1-301(${shift < 0 ? 'B' : 'C'}))`); else own.push(w);
  }
  const ownW = own.length ? `${own.join(' and ')} ${own.length === 1 ? 'is an Arizona legal holiday' : 'are Arizona legal holidays'}` : '';
  return [ownW, ...obs].filter((x) => !!x).join('; ');
};
/** The weekday Arizona holidays that count skipped (1-301), as "Jan 18, 2027", for the step's explanation. */
const azCourtPaySkipped = (sale: string, due: string): string[] => { const out: string[] = []; const t = new Date(`${sale}T12:00:00`); for (;;) { t.setDate(t.getDate() + 1); const s = localDay(t); if (s >= due) break; if (t.getDay() !== 0 && t.getDay() !== 6 && azHoliday(t)) out.push(s); } return out; };
/** X1x: the one place that decides an Arizona sheriff's-sale payment case, for every surface (the step, the stage line, the
 *  packet/download note, Analyze and the "See all tasks" list). A win not marked paid, with a Sale day on or before today:
 *  `count` is the site's 5th working day after it (azCourtPayDay, asterisked wherever shown: A.R.S. 12-1624 doesn't define
 *  "working day"); `row` the earliest open, dated Payment deadline row ('' for none). `rel`: no row, the row on the count, or
 *  earlier or later than it ('nosale': a row with no Sale day to count from). `at`: today is on or before both days
 *  ('before'), after the first but not the second ('between'), or after both ('after'). undefined for anything else,
 *  including a dated Payment deadline that is only on a handled row. `stages`: the stages it applies in (Won by default). */
export type AzPay = { rel: 'none' | 'counted' | 'earlier' | 'later' | 'nosale'; at: 'before' | 'between' | 'after'; row: string; count: string; today: string };
export const azPayCase = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, p: PacketData, now: Date = new Date(), stages: DealStage[] = ['contract']): AzPay | undefined => {
  if (d.state !== 'AZ' || d.kind !== 'court' || !d.id || !stages.includes(stageOf(d as Deal)) || paidIn(p, d as Deal)) return undefined;
  const today = dayOf(d, now);
  const sale = p.dates.find((x) => sameDate(x, 'Sale day') && !!x.when && x.when <= today)?.when ?? '';
  const count = sale ? azCourtPayDay(sale) : '';
  const row = p.dates.filter((x) => !x.own && sameDate(x, 'Payment deadline') && !!x.when && !x.resolved).map((x) => x.when).sort()[0] ?? '';
  if (!row && (!count || p.dates.some((x) => sameDate(x, 'Payment deadline') && !!x.when))) return undefined;
  if (!count) return { rel: 'nosale', at: today <= row ? 'before' : 'after', row, count, today };
  const rel = !row ? 'none' : row === count ? 'counted' : row < count ? 'earlier' : 'later';
  const lo = row && row < count ? row : count; const hi = row && row > count ? row : count;
  return { rel, at: today <= lo ? 'before' : today <= hi ? 'between' : 'after', row, count, today };
};
/** X1x: the count in one reusable sentence (no closing period): "The 5th working day after the sale is|was <day>*". */
const azCountIs = (c: AzPay): string => `The 5th working day after the sale ${c.count < c.today ? 'was' : 'is'} ${prettyDay(c.count)}*`;
/** X1x: both days, for a row the count doesn't back (no closing period): "Your Payment deadline was <row>; the 5th working
 *  day after the sale is|was <count>*". */
const azBothDays = (c: AzPay): string => `Your Payment deadline was ${prettyDay(c.row)}; ${azCountIs(c).replace(/^T/, 't')}`;
/** X1x (CC23-2): a later row holds only with the sheriff's written agreement (A.R.S. 12-1624: "The five day deadline … may be
 *  extended if agreed upon in writing by the officer conducting the sale"). Asterisked: it rests on the site's count. */
const AZ_LATER_ONLY = 'a later day applies only if the sheriff agreed to it in writing (A.R.S. 12-1624)*';
/** X1x (CC23-3, CL23-1): once the count has passed, a later row's reader without that agreement gets help today. */
const AZ_NO_AGREE = 'If the sheriff didn’t agree to it in writing, contact the sheriff’s civil office and an attorney today.';
/** X1u (CL20-1, T20-1): an Arizona sheriff's-sale win not marked paid, its Sale day passed and no dated Payment deadline row,
 *  from the sale day up to and including the 5th working day after it: that day (the reader still has time to pay). '' otherwise,
 *  including once that day has passed, when "Did you pay…?" asks, as before. (X1x: from azPayCase.) */
export const azCourtPayOpen = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind']; county?: string }, p: PacketData, now: Date = new Date()): string => {
  const c = azPayCase(d, p, now);
  return c && c.rel === 'none' && c.at === 'before' ? c.count : '';
};
export const azCourtPayWindow = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind']; county?: string }, now: Date = new Date()): string => (d.state === 'AZ' && d.kind === 'court' && d.id ? azCourtPayOpen(d, loadPacket(`analyzed:${d.id}`), now) : '');
/** The step's words for that window: pay by the day, how it's counted, and where to enter it (or the sheriff's later day). */
export const azCourtPayWords = (n: string, d: { state?: Deal['state']; kind?: Deal['kind']; county?: string }, p: PacketData, due: string, now: Date): string => {
  const today = dayOf(d, now); const sale = p.dates.find((x) => sameDate(x, 'Sale day') && !!x.when && x.when <= today)?.when ?? '';
  const skipped = azCourtPaySkipped(sale, due);
  /* (X1v, CC21-3: each skipped holiday named as X1u's azutSkipped does, an observed one as observed, in its own sentence) */ const hol = azHolidayWords(skipped);
  // (Short paragraphs: stepParas splits the label at its sentences (X1v, CL21-1: pay by and the rule / how it was counted /
  //  what to enter, AZ_PAY_AT); the statute sentence is latePayRule's, word for word.)
  // (X1v, CC21-1: A.R.S. 40-360.21(27) defines "working day" for its own article; 12-1624 doesn't define it.)
  return `Pay for ${n} by ${prettyDay(due)}*${due === today ? ', today' : ''}. ${latePayRule(d as Pick<Deal, 'kind'> & { state?: Deal['state'] })}. Counting the days after the sale on ${prettyDay(sale)}, and skipping Saturdays, Sundays and Arizona legal holidays (A.R.S. 1-301), the 5th working day is ${prettyDay(due)}.${hol ? ` ${hol}.` : ''} ${AZ_PAY_NO_DEF} Enter ${prettyDay(due)}, or a later day the sheriff agreed to in writing, as the Payment deadline in Key dates.`;
};
/** X1v (CC21-2, T21-1): an Arizona sheriff's-sale win not marked paid, with a dated, open Payment deadline row that hasn't
 *  passed: that row's day, and whether it is the site's own count (the 5th working day after the Sale day, azCourtPayDay),
 *  as "Enter <day> as the Payment deadline" saves it. undefined otherwise. (X1x: from azPayCase.) */
export const azCourtPayRow = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, p: PacketData, now: Date = new Date()): { when: string; counted: boolean } | undefined => {
  const c = azPayCase(d, p, now);
  return c && c.row && c.row >= c.today ? { when: c.row, counted: c.rel === 'counted' } : undefined;
};
/** X1v (CC21-2): the counted day's words, as the in-window step gives them: asterisked, with "confirm with the sheriff". */
export const AZ_PAY_COUNTED = 'the 5th working day after the sale (A.R.S. 12-1624)*; confirm the day with the sheriff’s civil office*';
/** X1v (CC21-2, T21-1): the pay step for such a row, at any distance: "Pay for <name> by its payment deadline (<day>)…". */
export const azCourtPayRowWords = (n: string, d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, p: PacketData, now: Date): string => {
  const r = azCourtPayRow(d, p, now); if (!r) return '';
  const left = Math.round((Date.parse(`${r.when}T12:00:00Z`) - Date.parse(`${dayOf(d, now)}T12:00:00Z`)) / 864e5);
  // (X1w, CC22-2, CC22-3, CL22-1, T22-1: a row on another day than the site's count (from the current Sale day) names that count too.)
  const other = azCourtPayRowNote(d, p, now);
  return `Pay for ${n} by its payment deadline (${prettyDay(r.when)}), ${left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}.${r.counted ? ` That’s ${AZ_PAY_COUNTED}.` : other ? ` ${other}` : ''} Mark it paid once you have.`;
};
/** X1v (CL21-6): once the 5th working day after the Sale day has passed with nothing paid and no Payment deadline dated, the
 *  late step names that day (X1w, CL22-3: with the rule, azCourtDueBy, in place of latePayRule's sentence) ('' otherwise). */
export const azCourtPaidBy = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, p: PacketData, now: Date = new Date()): string => {
  const c = azPayCase(d, p, now);
  // (X1w, CL22-3: the rule and its statute said once, in the same sentence as the day.)
  return c && c.rel === 'none' && c.at === 'after' ? azCourtDueBy(c.count) : '';
};
/** X1w (CL22-3): the day that passed and the 12-1624 rule, in one sentence (no closing period): "The payment was due by
 *  <day>*, the 5th working day after the sale: an Arizona sheriff’s sale is paid in full, … unless the sheriff agrees in
 *  writing to more time (A.R.S. 12-1624)". */
export const azCourtDueBy = (due: string): string => `The payment was due by ${prettyDay(due)}*, the 5th working day after the sale: an Arizona sheriff’s sale is paid in full, with the statutory fees, by then, unless the sheriff agrees in writing to more time (A.R.S. 12-1624)`;
/** X1w (CC22-2, CC22-3, CL22-1, T22-1): for a row that hasn't passed on another day than the count, the sentence naming the
 *  count: a later row holds only with the sheriff's written agreement (X1x, CC23-2: asterisked; CC23-3, CL23-1: once the
 *  count has passed, what to do without it); an earlier one is asked about. '' otherwise. */
export const azCourtPayRowNote = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, p: PacketData, now: Date = new Date()): string => {
  const c = azPayCase(d, p, now); if (!c || c.row < c.today || (c.rel !== 'earlier' && c.rel !== 'later')) return '';
  return c.rel === 'later' ? `${azCountIs(c)}; ${AZ_LATER_ONLY}.${c.at === 'between' ? ` ${AZ_NO_AGREE}` : ''}` : `${azCountIs(c)}; confirm the day with the sheriff’s civil office*.`;
};
/** X1x (CC23-3, CL23-1): "Enter <count> as the Payment deadline" for an open row on another day than the count, while neither
 *  has passed: it re-dates that row (TaskActions), as the first press dated it. undefined otherwise. */
export const azPayRedate = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, p: PacketData, now: Date = new Date()): { label: string; row: string; when: string; who: string } | undefined => {
  const c = azPayCase(d, p, now);
  return c && c.at === 'before' && (c.rel === 'earlier' || c.rel === 'later') ? { label: `Enter ${prettyDay(c.count)} as the Payment deadline`, row: 'Payment deadline', when: c.count, who: 'Me' } : undefined;
};
/** X1x (T23-1): the late step's last sentence. With an open own reminder that reads as the payment (eventFor), dated after the
 *  sale's row, it points to that row, as Key dates' own note does, instead of asking the reader to enter a day already typed. */
const azLaterDay = (d: { state?: Deal['state']; kind?: Deal['kind'] }, p: PacketData, c: AzPay): string => {
  const own = p.dates.filter((x) => !!x.own && !x.resolved && !!x.when && x.when > (c.row || c.count) && sameDate(eventFor(d as Deal, x.what) || '-', 'Payment deadline')).sort((a, b) => (a.when < b.when ? -1 : 1))[0];
  return own ? `You typed a later payment date on your own “${own.what}” reminder (${prettyDay(own.when)}): if the sheriff agreed to it in writing, change the date on the sale’s Payment deadline row to it in Key dates.` : 'If the sheriff agreed in writing to a later deadline, enter it as the Payment deadline in Key dates.';
};
/** X1w: the late step for a passed row (X1x: every case from azPayCase). The count or an earlier row, both passed: as the
 *  no-row late step. An earlier row passed while the count runs: both days; the last day may still be the count*. A later
 *  row passed (X1x, CC23-3, CL23-1): both days (azBothDays). '' otherwise. */
export const azCourtRowLate = (n: string, d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, p: PacketData, now: Date = new Date()): string => {
  const c = azPayCase(d, p, now); if (!c || !c.row || c.row >= c.today || c.rel === 'nosale') return '';
  if (c.rel === 'later') return `Did you pay for ${n}? ${azBothDays(c)}. If you haven’t paid, contact the sheriff’s civil office and an attorney today.`;
  if (c.at === 'after') return `Did you pay for ${n}? ${azCourtDueBy(c.count)}. If you haven’t paid, contact the sheriff’s civil office and an attorney today. ${azLaterDay(d, p, c)}`;
  const left = Math.round((Date.parse(`${c.count}T12:00:00Z`) - Date.parse(`${c.today}T12:00:00Z`)) / 864e5);
  // (X1x, CC23-1: "may be then" is a legal judgment: asterisked.)
  return `Did you pay for ${n}? Your Payment deadline was ${prettyDay(c.row)}, but the 5th working day after the sale is ${prettyDay(c.count)}*${left === 0 ? ', today' : left === 1 ? ', tomorrow' : ''}, so the last day to pay may be then* (A.R.S. 12-1624). If you haven’t paid, ask the sheriff’s civil office today whether you can still pay by then, and pay if you can. If the sheriff says the time has passed, contact an attorney before you mark it passed.`;
};
/** X1w (CC22-3, CL22-2, T22-2): the packet's and download's "NOW" note and Analyze's line for a row the count doesn't back
 *  ('' otherwise). X1x (CC23-3, CL23-1): also a later row still open once the count has passed, and one that has passed. */
export const azCourtRowOverdue = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, now: Date = new Date()): string => {
  const p = d.id ? loadPacket(`analyzed:${d.id}`) : undefined; const c = p ? azPayCase(d, p, now) : undefined;
  if (!c || !c.row || c.rel === 'nosale' || c.rel === 'none' || c.at === 'before') return '';
  if (c.rel === 'later') return c.at === 'between' ? `You won the bid, and your Payment deadline is ${prettyDay(c.row)}. ${azCountIs(c)}; ${AZ_LATER_ONLY}. ${AZ_NO_AGREE}` : `You won the bid, and it isn’t marked paid. ${azBothDays(c)}: mark it handled in Key dates if you paid, or contact the sheriff’s civil office and an attorney now.`;
  return c.at === 'between' ? `You won the bid, and your Payment deadline (${prettyDay(c.row)}) has passed, but the 5th working day after the sale is ${prettyDay(c.count)}*: mark it handled in Key dates if you paid, or ask the sheriff’s civil office today whether you can still pay.`
    : `You won the bid, and the payment deadline (${prettyDay(c.count)}*, the 5th working day after the sale, unless the sheriff agreed in writing to more time, A.R.S. 12-1624) has passed: mark it handled in Key dates if you paid, or contact the sheriff’s civil office and an attorney now.`;
};
/** X1w (CL22-1, T22-1): the Won stage line's day: the count, while it hasn't passed and a row (any day) is open. */
export const azCourtRunDay = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, now: Date = new Date()): string => {
  const p = d.id ? loadPacket(`analyzed:${d.id}`) : undefined; const c = p ? azPayCase(d, p, now) : undefined;
  return c && c.row && c.count && c.row >= c.today && c.count >= c.today ? c.count : '';
};
/** X1w: the Won stage line for a row the count doesn't back: an earlier row passed while the count runs, or a later row
 *  still open once the count has passed. '' otherwise. */
export const azCourtRowHint = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, now: Date = new Date()): string => {
  const p = d.id ? loadPacket(`analyzed:${d.id}`) : undefined; const c = p ? azPayCase(d, p, now) : undefined; if (!c || c.at !== 'between') return '';
  if (c.rel === 'earlier') return `Your Payment deadline (${prettyDay(c.row)}) has passed, but the 5th working day after the sale is ${prettyDay(c.count)}*: see Your next action.`;
  // (X1x, CC23-2: asterisked, as the step says it.)
  if (c.rel === 'later') return `The 5th working day after the sale was ${prettyDay(c.count)}*; your later Payment deadline (${prettyDay(c.row)}) holds only if the sheriff agreed to it in writing (A.R.S. 12-1624)*. Then wait for the sheriff’s certificate of sale.`;
  return '';
};
/** X1x (CL23-4): a win passed after "I didn't pay in time" whose row wasn't the count: both days, as the step named them
 *  ("You marked the payment not made. Your Payment deadline was <row>; the 5th working day after the sale is|was <count>*.");
 *  '' otherwise. */
export const azPassedDays = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, now: Date = new Date()): string => {
  const p = d.id ? loadPacket(`analyzed:${d.id}`) : undefined; const c = p ? azPayCase(d, p, now, ['passed']) : undefined;
  return c && (c.rel === 'earlier' || c.rel === 'later') && c.row < c.today ? `You marked the payment not made. ${azBothDays(c)}.` : '';
};
/** X1x (CL23-3): the "See all tasks" list's short words for the pay task, in every case: "Pay for <name> by <count>*." in
 *  the window with no row; otherwise the reader's row or "Did you pay…?", then the count (azCountIs). '' outside azPayCase. */
export const azPayListLabel = (n: string, d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, p: PacketData, now: Date = new Date()): string => {
  const c = azPayCase(d, p, now); if (!c || c.rel === 'nosale') return '';
  if (c.rel === 'none') return c.at === 'before' ? `Pay for ${n} by ${prettyDay(c.count)}*.` : `Did you pay for ${n}? ${azCountIs(c)}.`;
  return `${c.row >= c.today ? `Pay for ${n} by its payment deadline (${prettyDay(c.row)}).` : `Did you pay for ${n}?`} ${azCountIs(c)}.`;
};
/** X1v (CC21-1): the asterisked sentence on the working-day count, as the pay step and Analyze say it. */
export const AZ_PAY_NO_DEF = 'A.R.S. 12-1624 doesn’t define “working day”, so confirm the day with the sheriff’s civil office*.';
/** A Nevada win whose payment time has passed with nothing marked paid (no dated Payment deadline row): a trustee sale
 *  (paid at the sale), a Clark tax sale (1:00 p.m. on the sale day) or Washoe one (5:00 p.m. the next day), or an IRS sale. */
export const unpaidAfterSale = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind']; county?: string }, now: Date = new Date()): '' | 'trustee' | 'tax' | 'irs' | 'other' | 'state' | 'lien' => {
  if (!d.id || stageOf(d as Deal) !== 'contract' || paidAtWin(d)) return '';
  // (xs1, E3, E4: the other states, in the deal state's own day: an IRS sale by federal law; the rest by the state's words;
  //  an Arizona tax lien once its 15 days have passed, A.R.S. 42-18116(A).)
  if (d.state !== 'NV') {
    const q = loadPacket(`analyzed:${d.id}`); const today = dayOf(d, now);
    const sd = q.dates.find((x) => sameDate(x, 'Sale day') && !!x.when && x.when < today)?.when ?? '';
    if (!sd || q.dates.some((x) => sameDate(x, 'Payment deadline') && !!x.when)) return '';
    // (X1u, CL20-1, T20-1: an Arizona sheriff's sale still inside its 5 working days isn't late yet.)
    if (azCourtPayOpen(d, q, now)) return '';
    return d.kind === 'irs' ? 'irs' : ['trustee', 'hoa', 'court', 'taxSale'].includes(d.kind ?? '') ? 'state' : d.kind === 'lien' && d.state === 'AZ' && plusDaysOf(sd, 15) < today ? 'lien' : '';
  }
  const p = loadPacket(`analyzed:${d.id}`);
  if (d.kind === 'taxSale' && (d.county === 'Clark' || d.county === 'Washoe')) return taxPayState(d, p, now).state === 'late' ? 'tax' : '';
  if (d.kind === 'taxSale' && sealedBid(d)) return '';
  const sale = p.dates.find((x) => sameDate(x, 'Sale day') && !!x.when && x.when < nvParts(now).day)?.when ?? '';
  if (!sale || p.dates.some((x) => sameDate(x, 'Payment deadline') && !!x.when)) return '';
  if (d.kind === 'trustee') return 'trustee';
  if (d.kind === 'irs') return 'irs';
  if (d.kind === 'hoa' || d.kind === 'court' || d.kind === 'taxSale') return 'other';
  return '';
};
/** Every payment row is handled (a deposit ticked with the balance still open isn't paid). */
export const paidIn = (p: PacketData, d?: { state?: Deal['state']; kind?: Deal['kind']; county?: string }) => {
  // (A sealed-bid sale: the full payment went in with the bid, so the bid sent is the payment made. Only there:
  // a row carried to another county's sale, where payment is due after the win, isn't a payment.)
  const sealed = d && sealedBid(d) ? p.dates.filter((x) => sameDate(x, SEALED_ROW)) : [];
  if (sealed.length > 0 && sealed.every((x) => !!x.resolved)) return true;
  const rows = p.dates.filter((x) => sameDate(x, 'Payment deadline'));
  return rows.length > 0 && rows.every((x) => !!x.resolved || handledCopy(p, x));
};
/** The day a sealed bid was due: the day before the sale, when the sale is dated (else blank, never today). */
export const sealedDay = (p: PacketData) => { const s = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when; if (!s) return p.dates.find((x) => sameDate(x, SEALED_ROW) && x.when)?.when ?? ''; const t = new Date(`${s}T12:00:00`); t.setDate(t.getDate() - 1); /* (The Treasurer’s office is open Monday to Thursday: the last open day before the sale.) */ while ([0, 5, 6].includes(t.getDay()) || nvHoliday(t)) t.setDate(t.getDate() - 1); return t.toLocaleDateString('en-CA'); };
/** A sealed-bid sale with its sale day dated: a sealed-bid row not yet sent gets its usual deadline, the day before
 * the sale, when it's blank, or when the sale date changes (`before` is the packet as it was). A date the reader typed
 * from the notice is kept otherwise; the reminder says when it isn't the usual day before. */
const saleDayIn = (p: PacketData) => p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when ?? '';
export const fillSealedDay = (d: { state?: Deal['state']; kind?: Deal['kind']; county?: string }, p: PacketData, before?: PacketData): PacketData => {
  if (!sealedBid(d) || !saleDayIn(p)) return p;
  // (A blank row gets the usual day before, and the packet notes the sale date it came from (sealedFor). While the row
  // still holds that filled-in date, it follows the sale date, even across a half-typed blank one; a date the reader
  // typed from the notice is kept. The stage hint says when it isn't the usual day before the sale.)
  const sale = saleDayIn(p);
  const due = sealedDay({ ...p, dates: p.dates.filter((x) => !sameDate(x, SEALED_ROW)) });
  // (A packet saved before sealedFor existed: the sale date it had just before this change stands in for it.)
  const filledFrom = p.sealedFor ?? (before && saleDayIn(before) && saleDayIn(before) !== sale ? saleDayIn(before) : '');
  const filledDue = filledFrom ? sealedDay({ ...p, dates: [{ when: filledFrom, what: 'Sale day', who: '' }] }) : '';
  // (Before round 45 the filled-in date was the plain day before, even on a day the office is closed: those move too.)
  const rawBefore = (s: string) => { if (!s) return ''; const t = new Date(`${s}T12:00:00`); t.setDate(t.getDate() - 1); return t.toLocaleDateString('en-CA'); };
  const closedDay = (w: string) => !!w && ([0, 5, 6].includes(new Date(`${w}T12:00:00`).getDay()) || nvHoliday(new Date(`${w}T12:00:00`)));
  // (Round 45's rule skipped Fridays and weekends but not holidays: a deadline it filled on a holiday moves too.)
  const r45 = (s: string) => { if (!s) return ''; const t = new Date(`${s}T12:00:00`); t.setDate(t.getDate() - 1); while ([0, 5, 6].includes(t.getDay())) t.setDate(t.getDate() - 1); return t.toLocaleDateString('en-CA'); };
  const oldFilled = (w: string) => closedDay(w) && (w === rawBefore(sale) || w === rawBefore(filledFrom) || w === r45(sale) || w === r45(filledFrom));
  const redo = (x: PacketData['dates'][number]) => sameDate(x, SEALED_ROW) && !x.resolved && !!due && x.when !== due && (!x.when || (!!filledDue && x.when === filledDue) || oldFilled(x.when));
  // (An older packet whose deadline is still the usual one for its sale: note the sale it follows, so later edits move it.)
  if (!p.dates.some(redo)) return !p.sealedFor && sale && p.dates.some((x) => sameDate(x, SEALED_ROW) && !x.resolved && x.when === due) ? { ...p, sealedFor: sale } : p;
  return { ...p, sealedFor: sale, dates: p.dates.map((x) => (redo(x) ? { ...x, when: due } : x)) };
};
/** An offer's closing is marked handled, and its date (if any) has come. */
export const closingDoneIn = (p: PacketData, now: Date, d?: { state?: Deal['state'] }) => p.dates.some((x) => sameEvent(x, 'Closing') && !!x.resolved && (!x.when || x.when <= (d ? dayOf(d, now) : readerDay(now))));
/** A paid Nevada tax sale whose SID question is still open: what to do about it (or '' when nothing is pending). */
export const sidPending = (d: { id?: string; state?: Deal['state']; kind: Deal['kind']; county?: string }, now: Date = new Date()): string => {
  if (!d.id || d.state !== 'NV' || d.kind !== 'taxSale' || !sidUnasked(d) || !paidAtWin(d as Deal)) return '';
  const p = loadPacket(`analyzed:${d.id}`);
  const dl = sidDeadline(p);
  // (A yes answer dates or ticks the payoff row; the usual undated row is only a reminder to ask.)
  const row = p.dates.some((x) => sameDate(x, 'SID certificate payoff') && (!!x.when || !!x.resolved));
  if (dl < nvParts(now).day) return row ? `ask the Treasurer in writing whether the sale stands*: the 20 days for the special improvement district (SID) payoff ended ${prettyDay(dl)}, and if it wasn’t paid by then the sale is void (NRS 361.595(6))` : `ask the Treasurer whether a special improvement district (SID) affidavit was filed; the 20 days for any SID payoff ended ${prettyDay(dl)} (NRS 361.595(6))`;
  return `${row ? 'pay the special improvement district (SID) certificate' : 'ask the Treasurer whether a special improvement district (SID) affidavit was filed; if one was, pay the SID certificate'} by ${prettyDay(dl)}, or the sale is void (NRS 361.595(6)); the Treasurer then records the deed (NRS 361.595(7))${sidClosedNote(d, p, now) ? `.${sidClosedNote(d, p, now).replace(/\.$/, '')}` : ''}`;
};
/** A Nevada tax sale where nothing records the SID answer (no payoff row handled, no "no affidavit"), with its 20-day date known. */
/** A dated SID payoff (you said an affidavit was filed) not yet paid, with the 20 days still running. */
// The Treasurer's deed recorded (ticked): by law it isn't issued while an SID payoff is owed (NRS 361.595(6)), so the
// SID question is settled and no 'the sale is void' choice is offered after it.
// (Only once its date has come: a deed ticked ahead of its date isn't on record yet, so the 20-day SID warning stays.)
// (An undated tick counts only once the 20 days are over: while they run, the recording date settles it.)
export const deedOnRecord = (p: PacketData, now: Date = new Date()) => p.dates.some((x) => !!x.resolved && (x.when ? x.when <= nvParts(now).day : !(sidDeadline(p) && sidDeadline(p) >= nvParts(now).day)) && ['Treasurer’s deed recorded', 'Deed recorded', 'Deed or certificate recorded'].some((r) => sameDate(x, r)));
/** A recording row ticked, dated today or earlier (or undated): a date that hasn't come yet isn't recorded. */
const recordedOn = (p: PacketData, now: Date = new Date(), d?: { state?: Deal['state'] }) => p.dates.some((x) => !!x.resolved && (!x.when || x.when <= (d ? dayOf(d, now) : readerDay(now))) && RECORDED_ROWS.some((r) => sameDate(x, r)));
/** Another SID payoff row with no date, to a payee other than this step's: still to ask about (its question waits behind this step). */
/** A sale SID payoff row open and dated, due (at the latest by the 20-day deadline) within a week or overdue: its step leads every reader SID reminder. */
export const siteSidSoon = (p: PacketData, today: string): boolean => { const dl = sidDeadline(p); return p.dates.some((y) => !y.own && (!y.resolved || y.when > today) && !!y.when && sameDate(y, 'SID certificate payoff') && Math.round((Date.parse(`${dl && y.when > dl ? dl : y.when}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5) <= 7); };
const sidOtherBlank0 = (p: PacketData, x: { who?: string }, now: Date) => { const b = p.dates.find((y) => sameDate(y, 'SID certificate payoff') && !y.when && !y.resolved && !sidSamePayee(y as PacketData['dates'][number], x as PacketData['dates'][number])); /* (a reader's undated payoff with a payee no sale row names) */ const ou = !b ? p.dates.find((y) => !!y.own && !y.notAs && !y.resolved && !y.when && sidNamed(y.what) && !!sidPayee(y) && sidSiteFor(p, y) < 0 && !sidSamePayee(y, x as PacketData['dates'][number])) : undefined; if (ou) return ` Also: the reminder you added, “${ou.what}” for ${sidPayee(ou)}, has no date and isn’t on one of the sale’s rows: press “Make this the sale’s SID certificate payoff row” on it in Key dates, ${sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? `and note that the 20 days ended ${prettyDay(sidDeadline(p))} for it too: if ${sidPayee(ou)} had an SID affidavit and wasn’t paid by then, the sale is void (NRS 361.595(6)); ask the Treasurer in writing whether the sale stands*` : 'and enter the day you’ll pay it'}.`; /* (else a reader's own dated SID payoff that no sale row holds: say so on the sale's step) */ if (!b) { const o = p.dates.find((y) => !!y.own && !y.notAs && !y.resolved && !!y.when && sidNamed(y.what) && !handledCopy(p, y) && sidSiteFor(p, y) < 0 && !sidSamePayee(y, x as PacketData['dates'][number])); if (!o) return ''; const ow = sidPayee(o); return ` Also: the reminder you added, “${o.what}” (${prettyDay(o.when)}), isn’t on one of the sale’s rows${ow ? '' : ' and names no payee'}: press “Make this the sale’s SID certificate payoff row” on it in Key dates so its payoff is tracked too.${sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? ` The 20 days ended ${prettyDay(sidDeadline(p))} for it too: if ${ow || 'that payee'} had an SID affidavit and wasn’t paid by then, the sale is void (NRS 361.595(6)); ask the Treasurer in writing whether the sale stands*.` : ''}`; } const w = sidPayee(b); return ` Also ask the Treasurer whether ${w ? `${w} filed an SID affidavit` : 'a city, town or county filed an SID affidavit for another payoff'}: ${w ? 'that payoff’s' : 'its'} row in Key dates has no date.${sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? ` The 20 days ended ${prettyDay(sidDeadline(p))} for it too: if it was owed and not paid by then, the sale is void (NRS 361.595(6)); ask in writing whether the sale stands*.` : ''}`; };
/** The SID 20-day deadline on a day the Treasurer's office is likely closed (a weekend, a Nevada holiday, or a Friday in Clark, where the office is open Monday to Thursday): a caution, since the law doesn't say it moves*. */
/** The last day before a SID deadline that the Treasurer’s office is likely open (Clark’s is closed Fridays*). */
export const sidLastOpen = (d: { county?: string }, dl: string): string => { const shut = (w: string) => closedDay(w) || (d.county === 'Clark' && new Date(`${w}T12:00:00`).getDay() === 5); const u = new Date(`${dl}T12:00:00`); do u.setDate(u.getDate() - 1); while (shut(localDay(u))); return localDay(u); };
/** The day to plan a SID payoff for: the deadline, or the last open day before it when the deadline falls on a closed day (and that day hasn’t passed). */
export const sidPayBy = (d: { county?: string }, p: PacketData, now: Date): string => { const dl = sidDeadline(p); if (!dl || !sidClosedNote(d, p, now)) return dl; const last = sidLastOpen(d, dl); return last >= nvParts(now).day ? last : dl; };
/** Who takes the SID payoff (NRS 361.595(6): the municipality that holds the assessment), from the open SID rows. */
const sidWhoPays = (p: PacketData, payee = ''): string => { if (payee) return payee; /* (two or more open payees and none named: say it generally) */ const open = [...new Set(p.dates.filter((x) => (sameDate(x, 'SID certificate payoff') || (!!x.own && !x.notAs && sidNamed(x.what))) && !x.resolved && !!sidPayee(x)).map((x) => sidPayee(x).toLowerCase().replace(/^the\s+/, '').replace(/^(city|town) of\s+/, '')))]; const unread = p.dates.some((x) => !!x.own && !x.resolved && sidNamed(x.what) && !sidPayee(x) && !ownNamed(x.what, 'SID payoff') && !ownNamed(x.what, 'SID payment') && !ownNamed(x.what, 'SID certificate payoff')); const r = open.length === 1 && !unread ? p.dates.find((x) => (sameDate(x, 'SID certificate payoff') || (!!x.own && !x.notAs && sidNamed(x.what))) && !x.resolved && !!sidPayee(x)) : undefined; return r ? sidPayee(r) : 'the city, town or county you pay'; };
/** A SID payoff row the reader dated before the deadline on a day the offices are likely closed (weekend, Nevada holiday, Clark Friday). */
export const sidRowClosedNote = (d: { county?: string }, p: PacketData, x: { when: string; resolved?: boolean; who?: string; what?: string; own?: boolean }, now: Date = new Date()): string => { const dl = sidDeadline(p); const today = nvParts(now).day; if (!x.when || x.resolved || !dl || x.when >= dl || dl < today) return ''; const t = new Date(`${x.when}T12:00:00`); const fri = d.county === 'Clark' && t.getDay() === 5; if (!closedDay(x.when) && !fri) return ''; const what = `${prettyDay(x.when)} is ${nvHoliday(t) ? 'a Nevada legal holiday, when county and city offices are closed (NRS 236.015)' : fri ? 'a Friday, when Clark County offices and some city offices are closed*' : 'a weekend day, when county and city offices are likely closed*'}`; /* (the last open day only when the deadline itself falls on a closed day) */ const dt = new Date(`${dl}T12:00:00`); const last = closedDay(dl) || (d.county === 'Clark' && dt.getDay() === 5) ? sidLastOpen(d, dl) : dl; const who = sidWhoPays(p, sidPayee({ when: x.when, what: x.what ?? '', who: x.who ?? '', own: x.own })); return last >= today ? `${what}: pick a day ${who} is open, no later than ${last === today ? 'today' : prettyDay(last)}*.` : `${what}, and the last weekday before the ${prettyDay(dl)} deadline that the offices were likely open was ${prettyDay(last)}*: if you haven’t paid, ask ${who} in writing today whether a payment on the next open day counts.`; };
/** A 20-day SID deadline that falls on a Sunday or a Nevada legal holiday: NRS 10.165 lets an act the law sets for such a day be done the next business day. Whether it reaches this payoff is a legal judgment, so it's cited with an asterisk, never promised. (Not Saturdays or Clark's closed Fridays: the statute doesn't name them.) */
export const sidNextDayLaw = (p: PacketData, now: Date = new Date(), d?: { county?: string }): string => { const dl = sidDeadline(p); if (!dl) return ''; const t = new Date(`${dl}T12:00:00`); if (!(t.getDay() === 0 || nvHoliday(t))) return '';
  /* (the next business day: the first weekday after it that isn't a Nevada legal holiday) */ const n = new Date(t); do { n.setDate(n.getDate() + 1); } while (n.getDay() === 0 || n.getDay() === 6 || nvHoliday(n)); const next = localDay(n); const today = nvParts(now).day;
  return ` Nevada law lets an act the law sets for a Sunday or a legal holiday be done on the next business day (NRS 10.165), here ${prettyDay(next)}${next === today ? ', today' : ''}. Whether that covers this 20-day payoff is a legal question*: get the Treasurer’s answer in writing before counting on it.${/* (Clark's offices are closed Fridays*: say so when that next business day is one) */ d?.county === 'Clark' && n.getDay() === 5 && today <= next ? ` ${prettyDay(next)} is a Friday, when Clark County offices and some city offices are closed*: ask today how you could pay that day (online, or at the city’s office).` : ''}${dl < today && today <= next ? ` If you haven’t paid yet, pay ${next === today ? 'today' : `by ${prettyDay(next)}`}, keep the receipt, mark the payoff’s row with the day you paid, and ask the Treasurer in writing whether the sale stands*: don’t mark the sale void before you have that answer.` : ''}`; };
/** A Nevada period whose last day fell on a Sunday or a Nevada legal holiday, until the next business day has passed: the same NRS 10.165 sentence the SID steps use, asterisked, since whether it reaches this period is a legal judgment. */
const nvNextDayNote = (end: string, today: string, what: string): string => { const t = new Date(`${end}T12:00:00`); if (!(t.getDay() === 0 || nvHoliday(t))) return ''; const n = new Date(t); do { n.setDate(n.getDate() + 1); } while (n.getDay() === 0 || n.getDay() === 6 || nvHoliday(n)); const next = localDay(n); return today > next ? '' : ` ${prettyDay(end)} was ${t.getDay() === 0 ? 'a Sunday' : 'a Nevada legal holiday'}: Nevada law lets an act the law sets for a Sunday or a legal holiday be done on the next business day (NRS 10.165), here ${prettyDay(next)}${next === today ? ', today' : ''}. Whether that covers ${what} is a legal question*: ask again after that day before counting on the answer.`; };
const sidClosedNote0 = (d: { county?: string }, p: PacketData, now: Date, payee = ''): string => { const dl = sidDeadline(p); if (!dl) return ''; const t = new Date(`${dl}T12:00:00`); const fri = d.county === 'Clark' && t.getDay() === 5; if (!closedDay(dl) && !fri) return ''; const who = sidWhoPays(p, payee); const today = nvParts(now).day; const hol = nvHoliday(t); if (dl < today) { /* (after a deadline on a closed day: a payment on the next open day may count*) */ /* (hidden only once the payoff it's about is ticked: that payee's rows, or every SID row when no payee is named) */ const rows = p.dates.filter((x) => sameDate(x, 'SID certificate payoff') || (!!x.own && !x.notAs && sidNamed(x.what))); const mine = payee ? rows.filter((x) => !!sidPayee(x) && sidSamePayee(x, { when: '', what: '', who: payee })) : rows; return mine.length > 0 && mine.every((x) => !!x.resolved) ? '' : ` ${prettyDay(dl)} was ${hol ? 'a Nevada legal holiday, when county and city offices were closed (NRS 236.015)' : fri ? 'a Friday, when Clark County offices and some city offices were closed*' : 'a weekend day, when county and city offices were likely closed*'}. If you paid on the next day the office was open, ${p.dates.some((x) => sameDate(x, 'SID certificate payoff') || (!!x.own && !x.notAs && sidNamed(x.what))) ? 'type the day you paid on the payoff’s row in Key dates, tick it' : `add your own date in Key dates named “SID payoff to ${who === 'the city, town or county you pay' ? '<the city, town or county>' : who}” with the day you paid, tick it`}, and ask ${who} in writing whether that payment counts*.`; } const last = sidLastOpen(d, dl); return ` ${prettyDay(dl)} is ${hol ? 'a Nevada legal holiday, when county and city offices are closed (NRS 236.015)' : fri ? 'a Friday, when Clark County offices and some city offices are closed*' : 'a weekend day, when county and city offices are likely closed*'}. ${last >= today ? `Pay by ${last === today ? 'today' : prettyDay(last)}, the last weekday before it that the offices are likely open*, or ask ${who} in writing whether a payment after that counts.` : `The last weekday before it that the offices were likely open was ${prettyDay(last)}*: if you haven’t paid, ask ${who} in writing today whether a payment on the next open day counts.`}`; };
export const sidClosedNote = (d: { county?: string }, p: PacketData, now: Date, payee = ''): string => { const t = sidClosedNote0(d, p, now, payee); return t ? t + sidNextDayLaw(p, now, d) : ''; };
/** The other-payee sentence, plus every other open SID payoff (the reader's or the sale's) dated after the 20-day deadline, while it hasn't ended. */
const sidOtherBlank = (p: PacketData, x: { what?: string; when?: string; who?: string }, now: Date = new Date()): string => { const base = sidOtherBlank0(p, x, now); const dl = sidDeadline(p); if (!dl) return base; /* (the step's own row: its date is capped at the deadline in the step, so match the payee, else the row's own date) */ const xr = x as PacketData['dates'][number]; const xWhen = sidOwnOn(p, { what: x.what ?? '', who: x.who }) || x.when || ''; const self = (y: PacketData['dates'][number]) => (sameDate(y, 'SID certificate payoff') || (!!y.own && !y.notAs && sidNamed(y.what))) && (sidPayee(xr) ? sidSamePayee(y, xr) : !sidPayee(y) && (y.when ?? '') === xWhen); if (dl < nvParts(now).day) { /* (after the 20 days: every other open payoff, so none drops off the step) */ const rest = p.dates.filter((y) => !y.resolved && !self(y) && (y.own ? !y.notAs && sidNamed(y.what) && !handledCopy(p, y) : sameDate(y, 'SID certificate payoff')) && !(base && ((sidPayee(y) && base.includes(sidPayee(y))) || base.includes(`“${y.what}”`) || (!y.own && !y.when && !sidPayee(y))))); return rest.length > 0 ? `${base} ${p.dates.some((y) => !y.resolved && self(y)) ? 'Other SID payoffs' : 'SID payoffs'} still open: ${rest.map((y) => `“${y.what}”${sidPayee(y) ? ` (${sidPayee(y)})` : ''}${y.when ? `, ${prettyDay(y.when)}` : ''}`).join('; ')}. The 20 days ended ${prettyDay(dl)} for each: if one was owed and not paid by then, the sale is void (NRS 361.595(6)); ask the Treasurer in writing whether the sale stands*.` : base; } const late = p.dates.filter((y) => !y.resolved && !!y.when && y.when > dl && (y.own ? !y.notAs && sidNamed(y.what) && !handledCopy(p, y) : sameDate(y, 'SID certificate payoff')) && !self(y)); if (!late.length) return base; const names = late.map((y) => `“${y.what}”${sidPayee(y) ? ` (${sidPayee(y)})` : ''}, ${prettyDay(y.when)}`).join('; '); return `${base} ${late.length > 1 ? 'These payoffs are' : 'This payoff is'} dated after the 20-day deadline (${prettyDay(dl)}): ${names}. If a city, town or county filed an SID affidavit for it, a payoff after the deadline voids the sale (NRS 361.595(6)), so pay by then.`; };
const sidPayDue = (p: PacketData, now: Date) => { const dl = sidDeadline(p); /* (the earliest open payoff first: the one the tick marks) */ const r = p.dates.filter((x) => sameDate(x, 'SID certificate payoff') && !!x.when && (!x.resolved || x.when > nvParts(now).day) && !handledCopy(p, x)).sort((a, b) => a.when.localeCompare(b.when))[0]; const who = (r?.who ?? '').trim(); return dl && r && dl >= nvParts(now).day ? { dl, row: r.what, to: who && !/^(me|you)\b/i.test(who) ? ` to ${who}` : '', payee: sidPayee(r), also: sidOtherBlank(p, r) } : null; };
export const sidUnasked = (d: { id?: string }) => { if (!d.id) return false; const p = loadPacket(`analyzed:${d.id}`); /* (a second payee's payoff still open keeps the question open) */ const sids = p.dates.filter((x) => sameDate(x, 'SID certificate payoff')); return !!sidDeadline(p) && !deedOnRecord(p) && !p.dates.some((x) => sameDate(x, NO_SID_ROW) || sameDate(x, SID_VOID_ROW) || sameDate(x, SID_STANDS_ROW)) && !(sids.length > 0 && sids.every((x) => !!x.resolved)); };
/** A Nevada tax-sale win not yet paid whose open payment date falls on or after the 20-day SID deadline: the SID question
 * can't wait for the payment (NRS 361.595(6) counts from the sale). '' otherwise. */
export const sidBeforePay = (d: { id?: string; state?: Deal['state']; kind: Deal['kind']; county?: string }, p: PacketData, now: Date = new Date()): string => sidBeforePay0(d, p, now, true);
/** The same sentence only when the payment date is in the week before the 20-day deadline, or after it (Analyze's short note). */
export const sidBeforePayNear = (d: { id?: string; state?: Deal['state']; kind: Deal['kind']; county?: string }, p: PacketData, now: Date = new Date()): string => sidBeforePay0(d, p, now, false);
const sidBeforePay0 = (d: { id?: string; state?: Deal['state']; kind: Deal['kind']; county?: string }, p: PacketData, now: Date, /** Also with a payment date more than a week before the 20-day deadline: the steps keep the sentence then too. */ whole: boolean): string => {
  if (d.state !== 'NV' || d.kind !== 'taxSale' || stageOf(d as Deal) !== 'contract' || !sidUnasked(d) || paidIn(p, d as Deal)) return '';
  const dl = sidDeadline(p);
  /* (the sale's payment row, else the reader's own dated payment reminder; with neither, the SID line still shows) */ const pay = p.dates.find((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved)?.when ?? ownPayRows(d as Deal, p).filter((x) => !!x.when).sort((a, b) => a.when.localeCompare(b.when))[0]?.when ?? '';
  if (!dl) return '';
  // (A payment date in the week before the SID deadline, or after it, leaves too little time to ask once paid.)
  const weekBefore = (() => { const t = new Date(`${dl}T12:00:00`); t.setDate(t.getDate() - 7); return t.toLocaleDateString('en-CA'); })();
  if (!whole && pay && pay < weekBefore && dl >= nvParts(now).day) return '';
  // (The reader said yes and dated the SID payoff: the reminder stays, short, until it's paid.)
  /* (who is paid: the open dated rows' payee when they all name the same one, else said generally) */ const sidOpenRows = p.dates.filter((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved);
  const sidTo = sidOpenRows.length > 0 && sidOpenRows.every((x) => sidSamePayee(x, sidOpenRows[0])) ? sidPayee(sidOpenRows[0]) : 'the city, town or county that filed the affidavit';
  if (sidOpenRows.length > 0) return dl < nvParts(now).day ? '' : ` Pay the special improvement district (SID) certificate to ${sidTo} by ${prettyDay(dl)} too, or the sale is void (NRS 361.595(6)).${sidClosedNote(d, p, now)}`;
  const tail = `ask the Treasurer whether a special improvement district (SID) affidavit was filed. If one was, enter the SID payoff in Key dates and pay it by ${prettyDay(dl)}, or the sale is void (NRS 361.595(6)).${sidClosedNote(d, p, now)}`;
  /* (one payee's row still has no date: name it) */ const blankTo = [...new Set(p.dates.filter((x) => !x.own && !x.when && !x.resolved && sameDate(x, 'SID certificate payoff') && !!sidPayee(x)).map((x) => sidPayee(x)))];
  if (dl < nvParts(now).day) return ` The 20 days for any special improvement district (SID) payoff ended ${prettyDay(dl)}. Ask the Treasurer in writing now whether an SID affidavit was filed${blankTo.length === 1 ? ` for a payoff to ${blankTo[0]},` : ''} and whether the sale still stands*${pay >= nvParts(now).day ? ', without letting your payment deadline pass while you wait' : ''}: if an SID payoff was owed and not paid by ${prettyDay(dl)}, the sale is void (NRS 361.595(6)).${sidClosedNote(d, p, now)}`;
  return ` ${pay > dl ? 'Any SID payoff can’t wait for that date: it’s due 20 days from the sale.' : pay === dl ? 'Any SID payoff is due that same day, 20 days from the sale.' : `Any SID payoff is due ${prettyDay(dl)}, 20 days from the sale.`} Now, ${tail}`;
};
/** The answer that an SID affidavit was filed: dates the payoff row to the 20-day deadline (while it's ahead). */
export const sidYesAnswer = (d: { id?: string; state?: Deal['state']; kind: Deal['kind']; county?: string }, p: PacketData, now: Date = new Date()) => (sidBeforePay(d, p, now) && !p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when) ? { label: sidDeadline(p) >= nvParts(now).day ? `Yes, there’s an SID affidavit: I’ll pay it by ${prettyDay(sidPayBy(d, p, now))}` : `An SID affidavit was filed (then say whether it was paid by ${prettyDay(sidDeadline(p))})`, row: 'SID certificate payoff (if the Treasurer has an SID affidavit for the parcel)', when: sidPayBy(d, p, now), who: 'Me', as: 'SID certificate payoff (affidavit filed)' } : undefined);
/** The payee of the SID row the “I paid the SID payoff” button ticks, as “ to <payee>”, when the sale's open SID rows name more than one payee ('' otherwise).
 *  The row is chosen exactly as the button chooses it (TaskActions): the sale's open rows with that very name, the earliest dated one first (the first listed on a tie), else the first undated; then any open row that counts as that date. */
export const sidTickPayee = (p: PacketData, row: string): string => {
  const open = p.dates.filter((x) => !x.own && !x.resolved && sameDate(x, 'SID certificate payoff') && !!sidPayee(x));
  if (!open.some((x) => !sidSamePayee(x, open[0]))) return '';
  const named = (x: PacketData['dates'][number]) => x.what.trim().toLowerCase() === row.trim().toLowerCase() && !x.resolved;
  const counts = (x: PacketData['dates'][number]) => !x.resolved && !x.own && named(x);
  const dated = p.dates.reduce((b, x, k) => (counts(x) && !!x.when && (b < 0 || x.when < p.dates[b].when) ? k : b), -1);
  const exact = dated >= 0 ? dated : p.dates.findIndex(counts);
  const kind = exact >= 0 ? -1 : p.dates.findIndex((x) => sameDate(x, row) && !x.resolved);
  const i = exact >= 0 ? exact : kind >= 0 ? kind : p.dates.findIndex((x) => named(x) && !x.own);
  return i >= 0 && sidPayee(p.dates[i]) ? ` to ${sidPayee(p.dates[i])}` : '';
};
/** A dated, open SID payoff while the county's payment step leads: said with it, so it isn't lost. */
const sidRowNote = (d: { state?: Deal['state']; kind: Deal['kind']; county?: string }, p: PacketData, now: Date): string => {
  if (d.state !== 'NV' || d.kind !== 'taxSale' || !p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved)) return '';
  const dl = sidDeadline(p);
  if (!dl) return '';
  /* (who it's paid to, when every open dated row names the same payee) */ const openRows = p.dates.filter((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved);
  const to = sidPayee(openRows[0]) && openRows.every((x) => sidSamePayee(x, openRows[0])) ? ` to ${sidPayee(openRows[0])}` : '';
  /* (a deadline that fell on a closed day: the same closed-day and next-business-day sentences as the undated row's step; that last sentence already says to ask whether the sale stands) */ const shut = dl < nvParts(now).day ? sidClosedNote(d, p, now) : '';
  return dl < nvParts(now).day ? ` The 20 days for your SID payoff${to} ended ${prettyDay(dl)}: if it wasn’t paid by then, the sale is void (NRS 361.595(6))${shut.includes('and ask the Treasurer in writing whether the sale stands*: don’t mark the sale void') ? '.' : '; ask the Treasurer in writing whether the sale stands*.'}${shut}` : ` Your SID payoff is due by ${prettyDay(dl)} too, or the sale is void (NRS 361.595(6)).${sidClosedNote(d, p, now)}`;
};
/** A dated SID payoff still open after its 20 days, while the bid is unpaid: its answers (paid in time, or the sale is void). */
const sidRowAnswers = (d: { state?: Deal['state']; kind: Deal['kind'] }, p: PacketData, now: Date) => {
  const dl = sidDeadline(p);
  if (d.state !== 'NV' || d.kind !== 'taxSale' || !dl || dl >= nvParts(now).day || !p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved)) return null;
  /* (the answer marks the open payoff due first, as its button does: name that row's payee) */ const k = p.dates.reduce((b, x, i) => (sameDate(x, 'SID certificate payoff') && !x.resolved && (b < 0 || (x.when || '9999') < (p.dates[b].when || '9999')) ? i : b), -1);
  const to = k >= 0 && sidPayee(p.dates[k]) ? ` to ${sidPayee(p.dates[k])}` : '';
  return { record: { label: `I paid the SID payoff${to} by ${prettyDay(dl)}: mark it handled`, row: { when: dl, what: 'SID certificate payoff', who: 'Me', resolved: true } }, voidAnswer: { label: 'I didn’t pay the SID payoff in time: the sale is void', removeRow: SID_VOID_ROW, addRow: { when: nvParts(now).day, what: VOID_UNPAID, who: 'You', resolved: true } } };
};
/** The answer that no SID affidavit was filed, offered with that warning (before the payment). */
export const noSidAnswer = (d: { id?: string; state?: Deal['state']; kind: Deal['kind'] }, p: PacketData, now: Date = new Date()) => (sidBeforePay(d, p, now) && !p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when) ? { label: 'The Treasurer confirmed no SID affidavit', row: { when: nvParts(now).day, what: NO_SID_ROW, who: 'The county treasurer', resolved: true } } : undefined);
/** A Nevada tax sale's SID payoff after its 20 days: 'late' (no answer from the Treasurer yet), 'void', or ''. */
export const sidState = (d: { id?: string; state?: Deal['state']; kind: Deal['kind'] }): '' | 'late' | 'void' => {
  if (!d.id || d.state !== 'NV' || d.kind !== 'taxSale') return '';
  const p = loadPacket(`analyzed:${d.id}`);
  const dl = sidDeadline(p);
  if (p.dates.some((x) => sameDate(x, SID_VOID_ROW))) return 'void';
  if (!dl || !p.dates.some((x) => sameDate(x, 'SID certificate payoff') && x.resolved && x.when > dl && x.when <= dayOf(d as Deal, new Date()))) return '';
  return p.dates.some((x) => sameDate(x, SID_STANDS_ROW)) ? '' : 'late';
};
/** A Nevada trustee sale's challenge window worked out from the deed's recording (30 days), while its row is blank. */
const workedWindow = (d: { id?: string; state?: Deal['state']; kind: Deal['kind'] }) => { if (!d.id || d.state !== 'NV' || d.kind !== 'trustee') return ''; const on = deedRecordedOn(loadPacket(`analyzed:${d.id}`), true); if (!on) return ''; const t = new Date(`${on}T12:00:00`); t.setDate(t.getDate() + 30); return localDay(t); };
/** A sale postponed: clear its date, registration and payment dates for the new ones. */
const POSTPONE = { label: 'It was postponed: clear its dates to enter the new ones' };
/** What to answer first (lower first): a sale that may be void, then a task due today or tomorrow (a closing; not a
 *  plain date reminder), then the SID payoff, a passed sale day, other dates. */
// A won bid's missed payment deadline comes first: a winner who doesn't pay can lose the sale and owe the loss.
export const pressingWeight = (t: Pick<PlanTask, 'key' | 'label'> & { days?: number; urgent?: boolean }) => (t.days === 0 && (/^Pay for /.test(t.label) || /^Send the sealed bid and full payment for .* now: they’re due today\./.test(t.label) || (/^Today\b/.test(t.label) && /payment deadline/i.test(t.label))) ? -0.5 : (t.key === 'sid-void' || t.key === 'sid-refund' || (t.days !== undefined && ((t.days < 0 && /payment deadline/i.test(t.label)) || (t.days <= 0 && /^Did you pay for /.test(t.label)))) ? 0 : t.urgent && t.days !== undefined && t.days >= 0 && t.key !== 'date' ? 0.5 : /SID/.test(t.label) ? 1 : t.key === 'bid' ? 1.5 : t.key === 'date' ? 2 : 3));
/** Another property needs an answer now: a deadline passed, or its sale day passed ("did you win?"). */
export const needsAnswerNow = (t: PlanTask) => deadlinePassed(t) || (t.key === 'bid' && !!t.answer) || (t.days !== undefined && t.days <= 1 && !!t.urgent);
/** A deadline that has passed (a window ended, the SID payoff's 20 days): it needs an answer before routine work. */
export const deadlinePassed = (t: Pick<PlanTask, 'days'>) => t.days !== undefined && t.days < 0;
/** Who to ask whether anyone redeemed (and who answers on its row). */
/** The short name for who ran the sale, for questions and a row's who (the same in every state). */
/*  (xs1, E11: Utah's county auditor runs its tax sale; a Texas tax or court sale is run by the sheriff or a constable, an HOA
 *  sale by the HOA's attorney or trustee named on the notice.) */
export const sellerShort = (kind?: string, state?: string): string => ({ trustee: 'the trustee', court: state === 'TX' ? 'the sheriff’s or constable’s civil office' : 'the sheriff’s civil office', hoa: state === 'TX' ? 'the HOA’s attorney or trustee named on the notice' : 'the HOA’s foreclosure agent', irs: 'the IRS', taxSale: state === 'CA' ? 'the county tax collector' : state === 'UT' ? 'the county auditor' : state === 'TX' ? 'the sheriff or constable who ran the sale' : 'the Treasurer', lien: 'the treasurer that held the sale' } as Record<string, string>)[kind ?? ''] ?? 'whoever ran the sale';
const redeemAsk = (d: Pick<Deal, 'kind'> & { state?: Deal['state'] }) => { const n = sellerShort(d.kind, d.state); return n[0].toUpperCase() + n.slice(1); };
/** An offer's Closing row marked handled. */
const closingTicked = (d: { id?: string }) => !!d.id && loadPacket(`analyzed:${d.id}`).dates.some((x) => sameEvent(x, 'Closing') && !!x.resolved && (!x.when || x.when <= dayOf(d as { state?: string }, new Date())));
/** A short sale's dated approval notice. */
/** An open lienholder-approval deadline whose date has passed. */
const approvalPassed = (d: { id?: string }) => !!d.id && loadPacket(`analyzed:${d.id}`).dates.some((x) => sameDate(x, 'Lienholder approval deadline') && !!x.when && !x.resolved && x.when < dayOf(d as { state?: string }, new Date()));
/** Nevada's own date and hour (Pacific time), for the SID lien's 10 a.m. payment cutoff wherever the reader is. */
const nvParts = (now: Date) => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now); const g = (t: string) => f.find((x) => x.type === t)?.value ?? ''; return { day: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) }; };
/** The hour a Nevada SID lien's payment day is over: 10 a.m. (NRS 271.560); in Clark, 5 p.m., since the Treasurer offers an
 * unpaid parcel to the first alternate (pay by 2:00 p.m.), then the second (by 5:00 p.m.) (Clark County Treasurer FAQ). */
const nvCutHour = (county?: string) => (county === 'Clark' ? 17 : 10);
/** Nevada's own date and hour (for deadlines set in Nevada time). */
export const nvNow = (now = new Date()) => nvParts(now);
/** It's past the payment day's cutoff in Nevada (10 a.m., or 5 p.m. in Clark). */
export const nvPastCutoff = (now: Date, county?: string) => nvParts(now).hour >= nvCutHour(county);
/** A Nevada SID lien's payment row counted in Nevada days, and overdue from 10 a.m. Nevada time on its date (for summaries). */
export const nvPayDays = <T extends { what: string; when: string; days: number }>(d: { kind?: Deal['kind']; state?: Deal['state']; county?: string }, nd: T | null, now: Date, p?: PacketData): T | null => {
  if (nd && nd.when && d.state === 'NV' && sameEvent(nd, 'Sale day')) return { ...nd, days: Math.round((Date.parse(`${nd.when}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000), nvDay: true };
  if (nd && nd.when && sealedBid(d) && sameDate(nd, SEALED_ROW)) { const days = Math.round((Date.parse(`${nd.when}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000); return { ...nd, days, nvDay: true, sealedPast: days < 0 || (days === 0 && nvParts(now).hour >= 16) }; }
  if (nd && nd.when && d.state === 'NV' && d.kind === 'taxSale' && sameDate(nd, 'SID certificate payoff') && !(p && sidDeadline(p) && nd.when < sidDeadline(p))) return { ...nd, days: Math.round((Date.parse(`${nd.when}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000), nvDay: true };
  if (nd && nd.when && p && d.state === 'NV' && d.kind === 'taxSale' && sameDate(nd, 'SID certificate payoff') && sidDeadline(p) && nd.when < sidDeadline(p)) return { ...nd, when: sidDeadline(p), days: Math.round((Date.parse(`${sidDeadline(p)}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000), sidLegal: true };
  if (nd && nd.when && d.state === 'NV' && !sameDate(nd, 'Payment deadline')) return { ...nd, days: Math.round((Date.parse(`${nd.when}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000), nvDay: true };
  if (!nd || d.state !== 'NV' || !nd.when || !sameDate(nd, 'Payment deadline')) return nd;
  const days = Math.round((Date.parse(`${nd.when}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000);
  if (d.kind !== 'lien') return { ...nd, days, nvDay: true };
  return { ...nd, days, pastCutoff: days === 0 && nvPastCutoff(now, d.county), winnerPast: days === 0 && d.county === 'Clark' && nvPastCutoff(now) && !nvPastCutoff(now, d.county) };
};
/** A won bid's or picked certificate's open Payment deadline row that has passed (its date), else ''. A Nevada SID lien's
 * passes at 10 a.m. Nevada time on its date (NRS 271.560); any other at the end of its date. */
/** A Nevada SID lien's payment date when no date was typed: the day after the sale (NRS 271.560), or in Clark the next
 * business day the Treasurer is open (Monday to Thursday, not a holiday). */
export const nvLienDue = (d: { kind?: Deal['kind']; state?: Deal['state']; county?: string }, p: PacketData): string => {
  if (d.kind !== 'lien' || d.state !== 'NV') return '';
  const sale = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when;
  if (!sale) return '';
  const t = new Date(`${sale}T12:00:00`);
  t.setDate(t.getDate() + 1);
  if (d.county === 'Clark') while (t.getDay() === 0 || t.getDay() >= 5 || nvHoliday(t)) t.setDate(t.getDate() + 1);
  return localDay(t);
};
/** The reader's own open payment reminders (Payment due, Balance due, Pay the trustee …) while the win is unpaid: an "I paid" press ticks them too, as reminders for that same payment. */
export const ownPayRows = (d: Pick<Deal, 'kind' | 'state'>, p: PacketData): { what: string; when: string }[] => p.dates.filter((x) => !x.own && !x.resolved && sameDate(x, 'Payment deadline')).length > 1 ? [] : p.dates.filter((x) => !!x.own && !x.resolved && sameDate(eventFor(d, x.what) || '-', 'Payment deadline')).map((x) => ({ what: x.what, when: x.when }));
/** An IRS sale's Payment deadline row marked paid on a day more than 1 month after the sale (26 U.S.C. 6335(e)). */
export const irsPaidLate = (d: Pick<Deal, 'kind'>, p: PacketData, x: PacketData['dates'][number]): boolean => !x.own && !!x.resolved && !!x.when && sameDate(x, 'Payment deadline') && irsPastMonth(d, irsSaleDay(p), x.when);
/** An IRS sale's payment date more than 1 month after the sale: the law allows no later deferral (26 U.S.C. 6335(e)). */
/** The same day 1 month after `day` (the month's last day when it has no such day: Jan 31 → Feb 28). */
export const plusMonth = (day: string): string => { const [y, m, dd] = day.split('-').map(Number); const last = new Date(y, m + 1, 0).getDate(); return localDay(new Date(y, m, Math.min(dd, last), 12)); };
export const irsPastMonth = (d: Pick<Deal, 'kind'>, sale: string, when: string): boolean => d.kind === 'irs' && !!sale && !!when && when > plusMonth(sale);
/** An IRS sale's open Payment deadline row dated more than 1 month after the Sale day (26 U.S.C. 6335(e)). */
/** An IRS sale's Sale day: the sale's row, else the reader's own row named like it (a packet built by hand). */
const irsSaleDay = (p: PacketData): string => p.dates.find((y) => sameDate(y, 'Sale day') && !!y.when)?.when ?? p.dates.find((y) => !!y.own && !!y.when && sameDate(eventFor({ kind: 'irs', state: 'NV' }, y.what) || '-', 'Sale day'))?.when ?? '';
export const irsPayLater = (d: Pick<Deal, 'kind'>, p: PacketData, x: PacketData['dates'][number]): boolean => !x.own && !x.resolved && !!x.when && sameDate(x, 'Payment deadline') && irsPastMonth(d, irsSaleDay(p), x.when);
/** The last day of an IRS sale's 1-month deferral (26 U.S.C. 6335(e)), from the Sale day ('' when unknown). */
export const irsMonthEnd = (p: PacketData): string => { const s = irsSaleDay(p); return s ? plusMonth(s) : ''; };
/** The caution for an IRS sale's Payment deadline row dated more than 1 month after the sale ('' otherwise). */
export const irsLateNote = (d: Pick<Deal, 'kind'>, p: PacketData, now: Date): string => { const x = p.dates.find((y) => irsPayLater(d, p, y)); const end = irsMonthEnd(p); if (!x || !end) return ''; return end < nvParts(now).day ? ` The IRS allows no more than 1 month after the sale (26 U.S.C. 6335(e)): that was ${prettyDay(end)}, before this row’s date (${prettyDay(x.when)}). If you haven’t paid, contact the IRS sale officer named in the notice today.` : ` Its date is more than 1 month after the sale: an IRS sale can defer part of the price for no more than 1 month (26 U.S.C. 6335(e)), so pay by the notice of sale’s date, and no later than ${prettyDay(end)}.`; };
/** An IRS sale's payment step built from the 1-month day when its Payment deadline row is later ('' otherwise). */
export const irsMonthStep = (d: Pick<Deal, 'kind'>, p: PacketData, now: Date, n: string): string => { const x = p.dates.find((y) => irsPayLater(d, p, y)); const end = irsMonthEnd(p); if (!x || !end) return ''; const today = nvParts(now).day; return end < today ? `Did you pay for ${n}? An IRS sale can defer part of the price for no more than 1 month after the sale (26 U.S.C. 6335(e)): that was ${prettyDay(end)}, before its Payment deadline row’s date (${prettyDay(x.when)}). If you haven’t paid, contact the IRS sale officer named in the notice today. If you paid by then, mark it handled; if you paid later, mark it, then change the row’s date to the day you paid.` : `Pay for ${n} by the date in the IRS notice of sale, and no later than ${end === today ? `today, ${prettyDay(end)}` : prettyDay(end)}, 1 month after the sale: an IRS sale can defer part of the price for no more than 1 month (26 U.S.C. 6335(e)), and its Payment deadline row says ${prettyDay(x.when)}, later than that. Mark it paid once you have.`; };
/** A weekend day or a Nevada legal holiday (NRS 236.015). */
const closedDay = (day: string): boolean => { const t = new Date(`${day}T12:00:00`); return t.getDay() === 0 || t.getDay() === 6 || nvHoliday(t); };
/** A Washoe tax win's payment time when the day after the sale is a weekend or holiday: the next open day, said as likely ('' otherwise). */
export const washoeTaxWhen = (tps: { due: string; lawDue?: string }, past = false): string => tps.lawDue && tps.lawDue !== tps.due ? `5:00 p.m. Nevada time on ${prettyDay(tps.due)}, the first day after the sale the Treasurer’s office ${past ? 'was' : 'is'} likely open*` : '';
/** A lien's Payment deadline row the steps don't take as the deadline: later than the law's day, or (Washoe) a day the office is likely closed. */
export const lienRowUnsure = (d: { kind?: Deal['kind']; state?: Deal['state']; county?: string }, p: PacketData, x: PacketData['dates'][number]): boolean => lienPayLater(d, p, x) || (d.kind === 'lien' && d.state === 'NV' && d.county === 'Washoe' && !x.resolved && !!x.when && sameDate(x, 'Payment deadline') && closedDay(x.when));
/** Washoe's day-after payment day when the office is likely closed: the next open day, before anything is called late (else the day itself). */
export const washoeOpenDay = (d: { county?: string }, day: string): string => { if (d.county !== 'Washoe' || !day || !closedDay(day)) return day; const t = new Date(`${day}T12:00:00`); do t.setDate(t.getDate() + 1); while (closedDay(localDay(t))); return localDay(t); };
/** A Nevada SID lien's open Payment deadline row dated after the law's day (nvLienDue: before 10 a.m. the day after the sale,
 *  in Clark the next day the Treasurer is open; NRS 271.560): not counted, so the law's day and its late warning stay. */
export const lienPayLater = (d: { kind?: Deal['kind']; state?: Deal['state']; county?: string }, p: PacketData, x: PacketData['dates'][number]): boolean => {
  if (d.kind !== 'lien' || d.state !== 'NV' || x.resolved || !x.when || !sameDate(x, 'Payment deadline')) return false;
  const due = nvLienDue(d, p); if (!due || x.when <= due) return false;
  // (Washoe: the day after the sale can be a weekend or holiday; a date the Treasurer gave, up to the next open day, counts.)
  if (d.county === 'Washoe' && closedDay(due)) { const t = new Date(`${due}T12:00:00`); do t.setDate(t.getDate() + 1); while (closedDay(localDay(t))); return x.when > localDay(t); }
  return true;
};
/** A Nevada SID lien with no dated or handled payment row whose worked-out date (nvLienDue) has passed 10 a.m. Nevada
 * time: only likely passed, since a sale that runs into another day moves it, so it's asked about, never stated. */
export const nvLienDueLikelyPassed = (d: { id?: string; kind?: Deal['kind']; state?: Deal['state']; county?: string }, now = new Date(), anyStage = false): string => {
  if (!d.id || d.kind !== 'lien' || d.state !== 'NV' || (!anyStage && savedStageOf(d.id) !== 'contract') || paidAtWin(d)) return '';
  const pk = loadPacket(`analyzed:${d.id}`);
  if (pk.dates.some((x) => sameDate(x, 'Payment deadline') && (x.when || x.resolved) && !lienRowUnsure(d, pk, x))) return '';
  const due0 = nvLienDue(d, pk); const due = washoeOpenDay(d, due0); const nv = nvParts(now);
  return due && (due < nv.day || (due === nv.day && nv.hour >= nvCutHour(d.county))) ? due : '';
};
/** A picked, unpaid Nevada SID lien with no typed payment date whose worked-out date is today, before 10 a.m. Nevada time. */
export const nvLienDueToday = (d: { id?: string; kind?: Deal['kind']; state?: Deal['state']; county?: string }, now = new Date()): boolean => {
  if (!d.id || d.kind !== 'lien' || d.state !== 'NV' || savedStageOf(d.id) !== 'contract' || paidAtWin(d)) return false;
  const pk = loadPacket(`analyzed:${d.id}`);
  if (pk.dates.some((x) => sameDate(x, 'Payment deadline') && (x.when || x.resolved) && !lienRowUnsure(d, pk, x))) return false;
  const nv = nvParts(now);
  return washoeOpenDay(d, nvLienDue(d, pk)) === nv.day && nv.hour < nvCutHour(d.county);
};
/** A picked, unpaid Clark SID lien on its payment day (typed or worked out): 'morning' before 10 a.m. Nevada time (the
 * winner pays), 'afternoon' until 5 p.m. (the winner's time is over, the alternates' isn't; Clark County Treasurer FAQ). */
export const clarkPayDay = (d: { id?: string; kind?: Deal['kind']; state?: Deal['state']; county?: string }, now = new Date()): '' | 'morning' | 'afternoon' => {
  if (!d.id || d.kind !== 'lien' || d.state !== 'NV' || d.county !== 'Clark' || savedStageOf(d.id) !== 'contract' || paidAtWin(d)) return '';
  const pk = loadPacket(`analyzed:${d.id}`); const nv = nvParts(now);
  if (nv.hour >= 17) return '';
  const row = pk.dates.find((x) => sameDate(x, 'Payment deadline') && (x.when || x.resolved) && !lienRowUnsure(d, pk, x));
  if (!(row ? !row.resolved && row.when === nv.day : nvLienDue(d, pk) === nv.day)) return '';
  return nv.hour < 10 ? 'morning' : 'afternoon';
};
export const clarkWinnerPast = (d: { id?: string; kind?: Deal['kind']; state?: Deal['state']; county?: string }, now = new Date()): boolean => clarkPayDay(d, now) === 'afternoon';
const CLARK_TIMES = 'These are the Clark County Treasurer’s times (its FAQ); a city’s own SID sale may differ*.';
/** The Clark payment day's step, the same for a typed or worked-out date (`extra` follows the first sentence). */
const clarkPayText = (n: string, phase: 'morning' | 'afternoon', extra = '') => phase === 'morning'
  ? `Pay for ${n} by 10:00 a.m. Nevada time today if you were the winner*.${extra} Alternates usually don’t pay yet: unless the Treasurer contacts you sooner, if the winner doesn’t pay, the Treasurer offers the parcel to the first alternate (pay by 2:00 p.m.), then the second (by 5:00 p.m.), unless it sets other times. ${CLARK_TIMES}`
  : `Did you pay for ${n}? The winner’s time was 10:00 a.m. Nevada time today*.${extra} Winner: if you paid, mark it handled; if not, the certificate isn’t yours (NRS 271.560): mark the deal passed. Alternate: the Treasurer offers the parcel to the first alternate (pay by 2:00 p.m.), then the second (by 5:00 p.m.), unless it sets other times. If it’s offered to you, pay by your time and mark it handled; mark the deal passed only once your time has passed, or the Treasurer tells you it went to someone else. ${CLARK_TIMES}`;
const CLARK_PASS = 'I didn’t pay, or it went to someone else: mark it passed';
export const paymentPassed = (d: { id?: string; kind?: Deal['kind']; state?: Deal['state']; county?: string }, now = new Date()): string => {
  if (!d.id) return '';
  const nvLien = d.kind === 'lien' && d.state === 'NV';
  const nv = nvParts(now);
  const pk = loadPacket(`analyzed:${d.id}`);
  // (A deal passed after a missed payment records that day's deadline: it counts as passed from then on.)
  const passedNow = stageOf(d as Deal) === 'passed';
  const wo = (w: string) => (d.kind === 'taxSale' ? washoeOpenDay(d, w) : w);
  return pk.dates.find((x) => sameDate(x, 'Payment deadline') && !x.resolved && !!x.when && !(nvLien && lienRowUnsure(d, pk, x)) && (nvLien ? x.when < nv.day || (x.when === nv.day && nv.hour >= nvCutHour(d.county)) : wo(x.when) < (d.state === 'NV' ? nv.day : dayOf(d, now)) || (passedNow && wo(x.when) <= nv.day)))?.when ?? '';
};
/** Won deals passed in the last 30 days with the payment not marked paid: My plan and Home keep the "what you may owe" ask. */
/** The sale was void (an unpaid SID payoff, NRS 361.595(6)): what's owed back is a refund, not a missed payment. */
const voidSale = (d: { id?: string }) => !!d.id && loadPacket(`analyzed:${d.id}`).dates.some((x) => sameDate(x, SID_VOID_ROW));
/** X1c (CLX3-1, TX2-F4): an Arizona tax lien passed after the win with its payment not marked paid: the county treasurer may
 *  resell the lien, sue for the amount bid, or bar the buyer from lien sales for up to a year (A.R.S. 42-18116(B)). */
const azLienUnpaid = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind']; county?: string; passedFrom?: Deal['passedFrom'] }): boolean => d.state === 'AZ' && d.kind === 'lien' && d.passedFrom === 'won' && !paidAtWin(d);
const AZ_LIEN_OWE = 'Ask the county treasurer what happens now: it may resell the lien, sue for the amount bid, or bar you from buying tax liens in any Arizona county for up to a year (A.R.S. 42-18116(B))';
export const owedAfterPass = (now = new Date()): Deal[] => { const cut = new Date(`${nvParts(now).day}T12:00:00Z`); cut.setUTCDate(cut.getUTCDate() - 30); const c = cut.toISOString().slice(0, 10); return loadDeals().filter((d) => !d.practice && stageOf(d) === 'passed' && d.passedFrom === 'won' && wayOf(d) === 'auction' && !sealedBid(d) && !paidAtWin(d) && !voidSale(d) && !!d.passedOn && d.passedOn >= c); };
/** Adds a row on a stage change: fills the first blank, open row of that name (the usual dates' Payment deadline), else
 * appends it, unless a row of that name already has a date or is handled. */
export const withRow = <T extends { when: string; what: string; who: string; resolved?: boolean }>(dates: T[], add: { when: string; what: string; who: string }): T[] => {
  const blank = dates.findIndex((x) => sameDate(x, add.what) && !x.when && !x.resolved);
  if (blank >= 0) return dates.map((x, i) => (i === blank ? { ...x, when: add.when, who: x.who || add.who } : x));
  // (An open row of that name dated later than the missed deadline: the deadline that counted is recorded instead.)
  const later = dates.findIndex((x) => sameDate(x, add.what) && !!x.when && !x.resolved && !!add.when && x.when > add.when);
  if (later >= 0) return dates.map((x, i) => (i === later ? { ...x, when: add.when, who: `${add.who || x.who}; you had typed ${prettyDay(x.when)}` } : x));
  return dates.some((x) => sameDate(x, add.what)) ? dates : [...dates, { ...add } as T];
};
/** A Clark or Washoe win with a typed Payment deadline later than the county's own: the county's steps still run, with
 * this said once. '' otherwise. */
export const countyTermsNote = (d: { state?: Deal['state']; kind?: Deal['kind']; county?: string }, p: PacketData): string => {
  if (d.state !== 'NV' || d.kind !== 'taxSale' || (d.county !== 'Clark' && d.county !== 'Washoe') || treasurerGave(p)) return '';
  const sale = p.dates.find((x) => sameDate(x, 'Sale day') && !!x.when)?.when ?? '';
  const typed = p.dates.find((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved)?.when ?? '';
  if (!sale || !typed) return '';
  const due = d.county === 'Clark' ? sale : (() => { const t = new Date(`${sale}T12:00:00`); t.setDate(t.getDate() + 1); return t.toLocaleDateString('en-CA'); })();
  return typed > washoeOpenDay(d, due) ? ` You typed a later payment date (${prettyDay(typed)}): count on it only if the Treasurer gave it to you in writing (then say so with “The Treasurer gave me this date in writing”, and the steps follow that date). If the sale itself moved, change the Sale day in Key dates instead.` : '';
};
/** What a winner who doesn't pay may lose, by sale (the Passed hint after a missed payment). */
const missOwe = (d: { kind?: Deal['kind']; state?: Deal['state']; county?: string }) => d.state === 'NV' && d.kind === 'taxSale' && d.county === 'Clark' ? '; Clark’s rules say a winner who doesn’t pay loses the $5,000 deposit and is banned from later sales' : d.state === 'NV' && d.kind === 'taxSale' && d.county === 'Washoe' ? '; the Treasurer can keep your $500 deposit*' : d.state === 'NV' && d.kind === 'trustee' ? ' (a winner who doesn’t pay can be held liable for the loss, NRS 107.083)' : d.state === 'NV' && d.kind === 'court' ? ' (a winner who doesn’t pay can be held liable for the loss, NRS 21.160)' : d.kind === 'irs' ? ' (under 26 U.S.C. 6335(e)(3), if a deferred payment isn’t made, the IRS can keep what you paid and resell the property, or sue you for the balance with interest)' : '';
/** Who sells at this kind of sale (who to contact about a missed payment). */
export const sellerName = (kind?: string, state?: string): string => ({ trustee: 'the trustee', court: state === 'NV' ? 'the sheriff’s civil office (or the constable named on the notice)' : state === 'TX' ? 'the sheriff’s or constable’s civil office' : 'the sheriff’s civil office', hoa: state === 'NV' ? 'the person conducting the sale (the HOA’s foreclosure agent)' : state === 'TX' ? 'the HOA’s attorney or trustee named on the notice' : 'the HOA’s foreclosure agent', irs: 'the IRS office named on the notice of sale', taxSale: state === 'CA' ? 'the county tax collector' : state === 'UT' ? 'the county auditor' : state === 'TX' ? 'the sheriff or constable who ran the sale' : 'the Treasurer', lien: state === 'NV' ? 'the city or county treasurer that held the sale' : 'the treasurer that held the sale' } as Record<string, string>)[kind ?? ''] ?? 'the official seller';
/** An open Closing row whose date has passed. */
const closingPassed = (d: { id?: string }) => !!d.id && loadPacket(`analyzed:${d.id}`).dates.some((x) => sameEvent(x, 'Closing') && !!x.when && !x.resolved && x.when < dayOf(d as { state?: string }, new Date()));
const approvedOn = (d: { id?: string }) => (d.id ? loadPacket(`analyzed:${d.id}`).dates.find((x) => sameDate(x, 'Approval notice received') && x.when)?.when ?? '' : '');
/** A certificate-first deal's redemption is over: the deed is in hand, or the period is marked over. */
export const redemptionOver = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }) => !!d.id && (deedInHand(d) || endPassed(d));
/** The redemption is behind you: the deed or the end row ticked, or its end date (typed or worked out) already past. */
export const redemptionPast = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }) => {
  if (!d.id || redeemedDeal(d)) return false;
  if (deedInHand(d) || endedOn(d)) return true;
  // (Ticked early, with its date still ahead: it still runs.)
  const e = redemptionEnd({ ...d, state: d.state ?? 'NV' }, loadPacket(`analyzed:${d.id}`));
  return ticked(loadPacket(`analyzed:${d.id}`), 'Redemption period ends') && !(e && e >= dayOf(d, new Date()));
};
export const redemptionEndedOn = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }) => endedOn(d);
/** A certificate-first deal without its deed yet (and not redeemed): the redemption end, or 'unknown'. Else ''. */
export const beforeDeed = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }) => (d.id && wayOf(d as Deal) !== 'lien' && certificateFirst(d) && !deedInHand(d) && !redeemedDeal(d) ? redemptionEnd({ ...d, state: d.state ?? 'NV' }, loadPacket(`analyzed:${d.id}`)) || 'unknown' : '');
/** Deed-recorded checks still open (the before-remodel check, a challenge or recovery window): moving on skips them. */
export const openDeedChecks = (d: Deal) => { if (!d.id || wayOf(d) === 'lien') return false; const p = loadPacket(`analyzed:${d.id}`); return stageTasks(d, 'closed', p, new Date()).some((t) => !t.done && (t.key === 'before-remodel' || t.key === 'window')); };
/** Moving past "Under contract" or "Won" early: the closing still ahead, or the payment not marked. '' when fine. */
export const earlyMoveNote = (d: Deal, pick: DealStage) => {
  if (d.id && stageOf(d) === 'contract' && pick === 'passed' && wayOf(d) === 'auction' && !sealedBid(d) && !paidAtWin(d)) return `You won this. A winner who doesn’t pay may lose the deposit or be held liable for the loss. Mark it passed only if you didn’t pay or the sale was cancelled, and ask ${sellerName(d.kind, d.state)} and an attorney first.`;
  if (!d.id || stageOf(d) !== 'contract' || !['closed', 'owned'].includes(pick)) return '';
  const p = loadPacket(`analyzed:${d.id}`); const today = dayOf(d, new Date());
  if (wayOf(d) === 'offer') { const c = p.dates.find((x) => sameEvent(x, 'Closing') && !x.resolved); return c && (!c.when || c.when > today) ? `The closing${c.when ? ` (${prettyDay(c.when)})` : ''} isn’t marked done yet. Once it closes, press “It closed” in Your next action, or fix the Closing date in Key dates first.` : ''; }
  if (wayOf(d) === 'lien') return '';
  return p.dates.some((x) => sameDate(x, 'Payment deadline') && !x.resolved) ? 'The payment isn’t marked yet. If you paid, mark it in Your next action or Key dates first, so its next steps stay right.' : '';
};
/** The deal is marked redeemed (someone bought it back). */
/** A won sale someone redeemed (not a lien certificate the owner paid off). */
export const redeemedWin = (d: { id?: string; kind?: Deal['kind'] }) => d.kind !== 'lien' && redeemedDeal(d);
export const redeemedDeal = (d: { id?: string }) => !!d.id && redeemedIn(loadPacket(`analyzed:${d.id}`));
/** A deal that's finished: a sold flip, or a redemption repaid. */
export const finishedDeal = (d: { id?: string }) => !!soldOf(d) || redeemedOf(d);
/** A certificate-first deal whose deed row is ticked in its packet. */
export const deedInHand = (d: { kind: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }) => !!d.id && certificateFirst(d) && ticked(loadPacket(`analyzed:${d.id}`), DEED_AFTER_WAIT);

/** The stage's name for this kind of sale (you make an offer on a listing, but bid at an auction) and plan. */
export function stageLabel(stage: DealStage, d: Pick<Deal, 'kind'> & { plan?: Deal['plan']; state?: Deal['state']; id?: string; stage?: DealStage; county?: string }): string {
  const w = wayOf(d);
  if (stage !== 'passed' && d.stage === stage && sidState(d) === 'void') return 'Void: refund due';
  switch (stage) {
    case 'researching': return 'Researching';
    case 'offer': return w === 'offer' ? 'Preparing an offer' : w === 'lien' && d.state === 'NV' ? 'Preparing for the sale' : 'Preparing to bid';
    case 'contract': return w === 'offer' ? 'Under contract' : w === 'lien' && d.state === 'NV' ? (paidAtWin(d) ? 'Picked: paid, certificate next' : 'Picked: paying') : /* (xs1, E18: a lien certificate isn't recorded) */ w === 'lien' ? (paidAtWin(d) ? 'Won: paid, certificate next' : 'Won: paying for the certificate') : sealedBid(d) && paidAtWin(d) ? 'Won: paid with the sealed bid, recording next' : paidAtWin(d) ? (caCourtAsking(d) ? 'Won: paid, check the notice' : certificateFirst(d) ? 'Won: paid, certificate next' : caWindowWait(d) || 'Won: paid, recording next') : 'Won: paying and recording';
    case 'closed': return redeemingNow(d) && w !== 'lien' ? (/* (calows22, C30-F2) */ redeemedSold(d) ? 'Redeemed: settling the money' : 'Redeemed: collecting the payoff') : w === 'offer' ? 'Closed' : w === 'lien' ? (redeemingNow(d) && (d as { stage?: string }).stage !== 'owned' ? 'Certificate in hand (paid off: collecting)' : 'Certificate in hand') : certificateFirst(d) && !deedInHand(d) ? (d.kind === 'irs' ? 'Certificate of sale received' : 'Certificate of sale recorded') : 'Deed recorded';
    case 'owned': return w === 'lien' ? (redeemingNow(d) && (d as { stage?: string }).stage === 'owned' ? (d.state === 'AZ' ? 'Paid off: collecting from the county treasurer' : 'Paid off: collecting from the Treasurer') : 'Holding the certificate') : d.plan === 'flip' ? (soldOf(d) ? 'Sold' : 'Fixing and selling') : liveIn(d) ? 'Living in one unit' : 'Owned and operating';
    case 'passed': return redeemedOf(d) ? (wayOf(d) === 'lien' ? 'Paid off (repaid)' : redeemedSold(d) ? 'Redeemed (settled)' : 'Redeemed (repaid)') : 'Passed';
  }
}

/** One line on what the stage means, for the stage picker. */
type HintDeal = Pick<Deal, 'kind'> & { plan?: Deal['plan']; state?: Deal['state']; id?: string; county?: string; passedFrom?: Deal['passedFrom']; name?: string };
/** The county's usual deadline in words: 4 p.m. the day before the sale, or, when the office is closed that day, the
 * last day it's open before the sale (our safe reading: the notice gives the real date). */
const usualWords = (q: PacketData, usual: string): string => {
  const s = saleDayIn(q);
  const t = new Date(`${s}T12:00:00`); t.setDate(t.getDate() - 1);
  const raw = s ? t.toLocaleDateString('en-CA') : usual;
  const wd = (w: string) => new Date(`${w}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
  return raw === usual ? `4 p.m. the day before the sale (${wd(usual)}, ${prettyDay(usual)})` : `4 p.m. the day before the sale, but the Treasurer’s office is closed on that ${wd(raw)}, ${prettyDay(raw)}${nvHoliday(new Date(`${raw}T12:00:00`)) ? ', a Nevada holiday' : ''}. It’s open Monday to Thursday, except holidays, so to be safe we use its last open day before the sale: ${wd(usual)}, ${prettyDay(usual)}*`;
};
/** A sealed-bid deadline not yet sent that isn't the usual day before the sale: say so wherever the stage is shown. */
const sealedOff = (d: HintDeal): string => {
  if (!sealedBid(d) || !d.id) return '';
  const sp = loadPacket(`analyzed:${d.id}`);
  const row = sp.dates.find((x) => sameDate(x, SEALED_ROW) && x.when && !x.resolved);
  const usual = sealedDay({ ...sp, dates: sp.dates.filter((x) => !sameDate(x, SEALED_ROW)) });
  return !row || !usual || row.when === usual ? '' : row.when >= saleDayIn(sp) ? ` Your sealed-bid deadline (${prettyDay(row.when)}) is on or after the sale (${prettyDay(saleDayIn(sp))}): bids are due before the sale, usually by ${usualWords(sp, usual)}. Check the notice and fix the date.` : ` Your sealed-bid deadline (${prettyDay(row.when)}) isn’t the usual one. The usual deadline is ${usualWords(sp, usual)}. Keep your date only if the official notice says so.`;
};
export function stageHint(stage: DealStage, d: HintDeal): string {
  return /* (X1p, CC15-1) */ azOwnerHint(d, stageHintBase(stage, d)) + (stage === 'researching' || stage === 'offer' ? sealedOff(d) : '');
}
function stageHintBase(stage: DealStage, d: HintDeal): string {
  const w = wayOf(d);
  // (A sealed bid already sent can't be changed: the hint is about waiting for the sale, not research or a maximum bid.)
  if ((stage === 'researching' || stage === 'offer') && sealedBid(d) && d.id) {
    const sp = loadPacket(`analyzed:${d.id}`);
    if (ticked(sp, SEALED_ROW) && !saleOverFor(d, sp, new Date())) { const on = saleDayIn(sp); return `Your sealed bid and payment are with the Eureka County Treasurer. Wait for the sale${on ? ` (${prettyDay(on)})` : ''}; the Treasurer contacts each winning bidder by phone or mail.`; }
  }
  // (A certificate first: once its deed is in hand, the hint moves on.)
  const deedIn = deedInHand(d);
  switch (stage) {
    case 'researching': return w !== 'offer' && d.id && saleOverFor(d, loadPacket(`analyzed:${d.id}`), new Date()) ? (w === 'lien' && d.state === 'NV' ? 'The sale day has passed: say whether you were picked, in Your next action below.' : 'The sale day has passed: say whether you won, in Your next action below.') : w === 'offer' ? 'Checking whether it fits, before any offer. Check the listing and the seller’s deadlines while you research.' : w === 'lien' ? (d.state === 'NV' ? 'Checking whether it fits, before the sale. Check the sale’s registration and payment deadlines while you research.' : 'Checking whether it fits, before you bid. Check the sale’s registration and payment deadlines while you research.') : d.kind === 'trustee' ? 'Checking whether it fits, before any bid. Confirm the sale date and the trustee’s payment terms while you research.' : sealedBid(d) ? 'Checking whether it fits, before any bid. The sale is sealed-bid: your bid and full payment must reach the Treasurer’s office by the deadline in the notice (usually 4 p.m. the day before the sale; the office is open Monday to Thursday except holidays, so if it’s closed that day the deadline may be earlier*).' : 'Checking whether it fits, before any bid. Check the sale’s registration deadline while you research.';
    case 'offer': return w !== 'offer' && d.id && saleOverFor(d, loadPacket(`analyzed:${d.id}`), new Date()) ? (w === 'lien' && d.state === 'NV' ? 'The sale day has passed: say whether you were picked, in Your next action below.' : 'The sale day has passed: say whether you won, in Your next action below.') : w === 'offer' ? 'It checked out: you’re setting your price, the earnest money and your questions before you offer.' : w === 'lien' && d.state === 'NV' ? 'It checked out: you’re setting the most you’ll put into one certificate and getting the funds ready.' : 'It checked out: you’re setting your maximum bid and getting the funds ready.';
    case 'contract': return w === 'offer' && closingTicked(d) ? 'Closed? Mark it below to start the new-owner tasks.' : w === 'offer' ? (d.kind === 'short' ? (!(approvedOn(d) && approvedOn(d) <= dayOf(d, new Date())) && approvalPassed(d) ? 'The lender’s approval deadline passed with no approval notice: see Your next action.' : !(approvedOn(d) && approvedOn(d) <= dayOf(d, new Date())) && closingPassed(d) ? 'The closing date passed without the lender’s approval: see Your next action.' : approvedOn(d) && approvedOn(d) <= dayOf(d, new Date()) ? `The lender approved the short sale on ${prettyDay(approvedOn(d))}: the contract’s deadlines are running.` : 'The seller accepted your offer. Most deadlines start when the lender approves the short sale: watch for the approval notice, and meet any deadline your addendum sets before then.') : (closingTicked(d) ? 'The closing is marked handled: mark the deal closed to start the new-owner tasks.' : 'The seller accepted your offer. The contract’s deadlines are running.')) : w === 'lien' && d.state === 'NV' ? (paidAtWin(d) ? 'You were picked and paid. Next: the certificate.' : paymentPassed(d) ? 'You were picked, and the payment deadline has passed.' : nvLienDueLikelyPassed(d) ? 'You were picked: answer the payment question next.' : clarkWinnerPast(d) ? 'You were picked: answer the payment question next.' : nvLienDueToday(d) ? 'You were picked: the payment step is next.' : 'You were picked. The payment deadline is running.') : sidState(d) === 'void' ? (d.id && voidByLaw(loadPacket(`analyzed:${d.id}`)) ? 'The SID payoff wasn’t made within 20 days, so the sale is void (NRS 361.595(6)): ask the Treasurer in writing for the rest of what you paid*.' : 'The Treasurer said the sale is void: ask in writing for the rest of what you paid (it may keep up to 10%, NRS 361.595(6))*.') : sidState(d) === 'late' ? 'Paid, but the SID payoff came after the 20-day deadline: confirm with the Treasurer whether the sale stands*.' : paidAtWin(d) ? (sidPending(d) ? (d.id && (() => { const p = loadPacket(`analyzed:${d.id}`); const dl = sidDeadline(p); return !!dl && dl < dayOf(d, new Date()) && p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved); })() ? `You paid the winning bid. The 20 days for the SID certificate payoff ended ${prettyDay(sidDeadline(loadPacket(`analyzed:${d.id}`)))}: settle it with the Treasurer first (the next task).` : (sealedBid(d) ? 'Paid with your sealed bid (paid by card? check that the charge went through).' : 'You paid the winning bid.') + ' Next: the special improvement district (SID) step in the next task; the Treasurer then records the deed (NRS 361.595(7)).' + (d.id && d.state === 'NV' && d.kind === 'taxSale' && loadPacket(`analyzed:${d.id}`).dates.some((x) => !!x.resolved && !x.when && RECORDED_ROWS.some((r) => sameDate(x, r))) ? ' You marked ‘Treasurer’s deed recorded’ without a date: if you have the recorded deed, enter its recording date in Key dates; if not, untick it.' : '')) : certificateFirst(d) ? (d.id && (() => { const p = loadPacket(`analyzed:${d.id}`); const e = redemptionEnd({ ...d, state: d.state ?? 'NV' }, p); return !!e && e < dayOf(d, new Date()); })() ? (ticked(loadPacket(`analyzed:${d.id}`), DEED_AFTER_WAIT) ? 'Paid, no one redeemed, and you have the deed: move it to the next stage (see the next task).' : /* (calows15, T23-F1: the notice-of-sale question still open: the period ended only if the sale is subject to redemption, as Key dates says) */ caCourtAsking(d) && caPickWindow(d) ? `Paid. Check the notice of sale first (the next step, below). If the sale is subject to redemption, ${caWindowEnds(d, caPickWindow(d)!)}: ${/* (calows18, T26-F2) */ ticked(loadPacket(`analyzed:${d.id}`), 'Certificate of sale recorded') ? '' : 'get your certificate of sale from the levying officer if you don’t have it, then '}move it to the next stage.` : caCourtAsking(d) ? `Paid. Check the notice of sale first (the next step, below). If the sale is subject to redemption, the redemption period has ended (see Key dates): ${/* (calows16, CL24-3) */ ticked(loadPacket(`analyzed:${d.id}`), 'Certificate of sale recorded') ? '' : 'get your certificate of sale from the levying officer if you don’t have it, '}find out whether anyone redeemed, then move it to the next stage.` : (ticked(loadPacket(`analyzed:${d.id}`), d.kind === 'irs' ? 'Certificate of sale received' : 'Certificate of sale recorded') ? (/* (calows18, T26-F1) */ caPickBetween(d) ? `Paid. ${cap(caWindowEnds(d, caPickBetween(d)!))} (the next step, below, asks which): move it to the next stage.` : 'Paid, and the redemption period is over: move it to the next stage (see the next task).') : caPickBetween(d) ? `Paid. ${cap(caWindowEnds(d, caPickBetween(d)!))} (the next step, below, asks which): move it to the next stage once you have the certificate of sale.` : 'Paid, and the redemption period is over: move it to the next stage once you have the certificate of sale (see the next task).')) : d.id && RECORDED_ROWS.some((r) => ticked(loadPacket(`analyzed:${d.id}`), r)) ? 'Paid, and the certificate of sale is recorded: the deed comes once the redemption period ends, if no one redeems.' : caCourtAsking(d) ? 'Paid. Next, check the notice of sale: it decides whether you get a deed of sale now, or a certificate of sale and a redemption period first.' : 'Paid. The next task names each step: insure it, then the certificate of sale; the deed comes once the redemption period ends.') : d.id && d.state === 'NV' && d.kind === 'taxSale' && sidPayDue(loadPacket(`analyzed:${d.id}`), new Date()) ? `Pay off what’s owed on the SID certificate by ${prettyDay(sidPayDue(loadPacket(`analyzed:${d.id}`), new Date())!.dl)} first (the next task): the Treasurer issues the deed only once it’s paid (NRS 361.595(6))${deedOnRecord(loadPacket(`analyzed:${d.id}`)) ? ', so if your deed really is recorded, check with the Treasurer that the city, town or county filed its affidavit that it was paid*' : ''}.` : d.id && d.state === 'NV' && d.kind === 'taxSale' && (() => { const p = loadPacket(`analyzed:${d.id}`); const dl = sidDeadline(p); return !!dl && dl < dayOf(d, new Date()) && p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved); })() ? `The 20 days for the SID certificate payoff ended ${prettyDay(sidDeadline(loadPacket(`analyzed:${d.id}`)))}: settle it with the Treasurer first (the next task).` : d.id && d.state === 'NV' && d.kind === 'taxSale' && !deedOnRecord(loadPacket(`analyzed:${d.id}`)) && loadPacket(`analyzed:${d.id}`).dates.some((x) => !!x.resolved && !x.when && RECORDED_ROWS.some((r) => sameDate(x, r))) ? 'You marked ‘Treasurer’s deed recorded’ without a date. If you have the recorded deed, enter its recording date in Key dates; if not, untick it.' : d.id && (d.state === 'NV' && d.kind === 'taxSale' ? deedOnRecord(loadPacket(`analyzed:${d.id}`)) : recordedOn(loadPacket(`analyzed:${d.id}`))) ? 'The deed is recorded: mark it in this stage’s tasks to go on.' : 'Paid. The next task names each step until the deed is recorded.') : /* (X1w, CC22-3, CL22-1, T22-1) */ azCourtRowHint(d) ? azCourtRowHint(d) : paymentPassed(d) ? 'The payment deadline has passed.' : /* (X1o, owner note: a recorded deed or certificate marked before the payment: Your next action is its step, so the line says so) */ recordLeads(d) ? /* (X1p, CL15-4: no worry without a step; the button to press) */ `${recordLeads(d)}: ${recordLeadsPress(d)}.` : unpaidAfterSale(d) ? 'Nothing is marked paid yet: see Your next action about the payment.' : /* (X1s, CC18-4: an Arizona sheriff's sale: the buyer has only the payment deadline; the sheriff gives the certificate and records its duplicate, A.R.S. 12-1624, 12-1626(C), (D)) */ d.state === 'AZ' && d.kind === 'court' ? `The payment deadline is running: 5 working days after the sale${/* (X1u, CL20-1: the day, when the Sale day is in and no Payment deadline is dated) */ ((w) => (w ? ` (${prettyDay(w)}*)` : ''))(azCourtPayWindow(d) || /* (X1v, CC21-2: the same day once entered as the Payment deadline) */ /* (X1w, CL22-1, T22-1: while it runs, whatever day the row has) */ azCourtRunDay(d))}, unless the sheriff agrees in writing to more time (A.R.S. 12-1624). Then wait for the sheriff’s certificate of sale.` : 'Payment and recording deadlines are running.';
    case 'closed': if (d.state === 'NV' && d.kind === 'trustee' && d.id && loadPacket(`analyzed:${d.id}`).dates.some((x) => sameDate(x, 'Challenge window ends') && x.resolved)) return 'The deed is yours and the challenge window is handled. Your next action below names what’s still open.';
      return sidState(d) === 'void' ? (d.id && voidByLaw(loadPacket(`analyzed:${d.id}`)) ? 'The SID payoff wasn’t made within 20 days, so the sale is void (NRS 361.595(6)): ask the Treasurer in writing for the rest of what you paid*.' : 'The Treasurer said the sale is void: ask in writing for the rest of what you paid (it may keep up to 10%, NRS 361.595(6))*.') : sidState(d) === 'late' ? 'The SID payoff came after the 20-day deadline: confirm with the Treasurer whether the sale stands* before any work on it.' : redeemingNow(d) && w === 'lien' ? (d.state === 'AZ' ? 'The owner paid: collect the payoff from the county treasurer, surrendering your certificate of purchase, with a receipt, then mark it finished.' : 'The owner paid: collect the payoff from the Treasurer, with a receipt, then mark it finished.') : redeemingNow(d) ? (/* (calows21, T29-F1; calows22, C30-F2 and CL30-3: short, the step below has the rest) */ redeemedSold(d) ? (d.state === 'CA' ? `It was redeemed after you sold it on ${prettyDay(soldOf(d)!.on)}: no deed will come, and that ends your buyer’s ownership*. Ask your attorney now whose the redemption money is and what you owe your buyer, then settle it with a receipt and mark it finished.` : /* (xs1, E7) */ `It was redeemed after you sold it on ${prettyDay(soldOf(d)!.on)}. Ask your attorney now what that means for your buyer, whose the redemption money is and what you owe your buyer*, then settle it with a receipt and mark it finished.`) : txRedemption(d) ? /* (xs1, E2: a Texas deed came first) */ 'It was redeemed: the former owner gets the property back. Collect your price plus what the law adds, with a receipt, then mark it finished.' : 'It was redeemed: no deed will come. Collect your price plus what the law adds, with a receipt, then mark it finished.') : w === 'offer' ? 'It’s yours: insurance, locks, utilities and repairs come first.' : w === 'lien' ? 'You hold the certificate: track it until it’s paid off.' : deedIn ? `You have the recorded deed: secure and insure it, confirm possession and title insurance, then start the repairs.${/* (X1f, CX5-F4) */ d.kind === 'hoa' && (d.state === 'NV' || d.state === 'CA') ? ` ${fedLine(d)}` : ''}` : /* (calows13, CL21-1: a California court sale whose notice-of-sale question is open: conditional, as at Won; calows14, CL22-2 and T22-F3: short, and sold deals too) */ caCourtAsking(d) ? caCourtOpenLine(d) : certificateFirst(d) && endPassed(d) ? `No one redeemed: get the deed from ${deedWho(d).replace(/^The /, 'the ')} and record it; secure and insure the property and confirm possession before the repairs.${/* (X1f, CX5-F4: the United States' 120 days outlast the owner's 60 or 90) */ d.kind === 'hoa' && (d.state === 'NV' || d.state === 'CA') ? ` ${fedLine(d)}` : ''}` : /* (calows16, B15-e) */ certificateFirst(d) && caPaidOpenLine(d, 'closed') ? caPaidOpenLine(d, 'closed') : certificateFirst(d) && d.id && endedOn(d) ? caEndedLine(d, endedOn(d)) : certificateFirst(d) ? (/* (X1c, CLX3-6: a Utah redemption repays what you record notice of, URCP 69C(e)) */ d.state === 'UT' && d.kind === 'court' ? `A certificate of sale first: insure and maintain it, and record notice with the county recorder of what you pay for taxes, insurance, upkeep and repairs, or a redemption won’t repay it (URCP 69C(e)). Remodeling before the redemption period (${waitWord(d)} after the sale) ends and you have the deed puts that money at risk if someone redeems*.` : `A certificate of sale first: insure and maintain it; remodeling before the redemption period (${waitWord(d)} after the sale) ends and you have the deed puts that money at risk if someone redeems*.`) : (d.state === 'NV' && d.kind === 'trustee' ? /* (X1e, TX4-F2: the federal 120-day note, as for Arizona, Utah and Texas) */ `${(d.id && noDeedDate(d as Deal, loadPacket(`analyzed:${d.id}`), 'closed') ? 'The deed is yours: enter the date it was recorded in Key dates first; the 30-day challenge window is counted from it (NRS 107.080(5)).' : windowEndOf(d) ? `The deed is yours: the challenge window ${windowEndOf(d) < dayOf(d, new Date()) ? 'ended' : 'ends'} ${prettyDay(windowEndOf(d))}${d.id && sale90(loadPacket(`analyzed:${d.id}`)) > windowEndOf(d) && sale90(loadPacket(`analyzed:${d.id}`)) >= dayOf(d, new Date()) ? (windowEndOf(d) < dayOf(d, new Date()) ? `; anyone not properly notified can still sue until ${prettyDay(sale90(loadPacket(`analyzed:${d.id}`)))} (NRS 107.080(6))` : `, or ${prettyDay(sale90(loadPacket(`analyzed:${d.id}`)))} for anyone not properly notified`) : ''}; check possession and title before you remodel.` : workedWindow(d) ? `The deed is yours: the challenge window ${workedWindow(d) < dayOf(d, new Date()) ? 'ended' : 'ends'} ${prettyDay(workedWindow(d))} (worked out from the deed’s recording; confirm it with your title company)${d.id && sale90(loadPacket(`analyzed:${d.id}`)) > workedWindow(d) && sale90(loadPacket(`analyzed:${d.id}`)) >= dayOf(d, new Date()) ? (workedWindow(d) < dayOf(d, new Date()) ? `; anyone not properly notified can still sue until ${prettyDay(sale90(loadPacket(`analyzed:${d.id}`)))} (NRS 107.080(6))` : `, or ${prettyDay(sale90(loadPacket(`analyzed:${d.id}`)))} for anyone not properly notified`) : ''}; check possession and title before you remodel.` : 'The deed is yours: put the challenge window’s end (30 days after the deed is recorded, or up to 90 days after the sale for anyone not properly notified) on its calendar, and check possession and title before you remodel.')} ${fedLine(d)}` : d.state === 'NV' && d.kind === 'taxSale' && d.id && (() => { const t = sidPaidAffidavit(d as Deal, loadPacket(`analyzed:${d.id}`), new Date(), 'this property'); return !!t && !t.done; })() ? 'Paid on time: the Treasurer can’t issue the deed until the city, town or county files its affidavit that you paid the SID certificate (NRS 361.595(6)), so confirm it was sent. If you already have the recorded deed, ask the Treasurer in writing whether the affidavit was filed*.' : d.state === 'NV' && d.kind === 'taxSale' && d.id && sidPayDue(loadPacket(`analyzed:${d.id}`), new Date()) ? `You marked the deed recorded, but the Treasurer can’t issue a deed until what’s owed on the SID certificate is paid and the city, town or county files its affidavit (NRS 361.595(6)): pay it by ${prettyDay(sidPayDue(loadPacket(`analyzed:${d.id}`), new Date())!.dl)}. If you don’t have the recorded deed yet, move it back one stage, to Won; if you do, ask the Treasurer in writing whether the SID payoff is recorded as paid*.` : d.state === 'NV' && d.kind === 'taxSale' && d.id && (() => { const p = loadPacket(`analyzed:${d.id}`); const dl = sidDeadline(p); return !!dl && dl < dayOf(d, new Date()) && p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved); })() ? 'The SID certificate payoff is still open after its 20 days: answer the next task (did you pay it?) before anything else.' : d.state === 'NV' && d.kind === 'taxSale' ? `${sidUnasked(d) ? `${(() => { const f = loadPacket(`analyzed:${d.id}`).dates.find((x) => !!x.resolved && !!x.when && x.when > dayOf(d, new Date()) && RECORDED_ROWS.some((r) => sameDate(x, r))); const u = loadPacket(`analyzed:${d.id}`).dates.some((x) => !!x.resolved && !x.when && RECORDED_ROWS.some((r) => sameDate(x, r))); return f ? `You marked the deed recorded on ${prettyDay(f.when)}, a date that hasn’t come yet: check the date in Key dates.` : u ? 'Enter the recording date from the deed on its ‘Treasurer’s deed recorded’ row in Key dates.' : 'Tick ‘Treasurer’s deed recorded’ in Key dates once you have the recorded deed.'; })()} The Treasurer issues it only if no SID affidavit was filed or the SID amount was paid (NRS 361.595(6)): get that in writing from the Treasurer for your title company*. Then check` : 'The deed is yours: check'} the 2-year recovery-suit window, possession and title before you remodel.${sidUnasked(d) ? ` If the Treasurer had an SID affidavit for the parcel, its payoff ${sidDeadline(loadPacket(`analyzed:${d.id}`)) < dayOf(d, new Date()) ? 'was' : 'is'} due by ${prettyDay(sidDeadline(loadPacket(`analyzed:${d.id}`)))} (NRS 361.595(6)): ${sidDeadline(loadPacket(`analyzed:${d.id}`)) < dayOf(d, new Date()) ? 'see Your next action for whether it was paid in time' : d.id && loadPacket(`analyzed:${d.id}`).dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when) ? 'pay it by then' : 'ask the Treasurer if you haven’t'}.` : ''}` : /* (calows14, T22-F1: no redemption after a completed California trustee's or tax sale, or a court sale settled as none) */ /* (xs1, E10) */ d.state === 'TX' && d.kind === 'trustee' && d.id && ((e) => !!e && e >= dayOf(d, new Date()))(txRescissionEnd(d, loadPacket(`analyzed:${d.id}`))) ? `The deed is yours, but the lender or trustee can rescind the sale until ${prettyDay(txRescissionEnd(d, loadPacket(`analyzed:${d.id}`)))}, if it’s a home of 1 to 4 units, a condo or a co-op unit (Property Code 51.016): hold off on repairs and new contracts until then.` : (d.state === 'CA' && (d.kind === 'trustee' || d.kind === 'taxSale' || (d.kind === 'court' && !caRedemption(d)))) || /* (xs1, E5) */ noOwnerRedemption(d) ? `The deed is yours: check possession and title before you remodel.${noOwnerRedemption(d) ? /* (X1c, CX3-F6; X1e, TX4-F2: California trustee sales too) */ ` ${fedLine(d)}` : ''}` : 'The deed is yours: check redemption, possession and title before you remodel.');
    case 'owned': if (d.state === 'NV' && d.kind === 'trustee' && d.plan !== 'flip' && d.id && !soldOf(d) && !loadPacket(`analyzed:${d.id}`).dates.some((x) => sameDate(x, 'Challenge window ends') && x.resolved)) return `Bought at a trustee’s sale: the challenge window comes first (30 days after the deed is recorded, NRS 107.080(5), or 90 days after the sale for anyone not properly notified, NRS 107.080(6)), then ${liveIn(d) ? 'settle in and track your costs' : 'record real rent and costs each month'}.`;
      return beforeDeed(d) ? (/* (calows13, CL21-1: the notice-of-sale question still open on a California court sale; calows14, CL22-2 and T22-F3) */ caCourtAsking(d) ? caCourtOpenLine(d) : /* (X1b, TX1-F3) */ soldWaitLine(d) ? soldWaitLine(d) : endPassed(d) ? `No one redeemed: get the deed from ${deedWho(d).replace(/^The /, 'the ')} and record it${/* (calows16, B15-d: a sold deal has no owner tasks) */ d.state === 'CA' && soldOf(d) ? ', then ask your attorney whether your buyer needs anything more from you*' : '; the owner tasks start here once you have it'}.` : /* (calows16, B15-e) */ caPaidOpenLine(d, 'owned') ? caPaidOpenLine(d, 'owned') : /* (calows17, T25-F1) */ caSoldAnsweredLine(d) ? caSoldAnsweredLine(d) : beforeDeed(d) !== 'unknown' && beforeDeed(d) < dayOf(d, new Date()) ? caEndedLine(d, beforeDeed(d)) : `You hold a certificate of sale, not the deed${beforeDeed(d) !== 'unknown' ? `: the redemption period ${/* (X1t, CC19-3, Utah owner note: an Arizona or Utah court sale's closed last day, as the certificate note and the step say it) */ azutOwnedRunsUntil(d) ? `runs until ${azutOwnedRunsUntil(d)}` : `ends ${prettyDay(beforeDeed(d))}`}` : ''}. ${/* (calows14, C22-F1: a California redemption repays reasonable repairs and upkeep, CCP 729.060(b)(2); remodeling is what's at risk; xs1, E1: a Utah one repays repairs with notice recorded, URCP 69C(e)) */ (d.state === 'CA' || d.state === 'UT') && (d.kind === 'court' || d.kind === 'hoa') ? 'Remodeling or a sale before the deed puts' : 'Repairs or a sale before the deed put'} that money at risk if someone redeems.*`) : /* (calows17, CL25-3) */ caSoldAnsweredLine(d) ? caSoldAnsweredLine(d) : sidState(d) === 'void' ? (d.id && voidByLaw(loadPacket(`analyzed:${d.id}`)) ? 'The SID payoff wasn’t made within 20 days, so the sale is void (NRS 361.595(6)): ask the Treasurer in writing for the rest of what you paid*.' : 'The Treasurer said the sale is void: ask in writing for the rest of what you paid (it may keep up to 10%, NRS 361.595(6))*.') : sidState(d) === 'late' ? 'The SID payoff came after the 20-day deadline: confirm with the Treasurer whether the sale stands* before any work on it.' : w === 'lien' && redeemingNow(d) ? (d.state === 'AZ' ? 'The owner paid: collect the payoff from the county treasurer, surrendering your certificate of purchase, with a receipt, then mark it finished.' : 'The owner paid: collect the payoff from the Treasurer, with a receipt, then mark it finished.') : w === 'lien' ? 'Tracking payoffs, interest and what to do with unpaid liens.' : d.state === 'NV' && d.kind === 'taxSale' && d.id && !soldOf(d) && !liveIn(d) ? (() => { const pk = loadPacket(`analyzed:${d.id}`); const tail = ' Also check the 2-year recovery-suit window (NRS 361.600) and title before you remodel.'; const sidOpen = sidUnasked(d) || !!sidPayDue(pk, new Date()) || (() => { const t = sidPaidAffidavit(d as Deal, pk, new Date(), 'this property'); return !!t && !t.done; })(); if (d.id && (() => { const p = loadPacket(`analyzed:${d.id}`); const dl = sidDeadline(p); return !!dl && dl < dayOf(d, new Date()) && p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !!x.when && !x.resolved); })()) return 'The SID certificate payoff is still open after its 20 days: answer the next task (did you pay it?) before anything else.'; if (sidOpen) return 'Bought at the county tax sale: first settle the special improvement district (SID) question in the next step below.' + tail; if (pk.dates.some((x) => sameDate(x, 'Recovery-suit window ends') && x.resolved)) return d.plan === 'flip' ? 'Fixing it up and selling it: tracking repair and holding costs against your budget.' : 'Renting or holding it: recording real rent and costs each month.'; return `Bought at the county tax sale: check the 2-year recovery-suit window (NRS 361.600) and title before you remodel, then ${d.plan === 'flip' ? 'fix it up and track repair and holding costs against your budget' : 'record real rent and costs each month'}.`; })() : liveIn(d) ? 'Living in one unit: recording the other units’ rent and what the building really costs each month.' : d.plan === 'flip' ? (soldOf(d) ? /* (X1b, TX1-F4: a Texas tax or HOA sale's redemption after the sale) */ soldWaitLine(d) || `Sold on ${prettyDay(soldOf(d)!.on)} for $${Math.round(soldOf(d)!.price).toLocaleString('en-US')}: ${d.id && /Rough profit/.test(flipSaleLine({ ...(d as Deal), plan: 'flip' }) ?? '') ? 'the sale notice under “After you buy” shows a rough profit against the one you planned' : `in Analyze, under Fix and flip, enter the resale value and costs, then the price you paid in “Check ${wayOf(d) === 'offer' ? 'an offer' : 'a bid'}”, to see your rough profit`}. Then find your next property.` : (d.state === 'NV' && d.kind === 'trustee' && d.id && !soldOf(d) && !loadPacket(`analyzed:${d.id}`).dates.some((x) => sameDate(x, 'Challenge window ends') && x.resolved) ? 'Bought at a trustee’s sale: the challenge window comes first (30 days after the deed is recorded, NRS 107.080(5), or 90 days after the sale for anyone not properly notified, NRS 107.080(6)), then fix it up and track costs against your budget.' : 'Fixing it up and selling it: tracking repair and holding costs against your budget.')) : 'Renting or holding it: recording real rent and costs each month.';
    case 'passed': return d.id && loadPacket(`analyzed:${d.id}`).dates.some((x) => sameDate(x, SID_VOID_ROW)) ? 'The sale was void: keep the Treasurer’s refund receipt with your records. Find your next property when you’re ready.' : redeemedOf(d) ? (wayOf(d) === 'lien' ? (d.state === 'AZ' ? 'The owner paid off the lien and the county treasurer repaid you (A.R.S. 42-18155). A fine result: find your next lien sale.' : 'The owner paid off the lien and the Treasurer repaid you (NRS 271.595(2)). A fine result: find your next lien sale.') : (/* (calows22, C30-F2: a sold California deal's money may have gone to the buyer) */ redeemedSold(d) ? 'It was redeemed after you sold it, and the redemption money is settled. Keep the receipt and your attorney’s advice with its records, then find your next property.' : 'It was redeemed and you were repaid your price plus what the law adds. A fine result: find your next property.')) : wayOf(d) === 'lien' && d.state === 'NV' ? 'Passed. Find your next lien sale when you’re ready.' : /* (X1c, CLX3-1, TX2-F4) */ azLienUnpaid(d) ? `${paymentPassed(d) ? `You didn’t pay by the deadline (${prettyDay(paymentPassed(d))})` : 'You passed after winning, and the payment isn’t marked paid'}. ${AZ_LIEN_OWE}. Find your next lien sale when you’re ready.` : paymentPassed(d) && d.passedFrom === 'won' && !sealedBid(d) && wayOf(d) !== 'offer' ? (wayOf(d) === 'lien' ? `Passed. Find your next lien sale when you’re ready. If you were picked but didn’t pay by the deadline, the certificate isn’t yours${d.state === 'NV' ? ' (NRS 271.560)' : ''}.` : `${/* (X1x, CL23-4: an Arizona sheriff's sale whose row wasn't the count: both days, as its step named them) */ azPassedDays(d) || `You didn’t pay by the deadline (${prettyDay(paymentPassed(d))}).`} Ask ${sellerName(d.kind, d.state)} and an attorney what you may owe${missOwe(d)}. Find your next property when you’re ready.`) : d.passedFrom === 'won' && wayOf(d) === 'auction' && !sealedBid(d) ? (paidAtWin(d) ? `Passed after winning and paying. If the sale was cancelled, ask ${sellerName(d.kind, d.state)} about your refund.` : `You passed after winning, and the payment isn’t marked paid. Ask ${sellerName(d.kind, d.state)} and an attorney what you may owe${missOwe(d)}. Find your next property when you’re ready.`) : /* (X1m, CL12-2: a purchase undone after it reached its closing, as the settlement step and the download say it: not
     "completed", and no refund assumed) */ wayOf(d) === 'offer' && d.id && purchaseUndone(loadPacket(`analyzed:${d.id}`)) ? (/* (X1n, CL13-2: once its papers are marked kept, the note says so instead of asking again) */ ticked(loadPacket(`analyzed:${d.id}`), RESCIND_SETTLED_ROW) ? 'Passed: the purchase was undone after it reached its closing, and you noted that you kept the papers that settled it. Find your next property when you’re ready.' : 'Passed: the purchase was undone after it reached its closing. Keep the papers that settled it with its records. Find your next property when you’re ready.') : d.passedFrom === 'owned' && wayOf(d) !== 'lien' ? `Passed after the purchase was completed. If the sale was rescinded or set aside, ask ${wayOf(d) === 'offer' ? 'your title company' : sellerName(d.kind, d.state)} and an attorney about your refund and what comes next. Find your next property when you’re ready.` : sealedBid(d) && d.passedFrom === 'won' ? 'Passed after winning. If the sale was cancelled, ask the Eureka County Treasurer about your refund.' : sealedBid(d) ? 'Passed. If you sent a sealed bid that didn’t win, the county returns the enclosed payment by certified mail; if it doesn’t arrive, ask the Eureka County Treasurer.' : wayOf(d) === 'auction' ? 'You didn’t win this one, or chose not to bid. Either is a fine result when the evidence says no: find your next property.' : 'You walked away. A good result when the evidence says no.';
  }
}

/** The roadmap steps (roadmap.ts) that belong to each stage, so the roadmap's next step follows the deal's stage. */
export const STAGE_STEPS: Record<DealStage, string[]> = {
  researching: ['find', 'evidence', 'quotes', 'a-find', 'a-research', 'a-value', 'a-insure', 'c-sale', 'c-research', 'c-budget'],
  offer: ['offer', 'a-max', 'a-bid', 'c-bid'],
  contract: ['deposit', 'inspect', 'appraise', 'title', 'loan-approval', 'bind-insurance', 'walkthrough', 'close', 'a-pay', 'a-possess'],
  closed: ['first-week', 'a-before-remodel', 'repairs', 'rent', 'c-own', 'c-hold'],
  owned: ['operate', 'review', 'exit-refi', 'exit-sell', 'exit-1031', 'c-decide'],
  passed: [],
};

/** The stage a roadmap step belongs to, if it's one of a property's steps. */
export const stageOfStep = (id: string): DealStage | undefined => DEAL_STAGES.find((st) => STAGE_STEPS[st].includes(id));

/** The stage a deal saved before stages existed is most likely at, from what's already recorded for it. */
export function inferStage(d: Deal, p: PacketData = loadPacket(`analyzed:${d.id}`), log: EvidenceLog = loadLog(`analyzed:${d.id}`), owned: Record<string, Owned> = loadOwned()): DealStage {
  const o = owned[d.id];
  if (o) return o.months.length ? 'owned' : 'closed';
  if (log.gate === 'pass') return 'passed';
  // An accepted offer on its calendar: the contract is signed. Without one, it's still a candidate.
  if (wayOf(d) === 'offer' && p.dates.some((x) => x.when && /accepted|contract signed|effective date/i.test(x.what))) return 'contract';
  return 'researching';
}

/** The deal's stage: the one the buyer chose, or the most likely one for a deal saved before stages existed. */
export const stageOf = (d: Deal): DealStage => d.stage ?? inferStage(d);

/** A saved deal's stage by id (inferred for older deals, as everywhere else), or '' when there's no such deal. */
export const savedStageOf = (id?: string): DealStage | '' => { const d = id ? loadDeals().find((x) => x.id === id) : undefined; return d ? stageOf(d) : ''; };

/** Change a saved deal's stage. Kept with the deal, so Analyze, the deal packet and My plan all agree. */
export function setDealStage(id: string, stage: DealStage) {
  if (!isDealStage(stage)) return;
  const all = loadDeals();
  const was = all.find((d) => d.id === id);
  if (!was) return;
  // A home bought to live in keeps that answer from now on (so a later Decide change doesn't turn it into a rental).
  // (Passed after the win, or after it was bought: said differently from a lost bid.)
  const passedFrom = stage !== 'passed' ? undefined : stageOf(was) === 'contract' ? 'won' as const : stageOf(was) === 'closed' || stageOf(was) === 'owned' ? 'owned' as const : stageOf(was) === 'passed' ? was.passedFrom : undefined;
  saveDeals(all.map((d) => (d.id === id ? { ...(({ passedFrom: _pf, passedOn: _po, ...rest }) => rest)(d), ...(passedFrom ? { passedFrom, passedOn: stageOf(was) === 'passed' && was.passedOn ? was.passedOn : was.state === 'NV' ? nvParts(new Date()).day : dayOf(d, new Date()) } : {}), stage, ...((stage === 'closed' || stage === 'owned') && !d.home && d.plan === 'rent' && wayOf(d) === 'offer' && decideAnswered() ? { home: liveIn(d) ? 'live' as const : 'rent' as const, homeFrom: 'plan' as const } : {}) } : d)));
  // Moved back off a repaid finish (from any page): the payoff isn't collected after all.
  if (stage !== 'passed') {
    const k = `analyzed:${id}`;
    const pk = loadPacket(k);
    if (pk.dates.some((x) => sameDate(x, REDEEMED_ROW) && x.resolved)) savePacket(k, { ...pk, dates: pk.dates.map((x) => (sameDate(x, REDEEMED_ROW) ? { ...x, resolved: false } : x)) });
  }
  // A win or pick (not sealed bid) from Researching or Offer: a tick on the sale's payment deadline made before the win isn't a payment yet.
  if (!sealedBid(was) && (wayOf(was) === 'auction' || wayOf(was) === 'lien') && (stageOf(was) === 'researching' || stageOf(was) === 'offer') && stage === 'contract') {
    const k = `analyzed:${id}`;
    const pk = loadPacket(k);
    if (pk.dates.some((x) => !x.own && x.resolved && sameDate(x, 'Payment deadline'))) savePacket(k, { ...pk, dates: pk.dates.map((x) => (!x.own && x.resolved && sameDate(x, 'Payment deadline') ? { ...x, resolved: false } : x)) });
  }
  // A sealed-bid sale won (by any button or the stage list): the full payment went in with the bid, so it's paid.
  if (sealedBid(was) && (stageOf(was) === 'researching' || stageOf(was) === 'offer') && (stage === 'contract' || stage === 'closed' || stage === 'owned')) {
    const k = `analyzed:${id}`;
    const pk = loadPacket(k);
    // (Only the sealed-bid row: Eureka has no separate payment deadline. One carried over from another county is
    // settled too, undated ones dropped, so it isn't a reminder.)
    const rows = pk.dates.filter((x) => !(sameDate(x, 'Payment deadline') && !x.when)).map((x) => (sameDate(x, SEALED_ROW) ? { ...x, resolved: true, when: x.when || sealedDay(pk), who: x.who || 'You' } : sameDate(x, 'Payment deadline') ? { ...x, resolved: true } : x));
    const dates = rows.some((x) => sameDate(x, SEALED_ROW)) ? rows : [...rows, { what: SEALED_ROW, when: sealedDay(pk), who: 'You', resolved: true }];
    if (JSON.stringify(dates) !== JSON.stringify(pk.dates)) savePacket(k, { ...pk, dates });
  }
  try {
    // The deal open in Analyze is kept separately: change its copy too, so it doesn't write the old stage back.
    const cur = JSON.parse(localStorage.getItem(CURRENT_KEY) ?? 'null') as Deal | null;
    if (cur && cur.id === id) { const st = loadDeals().find((x) => x.id === id); localStorage.setItem(CURRENT_KEY, JSON.stringify({ ...cur, stage, ...(st?.home ? { home: st.home, homeFrom: st.homeFrom } : {}) })); }
  } catch {
    /* storage unavailable */
  }
  progressChanged();
}

export interface Support {
  label: string;
  href: string;
}

/** A long task (a question with its rules) as a short heading and the text under it: split after the first sentence that names the property. Short tasks stay whole.
 *  calows22, CL30-1: for a California deal (`state` 'CA'), never inside a "Civ. Code", "Gov. Code" or "Code Civ. Proc."
 *  citation or after "Jr.", and the text under the heading keeps its closing period. Other states keep their split. */
export function taskHeadParts(label: string, name?: string, state?: string, headSplit = false, maxWords = CA_HEAD_WORDS): [string, string] {
  if (label.length <= 120) return [label, ''];
  const at = name ? label.indexOf(name) : -1;
  const from = at >= 0 ? at + name!.length : 0;
  const ca = state === 'CA';
  const m = (ca ? /(?<![ap]\.m|U\.S\.C|U\.S|\bNo|\bCiv|\bGov|\bProc|\bJr)[.?] (?![0-9(])/ : /(?<![ap]\.m|U\.S\.C|U\.S|\bNo)[.?] (?![0-9(])/).exec(label.slice(from));
  const head = m ? label.slice(0, from + m.index + 1) : label;
  // (calows23, CL31-1: a California heading of more than CA_HEAD_WORDS words splits at its first ": " after the name that
  //  is outside a parenthesis or quotation marks, when that's earlier: the lead clause, then the rest as its own sentence.)
  // (X1c, CLX3-4: and the long cross-state steps in every state, PlanTask.headSplit.)
  // (X1r, CL17-4: guided Learn passes a lower maxWords, LEARN_HEAD_WORDS, so its heading is a few lines at 360: the same rule, split shorter.)
  if ((ca || headSplit || maxWords < CA_HEAD_WORDS) && words(head) > maxWords) {
    let depth = 0;
    for (let i = 0; i < head.length - 1; i++) {
      const c = label[i];
      if (c === '(' || c === '“') depth++;
      else if ((c === ')' || c === '”') && depth > 0) depth--;
      else if (c === ':' && label[i + 1] === ' ' && depth === 0 && i >= from) return [label.slice(0, i), cap(label.slice(i + 2)).replace(/([^.?!])$/, '$1.')];
    }
  }
  if (!m) return [label, ''];
  const rest = label.slice(from + m.index + 2);
  return [head, ca ? rest.replace(/([^.?!])$/, '$1.') : rest];
}
/** calows23, CL31-1: the most words a California heading (Home's Continue button, My plan's heading) keeps before
 *  taskHeadParts looks for an earlier ": " to split at. 30 words is the longest heading earlier rounds read as clear (the
 *  HOA sold step's head before batch 22, cut at its citation), about 7 lines on the Continue button at a 360px screen. */
const CA_HEAD_WORDS = 30;
/** X1r (CL17-4): guided Learn's heading under “Your next step”: past this many words it splits at its first ": " outside a
 *  parenthesis (taskHeadParts' own rule), so it's about 3 lines at a 360px screen; the rest is the paragraph under it. */
export const LEARN_HEAD_WORDS = 16;
const words = (t: string): number => t.trim().split(/\s+/).length;
/** X1k (CL10-10): a long decision step (California's TDS, Arizona's affidavit near closing) read as short paragraphs on the
 *  page: split before the sentences that start a new part (the days, "hasn't come", the closing, the answers, "Also …"). The
 *  text itself is unchanged (the download and the engine keep one string); a step under 90 words stays one paragraph. */
/* (X1l, T11-3: "Also:" too; T11-4, CL11-3: the California REO exemption, Arizona's moved-day reason and closed-deal law, and
 *  the attorney follow-up's parts, so no paragraph runs much past 80 words) */
/* (X1s, CL18-5: the Arizona owner's-period step splits too: what to ask ("After that day, ask the sheriff"), the rents
 *  exception ("If the owner or a creditor demanded in writing"), and what to mark ("If no one redeemed and no creditor still can").) */
const PARA_AT = /(?<=[.?!*”)])\s+(?=(?:If it came after you signed|If it isn’t exempt, and it came|Handed to you:|Not really here yet\?|Closing is |Cancel in writing, to be safe|Going ahead: mark it handled|If you’re going ahead, mark it handled|Also[ :]|Its seller may not have to give one|[A-Z][a-z]{2} \d{1,2}, \d{4} \(the 5th day after|If they say you still can|Now that |The law gives you 5 days|Your attorney can tell you|If the purchase went ahead after all|Closing \(|The affidavit of disclosure hasn’t come yet|The Transfer Disclosure Statement hasn’t come yet|You can cancel within 5 days|A seller the law covers must give it|The time to cancel starts only once|If it comes, press|After that day, ask the sheriff|If the owner or a creditor demanded in writing|If no one redeemed and no creditor still can))/;
/* (X1m, CL12-7: the attorney follow-up's "It went ahead after all" sentence, the only words on its second button, is its own
 *  paragraph whatever the length, so Home's and My plan's shorter body under the heading gets it too, as the packet does) */
const WENT_AHEAD_AT = /(?<=[.?!*”)])\s+(?=If the purchase went ahead after all, press “It went ahead after all”)/;
/* (X1u, CL20-4: Utah's court steps split as Arizona's: what to ask, the rents exception, what to mark) */
const UT_PARA_AT = /(?<=[.?!*”)])\s+(?=(?:After that day, ask the sheriff|If someone served you a written request for an accounting|If no one redeemed, mark it handled))/;
/** X1u (CL20-4): the “You’ll have” of an Arizona or Utah court sale's “Wait out” step as short paragraphs, at its sentences:
 *  the items, the rents statement or accounting (Utah's: one sentence became two, X1u), the later lien creditors, and what to mark. Every word is kept; anything
 *  else (or a short one) stays one paragraph. */
const PRODUCES_AT = /(?<=[.)])\s+(?=(?:If the owner or a creditor asks you in writing|If you don’t give it within a month after the demand|After the owner’s period, each later lien creditor|If someone serves you a written request for an accounting|If you don’t serve it within 30 days after the request|Remodeling before the redemption period ends puts that money at risk|(?<!Remodeling before the redemption period ends puts that money at risk if someone redeems\.\s+)Once it has passed, mark “Redemption period ends” handled))/;
export const producesParas = (t: string, state?: string): string[] => ((state === 'AZ' || state === 'UT') && words(t) > 80 ? t.split(PRODUCES_AT).filter((x) => !!x.trim()) : [t]);
/* (X1v, CL21-1: the Arizona sheriff's-sale pay step, whatever its length: pay by the day and the rule / how the day was
 *  counted and "confirm with the sheriff" / what to enter in Key dates. Every word is kept.) */
const AZ_PAY_AT = /(?<=[.?!*”)])\s+(?=(?:Counting the days after the sale on [A-Z][a-z]{2} \d{1,2}, \d{4}, and skipping|Enter [A-Z][a-z]{2} \d{1,2}, \d{4}, or a later day the sheriff agreed to in writing))/;
/* (X1x, CC23-3, T23-1: also before "If the sheriff didn’t agree to it in writing" and the own-reminder sentence.)
 *  (X1w, CL22-3: the late Arizona sheriff's-sale step, whatever its length: the day and the rule / what to do if you haven't
 *  paid / the sheriff's later day (or, for a row the count may still extend, what to do if the sheriff says it's too late).
 *  Only a step that names the 5th working day after the sale; every word is kept.) */
const AZ_LATE_AT = /(?<=[.?!*”)])\s+(?=(?:If you haven’t paid, (?:contact|ask) the sheriff’s civil office|If the sheriff agreed in writing to a later deadline|If the sheriff says the time has passed|If the sheriff didn’t agree to it in writing|You typed a later payment date on your own “))/;
export const stepParas = (t: string, state?: string): string[] => state === 'AZ' && AZ_PAY_AT.test(t) ? t.split(AZ_PAY_AT).filter((x) => !!x.trim()) : state === 'AZ' && /* (X1x: “The 5th working day…” too) */ /the 5th working day after the sale/i.test(t) && AZ_LATE_AT.test(t) ? t.split(AZ_LATE_AT).filter((x) => !!x.trim()) : state === 'UT' ? (words(t) <= /* (X1u, CL20-4: from 61 words, so Home's and My plan's body under the heading splits too) */ 60 ? [t] : t.split(UT_PARA_AT).filter((x) => !!x.trim())) : (/* (only the Arizona and California steps this batch changed) */ (state !== 'AZ' && state !== 'CA') ? [t] : /* (X1l, CL11-3: from 81 words, so Home's and My plan's body under the heading isn't one block either) */ words(t) <= 80 ? (WENT_AHEAD_AT.test(t) ? t.split(WENT_AHEAD_AT).filter((x) => !!x.trim()) : [t]) : t.split(PARA_AT).filter((x) => !!x.trim()));


/** X1x (CL23-2): whether a "See all tasks" item is the one Your next action is working on: the leading task itself, or the
 *  open pay task while the leading step is its Payment deadline row's date step (at any distance), so the → and "(next)"
 *  stay on it as the deadline nears. */
export const listIsNext = (t: PlanTask, lead: PlanTask): boolean => t.key === lead.key || (lead.key === 'date' && t.key === 'ev-terms' && !t.done && !!lead.tick && sameDate(lead.tick.row, 'Payment deadline'));

export interface PlanTask {
  key: string;
  /** What to do, naming the property: "Verify the rent for 123 Main St". */
  label: string;
  /** What you'll have when it's done. */
  produces: string;
  /** Where the work happens. */
  href: string;
  /** X1w (T22-3): the stage list's words for this task while another step leads (a passed Payment deadline's date step asks
   *  "Did you pay…?"; the list says the same). The task's own label stays what it says when it leads. */
  listLabel?: string;
  /** Opens the deal in Analyze (the link alone opens whatever deal Analyze last had). */
  openDeal?: boolean;
  /** Continue changes the deal's stage (the decision behind it is already recorded). */
  setStage?: DealStage;
  /** A second button for the event that moves the deal on: "The seller accepted: mark it under contract". */
  advance?: { stage: DealStage; label: string; /** Rows this answer also marks handled (the deed recorded): dated today if blank, added if missing. */ ticks?: string[]; tickWho?: string; /** The date for a blank or added row in place of today ('' leaves it undated). */ tickWhen?: string; /** The step already asked the reader to confirm this row's date: the button doesn't ask again. */ confirmed?: { what: string; when: string } };
  /** The other answer to the same event: "I didn't win: mark it passed". addRow adds a row to its dates (a redemption's payoff). */
  advance2?: { stage: DealStage; label: string; addRow?: { when: string; what: string; who: string }; closes?: string };
  /** The task is a question its buttons answer: no Continue or "Go there" link beside them. */
  answer?: boolean;
  /** calows25, CL34-1: the step says to wait before answering (a day the period may still run): every answer button is secondary. */
  wait?: boolean;
  /** X1c, CLX3-4: a long step from the cross-state batches (sold during the period, an Arizona or Utah closed-day end, a Texas
   *  ended period): its heading on Home and in My plan splits at its first ": " after the name when it runs over 30 words, as
   *  California's do (taskHeadParts). Other steps keep their headings. */
  headSplit?: boolean;
  /** A button that marks one of its date rows handled (then, optionally, moves the deal on). */
  tick?: { label: string; row: string; /** calows18, T26-F3: a date already on the row stays as the reader typed it (never moved to today). */ keepWhen?: boolean; /** A row already ticked for a day still to come (an SID payoff): the press re-dates that row to today. */ ahead?: { what: string; when: string; who: string }; /** Ticks the row as it is: a reader's own row stays their reminder (never counted as the sale's date). */ asIs?: boolean; /** The step's own row: its date and whether the reader added it (so the press ticks that very row). */ at?: string; ownRow?: boolean; /** The roadmap step it also marks done. */ step?: string; /** Sets the row's date (over one typed later). */ setWhen?: string; /** Leaves a blank date blank (instead of today). */ noDate?: boolean; then?: DealStage; closes?: string; /** X1f (CLX5-3): the date `closes` rows take (else they keep theirs). */ closesWhen?: string; /** Fills a blank "who" (and adds the row if it's missing). */ who?: string; /** The date to record when the row has none (else today). */ when?: string; /** An undated row this answer makes moot (removed). */ drops?: string; /** Open rows (dated or not) this answer makes moot (removed; the reader's own and handled rows stay). */ dropsAll?: string[]; /** Open rows this answer makes moot, removed only while blank as the site made them: one the reader dated, typed a Who on, marked handled or added stays theirs (as syncCaCourtNoneRows keeps them). */ dropsBlank?: string[]; /** Answer rows to a follow-up question this answer makes moot (calows7, T15-F1): the site's answer row is removed whether it's ticked or not, unless the reader added it or typed their own Who on it (anything but `who`, the Who the site's answer button gave it). */ dropsAnswers?: { row: string; who: string }[]; /** A row this answer renames (its date and tick kept). */ renames?: { from: string; to: string }; /** The reader's own open reminders this press also ticks (their reminders for the same payment). */ alsoOwn?: { what: string; when: string }[] };
  /** Moves a row's date ("The 90-day limit still runs: move the end to …"). */
  redate?: { label: string; row: string; when: string; who?: string; /** X1f (CLX5-3): a row this answer settles (marked handled, dated `when`). */ closes?: string; /** Renames the row (the condition in its name is settled). */ as?: string; /** Only undated open rows with this “who” (one payee's SID payoff). */ onlyWho?: string; /** The reader's own row (by name, date and who) to make the sale's row instead (its date and payee are the answer). */ moveOwn?: { what: string; when: string; who: string; /** Its payee, from Who or its name. */ payee?: string } };
  /** calows18, CL26-1: the record button comes after the other answers (its outcome is the one the step names last). */
  recordLast?: boolean;
  /** calows19, T27-F1: a second recorded answer. calows20, CL28-1: shown right after the tick, with the same weight (both secondary). */
  record2?: PlanTask['record'];
  /** X1k (CL10-2): a recorded answer for another task the step also names (a closing-week task beside a disclosure decision):
   *  shown after every answer to the step's own question. */
  recordEnd?: PlanTask['record'];
  /** X1k (CL10-2): the same for a stage move ("It closed: mark it closed" beside that decision), shown last. */
  advanceEnd?: PlanTask['advance'];
  /** Records an answer as a new handled row ("I didn't pay it in time: the sale is void"). */
  record?: { label: string; row: { when: string; what: string; who: string; resolved?: boolean }; /** calows19, T27-F1: more answer rows the same press records (marked handled, as `row` is). */ also?: { when: string; what: string; who: string; resolved?: boolean }[]; /** Replaces any row of that name (an answer given again for a new date). */ replace?: boolean; /** A row this answer settles (marked handled). */ closes?: string; /** The date the settled row takes when it has none (a worked-out window end). */ closesWhen?: string; /** X1h: the date the settled row takes over its own (Arizona's "didn't arrive" note, settled on the day it came). */ closesAt?: string; /** X1i (TX8-F4): a settled row of this name is opened again, dated as `row` (a "didn't arrive" note settled by a re-date). */ reopen?: boolean; /** The roadmap step it also marks done. */ step?: string; /** Open rows (the site's) this answer makes moot (removed). */ drops?: string[]; /** The same, removed only while blank as the site made them (tick.dropsBlank). */ dropsBlank?: string[]; /** A row this answer renames, keeping one row of the new name (its date and tick kept). */ renames?: { from: string; to: string } };
  /** X1o (CL14-1, CL14-2, T14-2): an open question that waits behind this step, carried as its “Also”. Its text (from
   *  "Also:") ends `label` and `text` too, so the download keeps one line; the pages show it as its own paragraph, after
   *  the step's own link, with a link of its own: to the evidence log, or to the questions for your professionals. */
  also?: { text: string; to: 'evidence' | 'pros'; /** The evidence log area it's written under. */ area?: string;
    /** X1p (CC15-3): the step's own label and text before the “Also” was added (and before the full stop added ahead of it),
     *  so withoutAlso gives back exactly what the step shows with no question waiting. Computed, never stored. */
    own?: { label: string; text: string; /** the label and text with the “Also”, to tell which is which */ withLabel: string; withText: string } };
  /** The sale was postponed: clears the sale day, registration and payment dates (TaskActions). */
  postpone?: { label: string };
  /** A date reminder's days until its date (below 0: it has passed). */
  days?: number;
  /** Takes back an answer: removes the row it added ("Not redeemed after all? Undo"). */
  undo?: { label: string; removeRow: string; /** Only the open row with this “who” (an SID payoff: another payee's row stays). */ removeWho?: string; /** Only an undated row (the open question's blank row). */ undatedOnly?: boolean; /** Only the row on this date (a payoff that names no payee). */ removeWhen?: string; /** Also a row already ticked for a day still to come (an SID payoff marked paid ahead of time). */ aheadToo?: boolean; /** A row put in its place (the Treasurer's answer). */ addRow?: { when: string; what: string; who: string; resolved?: boolean }; /** The stage to go back to. */ then?: DealStage };
  /** Lessons, practice missions, guides and team pages that help with this task. */
  support: Support[];
  done: boolean;
  /** Shown instead of "done" when done only means it was worked out, not checked: "Calculated: verify the inputs". */
  doneLabel?: string;
  /** A deadline or open question that comes before everything else. */
  urgent?: boolean;
  /** The whole action as one sentence, for the deal packet and its text download. */
  text: string;
}

const packetHref = (d: Deal, section: string) => `#/deals/packet/${d.id}/${section}`;
/**
 * A paid California trustee-sale win (Civil Code 2924m(b), (e), (f)): on a home of 1–4 units the sale isn't final until
 * other eligible bidders' windows pass (15 days for a bid or a notice of intent; 45 days once one gave notice), and title
 * stays with the former owner until then. Its answers: an eligible bidder gave notice; outbid (Passed, the trustee returns
 * the bid); the window passed with no eligible bid, or it isn't a home of 1–4 units (the win stands). Undefined for any
 * other deal.
 */
function caFinalTask(d: Deal, p: PacketData, now: Date, n: string): PlanTask | undefined {
  if (!ca2924m(d)) return undefined;
  const today = dayOf(d, now);
  const notice = caNotice(p);
  const intent = caWindowEnd(p, 15);
  const bidEnd = caWindowEnd(p, 45);
  const outbid = p.dates.some((x) => sameDate(x, CA_OUTBID_ROW));
  const deedIn = p.dates.some((x) => (sameDate(x, 'Deed recorded') || sameDate(x, 'Trustee’s deed recorded')) && !!x.resolved);
  const intentDone = ticked(p, CA_INTENT_ROW);
  const bidDone = ticked(p, CA_BID_ROW);
  const done = outbid || deedIn || (notice ? bidDone : intentDone);
  // (The first-lien limit is in the text in force from 2027-01-01; a sale held before then falls under the earlier text.)
  const saleDay = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when ?? '';
  const lien2027 = !saleDay || saleDay >= '2027-01-01';
  const covered = lien2027 ? 'a home of 1–4 units sold under a first deed of trust or mortgage' : 'a home of 1–4 units';
  const why = 'Civil Code 2924m';
  const hold = 'Until the sale is final, title stays with the former owner: hold off on the deed, possession and repairs';
  const outbidBtn = { stage: 'passed' as DealStage, label: 'An eligible bidder outbid me: mark it passed', addRow: { when: today, what: CA_OUTBID_ROW, who: 'The trustee' } };
  const noticeBtn = { label: 'The trustee says an eligible bidder gave notice: mark it', row: { when: today, what: CA_NOTICE_ROW, who: 'The trustee', resolved: true }, closes: CA_INTENT_ROW, ...(intent ? { closesWhen: intent } : {}) };
  const base = { key: 'ca-2924m', href: packetHref(d, 'dates'), answer: true, support: [L.pro('attorney')], done };
  if (!p.dates.some((x) => sameDate(x, 'Sale day') && x.when)) return task({ ...base, label: `Enter the Sale day for ${n} in Key dates: if it’s a home of 1–4 units, your win isn’t final until the eligible bidders’ windows pass, and they count from the sale (${why})`, produces: `the Sale day in Key dates, so the 15-day window can be worked out. ${hold}`, ...(!notice ? { record: noticeBtn } : {}), advance2: outbidBtn });
  if (notice) {
    const passed = bidEnd < today;
    return task({ ...base,
      label: passed ? `${n}’s 45-day window for the eligible bidder who gave notice ended ${prettyDay(bidEnd)}: ask the trustee in writing whether that bidder outbid you. If not, your win is final` : /* (calows22, CL30-5: a moved end carries the citation in its one parenthesis) */ caWindowRolled(p, 45) ? /* (calows23, CL31-1: the bidder's window first, so the heading is short; the roll note after it) */ `An eligible bidder gave notice for ${n}, so your win isn’t final until 5 p.m. on ${prettyDay(bidEnd)}: until then that bidder can outbid you. That’s when the 45-day window ends (${caWindowWhy(p, 45, 'Civ. Code 2924m')})` :`An eligible bidder gave notice for ${n}, so your win isn’t final until 5 p.m. on ${prettyDay(bidEnd)}, ${caWindowWords(p, 45)}: until then that bidder can outbid you (${why})`,
      produces: passed ? 'the trustee’s written answer, kept with its records. If no eligible bid beat yours, mark it handled and the deed steps come next' : `the trustee’s answer once the ${/* (calows23, CL31-4: as the 15-day form says when the end moved) */ caWindowRolled(p, 45) ? 'window ends' : '45 days pass'}. ${hold}. ${lien2027 ? 'If you’re outbid, the trustee returns your bid within 30 days after the sale is final' : 'If you’re outbid on a sale held before January 1, 2027, the law in force then set no deadline for returning your bid, and whether the 30-day rule that took effect that day (Civil Code 2924m(e)) covers a sale that becomes final on or after it is unclear*: ask the trustee in writing when you’ll get it back'}`,
      ...(passed ? { tick: { label: 'No eligible bid beat mine: mark it handled', row: CA_BID_ROW, who: 'The trustee', when: bidEnd } } : {}),
      advance2: outbidBtn });
  }
  const passed = intent < today;
  return task({ ...base,
    label: passed ? `The eligible bidders’ 15-day window for ${n} ended ${prettyDay(intent)}: ask the trustee in writing whether any eligible bidder sent a bid or a notice of intent to bid. If none did, your win stands` : `If ${n} is ${covered}, your win isn’t final yet: eligible bidders, such as eligible tenants and certain nonprofits, can send the trustee a bid or a notice of intent to bid until 5 p.m. on ${prettyDay(intent)}, ${caWindowWords(p, 15, caWindowRolled(p, 15) ? 'Civ. Code 2924m' : why)}`,
    produces: passed ? 'the trustee’s written answer, kept with its records. With no eligible bid or notice, mark it handled, and the deed steps come next' : `the trustee’s answer once the ${caWindowRolled(p, 15) ? 'window ends' : '15 days pass (a weekend or holiday moves the end to the next business day*)'}. ${hold}`,
    tick: passed ? { label: 'No eligible bidder gave notice in time: mark it handled', row: CA_INTENT_ROW, who: 'The trustee', when: intent, drops: CA_BID_ROW } : { label: lien2027 ? 'It isn’t a 1–4 unit home sold under a first deed of trust or mortgage: this doesn’t apply' : 'It isn’t a home of 1–4 units: this doesn’t apply', row: CA_INTENT_ROW, who: 'Me', when: today, drops: CA_BID_ROW },
    record: noticeBtn, advance2: outbidBtn });
}
/**
 * A California court (sheriff's) sale won and paid, before the reader says what its notice of sale says: only a sale the
 * notice says is subject to the right of redemption (CCP 729.010(b)(1); a judicial foreclosure whose decree allows a
 * deficiency, 729.010(a)) gets a certificate of sale and a redemption period (729.030, 729.040); otherwise the levying
 * officer gives a deed of sale on payment (701.660) and the sale is absolute (701.680). "No" drops the redemption rows and
 * makes the certificate row the deed's, the same plain deed steps as "No redemption" confirmed in Fix and sell; "Yes" keeps the
 * certificate steps (1 year, or 3 months with "debt paid" picked). Undefined for any other deal, or once answered.
 */
function caCourtTask(d: Deal, p: PacketData, now: Date, n: string): PlanTask | undefined {
  // (Not once the reader has gone on with the redemption steps: the period marked over, the deed in hand, or redeemed.)
  if (!caCourtUnconfirmed(d) || ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT) || redeemedIn(p)) return undefined;
  const today = dayOf(d, now);
  return task({ key: 'ca-court-redemption', href: packetHref(d, 'dates'), answer: true, support: [L.pro('attorney')], done: false,
    label: `Check the notice of sale for ${n}: does it say the property is sold subject to the right of redemption? Only then can the former owner redeem it after the sale (for 1 year, or 3 months if the sale paid off the judgment with interest and costs), and you get a certificate of sale first, with the deed of sale after the redemption period (CCP 729.010, 729.030, 729.040). If it doesn’t say so, the levying officer gives you a deed of sale once you${paidIn(p, d) || d.stage === 'closed' || d.stage === 'owned' ? '’ve paid' /* (calows7, CL15-5: asked once the win is paid, and at Owned) */ : ' pay'}, and the sale is final (CCP 701.660, 701.680)*`,
    produces: `your answer, from the notice of sale or the levying officer (usually the sheriff) in writing, noted in its deal packet: it decides whether a redemption period runs before you get the deed. If you’re not sure, ask the sheriff’s civil office or your attorney${caCourtNoneUnconfirmed(d.id) ? (!d.plan || d.plan === 'flip' ? '. Your Fix and sell numbers use “No redemption”, which you haven’t confirmed, so until you answer, these steps allow for a redemption period' /* (calows6, T13-F1: Fix and sell isn't shown on a rent or commercial plan; named by what the reader did there) */ : '. You picked “No redemption” earlier, in Fix and sell, without confirming it, so until you answer here, these steps allow for a redemption period') : ''}`,
    tick: { label: 'It doesn’t say so, or I got a deed of sale: mark it', row: CA_COURT_RED_NO, who: 'The notice of sale', when: today, dropsAll: [CA_COURT_RED_YES], dropsBlank: ['Redemption period ends', DEED_AFTER_WAIT], /* (calows7, T15-F1: a follow-up answer given under an earlier “Yes” goes too, so no row says the sale has a 3-month or 1-year redemption next to “no redemption”; answering “Yes” again asks the follow-up afresh) */ dropsAnswers: [{ row: CA_COURT_PAID_YES, who: 'The levying officer or my attorney' }, { row: CA_COURT_PAID_NO, who: 'Me' }], renames: { from: 'Certificate of sale recorded', to: 'Deed or certificate recorded' } },
    /* (an earlier answer taken back, un-ticked, goes; a recording row a "No" renamed becomes the certificate's again) */
    record: { label: 'It says the sale is subject to redemption: mark it', row: { when: today, what: CA_COURT_RED_YES, who: 'The notice of sale', resolved: true }, drops: [CA_COURT_RED_NO], renames: { from: 'Deed or certificate recorded', to: 'Certificate of sale recorded' } } });
}
/**
 * cafix14, T14-F1: a California court sale the notice says is subject to redemption, on a plan where Fix and sell (and its
 * "debt paid" pick) isn't shown (rent or commercial): whether the sale's proceeds covered the debt with interest and costs,
 * which makes the redemption period 3 months instead of 1 year (CCP 729.030). "It didn't, or I'm not sure" keeps the longer
 * period. The answer (caCourtPaidAnswer) sets the end everywhere: Key dates, the wait step, reminders and the redemption
 * button. Undefined for any other deal, once answered, or once the period is marked over, the deed in hand, or redeemed.
 */
function caCourtPaidTask(d: Deal, p: PacketData, now: Date, n: string): PlanTask | undefined {
  if (!d.id || d.state !== 'CA' || d.kind !== 'court' || !d.plan || d.plan === 'flip' || caCourtAnswer(d.id) !== 'yes' || caCourtPaidAnswer(d.id)) return undefined;
  if (ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT) || redeemedIn(p)) return undefined;
  const today = dayOf(d, now);
  return task({ key: 'ca-court-paid', href: packetHref(d, 'dates'), answer: true, support: [L.pro('attorney')], done: false,
    label: `Find out whether ${n}’s sale paid off the judgment it was held to collect: if the sale’s proceeds covered that debt with interest and costs, the redemption period is 3 months after the sale; if not, 1 year (CCP 729.030). The certificate of sale the levying officer gives you after payment states which period applies (CCP 729.040); if you don’t have it yet, the levying officer (usually the sheriff) or your attorney can tell you*${/* (calows18, CL26-5: the earlier pick it checks) */ caCourtMonths(d) === 3 ? `. You picked “debt paid” earlier${fixAndSellShown(d.id) ? '; your answer here replaces that pick' : /* (calows20, CL28-4: where the pick was made, in plain words; calows21, C29-F2: the Analyze tab's own name, and what the pick did) */ ', in Analyze’s “Fix and flip (fix and sell)” numbers; that pick set the date on the “Redemption period ends” row in your Key dates to 3 months after the sale. Your answer here replaces it'}` : ''}`, /* (calows7, C15-F1 and CL15-3: the certificate states the period, 729.040(a), (c)(3); which debt, named. calows8, CL16-1: it may not have come yet at "certificate next") */
    produces: 'your answer, noted in its deal packet: it sets when the redemption period ends, and when the deed of sale can come. If you’re not sure, choose “It didn’t, or I’m not sure”: the steps then count the longer period, 1 year',
    tick: { label: 'It didn’t, or I’m not sure: use 1 year', row: CA_COURT_PAID_NO, who: 'Me', when: today, dropsAll: [CA_COURT_PAID_YES] },
    record: { label: 'The sale paid the debt: mark it (3 months)', row: { when: today, what: CA_COURT_PAID_YES, who: 'The levying officer or my attorney', resolved: true }, drops: [CA_COURT_PAID_NO] } });
}
/** A California court win whose notice-of-sale question is still open (caCourtTask asks it): its stage name and line stay
 *  conditional until the reader answers. */
export function caCourtAsking(d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string }): boolean {
  if (!d.id || d.state !== 'CA' || d.kind !== 'court' || !caCourtUnconfirmed(d)) return false;
  const p = loadPacket(`analyzed:${d.id}`);
  return !ticked(p, 'Redemption period ends') && !ticked(p, DEED_AFTER_WAIT) && !redeemedIn(p);
}
/** calows15: while a California court sale's notice-of-sale question is open, the redemption end is named as a date only
 *  when the reader typed it in Key dates and it's the end the steps use; the worked-out end is the 1-year planning
 *  default, and the law makes it 3 months if the sale paid the debt (CCP 729.030), so it's given in words instead. */
export const CA_COURT_END_WORDS = '1 year after the sale, or 3 months if the sale paid off the judgment with interest and costs';
/** The same, for one deal: a “debt paid” pick (Fix and sell, or the packet's follow-up) makes the steps count 3 months.
 *  (calows16, T24-F3: Fix and sell, where the pick was made, isn't shown on a rent or commercial plan: named as earlier.) */
export const caCourtEndWords = (d: { id?: string }): string => (caCourtMonths(d) !== 3 ? CA_COURT_END_WORDS : caCourtPaidAnswer(d.id) === 'paid' ? '3 months after the sale, since you marked that the sale paid the debt' : `3 months after the sale, since you picked “debt paid”${fixAndSellShown(d.id) ? '' : ' earlier, in Fix and sell'}`);
/** calows16, C24-F2 and T24-F2: a recorded certificate of sale the reader marked (ticked, or dated today or earlier) settles
 *  the notice-of-sale question: a certificate is issued only for a sale subject to redemption (CCP 729.040). */
export const caCourtCertIn = (d: { id?: string; state?: Deal['state'] }): boolean => !!d.id && loadPacket(`analyzed:${d.id}`).dates.some((x) => !x.own && sameDate(x, 'Certificate of sale recorded') && (!!x.resolved || (!!x.when && x.when <= dayOf(d, new Date()))));
const CA_COURT_CERT = 'You marked the certificate of sale recorded, so the sale was subject to redemption (CCP 729.040)';
/** What to do when the notice of sale doesn't say the sale is subject to redemption, on the redemption step of a sold deal
 *  (calows16, T24-F2: its own answer button, which records the answer; never with a certificate of sale marked). */
// (calows18, C26-F1: the narrower fact the sold stage line states; "final" is the unsold question's asterisked claim.)
const CA_COURT_NONE_THEN = 'If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it (CCP 701.660).';
/** calows18, C26-F2 and CL26-4: a sold deal's no-redemption answer names only the notice: after the period, a deed of sale may be the
 *  one given when no one redeemed (CCP 729.080), and the deed step that follows asks for the deed itself. */
const CA_SOLD_NONE = 'The notice doesn’t say so: mark it';
/** calows18, CL26-1: on the ended step, which buttons answer "If it does", once the sheriff's civil office has answered. */
const CA_SOLD_PRESS = ', then press “No one redeemed” or “Someone redeemed it” once they answer';
/** calows17, C25-F3: with a certificate of sale marked, the period in words is followed by where the reader can read it (CCP 729.040(c)(3)). */
const caCertStates = (d: { id?: string }): string => (caCourtMonths(d) !== 3 ? '; your certificate of sale states which, CCP 729.040(c)(3)' : '; your certificate of sale states the period, CCP 729.040(c)(3)');
/** calows17: the day `m` months after `sd`, counted as redemptionEnd counts months (the month's last day when it's shorter). */
const monthsAfter = (sd: string, m: number): string => { const t = new Date(`${sd}T12:00:00`); const k = (t.getMonth() + m) % 12; t.setMonth(t.getMonth() + m); if (t.getMonth() !== k) t.setDate(0); return localDay(t); };
const saleDayIs = (d: { id?: string }): string => (d.id ? loadPacket(`analyzed:${d.id}`).dates.find((x) => sameDate(x, 'Sale day') && !!x.when)?.when ?? '' : '');
/** calows17, CL25-5: a sold deal's deed date against the sheriff's sale, while the notice-of-sale question is open and no end
 *  was typed: a plain sentence, with the attorney question only when the sold-date sentence (caSoldTitle) doesn't ask it. */
const caDeedDateNote = (d: { id?: string; state?: Deal['state'] }, deedOn: string, asks: boolean): string => {
  const sd = saleDayIs(d);
  if (!sd || !deedOn) return '';
  let m = 0; while (m < 240 && monthsAfter(sd, m + 1) <= deedOn) m++;
  const lead = ` Your deed is dated ${prettyDay(deedOn)}, ${m === 0 ? 'less than a month' : m === 1 ? '1 month' : `${m} months`} after the sheriff’s sale`;
  const ask = asks ? `ask your attorney what that means for ${soldOf(d) ? 'your buyer’s' : 'your'} title*` : '';
  return deedOn < monthsAfter(sd, 3) ? `${lead}, before the period ended${ask ? `: ${ask}` : ''}.` : `${lead}: if the period was 1 year, that’s before it ended${ask ? `, so ${ask}` : ''}.`;
};
/** The answer a sold deal's redemption step gives for a notice that doesn't say the sale is subject to redemption: the
 *  unsold question's own answer (caCourtTask), which also renames the certificate row and drops the blank redemption rows. */
const caCourtNoneRecord = (d: Deal, p: PacketData, now: Date): PlanTask['record'] => {
  const t = caCourtTask(d, p, now, d.name || 'this property')?.tick;
  return t ? { label: CA_SOLD_NONE, row: { when: t.when ?? dayOf(d, now), what: t.row, who: t.who ?? 'The notice of sale', resolved: true }, dropsBlank: t.dropsBlank, renames: t.renames } : undefined;
};
/** calows16, CL24-2: where the reader sold, against the redemption period's possible ends: ", within 3 months of the sheriff’s sale",
 *  ", within a year of the sheriff’s sale", ", before the end you entered (…)", or '' (after them, or no Sale day). */
const caSoldWhen = (d: { id?: string; state?: Deal['state'] }, soldOn: string, e: string): string => {
  const typed = caCourtTypedEnd(d, e);
  if (typed) return soldOn < typed ? `, before the end you entered (${prettyDay(typed)})` : '';
  const sd = saleDayIs(d);
  if (!sd) return '';
  // (calows17, CL25-1: the court sale named, so it isn't read as the reader's own sale.)
  return soldOn < monthsAfter(sd, 3) ? ', within 3 months of the sheriff’s sale' : soldOn < monthsAfter(sd, 12) && caCourtMonths(d) !== 3 ? ', within a year of the sheriff’s sale' : '';
};
/** A sold deal's sentence on its buyer's title when it sold before the redemption period could have ended (caSoldWhen), else ''. */
const caSoldTitle = (d: { id?: string; state?: Deal['state'] }, e: string): string => {
  const sold = soldOf(d);
  // (calows18, T26-F2: a "debt paid" pick's 3-month end passed, the 1-year end not yet: sold before the year ends.)
  const pw = sold ? caPickWindow(d) : undefined;
  if (sold && pw && sold.on >= pw.three) return ` You sold it on ${prettyDay(sold.on)}: if the period runs until ${prettyDay(pw.year)}, you sold before it ends, so ask your attorney what that means for your buyer’s title*.`;
  // (calows19, CL27-3: both ends passed; sold between them: before the 1-year end.)
  const pp = sold && !pw ? caPickPast(d) : undefined;
  if (sold && pp && sold.on >= pp.three && sold.on < pp.year) return ` You sold it on ${prettyDay(sold.on)}: if the period was 1 year, you sold before it ended, so ask your attorney what that means for your buyer’s title*.`;
  const w = sold ? caSoldWhen(d, sold.on, e) : '';
  return !sold || !w ? '' : ` You sold it on ${prettyDay(sold.on)}${w}${w === ', within a year of the sheriff’s sale' ? ': if the period was 1 year, you sold before it ended, so' : w.startsWith(', before') ? ':' : ', before the period ended:'} ask your attorney what that means for your buyer’s title*.`;
};
/** calows17, CL25-6: how a sold deal's notice-of-sale and ended redemption steps start, when no certificate of sale is marked. */
const CA_SOLD_ASK = 'Check the notice of sale for ';
const caSoldAsk = (n: string): string => `${CA_SOLD_ASK}${n}: does it say the sale was subject to redemption?`;
/** calows17, CL25-6: a sold deal's ended redemption step, question open: the certificate's settled form, or the question first
 *  with each outcome after it ("If it does", then "If it doesn't"), the sold-date sentence with the outcome it belongs to. */
const caSoldEnded = (d: { id?: string; state?: Deal['state'] }, n: string, ifItDoes0: string, rest: string): string => {
  // (Shorter on a phone: "No one redeemed" is its own button, and the deed step follows it.)
  const ifItDoes = ifItDoes0.replace('. If no one did, mark it handled and ask for the deed.', `${CA_SOLD_PRESS}.`);
  return caCourtCertIn(d) ? caCertAskFirst(n, `${CA_COURT_CERT}, and ${ifItDoes}`) + rest : `${caSoldAsk(n)} If it does, ${ifItDoes}${rest} ${CA_COURT_NONE_THEN}`;
};
/** calows24, CL32-6: the certificate's ended form leads with what to ask, of whom, about which property (the heading), then
 *  the certificate and the period, and which button to press once they answer. Unchanged if its words aren't the usual ones. */
const caCertAskFirst = (n: string, t: string): string => {
  const m = /(: |\. From ([A-Z][a-z]{2} \d{1,2}, \d{4}), )ask (the [^,:.]+?) in writing (which applies and )?whether anyone redeemed, then press (.+?) once they answer\.$/.exec(t);
  if (!m) return t;
  return `${m[2] ? `From ${m[2]}, ask` : 'Ask'} ${m[3]} in writing ${m[4] ? 'which period applied and ' : ''}whether anyone redeemed ${n}. ${cap(t.slice(0, m.index))}. Once they answer, press ${m[5]}.`;
};
/** Whether a sold deal's lead step (Your next action) is its notice-of-sale or redemption step (calows16, CL24-5). */
const caSoldStepLeads = (d: { id?: string }): boolean => {
  const full = d.id ? loadDeals().find((x) => x.id === d.id) : undefined;
  if (!full) return false;
  const t = dealNextTask(full);
  return t.key === 'ca-court-sold' || (t.key === 'date' && (/* (calows24, CL32-6: it now leads with the question) */ t.label.includes(CA_COURT_CERT) || t.label.startsWith(CA_SOLD_ASK)));
};
/**
 * calows16, CL24-1, B15-a and B15-b: a sold California court deal whose notice-of-sale question was never answered, before
 * the redemption period's end the steps use (or with no Sale day): the notice of sale leads, conditionally, with its
 * answers, in place of the month's records or the next property. Ended: the redemption steps ask (undefined here).
 */
function caCourtSoldTask(d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask | undefined {
  const sold = soldOf(d);
  if (stage !== 'owned' || !sold || !caCourtAsking(d) || caCourtAsksNow(d.id)) return undefined;
  const e = beforeDeed(d);
  if (e && e !== 'unknown' && e < dayOf(d, now)) return undefined;
  const n = d.name || 'this property';
  const q = caCourtTask(d, p, now, n);
  if (!q) return undefined;
  const typed = caCourtTypedEnd(d, e);
  const cert = caCourtCertIn(d);
  // (calows17, C25-F3: the certificate of sale states the period, CCP 729.040(c)(3).)
  const runs = typed ? prettyDay(typed) : `${caCourtEndWords(d)}${cert ? caCertStates(d) : ''}`;
  const day = p.dates.some((x) => sameDate(x, 'Sale day') && !!x.when) ? '' : ` Enter the Sale day in Key dates ${saleDayWhere(d, p)}: the period is counted from it.`;
  // (calows17, CL25-6, CL25-1, C25-F2: the question first, then each outcome in the order of its button; the sold-date
  //  comparison is dropped while the period may still run, since it changes nothing then.)
  const label = cert
    ? `Ask your attorney what your sale of ${n} on ${prettyDay(sold.on)} means for your buyer’s title*. ${CA_COURT_CERT}: someone may still redeem until the period ends (${runs}).${day}`
    : `${caSoldAsk(n)} ${CA_COURT_NONE_THEN} If it does, someone may still redeem until the period ends (${runs}): ask your attorney what that means for your buyer’s title*.${day}`;
  return task({ key: 'ca-court-sold', href: packetHref(d, 'dates'), answer: true, support: [L.pro('attorney')], done: false, label, /* (X1c, TX2-F2: a redemption during the period, as every state's sold step) */ advance2: redeemButton(d),
    produces: cert ? 'the sale marked subject to redemption, and your attorney’s answer' : 'your answer, noted in its deal packet',
    ...(cert ? { record: { ...q.record!, label: 'Mark the sale subject to redemption', row: { ...q.record!.row, who: 'The certificate of sale' } } } : { tick: { ...q.tick!, label: CA_SOLD_NONE }, record: { ...q.record!, label: 'It says the sale was subject to redemption: mark it' } }) });
}
/** calows18, CL26-3: how long someone may still redeem, in the "Yes" step of a sold deal, with the dates Key dates shows:
 *  both ends from the Sale day unless the period is settled at 3 months (marked paid, or a flip's pick); a typed later end
 *  as the row names it; the rule in words with no Sale day. Ends with a full stop. */
const caSoldYesRuns = (d: Deal, e: string, pw: { three: string; year: string } | undefined): string => {
  const cert = caCourtCertIn(d);
  const which = cert ? ' Your certificate of sale states which (CCP 729.040(c)(3)).' : '';
  const typed = caCourtTypedEnd(d, e);
  const sd = saleDayIs(d);
  if (typed) { const law = sd ? monthsAfter(sd, caCourtMonths(d)) : ''; return `someone may still redeem until ${prettyDay(typed)}, the date you entered${law && law < typed ? ` (later than the law’s end of ${prettyDay(law)})` : ''}.`; }
  if (!sd) return `someone may still redeem until the period ends (${caCourtEndWords(d)}${cert ? caCertStates(d) : ''}).`;
  const three = monthsAfter(sd, 3);
  const year = monthsAfter(sd, 12);
  const pick = caCourtMonths(d) === 3 && !caCourtPaidAnswer(d.id) && !!d.plan && d.plan !== 'flip';
  if (pw) return `if the sale paid off the judgment with interest and costs (${caPickWords(d)}), the period ended on ${prettyDay(three)}; if not, someone may still redeem until ${prettyDay(year)}.${which}`;
  if (pick) return `someone may still redeem until ${prettyDay(three)} if the sale paid off the judgment with interest and costs (${caPickWords(d)}), or until ${prettyDay(year)} if not.${which}`;
  if (caCourtMonths(d) === 3) return `someone may still redeem until ${prettyDay(three)} (${caCourtEndWords(d)}${cert ? caCertStates(d) : ''}).`;
  // (calows20, CL28-2: the reader's own 1-year answer is stored, the “not confirmed to cover the debt” row: the 3-month end isn't offered again.)
  if (caCourtPaidAnswer(d.id) === 'unpaid') return `someone may still redeem until ${prettyDay(year)} (1 year, as you marked).`;
  return three < dayOf(d, new Date()) ? `someone may still redeem until ${prettyDay(year)}; if the sale paid off the judgment with interest and costs, the period ended on ${prettyDay(three)}.${which}` : `someone may still redeem until ${prettyDay(year)}, or only until ${prettyDay(three)} if the sale paid off the judgment with interest and costs.${which}`;
};
/**
 * calows17, T25-F1 and CL25-3: a sold California court deal after its notice-of-sale answer, at Owned, so it never falls back
 * to the rent or next-property steps while the answer still matters. "Yes", before the redemption period's end: someone may
 * still redeem, so the buyer's title is the attorney's question (after the end, the redemption steps ask whether anyone
 * redeemed). "No": the deed of sale from the levying officer (CCP 701.660), until the reader marks it in hand.
 */
function caSoldAnsweredTask(d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask | undefined {
  const sold = soldOf(d);
  if (stage !== 'owned' || !sold || !d.id || d.state !== 'CA' || d.kind !== 'court' || redeemedIn(p)) return undefined;
  const a = caCourtAnswer(d.id);
  const n = d.name || 'this property';
  // (After "No one redeemed": the deed, as the stage line says (calows16, B15-d), until it's marked in hand.)
  if (a !== 'no' && certificateFirst(d) && handled(p, 'Redemption period ends', now, d)) return ticked(p, DEED_AFTER_WAIT) ? undefined : task({ key: 'ca-court-sold-deed', href: packetHref(d, 'dates'), answer: true, support: [L.pro('attorney')], done: false,
    label: `Get the deed for ${n} from ${deedWho(d).replace(/^The /, 'the ')} and record it, then ask your attorney whether your buyer needs anything more from you*`,
    produces: 'the recorded deed, noted in its deal packet',
    tick: { label: 'I have the deed, and it’s recorded: mark it handled', row: DEED_AFTER_WAIT, who: deedWho(d), noDate: true, keepWhen: true } });
  if (a === 'yes') {
    // (calows18, CL26-2: once the reader marks that they asked their attorney, the step is done.)
    if (ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT) || ticked(p, CA_COURT_TITLE_ASKED)) return undefined;
    const e = beforeDeed(d);
    // (calows18, T26-F2: a "debt paid" pick's 3-month end passed, the 1-year end not: the period may still run.)
    const pw = caPickWindow(d);
    if (!e || (e !== 'unknown' && e < dayOf(d, now) && !pw)) return undefined;
    const day = p.dates.some((x) => sameDate(x, 'Sale day') && !!x.when) ? '' : ` Enter the Sale day in Key dates ${saleDayWhere(d, p)}: the period is counted from it.`;
    return task({ key: 'ca-court-sold-yes', href: packetHref(d, 'dates'), answer: true, support: [L.pro('attorney')], done: false, /* (X1c, TX2-F2) */ advance2: redeemButton(d),
      label: `Ask your attorney what your sale of ${n} on ${prettyDay(sold.on)} means for your buyer’s title*: the sale was subject to redemption, so ${caSoldYesRuns(d, e, pw)}${day} ${pw ? 'After that' : 'Once the period ends'}, Your next action asks whether anyone redeemed.`,
      produces: 'your attorney’s answer on your buyer’s title, noted in its deal packet',
      record: { label: 'I asked my attorney: mark it', row: { when: dayOf(d, now), what: CA_COURT_TITLE_ASKED, who: 'Me', resolved: true }, replace: true } });
  }
  if (a !== 'no') return undefined;
  const today = dayOf(d, now);
  const rec = p.dates.filter((x) => !x.own && (sameDate(x, 'Deed or certificate recorded') || sameDate(x, 'Certificate of sale recorded')));
  // (calows20, T28-F1: the step stays until the row is ticked, as the recorded-deed step does: a date the reader typed,
  //  even one that has come, doesn't say they have it, and the deed confirm's Cancel promises they can mark it later.)
  if (rec.some((x) => !!x.resolved)) return undefined;
  const came = rec.filter((x) => !!x.when && x.when <= today).sort((x, y) => (x.when < y.when ? -1 : 1))[0];
  return task({ key: 'ca-court-sold-no', href: packetHref(d, 'dates'), answer: true, support: [L.pro('attorney')], done: false,
    // (calows21, CL29-2: the attorney check before the press, which ends the step; "is today" or "has passed", as the date is.)
    label: came ? `Do you have your deed of sale for ${n}? Your date for it in Key dates, ${prettyDay(came.when)}, ${came.when === today ? 'is today' : 'has passed'}. If you don’t have the deed of sale yet, ask the levying officer (usually the sheriff) for it (CCP 701.660). Once you have it, ask your attorney whether your buyer needs anything more from you*, then mark it handled`
      : /* (calows23, CL31-1: two sentences, so the heading stops at the first) */ `Get your deed of sale for ${n} from the levying officer (usually the sheriff) if you don’t have it (CCP 701.660). Then ask your attorney whether your buyer needs anything more from you*`,
    produces: 'the deed of sale in hand, noted in its deal packet',
    tick: { label: 'I have the deed of sale: mark it handled', row: rec[0]?.what ?? 'Deed or certificate recorded', who: 'The levying officer', noDate: true, keepWhen: true } });
}
/**
 * calows21, T29-F2: a California HOA deal the reader sold during its 90-day redemption period (Civ. Code 5715(b)), at Owned,
 * before the period's end: someone may still redeem, so the buyer's title is the attorney's question, as on a sold court deal
 * (ca-court-sold-yes). After the end, the redemption step asks whether anyone redeemed. Undefined otherwise, or once marked.
 */
function caHoaSoldTask(d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask | undefined {
  const e = caHoaSoldEnd(d, p, now, stage);
  if (!e) return undefined;
  const n = d.name || 'this property';
  return task({ key: 'ca-hoa-sold', href: packetHref(d, 'dates'), answer: true, support: [L.pro('attorney')], done: false, /* (X1c, TX2-F2) */ advance2: redeemButton(d),
    label: `Ask your attorney what your sale of ${n} on ${prettyDay(soldOf(d)!.on)} means for your buyer’s title*: an HOA foreclosure sale is subject to redemption (Civ. Code 5715(b)), so someone may still redeem until ${((u) => `${u.until}.${u.why ? ` ${u.why}` : ''}`)(caHoaUntilParts(e, dayOf(d, now)))} Once the period ends, Your next action asks whether anyone redeemed.`,
    produces: 'your attorney’s answer on your buyer’s title, noted in its deal packet',
    record: { label: 'I asked my attorney: mark it', row: { when: dayOf(d, now), what: CA_COURT_TITLE_ASKED, who: 'Me', resolved: true }, replace: true } });
}
/** caHoaSoldTask's deal: the redemption end, on or after today, that the reader sold before ('' otherwise; `asked` true: also once marked). */
const caHoaSoldEnd = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind']; plan?: Deal['plan'] }, p: PacketData, now: Date, stage: DealStage, asked = false): string => {
  const sold = soldOf(d);
  if (stage !== 'owned' || !sold || !d.id || d.state !== 'CA' || d.kind !== 'hoa' || redeemedIn(p)) return '';
  if (ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT) || (!asked && ticked(p, CA_COURT_TITLE_ASKED))) return '';
  const e = beforeDeed(d as Deal);
  if (!e || e === 'unknown') return '';
  // (calows22, T30-F2: a 90th day that is a Saturday, Sunday or court holiday may run to the next court day (CCP 12a*), as
  //  the ended step's note says, so the step stays through that day and counts a sale made on or before it.)
  // (calows23, C31-F1: an HOA's 90 days are a Civil Code period, so a Civil Code-only holiday counts too, caHoaNextDay.)
  const last = caHoaNextDay(e) || e;
  return last >= dayOf(d, now) && sold.on <= last ? e : '';
};
/** calows22, T30-F2: until when someone may still redeem an HOA sale whose redemption period ends on `e`: that day, or, when
 *  it is a Saturday, Sunday or court holiday, also the next court day (CCP 12a*), as the ended step's note words it. */
const caHoaUntil = (e: string, today: string, short = false): string => caHoaUntilParts(e, today, short).until;
/** calows25, CL34-2 and C34-F1: caHoaUntil's words (`until`) and, when they need one, the sentence that says why (`why`,
 *  '' otherwise), so no line chains colons: a mix of rules names DeedOwl's safe date first ("Oct 9, 2027, a Saturday, or to
 *  be safe until Oct 12, 2027*"), then what each rule would give; after the 90th day, the day, then the last day's reason. */
const caHoaUntilParts = (e: string, today: string, short = false): { until: string; why: string } => {
  // (calows24: `short`, the wait step's heading: "or the next business day", without a second "until".)
  const orUntil = short ? 'or' : 'or until';
  // (calows23, C31-F1: a Civil Code-only holiday on the 90th day or in its roll: the next business day, Civ. Code 10 named.)
  // (calows24, C32-F1: the rule named is the one that gives that day: Civ. Code 10 alone, or, when only a mix of rules
  //  reaches it, what each rule alone would give and DeedOwl's later day "to be safe*"; T32-F1: "is" for a day not yet past.)
  if (caHoaCivil(e)) {
    const next = caHoaNextDay(e); const r = caHoaRule(e); const name = caWindowDayName(e)?.name ?? 'a holiday';
    const on = next === today ? ', today' : '';
    if (today <= e) return r.civ ? { until: `${prettyDay(e)}, ${name}, ${orUntil} the next business day, ${prettyDay(next)}${((a) => (a ? ` (${a})` : ''))(caHoaAlso(e, today).join(', and '))}, if Civ. Code 10 applies*`, why: '' } : { until: `${prettyDay(e)}, ${name}, or to be safe until ${prettyDay(next)}*`, why: `${r.moves}, so DeedOwl counts to ${r.to.replace(/,$/, '')}*.` };
    return r.civ ? { until: `the next business day, ${prettyDay(next)}${on}`, why: `The period’s last day, ${prettyDay(e)}, was ${caHoaWas(e, today)} (Civ. Code 10*).` } : { until: `${prettyDay(next)}${on}, to be safe*`, why: `The period’s last day, ${prettyDay(e)}, was ${name}, and ${r.moves}, so DeedOwl counts to ${r.to.replace(/,$/, '')}*.` };
  }
  const next = caNextCourtDay(e);
  if (!next) return { until: prettyDay(e), why: '' };
  return today <= e ? { until: `${prettyDay(e)}, ${caEndWas(e)}, ${orUntil} the next court day, ${prettyDay(next)}, if CCP 12a applies*`, why: '' } : { until: `the next court day, ${prettyDay(next)}${next === today ? ', today' : ''}`, why: `The period’s last day, ${prettyDay(e)}, was ${((w) => (w.endsWith(')') ? `${w.slice(0, -1)}; CCP 12a*)` : `${w} (CCP 12a*)`))(caEndWas(e))}.` };
};
/** X1b (TX1-F3, TX1-F4): a deal the reader sold while its redemption period still runs, outside California's court and HOA
 *  sales (they keep their own steps): a certificate-first sale (a Nevada court or HOA sale, an Arizona or Utah court sale, an
 *  IRS sale in any state) or a Texas tax or HOA sale (deed first, then the owner's redemption). At Owned, through the
 *  period's last day (an Arizona or Utah closed-day end: through the day it may run to): its end, the last day it may run,
 *  and the day it was sold; undefined otherwise. After that, the ended step asks whether anyone redeemed. */
export const soldWaitEnd = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }, p: PacketData, now: Date, stage: DealStage): { end: string; last: string; on: string } | undefined => {
  const sold = soldOf(d);
  if (stage !== 'owned' || !sold || !d.id || wayOf(d) === 'lien' || redeemedIn(p) || (d.state === 'CA' && (d.kind === 'court' || d.kind === 'hoa'))) return undefined;
  if (ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT)) return undefined;
  let end = ''; let last = '';
  if (certificateFirst(d)) { end = redemptionEnd({ ...d, state: d.state ?? 'NV' }, p); last = azutClosedEnd(d, p)?.next || end; }
  else if (txRedemption(d)) { end = txRedemptionEnd(d, p).end; last = end; }
  if (!end) return undefined;
  return last >= dayOf(d, now) && sold.on <= last ? { end, last, on: sold.on } : undefined;
};
/** X1b (TX1-F3, TX1-F4): who may redeem such a sale, and for how long, in each state's law. */
const soldWaitBasis = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }): string => d.kind === 'irs' ? 'an IRS sale is subject to redemption for 180 days (26 U.S.C. 6337(b))'
  : d.state === 'NV' && d.kind === 'hoa' ? 'a Nevada HOA foreclosure sale is subject to redemption for 60 days (NRS 116.31166(3))'
  : d.state === 'NV' ? 'a Nevada sheriff’s sale is subject to redemption for 1 year (NRS 21.200, 21.210)'
  : d.state === 'AZ' ? 'an Arizona sheriff’s sale is subject to redemption (A.R.S. 12-1282)'
  : d.state === 'UT' ? 'a Utah sheriff’s sale is subject to redemption for 180 days (URCP 69C(d))'
  : txRedemptionRule(d) === 'long' ? 'a Texas tax sale of the owner’s homestead, land designated for agricultural use or a mineral interest is subject to redemption for 2 years after your deed was recorded (Tax Code 34.21(a))'
  : txRedemptionRule(d) === 'short' ? 'a Texas tax sale is subject to redemption for 180 days after your deed was recorded (Tax Code 34.21(e))'
  : txRedemptionRule(d) === 'condo' ? 'a Texas condo assessment-lien sale is subject to redemption for 90 days (Property Code 82.113(g))'
  : 'a Texas HOA foreclosure sale is subject to redemption by the owner or a lienholder (Property Code 209.011(b))';
/** X1b (TX1-F4): after a Texas HOA sale, the law's bar on a transfer during the period (subdivision: Property Code 209.011(c);
 *  condominium: the last sentence of 82.113(g)). */
const soldWaitBar = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }): string => (txRedemption(d) && (txRedemptionRule(d) === 'subdivision' || txRedemptionRule(d) === 'condo') ? ` Texas law bars a transfer during the redemption period to anyone but a redeeming owner (Property Code ${txRedemptionRule(d) === 'condo' ? '82.113(g)' : '209.011(c)'}).` : '');
/** X1c (TX2-F3): after an Arizona sheriff's sale, the junior lien creditors' turns that follow the owner's period (A.R.S.
 *  12-1282(C)): the deed comes only after them (12-1286(A)). '' for other sales. */
const soldWaitThen = (d: Pick<Deal, 'kind'> & { state?: Deal['state'] }): string => (d.state === 'AZ' && d.kind === 'court' ? /* (X1r, CL17-2: one name) */ ', then each later lien creditor, one after another, in a 5-day turn each (A.R.S. 12-1282(C))' : '');
/** X1b (TX1-F3): until when, in words: an Arizona or Utah closed-day end names both days, as its wait step does. */
const soldWaitUntil = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }, p: PacketData, e: { end: string; last: string }, today: string): string => {
  const z = e.last !== e.end ? azutClosedEnd(d, p) : undefined;
  if (!z) return prettyDay(e.end);
  return today <= z.end ? `${prettyDay(z.end)}, ${azutWas(d.state, z.end, true)}, or ${azutNextWords(d.state)}, ${prettyDay(z.next)}${azutSkipNote(d.state, z.end, z.next)}, if ${d.state === 'AZ' ? /* (X1l, CC11-3: 1-303 is what moves it past a Saturday) */ 'A.R.S. 1-303' : 'Utah Code 68-3-7(2)'} applies*` : `${azutNextWords(d.state)}, ${prettyDay(z.next)}${z.next === today ? ', today' : ''} (its last day, ${prettyDay(z.end)}, was ${azutWas(d.state, z.end, false, z.next)}; ${azutLaw(d.state)}*)`;
};
/** X1b (TX1-F3, TX1-F4): the step for soldWaitEnd's deal, as California's ca-hoa-sold: the buyer's title is the attorney's
 *  question, and a redemption made before the end is answered here ("Someone redeemed it after I sold it: settle the
 *  money"). Once "I asked my attorney" is marked, the step stays as the wait, with that answer, until the period ends. */
function soldWaitTask(d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask | undefined {
  const e = soldWaitEnd(d, p, now, stage);
  if (!e) return undefined;
  const n = d.name || 'this property';
  const who = txRedemption(d) && txRedemptionRule(d) !== 'subdivision' ? (txRedemptionRule(d) === 'condo' ? 'the owner' : 'the former owner') : /* (X1c, TX2-F3) */ d.state === 'AZ' && d.kind === 'court' ? 'the former owner' : 'someone';
  const until = soldWaitUntil(d, p, e, dayOf(d, now)) + soldWaitThen(d);
  const asked = ticked(p, CA_COURT_TITLE_ASKED);
  return task({ key: 'sold-wait', headSplit: true, href: packetHref(d, 'dates'), support: [L.pro('attorney')], done: false, advance2: redeemButton(d),
    label: asked ? `You sold ${n} on ${prettyDay(e.on)}, and ${soldWaitBasis(d)}: ${who} may still redeem until ${until}.${soldWaitBar(d)} Once the period ends, Your next action asks whether anyone redeemed.`
      : `Ask your attorney what your sale of ${n} on ${prettyDay(e.on)} means for your buyer’s title*: ${soldWaitBasis(d)}, so ${who} may still redeem until ${until}.${soldWaitBar(d)} Once the period ends, Your next action asks whether anyone redeemed.`,
    produces: asked ? 'the period’s end on its calendar; if someone redeems before then, the redemption money settled, with your attorney' : 'your attorney’s answer on your buyer’s title, noted in its deal packet',
    ...(asked ? {} : { answer: true, record: { label: 'I asked my attorney: mark it', row: { when: dayOf(d, now), what: CA_COURT_TITLE_ASKED, who: 'Me', resolved: true }, replace: true } }) });
}
/** X1b (TX1-F3, TX1-F4): the stage line for such a deal ('' otherwise); a sold Texas tax or HOA deal whose period ended
 *  unanswered too, since its next step asks whether anyone redeemed. */
const soldWaitLine = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind']; plan?: Deal['plan'] }): string => {
  if (!d.id || !d.kind) return '';
  const dd = { ...d, kind: d.kind }; const p = loadPacket(`analyzed:${d.id}`); const now = new Date();
  const e = soldWaitEnd(dd, p, now, 'owned');
  if (e) return `You sold it on ${prettyDay(e.on)}, before its redemption period ends: ${txRedemption(dd) && txRedemptionRule(dd) !== 'subdivision' ? 'the former owner' : /* (X1c, TX2-F3) */ dd.state === 'AZ' && dd.kind === 'court' ? 'the former owner' : 'someone'} may still redeem until ${soldWaitUntil(dd, p, e, dayOf(d, now))}${soldWaitThen(dd)}. See the next step, below.`;
  const so = soldOf(d);
  if (!so || stageOf(d as Deal) !== 'owned' || !txRedemption(dd) || redeemedIn(p)) return '';
  const t = txWaitTask(dd as Deal, p, now, '');
  const end = txRedemptionEnd(dd, p).end;
  return !t || t.done ? '' : !end ? `You sold it on ${prettyDay(so.on)}, and the former owner can still redeem it: enter the ${['long', 'short'].includes(txRedemptionRule(dd)) ? 'date your deed was recorded' : 'Sale day'} in Key dates, so the redemption period’s end can be worked out (see the next step, below).` : end < dayOf(d, now) ? `You sold it on ${prettyDay(so.on)}. Its redemption period ended ${prettyDay(end)}: find out whether anyone redeemed (see the next step, below).` : '';
};
/** calows21, T29-F2: the stage line for caHoaSoldEnd's deal ('' otherwise): the sale named, not the unsold certificate line. */
const caHoaSoldLine = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind']; plan?: Deal['plan'] }): string => {
  if (!d.id || d.state !== 'CA' || d.kind !== 'hoa') return '';
  const p = loadPacket(`analyzed:${d.id}`);
  const e = caHoaSoldEnd(d, p, new Date(), 'owned', true);
  if (!e) return '';
  return `${caHoaNextDay(e) ? `You sold it on ${prettyDay(soldOf(d)!.on)}, while the redemption period may still run: someone may still redeem until ${caHoaUntil(e, dayOf(d, new Date()))}.` : `You sold it on ${prettyDay(soldOf(d)!.on)}, before the redemption period ends (${prettyDay(e)}): someone may still redeem until then.`} ${ticked(p, CA_COURT_TITLE_ASKED) ? 'Once it ends, Your next action asks whether anyone redeemed.' : 'See the next step, below.'}`;
};
/** calows17: the stage line at Owned while caSoldAnsweredTask leads ('' otherwise): short, pointing at the step. */
const caSoldAnsweredLine = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind']; plan?: Deal['plan'] }): string => {
  if (d.state === 'CA' && d.kind === 'hoa') return caHoaSoldLine(d);
  if (!d.id || d.state !== 'CA' || d.kind !== 'court') return '';
  const sold = soldOf(d);
  if (!sold) return '';
  const full = loadDeals().find((x) => x.id === d.id);
  const k = full ? dealNextTask(full).key : '';
  if (k === 'ca-court-sold-yes') return `You sold it on ${prettyDay(sold.on)}, and the sale was subject to redemption: someone may still redeem until the period ends. See the next step, below.`;
  if (k === 'ca-court-sold-no') return `You sold it on ${prettyDay(sold.on)}, and the sale had no redemption period: get your deed of sale if you don’t have it. See the next step, below.`;
  // (calows18, CL26-2: after "I asked my attorney", while the period may still run: what comes next, and when.)
  const p = loadPacket(`analyzed:${d.id}`);
  if (caCourtAnswer(d.id) !== 'yes' || !ticked(p, CA_COURT_TITLE_ASKED) || ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT) || redeemedIn(p)) return '';
  const pw = caPickWindow(full ?? d);
  if (pw) return `You sold it on ${prettyDay(sold.on)}, and the sale was subject to redemption: ${caWindowEnds(d, pw)}. See the next step, below.`;
  const e = full ? beforeDeed(full) : '';
  return e === 'unknown' ? `You sold it on ${prettyDay(sold.on)}, and the sale was subject to redemption: enter the Sale day in Key dates, so the period’s end can be worked out.`
    : e && e >= dayOf(d, new Date()) ? `You sold it on ${prettyDay(sold.on)}, and the sale was subject to redemption: once the period ends (see Key dates), Your next action asks whether anyone redeemed.` : '';
};
export const caCourtTypedEnd = (d: { id?: string }, e: string): string => {
  if (!d.id || !e || e === 'unknown') return '';
  const t = loadPacket(`analyzed:${d.id}`).dates.find((x) => sameDate(x, 'Redemption period ends') && !!x.when)?.when;
  return t === e ? e : '';
};
/** The "Move it to Owned" caution (StageSelect) for a California court sale whose notice-of-sale question is open, given
 *  `wait`, its beforeDeed: conditional, with the end's date only if the reader typed it (calows15, T23-F3). '' otherwise. */
export const caCourtMoveCaution = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }, wait: string): string => {
  // (calows17, C25-F1: a 3-month end that has passed while the debt-paid question is open: both ends, conditionally.)
  const pb = wait ? caPickBetween(d) : undefined;
  if (pb) return `If the sale paid off the judgment with interest and costs, the redemption period ended on ${prettyDay(pb.three)}; if not, it runs until ${prettyDay(pb.year)} (Your next action asks which). Remodeling or a sale before it ends puts that money at risk if someone redeems.*`;
  if (!wait || !caCourtAsking(d)) return '';
  const typed = caCourtTypedEnd(d, wait);
  const ask = `Check the notice of sale first${soldOf(d) ? '' : ' (Your next action)'}. If it says the sale is subject to redemption,`;
  return wait === 'unknown' ? `${ask} someone may still redeem: remodeling or a sale before you have the deed puts that money at risk if someone redeems.*`
    : wait < dayOf(d, new Date()) ? ((pw) => (pw ? `${ask} ${caWindowEnds(d, pw)}. Remodeling or a sale before it ends puts that money at risk if someone redeems.*` : `${ask} the redemption period has ended (see Key dates): confirm no one redeemed and get the deed first.`))(caPickWindow(d))
    : `${ask} the redemption period runs ${typed ? `until ${prettyDay(typed)}` : caCourtEndWords(d)}, and remodeling or a sale before it ends puts that money at risk if someone redeems.*`;
};
/** The stage line while a California court sale's notice-of-sale question is open (caCourtAsking), at Certificate of sale
 *  recorded and at Owned (calows14, CL22-2: it points at the question, which gives the 1 year / 3 months detail, and keeps
 *  only the money-at-risk warning; C22-F1: remodeling, since a redemption repays reasonable repairs, CCP 729.060(b)(2)).
 *  Sold (T22-F3): the steps no longer ask the question, so the line says both outcomes, conditionally. (calows15, CL23-2:
 *  an end that has passed says so, as Key dates does; CL23-1, T23-F2 and C23-F1: a sold deal is told about the sale it
 *  made, with a step, and the end's date only if the reader typed it.) */
function caCourtOpenLine(d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }): string {
  const e = beforeDeed(d);
  const past = !!e && e !== 'unknown' && e < dayOf(d, new Date());
  const sold = soldOf(d);
  // (calows18, T26-F2: a "debt paid" pick's 3-month end passed, the 1-year end not: both ends.)
  const pw = past ? caPickWindow(d) : undefined;
  if (!sold) return pw
    ? `Check the notice of sale first (the next step, below). If the sale is subject to redemption, ${caWindowEnds(d, pw)}: remodeling or a sale before it ends puts that money at risk if someone redeems*.`
    : past
    ? 'Check the notice of sale first (the next step, below). If the sale is subject to redemption, the redemption period has ended (see Key dates): find out whether anyone redeemed before you remodel or sell*.'
    : 'Check the notice of sale first (the next step, below). If the sale is subject to redemption, remodeling or a sale before the redemption period ends puts that money at risk if someone redeems*.';
  const typed = caCourtTypedEnd(d, e);
  // (The steps ask the question itself only if the deal was moved back to the certificate stage after it was sold.)
  const asks = caCourtAsksNow(d.id);
  const cert = caCourtCertIn(d);
  // (calows16, CL24-5: when the step below carries the answers, the line only points at it; the long form stays where none follows.)
  if (!asks && caSoldStepLeads(d)) return cert
    ? `You sold it on ${prettyDay(sold.on)}: your certificate of sale means the sale was subject to redemption (CCP 729.040)${past && !pw ? ', and the period has ended' : ''}. See the next step, below.`
    : `You sold it on ${prettyDay(sold.on)}: check the notice of sale now (the next step, below)${past ? ' to see whether the sale was subject to redemption' : ': if the sale was subject to redemption, someone may still redeem'}.`;
  const lead = `You sold it on ${prettyDay(sold.on)}${past || typed ? '' : caSoldWhen(d, sold.on, e)}: check the notice of sale now${asks ? ' (the next step, below)' : ''}.`;
  // (calows16, C24-F2: a certificate of sale marked settles it, CCP 729.040.)
  const no = cert ? ' You marked the certificate of sale recorded, and a certificate is issued only for such a sale (CCP 729.040).' : ' If it doesn’t, there was no redemption period, and the levying officer gives you a deed of sale (CCP 701.660).';
  return past
    ? `${lead} If it says the sale was subject to redemption, ${typed ? `the redemption period ended on ${prettyDay(typed)}` : pw ? caWindowEnds(d, pw) : caPickPast(d) ? `the redemption period has ended, ${caPastEnds(caPickPast(d)!)}` : `the redemption period has ended (${caCourtEndWords(d)})`}: find out ${pw ? 'which, and ' : ''}whether anyone redeemed.${no}${caSoldTitle(d, e)}`
    : `${lead} If it says the sale was subject to redemption, someone may still redeem (the period runs ${typed ? `until ${prettyDay(typed)}` : caCourtEndWords(d)}): ask your attorney what that means for your buyer’s title*.${no}`;
}
/** calows16, B15-e: a California court sale the notice says is subject to redemption, on a rent or commercial plan, while the
 *  follow-up (did the sale pay off the judgment?) is open: the stage line gives the rule, not the 1-year planning date. */
function caPaidOpenLine(d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }, stage: 'closed' | 'owned'): string {
  // (Not on a sold deal, whose steps don't ask the follow-up.)
  if (!d.id || d.state !== 'CA' || d.kind !== 'court' || !d.plan || d.plan === 'flip' || soldOf(d)) return '';
  const p = loadPacket(`analyzed:${d.id}`);
  if (!caCourtPaidTask(d as Deal, p, new Date(), '')) return '';
  const e = beforeDeed(d);
  // (calows17, C25-F1: "ended" only once the 1-year end, counted from the Sale day whatever was picked, has passed.)
  const sd = saleDayIs(d);
  const today = dayOf(d, new Date());
  if (e && e !== 'unknown' && e < today && (!sd || monthsAfter(sd, 12) < today)) return 'The redemption period has ended, whether it was 1 year or 3 months (the next step, below, asks which): find out whether anyone redeemed, then get the deed.';
  // (calows18, CL26-5: a "debt paid" pick's 3-month end passed, the 1-year end not: that half in the past tense.)
  const pw = caPickBetween(d);
  if (pw) return stage === 'closed'
    ? `A certificate of sale first: insure and maintain it. ${cap(caWindowEnds(d, pw))} (the next step, below, asks which); remodeling before it ends and you have the deed puts that money at risk if someone redeems*.`
    : `You hold a certificate of sale, not the deed: ${caWindowEnds(d, pw)} (the next step, below, asks which). Remodeling or a sale before the deed puts that money at risk if someone redeems.*`;
  return stage === 'closed'
    ? `A certificate of sale first: insure and maintain it. The redemption period runs ${CA_COURT_END_WORDS} (the next step, below, asks which); remodeling before it ends and you have the deed puts that money at risk if someone redeems*.`
    : `You hold a certificate of sale, not the deed: the redemption period runs ${CA_COURT_END_WORDS} (the next step, below, asks which). Remodeling or a sale before the deed puts that money at risk if someone redeems.*`;
}
/** calows17, C25-F1: the debt-paid follow-up open (caPaidOpenLine's deal) with an earlier Fix and sell "debt paid" pick and no
 *  typed end, after the 3-month end but before the 1-year end, both counted from the Sale day: the 3-month end the steps use
 *  has passed, but the period runs a year if the sale didn't pay off the judgment. Both days then, else undefined. */
export const caPickBetween = (d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; plan?: Deal['plan'] }): { three: string; year: string } | undefined => {
  if (!d.id || d.state !== 'CA' || d.kind !== 'court' || !d.plan || d.plan === 'flip' || soldOf(d) || caCourtMonths(d) !== 3) return undefined;
  const p = loadPacket(`analyzed:${d.id}`);
  if (p.dates.some((x) => sameDate(x, 'Redemption period ends') && !!x.when) || !caCourtPaidTask(d as Deal, p, new Date(), '')) return undefined;
  const sd = saleDayIs(d);
  if (!sd) return undefined;
  const today = dayOf(d, new Date());
  const three = monthsAfter(sd, 3);
  const year = monthsAfter(sd, 12);
  return three < today && year >= today ? { three, year } : undefined;
};
/**
 * calows18, T26-F2: a rent or commercial California court sale whose 3 months come only from the Fix and sell "debt paid"
 * pick (no answer in its packet), with a Sale day and no date or tick on its "Redemption period ends" row, after the 3-month
 * end and on or before the 1-year end, both counted from the Sale day: the pick is the reader's own estimate, so the period
 * may still run (CCP 729.030). caPickBetween is its unsold, "Yes"-answered case. Both days then, else undefined.
 */
export const caPickWindow = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }): { three: string; year: string } | undefined => {
  const w = caPickDays(d);
  const today = dayOf(d, new Date());
  return w && w.three < today && w.year >= today ? w : undefined;
};
/** caPickWindow's deal, with both days, whatever today is (undefined otherwise). */
const caPickDays = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }): { three: string; year: string } | undefined => {
  if (!d.id || d.state !== 'CA' || d.kind !== 'court' || !d.plan || d.plan === 'flip' || caCourtMonths(d) !== 3 || caCourtPaidAnswer(d.id) || caCourtAnswer(d.id) === 'no') return undefined;
  const p = loadPacket(`analyzed:${d.id}`);
  if (p.dates.some((x) => sameDate(x, 'Redemption period ends') && (!!x.when || !!x.resolved)) || ticked(p, DEED_AFTER_WAIT) || redeemedIn(p)) return undefined;
  const sd = saleDayIs(d);
  return sd ? { three: monthsAfter(sd, 3), year: monthsAfter(sd, 12) } : undefined;
};
/** calows19, T27-F4: caPickWindow's sold deal marked "Yes", on or before the 3-month end: Key dates names both ends. */
export const caPickAhead = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }): { three: string; year: string } | undefined => {
  const w = caPickDays(d);
  return w && soldOf(d) && caCourtAnswer(d.id) === 'yes' && w.three >= dayOf(d, new Date()) ? w : undefined;
};
/** calows19, CL27-3: caPickWindow's deal after the 1-year end: both ends have passed, and which one applied isn't known. */
export const caPickPast = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }): { three: string; year: string } | undefined => {
  const w = caPickDays(d);
  return w && w.year < dayOf(d, new Date()) ? w : undefined;
};
/** calows19, CL27-3: both ends, after both have passed, as one clause ("on … if …, or on … if not"). */
export const caPastEnds = (w: { three: string; year: string }): string => `on ${prettyDay(w.three)} if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or on ${prettyDay(w.year)} if not`;
/** The stage line once the redemption end the steps use has passed (calows19, CL27-3: a "debt paid" pick's, both ends). */
//  (A pick window that no other line covers, such as a sale recorded at the certificate stage: both ends, as everywhere else.)
const caEndedLine = (d: { kind?: Deal['kind']; state?: Deal['state']; id?: string; plan?: Deal['plan'] }, on: string): string => /* (X1b, TX1-F2: an Arizona or Utah court sale's closed-day end, while it may still run) */ ((z) => (z && on < dayOf(d, new Date()) && dayOf(d, new Date()) <= z.next ? `The redemption period’s last day, ${prettyDay(z.end)}, was ${azutWas(d.state, z.end, false, z.next)}, so it may run to ${prettyDay(z.next)}${z.next === dayOf(d, new Date()) ? ', today' : ''}*: after that day, find out whether anyone redeemed, then get the deed.` : ''))(d.id && d.kind ? azutClosedEnd({ ...d, kind: d.kind }, loadPacket(`analyzed:${d.id}`)) : undefined) || ((pw, pp) => (pw ? `${cap(caWindowEnds(d, pw))}: find out which, and whether anyone redeemed, then get the deed.` : pp ? `The redemption period has ended, ${caPastEnds(pp)}: find out whether anyone redeemed, then get the deed.` : `The redemption period ended on ${/* (X1t, Utah owner note: a Utah court sale's closed last day, once the day it may run to has passed too: that day, to be safe, as Arizona's stage line says it) */ ((w) => (d.state === 'UT' && w.endsWith(`(its last day was ${prettyDay(on)})`) ? w : prettyDay(on)))(azSafeEndWords(d))}: find out whether anyone redeemed, then get the deed.`) + /* (calows23, CL31-5) */ (d.id ? caEndedSold(d, loadPacket(`analyzed:${d.id}`), on) : ''))(caPickWindow(d), caPickPast(d));
/** calows18: the pick, named where both ends are given. */
// (calows19, CL27-2: "earlier", since a rent or commercial plan doesn't show Fix and sell; the debt-paid question says where it was made.)
const caPickWords = (_d: { id?: string }): string => 'your earlier “debt paid” pick';
/** calows18, T26-F2: both ends, as one clause that follows "If it does," or "If the sale is subject to redemption,". */
export const caWindowEnds = (d: { id?: string }, w: { three: string; year: string }): string => `the redemption period ended on ${prettyDay(w.three)} if the sale paid off the judgment with interest and costs (${caPickWords(d)}), or runs until ${prettyDay(w.year)} if not`;
/** calows21, CL29-1: caWindowEnds with each end's period named, as the step's answer buttons name them. */
const caWindowEndsP = (d: { id?: string }, w: { three: string; year: string }): string => `the redemption period ended on ${prettyDay(w.three)} (3 months) if the sale paid off the judgment with interest and costs (${caPickWords(d)}), or runs until ${prettyDay(w.year)} (1 year) if not`;
/** calows21, CL29-3: the same, as last days, when a CCP 12a note follows (no "ended" beside "may still run today"). */
const caWindowLastDays = (d: { id?: string }, w: { three: string; year: string }): string => `the redemption period’s last day fell on ${prettyDay(w.three)} (3 months) if the sale paid off the judgment with interest and costs (${caPickWords(d)}), or falls on ${prettyDay(w.year)} (1 year) if not`;
/** calows21, CL29-1: the pick window's "3 months" answer, with its end, as the "1 year" answer names its own (`last`: as the
 *  text names it while a CCP 12a note says the period may still run, CL29-3). */
const caThreeTick = (w: { three: string }, last = false): string => `It was 3 months (${last ? 'last day' : 'ended'} ${prettyDay(w.three)}), and no one redeemed: mark it handled`;
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
/** calows18, CL26-5 and T26-F2: the Key dates row for caPickWindow's end: two short dated clauses (the date column is the 3-month end). */
export const caPickRowName = (d: { id?: string }, w: { three: string; year: string }, cert: boolean): string => `Redemption period ends if the sale paid off the judgment with interest and costs (${caPickWords(d)}); if not, ${prettyDay(w.year)}${cert ? ' (your certificate of sale states which)' : ''}`;
/** calows18, C26-F3: a California court sale's redemption end, or an HOA sale's 90 days, whose last day was a Saturday, Sunday or
 *  court holiday, until the next court day has passed: CCP 12a extends a period the law sets to the next day that isn't one.
 *  Whether that reaches a redemption period is a legal question, so it's asterisked, as the Nevada note is (nvNextDayNote). */
const caNextCourtDayNote = (end: string, today: string, months?: 3 | 12, short = false): string => {
  const t = new Date(`${end}T12:00:00Z`);
  const off = (x: Date) => x.getUTCDay() === 0 || x.getUTCDay() === 6 || caCourtHoliday(x.toISOString().slice(0, 10));
  if (!off(t)) return '';
  const n = new Date(t); do { n.setUTCDate(n.getUTCDate() + 1); } while (off(n));
  const next = n.toISOString().slice(0, 10);
  if (today > next) return '';
  const was = t.getUTCDay() === 6 ? 'a Saturday' : t.getUTCDay() === 0 ? 'a Sunday' : (/* (calows20, C28-F1: March 31 in a year the courts observed Farmworkers Day on another day: the statute's day, named) */ caFarmworkersMoved(end) ? 'Farmworkers Day (Gov. Code 6700)' : 'a court holiday');
  const moved = caFarmworkersMoved(end);
  // (calows19, CL27-1: one sentence, put before what to ask and press; T27-F5: named as one period's end whenever the
  //  steps don't know which period applies. `short`: a clause for the long question-open step.)
  // (calows20, CL28-3: the long question-open step's own sentence, after the period's ends and before "From <day>, ask…".)
  // (calows21, C29-F1 and CL29-4: the courts' own day for it comes after every day this note shows, so it's in the present
  //  tense, and it's with the legal question rather than set against the extension; the short form cites once.)
  if (short && months) return `If it was ${months === 3 ? '3 months' : '1 year'}, it may ${next === today ? `still run today, ${prettyDay(next)}` : `run to ${prettyDay(next)}`}, since its last day was ${moved ? 'Farmworkers Day (Gov. Code 6700; CCP 12a*)' : `${was} (CCP 12a*)`}.`;
  return `${months ? `If it was ${months === 3 ? '3 months' : '1 year'}, its last day, ${prettyDay(end)}, was ${was}` : `The redemption period’s last day, ${prettyDay(end)}, was ${was}`}, so it may run to the next court day, ${prettyDay(next)}${next === today ? ', today' : ''} (CCP 12a; ${moved ? `the courts close for it on ${prettyDay(moved)}, so ` : ''}whether it applies is a legal question*).`;
};
/** calows22, T30-F2: the next court day after a redemption end that is a Saturday, Sunday or court holiday ('' if it isn't one). */
const caNextCourtDay = (end: string): string => {
  const off = (x: Date) => x.getUTCDay() === 0 || x.getUTCDay() === 6 || caCourtHoliday(x.toISOString().slice(0, 10));
  const t = new Date(`${end}T12:00:00Z`);
  if (!off(t)) return '';
  do { t.setUTCDate(t.getUTCDate() + 1); } while (off(t));
  return t.toISOString().slice(0, 10);
};
/** calows23, C31-F1: the next business day after a California HOA's 90th day (Civ. Code 5715(b)) that is a Saturday, Sunday,
 *  court holiday (CCP 12a, 135) or Civil Code-only holiday (Civ. Code 7, 10: Gov. Code 6700 days that CCP 135 leaves out,
 *  caCivilOnlyHoliday), skipping all of them ('' if the 90th day is none of them). */
const caHoaNextDay = (end: string): string => {
  const off = (x: Date) => x.getUTCDay() === 0 || x.getUTCDay() === 6 || caCourtHoliday(x.toISOString().slice(0, 10)) || caCivilOnlyHoliday(x.toISOString().slice(0, 10));
  const t = new Date(`${end}T12:00:00Z`);
  if (!off(t)) return '';
  do { t.setUTCDate(t.getUTCDate() + 1); } while (off(t));
  return t.toISOString().slice(0, 10);
};
/** calows23, C31-F1: whether a Civil Code-only holiday moves an HOA's end past where CCP 12a alone would (the 90th day is
 *  one, or one falls before the next court day); otherwise the CCP 12a words stay as they were. */
const caHoaCivil = (end: string): boolean => !!caHoaNextDay(end) && caHoaNextDay(end) !== caNextCourtDay(end);
/** calows23, C31-F1: such an end named, with each weekday holiday after it up to the next business day: "Columbus Day, a
 *  state holiday", "a Sunday, and Sep 10, 2029, is the Monday after Admission Day, a state holiday" (calows24, T32-F1: each
 *  later day "was" only once it's before `today`, else "is"). */
const caHoaWas = (end: string, today: string): string => [caWindowDayName(end)?.name ?? 'a holiday', ...caHoaAlso(end, today)].join(', and ');
/** calows23, C31-F1: the weekday holidays after such an end, before its next business day: "Oct 11, 2027, is Columbus Day, …". */
const caHoaAlso = (end: string, today: string): string[] => {
  const next = caHoaNextDay(end);
  const also: string[] = [];
  for (const t = new Date(`${end}T12:00:00Z`); next;) {
    t.setUTCDate(t.getUTCDate() + 1);
    const day = t.toISOString().slice(0, 10);
    if (day >= next) break;
    const n = t.getUTCDay() === 0 || t.getUTCDay() === 6 ? undefined : caWindowDayName(day);
    if (n) also.push(`${prettyDay(day)}, ${day < today ? 'was' : 'is'} ${n.name}`);
  }
  return also;
};
/** calows24, C32-F1: a Civil Code holiday (Civ. Code 7): every Sunday and every Gov. Code 6700 holiday DeedOwl works out,
 *  on any day of the week. Not a Saturday as such (Civ. Code 9 leaves it a business day), and not a court-only holiday. */
const caCivHoliday = (day: string): boolean => {
  const t = new Date(`${day}T12:00:00Z`);
  if (t.getUTCDay() === 0) return true;
  if (t.getUTCDay() === 6) return caCivilOnlyHoliday(day) || /-(01-01|02-12|03-31|06-19|07-04|11-11|12-25)$/.test(day);
  const n = caWindowDayName(day);
  return !!n && !n.court;
};
/** calows24, C32-F1: the day Civ. Code 10 alone would run a period ending on `end` to (`end` itself if it isn't a holiday). */
const caCiv10Day = (end: string): string => {
  const t = new Date(`${end}T12:00:00Z`);
  while (caCivHoliday(t.toISOString().slice(0, 10))) t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};
/** calows24, C32-F1: for an HOA end that caHoaCivil moves, whether Civ. Code 10 alone gives DeedOwl's next business day
 *  (`civ`), else what each rule that moves it alone would give: "CCP 12a would run it to Oct 11, 2027, Columbus Day, a
 *  state holiday" (CCP 12a, 135 skip Saturdays and court holidays only; Civ. Code 10 skips Sundays and state holidays only). */
const caHoaRule = (end: string): { civ: boolean; moves: string; to: string } => {
  const next = caHoaNextDay(end);
  const civ = caCiv10Day(end);
  if (civ === next) return { civ: true, moves: '', to: 'the next business day' };
  const ccp = caNextCourtDay(end) || end;
  // (calows25, C34-F1: Civ. Code 9 makes a Saturday a business day, but Gov. Code 6702 makes its afternoon a holiday for
  //  public offices, so a Civ. Code 10 end on a Saturday is hedged, and DeedOwl's later day is named by its weekday, not
  //  called "the next business day" after a day the Civil Code calls one.)
  const sat = civ > end && new Date(`${civ}T12:00:00Z`).getUTCDay() === 6;
  const part = (rule: string, day: string) => (rule === 'Civ. Code 10' && sat ? /* (xs1, CL35-2: the doubt in plain words) */ `Civ. Code 10 moves a holiday end to the next business day, and it’s unclear whether that’s Saturday, ${prettyDay(day)} (Civ. Code 9 makes Saturday a business day, but Gov. Code 6702 closes public offices on Saturday afternoons)` : `${rule} would run it to ${prettyDay(day)}${((x) => (x ? `, ${x}` : ''))(caWindowDayName(day)?.name ?? '')}`);
  return { civ: false, moves: [ccp > end ? part('CCP 12a', ccp) : '', civ > end ? part('Civ. Code 10', civ) : ''].filter(Boolean).join(', and '), to: sat ? `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(`${next}T12:00:00Z`).getUTCDay()]}, ${prettyDay(next)},` : 'the next business day' };
};
/** calows23, C31-F1: the HOA ended step's note when a Civil Code-only holiday moves the end (caHoaCivil), as
 *  caNextCourtDayNote words a weekend or court holiday ('' once the next business day has passed).
 *  calows24, CL32-1: its first sentence, the heading, says the period may still run and to wait; C32-F1: the rule named. */
const caHoaDayNote = (end: string, today: string, n: string): string => {
  const next = caHoaNextDay(end);
  if (!next || today > next) return '';
  const r = caHoaRule(end);
  return `The redemption period for ${n} may ${next === today ? `still run today, ${prettyDay(next)}: wait until after today` : `run to ${prettyDay(next)}: wait until after that day`} before you mark that no one redeemed. Its last day, ${prettyDay(end)}, was ${r.civ ? `${caHoaWas(end, today)}, so it may run to the next business day (Civ. Code 10; whether it applies is a legal question*)` : `${caWindowDayName(end)?.name ?? 'a holiday'}, and ${r.moves}, so DeedOwl counts to ${r.to} to be safe*`}.`;
};
/** calows24, CL32-5 and C32-F2: a California HOA's wait step, its law end not yet marked, through the day the hedge matters:
 *  the end as the sold step words it when it's a weekend or holiday (caHoaUntil), before the day, and the days DeedOwl
 *  doesn't work out. '' otherwise (the wait step keeps its words). */
const caHoaWaitLabel = (d: Deal, p: PacketData, now: Date, n: string): string => {
  if (d.state !== 'CA' || d.kind !== 'hoa' || ticked(p, 'Redemption period ends')) return '';
  const e = redemptionEnd(d, p);
  const today = dayOf(d, now);
  if (!e || e !== lawRedemptionEnd(d, p) || today > caHoaHedgeUntil(e)) return '';
  // (A heading that would still run over CA_HEAD_WORDS words says what to do and puts the dates after a colon.)
  // (calows25, CL34-2: a mix of rules: the heading names DeedOwl's safe date, and the next sentence says why.)
  if (!(caHoaNextDay(e) && today <= caHoaNextDay(e))) return `Wait out ${n}’s redemption period (ends ${prettyDay(e)}, ${waitWord(d)} after the sale). ${CA_HOA_DAYS_HEDGE}.`;
  const u = caHoaUntilParts(e, today, true); const rest = `${u.why ? `${u.why} ` : ''}${CA_HOA_DAYS_HEDGE}.`;
  return `${((w) => (words(taskHeadParts(`${w}. ${rest}`, n, 'CA')[0]) > CA_HEAD_WORDS ? `Wait out ${n}’s redemption period: it may run until ${u.until}` : w))(`Wait out ${n}’s redemption period until ${u.until}`)}. ${rest}`;
};
/** calows24, CL32-5: for the download's Next line, an unmarked California HOA law end not yet passed that is a weekend or
 *  holiday: until when someone may still redeem, as the wait step words it ('' otherwise). */
export const caHoaEndWords = (d: Deal, p: PacketData, today: string): string => {
  if (d.state === 'AZ' || d.state === 'UT') { /* (X1b, TX1-F2: an Arizona or Utah court sale's closed-day end, as its wait step words it) */ const z = ['closed', 'owned'].includes(stageOf(d)) ? azutClosedEnd(d, p) : undefined; return z && today <= z.end ? `${prettyDay(z.end)}, ${azutWas(d.state, z.end, true)}, or ${azutNextWords(d.state)}, ${prettyDay(z.next)}${azutSkipNote(d.state, z.end, z.next)}, if ${d.state === 'AZ' ? /* (X1l, CC11-3: 1-303 is what moves it past a Saturday) */ 'A.R.S. 1-303' : 'Utah Code 68-3-7(2)'} applies*` : ''; }
  if (d.state !== 'CA' || d.kind !== 'hoa' || ticked(p, 'Redemption period ends')) return '';
  const e = redemptionEnd(d, p);
  return e && e === lawRedemptionEnd(d, p) && today <= e && caHoaNextDay(e) ? caHoaUntil(e, today) : '';
};
/** calows25, CL34-3: on the days after a California HOA's 90th day that its period may still run (through DeedOwl's next
 *  business day, as the ended step's note says), that day ('' otherwise): the Key dates row and the download's Next line say
 *  the period may still run, not that it ended. Once that day has passed, they say "ended" as before. */
export const caHoaStillRuns = (d: Deal, p: PacketData, today: string): string => {
  if (d.state === 'AZ' || d.state === 'UT') return /* (X1b, TX1-F2: an Arizona or Utah court sale's closed-day end, the same way) */ azutStillRuns(d, p, today);
  // (X1c, item 19: a California court sale's plain law end (the notice question answered, no "debt paid" pick window) on a
  //  Saturday, Sunday or court holiday: through the next court day, as the ended step's CCP 12a note says.)
  if (d.state === 'CA' && d.kind === 'court') { if (!['closed', 'owned'].includes(stageOf(d)) || !caRedemption(d) || caCourtAsking(d) || caPickWindow(d) || caPickPast(d) || ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT) || redeemedIn(p)) return ''; const e = redemptionEnd(d, p); if (!e || e !== lawRedemptionEnd(d, p)) return ''; const next = caNextCourtDay(e); return next && e < today && today <= next ? next : ''; }
  if (d.state !== 'CA' || d.kind !== 'hoa' || !['closed', 'owned'].includes(stageOf(d)) || ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT) || redeemedIn(p)) return '';
  const e = redemptionEnd(d, p);
  if (!e || e !== lawRedemptionEnd(d, p)) return '';
  const next = caHoaNextDay(e);
  return next && e < today && today <= next ? next : '';
};
/** xs1, CL35-1: a California HOA's end DeedOwl moved to a later day, once that day has passed too (unmarked): that day, else ''. */
export const caHoaPastSafe = (d: Deal, p: PacketData, today: string): string => {
  if (d.state === 'AZ' || d.state === 'UT') return /* (X1b, TX1-F2) */ azutPastSafe(d, p, today);
  if (d.state !== 'CA' || d.kind !== 'hoa' || !['closed', 'owned'].includes(stageOf(d)) || ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT) || redeemedIn(p)) return '';
  const e = redemptionEnd(d, p);
  if (!e || e !== lawRedemptionEnd(d, p)) return '';
  const next = caHoaNextDay(e);
  return next && next > e && next < today ? next : '';
};
/** xs1, CL35-1: "ended N days ago (<DeedOwl's day>, to be safe*; its last day was <90th day>)", counted from DeedOwl's day. */
export const caHoaPastWords = (safe: string, law: string, today: string, short = false): string => { const n = Math.round((new Date(`${today}T12:00:00`).getTime() - new Date(`${safe}T12:00:00`).getTime()) / 864e5); return `ended ${n === 1 ? 'yesterday' : `${n} days ago`} (${prettyDay(safe)}, to be safe*${short ? '' : `; its last day was ${prettyDay(law)}`})`; };
/** calows24, C32-F2: the days DeedOwl's HOA end doesn't work out, on the wait and ended steps (as the 2924m guide rows say). */
/*  (calows25, CL34-4: conditional, with no "also", and on the ended step before what to mark: these days can fall in any
 *  month (the Eids move through the year), so it stays on every HOA wait and ended step.) */
const CA_HOA_DAYS_HEDGE = 'DeedOwl doesn’t work out Lunar New Year, Diwali, the two Eids or days the Governor or President appoints: if the end, or the day it would move to, falls on one, it may move later, so confirm it with whoever ran the sale*';
/** X1e (TX4-F5, as X1c's CLX3-2 for Arizona and Utah): a California HOA or court sale's saved, non-own "Redemption period ends"
 *  row whose date is the law's end, on the days after it that a closed last day lets the period run (CCP 12a, Civ. Code 10),
 *  and, for an HOA, after DeedOwl's later day: the ended step in the computed end's words (the CCP 12a or Civil Code 10 note
 *  led by "wait until after that day", then "ended yesterday (<day>, to be safe*…)"), with `wait` where it says to wait first.
 *  undefined otherwise (the saved row keeps its own words). */
const caSavedEndText = (d: Deal, p: PacketData, end: string, today: string, n: string, then: string): { text: string; wait: boolean } | undefined => {
  if (d.state !== 'CA' || !(d.kind === 'hoa' || (d.kind === 'court' && caRedemption(d) && !caCourtAsking(d) && !caPickWindow(d) && !caPickPast(d)))) return undefined;
  if (!['closed', 'owned'].includes(stageOf(d)) || ticked(p, 'Redemption period ends') || ticked(p, DEED_AFTER_WAIT) || redeemedIn(p)) return undefined;
  if (!end || end !== redemptionEnd(d, p) || end !== lawRedemptionEnd(d, p) || !(end < today)) return undefined;
  const civ = d.kind === 'hoa' && caHoaCivil(end);
  const dayNote = civ ? caHoaDayNote(end, today, n) : caNextCourtDayNote(end, today);
  const hedge = d.kind === 'hoa' && today <= caHoaHedgeUntil(end) ? CA_HOA_DAYS_HEDGE : '';
  const sold = caEndedSold(d, p, end);
  if (dayNote && !civ && caNextCourtDay(end)) return { text: `The redemption period for ${n} may ${caNextCourtDay(end) === today ? `still run today, ${prettyDay(today)}: wait until after today` : `run to ${prettyDay(caNextCourtDay(end))}: wait until after that day`} before you mark that no one redeemed. ${dayNote.replace(/^The redemption period’s last day/, 'Its last day')}${hedge ? ` ${hedge}.` : ''} After that day, ${then}.${sold}`, wait: true };
  if (dayNote) return { text: `${dayNote}${hedge ? ` ${hedge}.` : ''} After ${civ && caHoaNextDay(end) === today ? 'today' : 'that day'}, ${then}.${sold}`, wait: true };
  const sf = caHoaPastSafe(d, p, today);
  return sf ? { text: `The redemption period ${caHoaPastWords(sf, end, today)}: ${hedge ? then.replace('. If no one did', `. ${hedge}. If no one redeemed`) : then}.${sold}`, wait: false } : undefined;
};
/** calows24, C32-F2: the last day the hedge matters on the ended step: the first business day after the end DeedOwl counts. */
const caHoaHedgeUntil = (end: string): string => {
  const off = (x: Date) => x.getUTCDay() === 0 || x.getUTCDay() === 6 || caCourtHoliday(x.toISOString().slice(0, 10)) || caCivilOnlyHoliday(x.toISOString().slice(0, 10));
  const t = new Date(`${caHoaNextDay(end) || end}T12:00:00Z`);
  do { t.setUTCDate(t.getUTCDate() + 1); } while (off(t));
  return t.toISOString().slice(0, 10);
};
/** calows23, CL31-5: a California court or HOA deal sold before its redemption period ended (or on a day it may still have
 *  run), on its ended step and stage line: the sale and the attorney question, until "Asked my attorney…" is marked. A court
 *  sale's "debt paid" pick windows keep their own sentence (caSoldTitle). '' otherwise. */
const caEndedSold = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, p: PacketData, end: string): string => {
  const so = soldOf(d);
  if (!so || !end || !d.id || d.state !== 'CA' || (d.kind !== 'hoa' && d.kind !== 'court') || ticked(p, CA_COURT_TITLE_ASKED) || redeemedIn(p)) return '';
  if (d.kind === 'court' && (caPickWindow(d) || caPickPast(d))) return caSoldTitle(d, end);
  const last = (d.kind === 'hoa' ? caHoaNextDay(end) : caNextCourtDay(end)) || end;
  if (so.on > last) return '';
  return ` You sold it on ${prettyDay(so.on)}, ${so.on <= end ? 'before the period ended' : 'while it may still have run'}: ask your attorney what it means for your buyer’s title*.`;
};
/** calows22, T30-F2: what such an end is, in caNextCourtDayNote's words. */
const caEndWas = (end: string): string => ((t) => (t.getUTCDay() === 6 ? 'a Saturday' : t.getUTCDay() === 0 ? 'a Sunday' : caFarmworkersMoved(end) ? 'Farmworkers Day (Gov. Code 6700)' : 'a court holiday'))(new Date(`${end}T12:00:00Z`));
/** calows20, CL28-3: the first day after the next court day that follows a weekend or holiday end ('' if the end isn't one). */
const caAfterCourtDay = (end: string): string => {
  const off = (x: Date) => x.getUTCDay() === 0 || x.getUTCDay() === 6 || caCourtHoliday(x.toISOString().slice(0, 10));
  const t = new Date(`${end}T12:00:00Z`);
  if (!off(t)) return '';
  do { t.setUTCDate(t.getUTCDate() + 1); } while (off(t));
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};
/** calows19, T27-F1: on the "debt paid" pick window's ended step, the answer that the 1-year period applies and still runs:
 *  the debt-paid question's own "1 year" answer (with the notice-of-sale answer too while that question is open). */
const caOneYearRecord = (d: Deal, now: Date, year: string): PlanTask['record'] => {
  const today = dayOf(d, now);
  return { label: `It’s 1 year, so it runs until ${prettyDay(year)}: mark it`, row: { when: today, what: CA_COURT_PAID_NO, who: redeemAsk(d), resolved: true }, drops: [CA_COURT_PAID_YES, ...(caCourtAsking(d) ? [CA_COURT_RED_NO] : [])],
    ...(caCourtAsking(d) ? { also: [{ when: today, what: CA_COURT_RED_YES, who: 'The notice of sale', resolved: true }], renames: { from: 'Deed or certificate recorded', to: 'Certificate of sale recorded' } } : {}) };
};
/** calows19, T27-F1: the pick window's ended step: which buttons answer, once the sheriff's civil office has. */
const CA_PICK_PRESS = ', then press the answer that fits once they answer';
/** A paid California trustee win whose 2924m step is still open (caFinalTask): the stage's words while it waits, else ''. */
function caWindowWait(d: Pick<Deal, 'kind'> & { state?: Deal['state']; id?: string; name?: string }): string {
  if (!d.id || !ca2924m(d)) return '';
  const p = loadPacket(`analyzed:${d.id}`);
  const t = caFinalTask(d as Deal, p, new Date(), d.name ?? '');
  if (!t || t.done) return '';
  const days = caNotice(p) ? 45 : 15;
  const end = p.dates.some((x) => sameDate(x, 'Sale day') && x.when) ? caWindowEnd(p, days) : '';
  return end && end < dayOf(d, new Date()) ? 'Won: paid, ask the trustee whether it’s final' : `Won: paid, waiting out the ${days}-day window`;
}
/** My plan, opened at a roadmap step. */
const stepHrefFor = (id: string, dealId?: string) => `#/toolkit/roadmap?${dealId ? `deal=${encodeURIComponent(`analyzed:${dealId}`)}&` : ''}step=${encodeURIComponent(id)}`;
const ROADMAP_HREF = '#/toolkit/roadmap';
const L = {
  analyze: { label: 'Lesson: Analyzing a deal', href: '#/learn/analyze' },
  rentMission: { label: 'Practice missions: would you buy this $265,000 rental?', href: '#/practice/drills/rental-265' },
  negotiate: { label: 'Lesson: Making an offer and closing', href: '#/learn/negotiate' },
  walkAway: { label: 'Lesson: When to walk away', href: '#/learn/walk-away' },
  afterClosing: { label: 'Lesson: Running a rental', href: '#/learn/after-closing' },
  guides: { label: 'Your sale guide', href: '#/playbooks' },
  findDeals: { label: 'Official sources for your county', href: '#/find-deals' },
  practiceAuction: { label: 'Practice an auction', href: '#/practice' },
  practiceLien: { label: 'Practice a lien certificate', href: '#/practice/sid-house' },
  buyBox: { label: 'Your buy box', href: '#/toolkit/buy-box' },
  caseStage: (stage: string, title: string) => ({ label: `Practice purchase: ${title}`, href: `#/practice/case/${stage}` }),
  /* (X1p, CC15-2: the title cased as in a sentence, as roleWords does: "CPA or tax advisor", not "cpa or tax advisor") */ pro: (k: string) => ({ label: `Your team: ${titleInSentence(proGuideByKey(k as never)?.title ?? k)}`, href: `#/pros/${k}` }),
};

const lastMonth = (now: Date) => {
  const m = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
};

/** A Nevada tax sale's SID payoff after its 20 days: whether the sale stands, or (once void) the refund. */
/** A Nevada tax sale's SID question: was an affidavit filed, and was it paid (asked at Won, and still at Deed recorded or
 *  Owned while unanswered; NRS 361.595(6)). */
/** The SID question is answered: no affidavit or a void sale, or every SID payoff row has a date or is marked (a second payee's undated row keeps it open). */
/** After the deed: one SID payoff is dated or marked and another payee's row still has no date, while the 20 days run or ended within the last week. Its question stays a step (before the deed, the open SID question covers it). */
const sidSecondOpen = (p: PacketData, now: Date): boolean => { const dl = sidDeadline(p); if (!dl || sidAnswered(p)) return false; const t = new Date(`${dl}T12:00:00`); t.setDate(t.getDate() + 7); /* (the undated row the question asks about, the first one, names its payee) */ const blank = p.dates.find((x) => sameDate(x, 'SID certificate payoff') && !x.when && !x.resolved); return nvParts(now).day <= localDay(t) && p.dates.some((x) => sameDate(x, 'SID certificate payoff') && (!!x.when || !!x.resolved)) && !!blank && !blank.own && !!sidPayee(blank); };
export const sidAnswered = (p: PacketData) => { const sids = p.dates.filter((x) => sameDate(x, 'SID certificate payoff')); return p.dates.some((x) => sameDate(x, NO_SID_ROW) || sameDate(x, SID_VOID_ROW) || sameDate(x, SID_STANDS_ROW)) || (sids.length > 0 && sids.every((x) => !!x.when || !!x.resolved)); };
function sidAffidavitTask(d: Deal, p: PacketData, now: Date, n: string): PlanTask {
  // (Reopened: one payoff is dated or paid, and another SID row still has no date. Ask about that row, by its payee.)
  const begun = p.dates.some((x) => sameDate(x, 'SID certificate payoff') && (!!x.when || !!x.resolved));
  const blank = begun && !p.dates.some((x) => sameDate(x, NO_SID_ROW)) ? p.dates.find((x) => sameDate(x, 'SID certificate payoff') && !x.when && !x.resolved) : undefined;
  if (blank && !sidAnswered(p) && sidDeadline(p) && sidDeadline(p) < nvParts(now).day) {
    /* (a blank row that names no payee: the reader's own SID reminder with a payee says who it is) */ const mineTo = !sidPayee(blank) ? p.dates.find((y) => !!y.own && !y.notAs && !y.resolved && sidNamed(y.what) && !!sidPayee(y) && !handledCopy(p, y) && !p.dates.some((z) => !z.own && sameDate(z, 'SID certificate payoff') && sidSamePayee(z, y))) : undefined;
    const who = (mineTo ? sidPayee(mineTo) : (blank.who ?? '')).trim();
    const to = who && !/^(me|you)\b/i.test(who) ? ` to ${who}` : '';
    return task({ key: 'sid-affidavit', answer: true, days: -1, label: `Was an SID affidavit filed for ${to ? `a payoff${to} too,` : 'another payoff'} on ${n}, and was it paid by ${prettyDay(sidDeadline(p))}? Its row in Key dates has no date`, produces: `a written yes or no from the Treasurer${to ? ` or ${who}` : ''}. If a city, town or county filed an SID affidavit with the Treasurer before the sale and it wasn’t paid by ${prettyDay(sidDeadline(p))} (20 days after the sale), the sale is void and the Treasurer may keep up to 10% of what you paid (NRS 361.595(6)); if none was filed, remove the row`, href: packetHref(d, 'dates'), record: { label: `Yes, and I paid it${to} by ${prettyDay(sidDeadline(p))}: mark it`, row: { when: sidDeadline(p), what: 'SID certificate payoff', who: who || 'Me', resolved: true } }, undo: { label: `No SID affidavit was filed for a payoff${to}: remove that row`, removeRow: 'SID certificate payoff', removeWho: blank.who ?? '', undatedOnly: true }, tick: { label: `An affidavit was filed for it and it wasn’t paid by ${prettyDay(sidDeadline(p))}: the sale is void`, row: VOID_UNPAID, who: 'You' }, support: [L.guides], done: false });
  }
  if (blank && !sidAnswered(p) && sidDeadline(p) && sidDeadline(p) >= nvParts(now).day) {
    const who = (blank.who ?? '').trim();
    const to = who && !/^(me|you)\b/i.test(who) ? ` to ${who}` : '';
    return task({ key: 'sid-affidavit', answer: true, redate: { label: `Yes, an SID affidavit was filed: I’ll pay it${to} by ${prettyDay(sidPayBy(d, p, now))}`, row: 'SID certificate payoff', when: sidPayBy(d, p, now), who: 'Me', as: 'SID certificate payoff (affidavit filed)', onlyWho: blank.who ?? '' }, label: `Did a city, town or county file an SID affidavit for ${to ? `a payoff${to} too,` : 'another payoff'} on ${n}? Its row in Key dates has no date`, produces: `a written yes or no from the Treasurer${to ? ` or ${who}` : ''}. If one was filed, pay it by ${prettyDay(sidDeadline(p))} (20 days after the sale), or the sale is void (NRS 361.595(6)), and enter the day you’ll pay on its row; if not, remove the row`, href: packetHref(d, 'dates'), undo: { label: `No SID affidavit was filed for a payoff${to}: remove that row`, removeRow: 'SID certificate payoff', removeWho: blank.who ?? '', undatedOnly: true }, support: [L.guides], done: false });
  }
  // (A reader who already added their own SID payoff row: "Yes" uses that row, its date and payee, instead of adding a second payoff.)
  const mine = p.dates.find((x) => !!x.own && (sameDate(x.what, 'SID certificate payoff') || sameDate(eventFor(d, x.what) || '-', 'SID certificate payoff')) && !x.notAs && !handledCopy(p, x));
  const mineTo = mine && sidPayee(mine) ? ` to ${sidPayee(mine)}` : '';
  // (The reader's payee names this answer only when no open sale SID row names another payee: the answer ticks that row.)
  // (Otherwise the answer ticks the open SID row due first, as the button does: name its payee when it has one.)
  const sidTickTo = (q: PacketData) => { const k = q.dates.reduce((b, x, i) => (sameDate(x, 'SID certificate payoff') && !x.resolved && (b < 0 || (x.when || '9999') < (q.dates[b].when || '9999')) ? i : b), -1); const to = k >= 0 ? sidPayee(q.dates[k]) : ''; return to ? ` to ${to}` : ''; };
  const mineOk = !!mine && !!sidPayee(mine) && !p.dates.some((z) => !z.own && !z.resolved && sameDate(z, 'SID certificate payoff') && !!sidPayee(z) && !sidSamePayee(z, mine));
  return task({ key: 'sid-affidavit', answer: true, ...(sidDeadline(p) && sidDeadline(p) >= nvParts(now).day ? { redate: mine ? { label: `Yes, there’s an SID affidavit for the payoff${mineTo} I added (${mine.when ? prettyDay(mine.when) : 'no date yet'}${mine.resolved ? ', marked paid' : ''}). Use that row`, row: 'SID certificate payoff (if the Treasurer has an SID affidavit for the parcel)', when: sidDeadline(p), who: 'Me', as: 'SID certificate payoff (affidavit filed)', moveOwn: { what: mine.what, when: mine.when, who: mine.who ?? '', payee: sidPayee(mine) } } : { label: `Yes, there’s an SID affidavit: I’ll pay it by ${prettyDay(sidPayBy(d, p, now))}`, row: 'SID certificate payoff (if the Treasurer has an SID affidavit for the parcel)', when: sidPayBy(d, p, now), who: 'Me', as: 'SID certificate payoff (affidavit filed)' } } : {}), ...(sidDeadline(p) && sidDeadline(p) < nvParts(now).day && !(p.dates.some((x) => (sameDate(x, 'SID certificate payoff') && (!!x.when || !!x.resolved)) || sameDate(x, NO_SID_ROW))) ? { days: -1 } : {}), label: p.dates.some((x) => (sameDate(x, 'SID certificate payoff') && (!!x.when || !!x.resolved)) || sameDate(x, NO_SID_ROW)) ? `Asked the Treasurer about an SID affidavit for ${n}` : sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? `The 20 days for any SID payoff on ${n} ended ${prettyDay(sidDeadline(p))}: ask the Treasurer today whether a city, town or county filed a special improvement district (SID) affidavit${sidClosedNote(d, p, now) ? `.${sidClosedNote(d, p, now)}` : ''}` : `Ask the Treasurer today whether a city, town or county filed a special improvement district (SID) affidavit for ${n}${sidClosedNote(d, p, now) ? `.${sidClosedNote(d, p, now)}` : ''}${/* (no Sale day: the 20 days can't be counted yet) */ !sidDeadline(p) ? '. An SID payoff is due 20 days after the sale, and if it isn’t paid by then, the sale is void (NRS 361.595(6)): enter the Sale day in Key dates to see that deadline' : ''}`, produces: sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? 'a written yes or no. If one was filed and it wasn’t paid by then, the sale is void and the Treasurer may keep up to 10% of what you paid (NRS 361.595(6)); if you paid it, enter the payoff’s date in Key dates and mark it handled' : `a written yes or no. If yes, the amount owed, paid to that city, town or county by ${sidDeadline(p) ? prettyDay(sidDeadline(p)) : 'the 20th day after the sale'}${sidDeadline(p) ? ' (20 days after the sale)' : ''}, or the sale is void (NRS 361.595(6)), with its date in Key dates`, href: packetHref(d, 'dates'), tick: { label: 'The Treasurer confirmed no SID affidavit', row: NO_SID_ROW, who: 'The county treasurer', drops: 'SID certificate payoff' }, ...(sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? { record: { label: `An affidavit was filed, and I paid it${mineOk ? mineTo : sidTickTo(p)} by ${prettyDay(sidDeadline(p))}`, row: { when: sidDeadline(p), what: 'SID certificate payoff (affidavit filed)', who: mineOk ? sidPayee(mine!) : 'Me', resolved: true } } } : {}), ...(sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? { undo: { label: 'An affidavit was filed and I didn’t pay it in time: the sale is void', removeRow: SID_VOID_ROW, addRow: { when: nvParts(now).day, what: VOID_UNPAID, who: 'You', resolved: true } } } : {}), support: [L.guides], done: sidAnswered(p) });
}
/** After an on-time SID payoff: the city or county's affidavit to the Treasurer, which the deed waits for (NRS 361.595(6)). */
function sidPaidAffidavit(d: Deal, p: PacketData, now: Date, n: string): PlanTask | null {
  return d.state === 'NV' && d.kind === 'taxSale' && sidDeadline(p) && !deedOnRecord(p, now) && p.dates.some((x) => sameDate(x, 'SID certificate payoff') && x.resolved && (x.when ? x.when <= sidDeadline(p) : !/\(if /i.test(x.what))) && !p.dates.some((x) => sameDate(x, 'SID certificate payoff') && !x.resolved && !!x.when && !handledCopy(p, x)) && !p.dates.some((x) => !!x.own && !x.notAs && sidNamed(x.what) && !x.resolved && !!x.when && !!sidPayee(x) && !p.dates.some((y) => !y.own && sameDate(y, 'SID certificate payoff') && sidSamePayee(x, y))) ? task({ key: 'sid-paid-affidavit', label: `Confirm the city, town or county sent the Treasurer its affidavit that you paid the SID certificate for ${n}`, produces: 'the city, town or county’s confirmation that its affidavit reached the Treasurer, noted in its deal packet. The Treasurer can’t issue your deed without it (NRS 361.595(6))', href: packetHref(d, 'dates'), record: { label: 'They sent it: mark it handled', row: { when: dayOf(d, now), what: SID_AFFIDAVIT_SENT, who: 'The city, town or county', resolved: true } }, support: [], done: p.dates.some((x) => sameDate(x, SID_AFFIDAVIT_SENT)) || RECORDED_ROWS.some((r) => ticked(p, r)) }) : null;
}
function sidTasks(d: Deal, p: PacketData, now: Date, n: string): PlanTask[] {
  const out: PlanTask[] = [];
    const sidLateRow = d.state === 'NV' && d.kind === 'taxSale' && sidDeadline(p) ? p.dates.find((x) => (sameDate(x, 'SID certificate payoff') || (!!x.own && !x.notAs && sidNamed(x.what) && !!sidPayee(x) && !p.dates.some((y) => !y.own && sameDate(y, 'SID certificate payoff') && sidSamePayee(x, y)) && !handledCopy(p, { ...x, resolved: false }))) && x.resolved && x.when > sidDeadline(p) && x.when <= dayOf(d, now)) : undefined;
    if (sidLateRow) out.push(task({ key: 'sid-void', days: -1, label: `The SID payoff for ${n} is dated ${prettyDay(sidLateRow.when)}, after the 20-day deadline (${prettyDay(sidDeadline(p))}): ask the Treasurer in writing whether the sale stands*`, produces: 'a written answer from the Treasurer, in its evidence log. If the payoff wasn’t made within 20 days, the sale is void and the Treasurer may keep up to 10% of what you paid (NRS 361.595(6))', href: packetHref(d, 'dates'), tick: { label: 'The Treasurer confirmed in writing that the sale stands: mark it', row: SID_STANDS_ROW, who: 'The county treasurer' }, undo: { label: 'The Treasurer said the sale is void: mark it', removeRow: SID_VOID_ROW, addRow: { when: dayOf(d, now), what: VOID_SAID, who: 'The county treasurer', resolved: true } }, answer: true, urgent: true, support: [L.guides], done: p.dates.some((x) => sameDate(x, SID_STANDS_ROW) || sameDate(x, SID_VOID_ROW)) }));
    if (d.state === 'NV' && d.kind === 'taxSale' && p.dates.some((x) => sameDate(x, SID_VOID_ROW))) out.push(task({ key: 'sid-refund', days: -1, label: `The sale of ${n} is void: ask the Treasurer in writing for the rest of what you paid*`, produces: `the refund and a receipt, in its evidence log. The Treasurer may keep up to 10% of what you paid for administrative costs (NRS 361.595(6))${p.dates.some((x) => sameDate(x, 'SID certificate payoff') && x.resolved) ? '. Ask the city, town or county you paid for the SID certificate what happens to that payment*; your attorney can help' : ''}. Then mark it passed`, href: packetHref(d, 'dates'), tick: { label: 'I got the refund: mark it passed', row: 'Refund received from the Treasurer', who: 'The county treasurer', then: 'passed' }, undo: { label: 'Not void after all? Undo', removeRow: SID_VOID_ROW }, answer: true, urgent: true, support: [L.guides], done: false }));
  return out;
}

/** At a win (and after it, until it's entered): the winning bid in Analyze, so the packet's numbers use it. */
function wonPrice(d: Deal, p: PacketData, n: string): PlanTask {
  const typed = bidTyped(d);
  return task({ key: 'won-price', label: typed ? `Enter your winning bid for ${n} in Analyze` : `No bid is saved for ${n} yet: enter your winning bid in Analyze`, produces: `the price you paid, in ${d.plan === 'flip' ? '“Your winning bid” under Fix and flip (it appears once the resale value is in)' : '“Your winning bid” under Buy and hold'}, so the packet’s cash and numbers use it instead of the ${d.plan === 'flip' ? 'opening bid' : 'walk-away price'}. ${typed ? 'Then mark it here' : 'Then come back to its deal packet: this step clears once the bid is in'}`, href: '#/analyze', openDeal: true, ...(typed ? { tick: { label: 'I entered my winning bid: mark it', row: WON_BID_ROW, who: 'Me' } } : {}), support: [], done: p.dates.some((x) => sameDate(x, WON_BID_ROW)) });
}

/** A task in the stage's list. `text` defaults to the label. */
function task(t: Omit<PlanTask, 'text' | 'support'> & { support?: Support[]; text?: string }): PlanTask {
  return { support: [], ...t, text: t.text ?? `${t.label}${/[?.!]$/.test(t.label) ? '' : '.'}` };
}

/**
 * The tasks for the deal's stage, in order, each marked done from what's recorded (the evidence log, the deal packet,
 * the saved numbers, the roadmap kept for this property, and the owned-property record). The last task of a stage is
 * never done: it's the event that moves the deal on.
 */
export function stageTasks(d: Deal, stage: DealStage = stageOf(d), p: PacketData = loadPacket(`analyzed:${d.id}`), now = new Date(), log: EvidenceLog = loadLog(`analyzed:${d.id}`), owned: Record<string, Owned> = loadOwned()): PlanTask[] {
  p = withEffectiveWindows(d, p);
  p = fillSealedDay(d, p);
  // (A step link names this property, so the roadmap opens on it.)
  const stepHref = (id: string) => stepHrefFor(id, d.id);
  const n = d.name || 'this property';
  const w = wayOf(d);
  const ev = (k: string) => !!log.rows[k]?.done;
  const per = dealProgress(`analyzed:${d.id}`);
  const stepDone = (id: string) => per.done.includes(id) || per.status[id] === 'na';
  const nums = savedNumbers(d);
  const hasNums = d.plan === 'lien' || hasSavedNumbers(nums); // only the property's own numbers (dealPacket.ownNumbers)
  const tx = d.state === 'TX';
  const out: PlanTask[] = [];

  const numbers = () => {
    // A lien certificate: the price and the wait, from the Lien certificate calculator (done once the price is typed).
    if (d.plan === 'lien') {
      out.push(task({ key: 'numbers', label: `Run the lien numbers for ${n}: the price, the rate and the wait`, produces: 'its yearly yield if it’s paid on time and if it takes longer, saved with the deal', href: '#/analyze', openDeal: true, support: [L.analyze], done: !!nums.lien, doneLabel: 'Calculated: verify the inputs' }));
      return;
    }
    const verb = w === 'offer' ? 'pay' : 'bid';
    out.push(task({
      key: 'numbers',
      label: liveIn(d) ? `Run the numbers for ${n} at the price you’d pay` : d.plan === 'rent' ? `Run the rental numbers for ${n} at the price you’d ${verb}` : d.plan === 'flip' ? `Set your walk-away price for ${n} (fix and sell)` : `Run the income numbers for ${n}`,
      produces: liveIn(d) ? 'what living in your unit costs each month and the cash it needs, saved with the deal (count only the rent from the other units)' : d.plan === 'rent' ? 'its own rent typed in (not our example), its monthly cash flow, the cash it needs and downside cases, saved with the deal' : d.plan === 'flip' ? 'the most you can pay and still make your profit from your resale value and repairs (enter title, possession and holding costs, or 0, before you rely on it)' : 'the most its income supports at your target return',
      href: '#/analyze',
      openDeal: true,
      support: d.plan === 'rent' ? [L.analyze, L.rentMission] : [L.analyze],
      done: hasNums,
      // Entered numbers give a result, not a verified one: the inputs still need checking against quotes and comps.
      doneLabel: 'Calculated: verify the inputs',
    }));
  };
  // Paying at a win: done once the payment is marked (its row handled), not by the pre-sale "funds ready" tick.
  // (A payment date the reader typed on their own row, while the sale's row has none: named on the step, and no one-click pass before it.)
  const ownPay = d.kind !== 'lien' && !p.dates.some((x) => !x.own && sameDate(x, 'Payment deadline') && !!x.when && !x.resolved) ? p.dates.find((x) => !!x.own && !x.resolved && !!x.when && sameDate(eventFor(d, x.what) || '-', 'Payment deadline')) : undefined;
  const ownPayBtn = p.dates.some((x) => !x.own && sameDate(x, 'Payment deadline') && !x.when && !x.resolved) ? 'Move this date to the sale’s Payment deadline row' : 'Make this the sale’s Payment deadline row';
  const ownPayIrs = !!ownPay && irsPastMonth(d, p.dates.find((x) => sameDate(x, 'Sale day') && !!x.when)?.when ?? '', ownPay.when);
  const ownPayLead = ownPay && ownPayIrs && !!irsMonthEnd(p) && irsMonthEnd(p) < nvParts(now).day ? `Your own reminder “${ownPay.what}” says ${prettyDay(ownPay.when)}, after the 1-month limit (${prettyDay(irsMonthEnd(p))}, 26 U.S.C. 6335(e)), which has passed. ` : ownPay && ownPayIrs ? `Your own reminder “${ownPay.what}” says ${prettyDay(ownPay.when)}, more than 1 month after the sale. An IRS sale can defer part of the price for no more than 1 month after the sale (26 U.S.C. 6335(e))${irsMonthEnd(p) ? `, that’s ${prettyDay(irsMonthEnd(p))}` : ''}, so check that date with the IRS sale officer named in the notice. ` : ownPay && ownPay.when >= dayOf(d, now) ? `If ${sellerShort(d.kind, d.state)} gave you a later payment date in writing*, your own reminder “${ownPay.what}” (${prettyDay(ownPay.when)}) is when it’s due: press “${ownPayBtn}” on it in Key dates so this step uses it. If not: ` : '';
  const ownPayNote = ownPay && !ownPayLead ? ` You typed a payment date on your own reminder “${ownPay.what}” (${prettyDay(ownPay.when)}): if ${sellerShort(d.kind, d.state)} gave you that date, press “${ownPayBtn}” on it in Key dates so this step uses it.` : '';
  // (An IRS sale's Payment deadline row later than the 1-month day, once that day has passed: the answer records that day.)
  const irsEndPast = p.dates.some((y) => irsPayLater(d, p, y)) && !!irsMonthEnd(p) && irsMonthEnd(p) < nvParts(now).day ? irsMonthEnd(p) : '';
  // (Washoe's payment day is the day after the sale: on a weekend or a Nevada legal holiday the Treasurer's office is likely closed, so ask.)
  const washoeClosed = (() => { if (d.state !== 'NV' || d.county !== 'Washoe' || (d.kind !== 'taxSale' && d.kind !== 'lien') || paidIn(p, d) || (d.kind === 'lien' && p.dates.some((x) => !x.own && !x.resolved && !!x.when && sameDate(x, 'Payment deadline') && x.when > nvLienDue(d, p) && !lienPayLater(d, p, x)))) return ''; const due = d.kind === 'taxSale' ? (taxPayState(d, p, now).lawDue || taxPayState(d, p, now).due) : nvLienDue(d, p); if (!due) return ''; const t = new Date(`${due}T12:00:00`); const hol = nvHoliday(t); const wk = t.getDay() === 0 || t.getDay() === 6; return hol || wk ? ` ${prettyDay(due)} is ${hol ? 'a Nevada legal holiday (NRS 236.015)' : 'a weekend day'}, when the Treasurer’s office is likely closed*: ask the Washoe County Treasurer in writing when payment is due${d.kind === 'lien' ? ', and type that date on the sale’s Payment deadline row in Key dates' : ''}.` : ''; })();
  const payTask = (label: string, produces: string, days?: number, passLabel = 'I didn’t pay in time: mark it passed', passRow?: { when: string; what: string; who: string }, passToday = false) => out.push(task({ key: 'ev-terms', label: `${ownPayLead}${label}${washoeClosed}${ownPayNote}${countyTermsNote(d, p)}${sidBeforePay(d, p, now) || sidRowNote(d, p, now)}`, ...(countyTermsNote(d, p) ? { undo: { label: 'The Treasurer gave me this date in writing', removeRow: TREASURER_DATE_ROW, addRow: { when: d.state === 'NV' ? nvParts(now).day : dayOf(d, now), what: TREASURER_DATE_ROW, who: `Treasurer, for ${prettyDay(p.dates.find((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved)?.when ?? '')}`, resolved: true } }, ...(noSidAnswer(d, p, now) ? { record: noSidAnswer(d, p, now)! } : {}), ...(sidYesAnswer(d, p, now) ? { redate: sidYesAnswer(d, p, now)! } : {}) } : { ...(d.state === 'NV' && d.kind === 'taxSale' && treasurerGave(p) ? { undo: { label: 'Undo: the Treasurer didn’t give me this date', removeRow: TREASURER_DATE_ROW } } : {}), ...(noSidAnswer(d, p, now) ? { record: noSidAnswer(d, p, now)! } : {}), ...(sidYesAnswer(d, p, now) ? { redate: sidYesAnswer(d, p, now)! } : {}) }), ...(sidRowAnswers(d, p, now) ? { record: sidRowAnswers(d, p, now)!.record, undo: sidRowAnswers(d, p, now)!.voidAnswer } : {}), produces, ...(days !== undefined ? { days, urgent: true, ...((days < 0 || passToday) && !(ownPay && ownPay.when >= dayOf(d, now)) ? { answer: true, advance2: { stage: 'passed' as DealStage, label: passLabel, ...(passRow ? { addRow: passRow } : {}) } } : {}) } : {}), href: packetHref(d, 'dates'), tick: /^Your sealed bid and full payment for /.test(label) ? { label: 'My sealed bid and payment went in on time: mark it handled', row: SEALED_ROW, who: 'You' } : { label: sidBeforePay(d, p, now) || sidRowNote(d, p, now) ? 'I paid the winning bid: mark it handled' : 'I paid: mark it handled', row: 'Payment deadline', who: 'Me', noDate: true, ...(irsEndPast ? { label: `I paid by ${prettyDay(irsEndPast)}: mark it handled`, setWhen: irsEndPast } : {}) }, support: [L.guides], done: paidIn(p, d) }));
  const area = (k: string, label: string, produces: string, support: Support[] = [], also = false) => { const t = areasFor(d.kind, liveIn(d)).find((x) => x.key === k)?.title; out.push(task({ key: `ev-${k}`, label, produces: t ? `${produces} (tick “${t}”)` : produces, href: packetHref(d, 'evidence'), support, done: ev(k) || also })); };
  const noBox = (() => { try { const b = cleanBuyBox(JSON.parse(localStorage.getItem('deedowl.buybox.v1') ?? 'null') ?? EMPTY_BUY_BOX); return !(b.area.trim() || b.types.length || b.strategy || b.priceMax || b.repairsMax || b.cashMax || b.minCashFlow || b.beds || b.dealBreakers.length || b.notes.trim()); } catch { return true; } })();
  const fit = () => out.push(task({ key: 'fit', label: noBox ? `Write your buy box (about 2 minutes), then check ${n} against it` : `Check ${n} against your buy box`, produces: 'a fits or doesn’t-fit call with the reason, in its deal packet', href: noBox ? L.buyBox.href : packetHref(d, 'plan'), support: [L.buyBox], done: !!(p.fit && p.fitWhy.trim()) && (!noBox || p.fit !== 'fits') }));
  const decide = () => out.push(task({ key: 'decide', label: /* (Investigate is a choice, but not the decision yet: say what's left) */ log.gate === 'investigate' ? `You chose Investigate for ${n}: when that’s settled, choose Pass or Proceed under “Your decision”` : `Decide on ${n}: pass, or go on to ${w === 'offer' ? 'an offer' : w === 'lien' && d.state === 'NV' ? 'the sale' : 'bidding'}`, produces: 'your decision and the reason, recorded under “Your decision” in its deal packet', href: packetHref(d, 'decision'), support: [L.walkAway], done: log.gate === 'pass' || log.gate === 'proceed' }));
  // (Another property still open: the one My plan goes on to, the same way it picks: a passed date, then something
  // waiting, then the one in focus, else the first.)
  const findNext = () => {
    // (Only for a deal that's done: a property still open keeps its own last task. The guard stops any loop.)
    const nextOne = !findingNext && (stage === 'passed' || finishedDeal(d) || !!soldOf(d)) ? nextOpenDeal(d.id) : undefined;
    out.push(nextOne ? task({ key: 'next', label: `${d.passedFrom === 'won' && wayOf(d) === 'auction' && !sealedBid(d) && !paidAtWin(d) && !voidSale(d) ? `Ask ${sellerName(d.kind, d.state)} and an attorney what you may owe for ${n}${missOwe(d)}. Then go` : /* (X1c, CLX3-1) */ azLienUnpaid(d) ? `The payment for ${n} isn’t marked paid. ${AZ_LIEN_OWE}. Then go` : 'Go'} on to ${nextOne.name || 'your next property'} in My plan`, produces: 'its next task, in My plan', href: `#/toolkit?deal=analyzed:${nextOne.id}`, support: [], done: false }) : task({ key: 'next', label: d.passedFrom === 'won' && wayOf(d) === 'auction' && !sealedBid(d) && !paidAtWin(d) && !voidSale(d) ? `Ask ${sellerName(d.kind, d.state)} and an attorney what you may owe for ${n}${missOwe(d)}. Then find your next property` : /* (X1c, CLX3-1) */ azLienUnpaid(d) ? `The payment for ${n} isn’t marked paid. ${AZ_LIEN_OWE}. Then find your next lien sale` : d.kind === 'lien' ? 'Find your next lien sale' : 'Find your next property', produces: 'a new candidate saved in Analyze, starting at Researching', href: '#/find-deals', support: [L.findDeals, L.analyze], done: false }));
  };

  if (stage === 'researching') {
    // Once you've chosen Pass, moving it to Passed comes first, ahead of research you no longer need.
    if (log.gate === 'pass') out.push(task({ key: 'stage', label: `Mark ${n} as passed`, produces: 'the property in Passed, and your plan moved on to your next property', href: packetHref(d, 'decision'), setStage: 'passed', done: false }));
    numbers();
    if (w === 'offer') {
      area('sale', `Confirm who is selling ${n}, and what exactly is sold`, 'the listing or official notice in its evidence log, with the source and the date you checked', [L.findDeals]);
      if (d.plan === 'flip') area('exit', `Check what ${n} would sell for after repairs`, 'recent sales of similar homes nearby, saved in its evidence log', [L.analyze]);
      else if (liveIn(d)) area('income', `Compare ${n}’s monthly cost with what you pay now`, 'its loan payment, tax, insurance and any HOA dues, less the other units’ rent, against your rent or payment now, in its evidence log', [L.analyze]);
      else area('income', `Verify the rent for ${n}`, '3 comparable rents from leases signed nearby, saved in its evidence log', d.plan === 'rent' ? [L.analyze, L.rentMission] : [L.analyze]);
      area('insurance', `Get an insurance quote and the flood zone for ${n}`, 'a written quote for this property and its FEMA flood zone, in its evidence log', [L.pro('insurance')]);
    } else if (w === 'auction') {
      area('sale', `Confirm the sale of ${n} with the official seller`, 'the official notice in its evidence log: the sale date, the terms and exactly what is sold', [L.guides, L.findDeals]);
      area('title', `Get a title search for ${n}`, 'a title professional’s list of the recorded liens, and which ones survive this kind of sale', [L.pro('title'), L.guides]);
      area('occupancy', `Check occupancy and the lawful path to possession for ${n}`, 'what the sale notice and public records show, and the lawful steps to possession, in its evidence log', [L.guides]);
      area('insurance', `Find out whether you can insure ${n} from the day you buy`, 'a written quote or a clear answer from an insurance agent, in its evidence log', [L.pro('insurance')]);
    } else {
      area('sale', `Read the county’s lien sale terms for ${n}`, d.state === 'NV' ? 'the sale date, how buyers are chosen and how payment works, in its evidence log' : 'the sale date, the bidding rules and how payment works, in its evidence log', [L.guides]);
      area('title', `Research the parcel behind ${n}`, 'its value, other liens and anything that could leave the lien unpaid, in its evidence log', [L.guides]);
    }
    fit();
    decide();
    if (log.gate !== 'pass') out.push(task({
      key: 'stage',
      label: `Move ${n} to ${stageLabel('offer', d)}`,
      produces: w === 'offer' ? 'the offer tasks for it: your price, the earnest money and your professionals’ questions' : w === 'lien' && d.state === 'NV' ? 'the sale tasks for it: the funds the sale requires and the dates' : 'the bidding tasks for it: your maximum bid, the funds the sale requires and the dates',
      href: packetHref(d, 'decision'),
      setStage: 'offer',
      done: false,
    }));
    return out;
  }

  if (stage === 'offer') {
    numbers();
    if (w === 'offer') {
      area('terms', `Line up the money for ${n}`, 'a pre-approval letter or proof of funds, and the loan’s conditions, in its evidence log', [L.pro('lender')]);
      out.push(task({ key: 'earnest', label: `Set the earnest money you’ll offer on ${n}`, produces: 'the deposit amount in its deal packet, so the cash it needs is complete', href: packetHref(d, 'cash'), support: [L.negotiate], done: p.earnest > 0 }));
      // (A commercial building bought by offer has a commercial broker, as Your team and the packet name it.)
      const agentName = roleTitleFor(d, 'agent');
      out.push(task({ key: 'qa', label: `Ask your ${d.plan === 'commercial' ? 'broker' : 'agent'} or lender your questions about ${n}`, produces: 'their answers, with dates, in its deal packet', href: packetHref(d, 'pros'), support: [{ label: `Your team: ${titleInSentence(agentName)}`, href: '#/pros/agent' }, L.pro('lender')], done: p.qa.some((x) => x.q.trim() && x.a.trim()) }));
      out.push(task({
        key: 'offer',
        label: `Make your offer on ${n}`,
        produces: 'a signed offer with deadlines you can meet. When the seller accepts, mark it under contract and its contract deadlines appear here',
        href: ROADMAP_HREF,
        advance: { stage: 'contract', label: 'The seller accepted: mark it under contract' },
        support: [L.negotiate, L.caseStage('offer', 'Your offer')],
        done: false,
      }));
    } else {
      area('terms', `Have the funds the sale requires for ${n}`, sealedBid(d) ? 'the full payment ready to enclose with your sealed bid, in a form the county takes (a card is charged only when your bid wins, so keep it available until then), noted in its evidence log' : 'the money ready in the form the sale requires before sale day, noted in its evidence log', [L.guides]);
      out.push(task({ key: 'dates', label: `Put ${n}’s sale dates on its calendar`, produces: `${suggestedDates(d).slice(0, 3).map((x, i) => (i === 0 ? x : x.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()))).join(', ')} on one calendar, with the next one shown here`, href: packetHref(d, 'dates'), support: [L.guides], done: calendarComplete(forCalendar(d, p, stage), stage) }));
      if (stage === 'offer') out.push(task({ key: 'qa', label: `Ask your title company or attorney your questions about ${n}`, produces: `their answers, with dates, in its deal packet (${w === 'lien' ? 'what the certificate gives you and how it’s paid off' : `what survives the sale, possession${d.state === 'NV' && d.kind === 'trustee' ? ', and the challenge window' : ''}`})`, href: packetHref(d, 'pros'), support: [L.pro('title'), L.pro('attorney')], done: p.qa.some((x) => x.q.trim() && x.a.trim()) }));
      const saleAhead = ((sd: string) => !!sd && sd > dayOf(d, now) && sd > nvParts(now).day)(p.dates.find((x) => sameEvent(x, 'Sale day') && !!x.when && !x.resolved)?.when ?? '') && !saleOverFor(d, p, now);
      const bidTask = task({
        key: 'bid',
        label: saleOverFor(d, p, now) ? (w === 'lien' && d.state === 'NV' ? `Sale day has passed for ${n}: were you picked?` : (d.state === 'NV' ? `The sale day for ${n} is over in Nevada: did you win?` : `Sale day has passed for ${n}: did you win?`)) : w === 'lien' ? (d.state === 'NV' ? `Sign up for ${n} at the county’s sale` : `Bid on ${n} at the county’s sale`) : sealedBid(d) ? `Get your sealed bid for ${n}, with full payment, to the Eureka County Treasurer’s office by the notice’s deadline (usually 4 p.m. the day before the sale; the office is open Monday to Thursday except holidays, so if it’s closed that day the deadline may be earlier*)` : `Register and bid on ${n}, up to your maximum`,
        produces: saleOverFor(d, p, now) ? `your answer. If you ${w === 'lien' && d.state === 'NV' ? 'were picked, mark it and the payment step appears here' : (sealedBid(d) ? 'won (the Treasurer contacts each winning bidder by phone or mail; a tie gets further bidding instructions), mark it: the payment went in with your bid, and the recording steps appear here' : 'won, mark it and the payment and recording steps appear here')}; if the sale was postponed, clear its date and enter the new one; if not, mark it passed` : w === 'lien' && d.state === 'NV' ? 'your name in for it at the sale (buyers are picked by a drawing or a show of hands), or a clean walk-away. If you’re picked, mark it and the payment deadline appears here' : sealedBid(d) ? 'a sealed bid at or below your limit, with full payment enclosed (a card is charged at the award; if it’s declined, the parcel goes to the next highest bidder), or a clean walk-away. If you win, mark it won and the recording steps appear here' : 'a bid at or below your limit, or a clean walk-away. If you win, mark it won and the payment deadlines appear here',
        href: ROADMAP_HREF,
        // (The “won” button comes with the sale day: while the Sale day in Key dates is still ahead, the step is text only. With no Sale day entered it stays.)
        ...(saleAhead ? {} : { advance: { stage: 'contract' as DealStage, label: w === 'lien' && d.state === 'NV' ? 'I was picked: mark it' : sealedBid(d) && !ticked(p, SEALED_ROW) ? 'My sealed bid went in on time and won: mark it won' : 'I won the bid: mark it won', ...(sealedBid(d) ? { ticks: [SEALED_ROW], tickWho: 'You', tickWhen: sealedDay(p) } : {}) } }),
        ...(saleOverFor(d, p, now) ? { advance2: { stage: 'passed' as DealStage, label: w === 'lien' && d.state === 'NV' ? 'I wasn’t picked: mark it passed' : sealedBid(d) ? (ticked(p, SEALED_ROW) ? 'My bid didn’t win: mark it passed (the county returns the enclosed payment by certified mail)' : 'My bid didn’t win, or I didn’t send one: mark it passed (the county returns any enclosed payment by certified mail)') : 'I didn’t win (or didn’t bid): mark it passed' }, postpone: POSTPONE } : {}),
        support: [L.guides, w === 'lien' && d.state === 'NV' ? L.practiceLien : L.practiceAuction],
        answer: saleOverFor(d, p, now),
        urgent: saleOverFor(d, p, now),
        done: false,
      });
      if (saleOverFor(d, p, now)) out.unshift(bidTask, task({ key: 'lost', label: w === 'lien' && d.state === 'NV' ? `Not picked for ${n}? Mark it passed` : `Didn’t win ${n}? Mark it passed`, produces: 'the deal moved to Passed, with its record kept', href: packetHref(d, 'decision'), setStage: 'passed', done: false }));
      if (!saleOverFor(d, p, now)) out.push(bidTask);
    }
    return out;
  }

  if (stage === 'contract') {
    if (w === 'offer') {
      out.push(task({ key: 'deposit-sent', label: ticked(p, 'Earnest money due') ? `Confirm escrow received the earnest money for ${n}` : `Send the earnest money for ${n} and confirm receipt`, produces: `escrow’s written confirmation that it received the deposit${tx ? ' and any option fee' : ''} your contract requires; mark it handled here`, href: stepHref('deposit'), ...(!ticked(p, 'Earnest money due') ? { tick: { label: 'I sent it: mark it handled', row: 'Earnest money due', who: 'Escrow', step: 'deposit' } } : {}), support: [L.negotiate], done: stepDone('deposit') || ticked(p, 'Earnest money due') }));
      if (d.kind === 'short') { const dl = p.dates.find((x) => sameDate(x, 'Lienholder approval deadline') && x.when && !x.resolved && x.when >= dayOf(d, now))?.when; out.push(task({ key: 'short-approval', label: `Wait for the lender’s approval of the short sale for ${n}${dl ? ` (your addendum’s deadline: ${prettyDay(dl)})` : ''}`, produces: `the lender’s approval notice: enter its date in Key dates (“Approval notice received”${p.dates.some((x) => !x.own && sameDate(x, 'Approval notice received')) ? '' : `; if that row isn’t there yet, press “${p.dates.length ? 'Add the usual dates that are missing' : 'Start with the usual dates for this sale'}” in Key dates first, and enter your addendum’s lender approval deadline too`}), and the contract’s deadlines count from it. Ask your agent before paying for inspections earlier than that*`, href: packetHref(d, 'dates'), support: [L.pro('agent')], done: p.dates.some((x) => sameDate(x, 'Approval notice received') && !!x.when && x.when <= dayOf(d, now)) })); }
      // (Every date in, only a name or one date missing: the task says which.)
      const calMiss = p.dates.length ? calendarRows(forCalendar(d, p, stage), stage).filter((x) => !dateRowComplete(x)) : [];
      const calName = (x: { what: string }) => x.what.replace(/\s*\([^)]*\)\s*$/, '');
      out.push(task({ key: 'dates', label: calMiss.length && calMiss.every((x) => x.when) ? `Add who handles ${calMiss.map(calName).join(', ')} for ${n}` : calMiss.some((m) => !m.when && !p.dates.some((x) => !x.own && sameDate(x, m.what))) ? `Put ${n}’s contract deadlines on its calendar: press “Add the usual dates that are missing” in Key dates, then fill in each date from your signed contract` : calMiss.length === 1 && !calMiss[0].when ? `Add the date for ${calName(calMiss[0])} for ${n}` : `Put ${n}’s contract deadlines on its calendar${/* (more than one thing missing: say which) */ calMiss.length ? `. Still missing: ${[calMiss.some((x) => !x.when) ? `the date for ${calMiss.filter((x) => !x.when).map((x) => calName(x) || 'an unnamed date').join('; ')}` : '', calMiss.some((x) => x.when) ? `who handles ${calMiss.filter((x) => x.when).map((x) => calName(x) || 'an unnamed date').join('; ')}` : ''].filter(Boolean).join(', and ')}` : ''}`, produces: 'every deadline from the signed contract on one calendar (the date rows under Key dates), with the next one shown here', href: packetHref(d, 'dates'), support: [L.negotiate], done: calendarComplete(forCalendar(d, p, stage), stage) }));
      out.push(task({ key: 'inspection-complete', label: `Inspect ${n} before the ${d.plan === 'commercial' ? 'feasibility (due-diligence) period ends' : tx ? 'option period ends' : d.state === 'UT' ? 'Due Diligence Deadline' : 'inspection period ends'}`, produces: 'the report, repair bids and your decision before the deadline: go ahead, ask for repairs or credits, or cancel in writing; once you go ahead, mark the inspection task done in My plan', href: stepHref('inspect'), support: d.plan === 'commercial' ? [L.pro('environmental'), L.pro('appraiser')] : [L.pro('inspector'), L.caseStage('inspection', 'The inspection')], done: stepDone('inspect') || ticked(p, 'Inspection period ends') || ticked(p, 'Option period ends') || (d.plan === 'commercial' && ticked(p, 'Feasibility (due-diligence) period ends')) }));
      out.push(task({ key: 'final-financing', label: `Get the loan approved for ${n}, or confirm your cash`, produces: 'final lender approval with conditions satisfied, or verified available closing funds; mark the final financing roadmap task done', href: stepHref('loan-approval'), support: [L.pro('lender')], done: stepDone('loan-approval') || ticked(p, 'Loan approval deadline') }));
      out.push(task({ key: 'appraisal-complete', label: `Resolve the appraisal for ${n}`, produces: 'the appraisal and any gap resolved before the deadline, or a documented cash-purchase choice not to obtain one', href: stepHref('appraise'), support: [L.pro('appraiser')], done: stepDone('appraise') || ticked(p, 'Appraisal deadline') }));
      out.push(task({ key: 'contract-title', label: `Review the title commitment for ${n}`, produces: 'requirements, easements and any HOA or other recorded restrictions reviewed within the contract period; mark the title roadmap task done', href: stepHref('title'), record: { label: 'I reviewed it: mark it done', row: { when: dayOf(d, now), what: TITLE_REVIEWED, who: 'Me', resolved: true }, step: 'title' }, support: [L.pro('title'), L.caseStage('appraisal', 'Appraisal and title')], done: recordDone(p, TITLE_REVIEWED, stepDone('title')) }));
      out.push(task({ key: 'bound-insurance', label: `Have insurance in place for ${n} by closing`, produces: 'written coverage confirmation and its start date; mark the insurance activation roadmap task done', href: stepHref('bind-insurance'), record: { label: 'It’s in place: mark it done', row: { when: dayOf(d, now), what: INSURED_ROW, who: 'Me', resolved: true }, step: 'bind-insurance' }, support: [L.pro('insurance')], done: recordDone(p, INSURED_ROW, stepDone('bind-insurance')) }));
      out.push(task({ key: 'final-walkthrough', label: `Do the final walkthrough of ${n}`, produces: 'agreed repairs, condition and possession checked with your agent or broker; mark the walkthrough roadmap task done', href: stepHref('walkthrough'), record: { label: 'I did the walkthrough: mark it done', row: { when: dayOf(d, now), what: WALKTHROUGH_ROW, who: 'Me', resolved: true }, step: 'walkthrough' }, done: recordDone(p, WALKTHROUGH_ROW, stepDone('walkthrough')) }));
      const closedTick = p.dates.some((x) => sameEvent(x, 'Closing') && !!x.resolved && (!x.when || x.when <= dayOf(d, now)));
      out.push(task({ key: 'close', label: closedTick ? `The closing is marked handled: mark ${n} closed` : `Close on ${n}`, produces: closedTick ? 'the new-owner tasks here (keep the signed closing statement and the recorded deed)' : 'the signed closing statement and the deed. Then mark it closed and the new-owner tasks appear here', href: ROADMAP_HREF, advance: { stage: 'closed', label: 'It closed: mark it closed', /* (the open Closing row is ticked with it, so Key dates reads “handled”: its date is kept, or set to today when blank; a date still ahead stays open) */ ...(p.dates.some((x) => sameDate(x, 'Closing') && !x.resolved) ? { ticks: ['Closing'] } : {}) }, support: [L.caseStage('closing', 'Closing')], done: false }));
    } else {
      // California homes of 1–4 units: a trustee-sale win isn't final until the eligible-bidder windows close (Civil Code 2924m).
      const ca2924m = d.kind === 'trustee' && d.state === 'CA';
      const likely = w === 'lien' && d.state === 'NV' ? nvLienDueLikelyPassed(d, now) : '';
      const dueToday = w === 'lien' && d.state === 'NV' && !likely && washoeOpenDay(d, nvLienDue(d, p)) === nvParts(now).day && !p.dates.some((x) => sameDate(x, 'Payment deadline') && (x.when || x.resolved) && !lienRowUnsure(d, p, x));
      const rule = d.county === 'Clark' ? 'the next business day the Clark Treasurer’s office is open after the sale' : w === 'lien' && washoeOpenDay(d, nvLienDue(d, p)) !== nvLienDue(d, p) ? 'the first day after the sale the Treasurer’s office is likely open*' : 'the day after the sale';
      // (A Payment deadline row typed later than the law's day: not counted unless the treasurer set it in writing.)
      const lienLaterRow = w === 'lien' ? p.dates.find((x) => lienPayLater(d, p, x)) : undefined;
      const lienLaterNote = lienLaterRow ? ` Your Payment deadline row says ${prettyDay(lienLaterRow.when)}: if the notice of sale, or the treasurer that held the sale in writing, set that later time*, pay by then and mark it handled.` : '';
      // (Clark, from 10 a.m. to 5 p.m. on the payment day: the winner's time is over, the alternates' isn't.)
      const clarkAfterWinner = dueToday && d.county === 'Clark' && nvPastCutoff(now);
      // After the sale day with nothing marked paid: Clark's tax sale was due by 1:00 p.m. that day, Washoe's by 5:00 p.m. the next
      // day (Treasurer notices and FAQ); an IRS sale in full at acceptance, or the rest within at most 1 month (26 U.S.C. 6335(e)).
      const salePast = p.dates.find((x) => sameDate(x, 'Sale day') && !!x.when && x.when < (d.state === 'NV' ? nvParts(now).day : dayOf(d, now)))?.when ?? '';
      const noPayRow = !p.dates.some((x) => sameDate(x, 'Payment deadline') && !!x.when);
      const tps = taxPayState(d, p, now);
      const taxLate = !likely && !clarkAfterWinner && tps.state === 'late';
      // (xs1, E3: the IRS rule is federal, so every state's IRS win gets the same answer.)
      const irsLate = !likely && d.kind === 'irs' && !!salePast && noPayRow;
      // (Trustee, IRS, HOA and sheriff wins after the sale day with nothing marked paid: an answer is needed, either way.)
      // (A Nevada tax sale outside Clark and Washoe: its Treasurer's notice sets the payment terms.)
      const otherTax = d.kind === 'taxSale' && d.county !== 'Clark' && d.county !== 'Washoe' && !sealedBid(d);
      // (xs1, E4: in every state, a won sale past its day with nothing paid asks "Did you pay…?", with its own answer.)
      // (X1u, CL20-1, T20-1: an Arizona sheriff's sale inside its 5 working days: pay by that day, not "Did you pay…?".)
      const azPayDue = azCourtPayOpen(d, p, now);
      // (X1v, CC21-2, T21-1: a dated Payment deadline row, at any distance, names its day; the site's own count stays asterisked.)
      const azRowWords = azCourtPayRowWords(n, d, p, now);
      // (X1w, T22-3: a dated Payment deadline that has passed with nothing paid: while its date step leads, the stage list says
      //  what that step asks: an Arizona sheriff's sale's late step (CC22-3, CL22-2, T22-2), else "Did you pay…? Payment was due…".)
      const passedPay = !paidIn(p, d) && (w === 'auction' || w === 'lien') ? paymentPassed(d, now) : '';
      // (X1x, CL23-3: an Arizona sheriff's sale's list words are short in every case, azPayListLabel.)
      const azListLabel = azPayListLabel(n, d, p, now);
      const payListLabel = azListLabel || (passedPay && p.dates.some((x) => sameDate(x, 'Payment deadline') && x.when === passedPay && !x.resolved) ? `Did you pay for ${n}? Payment was due ${prettyDay(passedPay)}.` : '');
      // (X1v, CL21-2: an Arizona sheriff's sale marked paid: its done task reads as the plain payment, never the late question.)
      const azPaidDone = d.state === 'AZ' && d.kind === 'court' && paidIn(p, d);
      const afterLate = !likely && (['trustee', 'irs', 'hoa', 'court'].includes(d.kind) || otherTax) && !!salePast && noPayRow && !azPayDue;
      const otherLate = afterLate && (d.kind === 'hoa' || d.kind === 'court' || otherTax || (d.kind === 'trustee' && d.state !== 'NV'));
      // (xs1, E4: an Arizona tax lien is paid when the county treasurer sets, within 15 days after the sale closes, A.R.S.
      //  42-18116(A): after the sale day, the time to pay; past those 15 days, "Did you pay…?" with its answer.)
      const azLien = w === 'lien' && d.state === 'AZ' && !!salePast && noPayRow;
      const azLienLate = azLien && plusDaysOf(salePast, 15) < dayOf(d, now);
      const taxDueToday = !likely && !clarkAfterWinner && tps.state === 'due';
      // (Clark, from 1:00 to 4:30 p.m. on the sale day: a parcel won in the morning was due by 1:00, so that winner gets an answer too.)
      const clarkMorningLate = taxDueToday && d.county === 'Clark' && tps.afterOne;
      payTask(clarkMorningLate ? (nvParts(now).hour < 14 ? `Won ${n} this morning? Its payment was due by 1:00 p.m. Nevada time today (${prettyDay(tps.due)}). Bidding on it in the 2:00 p.m. re-auction (held only if needed)? Then pay by 4:30 p.m. Nevada time. The Clark County Treasurer’s notice sets the exact times.` : `Did you win ${n} in the 2:00 p.m. re-auction? Then pay by 4:30 p.m. Nevada time today (${prettyDay(tps.due)}). Won it earlier? Its payment was due by 1:00 p.m. The Clark County Treasurer’s notice sets the exact times.`) + ` Clark’s rules say a winner who doesn’t pay loses the deposit and is banned from later sales.` : taxDueToday ? `Pay for ${n} by ${d.county === 'Clark' ? `1:00 p.m. Nevada time today, ${prettyDay(tps.due)} (4:30 p.m. for a parcel re-auctioned at 2:00 p.m.; the notice sets the exact time)` : (washoeTaxWhen(tps) || `5:00 p.m. Nevada time ${tps.sale === nvParts(now).day ? 'tomorrow' : 'today'}, ${prettyDay(tps.due)}`)}${washoeTaxWhen(tps) ? '' : `: the ${d.county} County Treasurer’s deadline`}. ${d.county === 'Clark' ? 'Clark’s rules say a winner who doesn’t pay loses the deposit and is banned from later sales.' : 'If you don’t, the Treasurer can keep your $500 deposit and offer the parcel again*.'}` : taxLate ? `Did you pay for ${n}? ${d.county === 'Clark' ? `Clark County’s payment was due by 1:00 p.m. Nevada time on the sale day, ${prettyDay(tps.sale)} (4:30 p.m. for a parcel re-auctioned at 2:00 p.m.; the Treasurer’s notice sets the exact times)` : `Washoe County’s balance was due by ${washoeTaxWhen(tps, true) || `5:00 p.m. Nevada time the day after the sale (${prettyDay(tps.due)})`}`}. ${d.county === 'Clark' ? 'Clark’s rules say a winner who doesn’t pay loses the deposit and is banned from later sales.' : 'If you didn’t, the Treasurer can keep your $500 deposit and offer the parcel again*.'}` : azPayDue ? azCourtPayWords(n, d, p, azPayDue, now) : /* (X1v, CC21-2, T21-1) */ azRowWords ? azRowWords : otherLate && !azPaidDone ? `Did you pay for ${n}? ${/* (X1v, CL21-6; X1w, CL22-3: the day and the rule in one sentence, 12-1624 cited once) */ azCourtPaidBy(d, p, now) || (d.state !== 'NV' ? latePayRule(d) : otherTax ? 'The Treasurer’s sale notice, or the online auction’s terms of sale, sets when payment is due*' : d.kind === 'hoa' ? 'Nevada HOA sales go to the highest cash bidder (NRS 116.31164(6)(b)), so payment is usually due at the sale*' : 'The seller sets the payment deadline, usually in the sale notice*')}. If you haven’t paid, contact ${sellerShort(d.kind, d.state)} and an attorney today${d.state !== 'NV' ? latePayRisk(d) : d.kind === 'court' ? '; a winner who doesn’t pay can be held liable for the loss (NRS 21.160)' : ''}. ${d.kind === 'hoa' ? 'If the HOA’s foreclosure agent gave you a later time' : /* (X1t, CC19-2) */ d.kind === 'court' && d.state === 'AZ' ? 'If the sheriff agreed in writing to a later deadline' : 'If the notice’s payment deadline hasn’t come yet'}, enter it as the Payment deadline in Key dates.` : irsLate ? `Pay for ${n}: IRS sales are paid in full when the bid is accepted, or, if the notice allowed deferred payment, the rest by its date (no more than 1 month after the sale). If you haven’t paid, contact the IRS sale officer named in the notice today (26 U.S.C. 6335(e)); if the notice gave a later date within 1 month of the sale, enter it as the Payment deadline in Key dates.` : likely ? `Did you pay for ${n}? Its payment deadline was likely ${likely === nvParts(now).day ? 'today' : prettyDay(likely)} ${d.county === 'Clark' ? 'at 10:00 a.m. Nevada time for the winner, or 2:00 or 5:00 p.m. for an alternate offered the parcel (unless the Treasurer set other times)*' : 'at 10 a.m. Nevada time*'} (${rule}). If the sale ran into a later day, your deadline is later: change the Sale day in its deal packet’s Key dates first.${lienLaterNote} If you paid, mark it handled. If you didn’t pay${lienLaterNote ? ' by your deadline' : ''}, the certificate isn’t yours (NRS 271.560): mark the deal passed.${d.county === 'Clark' ? ' If you were an alternate and it went to someone else, mark the deal passed too.' : ''}${d.county === 'Clark' ? ` ${CLARK_TIMES}` : ''} Not sure? Ask ${sellerShort('lien')}.` : dueToday ? (d.county === 'Clark' ? clarkPayText(n, clarkAfterWinner ? 'afternoon' : 'morning', clarkAfterWinner ? ' If the sale ran into a later day, your deadline is later: change the Sale day in its deal packet’s Key dates first.' : ` That’s ${rule}, or later if the sale ran into a later day.`) : `Pay for ${n} before 10 a.m. Nevada time today*. That’s ${rule}, or later if the sale ran into a later day.`) : azLienLate ? `Did you pay for ${n}? An Arizona tax lien is paid at the time the county treasurer sets, within 15 days after the sale closes (A.R.S. 42-18116(A)); an online sale may close after its first day*. If you haven’t paid, contact the county treasurer today: it can resell the lien, sue for the amount bid, or bar you from buying tax liens in any Arizona county for up to a year (42-18116(B)). If the treasurer gave you a later time, enter it as the Payment deadline in Key dates.` : azLien ? `Pay for ${n} at the time the county treasurer sets, within 15 days after the sale closes (A.R.S. 42-18116(A)): enter that date as the Payment deadline in Key dates. A buyer who doesn’t pay can lose the lien, be sued for the amount bid, or be barred from buying tax liens in any Arizona county for up to a year (42-18116(B)).` : w === 'lien' && d.state === 'NV' ? (d.county === 'Clark' ? (nvLienDue(d, p) ? `Pay for ${n} by 10:00 a.m. Nevada time on ${prettyDay(nvLienDue(d, p))} if you were the winner*. That’s the next business day the Clark Treasurer’s office is open after the sale, or later if your parcel sold on a later sale day. An alternate pays only if the Treasurer offers it the parcel that day: by 2:00 p.m. (first) or 5:00 p.m. (second), unless it sets other times. These are the Clark County Treasurer’s times; a city’s own SID sale may set other terms: check its notice*. Enter the date in Key dates.` : `Pay for ${n} by 10:00 a.m. Nevada time the business day after the sale. After a Thursday sale that may be the next Monday*. An alternate pays only if the Treasurer offers it the parcel that day: by 2:00 p.m. (first) or 5:00 p.m. (second), unless it sets other times. These are the Clark County Treasurer’s times; a city’s own SID sale may set other terms: check its notice*. Enter the date in Key dates.`) : `Pay for ${n} before 10 a.m. Nevada time the day after the sale (NRS 271.560). The notice of sale may say otherwise*. Enter the date in Key dates.`) : (d.state === 'NV' && d.kind === 'trustee' && p.dates.some((x) => sameDate(x, 'Sale day') && !!x.when && x.when < nvParts(now).day) && !p.dates.some((x) => sameDate(x, 'Payment deadline') && !!x.when)) ? `Pay for ${n} now: Nevada trustee sales are usually paid in full at the sale, often by cashier’s check*. If you haven’t paid, contact the trustee and an attorney today; the trustee can resell it, and a winner who doesn’t pay can be held liable for the loss (NRS 107.083).` : d.state === 'NV' && (['trustee', 'irs', 'hoa', 'court'].includes(d.kind) || otherTax) && noPayRow && p.dates.some((x) => sameDate(x, 'Sale day') && x.when === nvParts(now).day) ? (d.kind === 'trustee' ? `Pay for ${n} now: Nevada trustee sales are usually paid in full at the sale, often by cashier’s check*. If the trustee gave you a later time, enter it as the Payment deadline in Key dates.` : d.kind === 'irs' ? `Pay for ${n}: IRS sales are paid in full when the bid is accepted, or, if the notice allowed deferred payment, the rest by its date (no more than 1 month after the sale, 26 U.S.C. 6335(e)). Enter that date as the Payment deadline in Key dates.` : d.kind === 'hoa' ? `Pay for ${n} now: Nevada HOA sales go to the highest cash bidder (NRS 116.31164(6)(b)), so payment is usually due at the sale*. If the HOA’s foreclosure agent gave you a later time, enter it as the Payment deadline in Key dates.` : `Pay for ${n} by the payment deadline the sale notice sets*: enter it as the Payment deadline in Key dates, and pay by then.`) : irsMonthStep(d, p, now, n) ? irsMonthStep(d, p, now, n) : d.state === 'NV' && p.dates.some((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved) ? `Pay for ${n} by its payment deadline (${prettyDay(p.dates.find((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved)!.when)})${d.kind === 'taxSale' && treasurerGave(p) ? ', the date the Treasurer gave you in writing: the amount due' : ': the amount due, as the notice says'}. Mark it paid once you have.${d.kind === 'irs' && !irsSaleDay(p) ? ' Enter the Sale day in Key dates too: an IRS sale can defer part of the price for no more than 1 month after it (26 U.S.C. 6335(e)), and the steps check this date against it.' : ''}` : /* (a Eureka sealed bid: the payment went in with the bid, so the open row is the question) */ sealedBid(d) && !ticked(p, SEALED_ROW) && p.dates.some((x) => sameDate(x, SEALED_ROW)) ? `Your sealed bid and full payment for ${n} were due ${((w) => (w ? prettyDay(w) : 'before the sale'))(p.dates.filter((x) => sameDate(x, SEALED_ROW) && !!x.when).map((x) => x.when).sort()[0] ?? '')}: if they went in on time, mark “${SEALED_ROW}” handled.` : `Pay for ${n} as the sale requires.${/* (a Nevada win with no Sale day: the deadlines count from it) */ d.state === 'NV' && !p.dates.some((x) => sameDate(x, 'Sale day') && !!x.when) && !(ownPay && ownPay.when < dayOf(d, now)) ? ' Enter the Sale day in Key dates to see your deadlines.' : ''}${ownPay && ownPay.when < dayOf(d, now) ? ` Your own reminder’s date (${prettyDay(ownPay.when)}) has passed: if you haven’t paid, contact ${d.kind === 'irs' ? 'the IRS sale officer named in the notice' : sellerShort(d.kind, d.state)}${['trustee', 'hoa', 'court'].includes(d.kind) ? ' and an attorney' : ''} today${d.kind === 'trustee' ? ' (a winner who doesn’t pay can be held liable for the loss, NRS 107.083)' : d.kind === 'court' ? ' (a winner who doesn’t pay can be held liable for the loss, NRS 21.160)' : ''}, and enter the Sale day in Key dates so the steps can check the deadline.` : ''}`, clarkAfterWinner ? 'a receipt if you paid, or the deal marked passed once your time is over or it went to someone else' : likely || taxLate || azLienLate ? 'a receipt if you paid, or the deal marked passed if you didn’t' : w === 'lien' ? 'the receipt, and the certificate you’re owed, in its evidence log' : d.state === 'NV' && d.kind === 'trustee' ? 'the receipt, and the trustee’s deed you’re owed, in its evidence log' : d.state === 'NV' && d.kind === 'taxSale' ? 'the receipt, and the Treasurer’s deed you’re owed, in its evidence log' : d.state === 'CA' && d.kind === 'taxSale' ? 'the receipt, and the tax deed (the tax collector’s deed) you’re owed, in its evidence log' : d.state === 'CA' && d.kind === 'trustee' ? 'the receipt, and the trustee’s deed you’re owed once the sale is final, in its evidence log' : caCourtUnconfirmed(d) ? 'the receipt, and the certificate of sale or deed of sale you’re owed, in its evidence log' : certificateFirst(d) ? 'the receipt, and the certificate of sale you’re owed, in its evidence log' : 'the receipt, and the deed or certificate you’re owed, in its evidence log', likely || clarkAfterWinner || taxLate || afterLate || azLienLate ? -1 : taxDueToday || dueToday ? 0 : azPayDue && /* (X1u, CL20-1: counted down, and “You’ll have” set aside, only on the day before and the day itself; earlier, as on the sale day and Arizona’s tax-lien window, it keeps “You’ll have”) */ Math.round((Date.parse(`${azPayDue}T12:00:00Z`) - Date.parse(`${dayOf(d, now)}T12:00:00Z`)) / 864e5) <= 1 ? Math.round((Date.parse(`${azPayDue}T12:00:00Z`) - Date.parse(`${dayOf(d, now)}T12:00:00Z`)) / 864e5) : undefined, d.county === 'Clark' && (likely || clarkAfterWinner) ? CLARK_PASS : clarkMorningLate ? 'I didn’t pay by 1:00 p.m.: mark it passed' : undefined, taxLate || clarkMorningLate ? { when: tps.due, what: 'Payment deadline', who: `${d.county} County Treasurer` } : undefined, clarkMorningLate);
      // (X1u, CL20-1: the in-window step offers to enter that day as the Payment deadline; a later day the sheriff agreed to in
      //  writing is typed over it in Key dates.)
      if (azPayDue && out.length && out[out.length - 1].key === 'ev-terms' && !out[out.length - 1].redate) out[out.length - 1] = { ...out[out.length - 1], redate: { label: `Enter ${prettyDay(azPayDue)} as the Payment deadline`, row: 'Payment deadline', when: azPayDue, /* (X1v, CC21-2: the reader's own entry, not the sheriff's; X1w, CC22-1: who "Me", as "I paid" writes it, so Key dates doesn't ask to finish it; the step keeps the count asterisked, azCourtPayRowWords) */ who: 'Me' } };
      // (X1x, CC23-3, CL23-1: a row on another day than the count, neither passed: the same button re-dates it.)
      { const re = azPayRedate(d, p, now); if (re && out.length && out[out.length - 1].key === 'ev-terms' && !out[out.length - 1].redate) out[out.length - 1] = { ...out[out.length - 1], redate: re }; }
      if (payListLabel && out.length && out[out.length - 1].key === 'ev-terms' && !out[out.length - 1].done && (!!azListLabel || /^Pay for .+ as the sale requires\.$|^Pay for .+ by its payment deadline \(/.test(out[out.length - 1].label))) out[out.length - 1] = { ...out[out.length - 1], listLabel: payListLabel };
      if (d.state === 'NV' && d.kind === 'taxSale' && !deedOnRecord(p, now)) out.push(sidAffidavitTask(d, p, now, n));
      out.push(...sidTasks(d, p, now, n));
      // (California, a paid trustee-sale win: the eligible bidders' windows lead until the win is final, Civil Code 2924m.)
      { const t = caFinalTask(d as Deal, p, now, n); if (t && paidIn(p, d)) out.push(t); }
      // (California, a paid court-sale win: whether its notice of sale says it's subject to redemption comes first, CCP 729.010.)
      { const t = caCourtTask(d as Deal, p, now, n); if (t && paidIn(p, d)) out.push(t); }
      // (cafix14: then, on a rent or commercial plan, whether the sale paid the debt, CCP 729.030.)
      { const t = caCourtPaidTask(d as Deal, p, now, n); if (t && paidIn(p, d)) out.push(t); }
      if (d.state === 'NV' && d.kind === 'taxSale' && p.dates.some((x) => sameDate(x, SID_VOID_ROW))) return out;
      if (w === 'auction' && !ev('insurance')) area('insurance', `Insure ${n} right away`, certificateFirst(d) ? 'a policy that covers your interest from the day of the sale (ask your insurance agent how to insure a certificate of sale)*, in its evidence log' : 'a policy in your name from the day you own it, in its evidence log', [L.pro('insurance')]);
      if (w === 'auction' && (d.plan === 'flip' || d.plan === 'rent')) out.push(wonPrice(d as Deal, p, n));
      out.push(task({ key: 'dates', label: w === 'lien' ? (paidIn(p, d) ? `Put ${n}’s certificate date on its calendar` : `Put ${n}’s payment deadline on its calendar`) : paidAtWin(d) ? `Put ${n}’s recording date on its calendar` : `Put ${n}’s payment and recording deadlines on its calendar`, produces: w === 'lien' ? (paidIn(p, d) ? 'when you’ll receive the certificate, on one calendar (the payment is done)' : 'the payment deadline and when you’ll receive the certificate, on one calendar') : paidAtWin(d) ? (certificateFirst(d) ? 'when the certificate of sale should be recorded, on one calendar (the payment is done)' : ca2924m ? 'when the deed should be recorded, on one calendar (the payment is done); for a home of 1–4 units, the eligible bidders’ windows (15 days after the sale, and 45 if one gave notice) come first, since your win isn’t final until they pass, unless an exception applies*' : 'when the deed should be recorded, on one calendar (the payment is done)') : d.kind === 'irs' && certificateFirst(d) ? 'the payment deadline and when you’ll receive the certificate of sale, on one calendar' : ca2924m ? 'the payment deadline and when the deed should be recorded, on one calendar; for a home of 1–4 units, also the eligible-bidder windows (15 and 45 days after the sale), since your win isn’t final until they close, unless an exception applies*' : certificateFirst(d) ? 'the payment deadline and when the certificate of sale should be recorded, on one calendar' : 'the payment deadline and when the deed or certificate should be recorded, on one calendar', href: packetHref(d, 'dates'), support: [L.guides], done: calendarComplete(forCalendar(d, p, stage), stage) }));
      if (w === 'auction') {
        area('title', `Have a title professional check what ${n}’s sale gives you and what still stands against it`, certificateFirst(d) ? 'what the certificate gives you, what still stands against it, and when a deed can follow, in its evidence log' : 'a title report or written answer listing any liens or claims that survive the sale, in its evidence log', [L.pro('title')]);
      }
      // A Nevada HOA or sheriff's sale gives a certificate of sale first; the deed comes only after the redemption period
      // (60 days, NRS 116.31166; 1 year, NRS 21.210), if no one redeems.
      // The SID certificate paid in time: the Treasurer can't issue the deed until the city or county files its affidavit
      // that it was paid (NRS 361.595(6)).
      { const t = sidPaidAffidavit(d, p, now, n); if (t) out.push(t); }
      const certFirst = certificateFirst(d);
      const recordedTick = w !== 'lien' && (d.state === 'NV' && d.kind === 'taxSale' ? deedOnRecord(p, now) : recordedOn(p, now, d));
      const certDay = certFirst ? p.dates.find((x) => RECORDED_ROWS.some((r) => sameDate(x, r)) && !!x.resolved && !!x.when)?.when ?? '' : '';
      { const rec = task({ key: 'record', label: recordedTick ? `The ${certFirst ? 'certificate of sale' : 'deed'} for ${n} is ${certFirst && d.kind === 'irs' ? 'in hand' : 'recorded'}: mark it to go on to the next tasks` : w === 'lien' ? `Get the certificate for ${n}` : certFirst ? (d.kind === 'irs' ? `Get the certificate of sale for ${n}` : d.state === 'NV' && d.kind === 'hoa' ? `Confirm the certificate of sale for ${n} is recorded (whoever ran the sale records it, NRS 116.31166(2))` : d.state === 'NV' && d.kind === 'court' ? `Confirm the certificate of sale for ${n} is recorded (the sheriff files a copy with the county recorder, NRS 21.190)` : d.state === 'CA' && d.kind === 'court' ? `Confirm the certificate of sale for ${n} is recorded (the levying officer gives it to you and records a duplicate with the county recorder, CCP 729.040)` : d.state === 'CA' && d.kind === 'hoa' ? `Confirm the certificate of sale for ${n} is recorded (ask the trustee who ran the sale how it issues and records it, CCP 729.040*)` : /* (xs1, E1) */ d.state === 'UT' && d.kind === 'court' ? `Confirm the certificate of sale for ${n} is recorded (the officer who made the sale gives it to you and records a duplicate with the county recorder, URCP 69B(i))` : d.state === 'AZ' && d.kind === 'court' ? `Get the certificate of sale for ${n} recorded, and keep the original safe: the sheriff asks for it before giving the deed (A.R.S. 12-1286(A))` : `Get the certificate of sale for ${n} recorded`) : d.state === 'NV' && d.kind === 'taxSale' ? `Confirm the Treasurer recorded the deed for ${n} (it records it at your cost before giving it to you, NRS 361.595(7))` : d.state === 'NV' && d.kind === 'trustee' ? `Confirm the deed for ${n} is recorded (the trustee records it within 30 days of the sale, or gives it to you to record, NRS 107.080(10))` : `Get the deed for ${n} recorded`, produces: w === 'lien' ? 'the certificate in your records. Then mark it in hand and the holding tasks appear here' : certFirst ? `the ${d.kind === 'irs' ? '' : 'recorded '}certificate of sale. ${/* (X1p, CL15-4: the row already ticked: the button, not "mark the certificate" again) */ /* (X1r, CL17-3: the press (or the mark) first, as something to do now, then the deed months away: "Then" no longer reads as "once the deed comes") */ recordedTick ? `Now press “${d.kind === 'irs' ? 'I have the certificate of sale: mark it' : 'The certificate of sale is recorded: mark it'}”${certDay ? ` (the certificate’s date stays ${prettyDay(certDay)})` : ' (its date is set to today: change it to the date on the certificate if different)'}, and the tasks for the wait appear here.` : `Then mark the certificate ${d.kind === 'irs' ? 'received' : 'recorded'} (its date is set to today: change it to the date on the certificate if different), and the tasks for the wait appear here.`} ${/* (X1q, CC16-3: an Arizona court sale's deed waits for every period, A.R.S. 12-1282(C), 12-1286(A)) */ (azCourt(d) ? azCertDeedWords(d) : `The deed comes after the redemption period (${waitWord(d)} after the sale), if no one redeems.`).replace(/\.$/, '')}` : recordedTick ? /* (X1p, CL15-4) */ 'the recorded deed, already ticked in Key dates. Press the button to go on to the new-owner tasks' : 'the recorded deed. Then mark it recorded (its date is set to today: change it to the recording date on the deed if different) and the new-owner tasks appear here', href: ROADMAP_HREF, advance: { stage: 'closed', label: w === 'lien' ? 'I have the certificate: mark it' : certFirst ? (d.kind === 'irs' ? 'I have the certificate of sale: mark it' : 'The certificate of sale is recorded: mark it') : 'The deed is recorded: mark it', ticks: w === 'lien' ? [] : [d.kind === 'taxSale' && d.state === 'NV' ? 'Treasurer’s deed recorded' : certFirst ? (d.kind === 'irs' ? 'Certificate of sale received' : 'Certificate of sale recorded') : d.kind === 'trustee' ? 'Deed recorded' : 'Deed or certificate recorded', ...RECORDED_ROWS], tickWho: d.kind === 'trustee' ? 'The trustee' : d.kind === 'taxSale' ? 'The county treasurer' : d.kind === 'irs' ? 'The IRS' : d.kind === 'hoa' ? 'The person who conducted the sale (the HOA’s agent)' : 'The sheriff' }, support: [L.guides], done: false }); if (recordedTick) out.unshift(rec); else out.push(rec); }
    }
    return out;
  }

  if (stage === 'closed') {
    // (A sale that may be void comes first, wherever the stage was moved.)
    if (d.state === 'NV' && d.kind === 'taxSale') { const due = sidPayDue(p, now); if (due) out.push(task({ key: 'sid-pay', label: `Pay off what’s owed on the special improvement district (SID) certificate for ${n}${due.to} by ${prettyDay(due.dl)}, or the sale is void (NRS 361.595(6))${due.also ? `.${due.also.replace(/\.$/, '')}` : ''}${due.dl === sidDeadline(p) && sidClosedNote(d, p, now, due.payee) ? `.${sidClosedNote(d, p, now, due.payee).replace(/\.$/, '')}` : ''}`, produces: 'the payment to the city, town or county’s treasurer, with its receipt, and its affidavit sent to the County Treasurer (NRS 361.595(6)). If you mail the payment, have it arrive by the deadline: don’t count on the postmark*', href: packetHref(d, 'dates'), tick: { label: 'I paid it: mark it handled', row: due.row, setWhen: dayOf(d, now) }, support: [], done: false })); }
    if (d.state === 'NV' && d.kind === 'taxSale' && sidUnasked(d) && !sidAnswered(p)) out.push(sidAffidavitTask(d, p, now, n));
    else if (d.state === 'NV' && d.kind === 'taxSale' && sidState(d) !== 'void' && sidSecondOpen(p, now)) out.push(sidAffidavitTask(d, p, now, n));
    if (d.state === 'NV' && d.kind === 'taxSale') { const t = sidPaidAffidavit(d, p, now, n); if (t && !t.done) out.push(t); }
    if (d.state === 'NV' && d.kind === 'taxSale') { const st = sidTasks(d, p, now, n).filter((t) => !t.done); if (st.length) { out.push(...st); return out; } }
    if (w === 'lien') {
      if ((d.state === 'NV' || d.state === 'AZ') && redeemedIn(p)) { out.push(lienPayoff(d, p)); return out; }
      out.push(task({ key: 'track', label: `Start tracking ${n}`, produces: d.state === 'NV' ? 'its payoff date and interest on one record, plus any later taxes you paid and the written notice of them you gave the Treasurer (without that notice, they aren’t repaid: NRS 271.595(1))' : d.state === 'AZ' ? /* (xs1, E6) */ 'its payoff date and interest on one record, plus any later taxes you paid, endorsed on your certificate of purchase by the county treasurer: a redemption repays later taxes that were endorsed (A.R.S. 42-18153(2)), so without that, they may not be repaid*' : 'its payoff date, interest and any later taxes on one record', href: stepHref('c-hold'), support: [L.guides], ...(d.state === 'NV' || d.state === 'AZ' ? { advance2: lienPaidButton(d, stage) } : {}), done: stepDone('c-hold') }));
      out.push(task({ key: 'stage', label: `Mark ${n} as ${stageLabel('owned', d).toLowerCase()}`, produces: 'the holding tasks: payoffs, interest and what to do if it’s never paid', href: ROADMAP_HREF, setStage: 'owned', done: false }));
      return out;
    }
    // (California, a court sale at the certificate stage not yet answered: whether its notice says it's subject to redemption, CCP 729.010.)
    { const t = redeemedIn(p) ? undefined : caCourtTask(d as Deal, p, now, n); if (t) out.push(t); }
    { const t = redeemedIn(p) ? undefined : caCourtPaidTask(d as Deal, p, now, n); if (t) out.push(t); }
    // It was redeemed: collect the payoff (your price plus what the law adds), then it's finished.
    if ((certificateFirst(d) || /* (xs1, E2) */ txRedemption(d)) && redeemedIn(p)) {
      out.push(task({ key: 'payoff', label: `${redeemedSold(d) ? 'Settle' : 'Collect'} the redemption money for ${n}${/* (calows21, T29-F1: a deal the reader sold names their buyer; calows22, C30-F2: settled, as the attorney says, not collected) */ ((x) => (x ? `. ${x}` : ''))(redeemedSold(d))}`, produces: /* (calows23, C31-F2 and CL31-3: a sold deal's money may be the buyer's, so no payoff promised to the reader, and short; xs1, E7: every state's sold deal) */ redeemedSold(d) && !(d.state === 'CA' && (d.kind === 'court' || d.kind === 'hoa')) ? `the redemption money settled as your attorney advises, with a receipt. ${soldPayoffHow(d)} Then mark it finished` : redeemedSold(d) ? `the redemption money settled as your attorney advises, with a receipt. The person who redeemed deposits it with ${d.kind === 'court' ? 'the levying officer (usually the sheriff)' : 'the trustee who ran the sale*'}, who pays it to the purchaser ${/* (calows24, CL32-3: named) */ d.kind === 'court' ? 'at the sheriff’s sale (you, on its records)' : 'at the trustee’s sale (you, on its records*)'}, and a certificate of redemption is recorded (CCP 729.060, 729.080(b)${d.kind === 'hoa' ? ', which CCP 729.035 applies to an HOA sale*' : ''}). Ask ${d.kind === 'court' ? 'the sheriff’s civil office' : 'the trustee who ran the sale'} when it will be paid. Then mark it finished` : `the payoff (${d.state === 'NV' && d.kind === 'hoa' ? 'your price plus 1% a month, plus the taxes, assessments, payments on earlier liens (with interest) and needed upkeep you paid: have your receipts ready' : d.state === 'NV' && d.kind === 'court' ? 'your price plus 1% a month, plus the taxes, assessments and payments on earlier liens you paid, with interest, minus any rent you collected, or were entitled to collect, during the wait (NRS 21.210, 21.250): have your receipts ready' : d.state === 'CA' && (d.kind === 'hoa' || d.kind === 'court') ? `${redeemedSold(d) ? 'the price you paid at the sale' : 'your price'}, plus reasonable amounts you paid for taxes, assessments, fire insurance, upkeep and repairs, and any payment on an earlier lien needed to protect your interest, all with interest at the rate on money judgments, less any rents and profits you received, or the value of your use of the property, which can be offset (CCP 729.060${d.kind === 'hoa' ? ', which CCP 729.035 applies to an HOA sale*' : ''}): have your receipts ready` : d.kind === 'irs' ? 'your price plus interest at 20% a year, compounded daily (26 U.S.C. 6337(b), 6622)' : payoffAmount(d) || 'your price plus what the law adds'}) and a receipt. ${d.state === 'CA' && (d.kind === 'hoa' || d.kind === 'court') && redeemedSold(d) ? `The person who redeemed deposits the money with ${d.kind === 'court' ? 'the levying officer (usually the sheriff)' : 'the trustee who ran the sale*'}, who pays it to the purchaser, and a certificate of redemption is recorded (CCP 729.060, 729.080(b)). Ask ${d.kind === 'court' ? 'the sheriff’s civil office' : 'the trustee who ran the sale'} when it will be paid.` : d.state === 'CA' && (d.kind === 'hoa' || d.kind === 'court') ? `The person who redeemed deposits the money with ${d.kind === 'court' ? 'the levying officer (usually the sheriff)' : 'whoever ran the sale*'}, who passes it on to you, and a certificate of redemption is recorded (CCP 729.060, 729.080(b)). Ask ${d.kind === 'court' ? 'the sheriff’s civil office' : 'the trustee who ran the sale'} when you’ll be paid.` : payoffHow(d) ? payoffHow(d) : d.kind === 'court' ? 'The person who redeemed pays you, or pays the sheriff, who then pays you (NRS 21.230): ask the sheriff’s civil office whether it holds the money.' : d.kind === 'irs' ? 'The person who redeemed pays you; only if you can’t be found in the county is it paid to the IRS for you (26 U.S.C. 6337(b)(2)).' : 'The person who redeemed pays you (NRS 116.31166(3)). If the former owner redeemed, you sign a certificate of redemption for them, which is then recorded (116.31166(5)); if a lender redeemed, whoever ran the sale gives it a deed (116.31166(6)). Ask your attorney which applies.'} Then mark it finished`, href: packetHref(d, 'dates'), tick: { label: redeemedSold(d) ? `The redemption money for ${n} is settled: mark it finished` : `I was repaid for ${n}: mark it finished`, row: REDEEMED_ROW, then: 'passed' }, undo: { label: 'Not redeemed after all? Undo', removeRow: REDEEMED_ROW, ...(/* (xs1, T35-F2: back to the stage it had when the redemption was pressed, saved on the row) */ ((f) => (f && isDealStage(f) ? { then: f as DealStage } : !p.dates.some((x) => RECORDED_ROWS.some((r) => sameDate(x, r)) && !!x.resolved) ? { then: 'contract' as DealStage } : {}))(p.dates.find((x) => sameDate(x, REDEEMED_ROW) && !x.own)?.from)) }, answer: true, support: [L.pro('attorney')], done: ticked(p, REDEEMED_ROW) }));
      return out;
    }
    // A certificate first: insure it on day one, then the wait, then the deed (each done from the packet's dates).
    const firstWeek = task({ key: 'first-week', label: certificateFirst(d) && handled(p, 'Redemption period ends', now, d) ? `Secure and insure ${n}` : `Your first week with ${n}`, produces: certificateFirst(d) && !deedInHand(d) ? `insurance in your name and a dated record of its condition; locks, utilities and possession as your attorney advises ${handled(p, 'Redemption period ends', now, d) ? 'until the deed is delivered' : 'while the redemption period runs'}*` : `insurance in your name, a dated record of its condition, and, once you lawfully have possession of a vacant ${d.plan === 'commercial' ? 'property' : 'home'}, locks changed and utilities in your name`, href: stepHref('first-week'), support: d.plan === 'flip' ? [L.caseStage('after', 'Your first weeks')] : [L.afterClosing, L.caseStage('after', 'Your first weeks')], done: stepDone('first-week') });
    // Once no one redeemed, the deed comes first (the answer said "ask for the deed").
    const deedFirst = certificateFirst(d) && (handled(p, 'Redemption period ends', now, d) || ticked(p, DEED_AFTER_WAIT));
    // During the redemption wait, someone can redeem any day: that answer rides on whichever task leads.
    const waiting = (certificateFirst(d) && !deedFirst && !redeemedIn(p)) || /* (xs1, E2: a Texas deed-first redemption still running) */ (txRedemption(d) && !!txWaiting(d as Deal, p, now));
    // (X1v, CL21-3: a closed last day's note (azRedeemNote) goes on the first open task that carries the button, the one
    //  that leads, not on every task in the stage's list; the "Wait out" task names the day itself.)
    let redeemNoted = false;
    const withRedeem = (t: PlanTask): PlanTask => { if (!(waiting && !t.advance2)) return t; const b = { ...t, advance2: redeemButton(d, redeemLabel(d, p, now)) }; if (t.done || redeemNoted) return b; redeemNoted = true; return azRedeemNote(b, d, p, now); };
    // (A Nevada trustee or tax deed with no recorded date: its window is counted from it, so that date comes first.)
    const deedMiss = deedDateMissing(d as Deal, p, stage);
    const deedRows = deedMiss ? p.dates.filter((x) => DEED_ROWS[deedMiss].some((r) => sameDate(x, r))) : [];
    const deedRow = [...deedRows].filter((x) => x.when).sort((a, b) => a.when.localeCompare(b.when))[0] ?? deedRows[0];
    if (deedMiss) out.push(task({ key: 'deed-date', label: deedRow?.when && deedRow.when > dayOf(d as Deal, now) ? `Mark ${n}’s deed recording handled in Key dates once it’s recorded (expected ${prettyDay(deedRow.when)})` : deedRow?.when ? `Mark ${n}’s deed recording handled in Key dates to confirm its date (${prettyDay(deedRow.when)})` : deedRow?.resolved ? `Enter the date ${n}’s deed was recorded on its row in Key dates` : `Enter the date ${n}’s deed was recorded in Key dates`, produces: `the recording date in Key dates, marked handled: the ${deedMiss === 'trustee' ? '30-day challenge window (NRS 107.080(5))' : '2-year recovery-suit window’s earliest end (NRS 361.600)'} is counted from it${deedMiss === 'tax' ? ` (${'the 2 years run from the deed’s delivery: the Treasurer records the deed, then delivers it to you, so ask the Treasurer when it was delivered*'})` : ''}`, href: packetHref(d, 'dates'), support: [], done: false }));
    if (!deedFirst) out.push(withRedeem(firstWeek));
    // (xs1, E2: Texas, a tax or HOA sale: the deed is yours, but the former owner can redeem for a while after it.)
    { const tw = txWaitTask(d as Deal, p, now, n); if (tw) out.push(tw); }
    // (xs1, E10: Texas, a trustee's sale: the 15-day rescission window before repairs or new contracts.)
    { const tr = txRescissionTask(d as Deal, p, now, n); if (tr) out.push(tr); }
    const wonLater = w === 'auction' && (d.plan === 'flip' || d.plan === 'rent') ? wonPrice(d as Deal, p, n) : undefined;
    const won = wonLater && !wonLater.done && !bidTyped(d as Deal) ? wonLater : undefined;
    if (won && !deedFirst) out.push(withRedeem(won));
    const nvTrustee = d.state === 'NV' && d.kind === 'trustee';
    const nvTax = d.state === 'NV' && d.kind === 'taxSale';
    const redemptionDone = certificateFirst(d) && handled(p, 'Redemption period ends', now, d);
    const beforeRemodel = task({ key: 'before-remodel', label: (d.state === 'NV' && d.kind === 'trustee') || /* (xs1, E5) */ noOwnerRedemption(d) ? `Check possession and title insurance for ${n} before you remodel` : redemptionDone ? `Check possession and title for ${n} before you remodel` : `Check redemption, possession and title for ${n} before you remodel`, produces: d.state === 'NV' && d.kind === 'trustee' ? `a written answer on lawful possession and when title insurance is available (there’s no owner buy-back after a Nevada trustee’s sale; ${fedRedeem(d, true, now).text})` : noOwnerRedemption(d) ? `a written answer on lawful possession and when title insurance is available (${noOwnerRedemptionWhy(d)}; ${fedRedeem(d, true, now).text})` /* (X1c, CX3-F6; X1e, TX4-F2: California trustee sales too) */ : `${redemptionDone ? 'a written answer on lawful possession and title insurance' : 'a written answer on any redemption period, lawful possession and title insurance'}${/* (X1f, CX5-F4) */ d.kind === 'hoa' && (d.state === 'NV' || d.state === 'CA') ? ` (${fedRedeem(d, true, now).text})` : ''}`, href: stepHref('a-before-remodel'), support: [L.guides], done: stepDone('a-before-remodel') });
    if (w === 'auction' && !nvTrustee && !nvTax && !deedFirst) out.push(withRedeem(beforeRemodel));
    // The redemption wait comes first: the end date on its calendar, the property insured and kept up, no remodeling.
    if (certificateFirst(d)) {
      out.push(task({ key: 'redemption-wait', label: caHoaWaitLabel(d as Deal, p, now, n) || /* (X1b, TX1-F2) */ azutWaitLabel(d as Deal, p, now, n) || (!ticked(p, 'Redemption period ends') && redemptionEnd(d, p) ? `Wait out ${n}’s redemption period (${/* (X1u, CL20-2: a past end says ended) */ redemptionEnd(d, p) < dayOf(d, now) ? 'ended' : 'ends'} ${prettyDay(redemptionEnd(d, p))}, ${redemptionEnd(d, p) === lawRedemptionEnd(d, p) ? `${waitWord(d)} after the sale` : 'the date you entered, later than the law’s'}; confirm with whoever ran the sale)` : ticked(p, 'Redemption period ends') && !handled(p, 'Redemption period ends', now, d) ? `${n}’s redemption period ends ${prettyDay(redemptionEnd(d, p)) || 'soon'}: you marked it early, and it counts once that day has passed, then the deed comes` : `Wait out ${n}’s redemption period (${waitWord(d)} after the sale)`), produces: `the end date on its calendar, the property insured and maintained, ${d.state === 'CA' && (d.kind === 'hoa' || d.kind === 'court') ? `receipts for the taxes, assessments, fire insurance, upkeep, repairs and earlier-lien payments you make (a redemption repays reasonable amounts of these with interest, less any rents or the value of your use, which can be offset, CCP 729.060${d.kind === 'hoa' ? '*' : ''})` : /* (xs1, E1) */ d.state === 'AZ' && d.kind === 'court' ? 'receipts for the taxes and assessments you pay (an Arizona redemption repays your price plus 8%, plus those with interest, A.R.S. 12-1285; not upkeep or repairs*), and a record of the rents you collect (they’re yours, but credited against the redemption price, 12-1288(A)). If the owner or a creditor asks you in writing, before the period ends, for a sworn statement of those rents, the period runs until 5 days after you give it (12-1288(B)). If you don’t give it within a month after the demand, they can sue for an accounting, and the period then runs until 15 days after that case is finally decided (12-1288(C)). After the owner’s period, each later lien creditor (a creditor whose lien came after the judgment) may redeem, one after another, in a 5-day turn each (12-1282(C)), and the sheriff gives the deed only after all of them (12-1286(A)): ask the sheriff’s civil office when that will be' : d.state === 'UT' && d.kind === 'court' ? 'notice, recorded with the county recorder, of what you pay for taxes, assessments, insurance, upkeep, repairs and other liens (a Utah redemption repays those plus 6% only with that notice recorded; without it, they aren’t repaid, URCP 69C(e)), and a record of the rents you collect (they’re yours, but credited against the redemption price, 69C(i)). If someone serves you a written request for an accounting of those rents before the period ends, serve a sworn one: the period then runs until 7 days after you serve it. If you don’t serve it within 30 days after the request, they can sue within 60 days after the request to compel one, and the period then runs until 21 days after the court’s order (69C(i)(2))' : d.kind === 'court' ? 'receipts for the taxes, assessments and earlier liens you pay (a redemption repays those, not upkeep)' : d.kind === 'irs' ? 'your records of what you pay (a redemption repays your price plus 20% a year, compounded daily (26 U.S.C. 6337(b), 6622), not taxes or upkeep)' : 'receipts for the taxes, assessments, payments on earlier liens and needed upkeep you pay'}${/* (X1v, CC21-4, CL21-4: Utah's list ends on the accounting's lawsuit, so the caution is its own sentence, for every case) */ d.state === 'UT' && d.kind === 'court' ? '. Remodeling before the redemption period ends puts that money at risk if someone redeems' : ', and know that remodeling before it ends puts that money at risk if someone redeems'}. Once it has passed, mark “Redemption period ends” handled in its dates`, href: packetHref(d, 'dates'), advance2: redeemButton(d), support: [L.pro('attorney')], done: handled(p, 'Redemption period ends', now, d) || ticked(p, DEED_AFTER_WAIT) }));
      out.push(task({ key: 'deed', label: /* (X1q, CC16-4: in Arizona the sheriff records the original deed and gives the buyer a duplicate original, A.R.S. 12-1286(B)) */ azCourt(d) ? `Get the deed for ${n} from the sheriff, and check that it’s recorded${handled(p, 'Redemption period ends', now, d) ? '' : ', if no one redeemed'}` : handled(p, 'Redemption period ends', now, d) ? `Get the deed for ${n} and record it` : `Get the deed for ${n} and record it, if no one redeemed`, produces: `${azCourt(d) ? `${AZ_DEED_PRODUCES}, then mark “${DEED_AFTER_WAIT}” handled in its dates ${azDeedDateWords(p, d, now)}` : `the deed from ${d.state === 'CA' && d.kind === 'hoa' ? 'the trustee who conducted the sale (a trustee’s deed, CCP 729.080(a))' : d.state === 'CA' && d.kind === 'court' ? 'the levying officer (usually the sheriff; a deed of sale, CCP 729.080(a))' : d.kind === 'hoa' ? 'whoever conducted the sale' : d.kind === 'irs' ? 'the IRS, for your certificate of sale' : /* (xs1, E1) */ d.state === 'AZ' ? 'the sheriff, for your original certificate of sale, only after every redemption period, the junior lien creditors’ 5-day periods included (A.R.S. 12-1286(A))' : d.state === 'UT' ? 'the sheriff (URCP 69C(h))' : 'the sheriff'}, recorded, then mark “${DEED_AFTER_WAIT}” handled in its dates ${/* (a date already typed on the row, not after today, is kept) */ ((w) => w && w <= dayOf(d, now) ? `(its date stays ${prettyDay(w)}: change it to the recording date on the deed if different)` : '(its date is set to today: change it to the recording date on the deed if different)')(p.dates.filter((x) => !x.own && !x.resolved && !!x.when && x.what.trim().toLowerCase() === DEED_AFTER_WAIT.toLowerCase()).map((x) => x.when).sort()[0] ?? '')}`}${handled(p, 'Redemption period ends', now, d) ? '' : /* (xs1, E14: the button's real label; E7: a deal the reader sold settles the money instead) */ redeemedSold(d) ? `. If it was redeemed instead, press “${REDEEMED_SOLD_LABEL}”` : '. If it was redeemed instead, you’re repaid your price plus what the law adds: press “Someone redeemed it: collect the payoff”'}`, href: packetHref(d, 'dates'), tick: { label: 'I have the deed, and it’s recorded: mark it handled', row: DEED_AFTER_WAIT, who: deedWho(d) }, ...(handled(p, 'Redemption period ends', now, d) ? {} : { advance2: redeemButton(d) }), support: [L.pro('title')], done: ticked(p, DEED_AFTER_WAIT) }));
      if (deedFirst) out.push({ ...firstWeek, label: `Secure and insure ${n}` });
      if (deedFirst && w === 'auction' && !nvTrustee && !nvTax) out.push(beforeRemodel);
      if (won && deedFirst) out.push(won);
    }
    // Nevada: a trustee's sale can be challenged for 30 days after the deed is recorded (NRS 107.080(5)), a tax sale's
    // land recovered by a suit within 2 years after the Treasurer's deed (NRS 361.600): their end on the calendar first.
    const win = d.state === 'NV' && d.kind === 'trustee' ? { row: 'Challenge window ends', base: 'Deed recorded', days: 30 } : d.state === 'NV' && d.kind === 'taxSale' ? { row: 'Recovery-suit window ends', base: 'Treasurer’s deed recorded', days: 0 } : null;
    const plusDays = (from: string | undefined, days: number) => (from ? (() => { const t = new Date(`${from}T12:00:00`); t.setDate(t.getDate() + days); return localDay(t); })() : '');
    // A Nevada trustee's sale: the work waits for the challenge window (until its row is ticked).
    const windowOpen = d.state === 'NV' && d.kind === 'trustee' && (!p.dates.some((x) => sameDate(x, 'Challenge window ends') && x.resolved) || !!windowMarkWait(d, p, 'Challenge window ends', now));
    const windowEnd = p.dates.find((x) => sameDate(x, 'Challenge window ends') && x.when)?.when || plusDays(deedRecordedOn(p, true, now), 30);
    const late90 = plusDays(p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when, 90);
    const windowWords = windowEnd ? ` (${prettyDay(windowEnd)}${late90 && late90 > windowEnd ? `, or ${prettyDay(late90)} if anyone wasn’t properly notified; ask your title company` : ''})` : '';
    if (win) {
      const baseDate = deedRecordedOn(p, win.days > 0, now);
      const end = win.days ? plusDays(baseDate, win.days) : '';
      const late = win.days ? plusDays(p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when, 90) : '';
      out.push(task({ key: 'window', label: win.days ? (end ? `Confirm the challenge window’s end for ${n} (${prettyDay(end)}, worked out from the deed’s recording) with your title company` : `Put the challenge window’s end on ${n}’s calendar`) : baseDate && lawWindowEnd(d, { ...p, dates: [{ when: baseDate, what: 'Treasurer’s deed recorded', who: '', resolved: true }] }, 'Recovery-suit window ends') < dayOf(d, now) ? `Add the recovery-suit window’s end to ${n}’s Key dates, and ask your title company whether any suit or counterclaim was filed` : `Put the recovery-suit window’s end on ${n}’s calendar`, produces: win.days ? `the date the challenge window ends, in its Key dates: 30 days after the trustee’s deed was recorded${end ? ` (${prettyDay(end)})` : ''}, or 90 days after the sale${late ? ` (${prettyDay(late)})` : ''} if anyone didn’t get proper notice (NRS 107.080(5), (6)). Ask your title company which applies, and plan repairs and new contracts for after it, as your attorney advises` : `the window’s end date in its Key dates, and a title company’s answer on when it will insure. The window ends 2 years after the Treasurer’s deed was delivered to you (NRS 361.600)${baseDate ? `. The Treasurer records the deed, then delivers it to you, so ask the Treasurer the date it was delivered*. The end is no earlier than ${prettyDay((() => { const t = new Date(`${baseDate}T12:00:00`); t.setFullYear(t.getFullYear() + 2); return localDay(t); })())}, 2 years from its recording on ${prettyDay(baseDate)}` : ''}`, href: packetHref(d, 'dates'), /* (the worked-out end, confirmed: one press types it on the row) */ ...(win.days && end ? { redate: { label: `My title company confirmed ${prettyDay(end)}: use it`, row: win.row, when: end, who: 'Me, with my title company' } } : {}), support: [L.pro('title')], done: p.dates.some((x) => sameDate(x, win.row) && (!!x.when || !!x.resolved)) }));
    }
    if (nvTax) out.push(task({ key: 'before-remodel', label: `Check the recovery-suit window, possession and title for ${n} before you remodel`, produces: 'a written answer on the 2-year recovery-suit window (no owner buy-back after a Nevada tax sale: the owner’s right to pay off ends before the sale, NRS 361.585(3); the 2-year window is in NRS 361.600), lawful possession and when a title company will insure', href: stepHref('a-before-remodel'), support: [L.guides, L.pro('title')], done: stepDone('a-before-remodel') }));
    if (nvTrustee) out.push(task({ key: 'before-remodel', label: d.state === 'NV' && d.kind === 'trustee' ? `Check possession and title insurance for ${n} before you remodel` : `Check redemption, possession and title for ${n} before you remodel`, produces: d.state === 'NV' && d.kind === 'trustee' ? /* (X1e, TX4-F2) */ `a written answer on lawful possession and when title insurance is available (there’s no owner buy-back after a Nevada trustee’s sale; ${fedRedeem(d, true, now).text})` : 'a written answer on any redemption period, lawful possession and title insurance', href: stepHref('a-before-remodel'), support: [L.guides], done: stepDone('a-before-remodel') }));
    if (d.plan === 'flip') {
      // A flip gets the work and the sale, not rental tasks.
      out.push(task({ key: 'repairs', label: certificateFirst(d) && !deedInHand(d) ? `Get repair bids for ${n}, and start the work once you have the deed` : windowOpen && stepDone('repairs') ? `Repairs are marked done for ${n}. Nothing more to do on this step until the challenge window is handled${windowWords}` : windowOpen ? `Get repair bids for ${n} now; start the work after the challenge window ends${windowWords}` : `Get repair bids for ${n} and start the work`, produces: 'written bids, permits where needed, and the work done and checked', href: stepHref('repairs'), support: [L.pro('contractor')], done: stepDone('repairs') && !windowOpen }));
      out.push(task({ key: 'owned', label: /* (after “Start tracking it”, before any month is recorded: say so, so the step visibly moves on) */ owned[d.id] && !owned[d.id].months.length ? `Tracking has started for ${n}: record each month’s repair and holding costs against your budget, starting with the first month` : `Track ${n}’s repair and holding costs against your budget`, produces: flipBudget(d) ? 'a monthly record of what you pay (with $0 rent), shown against the budget in your Fix and flip numbers (repairs, holding and any loan interest and points)' : 'a monthly record of what you pay (with $0 rent), to compare yourself with the repairs and holding costs under Fix and flip in Analyze', href: packetHref(d, 'owned'), done: !!owned[d.id]?.months.length }));
      out.push(task({ key: 'stage', label: `Mark ${n} as ${stageLabel('owned', d).toLowerCase()}`, produces: 'the selling tasks: list it at a price backed by sold comps, and record the sale', href: packetHref(d, 'owned'), setStage: 'owned', done: false }));
      return out;
    }
    if (liveIn(d)) {
      out.push(task({ key: 'rental-repairs', label: `Finish the repairs ${n} needs`, produces: 'required repairs completed and checked, with permits where needed; mark the repairs roadmap task done', href: stepHref('repairs'), support: [L.pro('contractor')], done: stepDone('repairs') }));
      out.push(task({ key: 'rental-lease', label: `Rent ${n}’s other units lawfully, or confirm their existing tenancies`, produces: 'screening, disclosures, lawful leases and tenant records reviewed with your team; mark the rental roadmap task done', href: stepHref('rent'), support: [L.afterClosing], done: stepDone('rent') }));
      out.push(task({ key: 'owned', label: `Start tracking ${n}’s real rent and costs`, produces: 'a monthly record of the other units’ rent and what the building actually costs, against what you planned', href: packetHref(d, 'owned'), support: [L.afterClosing], done: !!owned[d.id] }));
      out.push(task({ key: 'stage', label: `Mark ${n} as owned, living in one unit`, produces: 'the monthly tasks: record the other units’ rent and your costs, and review them against your goal', href: packetHref(d, 'owned'), setStage: 'owned', done: false }));
      return out;
    }
    out.push(task({ key: 'rental-repairs', label: certificateFirst(d) && !deedInHand(d) ? `Once you have the deed, finish the repairs ${n} needs before renting` : windowOpen && stepDone('repairs') ? `Repairs are marked done for ${n}. Nothing more to do on this step until the challenge window is handled${windowWords}` : windowOpen ? `Once the challenge window ends${windowWords}, finish the repairs ${n} needs before renting` : `Finish the repairs ${n} needs before renting`, produces: 'required repairs completed and checked, with permits where needed; mark the repairs roadmap task done', href: stepHref('repairs'), support: [L.pro('contractor')], done: stepDone('repairs') && !windowOpen }));
    out.push(task({ key: 'rental-lease', label: `Rent ${n} lawfully, or confirm its existing tenancy`, produces: 'screening, disclosures, a lawful lease and tenant records reviewed with your team; mark the rental roadmap task done', href: stepHref('rent'), support: [L.afterClosing], done: stepDone('rent') }));
    out.push(task({ key: 'owned', label: rentWaitsForDeed(d) && !deedInHand(d) && !owned[d.id] ? `Once you have the deed, start tracking ${n}’s real rent and costs` : `Start tracking ${n}’s real rent and costs`, produces: rentWaitsForDeed(d) ? 'a monthly record of actual rent and costs from the first full month after the deed, against the cash flow you planned (the wait before the deed is holding time, not missed rent)' : `a monthly record of actual rent and costs, against the cash flow you planned${/* (X1c, CX3-F1) */ courtRentCredit(d) && !deedInHand(d) ? `. ${courtRentCredit(d).replace(/\.$/, '')}` : ''}`, href: packetHref(d, 'owned'), support: [L.afterClosing], done: !!owned[d.id] }));
    out.push(task({ key: 'stage', label: `Mark ${n} as owned and operating`, produces: 'the monthly tasks: record the rent and costs, and review it against your goal', href: packetHref(d, 'owned'), setStage: 'owned', done: false }));
    return out;
  }

  if (stage === 'owned') {
    // (A certificate-first deal moved here before the deed: the wait and the deed still come first.)
    if (wayOf(d) !== 'lien' && certificateFirst(d) && !deedInHand(d) && !redeemedIn(p) && !owned[d.id]?.sold) { const cl = stageTasks(d, 'closed', p, now).filter((t) => !t.done && (t.key === 'redemption-wait' || t.key === 'deed' || /* (cafix14, T14-F2: a California court sale's open questions, as at the certificate stage) */ t.key === 'ca-court-redemption' || t.key === 'ca-court-paid')); const cn = dealNextTask(d, p, now, 'closed'); const ask = cn.key === 'date' && /redeem|redemption/i.test(cn.label) && !cl.some((t) => t.key === cn.key) ? [cn] : []; if (cl.length || ask.length) { out.push(...ask, ...cl.filter((t) => !(ask.length && t.key === 'redemption-wait'))); return out; } }
    if (d.state === 'NV' && d.kind === 'taxSale') { const due = sidPayDue(p, now); if (due) out.push(task({ key: 'sid-pay', label: `Pay off what’s owed on the special improvement district (SID) certificate for ${n}${due.to} by ${prettyDay(due.dl)}, or the sale is void (NRS 361.595(6))${due.also ? `.${due.also.replace(/\.$/, '')}` : ''}${due.dl === sidDeadline(p) && sidClosedNote(d, p, now, due.payee) ? `.${sidClosedNote(d, p, now, due.payee).replace(/\.$/, '')}` : ''}`, produces: 'the payment to the city, town or county’s treasurer, with its receipt, and its affidavit sent to the County Treasurer (NRS 361.595(6)). If you mail the payment, have it arrive by the deadline: don’t count on the postmark*', href: packetHref(d, 'dates'), tick: { label: 'I paid it: mark it handled', row: due.row, setWhen: dayOf(d, now) }, support: [], done: false })); }
    if (d.state === 'NV' && d.kind === 'taxSale' && sidUnasked(d) && !sidAnswered(p)) out.push(sidAffidavitTask(d, p, now, n));
    else if (d.state === 'NV' && d.kind === 'taxSale' && sidState(d) !== 'void' && sidSecondOpen(p, now)) out.push(sidAffidavitTask(d, p, now, n));
    if (d.state === 'NV' && d.kind === 'taxSale') { const t = sidPaidAffidavit(d, p, now, n); if (t && !t.done) out.push(t); }
    if (d.state === 'NV' && d.kind === 'taxSale') { const st = sidTasks(d, p, now, n).filter((t) => !t.done); if (st.length) { out.push(...st); return out; } }
    // (xs1, E2: a Texas redemption still running, or ended with no answer yet, comes first at Owned too.)
    if (w !== 'lien' && txRedemption(d) && !owned[d.id]?.sold) { const tw = txWaitTask(d as Deal, p, now, n); if (tw && !tw.done) out.push(tw); }
    // (X1b, TX1-F3 and TX1-F4: a deal sold while its redemption period runs: the attorney question and the redemption's answer;
    //  a sold Texas tax or HOA deal, once its period ended unanswered (or with no end yet), the Texas step that asks.)
    if (w !== 'lien' && owned[d.id]?.sold) { const sw = soldWaitTask(d as Deal, p, now, stage); if (sw) out.push(sw); else if (txRedemption(d) && /* (not the in-period wait's "You own…" words: a sold deal's period still running is sold-wait's, or marked) */ (!txRedemptionEnd(d, p).end || txRedemptionEnd(d, p).end < dayOf(d, now))) { const tw = txWaitTask(d as Deal, p, now, n); if (tw && !tw.done) out.push(txRedemptionEnd(d, p).end ? tw : /* (sold: no upkeep receipts to keep, only the date) */ { ...tw, produces: 'the date in Key dates, marked handled, so the redemption period’s end is worked out and Your next action can ask whether anyone redeemed' }); } }
    if (d.state === 'TX' && d.kind === 'trustee' && !owned[d.id]?.sold) { const tr = txRescissionTask(d as Deal, p, now, n); if (tr) out.push(tr); }
    // (A Nevada trustee or tax deed with no recorded date: that date still comes first.)
    if (!owned[d.id]?.sold) { const dd = stageTasks(d, 'closed', p, now).find((t) => t.key === 'deed-date'); if (dd) out.push(dd); }
    // (A certificate-first deal moved here before its deed: once the deed comes, the first week and the
    // before-remodel check still come first, as at Deed recorded.)
    if (wayOf(d) !== 'lien' && certificateFirst(d) && !owned[d.id]?.sold) { const safe = stageTasks(d, 'closed', p, now).filter((t) => !t.done && (t.key === 'first-week' || t.key === 'before-remodel')); out.push(...safe); }
    // (A Nevada tax-sale or trustee deal moved here with its window or before-remodel check open: those still come
    // first. A Nevada trustee flip's window is handled below.)
    if (d.state === 'NV' && (d.kind === 'taxSale' || (d.kind === 'trustee' && d.plan !== 'flip')) && !owned[d.id]?.sold) { const safe = stageTasks(d, 'closed', p, now).filter((t) => !t.done && (t.key === 'window' || t.key === 'before-remodel')); out.push(...safe); }
    // (The first finished month not recorded, as the tracker opens on it.)
    const open = (() => { const o = owned[d.id]; const b = o?.boughtOn?.slice(0, 7); if (!o || !b) return ''; const t = new Date(now.getFullYear(), now.getMonth() - 1, 1); const lm = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; for (let [y, m] = firstFullMonth(o), i = 0; i < 1200; i++) { const k = `${y}-${String(m).padStart(2, '0')}`; if (k > lm) return ''; if (!o.months.some((x) => x.month === k)) return k === lm ? '' : k; m += 1; if (m > 12) { m = 1; y += 1; } } return ''; })();
    const openWord = open ? new Date(`${open}-15T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '';
    if (w === 'lien') {
      if ((d.state === 'NV' || d.state === 'AZ') && redeemedIn(p)) { out.push(lienPayoff(d, p)); return out; }
      out.push(task({ key: 'hold', label: `Track ${n}’s payoff, interest and later taxes`, produces: d.state === 'NV' ? 'an up-to-date record of what you’re owed, with the written notice you gave the Treasurer for any later taxes you paid (without it, they aren’t repaid: NRS 271.595(1))' : d.state === 'AZ' ? /* (xs1, E6) */ 'an up-to-date record of what you’re owed, with any later taxes you paid endorsed on your certificate of purchase by the county treasurer (a redemption repays those that were endorsed, A.R.S. 42-18153(2)*)' : 'an up-to-date record of what you’re owed', href: stepHref('c-hold'), support: [L.guides], ...(d.state === 'NV' || d.state === 'AZ' ? { advance2: lienPaidButton(d, stage) } : {}), done: stepDone('c-hold') }));
      out.push(task({ key: 'decide-unpaid', label: `Decide what to do if ${n} is never paid`, produces: 'a dated plan, with your attorney, for an unpaid lien', href: stepHref('c-decide'), support: [L.pro('attorney')], done: stepDone('c-decide') }));
    } else if (d.plan === 'flip') {
      // (A Nevada trustee buy: the challenge window comes before repairs and a resale, as at Deed recorded.)
      if (d.state === 'NV' && d.kind === 'trustee' && !owned[d.id]?.sold && !p.dates.some((x) => sameDate(x, 'Challenge window ends') && x.resolved)) { const cn = dealNextTask(d, p, now, 'closed'); const w0 = cn.key === 'date' && /challenge window|90-day/i.test(cn.label) ? cn : stageTasks(d, 'closed', p, now).find((t) => t.key === 'window' && !t.done); const endRow = p.dates.find((x) => sameDate(x, 'Challenge window ends') && x.when && !x.resolved); if (w0) out.push(w0); else if (endRow && endRow.when > dayOf(d, now)) out.push(task({ key: 'window-wait', label: `Before you spend on repairs or sign a sale for ${n}, ask your title company whether a challenge was filed; the window ends ${prettyDay(endRow.when)}${sale90(p) > endRow.when ? `, or ${prettyDay(sale90(p))} for anyone not properly notified` : ''} (NRS 107.080(5)–(6))`, produces: 'the title company’s answer, in its deal packet. Many buyers wait until the window ends; whether to start sooner depends on your situation and risk tolerance, so ask your attorney*', href: packetHref(d, 'dates'), support: [L.pro('title')], done: false })); }
      // (No tracker started yet: the months since the purchase come before a listing.)
      if (!owned[d.id]) { const tr = stageTasks(d, 'closed', p, now).find((t) => t.key === 'owned' && !t.done); if (tr) out.push(tr); }
      // (A finished month not recorded yet: record it before the sale, so the profit counts it.)
      // (Last month too, once it's over: a flipper who records each month is asked for the latest one.)
      const lastKey = (() => { const t = new Date(now.getFullYear(), now.getMonth() - 1, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; })();
      const fo = owned[d.id];
      const lastOpen = !openWord && !!fo?.boughtOn && !fo.sold && `${firstFullMonth(fo)[0]}-${String(firstFullMonth(fo)[1]).padStart(2, '0')}` <= lastKey && !fo.months.some((m) => m.month === lastKey);
      if (lastOpen) out.push(task({ key: 'month', label: `Record last month’s costs for ${n}`, produces: 'what you paid that month for repairs and holding, so the sale’s profit counts it', href: packetHref(d, 'owned'), support: [], done: false }));
      if (openWord && !owned[d.id]?.sold) out.push(task({ key: 'month', label: `Record ${openWord}’s costs for ${n} (the first month not yet recorded)`, produces: 'what you paid that month for repairs and holding, so the sale’s profit counts it', href: packetHref(d, 'owned'), support: [], done: false }));
      out.push(task({ key: 'list', label: `List ${n} for sale at a price backed by sold comps`, produces: 'recent sales of similar homes nearby and a net sheet (price, commission, closing costs, loan payoff and tax), then the listing', href: stepHref('exit-sell'), support: [L.pro('agent'), L.pro('cpa')], done: stepDone('exit-sell') || !!owned[d.id]?.sold }));
      out.push(task({ key: 'sold', label: `Record ${n}’s sale and your actual profit`, produces: 'the closing date and sale price recorded in its deal packet, and a rough profit against the one you planned', href: packetHref(d, 'owned'), support: [L.pro('cpa')], done: !!owned[d.id]?.sold }));
    } else {
      const month = lastMonth(now);
      // Bought this month or last: the first full month has to end first.
      // (A rental that waited for its deed: the record starts at the deed, so months before it are holding time.)
      const deedOn = rentWaitsForDeed(d) ? deedDay(p, dayOf(d, now)) : '';
      const beforeDeedOpen = !!open && !!deedOn && open < deedOn.slice(0, 7);
      // (calows20, CL28-5: a California court deal sold before its deed date isn't told to start its record at the deed,
      //  after its own sale. Other states keep their words: their engine output is held unchanged in this batch.)
      // (calows21, T29-F3 and CL29-5: sold on the deed day too, and CA HOA deals as well; only the months up to the sale,
      //  so once each is recorded there's no month step: the first one not recorded, up to last month and the sale's month.)
      // (calows22, T30-F3: sold while the redemption period runs, with no deed dated or ticked yet: before the deed too.)
      const deedTicked = p.dates.some((x) => sameDate(x, DEED_AFTER_WAIT) && !!x.resolved);
      const soldFirst = ((so) => (d.state === 'CA' && (d.kind === 'court' || d.kind === 'hoa') && so && (deedOn ? so.on <= deedOn : rentWaitsForDeed(d) && (!deedTicked || /* (calows23, T31-F3: a deed marked with no date counts as on or after a sale made by today) */ so.on <= dayOf(d, now))) && !!owned[d.id]?.boughtOn ? so.on : ''))(owned[d.id]?.sold);
      const soldOpen = soldFirst ? (() => { const o = owned[d.id]!; const stop = soldFirst.slice(0, 7) < month ? soldFirst.slice(0, 7) : month; for (let [y, m] = firstFullMonth(o), i = 0; i < 1200; i++) { const k = `${y}-${String(m).padStart(2, '0')}`; if (k > stop) return ''; if (!o.months.some((x) => x.month === k)) return k; m += 1; if (m > 12) { m = 1; y += 1; } } return ''; })() : '';
      const soldOpenWord = soldOpen ? new Date(`${soldOpen}-15T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '';
      const bought = owned[d.id]?.boughtOn ?? (rentWaitsForDeed(d) ? deedOn : undefined) ?? p.dates.find((x) => (sameEvent(x, 'Closing') || (x.resolved && (RECORDED_ROWS.some((r) => sameDate(x, r)) || sameDate(x, DEED_AFTER_WAIT)))) && x.when && x.when <= dayOf(d, now))?.when ?? '';
      const firstEnd = /^\d{4}-\d{2}-\d{2}$/.test(bought) ? (() => { const [y, m, day] = bought.split('-').map(Number); const t = new Date(y, m - 1 + (day > 1 ? 2 : 1), 0); return localDay(t); })() : '';
      if (soldFirst) { if (soldOpen) out.push(task({ key: 'month', label: `Record ${soldOpenWord}’s costs for ${n}, ${soldOpen === soldFirst.slice(0, 7) ? 'up to' : 'then each month’s costs up to'} its sale (${prettyDay(soldFirst)}): months before the deed are holding time, not missed rent, so record what you paid (with any rent a tenant paid you)`, produces: 'its holding costs up to the sale, in its deal packet', href: packetHref(d, 'owned'), support: [L.caseStage('run', 'Run it and review')], done: false })); }
      else if (firstEnd && dayOf(d, now) <= firstEnd && !owned[d.id]?.months.length) out.push(task({ key: 'month', label: `${n}’s first full month ends ${prettyDay(firstEnd)}: then record ${liveIn(d) ? 'the other units’ rent and its costs' : 'its rent and costs'}`, produces: liveIn(d) ? 'what living in your unit actually cost that month after the other units’ rent, against what you planned' : 'its actual cash flow for the month, against what you planned', href: packetHref(d, 'owned'), support: [L.caseStage('run', 'Run it and review')], done: false }));
      if (!soldFirst && !(firstEnd && dayOf(d, now) <= firstEnd && !owned[d.id]?.months.length)) out.push(task({ key: 'month', label: beforeDeedOpen ? `Record ${openWord}’s costs for ${n}, or start its record at the deed (${prettyDay(deedOn)})` : openWord ? `Record ${openWord}’s rent and costs for ${n} (the first month not yet recorded)` : `Record last month’s rent and costs for ${n}`, produces: beforeDeedOpen ? 'months before the deed are holding time, not missed rent: record what you paid (with any rent a tenant paid you), or change “Bought on” in its tracker to the deed’s date so the record starts there' : liveIn(d) ? `what living in your unit actually cost ${openWord ? 'that month' : 'last month'} after the other units’ rent, against what you planned` : 'its actual cash flow for the month, against what you planned', href: packetHref(d, 'owned'), support: [L.caseStage('run', 'Run it and review')], done: !!owned[d.id]?.months.some((m) => m.month >= month) && !openWord }));
      // (calows22, CL30-4: a California deal sold before its deed, with every month up to the sale recorded, is finished:
      //  a closing step, not the keep-or-sell review. A sold deal already counts as finished (finishedDeal), so it's done.)
      if (soldFirst && !soldOpen) out.push(task({ key: 'sold-close', label: `You sold ${n} on ${prettyDay(soldFirst)}: its record runs to the sale, so there’s nothing more to record for it`, produces: 'its holding costs up to the sale, in its deal packet: compare them with what you planned there', href: packetHref(d, 'owned'), support: [L.pro('cpa')], done: true }));
      else out.push(task({ key: 'review', label: `Review ${n} against your goal`, produces: 'a written decision: keep it as it is, improve it, refinance or sell', href: stepHref('review'), support: [L.pro('cpa')], done: stepDone('review') }));
    }
    findNext();
    return out;
  }

  // (California: outbid by an eligible bidder after a trustee's sale; for a sale from 2027-01-01 the trustee returns a losing
  //  bid within 30 days after the sale is final, Civil Code 2924m(e). The text in force through 2026-12-31 sets no deadline, and
  //  AB 1957 has no transition rule, so whether (e) reaches a 2026 sale that becomes final in 2027 is unclear: asterisked.)
  const backDay = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when ?? '';
  // (calows4, CL11-4: for a 2026 sale, or no Sale day, the deadline question leads the task, with the dates the site knows;
  //  "You'll have" keeps only what you get.)
  const backEnd = backDay && backDay < '2027-01-01' && caNotice(p) ? caWindowEnd(p, 45) : '';
  const backLead = backDay >= '2027-01-01' ? '' : backDay ? `: ask the trustee in writing when you’ll get it. Your sale was held on ${prettyDay(backDay)}, before January 1, 2027, and the law in force then set no deadline for returning a losing bid. A 30-day deadline took effect on January 1, 2027 (Civil Code 2924m(e)), but whether it covers a sale held before then that becomes final on or after that date is unclear*.${backEnd ? ` Your sale’s 45-day window for eligible bids ${backEnd < dayOf(d, now) ? 'ended' : 'ends'} ${prettyDay(backEnd)}.` : ''}` : ': ask the trustee in writing when you’ll get it. For a sale from January 1, 2027, the trustee must return a losing bid within 30 days after the sale is final (Civil Code 2924m(e)). For an earlier sale, the law in force then set no deadline, and whether that 30-day rule covers it once the sale becomes final on or after January 1, 2027 is unclear*. Enter the Sale day in Key dates to see which applies.';
  const backWhen = backDay >= '2027-01-01' ? ', which must return a losing bid within 30 days after the sale is final (Civil Code 2924m(e))' : '';
  if (stage === 'passed' && ca2924m(d) && p.dates.some((x) => sameDate(x, CA_OUTBID_ROW))) out.push(task({ key: 'bid-back', label: `Get your bid money for ${n} back from the trustee${backLead}`, produces: `your bid back from the trustee${backWhen}; keep its letter or receipt with the records, and ask an attorney if it doesn’t arrive`, href: packetHref(d, 'dates'), tick: { label: 'I got it back: mark it handled', row: CA_OUTBID_ROW, who: 'The trustee' }, support: [L.pro('attorney')], done: ticked(p, CA_OUTBID_ROW) }));
  // (X1l, T11-1, CC11-1, CL11-1: a purchase undone after it reached its closing (a rescission or cancellation note, only ever
  //  recorded once the closing was reached) has no escrow earnest money release under the contract's cancellation terms. After a
  //  settled rescission or cancellation, the step is the attorney's written settlement, kept with its records.)
  // (X1m, CC12-1: the settlement is between buyer and seller, and may be a deed back or a refund statement rather than one
  //  agreement: "the papers that settled it". CL12-3: kept with the reader's own records (DeedOwl stores no documents), and the
  //  link goes to the deal packet itself, where the step and its button are, not to Key dates.)
  if (stage === 'passed' && wayOf(d) === 'offer' && purchaseUndone(p)) out.push(task({ key: 'settle-papers', label: `Keep the papers that settled the undone purchase of ${n} with its records`, produces: `the papers that settled it (such as a written settlement, a deed back to the seller or a refund statement), kept with your own records for ${n}; DeedOwl only notes that you kept them`, href: `#/deals/packet/${d.id}`, tick: { label: 'Kept with its records: mark it handled', row: RESCIND_SETTLED_ROW, who: 'Me' }, support: [L.pro('attorney')], done: ticked(p, RESCIND_SETTLED_ROW) }));
  if (stage === 'passed' && wayOf(d) === 'offer' && !reachedClosing(p) && (per.done.includes('deposit') || p.dates.some((x) => (sameEvent(x, 'Earnest money due') || sameDate(x, 'Earnest money')) && !!x.resolved))) out.push(task({ key: 'deposit-back', label: `Get your earnest money back for ${n}`, produces: 'escrow’s written release of your earnest money under the contract’s cancellation terms*, kept with its records. Ask your agent or attorney if the seller disputes it', href: packetHref(d, 'dates'), tick: { label: 'I got it back: mark it handled', row: EARNEST_BACK, who: 'Escrow' }, support: [L.pro('attorney')], done: p.dates.some((x) => sameDate(x, EARNEST_BACK) && !!x.resolved) }));
  findNext();
  return out;
}

/**
 * The one thing to do next on a deal: a deadline within a week, an open question or a professional's answer you're
 * waiting for comes first; then the first unfinished task of its stage.
 */
/** An unpaid Nevada tax-sale win with no Sale day: whichever step leads also names the other payment (the winning bid, or a dated SID payoff) and asks for the Sale day, which both deadlines count from. */
const noSaleDayBoth = (t: PlanTask, d: Deal, p: PacketData, stage: DealStage, now: Date = new Date()): PlanTask => {
  if (!(d.state === 'NV' && d.kind === 'taxSale' && stage === 'contract' && wayOf(d) !== 'offer' && !paidIn(p, d) && sidState(d) !== 'void' && !sidDeadline(p)) || t.done) return t;
  /* (the earliest open dated SID row; with none, one ticked for a day still to come: it isn't paid yet) */ const sid = p.dates.filter((x) => !x.own && !x.resolved && !!x.when && sameDate(x, 'SID certificate payoff')).sort((x, y) => x.when.localeCompare(y.when))[0] ?? p.dates.filter((x) => !x.own && !!x.resolved && x.when > dayOf(d, now) && sameDate(x, 'SID certificate payoff')).sort((x, y) => x.when.localeCompare(y.when))[0];
  if (!sid) return t;
  const body = t.text ?? t.label;
  const add = /SID (certificate )?payoff/.test(body)
    ? (/* (a row ticked for a day still to come: its step doesn't ask for the Sale day, so ask here) */ sid.resolved && !/enter the Sale day in Key dates/i.test(body) ? ` ${prettyDay(sid.when)} is the date entered on its row. The law’s deadline is 20 days after the sale, and if it isn’t paid by then, the sale is void (NRS 361.595(6)): enter the Sale day in Key dates to see that deadline.` : '') + (/winning bid/.test(body) ? '' : ' Your winning bid isn’t marked paid yet: pay it as the Treasurer’s sale notice, or the online auction’s terms of sale, requires*, then mark the Payment deadline handled in Key dates.')
    : ` Your SID certificate payoff row${sidPayee(sid) ? ` (${sidPayee(sid)})` : ''} is dated ${prettyDay(sid.when)}. The law’s deadline is 20 days after the sale, and if it isn’t paid by then, the sale is void (NRS 361.595(6))${/enter the Sale day in Key dates/i.test(body) ? '.' : ': enter the Sale day in Key dates to see that deadline.'}`;
  /* (a label that doesn't end its sentence gets a full stop first; one that ends on an asterisk too) */ const join = (w: string) => (/[.!?”)]$/.test(w.trim()) ? w : `${w}.`) + add;
  return add ? { ...t, label: join(t.label), ...(t.text ? { text: join(t.text) } : {}) } : t;
};
/** Under contract on an offer: the contract's own deadlines still open that are due tomorrow, today or already passed, other than the one the step is about. */
const alsoDueRows = (t: PlanTask, d: Deal, p: PacketData, now: Date, stage: DealStage, /** The Key dates Next line: the list is then every such row the line itself doesn't name (the step's own lead row aside). */ line?: string): (PacketData['dates'][number] & { days: number })[] => {
  if (stage !== 'contract' || wayOf(d) !== 'offer' || t.done) return [];
  /* (the property's own name is taken out first: a name like “Birch Ln (Closing Dec 9)” mustn't count as naming the Closing row) */ const body0 = t.text ?? t.label; const body = d.name && d.name.trim().length >= 4 ? body0.split(d.name).join(' ') : body0; const today = dayOf(d, now);
  /* (events, not deadlines) */ const event = (w: string) => /^(Offer accepted|Acceptance|Contract signed|Approval notice received)/i.test(w.trim());
  /* (rows the steps already treat as behind the reader, such as a lender's approval deadline met by a dated approval notice, or as not due yet) */ const skip = [...behindStage(d, stage), ...notYet(d, stage, p, now)];
  const open = p.dates.filter((x) => !!x.when && !x.resolved && officialRow(d, x) && !event(x.what) && !skip.some((w) => sameDate(x, w))).map((x) => ({ ...x, days: Math.round((Date.parse(`${x.when}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5) })).filter((x) => x.days <= 1).sort((x, y) => x.days - y.days);
  const bare = (w: string) => w.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  /* (the rows the step's own buttons act on) */ const acted = [t.tick?.row, t.redate?.row, t.record?.closes, t.advance2?.closes, t.undo?.removeRow].filter((w): w is string => !!w);
  /* (else the most overdue row whose first words the step uses, in any case; two steps use other words for their row) */ const low = body.toLowerCase(); const head = (w: string) => { const h = bare(w).split(/[\s:]+/).slice(0, 2).join(' ').toLowerCase(); return h === 'defect cancellation' && low.includes('disclosed defect') ? 'disclosed defect' : h === 'lienholder approval' && low.includes('lender’s approval') ? 'lender’s approval' : h; };
  const byAct = open.filter((x) => acted.some((w) => sameDate(x, w)));
  /* (a step about the closing is about the Closing row, whatever the reader added to its name: “Closing - extended once”) */ const closing = /^(The closing date\b|Closing (for|is) )/.test(body0) ? open.filter((x) => sameEvent(x, 'Closing')).slice(0, 1) : [];
  const lead = byAct.length ? byAct : open.filter((x) => !!head(x.what) && low.includes(head(x.what))).slice(0, 1);
  const said = line ?? body;
  return open.filter((x) => !lead.includes(x) && (line !== undefined || !closing.includes(x)) && !said.includes(x.what) && !said.includes(bare(x.what)));
};
/** X1j (TX9-F1): a California TDS received row whose cancel right still runs names its decide-by days, not "passed". */
const tdsRunsWords = (x: PacketData['dates'][number] & { days: number }): string => (!x.own && sameDate(x, CA_TDS_ROW) && x.days <= 0 && x.days >= -5 ? (x.days >= -3 ? `received ${prettyDay(x.when)}: decide by ${prettyDay(plusDaysOf(x.when, 3))} if it was handed to you, ${prettyDay(plusDaysOf(x.when, 5))} at the latest` : `received ${prettyDay(x.when)}: decide by ${prettyDay(plusDaysOf(x.when, 5))} at the latest, if it was mailed or sent electronically`) : '');
const alsoDueSentence = (rows: (PacketData['dates'][number] & { days: number })[]): string => rows.length ? ` Also still open in Key dates: ${rows.map((x) => `${x.what.replace(/[:;,]\s*$/, '')} (${tdsRunsWords(x) || `${x.days === 0 ? 'today, ' : x.days === 1 ? 'tomorrow, ' : 'passed '}${prettyDay(x.when)}`})`).join('; ')}.` : '';
/** The same sentence for the Key dates Next line: the step's rows, less any the line itself names. */
export const alsoDueText = (d: Deal, p: PacketData, now: Date, line: string, stage: DealStage = stageOf(d)): string => alsoDueSentence(alsoDueRows(noSaleDayBoth(dealNextTask0(d, p, now, stage), d, p, stage, now), d, p, now, stage, line).filter((x) => !line.includes(x.what)));
/** X1k (CL10-4): the same rows, for a Next line that lists them with the closing in date order itself. */
export const alsoDueRowsFor = (d: Deal, p: PacketData, now: Date, line: string, stage: DealStage = stageOf(d)) => alsoDueRows(noSaleDayBoth(dealNextTask0(d, p, now, stage), d, p, stage, now), d, p, now, stage, line).filter((x) => !line.includes(x.what));
const alsoDue = (t: PlanTask, d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask => {
  /* (X1k, T10-3: the closing the closing-week sentence names isn't listed again) */ const cw = closingWeekDay(t, d, p, now, stage);
  const add = alsoDueSentence(alsoDueRows(t, d, p, now, stage).filter((x) => !(cw && sameEvent(x, 'Closing'))));
  if (!add) return t;
  /* (a step that ends on an asterisk still gets its full stop) */ const join = (w: string) => (/[.!?”)]$/.test(w.trim()) ? w : `${w}.`) + add;
  return { ...t, label: join(t.label), ...(t.text ? { text: join(t.text) } : {}) };
};
/** A Nevada lien certificate in hand or held: whichever step leads keeps the "The owner paid" button, so the usual ending (a payoff) can be recorded on any day. */
const lienPaidAlways = (t: PlanTask, d: Deal, p: PacketData, stage: DealStage): PlanTask => (wayOf(d) === 'lien' && (d.state === 'NV' || d.state === 'AZ') && (stage === 'closed' || stage === 'owned') && !redeemedIn(p) && !t.advance2 ? { ...t, advance2: lienPaidButton(d, stage) } : t);
/** A certificate-first win during its redemption wait: an open question's step keeps the "Someone redeemed it" button too, as every other step there does. */
const redeemOnQuestion = (t: PlanTask, d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask => ((t.key === 'open' || t.key === 'qa-wait') && !t.advance2 && (stage === 'closed' || (stage === 'owned' && !!beforeDeed(d))) && certificateFirst(d) && !handled(p, 'Redemption period ends', now, d) && !ticked(p, DEED_AFTER_WAIT) && !redeemedIn(p) ? azRedeemNote({ ...t, advance2: redeemButton(d, redeemLabel(d, p, now)) }, d, p, now) : t);
/** X1j (CLX9-1, TX9-F1): while Arizona's or California's decision step leads under contract with the closing a week or less
 *  away, the closing week's own next step (the earnest money, the title commitment, insurance, the walkthrough) stays in it,
 *  with its own button: "Also before closing …". With none left, the closing is named, and on its day "It closed" is offered. */
/** X1k (T10-3): the closing day closingWeekToo names in the step ('' when it doesn't apply), so "Also still open" leaves the
 *  Closing row out there: the closing is named once. */
const closingWeekDay = (t: PlanTask, d: Deal, p: PacketData, now: Date, stage: DealStage): string => {
  if (stage !== 'contract' || wayOf(d) !== 'offer' || t.done || (d.state !== 'AZ' && d.state !== 'CA')) return '';
  const lead = cancelLeadRow(d, p, now, stage);
  if (!lead || !t.tick || !sameDate(t.tick.row, lead.what) || closingDoneIn(p, now, d)) return '';
  const today = dayOf(d, now);
  const cl = p.dates.filter((x) => !x.own && !x.resolved && sameEvent(x, 'Closing') && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when >= today).map((x) => x.when).sort()[0] ?? '';
  return cl && Math.round((Date.parse(`${cl}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5) <= 7 ? cl : '';
};
/** X1k (CL10-2): each closing-week task's button names its task, so it never reads as the disclosure decision's answer. */
const CLOSING_WEEK_BUTTON: Record<string, string> = { 'deposit-sent': 'Earnest money sent: mark it done', 'contract-title': 'Title commitment reviewed: mark it done', 'bound-insurance': 'Insurance in place: mark it done', 'final-walkthrough': 'Walkthrough done: mark it done' };
const closingWeekToo = (t: PlanTask, d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask => {
  const cl = closingWeekDay(t, d, p, now, stage);
  if (!cl) return t;
  const today = dayOf(d, now);
  const left = Math.round((Date.parse(`${cl}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5);
  const when = left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`;
  const join = (w: string, add: string) => (/[.!?”)]$/.test(w.trim()) ? w : `${w}.`) + add;
  const withSentence = (x: PlanTask, add: string): PlanTask => (add ? { ...x, label: join(x.label, add), ...(x.text ? { text: join(x.text, add) } : {}) } : x);
  const t0 = stageTasks(d, stage, p, now).find((x) => !x.done && ['deposit-sent', 'contract-title', 'bound-insurance', 'final-walkthrough'].includes(x.key));
  // (X1k, CL10-2: the closing week's buttons come after the decision's own answers, recordEnd and advanceEnd.)
  if (t0) {
    const what = t0.label.replace(/ by closing$/, '');
    const em = t0.key === 'deposit-sent' ? p.dates.find((x) => !x.own && !x.resolved && sameEvent(x, 'Earnest money due') && /^\d{4}-\d{2}-\d{2}$/.test(x.when)) : undefined;
    // (the earnest money's own answer ticks its row; here it's a record that marks that row handled, its date kept)
    const rec0: PlanTask['record'] = t0.record ?? (t0.key === 'deposit-sent' && t0.tick ? { label: t0.tick.label, row: { when: p.dates.find((x) => !x.own && sameEvent(x, 'Earnest money due') && !!x.when)?.when || today, what: 'Earnest money due', who: 'Escrow', resolved: true }, step: 'deposit' } : undefined);
    const rec = rec0 ? { ...rec0, label: CLOSING_WEEK_BUTTON[t0.key] ?? rec0.label } : undefined;
    // (X1k, CL10-5, T10-2: a dated earnest money row is named once, with its own date: the "Also still open" list names it when
    //  it's due tomorrow, today or has passed; else its due day here, if that's before the closing.)
    const body = t.text ?? t.label;
    const add = em && body.includes(`${em.what.replace(/[:;,]\s*$/, '')} (`) ? (/\bClosing is\b/.test(body) ? '' : ` Also: closing is ${when} (${prettyDay(cl)}).`)
      : em && em.when <= cl ? ` Also: send the earnest money for ${d.name || 'this property'} by ${prettyDay(em.when)} (its due date in Key dates) and confirm receipt.`
      : ` Also before closing${/* (X1k, T10-3: the closing already named with its date: named once) */ /\bClosing is\b/.test(body) ? '' : left === 0 ? ` today (${prettyDay(cl)})` : ` on ${prettyDay(cl)}`}: ${what.charAt(0).toLowerCase()}${what.slice(1)}${/[.?!]$/.test(what) ? '' : '.'}`;
    return withSentence({ ...t, ...(rec ? { recordEnd: rec } : {}) }, add);
  }
  const closeAdv = left === 0 && !t.advance ? stageTasks(d, stage, p, now).find((x) => x.key === 'close')?.advance : undefined;
  /* (X1k: the closing named as such, not just its date: a moved cancel-by day can be the same day) */ const named = /\bClosing is\b/.test(t.text ?? t.label);
  const x = closeAdv ? { ...t, advanceEnd: closeAdv } : t;
  return named ? x : withSentence(x, ` Also: closing is ${when} (${prettyDay(cl)})${left === 0 ? ': once it closes, mark it closed' : ''}.`);
};
/** X1k (T10-1, CC10-2, CL10-1): after "I rescinded" (Arizona) or "I cancelled" (California) on a deal marked closed (or with
 *  its closing marked handled), the attorney's follow-up is the step on every surface, ahead of the owner's first-week and
 *  monthly steps or "mark it closed", until the reader answers it: "Purchase undone: mark the deal passed" (X1l, CL11-5; it was
 *  "It's settled"), or "It went ahead
 *  after all", which adds RESCIND_WENT_AHEAD_ROW (the rescission row itself is never renamed or removed) and gives the
 *  normal steps back. null otherwise. */
export const rescindFollowUp = (d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask | null => {
  if (wayOf(d) !== 'offer' || !['contract', 'closed', 'owned'].includes(stage)) return null;
  const row = p.dates.find((x) => !x.own && !!x.resolved && (sameDate(x, AZ_RESCINDED_ROW) || sameDate(x, CA_TDS_CANCELLED_ROW)));
  if (!row || p.dates.some((x) => !x.own && sameDate(x, RESCIND_WENT_AHEAD_ROW))) return null;
  const az = sameDate(row, AZ_RESCINDED_ROW); const n = d.name || 'this property';
  const did = az ? `rescinded the purchase of ${n} over its affidavit of disclosure` : `cancelled the purchase of ${n} over its Transfer Disclosure Statement`;
  const label = `You noted that you ${did}${row.when ? ` on ${prettyDay(row.when)}` : ''}: ask your attorney what comes next. Your attorney can tell you how it’s settled: what happens to the property, and whether and how the money you paid comes back*. Your other steps for it wait until you answer this step. Once it’s settled and the purchase is undone, mark the deal passed. If the purchase went ahead after all, press “It went ahead after all”: your steps come back, and every row in Key dates stays as it is.`;
  return { key: 'rescind-follow', label, text: label, produces: 'your attorney’s answer, and the deal marked passed once it’s settled (or your steps back if it went ahead), noted in its deal packet', href: `#/deals/packet/${d.id}/dates`, answer: true, advance: { stage: 'passed', label: /* (X1l, CL11-5: the outcome named, so a purchase kept isn't passed by mistake) */ 'Purchase undone: mark the deal passed' }, record: { label: 'It went ahead after all', row: { when: dayOf(d, now), what: RESCIND_WENT_AHEAD_ROW, who: 'Me', resolved: true } }, support: [], done: false, urgent: false };
};
/** The note My plan and Home show once a deal is passed or finished there (PlanNext's handOff): what comes next.
 *  X1m (T12-2): a passed deal with a step of its own still open (such as keeping the papers that settled an undone purchase)
 *  says so, so "Next" doesn't skip it: shown below when no other property is open, else still in its deal packet. */
export const handOffNote = (deal: Deal, nextOne?: Deal, due?: Deal): string => {
  const now = loadDeals().find((x) => x.id === deal.id) ?? deal;
  const own = stageOf(now) === 'passed' && !finishedDeal(now) ? dealNextTask(now) : undefined;
  const lastStep = !!own && !own.done && own.key !== 'next';
  return `${finishedDeal(deal) ? `${deal.name} is finished.` : `You marked ${deal.name} passed.`}${lastStep && nextOne ? ' Its last step is still in its deal packet.' : ''} ${nextOne ? `Next: ${nextOne.name}${due ? (dealNextTask(due).key === 'date' && dealNextTask(due).days !== undefined ? (dealNextTask(due).days! < 0 ? ', which has a date that has passed' : dealNextTask(due).days === 0 ? ', which has a date due today' : ', which has a date due within a week') : ', which has something waiting on you') : ''}.` : `Next: ${lastStep ? 'its last step below, then ' : ''}find your next ${deal.kind === 'lien' ? 'lien sale' : 'property'} in Find deals.`}`;
};
export function dealNextTask(d: Deal, p: PacketData = loadPacket(`analyzed:${d.id}`), now = new Date(), stage: DealStage = stageOf(d)): PlanTask { const t = rescindFollowUp(d, p, now, stage) ?? closingWeekToo(dealNextTask1(d, p, now, stage), d, p, now, stage); return askedToo(azOwnerTask(t, d), d, p, now, stage); }
/** X1p (CC15-1, T15-3, CL15-5): an Arizona court sale's redemption has two parts. The judgment debtor (the owner) may redeem
 *  within 6 months after the sale, or 30 days on an abandoned-property finding (A.R.S. 12-1282(A), (B)); if not, "the senior
 *  creditor having a lien … subsequent to the judgment … may redeem within five days after expiration of the applicable
 *  period …, and each subsequent creditor … within five days after the time allowed the prior lienholder" (12-1282(C)); and
 *  the sheriff's deed comes "At the expiration of all the applicable periods of redemption …, and not sooner" (12-1286(A)).
 *  How many later lien creditors there are isn't known here, so their turns are given in words, never as a date. */
/*  X1r (CL17-2): one name for those creditors throughout the Arizona flow: "each later lien creditor (a creditor whose lien
 *  came after the judgment)" where a text first names them, then "later lien creditor", and "5-day turn" throughout. */
export const AZ_LATER = 'each later lien creditor (a creditor whose lien came after the judgment)';
export const AZ_TURNS = `${AZ_LATER} may then redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C))`;
const azCourt = (d: { state?: Deal['state']; kind?: Deal['kind'] }): boolean => d.state === 'AZ' && d.kind === 'court';
/** The step's words once the owner's period ends (or may still run a day more): the owner's period, then the creditors' turns. */
const azOwnerStep = (s: string): string => s
  .replace(/^The redemption period ended /, 'The owner’s redemption period ended ')
  .replace(': the redemption period’s last day, ', ': the owner’s redemption period’s last day, ')
  .replace('ask the sheriff’s civil office in writing whether anyone redeemed.', `ask the sheriff’s civil office in writing whether anyone redeemed. After the owner’s period, ${AZ_LATER} may redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)), so ask too whether any later lien creditor redeemed or still can.`)
  .replace('If no one redeemed, mark it handled and ask for the deed.', 'If no one redeemed and no creditor still can, mark it handled and ask for the deed: the sheriff gives it only once every redemption period has ended (A.R.S. 12-1286(A)).');
/** X1q (CL16-4): the answer that says no one redeemed carries the step's own condition: a later lien creditor may still be
 *  in its 5-day turn after the owner's period (A.R.S. 12-1282(C)). Only its words change; the row it ticks is the same. */
export const AZ_NO_ONE_TICK = 'No one redeemed, and no creditor still can: mark it handled';
const azNoOneTick = (t: PlanTask): PlanTask => (t.tick?.label === 'No one redeemed: mark it handled' ? { ...t, tick: { ...t.tick, label: AZ_NO_ONE_TICK } } : t);
const azOwnerTask = (t0: PlanTask, d: Deal): PlanTask => { if (!azCourt(d)) return t0; const t = azNoOneTick(t0); return t.key !== 'date' && t.key !== 'redemption-wait' ? t : { ...t, label: azOwnerStep(t.label), ...(t.text !== undefined ? { text: azOwnerStep(t.text) } : {}) }; };
/** X1q (CC16-3, CL16-5): an Arizona court sale's certificate step: the deed waits for every redemption period, the owner's
 *  (6 months, or 30 days on an abandoned-property finding, as the deal's rule picks; 12-1282(A), (B)), then each later lien
 *  creditor's 5-day turn (12-1282(C)); the sheriff gives it "At the expiration of all the applicable periods …, and not
 *  sooner" (12-1286(A)). */
const azCertDeedWords = (d: Deal): string => `The deed comes once every redemption period has ended, if no one redeems: the owner’s ${waitWord(d)} after the sale, then a 5-day turn for each later lien creditor, a creditor whose lien came after the judgment (A.R.S. 12-1282(C), 12-1286(A)).`;
/** X1q (CC16-4): the deed step's “You’ll have”: under 12-1286(B), "Within thirty days after the date of execution of the
 *  deed, the sheriff shall execute to the purchaser … a duplicate original sheriff's deed and record the original sheriff's
 *  deed in the office of the county recorder", so the buyer checks the recording and keeps the duplicate, rather than
 *  recording it. The row's name (DEED_AFTER_WAIT) and what the press ticks are unchanged. */
/*  X1r (CL17-2, CC17-5): one hand-over: once every period has ended, the reader hands in the original certificate; the sheriff
 *  signs the deed (12-1286(A)), and within 30 days after signing it records the original and gives the reader a duplicate
 *  original (12-1286(B)). The recording date is on the original, in the county recorder's record, not on the duplicate. */
const AZ_DEED_PRODUCES = 'the sheriff’s deed. Once every redemption period has ended, the later lien creditors’ 5-day turns included, you hand the sheriff your original certificate of sale, and the sheriff signs the deed (A.R.S. 12-1286(A)); within 30 days after signing it, the sheriff records the original with the county recorder and gives you a duplicate original (A.R.S. 12-1286(B)). Keep the duplicate, check the county recorder’s record that the original is recorded';
const azDeedDateWords = (p: PacketData, d: Deal, now: Date): string => ((w) => (w && w <= dayOf(d, now) ? `(its date stays ${prettyDay(w)}: ${AZ_REC_DATE})` : `(its date is set to today: ${AZ_REC_DATE})`))(p.dates.filter((x) => !x.own && !x.resolved && !!x.when && x.what.trim().toLowerCase() === DEED_AFTER_WAIT.toLowerCase()).map((x) => x.when).sort()[0] ?? '');
const AZ_REC_DATE = 'change it to the date the original was recorded, from the county recorder’s record or a recorded copy, if different';
/** Key dates' Next line, the same way: the owner's period, and after it the creditors' turns (before the end too, on any
 *  weekday: the line that names only the row gets the owner's end and the turns, as the closed-day line does). */
export const azOwnerNext = (d: { state?: Deal['state']; kind?: Deal['kind'] }, line: string, end = ''): string => {
  if (!azCourt(d)) return line;
  const m = /^Next: the redemption period ended (.+?)(: see Your next action)?\.$/.exec(line);
  if (m) return `Next: the owner’s redemption period ended ${m[1]}; ${AZ_TURNS}${m[2] ?? ''}.`;
  if (/^Next: the redemption period may still run /.test(line)) return line.replace(/^Next: the redemption period /, 'Next: the owner’s redemption period ');
  if (end && /^Next: Redemption period ends, (today|tomorrow|in \d+ days)$/.test(line)) return `${line}: the owner’s redemption period runs until ${prettyDay(end)}. If the owner doesn’t redeem, ${AZ_TURNS}.`;
  return line;
};
/** The stage line, the same way. */
const azOwnerHint = (d: { state?: Deal['state']; kind?: Deal['kind'] }, s: string): string => (!azCourt(d) ? s : s
  .replace(/^The redemption period ended on /, 'The owner’s redemption period ended on ')
  /* (X1s, CC18-1: a last day on a weekend or an Arizona holiday, once the day it may run to has passed: that day, to be safe,
   *  as the step, Key dates, the certificate note and Analyze say it) */
  .replace(/^The owner’s redemption period ended on ([A-Z][a-z]{2} \d{1,2}, \d{4}):/, (m, day: string) => { const w = azSafeEndWords(d as { id?: string; state?: Deal['state']; kind?: Deal['kind'] }); return w.endsWith(`(its last day was ${day})`) ? `The owner’s redemption period ended on ${w}:` : m; })
  .replace(/^The redemption period’s last day/, 'The owner’s redemption period’s last day')
  .replace(/find out whether anyone redeemed, then get the deed\.$/, 'find out whether anyone redeemed, later lien creditors in their 5-day turns included (A.R.S. 12-1282(C)), then get the deed once every redemption period has ended (A.R.S. 12-1286(A)).')
  /* (X1q, CL16-5, CC16-3: before the end, every period: the owner's, then the lien creditors' 5-day turns, 12-1282(C)) */
  .replace(/remodeling before the redemption period \(([^)]+) after the sale\) ends and you have the deed/, 'remodeling before every redemption period ends (the owner’s $1 after the sale, then each later lien creditor’s 5-day turn, A.R.S. 12-1282(C)) and you have the deed')
  /* (X1t, CC19-3: before a last day on a Sunday or an Arizona holiday: both days, as the certificate note and the step say them) */
  .replace(/^You hold a certificate of sale, not the deed: the redemption period runs until (.+? applies\*)\./, 'You hold a certificate of sale, not the deed: the owner’s redemption period runs until $1, then each later lien creditor may redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)).')
  .replace(/^You hold a certificate of sale, not the deed: the redemption period ends ([^.]+)\./, 'You hold a certificate of sale, not the deed: the owner’s redemption period ends $1, then each later lien creditor may redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)).')
  /* (X1q, CL16-4, CC16-4: after "No one redeemed": the deed once every period has ended (12-1286(A)); the sheriff records it (12-1286(B))) */
  .replace(/^No one redeemed: get the deed from the sheriff and record it([;.])/, 'No one redeemed: ask the sheriff for the deed, which comes once every redemption period has ended (A.R.S. 12-1286(A)); within 30 days after signing it, the sheriff records the original and gives you a duplicate original (A.R.S. 12-1286(B))$1')
  /* (X1r, T17-1, CC17-4(a): the Won stage's two lines, every period too: the owner's, then the later lien creditors' turns) */
  .replace(/the deed comes once the redemption period ends(, if no one redeems)?\./, (_m, c: string | undefined) => `the deed comes once every redemption period has ended${c ?? ''}: the owner’s, then each later lien creditor’s 5-day turn (A.R.S. 12-1282(C), 12-1286(A)).`)
  /* (X1r, CC17-5: under 12-1286(B) the reader holds the duplicate original; the original is the one recorded) */
  .replace(/^You have the recorded deed:/, 'You have the deed (the sheriff’s duplicate original), and the original is recorded:'));
/** X1r (CC17-4(b), T17-1): the packet's "You hold a certificate of sale, not the deed yet" note, its end in brackets. An
 *  Arizona court sale names the owner's period and the later lien creditors' turns (A.R.S. 12-1282(C)); once that day has
 *  passed, or "No one redeemed, and no creditor still can" is marked, it no longer reads as still ahead. Other sales: as before. */
export const certEndNote = (d: Deal, now = new Date()): string => {
  const e = beforeDeed(d); if (!e || e === 'unknown') return '';
  const ut = d.state === 'UT' && d.kind === 'court';
  /* (X1u, CL20-3: an end already past says "ended", in every state, as the AZ note and the stage line do) */
  const today = dayOf(d, now); const ends = `the redemption period ${e < today ? 'ended' : 'ends'} ${prettyDay(e)}`;
  if (!azCourt(d) && !ut) return ` (${ends})`;
  const p = loadPacket(`analyzed:${d.id}`);
  /* (X1s, CC18-1: a last day on a weekend or an Arizona holiday: the day it may run to (A.R.S. 1-243(A), 1-301, 1-303), the
   *  same day and the same "may still run" as the step, Key dates and Analyze, from azutClosedEnd, azutStillRuns and azutPastSafe.
   *  X1t, CL19-2: the same day once "No one redeemed" is marked, from the packet as it was before the mark; Utah owner note:
   *  a Utah court sale the same way, by Utah Code 68-3-7(2)*, as its step and Key dates count it) */
  const marked = ticked(p, 'Redemption period ends');
  const safe = azutClosedDayWords(d, marked ? untickRow(p, 'Redemption period ends') : p, today, e);
  if (ut) return ` (${safe?.words || ends})`;
  if (marked) return ` (${safe?.words || `the owner’s redemption period ${e < today ? 'ended' : 'ends'} ${prettyDay(e)}`}, and you marked that no one redeemed and no later lien creditor still can: the sheriff gives the deed once every redemption period has ended, A.R.S. 12-1286(A))`;
  const turns = 'each later lien creditor may redeem in a 5-day turn, A.R.S. 12-1282(C)';
  if (safe) return safe.ended ? ` (${safe.words}; then ${turns}, and the deed comes only after every turn, 12-1286(A))` : ` (${safe.words}, then ${turns})`;
  return e < today ? ` (the owner’s redemption period ended ${prettyDay(e)}; then ${turns}, and the deed comes only after every turn, 12-1286(A))` : ` (the owner’s redemption period ends ${prettyDay(e)}, then ${turns})`;
};
/** X1t (CL19-2): the packet with one row no longer marked handled, to ask the helpers what they said before the mark. */
const untickRow = (p: PacketData, what: string): PacketData => ({ ...p, dates: p.dates.map((x) => (sameDate(x, what) && x.resolved ? { ...x, resolved: false } : x)) });
/** X1s (CC18-1), X1t (CL19-2, Utah owner note): an Arizona or Utah court sale's period whose last day (`e`) is a closed day,
 *  in the certificate note's words on each day, from azutClosedEnd, caHoaEndWords, azutStillRuns and azutPastSafe: "… runs
 *  until <last day>, a Sunday …, or the next business day, <day>, if <rule> applies*", "…’s last day, <day>, was …, so it may
 *  run to <day>*", or "… ended <day>, to be safe* (its last day was <day>)" (`ended`). undefined when no closed day applies. */
const azutClosedDayWords = (d: Deal, p: PacketData, today: string, e: string): { words: string; ended: boolean } | undefined => {
  const z = ['closed', 'owned'].includes(stageOf(d)) ? azutClosedEnd(d, p) : undefined; if (!z) return undefined;
  const who = d.state === 'AZ' ? 'the owner’s redemption period' : 'the redemption period';
  if (today <= z.end) return { words: `${who} runs until ${caHoaEndWords(d, p, today)}`, ended: false };
  if (azutStillRuns(d, p, today)) return { words: `${who}’s last day, ${prettyDay(z.end)}, was ${azutWas(d.state, z.end, false, z.next)}, so it may run to ${prettyDay(z.next)}${z.next === today ? ', today' : ''}*`, ended: false };
  const safe = azutPastSafe(d, p, today);
  return safe && e < safe ? { words: `${who} ended ${prettyDay(safe)}, to be safe* (its last day was ${prettyDay(e)})`, ended: true } : undefined;
};
/** X1t (CC19-3, Utah owner note): an Arizona or Utah court sale's closed last day while it is still ahead (today included), in
 *  the certificate note's words, for the Owned stage line: "<last day>, a Sunday …, or the next business day, <day>, if <rule>
 *  applies*" ('' otherwise). */
export const azutOwnedRunsUntil = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, now = new Date()): string => {
  const full = d.kind === 'court' && (d.state === 'AZ' || d.state === 'UT') && d.id ? loadDeals().find((x) => x.id === d.id) : undefined; if (!full) return '';
  const p = loadPacket(`analyzed:${full.id}`); /* (marked early: the same days as before the mark, as the certificate note) */
  return caHoaEndWords(full, ticked(p, 'Redemption period ends') ? untickRow(p, 'Redemption period ends') : p, dayOf(full, now));
};
/** X1s (CC18-1): Analyze's "ended on" day for an Arizona court sale whose owner's last day fell on a weekend or holiday, once
 *  the day it may run to has passed too: that day, to be safe, as the step and Key dates count it ('' otherwise). */
export const azSafeEndWords = (d: { id?: string; state?: Deal['state']; kind?: Deal['kind'] }, now = new Date()): string => {
  /* (X1t, Utah owner note: a Utah court sale the same way, by Utah Code 68-3-7(2)*, as its step and Key dates count it) */
  const full = (azCourt(d) || (d.state === 'UT' && d.kind === 'court')) && d.id ? loadDeals().find((x) => x.id === d.id) : undefined; if (!full || !['closed', 'owned'].includes(stageOf(full))) return '';
  const p = loadPacket(`analyzed:${full.id}`); const z = azutClosedEnd(full, p); const safe = z ? azutPastSafe(full, p, dayOf(full, now)) : '';
  return z && safe ? `${prettyDay(safe)}, to be safe* (its last day was ${prettyDay(z.end)})` : '';
};
/** X1r (CC17-4, T17-1): an Arizona court sale's winner pays; the sheriff gives the certificate of sale and records a duplicate
 *  of it (A.R.S. 12-1626(C), (D)), so the packet's intro doesn't ask the reader to record it. */
export const wonIntro = (d: Deal): string => (azCourt(d) ? 'You won the bid: pay on time. The sheriff gives you the certificate of sale and records a duplicate of it (A.R.S. 12-1626(C), (D)).' : 'You won the bid: pay and record it on time.');
/** X1r (CC17-4(c)): Analyze's buy-back line for an Arizona court sale past the owner's end: the owner's period, then the
 *  later lien creditors' 5-day turns (12-1282(C)); the confirmation asks about them too. Other sales: unchanged. */
export const azAnalyzeEnded = (d: { state?: Deal['state']; kind?: Deal['kind'] }, s: string): string => (!azCourt(d) ? s : s
  .replace(/^the redemption period’s last day/, 'the owner’s redemption period’s last day')
  .replace(/^the redemption period ended on ([^:]+):/, `the owner’s redemption period ended on $1; then ${AZ_LATER} may redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)), and the sheriff gives the deed only once every period has ended (12-1286(A)):`)
  .replace(/\*: after that day, confirm in writing that no one redeemed before you/, `*; then ${AZ_LATER} may redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)): after that, confirm in writing that no one redeemed and no later lien creditor still can before you`)
  .replace('confirm in writing that no one redeemed before you', 'confirm in writing that no one redeemed and no later lien creditor still can before you')
  .replace(/^the redemption period is over, and you marked it \(or the deed\) handled in Key dates\.$/, 'every redemption period is over, the later lien creditors’ 5-day turns included, and you marked it (or the deed) handled in Key dates.'));
/** X1n (T13-1): won at an auction and not yet marked paid (and the sale not void): the payment step, and anything it brings
 *  (such as Nevada's SID question, NRS 361.595(6)), is time-critical, so an open evidence-log question or an unanswered
 *  question for a professional doesn't take Your next action from it. Key dates and the stage line point at the payment. */
const questionsWait = (d: Deal, p: PacketData, stage: DealStage, now: Date): boolean => (stage === 'contract' && wayOf(d) !== 'offer' && !paidIn(p, d) && sidState(d) !== 'void')
  /* (and, the same way, a Nevada tax sale's SID payoff step once paid: 20 days from the sale, or the sale is void) */ || (d.state === 'NV' && d.kind === 'taxSale' && ['contract', 'closed', 'owned'].includes(stage) && sidState(d) !== 'void' && SID_LEADS.includes(stageTasks(d, stage, p, now).find((x) => !x.done)?.key ?? ''));
const SID_LEADS = ['sid-affidavit', 'sid-paid-affidavit', 'sid-pay'];
/** X1n (T13-1): the question that waits, kept in Your next action as an “Also” after the step that leads (never dropped). */
/*  X1o (T14-1): and not only behind the payment: whatever step outranks an open question (a dated SID payoff row once paid,
 *  California's 2924m step, any dated reminder) carries it as its “Also”, so the question never drops out of Your next
 *  action while it's open. The one step it doesn't ride on is the attorney follow-up after a rescinded or cancelled
 *  purchase, which says the deal's other steps wait for it. */
const askedToo = (t: PlanTask, d: Deal, p: PacketData, _now: Date, stage: DealStage): PlanTask => {
  if (stage === 'passed' || t.done || t.key === 'open' || t.key === 'qa-wait' || t.key === 'rescind-follow') return t;
  const log = loadLog(`analyzed:${d.id}`);
  const openRow = areasFor(d.kind, liveIn(d)).map((a) => ({ a, r: log.rows[a.key] })).find(({ r }) => r?.open?.trim() && !r.done);
  /* (after a full stop: a step that ends on a closing parenthesis or an asterisk gets one first) */ const withTail = (x: PlanTask, tail: string, also: PlanTask['also']): PlanTask => { const join = (w: string) => (/[.!?][”’)]*$/.test(w.trim()) ? w.trim() : `${w.trim()}.`) + tail; const label = join(x.label); const text = join(x.text ?? x.label); return { ...x, label, text, also: also && { ...also, own: { label: x.label, text: x.text ?? x.label, withLabel: label, withText: text } } }; };
  /* (X1p, T15-1: a step that already shows the question, as one riding on it does, keeps it once. The test is exact: the
   *  step already carries that question's whole “Also” sentence (or has an “Also” already), never a bare substring, so a
   *  short question such as “SID” or “Payment deadline” whose words are in the step still rides on it. The question's own
   *  steps, open and qa-wait, return above. The evidence question and the professional's are weighed one at a time: one
   *  already shown never hides the other.) */
  if (t.also) return t;
  const named = (tail: string) => (t.text ?? t.label).includes(tail) || t.label.includes(tail);
  const tails: { tail: string; also: NonNullable<PlanTask['also']> }[] = [];
  if (openRow) { const q = (openRow.r.open ?? '').trim(); const who = openRow.r.owner?.trim(); const tail = `Also: get an answer to “${q}”${who ? ` (${who})` : ''}, then write it under “${openRow.a.title}” in the evidence log and tick that area to close the question.`; tails.push({ tail, also: { text: tail, to: 'evidence', area: openRow.a.title } }); }
  const waiting = p.qa.find((x) => x.q && !x.a);
  if (waiting) { const tail = `Also: get an answer from your ${roleWords(d, waiting.role)} to “${waiting.q.trim()}”, then record it under “Questions for your professionals” in its deal packet.`; tails.push({ tail, also: { text: tail, to: 'pros' } }); }
  const pick = tails.find((x) => !named(x.tail));
  if (pick) return withTail(t, ` ${pick.tail}`, pick.also);
  return t;
};
/** X1o (CC14-2): a professional's title inside a sentence ("your CPA or tax advisor", "your real estate attorney"): its first
 *  letter lowercased unless the first word is an acronym; "Eviction help" reads as who it is (the guide's own words). */
const roleWords = (d: Deal, role: string): string => {
  if (!proGuideByKey(role as never)) return 'professional';
  if (role === 'eviction') return 'eviction attorney or service';
  return titleInSentence(roleTitleFor(d, role as never));
};
/** X1p (CC15-2): a professional's title inside a sentence or after "Your team:": an acronym-first title ("CPA or tax
 *  advisor") keeps its case; otherwise only the first letter is lowercased ("real estate attorney"). */
export function titleInSentence(t: string): string { return /^[A-Z]{2,}\b/.test(t) ? t : `${t.charAt(0).toLowerCase()}${t.slice(1)}`; }
/** X1o (owner note from X1n): a won sale not yet marked paid whose deed or certificate of sale is already marked recorded (or,
 *  after an IRS sale, received): Your next action is that row's step ("… is recorded: mark it to go on to the next tasks"),
 *  so Key dates, the stage line and the packet's opening line name it, not the payment. '' otherwise; else what's marked. */
export const recordLeads = (d: { id?: string }): string => {
  const deal = d.id ? loadDeals().find((x) => x.id === d.id) : undefined;
  if (!deal || stageOf(deal) !== 'contract' || wayOf(deal) === 'offer') return '';
  const p = loadPacket(`analyzed:${deal.id}`);
  if (paidIn(p, deal)) return '';
  const t = dealNextTask(deal, p);
  const m = t.key === 'record' ? /^The (deed|certificate of sale) for .+ is (recorded|in hand): mark it to go on to the next tasks/.exec(t.label) : null;
  /* (X1p, CL15-4: what's done is the Key dates row; "mark it" is left for the button that moves the deal on) */
  return m ? `The ${m[1]}’s row in Key dates is ticked` : '';
};
/** X1p (CL15-4): the button that moves such a deal on ("The deed is recorded: mark it"), named where recordLeads is used. */
export const recordLeadsPress = (d: { id?: string }): string => {
  if (!recordLeads(d)) return '';
  const deal = loadDeals().find((x) => x.id === d.id)!;
  const b = dealNextTask(deal).advance?.label;
  return b ? `press “${b}” in Your next action to go on` : 'see Your next action to go on';
};
/** X1p (T15-2): the step's head as a heading or button shows it (as PathNext and Home do): its first sentence when long, never its “Also”. */
export const stepHead = (t: Pick<PlanTask, 'also' | 'label' | 'headSplit'>, deal?: { name?: string; state?: string } | null): string => taskHeadParts(withoutAlso(t, t.label), deal?.name, deal?.state, t.headSplit)[0];
/** X1o (CL14-1): a step's label or text without its “Also” (shown as its own paragraph on the page). */
/*  X1p (CC15-3): and without the full stop added ahead of the “Also”, so the step reads exactly as it does with no question
 *  waiting (Home's and My plan's heading had kept a stray “.”). */
export const withoutAlso = (t: Pick<PlanTask, 'also'>, s: string, field: 'label' | 'text' = 'label'): string => {
  if (!t.also || !s.endsWith(` ${t.also.text}`)) return s;
  const head = s.slice(0, s.length - t.also.text.length - 1);
  const o = t.also.own;
  /* (the label and the text can read the same with the “Also” and differ without it: the caller says which it shows) */
  const pick = field === 'text' ? [[o?.withText, o?.text], [o?.withLabel, o?.label]] : [[o?.withLabel, o?.label], [o?.withText, o?.text]];
  return pick.find(([w]) => w !== undefined && s === w)?.[1]?.trim() ?? head;
};
function dealNextTask1(d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask { return azAffidavitAny(redeemOnQuestion(lienPaidAlways(alsoDue(noSaleDayBoth(dealNextTask0(d, p, now, stage), d, p, stage, now), d, p, now, stage), d, p, stage), d, p, now, stage), d, p, now, stage); }
function dealNextTask0(d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask {
  p = fillSealedDay(d, p);
  const t = nextTaskFor(d, p, now, stage);
  // A certificate-first win, paid: the redemption period is running, so someone can redeem any day.
  return stage === 'contract' && certificateFirst(d) && paidIn(p, d) && !redeemedIn(p) && !handled(p, 'Redemption period ends', now, d) && !t.advance2 && !t.done && t.key !== 'ca-court-redemption' && t.key !== 'ca-court-paid' ? azRedeemNote({ ...t, advance2: redeemButton(d, redeemLabel(d, p, now)) }, d, p, now) : t;
}
function nextTaskFor(d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask {
  p = withEffectiveWindows(d, p);
  // A California court sale, won and paid (or at the certificate stage), not yet answered: whether its notice of sale says
  // it's subject to redemption comes first, since that decides the certificate and deed steps (CCP 729.010). (calows12,
  // T20-F3: at Owned before the deed too, where the stage's steps already list it first, as at the certificate stage; a
  // redemption-period date or another reminder no longer comes ahead of the question that decides whether there is one.)
  const caAsks = (stage === 'contract' && paidIn(p, d)) || stage === 'closed' || stage === 'owned';
  if (caAsks && caCourtUnconfirmed(d) && !redeemedIn(p)) { const t = stageTasks(d, stage, p, now).find((x) => x.key === 'ca-court-redemption'); if (t) return t; }
  // (cafix14: then, on a rent or commercial plan, whether the sale paid the debt, which sets the period's end, CCP 729.030.)
  if (caAsks && d.state === 'CA' && d.kind === 'court' && !redeemedIn(p)) { const t = stageTasks(d, stage, p, now).find((x) => x.key === 'ca-court-paid'); if (t) return t; }
  // (calows16, CL24-1: sold before the redemption end with the notice-of-sale question never answered: the notice leads.)
  if (caAsks && d.state === 'CA' && d.kind === 'court') { const t = caCourtSoldTask(d, p, now, stage); if (t) return t; }
  // (calows17, T25-F1 and CL25-3: and once it's answered, the answer's own sold step.)
  if (caAsks && d.state === 'CA' && d.kind === 'court') { const t = caSoldAnsweredTask(d, p, now, stage); if (t) return t; }
  // (calows21, T29-F2: a CA HOA deal sold during its redemption period: the buyer's title, as on a sold court deal.)
  if (d.state === 'CA' && d.kind === 'hoa') { const t = caHoaSoldTask(d, p, now, stage); if (t) return t; }
  // (X1b, TX1-F3 and TX1-F4: any other state's deal sold during its redemption period: the same, with the redemption's answer.)
  { const t = soldWaitTask(d, p, now, stage); if (t) return t; }
  // A certificate-first win left at Won, paid, after its redemption period ended: whether anyone redeemed comes first,
  // as at Certificate of sale recorded.
  if (stage === 'contract' && wayOf(d) !== 'offer' && certificateFirst(d) && paidIn(p, d) && !redeemedIn(p)) {
    if (ticked(p, DEED_AFTER_WAIT)) { const next = stageLabel('closed', d); return task({ key: 'move-closed', label: `You have the deed for ${d.name || 'this property'}: move it to “${next}”`, produces: 'the owner tasks: securing and insuring it, then its costs', href: packetHref(d, 'dates'), advance: { stage: 'closed', label: `Move it to “${next}”` }, support: [], done: false }); }
    const e = redemptionEnd(d, p);
    // (No Sale day: the end can't be worked out, so the Sale day comes first.)
    if (!e && redemptionMarkWait(d, p, now) === 'no-sale') { const n = d.name || 'this property'; const text = `Enter the Sale day for ${n} in Key dates ${saleDayWhere(d, p)}: the law counts the redemption period from it. Someone can redeem until it ends.`; return { key: 'date', days: 0, label: text, produces: 'the Sale day in Key dates, so the redemption period’s end can be worked out', href: packetHref(d, 'dates'), support: [], done: false, urgent: false, text }; }
    // (Ended, or answered: the rest happens at the next stage, so the step is to move it there.)
    if (handled(p, 'Redemption period ends', now, d) || (e && e < dayOf(d, now))) { const n = d.name || 'this property'; const next = stageLabel('closed', d); const certRow = d.kind === 'irs' ? 'Certificate of sale received' : 'Certificate of sale recorded'; const hasCert = ticked(p, certRow); const once = hasCert ? '' : 'once you have the certificate of sale, '; return task({ key: 'move-closed', label: handled(p, 'Redemption period ends', now, d) ? `No one redeemed ${n}: ${once}move it to “${next}” for the deed` : `The redemption period for ${n} ended ${prettyDay(e)} (${e === lawRedemptionEnd(d, p) ? `counted from the Sale day you entered, ${prettyDay(p.dates.find((x) => sameEvent(x, 'Sale day') && x.when)?.when ?? '')}` : 'the end date you entered'}): ${once}move it to “${next}” to answer whether anyone redeemed`, produces: `the next steps there: ${handled(p, 'Redemption period ends', now, d) ? 'the deed' : 'whether anyone redeemed, then the deed'}${hasCert ? '' : ` (“${certRow}” is dated today: change it to the date on the certificate if different)`}`, href: packetHref(d, 'dates'), advance: { stage: 'closed', label: hasCert ? `Move it to “${next}”` : `I have the certificate: move it to “${next}”`, ticks: hasCert ? [] : [certRow] }, support: [], done: false }); }
  }
  if (stage !== 'passed') {
    // Sale day has passed with the deal still before the sale: whether you won comes first.
    if (stage === 'offer' && wayOf(d) !== 'offer' && saleOverFor(d, p, now)) {
      const t = stageTasks(d, stage, p, now).find((x) => x.key === 'bid');
      if (t) return t;
    }
    // A postponed sale: the new date first (its old registration and payment dates were cleared with it).
    if ((stage === 'researching' || stage === 'offer') && wayOf(d) !== 'offer' && p.postponedSale && p.dates.some((x) => sameDate(x, 'Sale day') && !x.when && !x.resolved)) {
      const n = d.name || 'this property';
      if (sealedBid(d)) return task({ key: 'date', label: `Enter the new sale date for ${n}, and ask the Eureka County Treasurer whether a sealed bid you already sent stands or must be sent again, and how its payment comes back*`, produces: 'the new date in Key dates, then the new sealed-bid deadline from the notice (usually 4 p.m. the day before the new sale date; the office is open Monday to Thursday except holidays, so if it’s closed that day the deadline may be earlier*)', href: packetHref(d, 'dates'), urgent: true, support: [], done: false });
      return task({ key: 'date', label: `Enter the new sale date for ${n} (${d.state === 'NV' && d.kind === 'trustee' ? 'the trustee announces it at the sale, same time and place, or after three postponements in a new notice; NRS 107.082' : 'whoever runs the sale announces it'})`, produces: 'the new date in Key dates, then the registration and payment deadlines for that date', href: packetHref(d, 'dates'), urgent: true, support: [], done: false });
    }
    // Still researching when the sale went by: did you bid and win? (Never "overdue: sale day".)
    if (stage === 'researching' && wayOf(d) !== 'offer' && saleOverFor(d, p, now)) {
      const n = d.name || 'this property';
      const picked = wayOf(d) === 'lien' && d.state === 'NV';
      return task({ key: 'bid', label: picked ? `Sale day has passed for ${n}: were you picked?` : (d.state === 'NV' ? `The sale day for ${n} is over in Nevada: did you win?` : `Sale day has passed for ${n}: did you win?`), produces: picked ? 'your answer. If you were picked, mark it and the payment step appears here; if the sale was postponed, clear its date and enter the new one; if not, mark it passed' : `your answer. If you won, mark it and the ${sealedBid(d) ? 'recording steps (the payment went in with your bid; the Treasurer contacts each winning bidder by phone or mail)' : 'payment and recording steps'} appear here; if the sale was postponed, clear its date and enter the new one; if not, mark it passed`, href: packetHref(d, 'decision'), advance: { stage: 'contract', label: picked ? 'I was picked: mark it' : sealedBid(d) && !ticked(p, SEALED_ROW) ? 'My sealed bid went in on time and won: mark it won' : 'I won the bid: mark it won', ...(sealedBid(d) ? { ticks: [SEALED_ROW], tickWho: 'You', tickWhen: sealedDay(p) } : {}) }, advance2: { stage: 'passed', label: picked ? 'I wasn’t picked: mark it passed' : sealedBid(d) ? (ticked(p, SEALED_ROW) ? 'My bid didn’t win: mark it passed (the county returns the enclosed payment by certified mail)' : 'My bid didn’t win, or I didn’t send one: mark it passed (the county returns any enclosed payment by certified mail)') : 'I didn’t win (or didn’t bid): mark it passed' }, postpone: POSTPONE, answer: true, urgent: true, support: [], done: false });
    }
    // An offer's closing marked handled: "It closed" comes before any earlier contract date.
    if (stage === 'contract' && wayOf(d) === 'offer' && closingDoneIn(p, now, d) && /* (X1i: an Arizona cancel-by day still running leads; X1j: California's TDS too) */ !cancelLeadRow(d, p, now, stage)) { const c = stageTasks(d, stage, p, now).find((x) => x.key === 'close'); if (c) return { ...c, produces: `${c.produces}. Mark the earlier dates handled for your records` }; }
    // Before you've won, a date that only matters after the sale isn't a reminder yet; a sale day that has passed isn't
    // a reminder at all; and once the deed is in hand, the redemption period is behind you.
    const early = stage === 'researching' || stage === 'offer';
    // (On or after sale day, the sale day leads: registration is behind it.)
    const saleToday = d.state === 'NV' ? nvParts(now).day : dayOf(d, now);
    const saleNow = early && p.dates.some((x) => sameDate(x, 'Sale day') && x.when && x.when <= saleToday);
    const remP = remindable(capSid(sidFutureOpen(withEffectiveEnd(d, withCaWindows(d, p, stage)), dayOf(d, now)), d), now, early, [...(stage === 'contract' && taxPayState(d, p, now).state ? ['Payment deadline', 'SID certificate payoff'] : []), ...behindStage(d, stage), ...notYet(d, stage, p, now), TITLE_REVIEWED, INSURED_ROW, WALKTHROUGH_ROW, SID_AFFIDAVIT_SENT, ...(saleNow ? ['Bidder registration', 'Registration', SEALED_ROW] : []), /* (California trustee sale: the eligible bidders' 2924m windows are never a date task of the reader's, in any stage; the ca-2924m step answers them) */ ...(ca2924m(d) ? [CA_INTENT_ROW, CA_BID_ROW] : []), /* (X1g, TX6-F1: an open "didn't arrive" note while the TDS row is open again with a date: the TDS row's step leads) */ ...(caTdsOpenAgain(p) ? [CA_TDS_MISSING] : []), /* (California court sale: the notice-of-sale answer rows are answers, never a date task; an un-ticked one is an answer taken back) */ ...(d.state === 'CA' && d.kind === 'court' ? CA_COURT_ANSWER_ROWS : []), /* (calows13, T21-F1: a California court sale settled as no redemption has no period to end, so a kept, dated "Redemption period ends" row is never a date task: its note in Key dates says why it's kept) */ ...(d.state === 'CA' && d.kind === 'court' && !caRedemption(d) ? ['Redemption period ends'] : []), /* (X1g, CLX6-1: a Texas deed-first sale's typed end that has passed: the wait step leads) */ ...(['closed', 'owned'].includes(stage) && /* (X1h, CLX7-3: before its date too) */ txTypedOpen(d, p) ? ['Redemption period ends'] : [])], saleToday);
    let nd = officialFirst(siteSidFirst(remP, d, p, dayOf(d, now), stage), d, now);
    // (A paid Nevada tax win: the sale's open, dated SID payoff leads a reader's reminder due later; one due today or overdue still leads.)
    if (nd && !officialRow(d, nd) && !(nd.own && !(nd as { notAs?: boolean }).notAs && sidNamed(nd.what)) && nd.days >= 1 && stage === 'contract' && d.state === 'NV' && d.kind === 'taxSale' && paidIn(p, d) && sidState(d) !== 'void') { const sidNd = nextDate({ ...remP, dates: remP.dates.filter((x) => !x.own && !x.resolved && !!x.when && sameDate(x, 'SID certificate payoff')) }, now, d); if (sidNd) nd = sidNd; }
    nd = contingencyFirst(nd, p, now, stage, d.kind, d.state);
    // A Nevada tax sale's open SID payoff comes before the deed's recording: the Treasurer can't issue the deed until it's
    // paid (NRS 361.595(6)), and missing it voids the sale.
    nd = sidFirst(nd, p, d, now);
    // (X1i, CLX8-1, TX8-F1, TX8-F3: Arizona's 5-day right to cancel over its affidavit of disclosure, while it runs, leads.)
    nd = azCancelFirst(nd, p, d, now, stage);
    // (X1x, T23-2: a won sale not marked paid whose Payment deadline row has passed: that row's step leads over any other
    //  row (a recording row dated earlier, say), so its late question, with each state's own words, is never hidden.)
    if (nd && stage === 'contract' && (wayOf(d) === 'auction' || (wayOf(d) === 'lien' && d.state === 'AZ')) && !paidIn(p, d) && !paidAtWin(d) && !sameDate(nd, 'Payment deadline')) { const payNd = nextDate({ ...remP, dates: remP.dates.filter((x) => !x.own && !x.resolved && !!x.when && sameDate(x, 'Payment deadline')) }, now, d); if (payNd && payNd.days < 0) nd = payNd; }
    // (An unpaid Nevada tax-sale win whose next date is the sale's SID payoff row, with a dated payment row too, while the
    //  20 days still run: a payment due on or before the 20-day deadline leads. Due within a week, its own countdown step; later, the stage's payment step, below.)
    const payOverSid = nd && stage === 'contract' && d.state === 'NV' && d.kind === 'taxSale' && !paidIn(p, d) && sidState(d) !== 'void' && !nd.own && sameDate(nd, 'SID certificate payoff') && !!sidDeadline(p) && sidDeadline(p) >= nvParts(now).day && !!sidBeforePay(d, p, now) ? remP.dates.filter((x) => !x.own && !x.resolved && !!x.when && /* (a payment date after the 20-day deadline doesn't come first: the SID step keeps leading) */ x.when <= sidDeadline(p) && sameDate(x, 'Payment deadline')).sort((x, y) => x.when.localeCompare(y.when))[0] : undefined;
    const payOverSidDays = payOverSid ? Math.round((Date.parse(`${payOverSid.when}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000) : 0;
    if (payOverSid && payOverSidDays <= 7) nd = { ...payOverSid, days: payOverSidDays };
    // A Nevada SID lien's payment deadline counts Nevada days (its 10 a.m. cutoff is Nevada time), wherever the reader is.
    // (Every Nevada date counts in Nevada's day: a redemption or challenge window ends at Nevada's midnight, wherever the reader is.)
    if (nd && d.state === 'NV' && nd.when) nd = { ...nd, days: Math.round((Date.parse(`${nd.when}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000) };
    // (An SID payoff row dated before the 20-day deadline counts to that deadline, not to your own earlier date.)
    if (nd && d.state === 'NV' && d.kind === 'taxSale' && sameDate(nd, 'SID certificate payoff') && nd.when && sidDeadline(p) && nd.when < sidDeadline(p)) nd = { ...nd, when: sidDeadline(p), days: Math.round((Date.parse(`${sidDeadline(p)}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000), sidLegal: true } as typeof nd;
    // A Nevada tax sale whose SID payoff came after the 20 days: whether the sale stands (or the refund) comes first.
    const sidOpen = ['contract', 'closed', 'owned'].includes(stage) && d.state === 'NV' && d.kind === 'taxSale' ? sidTasks(d, p, now, d.name || 'this property').find((t) => !t.done) : undefined;
    if (sidOpen) return sidOpen;
    // A paid California trustee-sale win on a home of 1–4 units isn't final until the eligible bidders' windows pass
    // (Civil Code 2924m): its step leads, worded as their windows, never as an overdue deadline of the reader's.
    const caOpen = stage === 'contract' && ca2924m(d) ? stageTasks(d, stage, p, now).find((t) => t.key === 'ca-2924m' && !t.done) : undefined;
    if (caOpen) return caOpen;
    // (Preparing to bid, with the sale days away: that stage's own tasks lead; Key dates keeps the countdown.)
    // A Eureka sealed bid not yet sent, before the sale (Researching or Preparing to bid): one set of steps in Nevada days,
    // with or without a bid row, research done or not. The bid deadline is the row's date, else the Treasurer's last open day.
    if ((stage === 'researching' || stage === 'offer') && sealedBid(d) && !ticked(p, SEALED_ROW)) {
      const nvD = (w: string) => Math.round((Date.parse(`${w}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000);
      const saleOn = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when ?? '';
      // (the earliest typed deadline, as Key dates counts it)
      const rowOn = p.dates.filter((x) => sameDate(x, SEALED_ROW) && x.when).map((x) => x.when).sort()[0] ?? '';
      const due = rowOn || (saleOn ? sealedDay(p) : '');
      if (due && saleOn && nvD(saleOn) >= 0 && nvD(due) <= 7 && !(rowOn && nvD(rowOn) < 0) && !(rowOn && rowOn >= saleOn)) {
        const n = d.name || 'this property';
        const left = nvD(due);
        const nvHour = nvParts(now).hour;
        if (left < 0 || (left === 0 && nvHour >= 16)) return task({ key: 'date', days: left < 0 ? left : -1, answer: true, label: `Did you send the sealed bid for ${n}? It was due ${left === 0 ? `today in Nevada (${prettyDay(due)})` : prettyDay(due)}, by the notice’s deadline (usually 4 p.m. Nevada time)${rowOn ? '' : ', the Treasurer’s last open day before the sale*'}. If you sent your bid and payment in time, mark it sent; if not, you can’t bid at this sale: mark the deal passed.`, produces: 'your answer: the bid marked sent, or the deal marked passed', href: packetHref(d, 'dates'), tick: { label: 'I sent my sealed bid and payment in time: mark it sent', row: SEALED_ROW, when: due, who: 'You' }, advance2: { stage: 'passed' as DealStage, label: 'I didn’t send a bid: mark it passed' }, support: [], done: false });
        const t0 = stageTasks(d, stage, p, now).find((t) => !t.done && t.key !== 'dates' && t.key !== 'stage' && !/sealed bid/i.test(t.label));
        const when = left === 0 ? 'today in Nevada' : left === 1 ? 'tomorrow in Nevada' : `in ${left} days`;
        const rule = `They must reach the Eureka County Treasurer’s office by the notice’s deadline that day (usually 4 p.m. Nevada time${rowOn ? '' : '*'}), by USPS, FedEx, UPS or by hand; a late bid isn’t accepted.`;
        const label = left <= 1
          ? `Send the sealed bid and full payment for ${n} now: they’re due ${when} (${prettyDay(due)}). ${rule}${t0 ? ` Before you send them: ${t0.label.charAt(0).toLowerCase()}${t0.label.slice(1).replace(/[.?!]$/, '')}.` : ''}`
          : t0 ? `The sealed bid and full payment for ${n} are due ${when} (${prettyDay(due)}). ${rule} First: ${t0.label.charAt(0).toLowerCase()}${t0.label.slice(1).replace(/[.?!]$/, '')}.` : `Send the sealed bid and full payment for ${n} by ${prettyDay(due)} (${when}). ${rule}`;
        const base = t0 && left > 1 ? t0 : task({ key: 'date', label, produces: 'your sealed bid and full payment sent in time, marked sent in its deal packet', href: packetHref(d, 'dates'), support: [], done: false });
        return { ...base, label, text: label, days: left, urgent: left <= 1, tick: { label: 'I sent my sealed bid and payment: mark it sent', row: SEALED_ROW, when: due, who: 'You' } };
      }
    }
    // (Still researching a sealed-bid sale: the research leads, counting to the bid deadline; once it checked out, the bid row does.)
    const sealedRowNd = !!nd && stage === 'researching' && sealedBid(d) && sameDate(nd, SEALED_ROW) && !ticked(p, SEALED_ROW);
    const bidPrep = (stage === 'offer' || stage === 'researching') && wayOf(d) !== 'offer' && nd && (sealedBid(d) && nd.when ? Math.round((Date.parse(`${nd.when}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000) : nd.days) >= (sealedRowNd ? 0 : 1) && (sameEvent(nd, 'Sale day') || sealedRowNd) && stageTasks(d, stage, p, now).some((t) => !t.done && t.key !== 'dates' && t.key !== 'stage');
    // (A sealed bid already sent: it can't be changed, so the countdown is only to the sale and how winners are told.)
    const nvSaleDays = (w: string) => Math.round((Date.parse(`${w}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000);
    const saleDayOn = p.dates.find((x) => sameDate(x, 'Sale day') && x.when)?.when ?? '';
    if ((stage === 'offer' || stage === 'researching') && saleDayOn && sealedBid(d) && ticked(p, SEALED_ROW) && nvSaleDays(saleDayOn) === 0) return task({ key: 'date', days: 0, label: `Today in Nevada is the sale day for ${d.name || 'this property'}. Your sealed bid is in: the Treasurer contacts each winning bidder by phone or mail`, produces: 'the Treasurer’s answer; then mark it won or passed in its deal packet', href: packetHref(d, 'dates'), support: [], done: false });
    if (bidPrep && nd && sealedBid(d) && ticked(p, SEALED_ROW) && nvSaleDays(nd.when) >= 1) return task({ key: 'date', days: nvSaleDays(nd.when), label: `Your sealed bid for ${d.name || 'this property'} is in. The sale is ${nvSaleDays(nd.when) === 1 ? 'tomorrow in Nevada' : `in ${nvSaleDays(nd.when)} days`} (${prettyDay(nd.when)}): the Treasurer contacts each winning bidder by phone or mail`, produces: 'the Treasurer’s answer; then mark it won or passed in its deal packet', href: packetHref(d, 'dates'), support: [], done: false });
    // (A sealed bid not yet sent: the count is to the bid deadline, the Treasurer's last open day before the sale.)
    // (Also with the research done, so the bid deadline's own day still turns into the 'did you send it?' question at 4 p.m.)
    const nvDaysTo = (w: string) => Math.round((Date.parse(`${w}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000);
    const eurekaOpen = stage === 'researching' && wayOf(d) !== 'offer' && !!nd && !!nd.when && sealedBid(d) && !ticked(p, SEALED_ROW) && ((sealedRowNd && nvDaysTo(nd.when) >= 0) || (sameEvent(nd, 'Sale day') && nvDaysTo(nd.when) >= 1));
    const bidDue = (bidPrep || eurekaOpen) && nd && sealedBid(d) && !ticked(p, SEALED_ROW) ? (sealedRowNd ? nd.when : sealedDay(p)) : '';
    const bidDays = bidDue ? Math.round((Date.parse(`${bidDue}T12:00:00Z`) - Date.parse(`${nvParts(now).day}T12:00:00Z`)) / 86400000) : 0;
    // (An urgent task's text is what My deals and the download show: the countdown's label, not the research task's.)
    const withText = <T extends { label: string }>(x: T): T => (bidDue ? { ...x, text: x.label.replace(/([^.?!])$/, '$1.'), ...(bidDays <= 1 ? { tick: { label: 'I sent my sealed bid and payment: mark it sent', row: SEALED_ROW, when: bidDue, who: 'You' } } : {}) } : x);
    const bidOver = !!bidDue && (bidDays < 0 || (bidDays === 0 && nvParts(now).hour >= 16));
    if (nd && bidOver) return task({ key: 'date', days: bidDays < 0 ? bidDays : -1, answer: true, label: `The sealed bid for ${d.name || 'this property'} was likely due ${bidDays === 0 ? `today (${prettyDay(bidDue)}) by 4 p.m. Nevada time` : prettyDay(bidDue)}, the Treasurer’s last open day before the sale*. Check the notice. If you sent your bid and payment in time, mark it sent; if you didn’t send one, mark the deal passed.`, produces: 'your answer: the bid marked sent, or the deal marked passed', href: packetHref(d, 'dates'), tick: { label: 'I sent my sealed bid and payment in time: mark it sent', row: SEALED_ROW, when: bidDue, who: 'You' }, advance2: { stage: 'passed' as DealStage, label: 'I didn’t send a bid: mark it passed' }, support: [], done: false });
    if (bidPrep && nd && nd.days <= 7 && !bidOver) { const t0 = stageTasks(d, stage, p, now).find((t) => !t.done && t.key !== 'dates' && t.key !== 'stage'); if (t0) return withText({ ...t0, ...(bidDue ? { days: bidDays, urgent: bidDays <= 1 } : {}), label: `${bidDue ? (bidDays <= 1 ? `Send the sealed bid and full payment for ${d.name || 'this property'} now: they’re due ${bidDays === 0 ? 'today' : 'tomorrow'} (${prettyDay(bidDue)}). The deadline is ${prettyDay(bidDue)}, usually by 4 p.m. Nevada time, and they must reach the Eureka County Treasurer’s office by then (check the notice*). Before you send them` : `The sealed bid and full payment are due in ${bidDays} days (${prettyDay(bidDue)}, usually by 4 p.m. Nevada time; check the notice*)`) : `The sale is ${nd.days === 1 ? (d.state === 'NV' ? 'tomorrow in Nevada' : 'tomorrow') : `in ${nd.days} days`}`}: ${t0.label.charAt(0).toLowerCase()}${t0.label.slice(1)}${sealedOff(d) ? `${/[.?!]$/.test(t0.label) ? '' : '.'}${sealedOff(d)}` : ''}` }); }
    // (Under contract, the closing a week or less away: the title commitment, insurance and walkthrough still open lead,
    // one at a time, before "It closed".)
    // (A short sale's closing a week or less away with no approval notice yet: it can't close without the lender's yes.)
    if (nd && stage === 'contract' && d.kind === 'short' && sameEvent(nd, 'Closing') && nd.days <= 7 && !p.dates.some((x) => sameDate(x, 'Approval notice received') && !!x.when && x.when <= dayOf(d, now))) {
      const n = d.name || 'this property';
      // (The date already passed: what happened is the question, with an answer for each.)
      if (nd.days < 0) return task({ key: 'short-wait', days: nd.days, urgent: true, answer: true, label: `The closing date (${prettyDay(nd.when)}) has passed without the lender’s approval for ${n}: ask your agent and escrow, in writing, for a new closing date or whether to cancel under the short sale addendum*. A new date? Type it on the Closing row in Key dates.`, produces: 'a written answer on the closing date, noted in its deal packet', href: packetHref(d, 'dates'), record: { label: 'The approval came: record it (fix its date in Key dates if it came earlier)', row: { when: dayOf(d, now), what: 'Approval notice received', who: 'The lender', resolved: true } }, advance2: { stage: 'passed', label: 'We cancelled: mark it passed' }, support: [L.pro('attorney')], done: false });
      return task({ key: 'short-wait', days: nd.days, urgent: nd.days <= 1, label: `Closing is set for ${prettyDay(nd.when)}, but the lender hasn’t approved the short sale for ${n} yet: ask your agent and escrow whether the closing date must move, and get any extension in writing`, produces: 'a written answer on the closing date (or an extension), noted in its deal packet. When the approval comes, enter its date under Key dates', href: packetHref(d, 'dates'), support: [L.pro('attorney')], done: false });
    }
    // Closing week with the earnest money not marked: ask whether escrow received it (it was due soon after acceptance),
    // with an answer that ticks the row without dating it the day before closing.
    const earnestAsk = (t0: PlanTask, days: number, when: string, due?: string): PlanTask => {
      const n = d.name || 'this property';
      const label = `Closing for ${n} is ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`} (${prettyDay(when)}), and the earnest money${due ? ` (due ${prettyDay(due)})` : ''} isn’t marked received: did escrow receive it?${due ? '' : ' It was due when your contract says, usually within a few days of acceptance*.'} If it wasn’t sent, call your agent and escrow ${days <= 1 ? 'today' : 'now'}.`;
      return { ...t0, days, urgent: days <= 1, label, text: label, ...(t0.tick ? { tick: { ...t0.tick, label: 'Escrow has it: mark it handled', noDate: true } } : {}) };
    };
    if (nd && stage === 'contract' && wayOf(d) === 'offer' && sameDate(nd, 'Earnest money due') && nd.days < 0) {
      const today = dayOf(d, now);
      const c = p.dates.find((x) => sameEvent(x, 'Closing') && !x.resolved && !!x.when && x.when >= today);
      const cd = c ? Math.round((Date.parse(`${c.when}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5) : 99;
      const t0 = cd <= 7 ? stageTasks(d, stage, p, now).find((t) => t.key === 'deposit-sent' && !t.done) : undefined;
      if (c && t0) return earnestAsk(t0, cd, c.when, nd.when);
    }
    if (nd && stage === 'contract' && wayOf(d) === 'offer' && sameEvent(nd, 'Closing') && nd.days >= 0 && nd.days <= 7 && !(d.kind === 'short' && !p.dates.some((x) => sameDate(x, 'Approval notice received') && !!x.when && x.when <= dayOf(d, now)))) {
      // (A seller's disclosure still open: the right to cancel over it ends at closing, NRS 113.150(1).)
      const discRow = p.dates.find((x) => sameDate(x, 'Seller’s disclosure form due'));
      const t00 = stageTasks(d, stage, p, now).find((t) => !t.done && ['deposit-sent', 'contract-title', 'bound-insurance', 'final-walkthrough'].includes(t.key));
      const disc = d.state === 'NV' && d.plan !== 'commercial' && !discRow?.resolved && (discRow || !t00) ? (discRow ?? { what: 'Seller’s disclosure form due', when: '', who: 'The seller', resolved: false }) : undefined;
      // (Contingency rows with no date: whether they passed or were met is worth knowing before closing.)
      const undated = p.dates.filter((x) => !x.when && !x.resolved && ['Inspection period ends', 'Option period ends', 'Appraisal deadline', 'Loan approval deadline'].some((k) => sameEvent(x, k)));
      if (!disc && undated.length && !t00) { const n = d.name || 'this property'; const when = nd.days === 0 ? 'today' : nd.days === 1 ? 'tomorrow' : `in ${nd.days} days`; return task({ key: 'closing-undated', days: nd.days, urgent: nd.days <= 1, label: `Closing for ${n} is ${when} (${prettyDay(nd.when)}): ${undated.map((x) => x.what.replace(/\s*\(.*\)$/, '')).join(', ')} ${undated.length === 1 ? 'has' : 'have'} no date. Enter the date, or mark it handled if it passed or was met`, produces: 'every contract deadline dated or handled in its deal packet', href: packetHref(d, 'dates'), support: [], done: false }); }
      if (disc) { const n = d.name || 'this property'; const when = nd.days === 0 ? 'today' : nd.days === 1 ? 'tomorrow' : `in ${nd.days} days`; return task({ key: 'disclosure-check', days: nd.days, urgent: nd.days <= 1, answer: true, label: `Closing for ${n} is ${when} (${prettyDay(nd.when)}): did the seller’s disclosure form arrive at least 10 days before closing? If it didn’t, you can cancel before closing without penalty (NRS 113.150(1)); ask your agent or attorney whether your sale requires one*`, produces: 'the form read, or your written decision, noted in its deal packet', href: packetHref(d, 'dates'), record: { label: 'It arrived, isn’t required, or I’m going ahead: mark it handled', row: { when: disc.when, what: disc.what, who: disc.who || 'The seller', resolved: true } }, advance2: { stage: 'passed', label: 'It didn’t, and I cancelled in writing: mark it passed' }, support: [L.pro('attorney')], done: false }); }
      const t0 = stageTasks(d, stage, p, now).find((t) => !t.done && ['deposit-sent', 'contract-title', 'bound-insurance', 'final-walkthrough'].includes(t.key));
      const what = t0 ? t0.label.replace(/ by closing$/, '') : '';
      if (t0 && t0.key === 'deposit-sent' && !ticked(p, 'Earnest money due')) return earnestAsk(t0, nd.days, nd.when);
      if (t0) { const label = `Closing is ${nd.days === 0 ? 'today' : nd.days === 1 ? 'tomorrow' : `in ${nd.days} days`} (${prettyDay(nd.when)}): ${nd.days === 0 ? 'first' : 'before then'}, ${what.charAt(0).toLowerCase()}${what.slice(1)}`; return { ...t0, days: nd.days, urgent: nd.days <= 1, label, text: label }; }
    }
    // A redemption end that disagrees with the law's (typed too early, or no Sale day to count from): no "No one redeemed"
    // answer until it's fixed in Key dates (fixRedemptionRows corrects it there).
    // A closing dated before the contract (or, for a short sale, before the lender's approval): a date to fix, not a closing.
    if (nd && stage === 'contract' && wayOf(d) === 'offer' && sameEvent(nd, 'Closing') && nd.when) {
      const before = p.dates.find((y) => (!y.own && /^(Offer accepted|Acceptance|Contract signed)/i.test(y.what)) && y.when && nd.when < y.when) ?? (d.kind === 'short' ? p.dates.find((y) => sameDate(y, 'Approval notice received') && y.when && nd.when < y.when) : undefined);
      if (before) {
        const n = d.name || 'this property';
        const text = `The closing date for ${n} (${prettyDay(nd.when)}) is before ${sameDate(before, 'Approval notice received') ? 'the lender’s approval' : 'the contract date'} (${prettyDay(before.when)}): check both dates with your agent or escrow and fix them in Key dates.`;
        return { key: 'date', days: 0, label: text, produces: 'the right closing date in Key dates', href: packetHref(d, 'dates'), support: [], done: false, urgent: false, text };
      }
    }
    // A won certificate-first sale with no Sale day: the redemption period can't be worked out, so ask for it first.
    if ((stage === 'closed' || (stage === 'owned' && !!beforeDeed(d)) || (stage === 'contract' && paidIn(p, d))) && certificateFirst(d) && !redeemedIn(p) && redemptionMarkWait(d, p, now) === 'no-sale') {
      const n = d.name || 'this property';
      const typedEnd = p.dates.find((x) => sameDate(x, 'Redemption period ends') && x.when)?.when;
      const text = `Enter the Sale day for ${n} in Key dates ${saleDayWhere(d, p)}: the law counts the redemption period from it${typedEnd ? `, so the end you entered (${prettyDay(typedEnd)}) can’t be checked without it` : ''}. Someone can redeem until it ends.`;
      return { key: 'date', days: 0, label: text, produces: 'the Sale day in Key dates, so the redemption period’s end can be worked out', href: packetHref(d, 'dates'), support: [], done: false, urgent: false, text };
    }
    // A challenge or recovery-suit window typed earlier than the law's end: no "ended" question until the law's end.
    if (nd && (sameDate(nd, 'Challenge window ends') || sameDate(nd, 'Recovery-suit window ends'))) {
      // (No recorded deed date to count from yet: that date comes first.)
      const dd = deedDateMissing(d, p, stage) ? stageTasks(d, 'closed', p, now).find((t) => t.key === 'deed-date') : undefined;
      if (dd) return dd;
      const w = windowMarkWait(d, p, nd.what, now);
      if (w && w !== 'no-deed' && w !== nd.when) {
        const n = d.name || 'this property';
        const text = `${n}’s ${sameDate(nd, 'Challenge window ends') ? 'challenge window' : 'recovery-suit window'} runs until ${prettyDay(w)} under the law, later than the date in Key dates (${prettyDay(nd.when)}). Fix the date in Key dates; hold off on repairs until it ends.`;
        const days = Math.round((Date.parse(`${w}T12:00:00Z`) - Date.parse(`${dayOf(d, now)}T12:00:00Z`)) / 864e5);
        return { key: 'date', days, label: text, produces: 'the window’s end in Key dates, as the law sets it', href: packetHref(d, 'dates'), support: [], done: false, urgent: false, text };
      }
    }
    if (nd && sameDate(nd, 'Redemption period ends') && certificateFirst(d) && !redeemedIn(p)) {
      const w = redemptionMarkWait(d, p, now);
      if (w && (w === 'no-sale' || w !== nd.when)) {
        const n = d.name || 'this property';
        const text = w === 'no-sale' ? `Enter the Sale day for ${n} in Key dates ${saleDayWhere(d, p)}: the redemption period is worked out from it, and someone can redeem until it ends.` : `${n}’s redemption period runs until ${prettyDay(w)} under the law for this sale, later than the date in Key dates (${prettyDay(nd.when)}): someone can still redeem until then. Fix the date in Key dates.`;
        const days = w === 'no-sale' ? 0 : Math.round((Date.parse(`${w}T12:00:00Z`) - Date.parse(`${dayOf(d, now)}T12:00:00Z`)) / 864e5);
        return { key: 'date', days, label: text, produces: 'the redemption period’s end in Key dates, as the law sets it', href: packetHref(d, 'dates'), support: [], done: false, urgent: false, text };
      }
    }
    // (A won auction not marked paid: the payment comes before any recording reminder; nothing is recorded until it's paid.)
    const recRow = !!nd && (RECORDED_ROWS.some((r) => sameDate(nd, r)) || sameDate(nd, DEED_AFTER_WAIT));
    // (Paid, but a Nevada tax sale's SID question is still open: that comes before the deed's recording, NRS 361.595(6).)
    const sidAhead = recRow && stage === 'contract' && d.state === 'NV' && d.kind === 'taxSale' && paidIn(p, d) && sidState(d) !== 'void' && sidUnasked(d);
    // (At Won, a typed window end has no recorded deed to count from yet: no window question until there is one.)
    const winEarly = !!nd && (sameDate(nd, 'Challenge window ends') || sameDate(nd, 'Recovery-suit window ends')) && windowBeforeDeed(d, p, stage);
    // (A date the reader added doesn't lead an unpaid win, a paid Nevada tax sale's open SID question, or collecting a redemption.)
    const customLead = !!nd && !officialRow(d, nd) && ((certificateFirst(d) && redeemedIn(p)) || redeemingNow(d) || (stage === 'contract' && wayOf(d) !== 'offer' && !paidIn(p, d) && sidState(d) !== 'void') || (d.state === 'NV' && d.kind === 'taxSale' && ['contract', 'closed', 'owned'].includes(stage) && paidIn(p, d) && sidState(d) !== 'void' && sidUnasked(d) && !sidAnswered(p)));
    // A redemption end worked out from the sale day (the row has no date) that has passed: did anyone redeem?
    const computedEnd = (stage === 'closed' || (stage === 'owned' && !!beforeDeed(d))) && certificateFirst(d) && !ticked(p, 'Redemption period ends') && !ticked(p, DEED_AFTER_WAIT) && !redeemedIn(p) && !p.dates.some((x) => sameDate(x, 'Redemption period ends') && x.when) ? redemptionEnd(d, p) : '';
    const dayHere = d.state === 'NV' ? nvParts(now).day : dayOf(d, now);
    // A Nevada trustee sale's challenge window, worked out (30 days after the deed was recorded) while its row is blank, that has passed.
    const winDeed = d.state === 'NV' && d.kind === 'trustee' && (stage === 'closed' || /* (a rental moved on to Owned: the same question once the worked-out end has passed; a flip's is asked by its own step) */ (stage === 'owned' && d.plan !== 'flip' && !soldOf(d))) && !deedDateMissing(d, p, stage) && !p.dates.some((x) => sameDate(x, 'Challenge window ends') && (x.when || x.resolved)) ? deedRecordedOn(p, true, now) ?? '' : '';
    const winEnd = winDeed ? (() => { const t = new Date(`${winDeed}T12:00:00`); t.setDate(t.getDate() + 30); return localDay(t); })() : '';
    // (A reader's own reminder doesn't push aside a passed redemption end or challenge window the site worked out.)
    // (At Owned, until it's sold, the stage's own step confirms that worked-out window.)
    const ownedWinDeed = d.state === 'NV' && d.kind === 'trustee' && stage === 'owned' && !soldOf(d) && !deedDateMissing(d, p, stage) && !p.dates.some((x) => sameDate(x, 'Challenge window ends') && (x.when || x.resolved)) ? deedRecordedOn(p, true, now) ?? '' : '';
    const ownedWinEnd = ownedWinDeed ? (() => { const t = new Date(`${ownedWinDeed}T12:00:00`); t.setDate(t.getDate() + 30); return localDay(t); })() : '';
    const workedPassed = !!nd && !officialRow(d, nd) && ((!!computedEnd && computedEnd < dayHere) || (!!winEnd && winEnd < dayHere) || (!!ownedWinEnd && ownedWinEnd < dayHere));
    // (A reader's own reminder due later — not today or overdue — doesn't push aside a win's or purchase's first safety step: insure it, the first week. A Nevada tax sale's SID payoff reminder isn't one of those: its 20-day deadline voids the sale.)
    const safetyFirst = !!nd && nd.days >= 1 && !officialRow(d, nd) && !(nd.own && !(nd as { notAs?: boolean }).notAs && sidNamed(nd.what) && d.state === 'NV' && d.kind === 'taxSale') && ['contract', 'closed', 'owned'].includes(stage) && stageTasks(d, stage, p, now).some((t) => !t.done && (t.key === 'ev-insurance' || t.key === 'first-week'));
    // (A deed date still to confirm comes before a reader's own reminder: the windows count from it.)
    const deedFirst = !!nd && !officialRow(d, nd) && (stage === 'closed' || stage === 'owned') && !!deedDateMissing(d, p, stage);
    // (A Nevada SID lien's Payment deadline row typed later than the law's day doesn't lead: the law's day's step does.)
    const lienLater = stage === 'contract' && !paidIn(p, d) && !!nd && sameDate(nd, 'Payment deadline') && p.dates.some((x) => (lienRowUnsure(d, p, x) || irsPayLater(d, p, x)) && x.what === nd.what && x.when === nd.when);
    // (Once the win is paid, before buying, a reader's own payment reminder stays in Key dates (its note asks whether it was that payment) but doesn't lead over the stage's steps. After buying it's an ordinary reminder, such as a contractor's bill.)
    const paidOwnPay = !!nd && !!nd.own && stage === 'contract' && paidIn(p, d) && sameDate(eventFor(d, nd.what) || '-', 'Payment deadline');
    const payFirst = lienLater || paidOwnPay || customLead || safetyFirst || workedPassed || deedFirst || (recRow && stage === 'contract' && wayOf(d) !== 'offer' && !paidIn(p, d) && sidState(d) !== 'void') || sidAhead || winEarly
      // (An unpaid Nevada tax-sale win with no dated payment row: the payment step keeps leading over a dated SID payoff row.)
      || (!!nd && stage === 'contract' && d.state === 'NV' && d.kind === 'taxSale' && wayOf(d) !== 'offer' && !paidIn(p, d) && sidState(d) !== 'void' && /* (with no Sale day there's no 20-day deadline for the payment step to name: the SID step leads and asks for it) */ !!sidDeadline(p) && sameDate(nd, 'SID certificate payoff') && !p.dates.some((y) => !y.own && !y.resolved && !!y.when && sameDate(y, 'Payment deadline')));
    // (A reader's own row named like one of the sale's dates the packet lacks: point to making it the sale's row.)
    // (A reader's own row named like one of the sale's dates: point to the sale's row. Before it's bought only (after,
    //  a "Sale day" or "Closing" is the resale), except recording, deed and window rows. A hand-typed Sale day with no
    //  sale row comes first, even before paying: the payment deadline is worked out from it.)
    const guardedEv = (ev: string) => [...RECORDED_ROWS, DEED_AFTER_WAIT, 'Challenge window ends', 'Recovery-suit window ends', 'Redemption period ends'].some((n) => sameDate(ev, n));
    const datedSite = (ev: string) => p.dates.some((x) => !x.own && sameDate(x, ev) && !!x.when);
    const inWeek = (w: string) => !!w && Math.round((Date.parse(`${w}T12:00:00Z`) - Date.parse(`${dayOf(d, now)}T12:00:00Z`)) / 864e5) <= 7;
    // (Only where a step can't work without it: a hand-typed Sale day at Won with no dated sale row (the payment
    //  deadline counts from it), a hand-typed deed date while the deed date is missing, and a reader's second SID
    //  payoff within a week of the 20-day deadline.)
    const deedMissOwn = deedDateMissing(d as Deal, p, stage);
    // (A reader's SID reminder that repeats the sale's own payoff row, same payee and day: the sale's step covers it.)
    const sidDup = (x: PacketData['dates'][number]) => handledCopy(p, x) || (() => { const k = sidSiteFor(p, x); return k >= 0 && (sidSamePayee(x, p.dates[k]) || !sidPayee(x)) && p.dates[k].when === x.when; })();
    // (A win's dated payment due today or tomorrow, or overdue, and not paid: its step leads, not a hand-typed Sale day.
    //  Not a Clark or Washoe tax sale: the county's payment hour counts from the Sale day, so moving it there comes first.)
    const payDueSoon = stage === 'contract' && !paidIn(p, d) && !(d.state === 'NV' && d.kind === 'taxSale' && (d.county === 'Clark' || d.county === 'Washoe') && !treasurerGave(p)) && p.dates.some((y) => !y.own && sameDate(y, 'Payment deadline') && !!y.when && !y.resolved && inWeek(y.when) && Math.round((Date.parse(`${y.when}T12:00:00Z`) - Date.parse(`${dayOf(d, now)}T12:00:00Z`)) / 864e5) <= 1);
    const ownLead = p.dates.find((x) => {
      if (!x.own || x.notAs) return false;
      const ev = eventFor(d, x.what);
      if (!ev) return false;
      if (sameDate(ev, 'Sale day')) return wayOf(d) !== 'offer' && !datedSite('Sale day') && !!x.when && (stage === 'contract' ? !payDueSoon : ['closed', 'owned'].includes(stage) && !soldOf(d) && (certificateFirst(d) || (d.state === 'NV' && d.kind === 'taxSale')));
      if (deedMissOwn && DEED_ROWS[deedMissOwn].some((r) => sameDate(ev, r))) return !!x.when && !datedSite(ev);
      // (A reader's SID payoff reminder, never while the SID question is open or answered "none" or void: it leads when
      //  its date is after the 20-day deadline; when no sale row can hold it (a payee no sale row names) and it's due
      //  within a week or overdue; or when the deadline is within a week and no sale SID row is dated.)
      if (sameDate(ev, 'SID certificate payoff')) { const dl = sidDeadline(p); if (!(d.state === 'NV' && d.kind === 'taxSale') || x.resolved || (!x.when && !(sidPayee(x) && sidSiteFor(p, x) < 0 && !!dl && inWeek(dl))) || !dl || sidDup(x) || (stage === 'contract' && !paidIn(p, d)) || (sidUnasked(d) && !sidAnswered(p) && (!sidPayee(x) || !p.dates.some((y) => !y.own && sameDate(y, 'SID certificate payoff') && (!!y.when || !!y.resolved)))) || p.dates.some((y) => sameDate(y, NO_SID_ROW) || sameDate(y, SID_VOID_ROW)) || (dl < dayOf(d, now) && p.dates.some((y) => !y.own && !y.resolved && !!y.when && sameDate(y, 'SID certificate payoff'))) || siteSidSoon(p, dayOf(d, now))) return false; return !x.when || x.when > dl || (sidSiteFor(p, x) < 0 && inWeek(x.when)) || (inWeek(dl) && !p.dates.some((y) => !y.own && !y.resolved && !!y.when && sameDate(y, 'SID certificate payoff'))); }
      return false;
    });
    const ownNd = ownLead ?? (nd && nd.own && !(d.state === 'NV' && d.kind === 'taxSale' && sidNamed(nd.what)) && !nd.resolved && !payFirst && !bidPrep && nd.days <= 7 ? nd : undefined);
    const ownEv = ownNd ? eventFor(d, ownNd.what) : '';
    if (ownNd && ownEv && !(sameDate(ownEv, 'Payment deadline') && paidIn(p, d)) && (sameDate(ownEv, 'SID certificate payoff') ? !sidDup(ownNd) : !datedSite(ownEv) && (!['closed', 'owned'].includes(stage) || guardedEv(ownEv) || sameDate(ownEv, 'Sale day')))) {
      const siteRow = sameDate(ownEv, 'SID certificate payoff') ? undefined : p.dates.find((x) => !x.own && sameDate(x, ownEv));
      const n = d.name || 'this property';
      // (A Clark or Washoe tax win not yet paid: the county's payment hour counts from this sale date, so say it now.)
      const payNote = stage === 'contract' && d.state === 'NV' && d.kind === 'taxSale' && (d.county === 'Clark' || d.county === 'Washoe') && sameDate(ownEv, 'Sale day') && !!ownNd.when && !paidIn(p, d) && !treasurerGave(p) ? (() => { const t = new Date(`${ownNd.when}T12:00:00`); if (d.county === 'Washoe') t.setDate(t.getDate() + 1); const due = washoeOpenDay(d, t.toLocaleDateString('en-CA')); const late = due < nvParts(now).day || (due === nvParts(now).day && nvParts(now).hour >= (d.county === 'Clark' ? 13 : 17)); const today = due === nvParts(now).day; const mins = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).replace(/\D/g, '')); return d.county === 'Clark' && today && mins >= 1300 && mins < 1700 ? `. A parcel won this morning was due by 1:00 p.m. Nevada time today, ${prettyDay(due)}; one won in the 2:00 p.m. re-auction ${mins >= 1630 ? 'was' : 'is'} due by 4:30 p.m. (the Treasurer’s notice sets the exact times). If the Treasurer gave you a later date in writing, that date applies. Press that button first so the step shows the exact deadline` : `. Your payment ${late ? 'was' : 'is'} due by ${d.county === 'Clark' ? '1:00 p.m.' : '5:00 p.m.'} Nevada time${today ? ' today,' : ' on'} ${prettyDay(due)}, under ${d.county} County’s terms${d.county === 'Washoe' && closedDay((() => { const u = new Date(`${ownNd.when}T12:00:00`); u.setDate(u.getDate() + 1); return localDay(u); })()) ? ' (the first day after the sale the Treasurer’s office is likely open*)' : ''}${d.county === 'Clark' ? ' (4:30 p.m. for a parcel re-auctioned at 2:00 p.m.; the Treasurer’s notice sets the exact times)' : ''}. If the Treasurer gave you a later date in writing, that date applies. Press that button first so the step shows the exact deadline`; })() : stage === 'contract' && (wayOf(d) === 'auction' || wayOf(d) === 'lien') && sameDate(ownEv, 'Sale day') && !paidIn(p, d) && !!ownNd.when ? (() => {
        // (Each kind of sale's payment rule, and, once the sale day has passed, what an unpaid winner risks.)
        // (An SID lien's payment day from this sale date: the day after, in Clark the next day the Treasurer's office is open, by 10 a.m.)
        const lienDue = d.kind === 'lien' ? washoeOpenDay(d, nvLienDue(d, { ...p, dates: [{ when: ownNd.when, what: 'Sale day', who: '', resolved: true }] })) : '';
        const lienShift = d.kind === 'lien' && !!lienDue && lienDue !== nvLienDue(d, { ...p, dates: [{ when: ownNd.when, what: 'Sale day', who: '', resolved: true }] });
        const lienDueToday = !!lienDue && lienDue === dayOf(d, now);
        // (A dated, open payment row the reader typed on the sale's row: its date is the deadline.)
        const ownPayRow = d.kind === 'lien' || p.dates.some((y) => !y.own && !y.resolved && !!y.when && sameDate(y, 'Payment deadline')) ? undefined : p.dates.find((y) => !!y.own && !y.resolved && !!y.when && sameDate(eventFor(d, y.what) || '-', 'Payment deadline'));
        // (An SID lien's row dated later than the law's day isn't counted: the law's day and its warning stay.)
        const lienLate = d.kind === 'lien' && !!lienDue ? p.dates.find((y) => !y.own && !y.resolved && !!y.when && sameDate(y, 'Payment deadline') && y.when > lienDue) : undefined;
        const irsLateRow = d.kind === 'irs' ? p.dates.find((y) => irsPayLater(d, { ...p, dates: [...p.dates, { when: ownNd.when, what: 'Sale day', who: '', resolved: true }] }, y)) : undefined;
        const sitePay = p.dates.find((y) => !y.own && !y.resolved && !!y.when && sameDate(y, 'Payment deadline') && y !== lienLate && y !== irsLateRow)?.when ?? '';
        // (The reader's own payment date counts only if the seller gave it in writing: the kind's rule and warning stay.)
        const payRow = sitePay;
        const past = payRow ? (payRow < dayOf(d, now) || (d.kind === 'lien' && payRow === dayOf(d, now) && nvParts(now).hour >= 10)) : d.kind === 'lien' ? !!lienDue && (lienDue < dayOf(d, now) || (lienDueToday && nvParts(now).hour >= 10)) : irsLateRow ? plusMonth(ownNd.when) < dayOf(d, now) : ownNd.when < dayOf(d, now);
        const ownSays = ownPayRow ? (irsPastMonth(d, ownNd.when, ownPayRow.when) ? `Your own reminder “${ownPayRow.what}” says ${prettyDay(ownPayRow.when)}, more than 1 month after the sale. An IRS sale can defer part of the price for no more than 1 month after the sale (26 U.S.C. 6335(e)), that’s ${prettyDay(plusMonth(ownNd.when))}, so check that date with the IRS sale officer named in the notice. ` : `Your own reminder “${ownPayRow.what}” says ${ownPayRow.when === dayOf(d, now) ? 'today' : prettyDay(ownPayRow.when)}: count on it only if ${sellerShort(d.kind, d.state)} gave you that date in writing*. If not: `) : '';
        const lateSays = irsLateRow ? `. Its Payment deadline row says ${prettyDay(irsLateRow.when)}, more than 1 month after the sale: an IRS sale can defer part of the price for no more than 1 month (26 U.S.C. 6335(e)), that’s ${prettyDay(plusMonth(ownNd.when))}` : lienLate ? `. Your Payment deadline row says ${prettyDay(lienLate.when)}, later than that: count on it only if the notice of sale, or the treasurer that held the sale in writing, sets that later time*` : '';
        const how = payRow ? `Its Payment deadline row in Key dates says ${payRow === dayOf(d, now) ? 'today' : prettyDay(payRow)}${d.kind === 'lien' ? ': pay before 10:00 a.m. Nevada time that day (NRS 271.560), unless the notice sets other times*' : ''}` : ownSays + (d.kind === 'trustee' ? 'Payment is usually due at the sale, as the trustee’s notice says*' : d.kind === 'hoa' ? 'Payment is usually due at the sale, as the notice of sale says*' : d.kind === 'court' ? 'Pay as the sheriff’s notice of sale requires*' : d.kind === 'irs' ? 'Pay as the IRS notice of sale states (26 U.S.C. 6335)' : d.kind === 'lien' ? (lienDueToday ? `Payment ${nvParts(now).hour >= 10 ? 'was' : 'is'} due before 10:00 a.m. Nevada time today${lienShift ? ', the first day after the sale the Treasurer’s office is likely open* (NRS 271.560 sets the day after the sale, a weekend day or holiday this time)' : ' (NRS 271.560)'}, unless the notice sets other times*` : lienDue ? `${lienDue < dayOf(d, now) ? 'Payment was due' : 'Pay'} before 10:00 a.m. Nevada time on ${prettyDay(lienDue)}, ${d.county === 'Clark' ? 'the next day the Treasurer’s office is open after the sale' : lienShift ? 'the first day after the sale the Treasurer’s office is likely open*' : 'the day after the sale'} (NRS 271.560), unless the notice sets other times*` : 'Pay before 10:00 a.m. Nevada time the day after the sale (NRS 271.560), unless the notice sets other times*') : 'Pay as the Treasurer’s notice or the online auction’s terms of sale require*') + lateSays;
        const risk = past ? (d.kind === 'trustee' || d.kind === 'hoa' ? ` Did you pay? ${payRow ? `Payment was due ${prettyDay(payRow)}` : `The sale was on ${prettyDay(ownNd.when)}`}. If you haven’t paid, contact ${d.kind === 'trustee' ? 'the trustee' : sellerShort(d.kind, d.state)} and an attorney today${d.kind === 'trustee' ? ': a winner who doesn’t pay can be held liable for the loss (NRS 107.083)' : ''}.` : ` ${payRow ? `That deadline passed (${prettyDay(payRow)})` : irsLateRow ? `The 1-month limit passed (${prettyDay(plusMonth(ownNd.when))})` : `The sale was on ${prettyDay(ownNd.when)}`}: if you haven’t paid, contact ${sellerShort(d.kind, d.state)}${d.kind === 'court' ? ' and an attorney' : ''} today${d.kind === 'court' ? '; a winner who doesn’t pay can be held liable for the loss (NRS 21.160)' : ''}.`) : '';
        return `. ${d.kind === 'lien' ? 'Your certificate isn’t marked paid yet' : 'Your winning bid isn’t marked paid yet'}. ${how}.${risk} Press that button first so the site’s payment step takes over`;
      })() : '';
      return task({ key: 'date', days: 'days' in ownNd ? (ownNd as { days: number }).days : 0, label: `${sameDate(ownEv, 'SID certificate payoff') && sidDeadline(p) ? `“${ownNd.what}” for ${n} is your own reminder. ${sidDeadline(p) < nvParts(now).day ? `The 20-day SID payoff deadline was ${prettyDay(sidDeadline(p))}: if this payoff wasn’t made by then, the sale may be void (NRS 361.595(6)); ask the Treasurer in writing today whether the sale stands*.${sidClosedNote(d, p, now, sidPayee(ownNd as PacketData['dates'][number])) ? `${sidClosedNote(d, p, now, sidPayee(ownNd as PacketData['dates'][number]))} ` : ' '}` : `The 20-day SID payoff deadline is ${prettyDay(sidDeadline(p))}${ownNd.when && ownNd.when > sidDeadline(p) ? `, before your date (${prettyDay(ownNd.when)})` : ''}; a payoff missed by then voids the sale (NRS 361.595(6)).${sidClosedNote(d, p, now, sidPayee(ownNd as PacketData['dates'][number])) ? `${sidClosedNote(d, p, now, sidPayee(ownNd as PacketData['dates'][number]))} ` : ' '}`}${(() => { const k = sidSiteFor(p, ownNd); const s0 = k >= 0 ? p.dates[k] : undefined; return s0 && s0.when && s0.when !== ownNd.when && !(!sidPayee(s0) && !!sidPayee(ownNd as PacketData['dates'][number])) ? (ownNd.when && sidDeadline(p) && ownNd.when > sidDeadline(p) ? (sidDeadline(p) >= nvParts(now).day ? `In Key dates, the sale’s SID payoff row${s0.who.trim() ? ` for ${s0.who.trim()}` : ''} says ${prettyDay(s0.when)}. Your date is after the deadline: pay by ${prettyDay(sidDeadline(p))}, or the sale is void (NRS 361.595(6)), and remove your reminder if it’s for this same payoff` : `In Key dates, the sale’s SID payoff row${s0.who.trim() ? ` for ${s0.who.trim()}` : ''} says ${prettyDay(s0.when)}. If the payoff was made on your later date instead, it came after the deadline: ask the Treasurer in writing whether the sale stands*`) : `In Key dates, the sale’s SID payoff row${s0.who.trim() ? ` for ${s0.who.trim()}` : ''} says ${prettyDay(s0.when)}: if your date is right, change the date on that row, then remove your reminder`) : `In Key dates, press “${s0 ? 'Move this date to the sale’s SID certificate payoff row' : 'Make this the sale’s SID certificate payoff row'}” so the site’s steps track this payment`; })()}` : siteRow ? `“${ownNd.what}” for ${n} is your own reminder: the sale’s own “${siteRow.what}” row is in Key dates${siteRow.when ? ` (${prettyDay(siteRow.when)})` : ''}; press “Move this date to the sale’s ${ownEv.replace(/\s*\([^)]*\)$/, '')} row” on your reminder` : `“${ownNd.what}” for ${n} is your own reminder: in Key dates, press “Make this the sale’s ${ownEv.replace(/\s*\([^)]*\)$/, '')} row” so the site’s steps use its date`}${payNote}`, produces: sameDate(ownEv, 'SID certificate payoff') ? 'the payoff on its own row in Key dates, which the steps track' : `the sale’s “${ownEv}” row, which the steps use`, href: packetHref(d, 'dates'), support: [], done: false });
    }
    // (An unpaid Nevada tax-sale win with a dated payment row, while the SID 20 days still run: the payment step leads the
    //  SID payoff row, in every county, and its SID sentence names the payoff. After the 20 days the SID step leads, with its answers.)
    if (payOverSid && payOverSidDays > 7 && !payFirst && !bidPrep) { const payStep = stageTasks(d, stage, p, now).find((t) => t.key === 'ev-terms' && !t.done); if (payStep) return payStep; }
    // (Under contract on an offer: while the inspection period is open and the inspection isn't marked done, booking it is
    //  the worded step, linked to its roadmap task. It leads in place of its own bare countdown and of a countdown to the
    //  seller's disclosure form (a form the seller owes) when the inspection end is the sale's next open date after that
    //  form; any other date that comes first still leads.)
    const inspectLead = inspectStep(d, p, now, stage);
    const inspectOn = inspectLead ? inspectRow(d, p, now)?.when ?? '' : '';
    if (inspectLead && nd && !bidPrep && !payFirst && !nd.own && nd.days <= 7 && ((sameEvent(nd, 'Inspection period ends') && nd.days >= 0) || (sameDate(nd, 'Seller’s disclosure form due') && nd.days >= 1 && !remP.dates.some((x) => !x.own && !x.resolved && !!x.when && x.when < inspectOn && !sameDate(x, 'Seller’s disclosure form due'))))) return sameEvent(nd, 'Inspection period ends') ? inspectLead : withTail(inspectLead, ` Also coming: ${nd.what.replace(/\s*\([^)]*\)\s*$/, '')}, ${prettyDay(nd.when)}.`);
    if (nd && !bidPrep && !payFirst && (nd.days <= 7 || (stage === 'contract' && sameDate(nd, 'SID certificate payoff')) || /* (X1i; X1j) */ !!cancelLeadRow(d, p, now, stage))) {
      // (X1f, CLX5-3: California's TDS row on the day it's received gives its cancel deadline that day, with its answers.)
      const tdsRow = d.state === 'CA' && wayOf(d) === 'offer' && !nd.own && sameDate(nd, CA_TDS_ROW);
      const ended = nd.days < 0 ? windowEnded(nd, -nd.days, d.kind, d.state, /* (X1g, CLX6-1) */ !certificateFirst(d)) : nd.days === 0 && tdsRow ? windowEnded(nd, 0, d.kind, d.state) : null;
      const late90Ahead = ended && d.state === 'NV' && d.kind === 'trustee' && sameDate(nd, 'Challenge window ends') ? challenge90Ahead(p, now) : '';
      const deedTick = stage === 'closed' && certificateFirst(d) && sameDate(nd, DEED_AFTER_WAIT) && handled(p, 'Redemption period ends', now, d) ? { label: 'I have the deed, and it’s recorded: mark it handled', row: nd.what, who: deedWho(d) } : undefined;
      // (The sale's SID payoff row ticked for a day still to come, and no open row for it: “I paid” re-dates that row to today, and “No SID affidavit” removes it.)
      const sidAheadRow = sameDate(nd, 'SID certificate payoff') && d.state === 'NV' && d.kind === 'taxSale' && !sidOwnOn(p, nd) ? p.dates.find((x) => !x.own && !!x.resolved && !!x.when && x.when > dayOf(d, now) && sameDate(x, 'SID certificate payoff') && (x.who ?? '') === (nd.who ?? '')) : undefined;
      const paidTick = early && sameDate(nd, SEALED_ROW) ? { label: nd.days < 0 ? 'I sent my sealed bid and payment in time: mark it sent' : 'I sent my sealed bid and payment: mark it sent', row: nd.what, who: 'You', ...(nd.when ? { setWhen: nd.when } : {}) } : stage === 'contract' && sameDate(nd, 'Payment deadline') ? { label: sidBeforePay(d, p, now) || sidRowNote(d, p, now) ? 'I paid the winning bid: mark it handled' : 'I paid: mark it handled', row: nd.what } : stage === 'contract' && (sameEvent(nd, 'Earnest money due') || sameEvent(nd, 'Option fee')) ? { label: 'I sent it: mark it handled', row: nd.what, ...(sameEvent(nd, 'Earnest money due') ? { step: 'deposit' } : {}) } : sameDate(nd, 'SID certificate payoff') ? (sidDeadline(p) && sidDeadline(p) < nvParts(now).day && d.state === 'NV' && d.kind === 'taxSale' ? { label: `I paid the SID payoff${sidPayee(nd as PacketData['dates'][number]) ? ` to ${sidPayee(nd as PacketData['dates'][number])}` : ''} by ${prettyDay(sidDeadline(p))}: mark it handled`, row: nd.what, asIs: true, at: sidOwnOn(p, nd) || nd.when, ownRow: !!nd.own, ...(sidOwnOn(p, nd) > sidDeadline(p) ? { setWhen: sidDeadline(p) } : {}) } : { label: d.state === 'NV' && d.kind === 'taxSale' ? `I paid the SID payoff${sidTickPayee(p, nd.what)}: mark it handled` : 'I paid it: mark it handled', row: nd.what, ...(sidOwnOn(p, nd) > nvParts(now).day ? { setWhen: nvParts(now).day } : {}), ...(sidAheadRow ? { ahead: { what: sidAheadRow.what, when: sidAheadRow.when, who: sidAheadRow.who ?? '' } } : {}) }) : undefined;
      const sidUnpaid = sameDate(nd, 'SID certificate payoff') && d.state === 'NV' && d.kind === 'taxSale' && sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? { label: `I didn’t pay it by ${prettyDay(sidDeadline(p))}: the sale is void`, row: { when: nvParts(now).day, what: VOID_UNPAID, who: 'You', resolved: true } } : undefined;
      const approvalMissedRow = stage === 'contract' && d.kind === 'short' && sameDate(nd, 'Lienholder approval deadline');
      // A passed row with no other answer: mark it handled from here (registration, inspections, a contract date).
      // (Never a stage's own event: the sale, a closing, a recording or the deed. Those have their own answers.)
      const ownEvent = ['Sale day', 'Closing', 'Offer accepted', 'Acceptance', 'Contract signed', 'Payment deadline', 'Earnest money due', 'Option fee', 'Approval notice received', DEED_AFTER_WAIT].some((n) => sameEvent(nd, n)) || sameDate(nd, 'Payment deadline') || RECORDED_ROWS.some((r) => sameDate(nd, r)) || ['Redemption period ends', 'Redemption money collected'].some((n) => sameDate(nd, n));
      const passedTick = nd.days < 0 && !approvalMissedRow && !ownEvent && !sameDate(nd, 'SID certificate payoff') && !windowEnded(nd, -nd.days, d.kind, d.state) ? { label: registrationRow(nd) ? 'I registered (or none was needed): mark it handled' : sameEvent(nd, 'Inspection period ends') ? 'I inspected and I’m going ahead: mark it handled' : stage === 'contract' && wayOf(d) === 'offer' && sameDate(nd, 'Feasibility') ? 'I finished my reviews and I’m going ahead: mark it handled' : stage === 'contract' && wayOf(d) === 'offer' && (sameEvent(nd, 'Appraisal deadline') || sameEvent(nd, 'Appraisal addendum deadline') || sameEvent(nd, 'Loan approval deadline')) ? 'It was resolved: mark it handled' : 'Done (or it no longer applies): mark it handled', row: nd.what, ...(nd.own && !nd.as ? { asIs: true } : {}), at: nd.when, ownRow: !!nd.own, ...(stage === 'contract' && wayOf(d) === 'offer' && (sameEvent(nd, 'Inspection period ends') || (d.plan === 'commercial' && sameDate(nd, 'Feasibility'))) && !nd.own ? { step: 'inspect' } : {}) } : undefined;
      const sidNone = sameDate(nd, 'SID certificate payoff') ? { label: sidPayee(nd as PacketData['dates'][number]) ? `No SID affidavit for the payoff to ${sidPayee(nd as PacketData['dates'][number])} after all: remove that row` : sidOtherBlank0(p, nd, now) && (sidOwnOn(p, nd) || sidAheadRow?.when || nd.when) ? `No SID affidavit for the ${prettyDay(sidOwnOn(p, nd) || sidAheadRow?.when || nd.when)} payoff after all: remove that row` : 'No SID affidavit after all: remove the payoff row', ...((sidOwnOn(p, nd) || sidAheadRow?.when || nd.when) ? { removeWhen: sidOwnOn(p, nd) || sidAheadRow?.when || nd.when } : {}), ...(sidAheadRow ? { aheadToo: true } : {}), removeRow: nd.what, removeWho: nd.who ?? '', /* (no affidavit for one payee says nothing about another payoff still in Key dates) */ ...(sidPayee(nd as PacketData['dates'][number]) && p.dates.some((z) => (sameDate(z, 'SID certificate payoff') || (!!z.own && sameDate(eventFor(d, z.what) || '-', 'SID certificate payoff'))) && !z.notAs && !(z.what === nd.what && (z.who ?? '') === (nd.who ?? '')) && !(sidPayee(z) && sidSamePayee(z, nd as PacketData['dates'][number])) && !handledCopy(p, z)) ? {} : { addRow: { when: nvParts(now).day, what: NO_SID_ROW, who: 'The county treasurer', resolved: true } }) } : undefined;
      const sidLate = nd.days < 0 && sameDate(nd, 'SID certificate payoff') && d.state === 'NV' && stage === 'contract';
      const sidAfterDeed = sameDate(nd, 'SID certificate payoff') && d.state === 'NV' && (stage === 'closed' || stage === 'owned');
      if (ended && d.state === 'NV' && d.kind === 'trustee' && sameDate(nd, 'Challenge window ends')) {
        const c = challengeEnded(p, now, ended.then, ended.tick);
        ended.then = c.then; ended.tick = c.tick;
      } else if (ended && !late90Ahead) ended.then = ended.then.replace('If it does, move the end date; if not, mark it handled', 'If none was filed, mark it handled');
      const sidRow = sameDate(nd, 'SID certificate payoff') ? sidOwnOn(p, nd) : '';
      const sidAlso = sameDate(nd, 'SID certificate payoff') && d.state === 'NV' && d.kind === 'taxSale' ? sidOtherBlank(p, nd, now) : '';
      // (The sale's row ticked with a date still to come: not paid yet.)
      const sidAhead2 = sameDate(nd, 'SID certificate payoff') && d.state === 'NV' && d.kind === 'taxSale' ? p.dates.find((x) => !x.own && !!x.resolved && !!x.when && x.when > dayOf(d, now) && sameDate(x, 'SID certificate payoff') && (x.who ?? '') === (nd.who ?? '')) : undefined;
      const sidAheadNote = sidAhead2 && sidDeadline(p) ? ` It’s marked paid on ${prettyDay(sidAhead2.when)}, a day still to come: pay it by ${prettyDay(sidDeadline(p))}, 20 days after the sale, or the sale is void (NRS 361.595(6)), then mark it with the day you paid.` : '';
      const sidNote = sidRow && sidRow > nd.when ? ` The deadline is ${prettyDay(nd.when)}, 20 days after the sale; your date, ${prettyDay(sidRow)}, is later. If it isn’t paid by then, the sale is void (NRS 361.595(6)).` : sidRow && sidRow < nd.when ? ` The deadline is ${prettyDay(nd.when)}, 20 days after the sale (your planned date, ${prettyDay(sidRow)}, ${sidRow < nvParts(now).day ? 'has passed' : sidRow === nvParts(now).day ? 'is today' : 'is earlier'}). If it isn’t paid by then, the sale is void (NRS 361.595(6)).` : sidRow && d.state === 'NV' && d.kind === 'taxSale' && nd.days >= 0 ? (sidDeadline(p) ? ` Pay it to the city, town or county that filed the affidavit by ${prettyDay(nd.when)}, 20 days after the sale, or the sale is void (NRS 361.595(6)).` : /* (no Sale day: the row's date is only the reader's own) */ ` ${prettyDay(nd.when)} is the date entered on its row. The law’s deadline is 20 days after the sale, and if it isn’t paid by then, the sale is void (NRS 361.595(6)): enter the Sale day in Key dates to see that deadline.`) : '';
      // (The winning bid not yet paid: say its deadline here too, since this step leads.)
      const bidOpen = sidRow && d.state === 'NV' && d.kind === 'taxSale' && stage === 'contract' && !paidIn(p, d) ? p.dates.find((x) => sameDate(x, 'Payment deadline') && !!x.when && !x.resolved)?.when ?? '' : '';
      const countyBid = bidOpen && (d.county === 'Clark' || d.county === 'Washoe') && !treasurerGave(p) ? (() => { const sale = p.dates.find((x) => sameDate(x, 'Sale day') && !!x.when)?.when ?? ''; if (!sale) return ''; const t = new Date(`${sale}T12:00:00`); if (d.county === 'Washoe') t.setDate(t.getDate() + 1); const due = t.toLocaleDateString('en-CA'); return due < bidOpen ? (d.county === 'Clark' ? `by 1:00 p.m. Nevada time on the sale day, ${prettyDay(due)} (Clark County’s terms; 4:30 p.m. for a parcel re-auctioned at 2:00 p.m.; the Treasurer’s notice sets the exact times)` : `by 5:00 p.m. Nevada time the day after the sale, ${prettyDay(due)} (Washoe County’s terms)`) : ''; })() : '';
      const bidNote = bidOpen ? (countyBid ? ` Your winning bid isn’t marked paid: it was due ${countyBid}, unless the Treasurer gave you a later date in writing. Mark it paid once you have.` : ` Your winning bid is still due by ${prettyDay(bidOpen)}: mark it paid once you have.`) : '';
      const inspectionEnded = nd.days < 0 && stage === 'contract' && sameEvent(nd, 'Inspection period ends');
      // (An appraisal or loan deadline that has passed: resolved, or cancelled in writing in time, as the contract allows.)
      const contingencyEnded = nd.days < 0 && stage === 'contract' && wayOf(d) === 'offer' && (sameEvent(nd, 'Appraisal deadline') || sameEvent(nd, 'Appraisal addendum deadline') || sameEvent(nd, 'Loan approval deadline'));
      const approvalMissed = nd.days < 0 && stage === 'contract' && d.kind === 'short' && sameDate(nd, 'Lienholder approval deadline') && !p.dates.some((x) => sameDate(x, 'Approval notice received') && x.when && x.when <= dayOf(d, now));
      const inspectionNow = stage === 'contract' && wayOf(d) === 'offer' && sameEvent(nd, 'Inspection period ends');
      // (A commercial contract's feasibility period is its inspection period: the same two answers, and “ended”, not “overdue”.)
      const feasNow = stage === 'contract' && wayOf(d) === 'offer' && sameDate(nd, 'Feasibility');
      // (An appraisal or loan approval deadline on its own day: the question, with its answers, not a bare “Today”.)
      const contingencyToday = nd.days === 0 && stage === 'contract' && wayOf(d) === 'offer' && (sameEvent(nd, 'Appraisal deadline') || sameEvent(nd, 'Appraisal addendum deadline') || sameEvent(nd, 'Loan approval deadline'));
      // (A short sale's approval notice dated after the addendum's deadline: the deadline row stays open, so say why and give it an answer.)
      const approvalOn = stage === 'contract' && d.kind === 'short' && sameDate(nd, 'Lienholder approval deadline') ? p.dates.filter((x) => sameDate(x, 'Approval notice received') && !!x.when && x.when <= dayOf(d, now)).map((x) => x.when).sort()[0] ?? '' : '';
      const approvalLate = nd.days < 0 && !!approvalOn && approvalOn > nd.when;
      // (An unticked “no SID affidavit” row: nothing is due on its date; it's ticked again or removed.)
      const noSidUnticked = !nd.own && d.state === 'NV' && d.kind === 'taxSale' && sameDate(nd, NO_SID_ROW);
      // (A Nevada SID lien certificate's last day: what to do before it, from the date's own guide.)
      const lienExpires = nd.days >= 0 && wayOf(d) === 'lien' && d.state === 'NV' && (stage === 'closed' || stage === 'owned') && !nd.own && sameDate(nd, 'Certificate expires');
      const deedAny = (stage === 'contract' || stage === 'closed' || stage === 'owned') && certificateFirst(d) && sameDate(nd, DEED_AFTER_WAIT) && !handled(p, 'Redemption period ends', now, d) && !redeemedIn(p);
      // (A deed date typed before the redemption ends, past or future: check the date, don't ask yet.)
      const deedEarly = deedAny && !!earlyDeedEnd(d, p, now, nd.when);
      const deedAsk = deedAny && !deedEarly && nd.days < 0;
      const deedRow = deedEarly || deedAsk;
      const rEnd = deedRow ? (deedEarly ? earlyDeedEnd(d, p, now, nd.when) : redemptionEnd(d, p)) : '';
      // (calows19, T27-F1: a "debt paid" pick's 3-month end passed, the 1-year end not: the pick window's answers.)
      const deedPw = deedAsk ? caPickWindow(d) : undefined;
      const deedAskTick = deedAsk ? { label: deedPw ? caThreeTick(deedPw) : 'No one redeemed: mark it handled', row: 'Redemption period ends', who: redeemAsk(d), ...(caCourtAsking(d) || deedPw ? { noDate: true } : rEnd ? { when: rEnd } : {}) } : undefined;
      // (calows16, T24-F2: a sold California court deal's redemption step, question never answered and no certificate of sale marked: the no-redemption answer gets its own button.)
      const caSoldNone = caCourtAsking(d) && !caCourtCertIn(d) && (deedAsk || (nd.days < 0 && sameDate(nd, 'Redemption period ends')));
      const recordingPast = !deedRow && nd.days < 0 && (RECORDED_ROWS.some((r) => sameDate(nd, r)) || sameDate(nd, DEED_AFTER_WAIT));
      const inHand = sameDate(nd, 'Certificate of sale received') || sameDate(nd, DEED_AFTER_WAIT);
      const isDeed = sameDate(nd, DEED_AFTER_WAIT);
      const whenWord = isDeed ? 'when it will be delivered' : inHand ? 'when you’ll get it' : 'when it will be recorded';
      const askWho = nd.who && !/^(me|you)\b/i.test(nd.who.trim()) ? `ask ${/^the /i.test(nd.who.trim()) ? nd.who.trim().replace(/^The /, 'the ') : `your contact (${nd.who.trim()})`} ${whenWord}` : `check ${whenWord}`;
      // (The typed recording date's own button, as the step names it: the same one `own` below gives the step.)
      const recTyped = recordingPast && !inHand && stage === 'contract' && RECORDED_ROWS.some((r) => sameEvent(nd, r));
      const recBtn = recTyped ? stageTasks(d, stage, p, now).find((t) => t.advance)?.advance?.label ?? '' : '';
      const clarkDay = nd.days === 0 && sameDate(nd, 'Payment deadline') ? clarkPayDay(d, now) : '';
      // (A Nevada payment deadline or sale day counts in Nevada's day: say so, as Key dates does.)
      const nvCounted = d.state === 'NV' && !!nd.when && (sameDate(nd, 'Payment deadline') || sameEvent(nd, 'Sale day'));
      const nvWonPay = d.state === 'NV' && wayOf(d) === 'auction' && stage === 'contract' && sameDate(nd, 'Payment deadline') && !paidAtWin(d);
      // (X1b, TX1-F1: outside Nevada, a won sale's dated payment deadline that has passed unpaid asks "Did you pay…?" too, in
      //  the state's own words (xs1, E4), with the "I didn't pay in time" answer, as Nevada's does; an Arizona tax lien as well.)
      const wonPayLate = d.state !== 'NV' && (wayOf(d) === 'auction' || (wayOf(d) === 'lien' && d.state === 'AZ')) && stage === 'contract' && sameDate(nd, 'Payment deadline') && nd.days < 0 && !paidAtWin(d);
      const nvSaleToday = d.state === 'NV' && wayOf(d) === 'auction' && (stage === 'researching' || stage === 'offer') && !sealedBid(d) && sameEvent(nd, 'Sale day') && nd.days === 0;
      // (A California court sale settled as no redemption gets a deed of sale (CCP 701.660): its certificate row, still ahead, is named for the deed, as the passed date's text does.)
      const caDeedSoon = nd.days >= 0 && d.state === 'CA' && d.kind === 'court' && sameDate(nd, 'Certificate of sale recorded') && !caRedemption(d);
      // (X1c, CLX3-2: an Arizona or Utah court sale's saved "Redemption period ends" row on the law's end tells the same story as
      //  the end worked out: it may still run through the day a closed last day moves to, then "ended … to be safe*".)
      const savedEnd = !!ended && sameDate(nd, 'Redemption period ends') && courtRedemption(d) && certificateFirst(d);
      const savedAz = savedEnd ? azutAskLead(d, p, dayHere, d.name || 'this property', ended!.then) || ((sf) => (sf ? `The redemption period ${caHoaPastWords(sf, nd.when, dayHere)}: ${ended!.then}.` : ''))(caHoaPastSafe(d, p, dayHere)) : '';
      const savedWait = savedEnd && !!azutDayNote(d, p, dayHere);
      // (X1e, TX4-F5: California's HOA and court sales the same way: a saved row on the law's end tells the computed end's story.)
      // (X1e, CLX4-1: California's TDS row is the day it was received: the cancel right's end worked out from it.)
      const tdsMiss = wayOf(d) === 'offer' && !nd.own && !nd.resolved && ((d.state === 'CA' && sameDate(nd, CA_TDS_MISSING)) || (d.state === 'AZ' && sameDate(nd, AZ_LAND_MISSING_ROW)));
      // (X1h, TX7-F5, CX7-F1: Arizona's cancel-by row while its day hasn't passed: the decision, its day and its answers;
      //  CLX7-4: the affidavit's due row, before and after its day, offers "It came today" too.)
      // (X1i, CLX8-1, TX8-F3: after closing too, worded for the deal's stage: no "mark the deal passed" once it's closed.)
      const azWay = d.state === 'AZ' && wayOf(d) === 'offer' && ['contract', 'closed', 'owned'].includes(stage) && !nd.own && !nd.resolved && sameDate(nd, AZ_LAND_CAME_ROW) ? azCancelWay(d, p, now, stage) : undefined;
      const azCameT = azWay && nd.days >= 0 ? azCameText(p, nd.when, dayHere, d.name || 'this property', azWay, stage === 'contract' ? 'its closing is marked handled' : stage === 'owned' ? 'you own it' : 'it’s marked closed') : '';
      const azClosed = azWay === 'closed';
      const azLate = azWay === 'late' && !!azCameT;
      // (X1i: its ended step on a closed deal: the attorney, not "mark the deal passed".)
      if (ended && azClosed && nd.days < 0) ended.then = `if you rescinded in time (A.R.S. 33-422(D)), whether that holds now that ${stage === 'contract' ? `${d.name || 'this property'} has its closing marked handled` : stage === 'owned' ? `you own ${d.name || 'this property'}` : `${d.name || 'this property'} is marked closed`}, and what comes next, is a question for your attorney*: record it with “I rescinded” in its deal packet. If you didn’t, mark it handled`;
      // (X1j, CLX9-3, CLX9-4: that ended step with a short heading, the statute's word throughout (A.R.S. 33-422(D) says
      //  "rescind"), and "note it here" named where: its deal packet.)
      // (X1k, CL10-7, T10-4: after a moved day has passed too, both days stay named.)
      const azMovedPast = d.state === 'AZ' && nd.days < 0 && sameDate(nd, AZ_LAND_CAME_ROW) ? ((nx) => (nx && nx < dayHere ? `; it may have run to ${prettyDay(nx)}*` : ''))(stateNextDay('AZ', nd.when)) : '';
      const azEndedClosed = !!ended && azClosed && nd.days < 0 && sameDate(nd, AZ_LAND_CAME_ROW) ? `Your right to rescind the purchase of ${d.name || 'this property'} over its affidavit of disclosure ended ${nd.days === -1 ? '1 day ago' : `${-nd.days} days ago`} (${prettyDay(nd.when)}${azMovedPast}). If you rescinded in time (A.R.S. 33-422(D)), whether that holds now that ${stage === 'contract' ? 'its closing is marked handled' : stage === 'owned' ? 'you own it' : 'it’s marked closed'}, and what comes next, is a question for your attorney*: record it with “I rescinded” in its deal packet. If you didn’t, mark it handled.` : '';
      // (X1j, TX9-F2: California's TDS step on a deal marked closed, or with its closing marked handled, as Arizona's.)
      const caClosedWord = d.state === 'CA' && wayOf(d) === 'offer' && (stage === 'closed' || stage === 'owned' || closingDoneIn(p, now, d)) ? (stage === 'contract' ? 'its closing is marked handled' : stage === 'owned' ? 'you own it' : 'it’s marked closed') : '';
      const azClosedWord = d.state === 'AZ' && wayOf(d) === 'offer' && (stage === 'closed' || stage === 'owned' || closingDoneIn(p, now, d)) ? (stage === 'contract' ? 'its closing is marked handled' : stage === 'owned' ? 'you own it' : 'it’s marked closed') : '';
      const azDue = d.state === 'AZ' && wayOf(d) === 'offer' && stage === 'contract' && !nd.own && !nd.resolved && sameDate(nd, AZ_LAND_ROW);
      const tds = !!ended && tdsRow ? caTdsText(nd.when, dayHere, d.name || 'this property', d.kind === 'reo', caClosedWord, /* (X1k, CL10-3) */ p.dates.filter((x) => !x.own && !x.resolved && sameEvent(x, 'Closing') && /^\d{4}-\d{2}-\d{2}$/.test(x.when) && x.when >= dayHere).map((x) => x.when).sort()[0] ?? '') : undefined; const caTds = tds?.text ?? '';
      const savedCa = !!ended && !nd.own && sameDate(nd, 'Redemption period ends') && certificateFirst(d) ? caSavedEndText(d as Deal, p, nd.when, dayHere, d.name || 'this property', ended.then) : undefined;
      // (X1k, T10-4: under contract, the ended step names its day too, as the closed one does.)
      const azEndedOpen = !!ended && !azClosed && d.state === 'AZ' && wayOf(d) === 'offer' && !nd.own && nd.days < 0 && sameDate(nd, AZ_LAND_CAME_ROW) ? `${ended.text[0].toUpperCase()}${ended.text.slice(1)} (${prettyDay(nd.when)}${azMovedPast}): ${ended.then}.` : '';
      // (X1v, CC21-2, T21-1: an Arizona sheriff's-sale win's dated Payment deadline, as its pay step words it: the day named, the site's count asterisked.)
      const azRowT = d.state === 'AZ' && d.kind === 'court' && stage === 'contract' && !nd.own && sameDate(nd, 'Payment deadline') && nd.days >= 0 ? azCourtPayRowWords(d.name || 'this property', d, p, now) : '';
      // (X1w, CC22-3, CL22-2, T22-2: that row once passed, when the count doesn't extend it: the count named and asterisked.)
      const azRowLateT = d.state === 'AZ' && d.kind === 'court' && stage === 'contract' && !nd.own && sameDate(nd, 'Payment deadline') && nd.days < 0 ? azCourtRowLate(d.name || 'this property', d, p, now) : '';
      const textBase1 = azRowT ? azRowT : azRowLateT ? azRowLateT : azCameT ? azCameT : azEndedClosed ? azEndedClosed : azEndedOpen ? azEndedOpen : tdsMiss ? caTdsMissText(p, d.name || 'this property', dayHere, d.state === 'AZ', d.state === 'AZ' ? azClosedWord : caClosedWord) : clarkDay ? clarkPayText(d.name || 'this property', clarkDay) : d.state === 'NV' && d.kind === 'trustee' && stage === 'contract' && sameDate(nd, 'Payment deadline') && nd.days < 0 ? `Did you pay for ${d.name || 'this property'}? Payment was due ${prettyDay(nd.when)}. If you haven’t paid, contact the trustee and an attorney today: the trustee can resell it, and a winner who doesn’t pay can be held liable for the loss (NRS 107.083).` : wonPayLate ? `Did you pay for ${d.name || 'this property'}? Payment was due ${prettyDay(nd.when)}. ${wayOf(d) === 'lien' ? 'If you haven’t paid, contact the county treasurer today: it can resell the lien, sue for the amount bid, or bar you from buying tax liens in any Arizona county for up to a year (A.R.S. 42-18116(B)).' : `If you haven’t paid, contact ${d.kind === 'irs' ? 'the IRS sale officer named in the notice' : sellerShort(d.kind, d.state)} and an attorney today${d.kind === 'trustee' && d.state === 'TX' ? ': a Texas trustee sale’s price is due when the bid is accepted, or within the time the trustee agreed to (Property Code 51.0075(f))' : latePayRisk(d)}.`}` : nvWonPay && nd.days < 0 && d.kind === 'hoa' ? `Did you pay for ${d.name || 'this property'}? Payment was due ${prettyDay(nd.when)}. If you haven’t paid, contact ${sellerShort(d.kind, d.state)} and an attorney today.${sidBeforePay(d, p, now) || sidRowNote(d, p, now)}` : nvWonPay && nd.days < 0 ? `The ${nd.what.charAt(0).toLowerCase()}${nd.what.slice(1)} for ${d.name || 'this property'} passed (${prettyDay(nd.when)}): if you haven’t paid, contact ${sellerShort(d.kind, d.state)} and an attorney today.${sidBeforePay(d, p, now) || sidRowNote(d, p, now)}` : nvWonPay ? `Pay for ${d.name || 'this property'} by its ${nd.what.charAt(0).toLowerCase()}${nd.what.slice(1)}, ${nd.days === 0 ? 'today in Nevada' : nd.days === 1 ? 'tomorrow in Nevada' : `in ${nd.days} days`} (${prettyDay(nd.when)})${d.kind === 'taxSale' && treasurerGave(p) ? ', the date the Treasurer gave you in writing: the amount due' : ': the amount due, as the notice says'}. If you can’t, contact ${sellerShort(d.kind, d.state)} today.${sameDate(nd, 'Payment deadline') ? irsLateNote(d, p, now) + (d.kind === 'irs' && !irsSaleDay(p) ? ' Enter the Sale day in Key dates too: an IRS sale can defer part of the price for no more than 1 month after it (26 U.S.C. 6335(e)), and the steps check this date against it.' : '') : ''}${sidBeforePay(d, p, now)}` : nvSaleToday ? `Today in Nevada is the sale day for ${d.name || 'this property'}: bid no more than your walk-away price, bring the payment the notice requires, and once it’s over, mark whether you won.` : approvalMissed ? `The lender’s approval deadline for ${d.name || 'this property'} passed (${prettyDay(nd.when)}) with no approval notice. Ask your agent, in writing, whether to extend it or cancel under the short sale addendum*. Extended? Type the new deadline in Key dates.${p.dates.some((x) => sameEvent(x, 'Closing') && !!x.when && !x.resolved && x.when < dayOf(d, now)) ? ' Your closing date has passed too: ask your agent and escrow for a new one.' : ''}` : deedEarly ? `The deed date you entered for ${d.name || 'this property'} (${prettyDay(nd.when)}) is before the redemption period ends (${prettyDay(rEnd)}): check the date with ${redeemAsk(d).replace(/^The /, 'the ')}, and move it in Key dates.` : deedAsk ? (/* (calows15, T23-F2: the notice-of-sale question never answered, on a sold deal; calows16, C24-F2: a certificate of sale marked settles it; calows17, CL25-6: the question first) */ deedPw ? (/* (calows19, T27-F1; T27-F3: the press sentence on every ended form) */ ((head: string, ask: string) => (caCourtAsking(d) ? caSoldEnded(d, d.name || 'this property', `${head}: ${ask}.`, caSoldTitle(d, rEnd)) : /* (X1c, item 20: the action first) */ `Ask ${redeemAsk(d).replace(/^The /, 'the ')} in writing which period applies to ${d.name || 'this property'} and whether anyone redeemed: ${head}. Then press the answer that fits once they answer.`))(caWindowEndsP(d, deedPw), `ask ${redeemAsk(d).replace(/^The /, 'the ')} in writing which applies and whether anyone redeemed${CA_PICK_PRESS}`)) : caCourtAsking(d) ? caSoldEnded(d, d.name || 'this property', `the redemption period${caCourtCertIn(d) ? ` for ${d.name || 'this property'}` : ''} is over: ask ${redeemAsk(d).replace(/^The /, 'the ')} in writing whether anyone redeemed${CA_SOLD_PRESS}.${rEnd && nd.when < rEnd ? (/* (calows17, CL25-5: the deed date against the sheriff's sale, in plain words, while the worked-out end is only the planning default) */ !caCourtTypedEnd(d, rEnd) ? caDeedDateNote(d, nd.when, !caSoldTitle(d, rEnd)) : ` (Your deed date, ${prettyDay(nd.when)}, is before the redemption end, ${prettyDay(rEnd)}: check it too.)`) : ''}`, caSoldTitle(d, rEnd)) : `The redemption period for ${d.name || 'this property'} is over: did anyone redeem? Ask ${redeemAsk(d).replace(/^The /, 'the ')} in writing.${rEnd && nd.when < rEnd ? ` (Your deed date, ${prettyDay(nd.when)}, is before the redemption end, ${prettyDay(rEnd)}: check it too.)` : ''}`) : recordingPast ? (isDeed ? `Do you have the deed for ${d.name || 'this property'} yet? It was expected on ${prettyDay(nd.when)}. If you have it and it’s recorded, mark it handled; if not, ${askWho}.` : (inHand ? `${nd.what.replace(/\s*\([^)]*\)\s*$/, '')} for ${d.name || 'this property'}: expected on ${prettyDay(nd.when)}. If you have it, mark it handled; if not, ${askWho}.` : /* (the reader typed this recording date: it's theirs, not an estimate) */ ((doc) => `You entered ${prettyDay(nd.when)} as the recording date for ${d.name || 'this property'}’s ${doc}. If that’s the date on the recorded ${doc}, ${recBtn ? `press “${recBtn.replace(/: mark it$/, '')}”` : 'mark it handled'}; if it isn’t recorded yet, ${askWho}.`)(/certificate/i.test(nd.what) ? (/deed/i.test(nd.what) ? 'deed or certificate' : /* (a California court sale settled as no redemption gets a deed of sale, CCP 701.660, even on a certificate row the reader dated) */ d.state === 'CA' && d.kind === 'court' && !caRedemption(d) ? 'deed of sale' : 'certificate of sale') : 'deed'))) : stage === 'contract' && wayOf(d) === 'offer' && nd.days < 0 && sameEvent(nd, 'Closing') ? `The closing date for ${d.name || 'this property'} (${prettyDay(nd.when)}) has passed: if it closed, mark it closed; if it moved, type the new closing date on the Closing row in Key dates.` : contingencyEnded ? `The ${/loan/i.test(nd.what) ? 'loan approval' : 'appraisal'} deadline for ${d.name || 'this property'} ended ${-nd.days} day${nd.days === -1 ? '' : 's'} ago (${prettyDay(nd.when)}): ${/loan/i.test(nd.what) ? 'was the loan approved' : 'did the appraisal come in at the price, or was the gap settled'}, or did you cancel in writing in time, as your contract allows*? Ask your agent if you’re not sure.` : contingencyToday ? `The ${/loan/i.test(nd.what) ? 'loan approval' : 'appraisal'} deadline for ${d.name || 'this property'} is today (${prettyDay(nd.when)}): ${/loan/i.test(nd.what) ? 'is the loan approved' : 'did the appraisal come in at the price, or is the gap settled'}? If not, ask your agent today whether to extend it or cancel in writing, as your contract allows*.` : approvalLate ? `The lender’s approval for ${d.name || 'this property'} is dated ${prettyDay(approvalOn)}, after the short sale addendum’s deadline (${prettyDay(nd.when)}): ask your agent whether the deadline was extended in writing*. If it was, type the new deadline in Key dates, or mark this row handled.` : noSidUnticked ? `“${NO_SID_ROW}” for ${d.name || 'this property'} isn’t ticked in Key dates (${prettyDay(nd.when)}). If the Treasurer confirmed it, tick it again. If not, remove the row in Key dates and ask the Treasurer again.` : feasNow && nd.days < 0 ? `The feasibility (due-diligence) period for ${d.name || 'this property'} ended ${-nd.days} day${nd.days === -1 ? '' : 's'} ago (${prettyDay(nd.when)}): did you finish your inspections and reviews, or cancel in writing in time? If you finished them and decided to go ahead, mark it handled; if you cancelled, mark the deal passed.` : inspectionEnded ? `The inspection period for ${d.name || 'this property'} ended ${-nd.days} day${nd.days === -1 ? '' : 's'} ago (${prettyDay(nd.when)}): did you finish your inspections, or cancel in writing in time? If you inspected and decided to go ahead, mark it handled; if you cancelled, mark the deal passed.` : sameDate(nd, 'SID certificate payoff') && d.state === 'NV' && d.kind === 'taxSale' && deedOnRecord(p, now) && !!sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? `Your deed for ${d.name || 'this property'} is recorded. The Treasurer issues the deed only once what’s owed on the SID certificate is paid (NRS 361.595(6)), so a recorded deed usually means it was paid*. Did you pay it by ${prettyDay(sidDeadline(p))}? If you did, mark it handled. If you didn’t, the sale is void*: mark it, and ask the Treasurer in writing for the rest of what you paid*.` : sidAfterDeed && sidDeadline(p) && sidDeadline(p) >= nvParts(now).day ? `Pay off what’s owed on the special improvement district (SID) certificate for ${d.name || 'this property'}${nd.who && !/^(me|you)\b/i.test(nd.who.trim()) ? ` to ${nd.who.trim()}` : ''} by ${prettyDay(sidDeadline(p))}, or the sale is void (NRS 361.595(6)). If you already paid it, mark it handled.` : sidAfterDeed ? (sidDeadline(p) ? `The SID certificate payoff for ${d.name || 'this property'} is still open, and its 20 days ended ${prettyDay(sidDeadline(p))}. Did you pay it by then? If you did, mark it handled. If not, the sale is void (NRS 361.595(6)): mark it, and ask the Treasurer in writing for the rest of what you paid*.` : `The SID certificate payoff for ${d.name || 'this property'} is still open. If you paid it, mark it handled; if not, ask the Treasurer in writing today whether the sale stands*.`) : sidLate ? (sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? `The 20 days for the SID certificate payoff for ${d.name || 'this property'} ended ${prettyDay(sidDeadline(p))}. If it wasn’t paid by then, the sale is void and the Treasurer may keep up to 10% of what you paid (NRS 361.595(6)). Ask the Treasurer in writing today whether the sale stands*.${bidNote}` : `Overdue by ${-nd.days} day${nd.days === -1 ? '' : 's'}: the SID certificate payoff for ${d.name || 'this property'}${sidDeadline(p) ? ` (the deadline is ${prettyDay(sidDeadline(p))}, 20 days after the sale)` : ''}. ${sidDeadline(p) ? 'If it isn’t paid by then, the sale is void (NRS 361.595(6)): if you haven’t paid, ask the Treasurer in writing today whether the sale stands*.' : 'The SID payoff is due 20 days after the sale, or the sale is void (NRS 361.595(6)): enter the Sale day in Key dates to see that deadline, and if you haven’t paid, ask the Treasurer in writing today whether the sale stands*.'}${bidNote}`) : ended ? (/* (calows15, T23-F2: a California court sale's notice-of-sale question never answered, on a sold deal: the period ended only if the sale was subject to redemption) */ caCourtAsking(d) && sameDate(nd, 'Redemption period ends') ? /* (calows17, CL25-6: the question first) */ caSoldEnded(d, d.name || 'this property', `${ended.text} (${prettyDay(nd.when)}): ${ended.then}.`, caSoldTitle(d, redemptionEnd(d, p))) : ((t) => (savedEnd ? /* (X1c, CX3-F1, CX3-F2; X1e, CLX4-4: before what to mark) */ withRentExt(t, d) : t))(savedAz || savedCa?.text || caTds || `${ended.text[0].toUpperCase()}${ended.text.slice(1)}: ${ended.then}.`)) : nd.days === 0 && wayOf(d) === 'lien' && d.state === 'NV' && sameDate(nd, 'Payment deadline') && nvPastCutoff(now, d.county) ? (d.county === 'Clark' ? `The payment times for ${d.name || 'this property'} passed today: mark it handled if you paid, or mark the deal passed if you didn’t (or, as an alternate, it was never offered to you). The winner’s was 10:00 a.m. Nevada time; an alternate’s, 2:00 or 5:00 p.m., unless the Treasurer set others. ${CLARK_TIMES}` : `The 10 a.m. Nevada time payment cutoff for ${d.name || 'this property'} passed today: mark it handled if you paid, or mark the deal passed if you didn’t.`) : `${nd.days < 0 ? `Overdue by ${-nd.days} day${nd.days === -1 ? '' : 's'}` : nd.days === 0 ? (nvCounted ? 'Today in Nevada' : 'Today') : nd.days === 1 ? (nvCounted ? 'Tomorrow in Nevada' : 'Tomorrow') : `In ${nd.days} days`}${nd.days >= 0 && wayOf(d) === 'lien' && d.state === 'NV' && sameDate(nd, 'Payment deadline') ? (nd.days === 0 && nvPastCutoff(now, d.county) ? (d.county === 'Clark' ? ', past the payment times' : ', past the 10 a.m. Nevada time cutoff') : d.county === 'Clark' ? (nd.days === 0 && nvPastCutoff(now) ? ', past the winner’s 10:00 a.m. Nevada time' : ', by 10:00 a.m. Nevada time') : ', before 10 a.m. Nevada time') : ''}: ${caDeedSoon ? `the deed of sale for ${d.name || 'this property'} is due to be recorded (your “${nd.what}” date${nd.who ? `; who: ${nd.who}` : ''})` : `${(nd as { sidLegal?: boolean }).sidLegal ? 'the 20-day deadline for the SID certificate payoff' : nd.what} for ${d.name || 'this property'}${nd.who ? ` (who: ${nd.who})` : ''}`}.${sidNote || sidAheadNote}${sidAlso}${bidNote}${nd.days === 0 && d.county === 'Clark' && nvPastCutoff(now) && !nvPastCutoff(now, d.county) && wayOf(d) === 'lien' && d.state === 'NV' && sameDate(nd, 'Payment deadline') ? ' If you paid, mark it handled. If you were the winner and didn’t pay, the certificate isn’t yours (NRS 271.560): mark the deal passed. An alternate offered the parcel pays by 2:00 p.m. (first) or 5:00 p.m. (second), unless the Treasurer sets other times (Clark County Treasurer FAQ). A city’s own SID sale may set other terms: check its notice*.' : ''}${nd.days === 0 && nvPastCutoff(now, d.county) && wayOf(d) === 'lien' && d.state === 'NV' && sameDate(nd, 'Payment deadline') ? ' Mark it handled if you paid, or mark the deal passed if you didn’t.' : ''}${/* (a short sale's approval deadline still ahead: what to do when the approval comes) */ nd.days >= 0 && stage === 'contract' && d.kind === 'short' && sameDate(nd, 'Lienholder approval deadline') && !approvalOn ? ' When the approval comes, enter its date in Key dates (“Approval notice received”).' : ''}${feasNow && nd.days === 0 ? ' It ends today: finish your inspections and reviews, or cancel in writing before it ends, as your contract allows*.' : feasNow && nd.days > 0 ? ` This is your time to check the building before you’re committed: inspect it and review its leases, income and expenses, title, survey, zoning and environmental reports. If you decide not to buy, cancel in writing before it ends, as your contract allows*, or your earnest money may be at risk. Once you finish your reviews and decide to go ahead, mark it handled${d.plan === 'commercial' && !nd.own ? ': that also marks the inspection task done in your plan' : ''}.` : ''}${lienExpires ? ' If the lien isn’t paid, demand the deed from the treasurer who sold the certificate before then, with your attorney’s help; after that day the certificate is void, and no deed can be issued to you (NRS 271.595(6) and (7)).' : ''}${/* (Clark: the 10:00 a.m. time is the winner's; “picked” also covers the two alternates) */ nd.days >= 1 && stage === 'contract' && wayOf(d) === 'lien' && d.state === 'NV' && d.county === 'Clark' && sameDate(nd, 'Payment deadline') ? ` That time is the winner’s*. If you were picked as an alternate, you pay only if the Treasurer offers you the parcel that day: by 2:00 p.m. (first alternate) or 5:00 p.m. (second), unless it sets other times. ${CLARK_TIMES}` : ''}${/* (a lien's typed payment date that has passed: say what each answer means, as the blank row's step does) */ nd.days < 0 && stage === 'contract' && wayOf(d) === 'lien' && d.state === 'NV' && sameDate(nd, 'Payment deadline') ? ` If you paid, mark it handled. If you didn’t pay in time, the certificate isn’t yours (NRS 271.560): mark the deal passed.${d.county === 'Clark' ? ' If you were an alternate and it went to someone else, mark the deal passed too.' : ''} Not sure? Ask ${sellerShort('lien')}.` : ''}`;
      const textBase = azDue && !ended ? `${textBase1} If it came today, press “It came today” for your deadline to cancel, the 5th day after it came (A.R.S. 33-422(D)); if it came on an earlier day, enter that day under “It came on” on its row in Key dates.` : textBase1;
      // (Another SID payoff the reader added is named on every SID step: after the deed and after the 20 days too.)
      const text0 = !sidAlso || textBase.includes(sidAlso) ? textBase : textBase + sidAlso;
      const sidShut = sameDate(nd, 'SID certificate payoff') && d.state === 'NV' && d.kind === 'taxSale' ? sidClosedNote(d, p, now, sidPayee(nd as PacketData['dates'][number])) : '';
      /* (a SID deadline on a closed day counts down to the last open day before it; once that day has passed, to the deadline itself) */ const shutLeft = sidShut ? Math.round((new Date(`${sidLastOpen(d, sidDeadline(p))}T12:00:00`).getTime() - new Date(`${nvParts(now).day}T12:00:00`).getTime()) / 864e5) : NaN;
      const text1 = sidShut && shutLeft >= 0 && shutLeft < nd.days ? text0.replace(/^(In \d+ days|Tomorrow in Nevada|Tomorrow|Today in Nevada|Today)(?=:)(: the 20-day deadline for the SID certificate payoff)?/, (_m: string, _a: string, legal?: string) => `${shutLeft === 0 ? 'Today' : shutLeft === 1 ? 'Tomorrow' : `In ${shutLeft} days`}${/* (the count runs to the last open day, so name that day) */ legal ? ` (${prettyDay(sidLastOpen(d, sidDeadline(p)))}): the last open day before the 20-day deadline for the SID certificate payoff` : ''}`) : text0;
      /* (the next-business-day sentence already says to ask whether the sale stands: say it once) */ const text1b = sidShut.includes('and ask the Treasurer in writing whether the sale stands*: don’t mark the sale void') ? text1.replace(' Ask the Treasurer in writing today whether the sale stands*.', '') : text1;
      const text = sidShut && !text1b.includes(sidShut) ? text1b + sidShut : text1b;
      const redeemable = (stage === 'closed' || (stage === 'owned' && !!beforeDeed(d))) && certificateFirst(d) && (sameDate(nd, 'Redemption period ends') || (sameDate(nd, DEED_AFTER_WAIT) && !handled(p, 'Redemption period ends', now, d)));
      // The stage's own event (the deed recorded, the closing): its "mark it" button comes with the reminder.
      // (A closing dated before the contract is a typing mistake to fix in Key dates, not a closing to mark.)
      const contractOn = p.dates.find((y) => (!y.own && /^(Offer accepted|Acceptance|Contract signed)/i.test(y.what)) && y.when)?.when;
      const own = stage === 'contract' && (RECORDED_ROWS.some((r) => sameEvent(nd, r)) || (sameEvent(nd, 'Closing') && nd.days <= 0 && !(contractOn && nd.when < contractOn))) ? stageTasks(d, stage, p, now).find((t) => t.advance)?.advance : undefined;
      // CODE-5: the sale day (or the day the offer is accepted) itself: its answer buttons come with the reminder.
      const today = (stage === 'offer' || stage === 'researching') && nd.days === 0 && (wayOf(d) === 'offer' ? ['Offer accepted', 'Acceptance'] : ['Sale day']).some((n) => sameEvent(nd, n));
      const todayAdvance = today ? (stageTasks(d, stage, p, now).find((t) => t.advance)?.advance ?? (wayOf(d) !== 'offer' ? { stage: 'contract' as DealStage, label: wayOf(d) === 'lien' && d.state === 'NV' ? 'I was picked: mark it' : sealedBid(d) && !ticked(p, SEALED_ROW) ? 'My sealed bid went in on time and won: mark it won' : 'I won the bid: mark it won', ...(sealedBid(d) ? { ticks: [SEALED_ROW], tickWho: 'You', tickWhen: sealedDay(p) } : {}) } : undefined)) : undefined;
      const todayLost = today && wayOf(d) !== 'offer' ? { stage: 'passed' as DealStage, label: wayOf(d) === 'lien' && d.state === 'NV' ? 'I wasn’t picked: mark it passed' : sealedBid(d) ? (ticked(p, SEALED_ROW) ? 'My bid didn’t win: mark it passed (the county returns the enclosed payment by certified mail)' : 'My bid didn’t win, or I didn’t send one: mark it passed (the county returns any enclosed payment by certified mail)') : 'I didn’t win (or didn’t bid): mark it passed' } : undefined;
      const countdown = stage === 'researching' && wayOf(d) !== 'offer' && nd.days > 0 && sameEvent(nd, 'Sale day');
      // (Eureka's bid deadline: it must arrive, not be mailed, by then; a date that isn't the usual day before is flagged.)
      const sealedUsual = sameDate(nd, SEALED_ROW) && sealedBid(d) ? sealedDay({ ...p, dates: p.dates.filter((x) => !sameDate(x, SEALED_ROW)) }) : '';
      const sealedClosed = [0, 5, 6].includes(new Date(`${nd.when}T12:00:00`).getDay()) || nvHoliday(new Date(`${nd.when}T12:00:00`));
      const sealedNote = sameDate(nd, SEALED_ROW) && nd.days >= 0 && early ? (sealedUsual && nd.when >= saleDayIn(p) ? ` This date is on or after the sale (${prettyDay(saleDayIn(p))}): bids are due before it, usually by ${usualWords(p, sealedUsual)}. Fix the date in Key dates.` : sealedClosed ? ` The Treasurer’s office is open Monday to Thursday, except holidays, so it’s closed that day: check the notice for the real deadline. Your bid must reach the office by it (by USPS, FedEx, UPS or by hand); a late bid isn’t accepted.` : ` It must reach the Eureka County Treasurer’s office by the notice’s deadline that day (usually 4 p.m.; ${nd.days === 0 ? 'today, hand delivery is the way to be sure it arrives' : 'by USPS, FedEx, UPS or by hand'}); a late bid isn’t accepted.${sealedUsual && sealedUsual !== nd.when ? ` Eureka’s usual deadline is ${usualWords(p, sealedUsual)}. Keep your date only if the official notice says so.` : sealedUsual && /closed/.test(usualWords(p, sealedUsual)) ? ` Eureka’s usual deadline is ${usualWords(p, sealedUsual)}. Check the notice for the real deadline.` : ''}`) : '';
      // (A sealed-bid deadline that passed without the bid marked sent: a late bid isn't accepted, so the answer is whether it went in.)
      const sealedMissed = early && sameDate(nd, SEALED_ROW) && nd.days < 0;
      const sealedLater = sealedMissed && !!sealedUsual && sealedUsual >= dayOf(d, now);
      const sealedText = sealedLater ? `The bid deadline you entered for ${d.name || 'this property'} (${prettyDay(nd.when)}) has passed. Eureka’s usual deadline is ${usualWords(p, sealedUsual)}. Check the notice: if its deadline passed without your bid, you can’t bid at this sale.` : sealedMissed ? `The sealed-bid deadline for ${d.name || 'this property'} passed (${prettyDay(nd.when)}). If you sent your bid in time, press “I sent my sealed bid and payment in time”; if not, you can’t bid at this sale.` : text + sealedNote;
      const shutDays = shutLeft;
      return { key: 'date', days: (sidLate && sidDeadline(p) && sidDeadline(p) < nvParts(now).day) ? -1 : sidShut && shutDays >= 0 && shutDays < nd.days ? shutDays : nd.days, label: sealedText, produces: countdown ? `${wayOf(d) === 'lien' ? 'the most you’ll put into one certificate' : 'your maximum bid'} set and the funds ready before then: finish the research and move it to ${stageLabel('offer', d)} in its deal packet` : ended?.ask ? (azEndedClosed ? 'your answer on whether you rescinded, noted in its deal packet' : caClosedWord && tds?.open ? 'your attorney’s answer and your decision (going ahead, or cancelled in time), noted in its deal packet' : ended.ask) : ended ? `a written answer on whether ${/suit/i.test(ended.tick ?? '') ? 'a suit was filed' : sameDate(nd, 'Redemption period ends') ? 'anyone redeemed' : d.state === 'CA' && (sameDate(nd, CA_INTENT_ROW) || sameDate(nd, CA_BID_ROW)) ? 'an eligible bidder bid or gave notice in time' : 'it’s still unpaid'}, noted in its deal packet` : recordingPast ? (isDeed ? 'the recorded deed, noted in its deal packet' : inHand ? 'the document in hand, noted in its deal packet' : 'the recorded document, noted in its deal packet') : deedAsk ? 'a written answer on whether anyone redeemed, noted in its deal packet' : deedEarly ? 'the right deed date, in its deal packet' : contingencyEnded ? 'what happened (resolved, or cancelled in writing), noted in its deal packet' : stage === 'contract' && sameEvent(nd, 'Closing') ? 'the closing done and the deal marked Closed' : approvalMissed ? 'a written answer on extending or cancelling, noted in its deal packet' : sealedLater ? 'the deadline from the notice in Key dates' : sealedMissed ? 'whether the bid went in on time, or that you pass on this sale' : (nd.days < 0 || (nd.days === 0 && wayOf(d) === 'lien' && d.state === 'NV' && nvPastCutoff(now))) && sameDate(nd, 'Payment deadline') ? (wayOf(d) === 'lien' && d.state === 'NV' ? (nd.days === 0 && clarkPayDay(d, now) === 'afternoon' ? 'the payment marked handled if you paid, or the deal marked passed once your time is over or it went to someone else' : 'the payment marked handled if you paid; if you didn’t, the deal marked passed (the certificate isn’t yours)') : `the payment marked handled if you paid, or an answer from ${sellerName(d.kind, d.state)}${wayOf(d) === 'lien' ? '' : ' and an attorney'} on what happens now`) : sameDate(nd, 'SID certificate payoff') && nd.days < 0 ? (sidDeadline(p) && sidDeadline(p) >= nvParts(now).day ? `the payoff paid by ${prettyDay(sidDeadline(p))} and marked handled` : (d.state === 'NV' && d.kind === 'taxSale' && deedOnRecord(p, now) && !!sidDeadline(p) && sidDeadline(p) < nvParts(now).day ? 'the payoff marked handled if you paid it in time; if not, the sale marked void and a written request to the Treasurer for the rest of what you paid*' : 'the payoff marked handled if it was paid within the 20 days; if it wasn’t, the sale marked void and a written request to the Treasurer for the rest of what you paid*')) : /* (a form the seller owes: the reader can't meet that deadline) */ wayOf(d) === 'offer' && sameDate(nd, 'Seller’s disclosure form due') ? 'the seller’s disclosure form in hand, or a note in its deal packet that it didn’t arrive' : /* (X1d: California's TDS and Arizona's land affidavit, also forms the seller owes) */ wayOf(d) === 'offer' && d.state === 'CA' && sameDate(nd, CA_TDS_ROW) && !ended ? 'the Transfer Disclosure Statement in hand, with every section filled in, or a note in its deal packet that it didn’t arrive' : wayOf(d) === 'offer' && d.state === 'AZ' && sameDate(nd, AZ_LAND_ROW) ? 'the affidavit of disclosure in hand, or a note in its deal packet that your sale doesn’t need one' : /* (the HOA resale package's cancel-by day: a decision, not a task to finish) */ wayOf(d) === 'offer' && nd.days >= 0 && sameDate(nd, 'HOA resale package') ? 'the HOA resale package read and your decision made before that day, noted in its deal packet' : contingencyToday ? 'what happened (resolved, extended, or cancelled in writing), noted in its deal packet' : approvalLate ? 'your agent’s answer on the deadline, noted in its deal packet' : noSidUnticked ? 'the row ticked again, or removed' : (feasNow && nd.days >= 0) ? 'your reviews done and your decision before the deadline: go ahead, or cancel in writing' : (feasNow && nd.days < 0) ? 'what happened (reviews done, or cancelled in writing), noted in its deal packet' : lienExpires ? 'the deed demanded from the treasurer before the certificate expires, noted in its deal packet' : 'the deadline met, with what you did noted in its deal packet', href: `#/deals/packet/${d.id}/dates`, ...(azLate ? ((a) => (a ? { advance: a } : {}))(stageTasks(d, stage, p, now).find((t) => t.key === 'close')?.advance) : own ? { advance: recBtn && own.label === recBtn ? { ...own, confirmed: { what: nd.what, when: nd.when } } : own } : todayAdvance ? { advance: todayAdvance } : countdown ? { advance: { stage: 'offer' as DealStage, label: `Research done? Move it to ${stageLabel('offer', d)}` } } : {}), ...(todayLost ? { advance2: todayLost, postpone: POSTPONE } : {}), ...(late90Ahead ? { redate: { label: `Wait for the 90-day limit: move the end to ${prettyDay(late90Ahead)}`, row: nd.what, when: late90Ahead } } : {}), ...(azCameT ? { tick: { label: 'Going ahead: mark it handled', row: nd.what }, answer: true } : deedAskTick ? { tick: deedAskTick, answer: true } : ended?.tick ? { tick: { label: azEndedClosed ? 'I didn’t rescind: mark it handled' : ended.tick, row: nd.what, ...(sameDate(nd, 'Redemption period ends') ? { who: redeemAsk(d) } : {}), /* (X1f, CLX5-3: the TDS came after all: its "didn't arrive" row is settled on the day it came) */ ...(tdsRow && p.dates.some((y) => sameDate(y, CA_TDS_MISSING)) ? { closes: CA_TDS_MISSING, closesWhen: nd.when } : {}) }, answer: true } : paidTick ? { tick: paidTick } : deedTick ? { tick: deedTick } : noSidUnticked ? { tick: { label: 'The Treasurer confirmed it: tick it again', row: nd.what } } : passedTick ? { tick: passedTick } : inspectionNow ? { tick: { label: 'I inspected and I’m going ahead: mark it handled', row: nd.what, step: 'inspect' } } : feasNow ? { tick: { label: 'I finished my reviews and I’m going ahead: mark it handled', row: nd.what, ...(d.plan === 'commercial' && !nd.own ? { step: 'inspect' } : {}) } } : contingencyToday ? { tick: { label: 'It’s resolved: mark it handled', row: nd.what } } : approvalLate ? { tick: { label: 'Done (or it no longer applies): mark it handled', row: nd.what } } : lienExpires ? { tick: { label: 'I demanded the deed: mark it handled', row: nd.what } } : {}), ...(sidNone ? { undo: sidNone } : nvWonPay && d.kind === 'taxSale' && treasurerGave(p) ? { undo: { label: 'Undo: the Treasurer didn’t give me this date', removeRow: TREASURER_DATE_ROW } } : {}), ...(sealedMissed ? { advance2: { stage: 'passed' as DealStage, label: sealedLater ? 'The notice’s deadline passed without my bid: mark it passed' : 'I didn’t send a bid: mark it passed' }, answer: true } : {}), ...(wayOf(d) === 'lien' && d.state === 'NV' && stage === 'contract' && (nd.days < 0 || (nd.days === 0 && nvPastCutoff(now))) && sameDate(nd, 'Payment deadline') ? { advance2: { stage: 'passed' as DealStage, label: d.county === 'Clark' ? CLARK_PASS : 'I didn’t pay in time: mark it passed' }, answer: true } : wayOf(d) === 'auction' && d.state === 'NV' && stage === 'contract' && nd.days < 0 && sameDate(nd, 'Payment deadline') && !paidAtWin(d) ? { advance2: { stage: 'passed' as DealStage, label: 'I didn’t pay in time: mark it passed' }, answer: true } :wonPayLate ? { advance2: { stage: 'passed' as DealStage, label: 'I didn’t pay in time: mark it passed' }, answer: true } : {}), ...(nvWonPay && !sealedLater && sidYesAnswer(d, p, now) ? { redate: sidYesAnswer(d, p, now)! } : {}), ...(sealedLater ? { redate: { label: `If the notice gives the usual deadline, change it to ${prettyDay(sealedUsual)}`, row: nd.what, when: sealedUsual } } : {}), /* (X1x, CC23-3, CL23-1: an Arizona sheriff's sale's row on another day than the count, neither passed: re-date it to the count) */ ...(azRowT && azPayRedate(d, p, now) ? { redate: azPayRedate(d, p, now)! } : {}), ...(azClosed && (azCameT || ended) ? { record: azRescindRecord(dayHere, nd.what) } : sidUnpaid ? { record: sidUnpaid } : nvWonPay && sidRowAnswers(d, p, now) ? { record: sidRowAnswers(d, p, now)!.record } : bidOpen ? { record: { label: 'I paid the winning bid: mark it handled', row: { when: '', what: 'Payment deadline', who: 'Me', resolved: true } } } : nvWonPay && noSidAnswer(d, p, now) ? { record: noSidAnswer(d, p, now)! } : ended && d.state === 'NV' && sameDate(nd, 'Seller’s disclosure form due') ? { record: { label: 'It never came: note it, then ask my agent', row: { when: dayOf(d, now), what: 'Seller’s disclosure form didn’t arrive (ask your agent about cancelling before closing, NRS 113.150)*', who: 'Me', resolved: true }, closes: nd.what } } : /* (X1e, TX4-F3: California's TDS, the same second answer, with California's law) */ ended && d.state === 'CA' && wayOf(d) === 'offer' && sameDate(nd, CA_TDS_ROW) && /* (X1f, TX5-F1: not on an exempt-seller resale) */ d.kind !== 'reo' ? { record: { label: /* (X1k, CC10-4) */ caClosedWord ? 'It hasn’t come: note it, then ask my attorney' : 'It hasn’t come: note it, then ask my agent', /* (X1f, CLX5-3: open, so it comes back before closing) */ row: { when: caTdsMissWhen(p, nd.when, dayHere), what: CA_TDS_MISSING, who: 'Me' }, closes: nd.what, /* (X1i, TX8-F4: a note a re-date settled opens again) */ reopen: true } } : /* (X1f, CLX5-5: Arizona's affidavit, the same answer) */ ended && d.state === 'AZ' && wayOf(d) === 'offer' && sameDate(nd, AZ_LAND_ROW) ? { record: { label: /* (X1k, CC10-4) */ azClosedWord ? 'It hasn’t come, and my sale needs one: note it, then ask my attorney' : 'It hasn’t come, and my sale needs one: note it, then ask my agent', row: { when: caTdsMissWhen(p, '', dayHere), what: AZ_LAND_MISSING_ROW, who: 'Me' }, closes: nd.what, reopen: true }, ...(azDue ? { record2: azCameRecord(dayHere, nd.what) } : {}) } : azDue ? { record: azCameRecord(dayHere, nd.what) } : {}), ...(redeemable ? { advance2: redeemButton(d) } : (stage === 'closed' || (stage === 'owned' && !!beforeDeed(d))) && certificateFirst(d) && !handled(p, 'Redemption period ends', now, d) && !ticked(p, DEED_AFTER_WAIT) && !redeemedIn(p) ? { advance2: redeemButton(d, redeemLabel(d, p, now)) } : wayOf(d) === 'lien' && d.state === 'NV' && (stage === 'closed' || stage === 'owned') && !redeemedIn(p) ? { advance2: lienPaidButton(d, stage) } : {}), ...(inspectionNow || contingencyEnded || feasNow || contingencyToday ? { advance2: { stage: 'passed' as DealStage, label: 'I cancelled in writing: mark it passed' } } : approvalMissed ? { advance2: { stage: 'passed' as DealStage, label: 'We cancelled: mark it passed' }, record: { label: 'The approval came: record it (fix its date in Key dates if it came earlier)', row: { when: dayOf(d, now), what: 'Approval notice received', who: 'The lender', resolved: true }, closes: nd.what } } : /* (X1h, CX7-F2: Arizona's 33-422(D) has no writing rule: the text says "in writing, to be safe") */ azClosed && (azCameT || ended) ? {} : azCameT || (ended?.cancel && sameDate(nd, AZ_LAND_CAME_ROW)) ? { advance2: { stage: 'passed' as DealStage, label: 'I cancelled: mark it passed' } } : ended?.cancel || /* (X1f, TX5-F4; X1j, TX9-F2: not on a closed deal) */ (tds?.open && !caClosedWord) ? { advance2: { stage: 'passed' as DealStage, label: 'I cancelled in writing: mark it passed' } } : {}), ...(caSoldNone ? { record: caCourtNoneRecord(d, p, now), recordLast: true } : {}), ...(deedPw ? { record2: caOneYearRecord(d, now, deedPw.year) } : /* (X1j, TX9-F2) */ caClosedWord && tds?.open ? { record2: caCancelRecord(dayHere, nd.what) } : {}), ...(savedWait ? { wait: true, headSplit: true } : {}), ...(savedCa?.wait ? { wait: true } : {}), support: [], done: false, urgent: !ended && !deedTick && !countdown && !recordingPast && !deedRow && !tdsMiss && !azCameT, text: sealedText, ...(azCameT ? { produces: azClosed ? 'your attorney’s answer and your decision (going ahead, or rescinded in time), noted in its deal packet' : 'your decision (going ahead, or cancelled in time), noted in its deal packet' } : {}), ...(tdsMiss ? { /* (X1k, CC10-4: on a deal marked closed, or with its closing marked handled, the attorney, as its text says) */ produces: (d.state === 'AZ' ? azClosedWord : caClosedWord) ? 'your attorney’s answer, noted in its deal packet' : 'your agent’s or attorney’s answer on going ahead without it, noted in its deal packet', answer: true, tick: { label: (d.state === 'AZ' ? azClosedWord : caClosedWord) ? 'I asked my attorney: mark it handled' : 'I asked my agent or attorney: mark it handled', row: nd.what }, ...(d.state === 'CA' ? { redate: { label: 'It came today: record it', row: CA_TDS_ROW, when: dayHere, closes: nd.what } } : /* (X1g, CLX6-7: Arizona's affidavit: the 5-day cancel deadline from today, A.R.S. 33-422(D)) */ { record: azCameRecord(dayHere, AZ_LAND_MISSING_ROW) }) } : {}) };
    }
    if (computedEnd && computedEnd < dayHere) {
      const daysAgo = Math.round((new Date(`${dayHere}T12:00:00`).getTime() - new Date(`${computedEnd}T12:00:00`).getTime()) / 864e5);
      const e = windowEnded('Redemption period ends', daysAgo, d.kind, d.state)!;
      // (calows15, T23-F2 and C23-F1: the notice-of-sale question never answered (a sold deal): conditional, and the worked-out end, the 1-year planning default, given in words.)
      // (calows16, C24-F2 and T24-F2: a certificate of sale marked settles the question; without one, the no-redemption answer has its own button, and "No one redeemed" leaves the row's date to the reader. CL24-2: a sold deal's own date compared for the reader.)
      const certIn = caCourtAsking(d) && caCourtCertIn(d);
      // (calows18, T26-F2: a "debt paid" pick's 3-month end passed, the 1-year end not: both ends, and the sheriff asked which.)
      const pw = caPickWindow(d);
      // (calows19, CL27-3: both ends passed: "ended", with both dates, since which one applied isn't known.)
      const pp = pw ? undefined : caPickPast(d);
      const asking = caCourtAsking(d);
      const then = pw ? e.then.replace(' whether anyone redeemed', ' which applies and whether anyone redeemed').replace('. If no one did, mark it handled and ask for the deed', CA_PICK_PRESS) : e.then;
      // (calows18, C26-F3: a California end on a weekend day or court holiday, with the outcome it belongs to; calows19,
      //  CL27-1: before what to ask and press, which wait until after that day.)
      const noteAt = d.state === 'CA' && (d.kind === 'hoa' || d.kind === 'court') ? (m?: 3 | 12, short = false) => (/* (calows23, C31-F1: an HOA's Civil Code period) */ d.kind === 'hoa' && caHoaCivil(computedEnd) ? caHoaDayNote(computedEnd, dayHere, d.name || 'this property') : caNextCourtDayNote(pp ? pp.year : computedEnd, dayHere, m, short)) : /* (X1b, TX1-F2: an Arizona or Utah court sale's closed-day end) */ () => azutDayNote(d, p, dayHere);
      const months = pp ? 12 : pw ? 3 : asking ? caCourtMonths(d) : undefined;
      const dayNote = noteAt(months);
      // (X1c, CLX3-4: an Arizona or Utah court sale's closed day: what to do, and when, first.)
      const azLead = !asking && !pw && !pp && courtRedemption(d) ? azutAskLead(d, p, dayHere, d.name || 'this property', e.then) : '';
      const ask = (head: string) => (dayNote ? `${head}. ${dayNote} After that day, ${then}.` : `${head}: ${then}.`);
      // (The long question-open step: the note as its own sentence after the period's ends, then the day to ask from
      //  (calows20, CL28-3: no "has ended" beside "may still run", and no "After that day" pointing into parentheses).)
      const clause = asking ? noteAt(months, true) : '';
      // (calows23, CL31-5: a deal sold before the period's end keeps its sale and the attorney question until that's marked.)
      const soldLine = asking ? '' : caEndedSold(d, p, computedEnd);
      // (calows24, C32-F2: a California HOA's end on a day DeedOwl doesn't work out may move it a day or so: hedged until then;
      //  calows25, CL34-4: before what to mark, after the note on the end when there is one.)
      const hedge = d.state === 'CA' && d.kind === 'hoa' && !asking && dayHere <= caHoaHedgeUntil(computedEnd) ? CA_HOA_DAYS_HEDGE : '';
      const text = asking ? /* (calows17, CL25-6 and C25-F3: the question first; the certificate states the period) */ caSoldEnded(d, d.name || 'this property', clause ? `${pw ? caWindowLastDays(d, pw) : pp ? `the redemption period’s last day fell ${caPastEnds(pp)}` : `the redemption period was ${caCourtEndWords(d)}${certIn ? caCertStates(d) : ''}`}. ${clause} From ${prettyDay(caAfterCourtDay(pp ? pp.year : computedEnd))}, ${then}.` : ask(pw ? caWindowEndsP(d, pw) : pp ? `the redemption period has ended, ${caPastEnds(pp)}` : `the redemption period has ended (${caCourtEndWords(d)}${certIn ? caCertStates(d) : ''})`), caSoldTitle(d, computedEnd))
        : /* (X1c, item 20: the "debt paid" ended forms led by what to do, so the heading is the action) */ pw ? (dayNote ? `Wait until after ${caNextCourtDay(pw.three) === dayHere ? `today, ${prettyDay(dayHere)},` : `${prettyDay(caNextCourtDay(pw.three))},`} to ask which period applies to ${d.name || 'this property'}: ${caWindowLastDays(d, pw)}. ${dayNote} After that day, ${then}.` : `Ask ${redeemAsk(d).replace(/^The /, 'the ')} in writing which period applies to ${d.name || 'this property'} and whether anyone redeemed: ${caWindowEndsP(d, pw)}. Then press the answer that fits once they answer.`) : pp ? `Ask ${redeemAsk(d).replace(/^The /, 'the ')} in writing whether anyone redeemed ${d.name || 'this property'}: the redemption period has ended, ${caPastEnds(pp)}. ${cap(e.then.replace(/^[^.]*\. /, ''))}.`
        : azLead ? azLead : dayNote && d.state === 'CA' && !(d.kind === 'hoa' && caHoaCivil(computedEnd)) && caNextCourtDay(computedEnd) ? /* (X1c, item 18: the CCP 12a note led by what to do and when, as the HOA extension day's heading, caHoaDayNote) */ `The redemption period for ${d.name || 'this property'} may ${caNextCourtDay(computedEnd) === dayHere ? `still run today, ${prettyDay(dayHere)}: wait until after today` : `run to ${prettyDay(caNextCourtDay(computedEnd))}: wait until after that day`} before you mark that no one redeemed. ${dayNote.replace(/^The redemption period’s last day/, 'Its last day')}${hedge ? ` ${hedge}.` : ''} After that day, ${e.then}.`
        : dayNote ? `${dayNote}${hedge ? ` ${hedge}.` : ''} After ${/* (calows24, CL32-1: the HOA note's own day, today) */ d.kind === 'hoa' && caHoaCivil(computedEnd) && caHoaNextDay(computedEnd) === dayHere ? 'today' : 'that day'}, ${e.then}.` : `The redemption period ${((sf) => (sf ? /* (xs1, CL35-1: counted from DeedOwl's day) */ caHoaPastWords(sf, computedEnd, dayHere) : `ended ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago (${prettyDay(computedEnd)})`))(caHoaPastSafe(d, p, dayHere))}: ${hedge ? e.then.replace('. If no one did', `. ${hedge}. If no one redeemed`) /* (xs1, CL35-7) */ : e.then}.${d.state === 'NV' && (d.kind === 'hoa' || d.kind === 'court') ? nvNextDayNote(computedEnd, dayHere, 'a redemption') : /* (xs1, E15) */ courtRedemption(d) ? stateEndNote(d.state, computedEnd, dayHere) : d.kind === 'irs' ? irsEndHedge(computedEnd, dayHere) : ''}`;
      const textS = (/* (X1c, CX3-F1, CX3-F2; X1e, CLX4-4: before what to mark) */ !asking && courtRedemption(d) ? withRentExt(text, d) : text) + (asking ? '' : soldLine);
      return { key: 'date', days: -daysAgo, label: textS, produces: 'a written answer on whether anyone redeemed, noted in its deal packet', href: `#/deals/packet/${d.id}/dates`, tick: { label: pw ? caThreeTick(pw, !!dayNote) : e.tick!, row: 'Redemption period ends', /* (calows18: a "debt paid" pick's 3-month end isn't written as the end) */ ...(asking || pw || pp ? { noDate: true } : { when: computedEnd }), who: redeemAsk(d) }, answer: true, ...(asking && !certIn ? { record: caCourtNoneRecord(d, p, now), recordLast: true } : {}), advance2: redeemButton(d), ...(pw ? { record2: caOneYearRecord(d, now, pw.year) } : {}), /* (calows25, CL34-1: the step says to wait first, so no answer is the filled main button) */ ...((asking ? clause : dayNote) ? { wait: true } : {}), ...(azLead ? { headSplit: true } : {}), support: [], done: false, urgent: false, text: textS };
    }
    if (winEnd && winEnd < dayHere) {
      const daysAgo = Math.round((new Date(`${dayHere}T12:00:00`).getTime() - new Date(`${winEnd}T12:00:00`).getTime()) / 864e5);
      const pw: PacketData = { ...p, dates: [...p.dates.filter((x) => !sameDate(x, 'Challenge window ends')), { when: winEnd, what: 'Challenge window ends', who: '' }] };
      const e = windowEnded('Challenge window ends', daysAgo, d.kind, d.state)!;
      const late = challenge90Ahead(pw, now);
      const c = challengeEnded(pw, now, e.then, e.tick);
      const text = `The challenge window ended ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago (${prettyDay(winEnd)}, worked out from the deed’s recording): ${c.then}.${d.state === 'NV' && d.kind === 'trustee' ? nvNextDayNote(winEnd, dayHere, 'the time to file a challenge') : ''}`;
      return { key: 'date', days: -daysAgo, label: text, produces: 'a written answer on whether a suit was filed, noted in its deal packet', href: `#/deals/packet/${d.id}/dates`, tick: { label: c.tick!, row: 'Challenge window ends', when: winEnd, who: 'Your title company' }, answer: true, ...(late ? { redate: { label: `Wait for the 90-day limit: move the end to ${prettyDay(late)}`, row: 'Challenge window ends', when: late, /* (waiting is the reader's own step) */ who: 'Me, with my title company' } } : {}), support: [], done: false, urgent: false, text };
    }
    const tasksLeadWithPayoff = stageTasks(d, stage, p, now).find((x) => !x.done)?.key === 'payoff';
    const log = loadLog(`analyzed:${d.id}`);
    const openRow = areasFor(d.kind, liveIn(d)).map((a) => ({ a, r: log.rows[a.key] })).find(({ r }) => r?.open?.trim() && !r.done);
    /* (A payoff being collected leads: an open question never hides its “I was repaid” and “Undo” answers.) */ const collecting = redeemedIn(p) && !ticked(p, REDEEMED_ROW) && tasksLeadWithPayoff;
    /* (X1n, T13-1: a won sale not yet marked paid: the payment step, and what it brings, leads; the question comes after it, as its “Also”) */ const askLater = questionsWait(d, p, stage, now);
    if (openRow && !collecting && !askLater) {
      const q = (openRow.r.open ?? '').trim();
      /* (It says what closes it: the area's tick.) */ const text = `Get an answer to: ${q}${openRow.r.owner?.trim() ? ` (${openRow.r.owner.trim()}).` : /[?!.]$/.test(q) ? '' : '.'} Write the answer under “${openRow.a.title}” in the evidence log, then tick that area to close the question.`;
      return { key: 'open', label: text, produces: `the answer recorded under “${openRow.a.title}” in its evidence log`, href: `#/deals/packet/${d.id}/evidence`, support: [], done: false, urgent: true, text };
    }
    const waiting = p.qa.find((x) => x.q && !x.a);
    if (waiting && !collecting && !askLater) {
      const text = `Get an answer from your ${/* (X1o, CC14-2: "CPA", not "cpa") */ roleWords(d, waiting.role)}: ${waiting.q}`;
      return { key: 'qa-wait', label: text, produces: 'their answer, with the date, in its deal packet', href: `#/deals/packet/${d.id}/pros`, support: [], done: false, urgent: true, text };
    }
  }
  const tasks = stageTasks(d, stage, p, now);
  // An offer's closing marked handled: "It closed" comes first.
  if (stage === 'contract' && wayOf(d) === 'offer' && closingDoneIn(p, now, d)) { const c = tasks.find((x) => x.key === 'close'); if (c) return c; }
  // (The winning bid, while it still needs numbers in Analyze, waits behind the sale's own steps.)
  const t = tasks.find((x) => !x.done && !(stage === 'contract' && x.key === 'won-price' && !x.tick)) ?? tasks.find((x) => !x.done) ?? tasks[tasks.length - 1];
  // Every date it needs is in: what's left is the review for this stage.
  const t1: PlanTask = t.key === 'dates' && !t.done && calendarReady(forCalendar(d, p, stage), stage) ? { ...t, label: `Confirm ${d.name || 'this property'}’s calendar for this stage`, produces: 'a tick on “I checked every deadline for this stage” under Key dates, once each date matches the official notice or contract', text: `Confirm ${d.name || 'this property'}’s calendar for this stage.` } : t;
  // (Under contract with the inspection period open: booking the inspection leads the calendar step, which follows it in a short “Also”.)
  if (stage === 'contract' && wayOf(d) === 'offer' && (t1.key === 'dates' || t1.key === 'inspection-complete') && !t1.done) { const lead = inspectStep(d, p, now, stage); if (lead) return t1.key === 'dates' ? withTail(lead, ` Also: ${t1.label.charAt(0).toLowerCase()}${t1.label.slice(1).replace(/[.?!]$/, '')}.`) : lead; }
  return t1;
}
/** A step with one more sentence after it (the label gets its full stop first). */
const withTail = (t: PlanTask, tail: string): PlanTask => { const join = (w: string) => (/[.!?”)]$/.test(w.trim()) ? w : `${w}.`) + tail; return { ...t, label: join(t.label), text: join(t.text ?? t.label) }; };
/** Under contract on an offer, the inspection period still open (its row dated, not ticked, not yet ended) and the inspection not marked done: the worded step that says to book it, with the roadmap task's link and the row's two answers. Undefined otherwise (a short sale before the lender's approval: its contract dates haven't started). */
const inspectRow = (d: Deal, p: PacketData, now: Date) => p.dates.filter((x) => !x.own && !x.resolved && !!x.when && x.when >= dayOf(d, now) && sameEvent(x, 'Inspection period ends')).sort((x, y) => x.when.localeCompare(y.when))[0];
function inspectStep(d: Deal, p: PacketData, now: Date, stage: DealStage): PlanTask | undefined {
  if (stage !== 'contract' || wayOf(d) !== 'offer') return undefined;
  const today = dayOf(d, now);
  if (d.kind === 'short' && !p.dates.some((x) => sameDate(x, 'Approval notice received') && !!x.when && x.when <= today)) return undefined;
  const row = inspectRow(d, p, now);
  const t0 = row ? stageTasks(d, stage, p, now).find((t) => t.key === 'inspection-complete' && !t.done) : undefined;
  if (!row || !t0) return undefined;
  const days = Math.round((Date.parse(`${row.when}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5);
  const n = d.name || 'this property';
  const label = days <= 1
    ? `The inspection period for ${n} ends ${days === 0 ? 'today' : 'tomorrow'} (${prettyDay(row.when)}): finish your inspections and decide before it ends. Once you’ve decided to go ahead, mark it handled; if you cancel, do it in writing in time, as your contract allows*`
    : `Book the inspection for ${n} now: the inspection period ends in ${days} days (${prettyDay(row.when)}). Then decide before that day`;
  return { ...t0, label, text: `${label}.`, produces: 'the report, repair bids and your decision before the deadline: go ahead, ask for repairs or credits, or cancel in writing; the “going ahead” button also marks the inspection task in your plan', ...(days <= 7 ? { days, urgent: days <= 1 } : {}), tick: { label: 'I inspected and I’m going ahead: mark it handled', row: row.what, step: 'inspect' }, advance2: { stage: 'passed', label: 'I cancelled in writing: mark it passed' } };
}
