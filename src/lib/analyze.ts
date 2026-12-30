import { workStorage as localStorage } from './workStorage';
import { getMyState } from './myState';
import type { SaleType } from '../types';
import { removeLog } from './evidence';
import { forgetRoadmapDeal } from './roadmapDeals';
import { irsWithoutRedemption, removePacket } from './dealPacket';
import { loadOwned, saveOwned } from './owned';
// Analyze a Deal (step 6): the visitor describes a deal (state, county, kind of sale, plan) and gets the checklist for
// that sale in that state. Every rule here comes from the Learn lessons and their sources. Deals are kept in this browser.
import { COUNTY_OFFICES } from './countyOffices';
import { navigate } from './nav';
import { countyName, stateByCode, type StateCode } from './regions';

export type SaleKind = 'listing' | 'reo' | 'short' | 'trustee' | 'taxSale' | 'lien' | 'court' | 'hoa' | 'irs';
export type Plan = 'flip' | 'rent' | 'commercial' | 'lien';

export interface SaleKindInfo {
  key: SaleKind;
  label: string;
  /** States where this kind of sale applies; all four when omitted. */
  states?: StateCode[];
  /** How it's labeled in a given state, when that differs. */
  labelIn?: Partial<Record<StateCode, string>>;
}

export const SALE_KINDS: SaleKindInfo[] = [
  { key: 'listing', label: 'Regular listing (agent or owner)' },
  { key: 'reo', label: 'Bank-owned or government home (REO, HUD)' },
  { key: 'short', label: 'Short sale (the seller’s lender must approve)' },
  { key: 'trustee', label: 'Trustee sale (foreclosure auction)' },
  { key: 'taxSale', label: 'County tax sale (the property)', states: ['NV', 'CA', 'UT', 'TX'] },
  { key: 'lien', label: 'Tax lien sale', states: ['AZ', 'NV'], labelIn: { NV: 'SID lien certificate', AZ: 'Tax lien sale (lien certificate)' } },
  { key: 'court', label: 'Sheriff’s or court sale' },
  { key: 'hoa', label: 'HOA foreclosure', states: ['NV', 'CA', 'TX'] },
  { key: 'irs', label: 'IRS sale' },
];

export const kindsFor = (st: StateCode) => SALE_KINDS.filter((k) => !k.states || k.states.includes(st));
export const kindLabel = (k: SaleKindInfo, st: StateCode) => k.labelIn?.[st] ?? k.label;

export const PLANS: { key: Plan; label: string }[] = [
  { key: 'flip', label: 'Fix and flip (fix and sell)' },
  { key: 'rent', label: 'Buy and hold (keep and rent)' },
  { key: 'commercial', label: 'Commercial income' },
  { key: 'lien', label: 'Hold the lien for interest' },
];

/** Plans that make sense for a kind of sale (a lien can only be held for interest). */
export const plansFor = (kind: SaleKind): Plan[] => (kind === 'lien' ? ['lien'] : ['flip', 'rent', 'commercial']);

/**
 * Where a saved deal stands in the real world. It picks the deal's next action and task list in My plan: a new
 * candidate is researched first, and the accepted-offer deadlines only come in once it's under contract.
 */
export type DealStage = 'researching' | 'offer' | 'contract' | 'closed' | 'owned' | 'passed';
export const DEAL_STAGES: DealStage[] = ['researching', 'offer', 'contract', 'closed', 'owned', 'passed'];
export const isDealStage = (v: unknown): v is DealStage => DEAL_STAGES.includes(v as DealStage);

export interface Deal {
  id: string;
  name: string;
  state: StateCode;
  county: string;
  kind: SaleKind;
  plan: Plan;
  notes: string;
  done: string[];
  updatedAt: string;
  /** Set by the buyer; deals saved before stages existed have none, and My plan works one out (dealStage.ts). */
  stage?: DealStage;
  /** Explicit confirmation for this property, not the visitor's general browsing area. */
  locationConfirmed?: boolean;
  /** Saved during paper practice: an analysis to learn from, not a property you're buying. My plan never picks it
   *  on its own; choose it in My plan to work on it. */
  practice?: boolean;
  /** The county was picked for this property (not just your area's or the state's starting county). */
  countyChosen?: boolean;
  /** Whether the investor lives in one unit of this 2-to-4-unit building ('live') or doesn't live there ('rent'). */
  home?: 'live' | 'rent';
  /** The answer was filled in from Decide (not chosen for this property yet). */
  homeFrom?: 'plan';
  /** Passed after it was won (a missed payment, not a lost bid), or after it was bought (a sale set aside). */
  passedFrom?: 'won' | 'owned';
  /** The day it was passed (with passedFrom). */
  passedOn?: string;
}

export interface CheckItem {
  id: string;
  text: string;
  href?: string;
}

export interface CheckGroup {
  title: string;
  items: CheckItem[];
}

/** A Utah association's foreclosure: a trustee sale or a court sale; mortgages recorded before its notice of lien, and taxes, rank ahead (57-8a-301(4), 57-8-44(4)). */
const UT_HOA_NOTE = 'If this is an HOA’s or condo association’s foreclosure, any first or second mortgage recorded before the association’s notice of lien, and property taxes, generally stay with the home (Utah Code 57-8a-301(4), 57-8-44(4)). Read the Utah HOA guide before you bid.';

const AUCTIONS: SaleKind[] = ['trustee', 'taxSale', 'lien', 'court', 'hoa', 'irs'];

/** The checklist for a deal: what to confirm, research, and plan for, in this state and county. */
export function checklistFor(d: Pick<Deal, 'state' | 'county' | 'kind' | 'plan'>, o: { liveIn?: boolean } = {}): CheckGroup[] {
  const st = d.state;
  const state = stateByCode(st)!.name;
  const offices = COUNTY_OFFICES[`${st}/${d.county}`];
  const place = countyName(d.county);
  const auction = AUCTIONS.includes(d.kind);
  const groups: CheckGroup[] = [];

  // 1. The sale itself
  const sale: CheckItem[] = [];
  if (d.kind === 'listing') {
    // A commercial building: the home-sale disclosure rules and the state's residential contract forms don't apply.
    const commercialListing = d.plan === 'commercial';
    if (commercialListing) sale.push({ id: 'commercial-contract', text: 'A commercial building isn’t sold on the state’s home-sale forms, and the home seller-disclosure rules generally don’t apply. Ask your broker and a real estate attorney which contract you’ll sign and what it lets you inspect, review and cancel by each deadline.*', href: '#/learn/strategies/apartments-and-commercial' });
    sale.push({ id: 'offer-contingent', text: 'Consider making your offer contingent on financing (if you’re borrowing) and a satisfactory inspection, with deadlines you can meet: what fits depends on your situation and risk tolerance.', href: '#/learn/negotiate' });
    if (st === 'NV' && !commercialListing) sale.push({ id: 'nv-disclosure', text: 'Nevada: for most home sales, the seller must give you the disclosure form at least 10 days before closing (when the home is conveyed to you; NRS 113.130); some sales are exempt, such as a trustee’s foreclosure sale, a builder’s first sale or a sale between relatives (NRS 113.130(2)). If it doesn’t arrive by then, you can cancel at any time before closing without penalty (NRS 113.150(1)). If it discloses a defect whose repair your contract doesn’t already limit, you have 4 working days to cancel by a written, notarized notice served on escrow (NRS 113.150(2), (3)).' });
    if (st === 'CA' && !commercialListing) sale.push({ id: 'ca-tds', text: 'California: for a home of 1 to 4 units or a condo, most sellers must give you the Transfer Disclosure Statement before closing (Civil Code 1102, 1102.3). If it arrives after you sign your offer, you can cancel in writing within 3 days after it’s handed to you, or 5 days after it’s mailed, or after it’s sent electronically if you and the seller agreed to handle the sale electronically. It can’t be waived, even in an as-is sale (Civil Code 1102(c), 1102.1(a)).' });
    // (X1d: the Commercial income plan can be a duplex to a fourplex, which the TDS still covers; 5 or more units aren't.)
    if (st === 'CA' && commercialListing) sale.push({ id: 'ca-commercial-tds', text: 'California: if the building has 1 to 4 dwelling units (a duplex to a fourplex), the Transfer Disclosure Statement rules still apply: most sellers must give it before closing, and if it arrives after you sign your offer, you can cancel in writing within 3 days after it’s handed to you, or 5 days after it’s mailed, or after it’s sent electronically if you and the seller agreed to handle the sale electronically (Civil Code 1102, 1102.3; Business and Professions Code 10018.08). A building of 5 or more units isn’t covered (Business and Professions Code 10018.07, 10018.08).' });
    if (st === 'AZ') sale.push({ id: 'az-disclosure', text: 'Arizona: sellers must disclose specific items, such as soil remediation they know about. For a seller of five or fewer parcels of unsubdivided land in an unincorporated area of the county (outside city or town limits), and a subsequent seller of a qualifying parcel, A.R.S. 33-422 requires an affidavit of disclosure at least 7 days before transfer, with 5 days to cancel after receipt. The statute excludes trustees at trustee sales and sheriffs at execution sales. Ask your agent or attorney whether your transaction qualifies. No Arizona law requires a general seller’s disclosure form for a home resale; the form many Arizona purchase contracts call for is a contract term, so check your contract for its deadline.*' });
    if (st === 'TX' && !commercialListing) sale.push({ id: 'tx-disclosure', text: 'Texas: for a single-family home, most sellers must give you the Seller’s Disclosure Notice (Property Code 5.008). If it comes after you sign, the TREC contract lets you end it within 7 days. For a fee, the contract’s option period lets you end it for any reason; the deadline is strict.' });
    if (st === 'TX' && !commercialListing) sale.push({ id: 'tx-water', text: 'Texas (not on TREC’s condominium contract, which has no water paragraph): ask your agent which box in paragraph 7I of the TREC contract applies to the Seller’s Water Disclosure (groundwater and surface water rights). If box 7I(2) is checked (you haven’t received it yet), read it when it comes and record the delivery date: you can end the contract within 7 days after you receive it, or before closing if that comes first, and if it never comes you can end it before closing. If box 1 (already received) or box 3 (not required, because every statement in 7I(3) is true) is checked, there’s no new termination window; for box 3, record why.', href: '#/learn/negotiate' });
    if (st === 'UT' && !commercialListing) sale.push({ id: 'ut-disclosure', text: 'Utah: under the state purchase contract, the seller gives a property condition disclosure by the Seller Disclosure Deadline, and you can cancel by the Due Diligence Deadline. Sellers must disclose methamphetamine contamination they know about.' });
    const hoa: Record<StateCode, string> = {
      NV: 'Condo or HOA home: read the resale package; you can cancel in writing until midnight of the fifth day after you get it (NRS 116.4109).',
      CA: 'Condo or HOA home: get the governing documents, budget, reserves and rental limits before you commit (Civil Code 4525).',
      AZ: 'Condo or HOA home: the association’s rules, budget, reserves and any lawsuits must reach you within 10 days. With 50 or more homes or units, the association sends them after the seller’s notice of the accepted offer; in a planned community with fewer than 50 homes or a condo with fewer than 50 units, the seller sends them after accepting your offer; the association’s fee is capped at $400 (A.R.S. 33-1806; condos 33-1260).',
      UT: 'Condo or HOA home: the seller must give you the association’s recorded governing documents and a link to the state’s educational materials for HOA buyers before closing (Utah Code 57-8a-105.1, 57-8-6.1).',
      TX: 'Condo or HOA home: get the resale certificate and the association’s rules, budget and fees before the deadline in the HOA addendum (Property Code 207.003 for a subdivision HOA, 82.157 for a condo). Ask your agent which TREC addendum your contract uses.',
    };
    // A commercial building's association, if any, isn't the homeowners' association these rules are written for.
    if (!commercialListing) sale.push({ id: 'hoa-docs', text: hoa[st] });
    // The lead rule covers housing (40 CFR 745.103 "target housing"): apartments yes, offices, stores and industrial space no.
    sale.push({ id: 'lead', text: (commercialListing ? 'Apartments (housing, not offices, stores or industrial space) b' : 'B') + 'uilt before 1978: in most sales you get a lead-paint pamphlet and 10 days to test for lead-based paint, unless you waive it.' });
  }
  if (d.kind === 'reo') {
    sale.push({ id: 'reo-asis', text: d.plan === 'commercial' ? 'Expect an as-is sale: the seller usually won’t repair. Inspect within the contract’s window.' : 'Expect an as-is sale: the seller usually won’t repair. Inspect within the contract’s window (10 days on Fannie Mae’s contract).', href: '#/bank-owned' });
    if (d.plan !== 'commercial') sale.push({ id: 'reo-hud', text: 'HUD homes: bid through a HUD-registered broker, and check when the first bidding period for owner-occupants ends, since investors bid after it.' });
    if (st === 'NV' && d.plan !== 'commercial') sale.push({ id: 'nv-reo-disclosure', text: 'Nevada: ask for the seller’s disclosure form in your offer. A bank’s resale generally isn’t exempt, though some banks say it is;* if a required form doesn’t arrive at least 10 days before closing, you can cancel before closing without penalty (NRS 113.150(1)), and if it discloses a defect whose repair your contract doesn’t already limit, you have 4 working days to cancel by a written, notarized notice served on escrow, or on the seller or the seller’s agent if there’s no escrow (NRS 113.150(2), (3)). Condo or HOA home: you can cancel in writing until midnight of the fifth day after you get the resale package (NRS 116.4109), unless the sale is exempt, such as one by a government agency like HUD or VA, a court-ordered sale or a foreclosure (NRS 116.4101(2)).' });
    // (X1d: California, Civil Code 1102.2(c), (j); Texas, Property Code 5.008(e)(4), (9).)
    if (st === 'CA') sale.push({ id: 'ca-reo-disclosure', text: `California: ${d.plan === 'commercial' ? 'if the building has 1 to 4 dwelling units (a duplex to a fourplex; 5 or more aren’t covered, Business and Professions Code 10018.08), the Transfer Disclosure Statement rules apply, but ' : ''}a lender reselling a home it took back at a foreclosure sale or by a deed in lieu, and a government agency such as HUD or the VA, don’t have to give the Transfer Disclosure Statement (Civil Code 1102.2(c), (j)); whether a Fannie Mae or Freddie Mac resale is exempt is a legal question.* Ask in your offer what the seller will disclose, and use your inspection period.` });
    if (st === 'TX' && d.plan !== 'commercial') sale.push({ id: 'tx-reo-disclosure', text: 'Texas: a lender reselling a home it took back at a foreclosure sale or by a deed in lieu, and a government agency such as HUD, don’t have to give the Seller’s Disclosure Notice (Property Code 5.008(e)(4), (9)). Use your option period to inspect.' });
    if (st === 'NV' && d.plan !== 'commercial') sale.push({ id: 'reo-firstlook', text: 'Nevada Fannie Mae homes: for the first 30 days, only owner-occupants (buyers who will live there), public entities and some nonprofits can make offers; investors can offer after that. If you’ll live in one unit of a 2-to-4-unit building as your main home, check the listing’s terms: you may count as an owner-occupant.*' });
  }
  if (d.kind === 'short') {
    sale.push({ id: 'short-approval', text: 'Every lienholder must approve the sale in writing before closing. Until then the price isn’t settled, and approval can take months. Ask your agent how long the file has been open and how many liens there are.', href: '#/short-sales' });
    sale.push({ id: 'short-foreclosure', text: 'Ask whether a foreclosure sale is posted. A lender’s approval doesn’t stop it by itself: get written word from the lender or its attorney that the sale is postponed or called off, and keep it.' });
    sale.push({ id: 'short-dates', text: `Put every date on one calendar: the approval deadline, ${st === 'TX' ? 'your option or inspection period' : 'your inspection (due-diligence) period'}, your loan approval and the lender’s closing deadline. Ask your agent when you can end the contract while you wait, and whether you’d get your earnest money back.` });
    if (st === 'NV' && d.plan !== 'commercial') sale.push({ id: 'nv-short-disclosure', text: 'Nevada: for most home sales, including a short sale, the homeowner must give you the seller’s disclosure form at least 10 days before closing; if it doesn’t arrive by then, you can cancel before closing without penalty (NRS 113.130, 113.150(1)), and if it discloses a defect whose repair your contract doesn’t already limit, you have 4 working days to cancel by a written, notarized notice served on escrow, or on the seller or the seller’s agent if there’s no escrow (NRS 113.150(2), (3)). Condo or HOA home: you can cancel in writing until midnight of the fifth day after you get the resale package (NRS 116.4109).' });
    // (X1d: an owner's short sale isn't exempt in California (Civil Code 1102.2) or Texas (Property Code 5.008(e)).)
    if (st === 'CA') sale.push({ id: 'ca-short-tds', text: `California: ${d.plan === 'commercial' ? 'if the building has 1 to 4 dwelling units (a duplex to a fourplex; 5 or more aren’t covered, Business and Professions Code 10018.08), ' : ''}a short sale by the owner isn’t exempt, so ask for the Transfer Disclosure Statement with your offer. If it arrives after you sign, you can cancel in writing within 3 days after it’s handed to you, or 5 days after it’s mailed, or after it’s sent electronically if you and the seller agreed to handle the sale electronically (Civil Code 1102.3).` });
    if (st === 'TX' && d.plan !== 'commercial') sale.push({ id: 'tx-short-disclosure', text: 'Texas: a short sale by the owner of a home with one dwelling unit isn’t exempt, so the seller owes you the Seller’s Disclosure Notice (Property Code 5.008). If you sign before getting it, you can end the contract for any reason within 7 days after you receive it (5.008(f)).' });
    if (st === 'TX') sale.push({ id: 'tx-short', text: 'Texas: with the TREC Short Sale Addendum (form 45-2), the contract binds you when signed and the earnest money and option fee are due on time, but neither side has to perform until every lienholder approves (45-2, C). For performance, the effective date becomes the day the seller tells you of the approval (the Amended Effective Date, 45-2, D). Your option period starts when you both sign and keeps running while you wait for the lender; when it ends depends on how paragraph 5’s days are counted after the Amended Effective Date* (45-2, F). Have your agent write out the exact dates. If approval doesn’t come by the addendum’s date, the contract ends and your earnest money is refunded; extend that date in writing if needed.' });
    sale.push({ id: 'short-team', text: 'Your agent tracks the lender’s answer. Ask the title company to confirm every lien is in the approval, and a real estate attorney if a foreclosure sale is posted or the approval letter has conditions you don’t understand.', href: '#/pros/attorney' });
  }
  // (A sealed-bid county sale, Eureka's: the bid and full payment are due the day before.)
  const sealed = d.kind === 'taxSale' && st === 'NV' && /^Sealed-bid only/.test(offices?.taxSale?.note ?? '');
  if (auction) sale.push({ id: 'confirm-sale', text: sealed ? `${place}’s tax sale is sealed-bid: one bid per parcel on the county’s form, with full payment enclosed, must reach the Treasurer’s office by the deadline in the notice, usually 4 p.m. the day before the sale; the office is open Monday to Thursday except holidays, so if it’s closed that day the deadline may be earlier* (by USPS, FedEx, UPS or by hand). Put each bid in its own envelope, marked with the parcel number (APN): if one envelope holds more than one bid, the county rejects all of them. Confirm the dates in the current notice first.` : 'Confirm the sale with the official seller the day before: sales are often postponed, paid off or cancelled.' });
  if (d.kind === 'trustee') {
    if (st === 'NV') sale.push({ id: 'nv-trustee', text: 'Nevada: the sale comes at least 3 months after the notice of default; the notice of sale is posted 20 days before. Ask the trustee how and when you must pay. After the sale, a lawsuit can still void it for 30 days after the trustee’s deed is recorded (90 days after the sale for anyone not properly notified, NRS 107.080(5), (6)): ask your title company before you spend on repairs.', href: '#/playbooks/foreclosure' });
    if (st === 'CA') sale.push({ id: 'ca-trustee', text: 'California: bring proof you can pay the full bid in cash or cashier’s checks. On homes of one to four units, eligible bidders have 15 days after the sale to say they’ll bid, and up to 45 days to make that bid (Civil Code 2924m), so it isn’t final right away.' });
    if (st === 'AZ') sale.push({ id: 'az-trustee', text: 'Arizona: if you win, you pay the full bid by 5 p.m. the next business day.' });
    if (st === 'TX') sale.push({ id: 'tx-trustee', text: 'Texas: trustee sales happen on the first Tuesday of the month, between 10 a.m. and 4 p.m., with at least 21 days’ notice (Property Code 51.002). You pay when the bid is accepted, as the trustee directs. After a mortgage foreclosure the owner can’t buy it back; after a property tax loan foreclosure they can (Tax Code 32.06(k), (k-1)).' });
    if (st === 'UT') sale.push({ id: 'ut-trustee', text: 'Utah: your bid can’t be withdrawn, you pay as the trustee directs, and the trustee’s deed has no right of redemption.' });
    if (st === 'UT') sale.push({ id: 'ut-hoa-trustee', text: UT_HOA_NOTE, href: '#/playbooks/uthoa' });
  }
  if (d.kind === 'taxSale') {
    if (st === 'NV') sale.push({ id: 'nv-tax', text: 'Nevada: the Treasurer sells by quitclaim deed, and the owner and others the law lists (such as a lender) can pay off until close of business on the third business day before the sale (NRS 361.585). Some liens can survive, and anyone claiming the land can sue to recover it for 2 years after the Treasurer’s deed (NRS 361.600), so title insurance may be hard to get at first:* ask a title company before you remodel. Before you bid, ask the Treasurer whether a city, town or county filed a special improvement district (SID) affidavit on the parcel (it can be filed until the third business day before the sale, so ask again then): if one was and you win, you must pay the SID amount to that city, town or county within 20 days after the sale or the sale is void (NRS 361.595(6)). The affidavit is for an SID assessment that was already sold with a certificate of sale (NRS 271.560); you can also search the County Recorder’s records for one on the parcel*. Any other unpaid SID assessment stays on the property after a tax sale (NRS 271.420(3)): ask the city, town or county that collects it for the balance, and count it in your costs.', href: '#/playbooks/tax' });
    if (st === 'CA') sale.push({ id: 'ca-tax', text: 'California: the county tax collector sells tax-defaulted property as-is; the county isn’t responsible for other liens or easements. The owner can still pay off the taxes and redeem until the close of business on the last business day before the sale starts (Revenue and Taxation Code 3707), so a parcel can drop out of the sale late. Once you pay the full price, the tax collector gives you a tax deed (the tax collector’s deed, R&T 3708). Read the tax collector’s terms for deposits and payment.' });
    if (st === 'TX') sale.push({ id: 'tx-tax', text: 'Texas: a sheriff or constable sells the property after a court judgment, on the first Tuesday of the month. In counties of 250,000 or more, and smaller ones that have adopted the rule, you need the tax office’s statement that you owe no delinquent taxes (Tax Code 34.015) or, where the county uses it, a bidder registration (Tax Code 34.011). The owner can redeem for 180 days, or 2 years if it was a homestead, land designated for agricultural use or a mineral interest, counted from the day the deed is filed (34.21). Check which applies in the judgment and the appraisal district record before you bid.' });
    if (st === 'UT') sale.push({ id: 'ut-tax', text: 'Utah: the county auditor holds the sale in May or June; a bid must cover the taxes, penalties, interest and costs.' });
  }
  if (d.kind === 'lien') {
    if (st === 'AZ') sale.push({ id: 'az-lien', text: 'Arizona: liens are sold in February. You bid the interest rate down from 16% a year; the owner can pay you off any time. After three years (and within ten) you can go to court for a deed. Or, if you or the owner ask and the property is likely to sell for more than $2,500 above what’s owed, the court must order an auction instead, and you’re paid in cash (A.R.S. 42-18204).', href: '#/learn/forced-sales' });
    if (st === 'NV') sale.push({ id: 'nv-sid', text: 'Nevada SID lien certificates earn 1% a month simple interest on the price until paid (NRS 271.610); confirm the terms on the Treasurer’s notice of sale. Read how they work before you buy.', href: '#/playbooks/sid' });
  }
  if (d.kind === 'court') {
    const r: Record<StateCode, string> = {
      NV: 'Nevada: after a sheriff’s execution sale you get a certificate of sale, not the deed. For 1 year the former owner, or a creditor with a later judgment or mortgage lien, can redeem (NRS 21.200, 21.210), and whoever lives there may generally keep using the property until then (NRS 21.240)*. Repairs aren’t repaid if someone redeems, so remodeling before the year ends puts that money at risk.',
      // (X1c, CLX3-3: a certificate of sale first, as Nevada's line says, in each state's own law.)
      CA: 'California: after a judicial foreclosure sale, only when the court’s judgment allows the lender to seek a deficiency (the notice of sale then says the sale is subject to redemption; if it doesn’t say so, there’s no redemption period), the owner can redeem for 3 months if the sale paid the debt, or 1 year if it didn’t (CCP 729.010, 729.030). If it is, you get a certificate of sale, not the deed, until the period ends (CCP 729.040). Secure and maintain it: a redemption repays reasonable upkeep and repairs (CCP 729.060), but remodeling before it ends puts that money at risk if someone redeems*.',
      AZ: 'Arizona: after a judicial foreclosure sale you get a certificate of sale, not the deed. The owner can redeem for 6 months, or 30 days if the judgment found it both abandoned and not used mainly for farming or grazing. Then junior lienholders can redeem in turn, 5 days each (A.R.S. 12-1282), and the sheriff gives the deed only after every period (12-1286). Rents you collect meanwhile are yours, credited against the redemption price (12-1288). Repairs aren’t repaid*, so remodeling before then puts that money at risk.',
      UT: 'Utah: after a sheriff’s sale you get a certificate of sale, not the deed (URCP 69B(i)). The owner, or a creditor with a junior lien, can redeem for 180 days (URCP 69C(b), (d)), and you’re entitled to the deed after that (69C(h)). Repairs and upkeep are repaid, plus 6%, only if you record notice of them with the county recorder (69C(e)); rents you collect meanwhile are credited against the redemption price (69C(i)).',
      TX: 'Texas: after a sheriff’s or constable’s execution sale, the owner has no right to redeem, but you get only what the debtor owned, so liens ahead of the judgment stay.',
    };
    sale.push({ id: 'court-redeem', text: r[st] });
    // (X1d: Arizona and Utah HOA foreclosures have no sale type of their own: they're court sales (and in Utah also trustee sales).)
    if (st === 'AZ') sale.push({ id: 'az-hoa-court', text: 'If this is an HOA’s foreclosure, the recorded first mortgage or first deed of trust, and property taxes, generally stay with the home (A.R.S. 33-1807(C); condominiums 33-1256(C)). Read the Arizona HOA guide before you bid.', href: '#/playbooks/azhoa' });
    if (st === 'UT') sale.push({ id: 'ut-hoa-court', text: UT_HOA_NOTE, href: '#/playbooks/uthoa' });
  }
  if (d.kind === 'hoa' && st === 'NV') sale.push({ id: 'nv-hoa', text: 'Nevada HOA foreclosures: the former owner, or a lender whose recorded loan ranked below the HOA’s lien, can redeem for 60 days (NRS 116.31166(3)). Check with a title company whether the first loan survives.', href: '#/playbooks/hoa' });
  if (d.kind === 'hoa' && st === 'NV') sale.push({ id: 'nv-hoa-paid', text: 'Search the county Recorder for a recorded payment of the HOA’s super-priority amount (up to 9 months of regular dues, plus any exterior upkeep, nuisance-abatement or water- or sewage-leak charges the HOA incurred on the unit and capped collection costs, NRS 116.3116(3), (5)). If the lender paid at least 5 days before the sale, you’d buy the home with the first mortgage still on it (NRS 116.31166(1), 116.31164(2)); ask your title company whether the recorded payment covered the whole amount.* No recorded payment doesn’t prove the loan is gone: an offer the HOA refused can also keep it.*', href: '#/playbooks/hoa/steps' });
  if (d.kind === 'hoa' && st === 'NV') sale.push({ id: 'nv-hoa-gse', text: 'Ask your title company or attorney whether Fannie Mae or Freddie Mac owns the first loan. If so, it generally survives the HOA sale while they are under federal conservatorship, unless the FHFA consented (12 U.S.C. 4617(j)(3)).*', href: '#/playbooks/hoa/what-survives' });
  if (d.kind === 'hoa' && st === 'NV') sale.push({ id: 'nv-hoa-wait', text: 'Plan the 60-day redemption period into your timeline: a redemption repays upkeep and repairs to the HOA’s standards, not upgrades or renovations (NRS 116.31166(3)).', href: '#/playbooks/hoa/steps' });
  if (d.kind === 'hoa' && st === 'CA') sale.push({ id: 'ca-hoa', text: 'California HOA sales: an HOA can foreclose only when unpaid assessments reach $1,800 or are more than 12 months late (Civil Code 5720). A first deed of trust recorded before the HOA’s notice usually stays (Civil Code 5680), and after a nonjudicial HOA sale the home can be redeemed for 90 days (Civil Code 5715).', href: '#/playbooks/cahoa' });
  if (d.kind === 'hoa' && st === 'TX') {
    sale.push({ id: 'tx-hoa-type', text: 'Texas: read the recorded declaration first. It decides whether this is a subdivision HOA (Property Code 209) or a condominium association (82); a townhome can be either.', href: '#/playbooks/txhoa' });
    sale.push({ id: 'tx-hoa-redeem', text: 'Subdivision: the owner, or a lender after 90 days, can redeem until 180 days after the HOA mails notice of the sale, and you can’t sell to anyone else until then (209.011). Condominium: the owner can redeem until 90 days after the sale and repays your bid plus 6% a year, and you can’t sell to anyone else until then either (82.113(g)). Ask a title company whether the first loan survives.' });
  }
  if (d.kind === 'irs') sale.push(irsWithoutRedemption(d) ? { id: 'irs-redeem', text: 'A court-ordered IRS sale follows its order, which may allow no redemption.* Confirm it in the order and the notice of sale.', href: '#/learn/forced-sales' } : { id: 'irs-redeem', text: 'IRS sales: for 180 days the owner, or anyone with an interest or lien, can buy it back by paying your price plus 20% a year, compounded daily, so you can’t count on keeping it until then.', href: '#/learn/forced-sales' });
  if (offices?.taxSale && d.kind === 'taxSale') sale.push({ id: 'county-sale-page', text: d.state === 'NV' && d.county === 'Eureka' ? `Read ${place}’s tax sale page: the sealed-bid form, when the bid and full payment are due, and what the deed promises.` : `Read ${place}’s tax sale page: dates, deposit, payment deadline and what the deed promises.`, href: offices.taxSale.url });
  // A lien certificate: the county's special assessment sale page (not its tax sale, which sells deeds), else ask.
  if (d.kind === 'lien' && offices?.specialAssessment) sale.push({ id: 'county-sale-page', text: `Read ${place}’s special assessment (SID) sale page: sale dates, how a buyer is chosen, the payment deadline and the owner’s time to redeem.`, href: offices.specialAssessment.url });
  // Other Nevada counties: ask the treasurer (its tax sale sells deeds). Clark: the sale guide item above already
  // links its SID guide, so no second link.
  else if (d.kind === 'lien' && st === 'NV' && offices?.treasurer && d.county !== 'Clark') sale.push({ id: 'county-sale-page', text: `Ask ${place}’s treasurer whether it holds special improvement district (SID) lien sales, and get its rules: its tax sale sells deeds, not liens.`, href: offices.treasurer.url });
  else if (d.kind === 'lien' && st === 'NV') { /* Clark: no duplicate link */ }
  else if (d.kind === 'lien' && offices?.taxSale) sale.push({ id: 'county-sale-page', text: `Read ${place}’s lien sale page: dates, deposit, payment deadline and the owner’s time to redeem.`, href: offices.taxSale.url });
  if (sale.length) groups.push({ title: 'The sale', items: sale });

  // 2. Research the property
  const research: CheckItem[] = [];
  if (d.kind !== 'lien') {
    research.push({ id: 'title', text: 'Order a title search: who owns it, and which liens would stay with the property.', href: '#/pros/title' });
    research.push({ id: 'condition', text: auction ? 'Look at the condition from the street, since you usually can’t go inside, and budget for surprises.' : 'Get an inspection and a repair estimate.', href: '#/pros/inspector' });
    research.push({ id: 'flood', text: 'Check flood, hazard and environmental records.', href: '#/learn/tools' });
  }
  const taxOffice = st === 'TX' ? 'tax assessor-collector' : 'treasurer';
  const records = st === 'TX' ? 'county clerk' : 'recorder';
  research.push({ id: 'taxes', text: `Check the tax bill and any unpaid taxes${offices?.treasurer ? ` with ${place}’s ${taxOffice}` : ` with the county ${taxOffice}`}.`, href: offices?.treasurer?.url ?? '#/find-deals' });
  if (offices?.recorder) research.push({ id: 'recorded', text: `Read the recorded documents (deeds, loans, liens, notices) at ${place}’s ${records}.`, href: offices.recorder.url });
  if (auction) research.push({ id: 'bankruptcy', text: 'Check whether the owner has filed for bankruptcy, which can stop a sale.', href: '#/learn/tools' });
  groups.push({ title: 'Research the property', items: research });

  // 3. Money and plan
  const money: CheckItem[] = [];
  money.push({ id: 'numbers', text: d.plan === 'lien' ? 'Work out what the lien earns per year, counting the wait to be paid (calculator below).' : `Set your maximum ${auction ? 'bid' : 'price'} with every cost counted (calculator below). Past it, the deal no longer meets your own numbers.` });
  money.push({ id: 'funds', text: sealed ? 'Have the full payment ready to enclose with your bid: a money order, a cashier’s check or a card (2.5% card fee). A card is charged only when your bid wins: keep the full bid plus the 2.5% fee available until then, because a declined card gives the parcel to the next-highest bidder.' : d.kind === 'lien' && st === 'NV' ? `Have the money ready: in Clark and Washoe, SID certificate buyers pay by 10:00 a.m. Nevada time the day after the sale (the next business day in Clark), and a city’s sale sets its own deadline, in the forms the Treasurer’s sale notice lists${d.county === 'Clark' ? ' (Clark takes cash, a cashier’s check or a money order)' : ''}.` : auction && st === 'NV' && d.kind === 'trustee' ? 'Have the full bid ready at the sale, usually in cashier’s checks: each trustee sets its own terms, so read the notice of sale.*' : auction && st === 'NV' && d.kind === 'hoa' ? 'Have certified funds for the full bid ready at the sale: Nevada HOA sales go to the highest cash bidder (NRS 116.31164(6)(b)), so payment is usually due at the sale.*' : auction && st === 'NV' && d.kind === 'court' ? 'Have the money ready at the sale: the sheriff’s notice of sale gives the terms and the forms of payment accepted.*' : auction && st === 'NV' && d.kind === 'taxSale' ? (d.county === 'Clark' ? 'Have the money ready: in Clark, the full price is due by 1:00 p.m. on the sale day (4:30 p.m. for parcels re-auctioned at 2:00 p.m.), in certified funds, a wire, a money order or cash.' : d.county === 'Washoe' ? 'Have the money ready: in Washoe, a $500 deposit when you win and the balance by 5:00 p.m. Nevada time the day after the sale, in cash, a cashier’s check, a certified check or a money order.' : 'Have the money ready by the deadline in the Treasurer’s sale notice, or the online auction’s terms of sale, in the forms it accepts.') : auction ? 'Have the money ready: many auctions want full payment in cash or certified funds (such as a cashier’s check) at the sale itself, and others by a deadline soon after; your sale guide and the official notice give the exact deadline.' : 'Get pre-approved, or have proof of funds, before you offer.', href: '#/pros/lender' });
  if (d.plan === 'flip') {
    money.push({ id: 'arv', text: 'Base your resale value on sold homes already in finished condition, not asking prices.' });
    money.push({ id: 'contractor', text: st === 'TX' ? 'Get written bids with a scope and payment schedule. Texas has no state license for general contractors or remodelers: check the trade licenses (electrician, plumber, air conditioning) for that work, the city’s registration and permits, insurance and references.' : `Get a bid from a contractor licensed in ${state}, and check permits with the building department.`, href: '#/pros/contractor' });
  }
  // Living in one unit of a 2-to-4-unit building: the same items, for the unit you live in and the ones you rent.
  if (d.plan === 'rent' && o.liveIn) {
    money.push({ id: 'rent', text: 'Check the other units’ rent against nearby rentals, then compare your monthly cost after that rent with what you pay to live where you are now.' });
    money.push({ id: 'landlord', text: `Read ${state}’s landlord-tenant rules before you rent out the other units.` });
    money.push({ id: 'insurance', text: 'Get an insurance quote before you commit (tell the insurer you’ll live in one unit and rent the others).', href: '#/pros/insurance' });
  } else if (d.plan === 'rent') {
    money.push({ id: 'rent', text: 'Check the rent against HUD’s Fair Market Rents and nearby rentals, and count vacancy, repairs and management.', href: '#/learn/tools' });
    money.push({ id: 'landlord', text: st === 'CA' ? 'California limits most rent increases to 10%, or 5% plus inflation if lower, in 12 months. Check whether your property is covered.' : `Read ${state}’s landlord-tenant rules before you rent it out.` });
    money.push({ id: 'insurance', text: 'Get landlord insurance quotes before you commit.', href: '#/pros/insurance' });
  }
  if (d.plan === 'commercial') money.push({ id: 'noi', text: 'Get the rent roll and operating statements, and check NOI, cap rate and debt coverage with a commercial lender.', href: '#/learn/analyze' });
  // The federal tenant rule is for foreclosures (trustee, court, HOA, and the bank-owned home after one), not tax or IRS sales.
  const foreclosure = ['trustee', 'court', 'hoa', 'reo'].includes(d.kind);
  if (d.kind !== 'lien' && (auction || d.kind === 'reo')) money.push({ id: 'occupants', text: `${d.kind === 'reo' ? 'Plan for occupants: ask the listing agent whether the home will be delivered vacant, and don’t contact anyone living there yourself. Go inside only on showings and your inspection arranged through your agent.' : 'Plan for occupants: assume someone may live there, and don’t contact them. Ask ' + (({ trustee: 'the trustee', taxSale: st === 'CA' ? 'the county tax collector' : 'the Treasurer', court: 'the sheriff’s civil office', hoa: 'the HOA’s foreclosure agent', irs: 'the IRS contact on the notice' } as Record<string, string>)[d.kind] ?? 'the official seller') + ' and your attorney what is known about occupants and any lease, and look only from the street.'} Removing anyone takes a court process. ${foreclosure ? `After a foreclosure, federal law gives tenants with a genuine lease or rental at least 90 days’ notice, or the rest of their lease unless you’ll live there yourself${st === 'TX' ? '; Texas’s shorter notice doesn’t cut that' : ''}. Ask an attorney how this applies to your sale before you give any notice.` : 'Ask an attorney which notice rules apply after this kind of sale before you give any notice.*'}` });
  groups.push({ title: 'Money and plan', items: money });

  // 4. Before you commit
  const commit: CheckItem[] = [{ id: 'team', text: 'Have a real estate attorney or title company review anything you don’t understand.', href: '#/pros/attorney' }];
  commit.push({ id: 'wire', text: auction ? 'Verify any emailed payment instructions by calling the official seller named in the sale notice, at a number from its official website or the notice itself.' : 'Verify emailed payment instructions independently; call the title or escrow officer at a number you already know.' });
  if (auction) commit.push({ id: 'seller', text: d.kind === 'lien' ? 'Buy only from the official seller (the Treasurer). Don’t contact the property owner; any notice goes through your attorney or a process server.' : 'Buy only from the official seller. Don’t contact the owner or anyone living there; send every question to the seller named on the notice.' });
  groups.push({ title: 'Before you commit', items: commit });
  return groups;
}

/** Which calculator tab opens for a plan. */
/** The plan a link asks for ("#/analyze?plan=commercial"), or undefined for an unknown one. */
export const planParam = (v: string | null | undefined): Plan | undefined => PLANS.find((p) => p.key === v)?.key;

/** A deal set up for `plan`: a lien plan needs a lien sale (Nevada and Arizona only); other plans need a property sale. */
export function withPlan(d: Deal, plan: Plan): Deal {
  if (plan === 'lien') return d.state === 'NV' || d.state === 'AZ' ? { ...d, kind: 'lien', plan } : d;
  return { ...d, kind: d.kind === 'lien' ? 'listing' : d.kind, plan };
}

export const calcTabFor = (plan: Plan) => (plan === 'rent' ? 'rent' : plan === 'commercial' ? 'commercial' : plan === 'lien' ? 'lien' : 'flip');

const KEY = 'deedowl.analyze.v1';
export const CURRENT_KEY = 'deedowl.analyze.current.v1';

/** Open a saved deal on the Analyze page. */
// Whether a deal saved now is a practice analysis (the roadmap is on paper practice). planNext.ts sets the check, so
// this module doesn't import the plan.
// Given the deal being saved: a lien deal can be the one that opens the lien route, and then it isn't practice.
type SavedKind = { kind?: string; state?: string };
let practicingNow: (d?: SavedKind) => boolean = () => false;
export function setPracticeCheck(f: (d?: SavedKind) => boolean) { practicingNow = f; }
// The state Analyze's State field moved you from (kept in this browser, across tabs, until you're back in it), so a
// Nevada or Arizona lien deal priced after moving from a state without lien sales is the real one your lien route is
// about: on every save path.
const MOVED_KEY = 'deedowl.analyze.movedFrom.v2';
/** The move: the state you came from and the one the State field last took you to. */
function readMove(): { from: string; to: string } | null {
  try {
    const v = JSON.parse(localStorage.getItem(MOVED_KEY) ?? 'null') as { from?: unknown; to?: unknown } | null;
    if (!v || typeof v.from !== 'string' || typeof v.to !== 'string') return null;
    // Only while you're still where the State field took you: a change elsewhere (the header) ends it for good.
    if (getMyState() !== v.to) { localStorage.removeItem(MOVED_KEY); return null; }
    return { from: v.from, to: v.to };
  } catch {
    return null;
  }
}
export function noteStateMove(from: string | null, to: string) {
  try {
    const was = readMove();
    if (was && was.from === to) localStorage.removeItem(MOVED_KEY);
    else if (was) localStorage.setItem(MOVED_KEY, JSON.stringify({ from: was.from, to }));
    else if (from && from !== to) localStorage.setItem(MOVED_KEY, JSON.stringify({ from, to }));
    else localStorage.removeItem(MOVED_KEY);
  } catch {
    /* storage unavailable */
  }
}
/** The state Analyze's State field first moved you from, while you're still where it took you. */
export const movedFrom = (): string | null => readMove()?.from ?? null;
const movedFromNoLienState = () => {
  const f = movedFrom();
  return !!f && f !== 'NV' && f !== 'AZ';
};
// (Only the first: once a real Nevada or Arizona lien deal is saved, more certificates priced during practice are practice.)
export const savingPractice = (d?: SavedKind) =>
  practicingNow(d) && !(d?.kind === 'lien' && (d.state === 'NV' || d.state === 'AZ') && movedFromNoLienState() && !loadDeals().some((x) => !x.practice && x.kind === 'lien' && (x.state === 'NV' || x.state === 'AZ')));

/** An unsaved, started deal in Analyze, saved to My deals before something replaces it. Returns it, or null. */
export function keepUnsavedDraft(): Deal | null {
  let cur: Deal | null = null;
  try {
    cur = cleanDeal(JSON.parse(localStorage.getItem(CURRENT_KEY) ?? 'null'));
  } catch {
    return null;
  }
  if (!cur || cur.id || (!cur.name.trim() && !cur.notes.trim() && cur.done.length === 0)) return null;
  const all = loadDeals();
  const name = cur.name.trim() || `${countyName(cur.county)} deal`;
  if (all.some((x) => x.updatedAt === cur!.updatedAt && x.name.trim() === name)) return null;
  const d: Deal = { ...cur, id: `d${Date.now().toString(36)}`, name, stage: 'researching', ...(savingPractice(cur) ? { practice: true } : {}) };
  saveDeals([d, ...all]);
  carryDraftNumbers(d.id, d.kind === 'listing' || d.kind === 'reo' || d.kind === 'short');
  return d;
}

/** A note for Analyze to show once: an unsaved deal was saved to My deals before another one was opened. */
export const KEPT_NOTE_KEY = 'deedowl.analyze.kept.v1';
/** The deal just opened on purpose (so Analyze shows it even if it's a practice analysis). */
export const OPENED_KEY = 'deedowl.analyze.opened.v1';
export function openDeal(d: Deal) {
  const kept = keepUnsavedDraft(); // opening a saved deal never throws away one you started
  try {
    if (kept) {
      // The deal you opened stays the one you're working on (the kept draft is newer otherwise), and Analyze says what was saved.
      // After both its own last edit and the kept draft's, even when either is ahead of this device's clock.
      const now = nextStamp([d.updatedAt, kept.updatedAt].sort().pop() ?? d.updatedAt);
      saveDeals(loadDeals().map((x) => (x.id === d.id ? { ...x, updatedAt: now } : x)));
      d = { ...d, updatedAt: now };
      localStorage.setItem(KEPT_NOTE_KEY, JSON.stringify(`Your unsaved ${stateByCode(kept.state)?.name ?? ''} deal “${kept.name}” was saved to My deals.`));
    }
    localStorage.setItem(CURRENT_KEY, JSON.stringify(d));
    localStorage.setItem(OPENED_KEY, JSON.stringify(d.id));
  } catch {
    /* private mode */
  }
  navigate('/analyze');
}

/** A stored deal, cleaned so old, hand-edited or restored data can't break the page. Null if it's unusable. */
export function cleanDeal(v: unknown): Deal | null {
  const d = (v && typeof v === 'object' ? v : null) as Record<string, unknown> | null;
  if (!d || typeof d.id !== 'string' || typeof d.state !== 'string' || !stateByCode(d.state)) return null;
  const st = stateByCode(d.state)!;
  const kind = SALE_KINDS.find((k) => k.key === d.kind && (!k.states || k.states.includes(st.code)));
  const kindKey = (kind?.key ?? 'listing') as SaleKind;
  const plan = plansFor(kindKey).includes(d.plan as Plan) ? (d.plan as Plan) : plansFor(kindKey)[0];
  const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
  return {
    id: d.id.slice(0, 64),
    name: str(d.name, 200),
    state: st.code,
    county: typeof d.county === 'string' && st.counties.includes(d.county) ? d.county : st.counties[0],
    kind: kindKey,
    plan,
    notes: str(d.notes, 4000),
    done: Array.isArray(d.done) ? d.done.filter((x): x is string => typeof x === 'string').slice(0, 500) : [],
    updatedAt: typeof d.updatedAt === 'string' && !Number.isNaN(Date.parse(d.updatedAt)) ? d.updatedAt : new Date().toISOString(),
    ...(isDealStage(d.stage) ? { stage: d.stage } : {}),
    ...(d.locationConfirmed === true && typeof d.county === 'string' && st.counties.includes(d.county) ? { locationConfirmed: true } : {}),
    ...(d.practice === true ? { practice: true } : {}),
    ...(d.countyChosen === true ? { countyChosen: true } : {}),
    ...(d.home === 'live' || d.home === 'rent' ? { home: d.home, ...(d.homeFrom === 'plan' ? { homeFrom: 'plan' as const } : {}) } : {}),
    ...((d.passedFrom === 'won' || d.passedFrom === 'owned') && d.stage === 'passed' ? { passedFrom: d.passedFrom, ...(typeof d.passedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.passedOn) ? { passedOn: d.passedOn } : {}) } : {}),
  };
}

export function loadDeals(): Deal[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(v)) return [];
    const seen = new Set<string>();
    // One copy per id: a hand-edited backup can repeat one, and both copies would change together.
    return v.map(cleanDeal).filter((d): d is Deal => d !== null && !seen.has(d.id) && !!seen.add(d.id));
  } catch {
    return [];
  }
}

type ChangeHook = { hook?: (d: Deal, was: Deal) => void };
/** Called when a saved deal's kind of sale, state, county or plan changes (its packet's untouched usual dates follow). */
export function onDealChanged(f: (d: Deal, was: Deal) => void) { (onDealChanged as unknown as ChangeHook).hook = f; }
export function saveDeals(list: Deal[]) {
  const prev = new Map(loadDeals().map((d) => [d.id, d]));
  // Properties you own are never dropped for space; the oldest of the rest go first.
  const owned = loadOwned();
  const room = Math.max(0, MAX_DEALS - list.filter((d) => owned[d.id]).length);
  let others = 0;
  const kept = list.filter((d) => owned[d.id] || others++ < room);
  try {
    // A newly saved property ends an earlier "None yet (learning)" choice in My plan, so the plan sees it (a practice
    // analysis never becomes the property you're working on, so it doesn't).
    const before = new Set(loadDeals().map((d) => d.id));
    if (kept.some((d) => !before.has(d.id) && !d.practice) && localStorage.getItem('deedowl.roadmap.deal.v1') === JSON.stringify('none')) localStorage.setItem('deedowl.roadmap.deal.v1', JSON.stringify(''));
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    /* private mode: kept for this visit only */
  }
  // Deals past the limit are dropped: forget their evidence and roadmap progress too.
  for (const d of list) if (!kept.includes(d)) forgetDeal(d.id);
  for (const d of kept) { const o = prev.get(d.id); if (o && (o.kind !== d.kind || o.state !== d.state || o.county !== d.county || o.plan !== d.plan)) try { (onDealChanged as unknown as ChangeHook).hook?.(d, o); } catch { /* the packet stays as it was */ } }
}

const MAX_DEALS = 50;

/** The calculator numbers kept for an analyzed deal (rent, commercial and flip; offer and auction versions). */
const dealCalcKeys = (id: string) => [
  ...['rent', 'commercial'].flatMap((k) => [`fsf.calc.${k}.${id}.v1`, `fsf.calc.${k}.${id}-offer.v1`, `fsf.calc.${k}.${id}.v1.region`, `fsf.calc.${k}.${id}-offer.v1.region`]),
  `fsf.bid.analyzed-${id}.v1`,
  ...['', '-az'].flatMap((az) => [`fsf.calc.lien.${id}${az}.v1`, `fsf.calc.lien.${id}${az}.v1.region`, `fsf.calc.lien.${id}${az}.v1.typed.v1`, `fsf.calc.lien.${id}${az}.typed.v1`]),
  `fsf.bid.analyzed-${id}.v1.region`,
  `fsf.bid.analyzed-${id}.v1.typed.v1`,
  `fsf.bid.analyzed-${id}.typed.v1`,
  ...['rent', 'commercial'].flatMap((k) => ['', '-offer'].flatMap((suffix) => [`fsf.calc.${k}.${id}${suffix}.v1.typed.v1`, `fsf.calc.${k}.${id}${suffix}.typed.v1`])),
];

/** Forget everything kept for an analyzed deal besides the deal itself: its numbers, evidence log and roadmap progress. */
export function forgetDeal(id: string) {
  removeLog(`analyzed:${id}`);
  forgetRoadmapDeal(`analyzed:${id}`);
  removePacket(`analyzed:${id}`);
  const owned = loadOwned();
  if (owned[id]) {
    delete owned[id];
    saveOwned(owned);
  }
  try {
    for (const k of dealCalcKeys(id)) localStorage.removeItem(k);
  } catch {
    /* storage unavailable */
  }
}

/** Forget only the lien calculator's unsaved numbers (a new lien certificate starts clean; other typed numbers stay). */
export function clearLienDraftNumbers() {
  try {
    for (const k of ['fsf.calc.lien.v1', 'fsf.calc.lien.az.v1']) {
      localStorage.removeItem(k);
      localStorage.removeItem(`${k}.region`);
      localStorage.removeItem(`${k}.typed.v1`);
      localStorage.removeItem(k.replace(/\.v1$/, '.typed.v1'));
    }
  } catch {
    /* storage unavailable */
  }
}

/** Forget the unsaved calculator numbers, so a new deal starts from your plan's starting numbers. */
export function clearDraftNumbers() {
  try {
    // Analyze's unsaved drafts. The plain rent and commercial keys belong to Analyze alone (the old Calculators page
    // now opens Analyze), so a new deal never starts from the last deal's rent, costs or price.
    for (const k of ['fsf.calc.rent.v1', 'fsf.calc.commercial.v1', 'fsf.calc.rent.offer.v1', 'fsf.calc.commercial.offer.v1', 'fsf.bid.analyze-draft.v1', 'fsf.calc.lien.v1', 'fsf.calc.lien.az.v1']) {
      localStorage.removeItem(k);
      localStorage.removeItem(`${k}.region`);
      localStorage.removeItem(`${k}.typed.v1`);
      localStorage.removeItem(k.replace(/\.v1$/, '.typed.v1'));
    }
  } catch {
    /* storage unavailable */
  }
}

/**
 * A saved deal deleted elsewhere while it was open here: any numbers still stored under its id become the unsaved
 * draft's numbers again, and the rest of what was kept for it is removed (nothing left behind).
 */
export function restoreDraftNumbers(id: string, offer: boolean): boolean {
  let found = false;
  try {
    // Only the calculators this deal has numbers in: another tab's unsaved draft in the rest stays as it is.
    const moves: [string, string][] = [
      [`fsf.calc.rent.${id}${offer ? '-offer' : ''}.v1`, offer ? 'fsf.calc.rent.offer.v1' : 'fsf.calc.rent.v1'],
      [`fsf.calc.commercial.${id}${offer ? '-offer' : ''}.v1`, offer ? 'fsf.calc.commercial.offer.v1' : 'fsf.calc.commercial.v1'],
      [`fsf.bid.analyzed-${id}.v1`, 'fsf.bid.analyze-draft.v1'],
      [`fsf.calc.lien.${id}.v1`, 'fsf.calc.lien.v1'],
      [`fsf.calc.lien.${id}-az.v1`, 'fsf.calc.lien.az.v1'],
    ];
    for (const [from, to] of moves) {
      const v = localStorage.getItem(from);
      if (v === null) continue;
      found = true;
      localStorage.setItem(to, v);
      for (const suffix of ['.region', '.typed.v1']) {
        const x = localStorage.getItem(`${from}${suffix}`);
        if (x !== null) localStorage.setItem(`${to}${suffix}`, x);
        else localStorage.removeItem(`${to}${suffix}`);
      }
      localStorage.removeItem(to.replace(/\.v1$/, '.typed.v1'));
    }
  } catch {
    /* storage unavailable */
  }
  forgetDeal(id);
  return found;
}

/** When a new deal is saved, the numbers typed before saving become that deal's numbers. */
export function carryDraftNumbers(id: string, offer: boolean) {
  try {
    const moves: [string, string][] = [
      [offer ? 'fsf.calc.rent.offer.v1' : 'fsf.calc.rent.v1', `fsf.calc.rent.${id}${offer ? '-offer' : ''}.v1`],
      [offer ? 'fsf.calc.commercial.offer.v1' : 'fsf.calc.commercial.v1', `fsf.calc.commercial.${id}${offer ? '-offer' : ''}.v1`],
      ['fsf.bid.analyze-draft.v1', `fsf.bid.analyzed-${id}.v1`],
      ['fsf.calc.lien.v1', `fsf.calc.lien.${id}.v1`],
      ['fsf.calc.lien.az.v1', `fsf.calc.lien.${id}-az.v1`],
    ];
    for (const [from, to] of moves) {
      const v = localStorage.getItem(from);
      if (v !== null) localStorage.setItem(to, v);
      // The region stamp and the list of fields you typed travel with the numbers.
      for (const suffix of ['.region', '.typed.v1']) {
        const x = localStorage.getItem(`${from}${suffix}`) ?? (suffix === '.typed.v1' ? localStorage.getItem(from.replace(/\.v1$/, '.typed.v1')) : null);
        if (x !== null) localStorage.setItem(`${to}${suffix}`, x);
        else localStorage.removeItem(`${to}${suffix}`);
      }
      localStorage.removeItem(to.replace(/\.v1$/, '.typed.v1'));
    }
    clearDraftNumbers(); // the next new deal starts from your plan, not from this one's numbers
  } catch {
    /* storage unavailable */
  }
}

/** A property the visitor found on DeedOwl, sent to Analyze so they don't retype it. */
export interface Prefill {
  name: string;
  state: StateCode;
  county: string;
  kind: SaleKind;
}

const SALE_KIND_OF: Record<SaleType, SaleKind> = {
  TAX_DEED: 'taxSale',
  TAX_LIEN_CERTIFICATE: 'lien',
  TRUSTEE_SALE: 'trustee',
  JUDICIAL_FORECLOSURE: 'court',
  HOA_FORECLOSURE: 'hoa',
  SHERIFF_EXECUTION: 'court',
  FEDERAL_TAX_SEIZURE: 'irs',
  REO: 'reo',
};

/** The kind of sale a listing's sale type stands for. */
export const saleKindOf = (t: string): SaleKind | undefined => SALE_KIND_OF[t as SaleType];

/** "#/analyze?name=…&state=NV&county=Clark&kind=taxSale" for a listing, or null if its state or county isn't covered. */
export function analyzeHref(p: { address: string; city?: string; state: string; county: string; saleType?: string }): string | null {
  const st = stateByCode(p.state);
  const county = p.county.replace(/\s+County$/i, '');
  const kind = (p.saleType && SALE_KIND_OF[p.saleType as SaleType]) || 'listing';
  if (!st || !st.counties.includes(county)) return null;
  const q = new URLSearchParams({ name: [p.address, p.city].filter(Boolean).join(', ').slice(0, 80), state: st.code, county, kind });
  return `#/analyze?${q.toString()}`;
}

/** Reads a prefill from the address, keeping only values the page can show. */
export function prefillParam(params: URLSearchParams): Prefill | undefined {
  const st = stateByCode(params.get('state') ?? '');
  const county = params.get('county') ?? '';
  const kind = params.get('kind') as SaleKind | null;
  if (!st || !st.counties.includes(county) || !kind || !SALE_KINDS.some((k) => k.key === kind)) return undefined;
  return { name: (params.get('name') ?? '').slice(0, 80), state: st.code, county, kind };
}

/**
 * The time stamp for an edit: now, or just after the deal's last one when that is ahead of this device's clock (a copy
 * saved on a device whose clock runs fast). An edit is always newer than the copy it changed, so it's never mistaken
 * for an older copy and dropped.
 */
/** A practice analysis that's a real property becomes a real deal (My plan can follow it). It ends an earlier "None yet
 * (learning)" choice, as saving a new real deal does, and the open draft of it follows. The caller fires progressChanged. */
export function makeRealDeal(id: string) {
  saveDeals(loadDeals().map((x) => (x.id === id ? { ...x, practice: undefined, updatedAt: nextStamp(x.updatedAt) } : x)));
  try {
    if (localStorage.getItem('deedowl.roadmap.deal.v1') === JSON.stringify('none')) localStorage.setItem('deedowl.roadmap.deal.v1', JSON.stringify(''));
    const cur = JSON.parse(localStorage.getItem(CURRENT_KEY) ?? 'null') as Deal | null;
    if (cur && cur.id === id && cur.practice) { delete cur.practice; localStorage.setItem(CURRENT_KEY, JSON.stringify(cur)); }
  } catch { /* storage unavailable */ }
}

export function nextStamp(prev: string): string {
  const now = Date.now();
  const last = Date.parse(prev);
  return new Date(Number.isFinite(last) && last >= now ? last + 1 : now).toISOString();
}
