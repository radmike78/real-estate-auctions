import { getMyArea } from '../lib/myArea';
import NumInput from './NumInput';
import StickyResult from './StickyResult';
import { workStorage as localStorage } from '../lib/workStorage';
import { useEffect, useState } from 'react';
import { readConfirmed, saveConfirmed } from '../lib/calcConfirmation';
import type { BidInputs } from '../lib/bidCalc';
import { COMMERCIAL_DEFAULTS, commercialAtPrice, commercialLines, lenderView, STR_DEFAULTS, strCompare, type StrInputs, HOLD_SELL_DEFAULTS, SELLER_FINANCE_DEFAULTS, sellerFinance, type SellerFinanceInputs, holdAndSell, type HoldSellInputs, commercialMaxBid, commercialNoi, explainRent, rentStress, LIEN_DEFAULTS, lienYield, RENT_DEFAULTS, rentAtPrice, rentEmptyMonths, rentMaxBid, rentNoi, sanitizeNumbers, type BuyInputs, type CommercialInputs, type HoldResult, type LienInputs, type LoanInputs, type RentInputs, withoutOldValueExample, refiOnExampleValue, rentVerdict, withPlanCash, dscrText, capText, capMisses, noRealisticPrice, noRealisticAdvice, fhaMonthlyMi } from '../lib/holdCalc';
import { fmtMoney } from '../lib/status';
import { trackAction } from '../lib/track';
import CalcFields, { type CalcGroup } from './CalcFields';
import { useCalcRegion } from './calcRegion';
import { CA_COURT_LOAN_IF, caCourtUnconfirmed, noDeedOf, cashShortAfter, checkAdvice, owedWords, pricePhase, RENT_WAIT_ADVICE, rentWaitNote, settledWords, type NoDeed, type SettledContext } from '../lib/dealPacket';
import { ExampleInputs, ExampleResults, PriceHead, exampleLabels } from './CalcLabels';

/** The fields on screen, in order. */
const visibleFields = <T,>(groups: CalcGroup<T>[], v: T) => groups.flatMap((g) => g.fields.filter((f) => !f.when || f.when(v)));
/** Set by the county (transfer tax) or not a number you choose: never listed as an example. */
const NOT_EXAMPLES = new Set(['transferTaxPer500', 'buyerPremiumPct', 'atPrice']);
import { investorProfile } from '../lib/myPlan';
import { loadDeals } from '../lib/analyze';
import { LIVE_IN_ASK, LIVE_IN_NOTE, LIVE_IN_YES, LIVE_IN_NO, asksHome, sealedBid, beforeDeed, paymentPassed, liveIn, setDealHome, decideAnswered, savedStageOf, stageOf } from '../lib/dealStage';
import { countyTaxRate, ownerOccupiedTaxNote, propertyTaxHint, rentalStartFor, taxAt, transferTaxFor } from '../lib/stateCosts';
import { COUNTY_TAX_RATES } from '../lib/countyTaxRates';

/** The purchase-cost fields worded for the deal's state and county, starting at its transfer tax. */
/** `countyTax`: the starting property tax follows the county (a deal's calculator), so the hint names the county. */
function useRegionTax<T extends BuyInputs>(groups: CalcGroup<T>[], countyTax = false, sealed: boolean | 'after' | 'cert' | 'won' | 'bought' = false, /** A California court sale's question still open: the certificate isn't certain (CA_COURT_LOAN_IF). */ certIf = false): { groups: CalcGroup<T>[]; per500: number } {
  const r = useCalcRegion();
  // Your area's city, when it's in this deal's county (a city rate, such as the City of Riverside's).
  const myArea = getMyArea();
  const tax = transferTaxFor(r.state, r.county, myArea && myArea.state === r.state && myArea.county === r.county ? myArea.city : null);
  const pt = propertyTaxHint(r.state, countyTax ? r.county : undefined);
  return {
    per500: tax.per500,
    groups: groups.map((g) => ({ ...g, fields: g.fields.map((f) => (f.k === 'transferTaxPer500' ? { ...f, hint: tax.hint, more: tax.more } : (sealed === 'after' || sealed === 'cert' || sealed === 'won') && f.k === 'loanPct' ? { ...f, hint: sealed === 'cert' || sealed === 'won' ? 'A refinance once you have the deed. 0 for all cash.' : 'A refinance now that you own it. 0 for all cash.', more: sealed === 'won' ? 'Any loan comes once the deed is recorded in your name. Lenders set their own waiting periods for recently bought property; ask yours.' : sealed === 'cert' ? certIf ? CA_COURT_LOAN_IF : 'You’ve won a certificate of sale, not the deed. Lenders usually won’t lend until you have the deed*, so any loan is a refinance after that. Ask yours about its waiting period.' : 'Any loan is a refinance once you own it. Lenders set their own waiting periods and limits for loans on recently bought property; ask yours.' } : (sealed === 'after' || sealed === 'cert' || sealed === 'won' || sealed === 'bought') && f.k === 'reserveCash' ? { ...f, label: 'Cash you’ll have left once it’s ready', hint: 'Savings left after what you paid and the repairs.' } : (sealed === 'after' || sealed === 'cert' || sealed === 'won') && f.k === 'cashAvailable' ? { ...f, label: 'Cash you’re putting in (all in)', hint: 'All the cash you’re putting into this property: your winning bid, then every cost until it’s ready to rent, less any loan.', more: undefined } : sealed === 'bought' && f.k === 'cashAvailable' ? { ...f, hint: 'All the cash you’re putting into this property: the price you paid, then every cost until it’s ready to rent, less any loan.', more: undefined } : sealed === true && f.k === 'cashAvailable' ? { ...f, more: `Eureka County’s sale is sealed-bid: the full payment goes in with your bid, before the sale.${f.more ? ` ${f.more}` : ''}` } : sealed && f.k === 'loanPct' && f.more ? { ...f, more: f.more.replace('Most auctions want full payment at the sale or soon after (the official notice gives the exact deadline), so any loan comes afterward.', 'Eureka County’s sale is sealed-bid: the full payment goes in with your bid, before the sale, so any loan comes afterward.') } : f.k === 'propertyTaxYear' ? { ...f, hint: pt.hint, more: pt.more } : f)) })),
  };
}

// One decimal always (8.0%, not 8%), so figures side by side read the same way.
const pctText = (x: number | null) => (x === null ? '—' : `${(Math.round(x * 1000) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
// Returns (on cost, cash-on-cash), rounded down as the verdict, My deals and the packet show them.
const capPctText = (x: number | null, target = 0) => (x === null ? '—' : `${capText(x, target)}%`);

/** Inputs kept in this browser (per property when there is one); rebuilt safely from storage. */
function useSaved<T extends object>(key: string, defaults: T, force: Partial<T> = {}, sig = JSON.stringify(force)): [T, (k: keyof T & string, v: number) => void, boolean, ReadonlySet<string>] {
  // `force` holds the region's values (its transfer tax, a rental's starting tax and insurance). When the region (`sig`)
  // changes they replace the starting numbers, never one the user typed: a typed number stays, through a change of
  // county or state, switching tabs and reloading.
  const untypedForce = (): Partial<T> => {
    const typedNow = readConfirmed(key);
    return Object.fromEntries(Object.entries(force).filter(([k]) => !typedNow.has(k))) as Partial<T>;
  };
  // Whether any number here is the user's own (typed now or kept from before), or all are the starting examples.
  const [typed, setTyped] = useState(() => {
    try {
      return localStorage.getItem(key) !== null;
    } catch {
      return false;
    }
  });
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      // Nothing typed yet: start from the region's values (a stored region alone doesn't mean numbers were kept).
      if (raw === null) return { ...defaults, ...force };
      const saved = sanitizeNumbers(JSON.parse(raw), defaults);
      return localStorage.getItem(`${key}.region`) === sig ? saved : { ...saved, ...untypedForce() };
    } catch {
      return { ...defaults, ...force };
    }
  });
  useEffect(() => {
    try {
      if (localStorage.getItem(`${key}.region`) === sig) return;
      localStorage.setItem(`${key}.region`, sig);
    } catch {
      return;
    }
    const apply = untypedForce();
    setV((cur) => {
      const next = { ...cur, ...apply };
      // Kept in storage too (when numbers are saved), so a reload, My deals and the packet show the same figures.
      try {
        if (localStorage.getItem(key) !== null) localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, [key, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  // The fields confirmed for this saved calculator: they're yours even when the number matches our example.
  const [typedKeys, setTypedKeys] = useState<ReadonlySet<string>>(() => readConfirmed(key));
  const set = (k: keyof T & string, n: number) => {
    trackAction('calculator_used', true);
    setTyped(true);
    // Saved before the page is told (CONFIRMED_EVENT), so what it re-reads (Analyze's checklist) is the new number.
    try {
      localStorage.setItem(key, JSON.stringify({ ...v, [k]: n }));
    } catch {
      /* storage unavailable */
    }
    setTypedKeys((t) => { const next = new Set([...t, k]); saveConfirmed(key, next); return next; });
    setV((cur) => {
      const next = { ...cur, [k]: n };
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  };
  return [v, set, typed, typedKeys];
}

/** Starting purchase costs from the flip calculator's estimates for a property. */
export const buyFromBid = (b: BidInputs): Partial<BuyInputs & LoanInputs> => ({
  buyerPremiumPct: b.buyerPremiumPct,
  transferTaxPer500: b.transferTaxPer500,
  survivingLiens: b.survivingLiens,
  titleLegal: b.titleLegal,
  possession: b.possession,
  repairs: b.repairs,
  contingencyPct: b.contingencyPct,
  value: b.exitValue,
});

function buyGroup<T extends BuyInputs>(repairsLabel = 'Repairs'): CalcGroup<T> {
  return {
    title: 'Buying it',
    fields: [
      { k: 'cashAvailable', label: 'Cash you can bring', unit: '$', hint: 'All the cash you can put in: the bid and every cost until it’s ready to rent. Leave 0 for no limit.' },
      { k: 'buyerPremiumPct', label: "Buyer's premium", unit: '%', hint: 'Auction fee on top of your bid, if any.' },
      { k: 'transferTaxPer500', label: 'Transfer tax', unit: '$/500', hint: 'Clark County: $2.55 per $500.' },
      { k: 'survivingLiens', label: 'Liens that stay with the property', unit: '$', hint: 'Confirm with a title search.' },
      { k: 'titleLegal', label: 'Title search, attorney, quiet title', unit: '$', hint: 'Quiet title: a court case that confirms you own it free of old claims; some title companies require one before they insure.' },
      { k: 'possession', label: 'Getting possession', unit: '$', hint: 'Eviction attorney, relocation, locks.' },
      { k: 'repairs', label: repairsLabel, unit: '$', hint: 'To make it ready to rent.' },
      { k: 'contingencyPct', label: 'Extra room in the repair budget', unit: '%', hint: 'A cushion for surprises.' },
    ] as CalcGroup<T>['fields'],
  };
}

/**
 * For a listed or bank-owned home: no buyer's premium, closing words instead of auction words, and a purchase loan
 * (a % of the price or the appraisal, whichever is lower) instead of a refinance later.
 */
/** `bought`: the home is already bought, so the cash and loan notes are about what's in it now, not the offer. */
function forOffer<T>(groups: CalcGroup<T>[], bought = false): CalcGroup<T>[] {
  const relabel: Record<string, { label?: string; hint?: string; more?: string }> = {
    cashAvailable: { label: 'Your investable cash for this deal (all in)', hint: 'Down payment, closing costs and repairs. 0 for no limit.', more: 'Follows your investable cash in My plan until you type your own figure here: subtract the reserves your lender wants you to keep. Your walk-away price never needs more cash than this.' },
    survivingLiens: { label: 'Liens you’d have to pay', hint: 'Usually paid off at closing. Check the title report.' },
    titleLegal: { label: 'Closing costs: title, escrow, recording', hint: 'Lender fees go in “Loan costs” below.', more: 'Your Loan Estimate or the lender’s term sheet and the escrow officer’s estimate have the real figures. Together with lender fees, closing costs often run 2–4% of the price.' },
    possession: { hint: 'Only if a tenant or the owner stays after closing.' },
    value: { label: 'Appraised value', hint: 'The value the lender’s appraisal supports. The loan uses the lower of this and the price.', more: 'Homes are appraised mainly from recent sales nearby; commercial appraisals also weigh the income and the cost to rebuild. A seller’s or agent’s estimate isn’t an appraisal. Replace this, and the loan percentage, with your lender’s numbers when you have them.' },
    loanPct: { label: 'Loan, % of the price or value (lower)', hint: '75% (25% down) is common for a rental you won’t live in; living in one unit of a duplex, triplex or fourplex, use your lender’s figure. 0 for all cash.', more: 'Lenders lend a % of the price or the appraised value, whichever is lower. A lower price means a smaller loan and a lower payment. Ask your lender for their limits.' },
  };
  if (bought) {
    relabel.cashAvailable = { label: 'Cash you’re putting in (all in)', hint: 'All the cash you’re putting into this property: the price you paid, then every cost until it’s ready to rent, less any loan.', more: '' };
    relabel.reserveCash = { label: 'Cash you’ll have left once it’s ready', hint: 'Savings left after what you paid and the repairs.' };
    relabel.value = { ...relabel.value, hint: 'What it’s worth now. For a refinance, the lender uses its own appraisal.', more: '' };
    relabel.survivingLiens = { label: 'Liens you’d have to pay', hint: 'Any lien that wasn’t cleared at closing: check your title policy.' };
    relabel.loanPct = { ...relabel.loanPct, more: '', hint: 'The loan you closed with, or a refinance now that you own it; ask your lender about its terms. 0 for all cash.' };
  }
  return groups.map((g) => ({
    ...g,
    title: g.title === 'Loan after you buy' ? 'Your loan' : g.title,
    // The transfer tax keeps the state's own note (Texas has none) and adds who pays it on a contract.
    fields: g.fields.filter((f) => f.k !== 'buyerPremiumPct').map((f) => (f.k === 'transferTaxPer500' ? { ...f, hint: f.hint && /no transfer tax/i.test(f.hint) ? f.hint : `${f.hint ? `${f.hint} ` : ''}Your contract says who pays; enter 0 if the seller pays it.` } : { ...f, ...relabel[f.k as string] })) as CalcGroup<T>['fields'],
  }));
}

/** Starting numbers for a listed home: no possession cost, closing costs and a common rental loan. */
const OFFER_START = { possession: 0, titleLegal: 2_500, repairs: 5_000, loanPct: 75, ratePct: 7, value: 0 }; // value 0: the loan is sized on your price until an appraised value is entered
/** A listed home's numbers are kept apart from an auction's, since the costs and the loan work differently. */
const offerKey = (key: string) => key.replace(/\.v1$/, '.offer.v1');

function loanGroup<T extends LoanInputs>(valueLabel: string, valueHint: string): CalcGroup<T> {
  return {
    title: 'Loan after you buy',
    fields: [
      { k: 'value', label: valueLabel, unit: '$', hint: valueHint },
      { k: 'loanPct', label: `Loan, % of the ${valueLabel.toLowerCase()}`, unit: '%', hint: 'A refinance once it’s rented. 0 for all cash.', more: 'Most auctions want full payment at the sale or soon after (the official notice gives the exact deadline), so any loan comes afterward. Lenders set their own waiting periods and limits for loans on recently bought property; ask yours.' },
      { k: 'ratePct', label: 'Interest rate', unit: '%/yr', when: (v) => v.loanPct > 0 },
      { k: 'years', label: 'Loan term', unit: 'yr', when: (v) => v.loanPct > 0 },
      { k: 'loanCostPct', label: 'Loan costs', unit: '%', hint: 'Points and closing costs.', when: (v) => v.loanPct > 0 },
    ] as CalcGroup<T>['fields'],
  };
}

function HoldResults({ ctx, cashPhase = null, priceWord = 'your price', agreed = false, after = false, coverageQuiet = false, dscrTyped = true, r, title, target, noiNote, minDscr, offer = false, examples = 0, allExample = false, commercial = false, headLabel = 'Walk-away price', noRealistic = false, hasLoan = false, supported = NaN , capTarget = 0, cocTarget = 0}: { /** The kind of sale, state and deed for the after-price advice. */ ctx?: SettledContext; /** Where a fixed price stands (agreed, a won bid maybe still owed, or paid), else null. */ cashPhase?: 'agreed' | 'owed' | 'paid' | null; /** The name of your own price (the agreed price, your winning bid, the price you paid). */ priceWord?: string; /** An offer under contract: the price is agreed, not yet closed. */ agreed?: boolean; /** Already won or bought: the estimate isn't a pre-sale limit. */ after?: boolean; /** No coverage flag here (our example refinance value). */ coverageQuiet?: boolean; /** The minimum was typed (else our example). */ dscrTyped?: boolean; /** The cash-on-cash target (Keep and rent), so the return shows its decimals. */ cocTarget?: number; /** The cap-rate target (commercial), so the return on cost shows as many decimals. */ capTarget?: number; r: HoldResult; title: string; /** The price the deal supports without the cash limit (for the no-realistic-price note). */ supported?: number; /** No realistic price fits the cash (noRealisticPrice). */ noRealistic?: boolean; /** A loan is entered (the advice then doesn't suggest one). */ hasLoan?: boolean; target: string; noiNote: string; minDscr: number; offer?: boolean; /** How many inputs are still starting examples. */ examples?: number; /** Every number is still a starting example. */ allExample?: boolean; /** Commercial: no residential lender panel to point to. */ commercial?: boolean; /** The heading bar's name for the price this block evaluates. */ headLabel?: string }) {
  const tiny = noRealistic;
  const priced = !r.noBidWorks && Number.isFinite(r.maxBid) && !tiny;
  return (
    <section className="price-block price-block-target" aria-label={`${headLabel}: the price that meets the target`}>
      {/* No price meets the target: the red box below says so, with no empty "Walk-away price: —" above it (as in Fix and flip). */}
      {!tiny && !r.noBidWorks && <PriceHead level={3} kind="target" label={after ? 'The most this plan could have paid' : headLabel} price={priced ? r.maxBid : null} result={priced ? r.cashFlow / 12 : null} note={priced ? `Not the result at ${priceWord}: this is the most you could ${after ? 'have paid' : 'pay'} and still meet the target.` : undefined} />}
      <ExampleResults count={examples} all={allExample} what={after ? 'results' : undefined} />
      <div className={`calc-max${r.noBidWorks || tiny ? ' bad' : ''}`}>
        <span>{after ? `The most this plan could have paid${commercial ? ' for the income' : ''}` : title}</span>
        {tiny ? <><strong>{cashPhase ? (r.noBidWorks ? 'Your cash doesn’t cover the repairs and costs' : 'Your cash is short for this price') : offer ? 'No realistic offer fits your cash' : 'No realistic bid fits your cash'}</strong><small>{r.noBidWorks ? `Your cash doesn’t cover the repairs and costs, before any price. ${Number.isFinite(supported) && supported > 0 ? `${cashPhase ? 'Leaving your cash aside,' : 'Without that cash limit'} the deal supports a price up to about ${fmtMoney(supported)}; the cash is what’s short.` : (cashPhase ? 'Leaving your cash aside, the numbers work; the cash is what’s short.' : 'Without that cash limit the numbers work; the cash is what’s short.')}` : (hasLoan ? `Your cash covers the repairs and costs, but with what’s left for the down payment the most you could pay is about ${fmtMoney(r.maxBid)}.` : `Your cash covers the repairs and costs but leaves only about ${fmtMoney(r.maxBid)} for the price.`)} {cashPhase ? cashShortAfter(cashPhase, ctx) : noRealisticAdvice(offer, hasLoan)}</small></> : <><strong>{r.noBidWorks ? (cashPhase ? 'No price works' : offer ? 'No offer works' : 'No bid works') : Number.isFinite(r.maxBid) ? fmtMoney(r.maxBid) : r.overCap ? 'More than $1 billion' : 'No limit yet'}</strong>
        <small>{settledWords(r.noBidWorks && r.limitedBy === 'cash' && Number.isFinite(supported) && supported > 0 ? `The income supports a price of only about ${fmtMoney(supported)}, far below what this property is worth, and your cash doesn’t cover the costs either. Check the rent and costs, or skip this one.` : r.noBidWorks ? (r.loanTooBig ? 'The refinance you entered costs more a year than the property earns, so no price works with that loan. Try a smaller loan, or run it all cash.' : commercial && !(capTarget > 0) ? 'No price works with the income, costs and loan entered. Walk away or change your plan.' : 'The income doesn’t cover the costs and the target at any price. Walk away or change your plan.') : !Number.isFinite(r.maxBid) && r.overCap ? 'Check the rent and costs you entered: a price that high is almost always a typo.' : !Number.isFinite(r.maxBid) ? (offer ? 'Enter the return you want, or the cash you can put in, to get a walk-away price.' : 'Enter the return you want, or the cash you can bring, to get a walk-away price.') : r.limitedBy === 'cash' ? (offer ? `Set by the cash ${after ? 'you’re putting in' : 'you can put in'}: the down payment, closing costs and repairs.` : `Set by the cash ${after ? 'you’re putting in' : 'you can bring'}: the bid and every cost until it’s ready to rent.`) : r.limitedBy === 'dscr' ? (commercial ? `Set by ${dscrTyped ? 'your' : 'our example'} minimum debt-service coverage: above this price the loan is too big for the income.` : `Set by the ${minDscr}× minimum income coverage (under the loan terms): above this price the income doesn’t cover the loan payments by that margin. See “How a lender sees this rent” for lender tests.`) : target, cashPhase, ctx)}</small></>}
      </div>
      {!offer && r.debtService > 0 && priced && (
        <p className="calc-note small warn">
          <strong>The loan here is a refinance after you buy, not money you have at the sale.</strong> Until it closes, all {fmtMoney(Math.round(r.allIn))} is your cash. Lenders often wait months after a purchase, may lend less than the value you expect, or may say no; have a plan for keeping the property on your own cash if that happens.
        </p>
      )}
      {priced && (
        <dl className="calc-kv">
          {!offer && !after && <div><dt>{'Cash needed on auction day'}</dt><dd>{fmtMoney(r.cashAtAuction)}</dd></div>}
          <div><dt>Everything you pay, ready to rent, before loan fees</dt><dd>{fmtMoney(Math.round(r.allIn))}</dd></div>
          {r.loanFees > 0 && (!offer ? <div><dt>Loan fees at the refinance (usually paid from the new loan)</dt><dd>{fmtMoney(Math.round(r.loanFees))}</dd></div> : <div><dt>Including the loan’s points and fees</dt><dd>{fmtMoney(Math.round(r.allIn + r.loanFees))}</dd></div>)}
          <div><dt>Net operating income (NOI), per year: after operating costs{r.reserves > 0 ? ', before reserves' : ''} and before the loan</dt><dd>{fmtMoney(Math.round(r.noi))}</dd></div>
          {r.reserves > 0 && <div><dt>Reserves for big replacements, per year</dt><dd>{fmtMoney(Math.round(r.reserves))}</dd></div>}
          <div><dt>Return on everything you pay before loan fees (cap rate on cost)</dt><dd>{capPctText(r.capOnCost, capTarget)}</dd></div>
          {r.debtService > 0 && <div><dt>Debt service: loan payments, per year</dt><dd>{fmtMoney(Math.round(r.debtService))}</dd></div>}
          <div><dt>Cash flow, per month: NOI minus {r.reserves > 0 ? 'reserves and ' : ''}loan payments{r.reserves > 0 ? '' : ' (before any replacement reserves)'}</dt><dd>{fmtMoney(Math.round(r.cashFlow / 12))}</dd></div>
          {r.debtService > 0 && <div><dt>Your cash left in the deal</dt><dd>{r.cashLeft > 0 ? fmtMoney(Math.round(r.cashLeft)) : 'None: the loan repays it'}</dd></div>}
          <div><dt>Cash-on-cash return: that cash flow ÷ your cash left in the deal</dt><dd>{r.cashOnCash === null ? 'All your cash is back' : capPctText(r.cashOnCash, cocTarget)}</dd></div>
          {r.dscr !== null && <div><dt>{commercial ? 'Debt-service coverage: yearly NOI ÷ yearly loan payments. Your lender may adjust the income, costs and reserves when it underwrites; ask for its calculation and minimum.' : 'Income coverage: NOI ÷ loan payments (a DSCR loan, one approved on the property’s rent rather than your income, divides rent by the full payment; see “How a lender sees this rent”)'}</dt><dd>{dscrText(r.dscr)}×</dd></div>}
        </dl>
      )}
      {r.dscr !== null && !r.loanOk && minDscr > 0 && !r.noBidWorks && !coverageQuiet && (
        <p className="calc-note small">{Number(dscrText(r.dscr)) >= minDscr ? `The unrounded income coverage is below ${dscrTyped ? 'your' : 'our example'} ${minDscr}× minimum, even if the displayed ratio rounds to it.` : `Income coverage is under ${dscrTyped ? 'your' : 'our example'} ${minDscr}× minimum at the walk-away price.`} {offer ? 'A lower price, a smaller loan or a larger down payment would raise it.' : 'A smaller refinance (a lower Loan %) would raise it; a lower bid doesn’t, since the refinance is sized on the value.'} Ask your lender how it tests coverage.</p>
      )}
      <p className="muted small">{noiNote} {after ? 'An estimate from the numbers on this page (examples until you type your own)' : agreed ? 'An estimate to help you check the agreed price before you close' : <>An estimate to help you set a limit {offer ? 'before you make an offer' : 'before the sale'}</>}, not advice.</p>
    </section>
  );
}

// ---------------- Rent / hold ----------------

const RENT_GROUPS: CalcGroup<RentInputs>[] = [
  buyGroup<RentInputs>(),
  {
    title: 'Renting it',
    fields: [
      { k: 'monthlyRent', label: 'Monthly rent', unit: '$', hint: 'From rented comparables nearby.' },
      { k: 'vacancyPct', label: 'Vacancy and unpaid rent', unit: '%', hint: 'Use local evidence and your vacancy/nonpayment estimate.' },
      { k: 'propertyTaxYear', label: 'Property tax, per year', unit: '$' },
      { k: 'insuranceYear', label: 'Insurance, per year', unit: '$', hint: 'A landlord policy.' },
      { k: 'hoaMonthly', label: 'HOA dues, per month', unit: '$' },
      { k: 'managementPct', label: 'Property management', unit: '%', hint: 'Of rent collected. 0 if you manage it.' },
      { k: 'maintenancePct', label: 'Repairs and upkeep', unit: '%', hint: 'Of rent collected.' },
      { k: 'capexPct', label: 'Money set aside for large replacements', unit: '%', hint: 'Roof, HVAC, water heater.', more: 'Money set aside each month for large replacements. Leaving it out can make rental cash flow look stronger than it is.' },
    ],
  },
  loanGroup<RentInputs>('Value after repairs', 'For the loan amount. Use sold comps.'),
  {
    title: 'Your target',
    fields: [
      { k: 'targetCocPct', label: 'Yearly cash return you want (cash-on-cash)', unit: '%', hint: 'Yearly cash flow ÷ your cash in the deal.' },
      { k: 'minDscr', label: 'Your minimum income coverage', unit: 'x', hint: 'Income after operating expenses (NOI) ÷ loan payments. Your planning target, not a lender’s approval test.', when: (v) => v.loanPct > 0 },
      { k: 'reserveCash', label: 'Cash you’ll still have after buying', unit: '$', hint: 'Savings left after closing and repairs.', more: 'This shows how many months you could keep paying with no rent coming in.' },
    ],
  },
];

/** How long savings carry the rental with no rent: the payments don't stop when a unit is empty. */
function CashCushion({ v, price, at, onPrice }: { v: RentInputs; price: number; /** Which price, in words. */ at: string; onPrice: boolean }) {
  const e = rentEmptyMonths(v, Number.isFinite(price) && price > 0 ? price : v.value, onPrice);
  if (e.monthly <= 0) return null;
  if (e.months === null) return <p className="calc-note small">Enter the cash you’ll have left once it’s ready to see how many months you could pay {fmtMoney(Math.round(e.monthly))} a month in loan, tax, insurance and HOA costs with no rent coming in.</p>;
  const short = e.months < 6;
  return (
    <p className={`calc-note small${short ? ' warn' : ''}`}>
      <strong>With no rent, your cash lasts about {e.months.toLocaleString()} months</strong> (at {at}). That pays {fmtMoney(Math.round(e.monthly))} a month in loan, tax, insurance and HOA costs.
      {short && ' Less than 6 months is thin: Fannie Mae asks for 6 months of payments in reserve on most rental purchases, and an eviction or a big repair can take that long.'}
    </p>
  );
}

/** Costs beginners often leave out of a rental budget. */
const OFTEN_FORGOTTEN = [
  'Leasing or tenant-placement fees when you hire someone to find a tenant',
  'Turnover: cleaning, paint and repairs between tenants',
  'Utilities you pay as the owner, such as water, sewer or trash',
  'Landscaping, pest control and pool service',
  'Legal costs if you ever need to evict',
  'Bookkeeping and tax preparation',
  'A business or rental license, where your city requires one',
  'HOA special assessments on top of the monthly dues',
  'Insurance and property tax going up after you buy',
];

/** Stress tests, the deal in plain words, and a checklist of easy-to-forget costs. */
/** Opens the section holding a calculator field (if it's folded away), then scrolls to and focuses the field. */
function focusCalcField(from: HTMLElement, k: string) {
  const f = from.closest('.calc')?.querySelector<HTMLInputElement>(`input[id$="-${k}"]`);
  if (!f) return;
  for (let d = f.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
  f.scrollIntoView({ block: 'center' });
  f.focus({ preventScroll: true });
}

/** The walk-away price needs more cash than My plan shows, and no cash limit is entered here to cap it. */
function PlanCashNote({ need, planCash, offer, auctionDay = 0, noLoan = false }: { need: number; planCash: number; offer: boolean; /** Cash on auction day, shown above: named when the total adds more to it. */ auctionDay?: number; /** No loan is counted (Loan % is 0): said, so the figure isn't read as a borrower's. */ noLoan?: boolean }) {
  return (
    <p className="calc-verdict bad" role="note">
      <strong>{noLoan ? 'This assumes no loan (Loan % is 0): it' : 'This'} needs about {fmtMoney(Math.round(need))} of your cash at the walk-away price{!offer && auctionDay > 0 && Math.round(need) > Math.round(auctionDay) ? ` (the ${fmtMoney(Math.round(auctionDay))} you pay on auction day, plus repairs and costs until it’s ready)` : ''}; My plan shows {fmtMoney(Math.round(planCash))} of investable cash.</strong>{' '}
      {offer ? 'Enter the cash you can put in to cap your price at what you have, or compare a loan with a lender.' : 'Enter the cash you can bring (an auction wants the full amount by its payment deadline) to cap the bid at what you have, or compare a loan with a lender.'}{' '}
      <button type="button" className="linkish" onClick={(e) => focusCalcField(e.currentTarget, 'cashAvailable')}>Enter your cash</button>
    </p>
  );
}

/** The rental at a price you type: every step from rent to cash flow, with its assumptions. */
function AtThisPrice({ ctx, phase = null, noDeed = false, v, start, onPrice, setPrice, word, exampleValue = false, cashTyped = false, targetTyped = true, dscrTyped = false, rentTyped = true, living = !!investorProfile().ownerOccupant }: { /** Where a fixed price stands (agreed, a won bid maybe still owed, or paid), else null. */ phase?: 'agreed' | 'owed' | 'paid' | null; /** Won, but the deed isn't yours yet (a redemption period or recording ahead). */ noDeed?: NoDeed; /** The kind of sale and state for the after-price advice. */ ctx?: SettledContext; /** You live there (this property, or Decide's answer with no saved deal). */ living?: boolean; /** The rent was typed (else our example: the results aren't saved to My deals). */ rentTyped?: boolean; /** The minimum income coverage was typed (else it's our example). */ dscrTyped?: boolean; /** The return target was typed (else it's our example). */ targetTyped?: boolean; v: RentInputs; start: number; onPrice: boolean; setPrice: (n: number) => void; /** "Your offer" or "Your bid". */ word: string; /** The refinance is still on our example value. */ exampleValue?: boolean; /** The cash limit is one you typed (else it follows My plan). */ cashTyped?: boolean }) {
  // You plan to live in one unit (Decide: a home loan and live in it): a loss is your own housing cost, not a failed deal.
  const livingThere = onPrice && living;
  // The refinance on our example value: its return isn't this property's. Blank: no refinance counted, the rest is real.
  const exampleRefi = exampleValue && v.value > 0;
  const blankRefi = exampleValue && !(v.value > 0);
  // Your cash limit: the cash entered here, else My plan's investable cash (an auction rental starts with no limit).
  const planCash = investorProfile().investable;
  // A 0 you typed means no limit (as the field says); left untouched, My plan's cash is the limit.
  const cashLimit = v.cashAvailable > 0 ? v.cashAvailable : cashTyped ? 0 : planCash;
  const limitWords = v.cashAvailable > 0 && cashTyped ? `the ${fmtMoney(v.cashAvailable)} you${phase ? '’re putting in' : ' can put in'}` : `the ${fmtMoney(Math.round(cashLimit))} of investable cash in My plan`;
  const walkAway = Number.isFinite(start) && start > 0 ? Math.round(start) : 0;
  // The price you'd actually pay is saved with the deal; the walk-away price is only used when you choose it.
  const price = v.atPrice;
  const a = rentAtPrice(v, price, onPrice);
  const coc = a.cashOnCash;
  // Needs more cash than you have (the cash entered here, else My plan's): never a green verdict. Before a refinance, all in.
  const needed = !onPrice && a.loan > 0 ? a.allIn : a.cashIn;
  const cashShort = price > 0 && cashLimit > 0 && needed > cashLimit;
  // An investor's income-coverage test at this price (the walk-away price can be set by it).
  // On an offer the loan follows the price, so a lower price raises the coverage; an auction's refinance is sized on the
  // value, so only a smaller refinance does (the advice below says which). Not on our example refinance value.
  const covShort = !livingThere && !exampleRefi && v.minDscr > 0 && a.dscr !== null && a.dscr < v.minDscr;
  const mo = (n: number) => fmtMoney(Math.round(n / 12));
  const neg = (n: number) => (n > 0 ? `−\u2060${mo(n)}` : mo(0)); // word joiner: the minus never wraps away from the amount
  return (
    <section className="at-price price-block price-block-yours" aria-labelledby="at-price-head">
      <PriceHead level={3} id="at-price-head" kind="yours" label={word} price={price > 0 ? price : null} result={price > 0 ? a.cashFlow / 12 : null} cost={livingThere && !(v.monthlyRent > 0)} note={price > 0 ? (word === 'The price you paid' ? 'The price you paid: the result for the property as you bought it.' : word === 'Your winning bid' ? 'Your winning bid: the result for the property at the price you won it for.' : word === 'The agreed price' ? 'The agreed price: the result for the property at the price in your accepted offer.' : 'Your actual price: the result for the property as you’d buy it.') : word === 'The price you paid' ? 'Enter the price you paid to see this property’s own result.' : word === 'Your winning bid' ? 'Enter your winning bid to see this property’s own result.' : word === 'The agreed price' ? 'Enter the agreed price to see this property’s own result.' : 'Enter the price you’d pay to see this property’s own result.'} />
      <label className="field">
        <span>{word} ($)</span>
        <NumInput blank max={1e9} value={price} onValue={(n) => setPrice(n ?? 0)} />
      </label>
      {/* My deals and the packet count only a typed rent: say so here, so the pages agree. */}
      {price > 0 && !rentTyped && (living ? <p className="calc-note small" role="note"><strong>No rent is counted yet.</strong> These results save to My deals and the deal packet. Type the rent from the other units in Monthly rent.</p> : <p className="calc-note small" role="note"><strong>This uses our example rent.</strong> Type the property’s rent to save these results to My deals and the deal packet.</p>)}
      {/* An investment-property loan over 85% of the price: said here, beside the result it changes (with no price
          typed yet, the mortgage-insurance note below says it). */}
      {price > 0 && onPrice && !living && Math.round(v.loanPct * 100) / 100 > 85 && (
        <p className="calc-note small" role="note"><strong>Investment loans usually need 15% to 25% down.*</strong> So {/^(8|1[18](\D|$))/.test(String(Math.round(v.loanPct * 100) / 100)) ? 'an' : 'a'} {(Math.round(v.loanPct * 100) / 100).toLocaleString('en-US')}% loan may not be available for a property you won’t live in: ask your lender and use their figure.{' '}<button type="button" className="linkish" onClick={(e) => focusCalcField(e.currentTarget, 'loanPct')}>Change the loan</button></p>
      )}
      {price > 0 && (
        <p className={`calc-verdict ${rentVerdict({ coverageShort: covShort, cashFlow: a.cashFlow, cashOnCash: coc, targetPct: v.targetCocPct, cashShort, exampleRefi, living: livingThere })}`}>
          <strong>{covShort && a.dscr !== null ? `Income coverage is ${dscrText(a.dscr)}×, under ${dscrTyped ? 'your' : 'our example'} ${v.minDscr}× minimum. ` : ''}{livingThere && !exampleRefi ? (Math.round(Math.abs(a.cashFlow) / 12) === 0 ? 'The other units’ rent about breaks even with every cost.' : a.cashFlow < 0 ? `Living in your unit would cost you about ${fmtMoney(Math.round(-a.cashFlow / 12))} a month${v.monthlyRent > 0 ? ', after the other units’ rent' : ''}${!(v.monthlyRent > 0) && price > 0 ? `, plus your own upkeep (about ${fmtMoney(Math.round(price * 0.01 / 12))} a month at 1% of the price a year*)` : ''}.` : `The other units’ rent would cover every cost, with about ${fmtMoney(Math.round(a.cashFlow / 12))} a month to spare.`) : exampleRefi ? `Not this property’s return yet: the refinance is figured on our ${fmtMoney(RENT_DEFAULTS.value)} example value. Enter the value after repairs to see the loan and your return; ${targetTyped ? 'your' : 'our example'} target: ${v.targetCocPct}%.` : coc === null ? `Estimated return: the loan returns all your cash${onPrice ? '' : ' (if the refinance comes through)'}; ${targetTyped ? 'your' : 'our example'} target: ${v.targetCocPct}%.` : `Estimated return: ${capText(coc, v.targetCocPct)}% a year on your cash; ${targetTyped ? 'your' : 'our example'} target: ${v.targetCocPct}%.`}</strong>{' '}
          {blankRefi && 'No refinance is counted yet: enter the value after repairs to include it. '}
          {cashShort && <>It needs about {fmtMoney(Math.round(needed))} of your cash, more than {limitWords}. {phase ? `${phase === 'paid' && cashTyped ? 'Update your cash with what you actually put in.' : phase === 'owed' ? owedWords(price, cashLimit, limitWords, ctx) : cashShortAfter(phase, ctx)} ` : ''}</>}
          {exampleRefi ? null : a.cashFlow <= 0
            ? livingThere
              ? 'Compare that monthly cost with what you pay to live where you are now.'
              : `It loses about ${fmtMoney(Math.round(-a.cashFlow / 12))} a month after every cost. ${phase === 'owed' || phase === 'paid' || noDeed || word === 'The price you paid' || word === 'Your winning bid' ? checkAdvice('the rent and costs', noDeed) : word === 'The agreed price' ? 'Check the rent and costs against evidence, and if the numbers no longer work, ask your agent or attorney what your contract’s contingencies allow, before their deadlines.*' : !onPrice && a.loan > 0 ? 'Investigate whether the refinance, the costs or your plan should change (a lower bid doesn’t change the refinance payment), or walk away.' : 'Investigate whether the price, the costs or your plan should change, or walk away.'}`
            : livingThere
              ? 'Check each number against evidence before you rely on it.'
            : coc !== null && capMisses(coc, v.targetCocPct)
              ? `Cash flow is positive (about ${fmtMoney(Math.round(a.cashFlow / 12))} a month), but it misses ${targetTyped ? 'your' : 'our example'} target. ${word === 'The price you paid' || word === 'Your winning bid' ? 'Check the rent and costs against evidence, and whether your goal still fits.' : word === 'The agreed price' ? 'Check the rent and costs against evidence before you close.' : 'Investigate whether the price, the costs or the goal should change.'}`
              : cashShort ? `The return meets ${targetTyped ? 'your' : 'our example'} target, but the cash it needs doesn’t fit what you have.` : covShort && a.dscr !== null ? `The return meets ${targetTyped ? 'your' : 'our example'} target, but the income covers the loan payments by less than ${dscrTyped ? 'your' : 'our example'} planning minimum: ${word === 'The price you paid' || word === 'Your winning bid' ? 'a smaller loan or refinance would raise it' : word === 'The agreed price' ? 'a smaller loan or a larger down payment would raise it' : onPrice ? 'a lower price, a smaller loan or a larger down payment would raise it' : 'a smaller refinance (a lower Loan %) would raise it; a lower bid doesn’t, since the refinance is sized on the value'}. Ask your lender how it tests coverage.` : `It meets ${targetTyped ? 'your' : 'our example'} target at this price, based on your numbers. Check each number against evidence before you rely on it.`}
        </p>
      )}
      {price > 0 && cashShort && !phase && <p className="small"><button type="button" className="linkish" onClick={(e) => focusCalcField(e.currentTarget, 'cashAvailable')}>{cashTyped ? 'Change your cash' : 'Enter your cash'}</button></p>}
      {price === 0 && <p className="muted small">{word === 'The price you paid' ? 'Enter the price you paid to see your numbers at that price.' : word === 'Your winning bid' ? 'Enter your winning bid to see your numbers at that price: an estimate, not advice.' 
        : word === 'The agreed price' ? 'Enter the agreed price to see the numbers at that price.' : <>Enter the price you’d pay ({onPrice ? 'the asking price, or your offer' : 'your planned bid'}) to see your numbers at that price.</>}</p>}
      {walkAway > 0 && price !== walkAway && !livingThere && word !== 'Your winning bid' && word !== 'The price you paid' && word !== 'The agreed price' && <button type="button" className="linkish" onClick={() => setPrice(walkAway)}>Use the walk-away price ({fmtMoney(walkAway)})</button>}
      {price > 0 && (<>
      <table className="deal-stress waterfall">
        <caption className="sr-only">Monthly income and costs at this price</caption>
        <tbody>
          {!(livingThere && !(v.monthlyRent > 0)) && <tr><th scope="row">Rent, if fully rented</th><td>{mo(a.gross)}</td></tr>}
          {!(livingThere && !(v.monthlyRent > 0)) && <tr><th scope="row">Vacancy and unpaid rent ({v.vacancyPct}%)</th><td>{neg(a.vacancy)}</td></tr>}
          {livingThere && !(v.monthlyRent > 0) ? <tr><th scope="row">Tax, insurance and HOA</th><td>{mo(a.operating)}</td></tr> : <tr><th scope="row">Operating costs: tax, insurance, HOA, management ({v.managementPct}%) and repairs ({v.maintenancePct}%)</th><td>{neg(a.operating)}</td></tr>}
          {!(livingThere && !(v.monthlyRent > 0)) && <tr className={`sum${a.noi < 0 ? ' neg' : ''}`}><th scope="row">Net operating income (NOI)</th><td>{a.noi < 0 ? `−${fmtMoney(Math.round(-a.noi / 12))}` : mo(a.noi)}</td></tr>}
          {!(livingThere && !(v.monthlyRent > 0)) && <tr><th scope="row">Reserves for big replacements ({v.capexPct}%)</th><td>{neg(a.reserves)}</td></tr>}
          <tr><th scope="row">Debt service: the loan payment{a.debtService > 0 ? '' : ' (no loan)'}</th><td>{livingThere && !(v.monthlyRent > 0) ? mo(a.debtService) : neg(a.debtService)}</td></tr>
          <tr className={`sum${a.cashFlow < 0 ? ' neg' : ''}`}><th scope="row">{livingThere && !(v.monthlyRent > 0) ? 'What living in your unit costs each month' : 'Cash flow'}</th><td>{livingThere && !(v.monthlyRent > 0) ? fmtMoney(Math.round(-a.cashFlow / 12)) : a.cashFlow < 0 ? `−${fmtMoney(Math.round(-a.cashFlow / 12))}` : mo(a.cashFlow)}</td></tr>
          {livingThere && !(v.monthlyRent > 0) && <tr><th scope="row">Upkeep you budget yourself (not counted above): about 1% of the price a year*</th><td>{`about ${fmtMoney(Math.round(price * 0.01 / 12))}`}</td></tr>}
        </tbody>
      </table>
      <dl className="calc-kv">
        <div><dt>Everything you pay, ready to {livingThere ? 'move in and rent the other units' : 'rent'} (price, buying costs, liens, title, possession, repairs; not loan fees)</dt><dd>{fmtMoney(Math.round(a.allIn))}</dd></div>
        {a.loan > 0 && <div><dt>Loan principal ({Math.min(v.loanPct, 100)}% of {onPrice ? `${fmtMoney(v.value > 0 ? Math.min(price, v.value) : price)}, the lower of the price and the value` : `the ${fmtMoney(v.value)} value`})</dt><dd>{fmtMoney(Math.round(a.loan))}</dd></div>}
        {a.loan > 0 && <div><dt>Loan fees ({v.loanCostPct}% of principal)</dt><dd>{fmtMoney(Math.round(a.loan * v.loanCostPct / 100))}</dd></div>}
        {a.loan > 0 && <div><dt>Net loan proceeds after loan fees</dt><dd>{fmtMoney(Math.round(a.loan * (1 - v.loanCostPct / 100)))}</dd></div>}
        {!onPrice && a.loan > 0 && <div><dt>Your cash until the refinance closes</dt><dd>{fmtMoney(Math.round(a.allIn))}{cashLimit > 0 && a.allIn > cashLimit && <span className="deal-urgent"> · more than {limitWords}</span>}</dd></div>}
        <div><dt>{!onPrice && a.loan > 0 ? 'Your cash left in after the refinance, if approved' : 'Your cash in the deal'}</dt><dd>{a.cashIn > 0 ? fmtMoney(Math.round(a.cashIn)) : 'None: the loan covers it'}{(onPrice || !(a.loan > 0)) && cashLimit > 0 && a.cashIn > cashLimit && <span className="deal-urgent"> · more than {limitWords}</span>}</dd></div>
        {!(livingThere && !(v.monthlyRent > 0)) && <div><dt>Cash-on-cash return: yearly cash flow ÷ your cash in</dt><dd>{a.cashOnCash === null ? 'All your cash is back' : `${capText(a.cashOnCash, v.targetCocPct)}%`}</dd></div>}
        {!(livingThere && !(v.monthlyRent > 0)) && <div><dt>Cap rate on the price: NOI ÷ price</dt><dd>{capPctText(a.capOnPrice)}</dd></div>}
        {!(livingThere && !(v.monthlyRent > 0)) && <div><dt>Cap rate on everything you pay</dt><dd>{capPctText(a.capOnCost)}</dd></div>}
        {a.dscr !== null && !(livingThere && !(v.monthlyRent > 0)) && <div><dt>Income coverage: NOI ÷ loan payments</dt><dd className="wrap">{dscrText(a.dscr)}×{v.minDscr > 0 && !exampleRefi && a.dscr < v.minDscr && (livingThere ? <span> · below the {v.minDscr}× a lender on a rental-only loan looks for. A loan on a building where you live in one unit is judged mainly on your debt-to-income instead: on a Fannie Mae loan, 75% of the rent minus the full payment can offset the payment or count as income (Selling Guide B3-3.8-02), and an FHA loan on three or four units must also pass FHA’s rent test. Ask your lender how it counts the other units’ rent</span> : <span className="deal-urgent"> · under {dscrTyped ? 'your' : 'our example'} {v.minDscr}× minimum; check the lender’s separate requirements</span>)}</dd></div>}
      </dl>
      </>)}
      <p className="muted small">Uses the rent, costs and loan you entered above; taxes and insurance are counted in operating costs, not in the loan payment. Your cash in doesn’t include reserves you keep in the bank. An estimate, not advice.</p>
    </section>
  );
}

/** What the lenders will see: the conventional 75%-of-rent test and a DSCR lender's ratio, and the refinance wait. */
function LenderView({ v, at: atP, onPrice }: { v: RentInputs; at: PriceAt; onPrice: boolean }) {
  if (!(v.loanPct > 0)) return null;
  const at = atP.price;
  const r = lenderView(v, at, onPrice);
  return (
    <details className="deal-lab hold-sell">
      <summary><span className="summary-h4">How a lender sees this rent</span></summary>
      <p className="small muted">Cash flow is your view. Lenders run their own tests on the {fmtMoney(Math.round(r.loan))} loan, at {atP.label}.</p>
      <dl className="calc-kv">
        <div><dt>Full monthly payment with taxes, insurance and HOA (PITIA)</dt><dd>{fmtMoney(Math.round(r.pitia))}</dd></div>
        <div><dt>Conventional loan: 75% of the rent minus that payment, a month</dt><dd>{r.conventionalNet < 0 ? '−' : ''}{fmtMoney(Math.abs(Math.round(r.conventionalNet)))}</dd></div>
        <div><dt>DSCR-loan ratio (a DSCR loan is approved on the property’s rent instead of your income): rent ÷ that full payment (looser than income coverage above, because it doesn’t subtract operating costs)</dt><dd>{r.dscr === null ? '—' : `${dscrText(r.dscr)}×`}</dd></div>
      </dl>
      <p className="small">
        {r.conventionalNet < 0 ? 'For a conventional loan, the shortfall counts against your income when the lender figures what you can afford.' : 'For a conventional loan, the rent at least covers this payment for qualifying. A surplus adds to your income only if you have 12 months or more of experience managing rental property; with less, the rent can only offset this payment.'}{' '}
        {r.dscr === null ? '' : r.dscr >= 1.2 ? 'The DSCR ratio is in the range most DSCR lenders like.' : r.dscr >= 1 ? 'Some DSCR lenders accept this ratio, usually at a higher rate or with more down.' : 'This ratio is below what most DSCR lenders accept.'}
      </p>
      <p className="small">
        These are Fannie Mae’s long-term rental rules for a purchase, or a refinance of a rental not yet on your tax return’s Schedule E (Selling Guide B3-3.8-02); other lenders and programs differ. The lender must also document your current housing payment to count any of this rent. For a short-term rental on a one-unit investment property, Fannie Mae counts 50% of the market rent (or, on a refinance, the cash flow on your Schedule E) and any surplus can only offset the payment (B3-3.8-03). Lenders must follow these 2026 rules for applications dated on and after December 1, 2026*, so ask yours which rules apply to your application.
        {!onPrice && ' Refinancing a cash or hard-money purchase usually waits 6 to 12 months; ask lenders before you buy.'}{' '}
        <a href="#/learn/financing">Getting approved, DSCR loans and refinancing&nbsp;→</a>
      </p>
    </details>
  );
}

const STR_FIELDS: { k: keyof StrInputs; label: string; unit: string }[] = [
  { k: 'nightlyRate', label: 'Nightly rate', unit: '$' },
  { k: 'occupancyPct', label: 'Nights booked', unit: '%' },
  { k: 'avgStayNights', label: 'Average stay', unit: 'nights' },
  { k: 'cleaningFeeCharged', label: 'Cleaning fee guests pay', unit: '$ a stay' },
  { k: 'cleaningCost', label: 'Your cleaning cost', unit: '$ a stay' },
  { k: 'platformFeePct', label: 'Platform fee', unit: '%' },
  { k: 'strManagementPct', label: 'Short-term manager', unit: '%' },
  { k: 'monthlyUtilities', label: 'Utilities, internet, supplies', unit: '$ a month' },
  { k: 'furnishing', label: 'Furniture and setup', unit: '$ once' },
  { k: 'licenseYear', label: 'License and permits', unit: '$ a year' },
];

/** The same home rented by the night: what it earns against the long-term rent, and the occupancy where they're even. */
function StrComparison({ v }: { v: RentInputs }) {
  const [s, setS] = useState<StrInputs>(STR_DEFAULTS);
  const ut = useCalcRegion().state === 'UT';
  // In Utah a short-term rental is taxed on its full value instead of 55% of it (Utah Code 59-2-103).
  const r = strCompare(v, s, ut ? 1 / 0.55 : 1);
  return (
    <details className="deal-lab hold-sell">
      <summary><span className="summary-h4">Rent it by the night instead?</span></summary>
      <p className="small muted">Uses this rental’s taxes, insurance, HOA and repair set-asides. First check that the city, county and HOA allow it, and get a short-term rental insurance quote. <a href="#/learn/after-closing">Can I rent it short-term?&nbsp;→</a></p>
      <div className="row">
        {STR_FIELDS.map((f) => (
          <label key={f.k} className="field">
            <span>{f.label} ({f.unit})</span>
            <NumInput value={s[f.k]} onValue={(n) => setS({ ...s, [f.k]: n ?? 0 })} />
          </label>
        ))}
      </div>
      <dl className="calc-kv">
        <div><dt>Nights booked a year</dt><dd>{r.nights} ({r.stays} stays)</dd></div>
        <div><dt>What guests pay you, a year</dt><dd>{fmtMoney(Math.round(r.gross))}</dd></div>
        <div><dt>Costs, a year</dt><dd>{fmtMoney(Math.round(r.costs))}</dd></div>
        <div><dt>Net operating income by the night, after reserves</dt><dd>{fmtMoney(Math.round(r.noi))}</dd></div>
        <div><dt>Same home rented by the year, after reserves</dt><dd>{fmtMoney(Math.round(r.longTermNoi))}</dd></div>
        <div><dt>Difference a year</dt><dd>{r.difference < 0 ? '−' : '+'}{fmtMoney(Math.abs(Math.round(r.difference)))}</dd></div>
        <div><dt>Nights booked to break even with the long-term rent</dt><dd>{r.breakEvenOccupancyPct === null ? 'Never, at these prices' : `${r.breakEvenOccupancyPct}%`}</dd></div>
        <div><dt>Years to earn back the furniture</dt><dd>{r.furnishingPaybackYears === null ? '—' : r.furnishingPaybackYears}</dd></div>
      </dl>
      <p className="small muted">Before income tax and lodging taxes (guests pay those, usually collected by the platform). Short-term income swings with seasons, reviews and new rules; plan for the slow months.{ut && ' In Utah, a short-term rental loses the 45% residential property-tax exemption: this comparison already counts its property tax on the full value (about 80% more than the long-term rental’s). The long-term rental keeps the exemption only if you file the county assessor’s declaration that it’s a tenant’s main home (Utah Code 59-2-103.5).'}</p>
    </details>
  );
}

/** For longer holds: keep it some years, then sell. The yearly return on your cash (IRR) and the equity multiple. */
function HoldAndSell({ priceWord = 'your price', v, onPrice, target = 0, exampleValue = false }: { /** The name of your own price (the agreed price, your winning bid, the price you paid). */ priceWord?: string; v: RentInputs; onPrice: boolean; /** The target (walk-away) price, used only when there's no price and no value. */ target?: number; /** The value is still our example (not typed). */ exampleValue?: boolean }) {
  const [h, setH] = useState<HoldSellInputs>(HOLD_SELL_DEFAULTS);
  // The price you'd actually pay; without one, the property's value (not the walk-away price, which would count buying
  // below value as a gain you haven't made). With neither, the target price; with none of them, no result.
  const tgt = Number.isFinite(target) && target > 0 ? Math.round(target) : 0;
  const at = v.atPrice > 0 ? v.atPrice : v.value > 0 ? v.value : tgt;
  const atWhat = v.atPrice > 0 ? priceWord : v.value > 0 ? 'the property’s value' : 'your walk-away price';
  const r = holdAndSell(v, at, h, onPrice);
  const field = (k: keyof HoldSellInputs, label: string, unit: string) => (
    <label className="field">
      <span>{label} ({unit})</span>
      <NumInput value={h[k]} onValue={(n) => setH({ ...h, [k]: n ?? 0 })} />
    </label>
  );
  return (
    <details className="deal-lab hold-sell">
      <summary><span className="summary-h4">If you keep it and sell later</span></summary>
      <p className="small muted">{at > 0 && (v.atPrice > 0 ? <>At {atWhat}, {fmtMoney(at)}. </> : v.value > 0 ? <>Figured as if you paid {exampleValue ? 'our example value' : 'the value entered'}, {fmtMoney(at)}, because you haven’t entered your price; enter it above to see this at your price. </> : <>At {atWhat}, {fmtMoney(at)}. </>)}Rent and costs grow together; the loan payment stays the same. Before income tax: depreciation you took is taxed when you sell (see <a href="#/learn/taxes">Taxes from purchase to sale</a>).</p>
      <div className="row">{field('years', 'Years you keep it', 'years')}{field('appreciationPct', 'Value growth a year', '%')}{field('rentGrowthPct', 'Rent growth a year', '%')}{field('sellingCostPct', 'Selling costs', '% of price')}</div>
      {!r ? (
        <p>Enter your price or the appraised value to see a hold-and-sell result.</p>
      ) : r.cashIn > 0 ? (
        <dl className="calc-kv">
          <div><dt>Your cash in</dt><dd>{fmtMoney(Math.round(r.cashIn))}</dd></div>
          <div><dt>Cash flow over {r.years} {r.years === 1 ? 'year' : 'years'}</dt><dd>{fmtMoney(Math.round(r.flows.reduce((a, b) => a + b, 0)))}</dd></div>
          <div><dt>Sale price in year {r.years}</dt><dd>{fmtMoney(Math.round(r.saleValue))}</dd></div>
          <div><dt>After selling costs and the loan payoff ({fmtMoney(Math.round(r.payoff))})</dt><dd>{fmtMoney(Math.round(r.saleNet))}</dd></div>
          <div><dt>Profit before tax</dt><dd>{fmtMoney(Math.round(r.profit))}</dd></div>
          <div><dt>Equity multiple (all cash back ÷ cash in)</dt><dd>{r.equityMultiple === null ? '—' : `${r.equityMultiple.toFixed(2)}×`}</dd></div>
          <div><dt>Yearly return on your cash (IRR)</dt><dd>{pctText(r.irr)}</dd></div>
        </dl>
      ) : (
        <p>None of your own cash stays in at this price, so a return on cash can’t be figured. Look at the cash flow and the sale instead.</p>
      )}
    </details>
  );
}

/** A price the panels are figured at, and how to say which one it is. */
type PriceAt = { price: number; label: string };

function RentDealLab({ v, at: atP, onPrice, living = false, auction = false, after = false }: { v: RentInputs; at: PriceAt; onPrice: boolean; /** You plan to live there: a loss is your monthly cost of living there. */ living?: boolean; /** Bought at an auction: no inside inspection. */ auction?: boolean; /** Already won or bought: no 'before you go further'. */ after?: boolean }) {
  const at = atP.price;
  const rows = rentStress(v, at, onPrice);
  const [ticked, setTicked] = useState<string[]>([]);
  return (
    <div className="deal-lab">
      <h4>Explain this deal at {atP.label}</h4>
      <ul className="deal-explain">{explainRent(v, at, onPrice, living, auction, after).map((x) => <li key={x}>{x}</li>)}</ul>
      <h4>Stress test: {living && !(v.monthlyRent > 0) ? 'what living in your unit costs' : living ? 'what living in your unit costs or leaves you' : 'cash flow'} per month at {atP.label}</h4>
      <table className="deal-stress">
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={r.monthly < 0 && !(living && !(v.monthlyRent > 0)) ? 'neg' : undefined}>
              <th scope="row">{r.label}</th>
              <td>{living && !(v.monthlyRent > 0) ? fmtMoney(Math.round(-r.monthly)) : r.monthly < 0 ? `−${fmtMoney(Math.round(-r.monthly))}` : fmtMoney(Math.round(r.monthly))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="deal-forgot">
        <summary>What are you forgetting? ({ticked.length} of {OFTEN_FORGOTTEN.length} checked)</summary>
        <p className="muted small">Tick each one you’ve budgeted for, inside your repairs, management or reserves.</p>
        <ul>
          {OFTEN_FORGOTTEN.map((x) => (
            <li key={x}>
              <label>
                <input type="checkbox" checked={ticked.includes(x)} onChange={() => setTicked((t) => (t.includes(x) ? t.filter((y) => y !== x) : [...t, x]))} /> {x}
              </label>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** Open the group holding the "HOA dues, per month" field, and put the cursor in it. */
function openHoaDues() {
  // (Its label points to the input by id.)
  const label = [...document.querySelectorAll<HTMLLabelElement>('.calc label.calc-label')].find((l) => /^HOA dues, per month/.test(l.textContent?.trim() ?? ''));
  const input = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
  for (let x: HTMLElement | null = input; x; x = x.parentElement) if (x instanceof HTMLDetailsElement) x.open = true;
  setTimeout(() => input?.focus(), 0);
}

export function RentCalculator({ storageKey = 'fsf.calc.rent.v1', exactKey = false, start = {}, regional = false, offer = false, saleKind, dealId }: { /** The kind of sale (a redemption wait before the deed is said). */ saleKind?: string; /** The saved deal (an IRS sale's picked rule). */ dealId?: string; storageKey?: string; /** The key already names the deal and kind of purchase. */ exactKey?: boolean; start?: Partial<RentInputs>; regional?: boolean; offer?: boolean }) {
  const rt = useRegionTax(RENT_GROUPS, regional, !!dealId && (() => { const od = loadDeals().find((x) => x.id === dealId); return !od ? false : !offer && ['contract', 'closed', 'owned'].includes(stageOf(od)) ? (beforeDeed(od) ? 'cert' as const : stageOf(od) === 'contract' ? 'won' as const : 'after' as const) : offer && ['closed', 'owned'].includes(stageOf(od)) ? 'bought' as const : sealedBid(od); })(), !!dealId && (() => { const od = loadDeals().find((x) => x.id === dealId); return !!od && caCourtUnconfirmed(od); })());
  const region = useCalcRegion();
  // You live in one unit of a 2-to-4-unit building: this saved property's answer (LIVE_IN_ASK), else Decide's.
  const [, bumpHome] = useState(0);
  const ownDeal = dealId ? loadDeals().find((x) => x.id === dealId) : undefined;
  const ownStage = ownDeal ? stageOf(ownDeal) : '';
  const livesHere = offer && (ownDeal ? liveIn({ ...ownDeal, plan: 'rent' }) : !!investorProfile().ownerOccupant);
  // Already bought (closed or owned): the price is the one you paid.
  const bought = offer && !!ownDeal && ['closed', 'owned'].includes(ownStage);
  // (Won at an auction: the price is the winning bid, not a planned one.)
  const wonBid = !offer && !!ownDeal && ['contract', 'closed', 'owned'].includes(ownStage);
  // In a deal with a state, the example tax and insurance follow that state (a Texas rental's tax is about three
  // times a Nevada one's); they're starting numbers only and give way to anything typed or prefilled.
  const stateStart = regional ? rentalStartFor(region.state, start.value ?? RENT_DEFAULTS.value, region.county) : {};
  const examples = { ...RENT_DEFAULTS, ...stateStart, ...(offer ? OFFER_START : {}) };
  // On a change of state or county, its starting tax and insurance replace the old ones (a Texas tax bill is no
  // guide to a Nevada one), except figures the property itself supplied (`start`) and numbers you typed (useSaved).
  const stateForce: Partial<RentInputs> = regional ? Object.fromEntries(Object.entries(stateStart).filter(([k]) => !(k in start))) : {};
  const [saved, set, typed, typedKeys] = useSaved<RentInputs>(offer && !exactKey ? offerKey(storageKey) : storageKey, { ...examples, ...start }, regional ? { transferTaxPer500: rt.per500, ...stateForce } : {}, regional ? `${rt.per500}|${region.state}` : '{}');
  // Living in one unit: no example rent is counted (only rent you type, from the other units).
  const savedL = livesHere && !typedKeys.has('monthlyRent') && !('monthlyRent' in start) ? { ...saved, monthlyRent: 0 } : saved;
  const v = offer ? { ...withPlanCash(withoutOldValueExample(savedL, true, typedKeys), true, typedKeys, investorProfile().investable), buyerPremiumPct: 0 } : savedL;
  const rCap = rentMaxBid(v, offer);
  // No realistic price fits your cash (only the cash is short): the panels and buttons don't use the capped price.
  const uncapped = rentMaxBid({ ...v, cashAvailable: 0 }, offer);
  // Our example value (untyped, not from the property) doesn't decide whether the cash or the property is to blame.
  const realValue = v.value === RENT_DEFAULTS.value && !typedKeys.has('value') && !('value' in start) ? 0 : v.value;
  const noReal = noRealisticPrice(rCap, uncapped, realValue);
  // Won or bought, the price is fixed: the most this plan could have paid is the deal's own, leaving your cash aside
  // (the cash at your price is checked at that price, so a tiny cash-capped figure never sits beside it).
  const r = (bought || wonBid) && rCap.limitedBy === 'cash' && !noReal && !rCap.noBidWorks && !uncapped.noBidWorks && Number.isFinite(uncapped.maxBid) ? uncapped : rCap;
  const exampleValue = refiOnExampleValue(v, offer, typedKeys);
  const n = rentNoi(v);
  // Once you've entered your price, the tax hint works out the county's rate on it, for you to enter: the box itself
  // never changes on its own (so the walk-away price doesn't move as you try prices).
  // (It also covers a box that still holds another county's starting figure.)
  const rate = regional && !typedKeys.has('propertyTaxYear') ? countyTaxRate(region.state, region.county) : null;
  // The base the tax is figured on. California resets it to the price you pay (Proposition 13); elsewhere the county
  // taxes its own value, so an auction bid (often far below value) is no guide: use the value instead. A listed
  // home's price is close to its value, so an offer stays the base there.
  const priceState = COUNTY_TAX_RATES[region.state]?.of === 'price';
  const taxOnPrice = v.atPrice > 0 && (offer || priceState);
  const valueBase = v.value > 0 ? v.value : (start.value ?? RENT_DEFAULTS.value);
  const taxBase = taxOnPrice ? v.atPrice : valueBase;
  const taxHere = rate ? taxAt(taxBase, rate.pct) : 0;
  const taxAtWords = taxOnPrice ? (bought ? `At the ${fmtMoney(v.atPrice)} you paid` : wonBid ? `At your ${fmtMoney(v.atPrice)} winning bid` : offer && ownStage === 'contract' ? `At the ${fmtMoney(v.atPrice)} agreed price` : `At your ${fmtMoney(v.atPrice)} ${offer ? 'offer' : 'bid'}`) : v.atPrice > 0 ? `${region.state === 'NV' ? 'Tax is on the county’s taxable value, not your bid.' : 'Tax is on the property’s value, not your bid.'} At ${(v.value > 0 ? !typedKeys.has('value') && !('value' in start) : !('value' in start)) ? `our ${fmtMoney(taxBase)} example value` : `a ${fmtMoney(taxBase)} value`}` : `At a ${fmtMoney(taxBase)} ${priceState ? 'price' : 'value'}`;
  const withTaxHint = (gs: CalcGroup<RentInputs>[]) => (rate && taxHere !== v.propertyTaxYear
    ? gs.map((g) => ({ ...g, fields: g.fields.map((f) => (f.k === 'propertyTaxYear' ? { ...f, hint: `${f.hint ?? ''} ${taxAtWords}: about ${fmtMoney(taxHere)}.`.trim() } : f)) }))
    : gs);
  const groups0 = withTaxHint(offer ? forOffer(rt.groups, bought) : rt.groups);
  // Living there: that's a rental's rate; a home you live in may get an owner-occupant (homestead) exemption.
  const groups = livesHere
    ? groups0.map((g) => ({ ...g, fields: g.fields.map((f) => (f.k === 'propertyTaxYear' ? { ...f, hint: `${f.hint ?? ''} ${ownerOccupiedTaxNote(region.state)}`.trim() } : f.k === 'insuranceYear' ? { ...f, hint: 'A policy for a building you live in and rent part of: tell the insurer you’ll live in one unit and rent the others.*' } : f.k === 'repairs' ? { ...f, hint: bought ? 'Repairs you’ve made or still plan.' : 'To make your unit ready to move in and the others ready to rent.' } : f.k === 'monthlyRent' ? { ...f, hint: 'Only the rent from the other units, not the one you’ll live in (0 until you know it).' } : f.k === 'cashAvailable' ? { ...f, hint: 'All the cash you can put in: the price and every cost until you move in. Leave 0 for no limit.' } : f)) }))
    : groups0;
  // Numbers from your plan or the property (`start`) aren't our examples.
  const still = exampleLabels(visibleFields(groups, v), v, examples, typedKeys, new Set([...NOT_EXAMPLES, ...Object.keys(start)]));
  const basics = new Set<keyof RentInputs>(['monthlyRent', 'propertyTaxYear', 'insuranceYear', 'repairs', 'loanPct', 'ratePct']);
  const basicFields = groups.flatMap((g) => g.fields).filter((f) => basics.has(f.k));
  const moreGroups = groups.map((g) => ({ ...g, fields: g.fields.filter((f) => !basics.has(f.k)) }));
  const allExample = !typed && Object.keys(start).length === 0;
  const word = bought ? 'The price you paid' : wonBid ? 'Your winning bid' : offer && ownStage === 'contract' ? 'The agreed price' : offer ? 'Your offer' : 'Your bid';
  // Which price the panels below are figured at: yours once you enter it, else the target price.
  // You plan to live there (Decide: a home loan and live in it): the investor's walk-away price is a yardstick only, so
  // the panels below wait for your offer instead of using it.
  const living = livesHere;
  const at: PriceAt = v.atPrice > 0 ? { price: v.atPrice, label: bought ? `the price you paid, ${fmtMoney(v.atPrice)}` : `${word.toLowerCase()} of ${fmtMoney(v.atPrice)}` } : living || noReal ? { price: 0, label: '' } : Number.isFinite(r.maxBid) && r.maxBid > 0 ? { price: r.maxBid, label: bought || wonBid ? `the most this plan could have paid, ${fmtMoney(Math.round(r.maxBid))}` : `your walk-away price of ${fmtMoney(Math.round(r.maxBid))}` } : { price: v.value, label: `the ${fmtMoney(v.value)} value` };
  // An auction rental's cash isn't taken from My plan (an offer's is, so its price is already capped): with no cash
  // entered here, compare the cash the walk-away price needs (all of it until a refinance) with My plan's.
  const planCash = investorProfile().investable;
  const walk = !offer && !r.noBidWorks && Number.isFinite(r.maxBid) && r.maxBid > 0 ? rentAtPrice(v, Math.round(r.maxBid), false) : null;
  const walkNeed = walk ? (walk.loan > 0 ? walk.allIn : walk.cashIn) : 0;
  const walkShort = !!walk && !(v.cashAvailable > 0) && !typedKeys.has('cashAvailable') && planCash > 0 && walkNeed > planCash;
  return (
    <div className="calc">
      <div className="calc-inputs">
        <ExampleInputs labels={still} all={allExample} />
        <CalcFields groups={[{ title: 'Start with these numbers', fields: [{ k: 'atPrice', label: bought ? 'The price you paid' : wonBid ? 'Your winning bid' : offer && ownStage === 'contract' ? 'The agreed price' : offer ? 'Your offer' : 'Your bid', unit: '$', hint: bought ? 'What you paid at closing.' : wonBid ? 'What you bid at the sale.' : offer && ownStage === 'contract' ? 'The price in your accepted offer.' : living ? 'Enter the asking price or your offer to see what living in your unit costs; an investor’s price is under Investor yardstick.' : '0 leaves your price unset; the target-price estimate is still shown.' }, ...basicFields] }]} values={v} onChange={set} />
        <details className="calc-assumptions"><summary>Review all other costs, loan terms and targets</summary><p className="muted small">These inputs are already included in the estimate, even while this section is closed. Review vacancy, upkeep, replacement reserves, acquisition costs and loan terms before using the result.</p><CalcFields groups={moreGroups} values={v} onChange={set} /></details>
      </div>
      <div className="calc-results">
      <p className="small muted">Returns and cash flow are before income tax. Depreciation and your personal taxes are not included.</p>
        {saleKind === 'hoa' && !(v.hoaMonthly > 0) && <p className="caution" role="note"><strong>This home is in an HOA.</strong> You pay its dues from the day of the sale. Enter the monthly amount (from the HOA’s notice of sale or its foreclosure agent) under <button type="button" className="linkish" onClick={openHoaDues}>HOA dues, per month</button>; until you do, these numbers count $0.</p>}
        {!offer && rentWaitNote(region.state, saleKind, dealId) && <p className="caution" role="note"><strong>Plan for little or no rent until the redemption period ends.</strong> {rentWaitNote(region.state, saleKind, dealId)} {RENT_WAIT_ADVICE}.</p>}
        {/* Your actual deal first; the price that would meet your goal second, each with its own heading bar and colour. */}
        {offer && ownDeal && asksHome({ ...ownDeal, plan: 'rent' }) && (
          <fieldset className="packet-fit">
            <legend>{LIVE_IN_ASK}</legend>
            <p className="muted small packet-fit-note">{LIVE_IN_NOTE}</p>
            {(ownDeal.homeFrom === 'plan' || (!ownDeal.home && decideAnswered())) && <p className="muted small packet-fit-note">Your plan says {livesHere ? 'you’ll live in one unit' : 'you won’t live there'}. Pick Yes or No to confirm it for this property.</p>}
            <label className="check"><input type="radio" name={`home-${ownDeal.id}`} checked={ownDeal.home === 'live' && ownDeal.homeFrom !== 'plan'} onChange={() => { setDealHome(ownDeal.id, 'live'); bumpHome((n) => n + 1); }} /> {LIVE_IN_YES}</label>
            <label className="check"><input type="radio" name={`home-${ownDeal.id}`} checked={ownDeal.home === 'rent' && ownDeal.homeFrom !== 'plan'} onChange={() => { setDealHome(ownDeal.id, 'rent'); bumpHome((n) => n + 1); }} /> {LIVE_IN_NO}</label>
          </fieldset>
        )}
        {livesHere && bought && <p className="calc-note small" role="note"><strong>You live in one unit.</strong> Enter the rent the other units bring in (0 while they’re empty). The results show what living in your unit costs each month after that rent.</p>}
        {livesHere && !bought && <p className="calc-note small" role="note"><strong>Living in one unit?</strong> Enter only the rent from the other units, not the one you’ll live in. The results then show what living in your unit costs you after that rent; the return target and walk-away price are an investor’s yardstick, so compare the monthly cost with what you pay to live now too.</p>}
        <AtThisPrice ctx={{ kind: saleKind, state: region.state ?? undefined, county: ownDeal?.county, payOverdue: wonBid && ownDeal ? paymentPassed(ownDeal) || undefined : undefined }} noDeed={wonBid && !!ownDeal && (beforeDeed(ownDeal) ? noDeedOf(ownDeal) : ownStage === 'contract')} phase={ownDeal && (bought || wonBid || (offer && ownStage === 'contract')) ? pricePhase(ownDeal) : null} v={v} start={noReal ? NaN : r.maxBid} onPrice={offer} setPrice={(n) => set('atPrice', n)} word={word} exampleValue={exampleValue} cashTyped={typedKeys.has('cashAvailable')} targetTyped={typedKeys.has('targetCocPct')} dscrTyped={typedKeys.has('minDscr')} rentTyped={!exactKey || typedKeys.has('monthlyRent')} living={livesHere} />
        {living && bought ? null : living ? (
          <details className="calc-assumptions">
            <summary>{r.limitedBy === 'dscr' ? `Investor yardstick: the most an investor’s loan allows at ${v.minDscr}× income coverage` : `Investor yardstick: the price that meets an investor’s ${v.targetCocPct}% return`}</summary>
            <p className="muted small">You plan to live in one unit, so this isn’t your limit: it’s what an investor renting out every unit would pay for that return. Your own limit is the monthly cost you’re comfortable with and the loan your lender approves.</p>
            <HoldResults ctx={{ kind: saleKind, state: region.state ?? undefined, county: ownDeal?.county, payOverdue: wonBid && ownDeal ? paymentPassed(ownDeal) || undefined : undefined, noDeed: wonBid && !!ownDeal && noDeedOf(ownDeal), quiet: true }} cashPhase={ownDeal && (bought || wonBid || (offer && ownStage === 'contract')) ? pricePhase(ownDeal) : null} priceWord={word === 'Your offer' || word === 'Your bid' ? 'your price' : word.toLowerCase()} agreed={!!offer && ownStage === 'contract'} after={bought || wonBid} r={r} coverageQuiet={exampleValue} dscrTyped={typedKeys.has('minDscr')} cocTarget={v.targetCocPct} title="Price that meets an investor’s target" target={`Gives a ${v.targetCocPct}% cash-on-cash return, based on the numbers above (examples until you type your own). Not a guarantee.`} noiNote={`Rent collected ${fmtMoney(Math.round(n.collected))} a year, operating costs ${fmtMoney(Math.round(n.expenses))}, reserves ${fmtMoney(Math.round(n.reserves))}.`} minDscr={v.minDscr} offer={offer} examples={still.length} allExample={allExample} noRealistic={noReal} hasLoan={v.loanPct > 0 && (offer || v.value > 0)} supported={uncapped.noBidWorks ? NaN : uncapped.maxBid} />
          </details>
        ) : <HoldResults ctx={{ kind: saleKind, state: region.state ?? undefined, county: ownDeal?.county, payOverdue: wonBid && ownDeal ? paymentPassed(ownDeal) || undefined : undefined, noDeed: wonBid && !!ownDeal && noDeedOf(ownDeal), quiet: true }} cashPhase={ownDeal && (bought || wonBid || (offer && ownStage === 'contract')) ? pricePhase(ownDeal) : null} priceWord={word === 'Your offer' || word === 'Your bid' ? 'your price' : word.toLowerCase()} agreed={!!offer && ownStage === 'contract'} after={bought || wonBid} r={r} coverageQuiet={exampleValue} dscrTyped={typedKeys.has('minDscr')} cocTarget={v.targetCocPct} title={v.atPrice > 0 ? 'Price that meets the target' : 'Walk-away price to keep and rent it'} target={`Gives ${typedKeys.has('targetCocPct') ? 'your' : 'our example'} ${v.targetCocPct}% cash-on-cash return${typedKeys.has('targetCocPct') ? '' : ' (set your own under “Review all other costs, loan terms and targets”)'}, based on the numbers above (examples until you type your own). Not a guarantee.`} noiNote={`Rent collected ${fmtMoney(Math.round(n.collected))} a year, operating costs ${fmtMoney(Math.round(n.expenses))}, reserves ${fmtMoney(Math.round(n.reserves))}.`} minDscr={v.minDscr} offer={offer} examples={still.length} allExample={allExample} noRealistic={noReal} hasLoan={v.loanPct > 0 && (offer || v.value > 0)} supported={uncapped.noBidWorks ? NaN : uncapped.maxBid} />}
        {walkShort && !bought && !wonBid && !(offer && ownStage === 'contract') && <PlanCashNote need={walkNeed} planCash={planCash} offer={false} auctionDay={r.cashAtAuction} />}
        {/* Under 20% down on a purchase loan: mortgage insurance isn't in the payment here. FHA (live-in buyers only) annual
            premiums for 30-year loans from HUD Mortgagee Letter 2023-05: 0.50% / 0.55% (95% or less / over 95% of value)
            up to a $726,200 base loan, 0.70% / 0.75% above it. */}
        {offer && v.loanPct > 80 && (() => {
          const live = livesHere;
          const long = !(v.years > 0 && v.years <= 15);
          const f = live ? fhaMonthlyMi(v) : null;
          const rate = f?.rate ?? ((v.atPrice * v.loanPct / 100 > 726200 ? 0.70 : 0.50) + (v.loanPct > 95 ? 0.05 : 0));
          const mi = f?.monthly ?? 0;
          return <p className="calc-note small" role="note"><strong>Mortgage insurance isn’t counted yet.</strong> {live
            ? <>With under 20% down, most loans add it. An FHA loan (for a property you live in, such as one unit of a duplex, triplex or fourplex) charges 1.75% of the loan upfront and{long ? <>, on a loan over 15 years, {rate.toFixed(2)}% a year at this loan size and down payment{mi > 0 ? ` (about ${fmtMoney(mi)} a month here)` : ''}, per HUD Mortgagee Letter 2023-05</> : ' a lower yearly rate on a 15-year loan (ask the lender for it)'}; a conventional loan adds private mortgage insurance instead.</>
            : <>With under 20% down, a conventional loan usually adds private mortgage insurance (FHA loans require you to live in the property, such as one unit of a duplex, triplex or fourplex).</>} It isn’t in the monthly cost here, in My deals or in the deal packet: ask your lender for the monthly amount and add it to the cost yourself when you compare.{!live && !(v.atPrice > 0) && Math.round(v.loanPct * 100) / 100 > 85 ? <> Also, loans for a property you won’t live in usually need 15% to 25% down,* so {/^(8|1[18](\D|$))/.test(String(Math.round(v.loanPct * 100) / 100)) ? 'an' : 'a'} {(Math.round(v.loanPct * 100) / 100).toLocaleString('en-US')}% loan may not be available: ask your lender, then change “Loan, % of the price or value (lower)” to their figure.</> : null}</p>;
        })()}
        {/* An auction rental's later refinance is sized on the value after repairs: say so while that's still our example. */}
        {exampleValue && (
          <p className="calc-note small" role="note"><strong>{v.value > 0 ? <>The refinance is figured on our {fmtMoney(RENT_DEFAULTS.value)} example value.</> : 'No refinance is counted: the value after repairs is blank.'}</strong> Enter the value an appraisal would support after repairs (under “Review all other costs, loan terms and targets”) before you rely on the loan, the cash left in or the walk-away price.</p>
        )}
        {/* No price to figure them at yet (no offer, no walk-away price, no value): ask for one instead of showing $0. */}
        {at.price > 0 ? <CashCushion v={v} price={at.price} at={at.label} onPrice={offer} /> : null}
        {at.price > 0 ? <RentDealLab v={v} at={at} onPrice={offer} living={living} auction={!offer && !!saleKind && saleKind !== 'listing'} after={bought || wonBid} /> : <p className="calc-note small">Enter {bought ? 'the price you paid' : wonBid ? 'your winning bid' : offer && ownStage === 'contract' ? 'the agreed price' : offer ? 'your offer (the asking price)' : 'your bid'} to see the cash cushion, the stress test and how a lender sees this rent at that price.</p>}
        <HoldAndSell priceWord={word === 'Your offer' || word === 'Your bid' ? 'your price' : word.toLowerCase()} v={living && !(v.atPrice > 0) ? { ...v, value: 0 } : v} onPrice={offer} target={living || noReal ? 0 : r.maxBid} exampleValue={v.value === RENT_DEFAULTS.value && !typedKeys.has('value')} />
        {/* (A home you live in with no rent: the lender's rent test and nightly renting don't apply.) */}
        {at.price > 0 && !(living && !(v.monthlyRent > 0)) ? <LenderView v={v} at={at} onPrice={offer} /> : null}
        {!(living && !(v.monthlyRent > 0)) && <StrComparison v={v} />}
      </div>
      {!living && <StickyResult label={bought || wonBid ? 'Could have paid' : offer ? 'Price that meets the target' : 'Walk-away price'} value={noReal ? (bought || wonBid ? 'Cash is short' : 'No realistic price') : r.noBidWorks ? 'No price works' : Number.isFinite(r.maxBid) ? fmtMoney(r.maxBid) : 'No limit yet'} bad={r.noBidWorks || noReal} />}
    </div>
  );
}

// ---------------- Commercial income ----------------

const COMMERCIAL_GROUPS: CalcGroup<CommercialInputs>[] = [
  buyGroup<CommercialInputs>('Repairs, tenant improvements, leasing'),
  {
    title: 'Leasing it',
    fields: [
      { k: 'monthlyRent', label: 'Monthly rent, all spaces leased', unit: '$', hint: 'Market rent for each space.' },
      { k: 'otherMonthly', label: 'Other income, per month', unit: '$', hint: 'Parking, signs, storage. Not tenant reimbursements: see below.', more: 'Count each reimbursement once. The cost lines and the operating-cost percentage here are what you pay after tenants reimburse you, so leave reimbursements out of income. (If you’d rather add reimbursements as income, enter the full costs instead; the NOI comes out the same.)' },
      { k: 'vacancyPct', label: 'Vacancy and unpaid rent', unit: '%' },
      { k: 'expensePct', label: 'Operating costs', unit: '%', hint: 'Of rent collected. Or enter them line by line below.', more: 'Taxes, insurance, repairs, management and utilities you pay. It depends on the leases: under triple-net leases tenants pay most of these.', when: (v) => commercialLines(v, 1) === 0 },
      { k: 'leaseUpMonths', label: 'Months to lease it up', unit: 'mo', hint: 'Foreclosed buildings are often empty.' },
      { k: 'monthlyCarry', label: 'Costs while empty, per month', unit: '$' },
      { k: 'reservesYear', label: 'Set aside for replacements, per year', unit: '$', hint: 'Roof, HVAC, paving, and future tenant improvements and leasing commissions.', more: 'Repairs you budget for the purchase don’t pay for the next roof or the next tenant’s build-out. This comes out after NOI, so NOI and your cap rate stay the same; cash flow and cash-on-cash return drop. Ask your lender what reserve it underwrites.' },
    ],
  },
  {
    title: 'Operating costs, line by line (optional: replaces the % above, so fill in every line)',
    fields: [
      { k: 'opTaxYear', label: 'Property tax you pay, per year', unit: '$', hint: 'After what tenants reimburse under their leases.', more: 'Read each lease: under a triple-net (NNN) lease the tenant pays its share of taxes, insurance and common-area costs, so your cost is only the vacant spaces’ share. Under a gross lease you pay them. Any line here replaces the percentage above.' },
      { k: 'opInsuranceYear', label: 'Insurance you pay, per year', unit: '$' },
      { k: 'opRepairsYear', label: 'Repairs and upkeep, per year', unit: '$', hint: 'Including common areas, after what tenants reimburse.' },
      { k: 'opUtilitiesYear', label: 'Utilities you pay, per year', unit: '$' },
      { k: 'opManagementPct', label: 'Management', unit: '%', hint: 'Of rent collected.' },
      { k: 'opOtherYear', label: 'Everything else, per year', unit: '$', hint: 'Legal, accounting, leasing fees, licenses.' },
    ],
  },
  loanGroup<CommercialInputs>('Value once leased', 'From the value-by-income helper.'),
  {
    title: 'Your target',
    fields: [
      { k: 'targetCapPct', label: 'Cap rate you require on cost', unit: '%', hint: 'Income ÷ everything you pay (before loan fees).', more: 'Compare with the cap rates a local commercial broker or appraiser sees for this kind of property. Buying below market cap rates leaves no room for surprises.' },
      { k: 'minDscr', label: 'Lender’s minimum coverage', unit: 'x', hint: 'Often 1.25 for commercial.', when: (v) => v.loanPct > 0 },
    ],
  },
];

export function CommercialCalculator({ storageKey = 'fsf.calc.commercial.v1', exactKey = false, start = {}, regional = false, offer = false, saleKind, dealId }: { /** The kind of sale (a redemption wait before the deed is said). */ saleKind?: string; /** The saved deal (an IRS sale's picked rule). */ dealId?: string; storageKey?: string; exactKey?: boolean; start?: Partial<CommercialInputs>; regional?: boolean; offer?: boolean }) {
  const commRegion = useCalcRegion();
  const cMode = !!dealId && (() => { const od = loadDeals().find((x) => x.id === dealId); return !od ? false : !offer && ['contract', 'closed', 'owned'].includes(stageOf(od)) ? (beforeDeed(od) ? 'cert' as const : stageOf(od) === 'contract' ? 'won' as const : 'after' as const) : offer && ['closed', 'owned'].includes(stageOf(od)) ? 'bought' as const : sealedBid(od); })();
  const ct = useRegionTax(COMMERCIAL_GROUPS, false, cMode, !!dealId && (() => { const od = loadDeals().find((x) => x.id === dealId); return !!od && caCourtUnconfirmed(od); })());
  const [saved, set, typed, typedKeys] = useSaved<CommercialInputs>(offer && !exactKey ? offerKey(storageKey) : storageKey, { ...COMMERCIAL_DEFAULTS, ...start }, regional ? { transferTaxPer500: ct.per500 } : {});
  const v = offer ? { ...saved, buyerPremiumPct: 0 } : saved;
  const rCap = commercialMaxBid(v, offer);
  const uncapped = commercialMaxBid({ ...v, cashAvailable: 0 }, offer);
  const noReal = noRealisticPrice(rCap, uncapped, v.value);
  // Won or bought, the price is fixed: the most this plan could have paid is the deal's own, leaving your cash aside.
  const cAfter = !!dealId && (() => { const od = loadDeals().find((x) => x.id === dealId); if (!od) return false; const st = stageOf(od); return offer ? ['closed', 'owned'].includes(st) : ['contract', 'closed', 'owned'].includes(st); })();
  const r = cAfter && rCap.limitedBy === 'cash' && !noReal && !rCap.noBidWorks && !uncapped.noBidWorks && Number.isFinite(uncapped.maxBid) ? uncapped : rCap;
  const n = commercialNoi(v);
  // Commercial cash doesn't follow My plan (the results compare with it instead), so its help says so.
  const groups = (offer ? forOffer(ct.groups, cMode === 'bought') : ct.groups).map((g) => ({ ...g, fields: g.fields.map((f) => (f.k === 'loanPct' && offer && cMode !== 'bought' ? { ...f, hint: 'Commercial lenders often lend 65–75% of the price or value; use your lender’s figure. 0 for all cash.*' } : f.k === 'leaseUpMonths' && offer && cMode !== 'bought' ? { ...f, hint: 'Empty or partly leased buildings can take months to fill: ask the broker for the rent roll and how long each space sat empty.' } : f.k === 'cashAvailable' && cMode === true ? { ...f, more: `Eureka County’s sale is sealed-bid: the full payment goes in with your bid, before the sale. Enter the cash you can put in, and the price is capped at what it covers. Until you type a figure, the results compare the cash it needs with your investable cash in My plan; a 0 you type means no limit and no comparison. Subtract the reserves your lender wants you to keep.` } : f.k === 'cashAvailable' && !cMode ? { ...f, more: 'Enter the cash you can put in, and the price is capped at what it covers. Until you type a figure, the results compare the cash it needs with your investable cash in My plan; a 0 you type means no limit and no comparison. Subtract the reserves your lender wants you to keep.' } : f)) }));
  const still = exampleLabels(visibleFields(groups, v), v, COMMERCIAL_DEFAULTS, typedKeys, new Set([...NOT_EXAMPLES, ...Object.keys(start)]));
  const allExample = !typed && Object.keys(start).length === 0;
  // Commercial cash isn't taken from My plan: with no cash entered here (a typed 0 is no limit), compare the cash the
  // walk-away price needs (all of it until an auction's refinance) with My plan's.
  const planCash = investorProfile().investable;
  const cashTyped = typedKeys.has('cashAvailable');
  const walk = !r.noBidWorks && Number.isFinite(r.maxBid) && r.maxBid > 0 ? commercialAtPrice(v, Math.round(r.maxBid), offer) : null;
  const walkNeed = walk ? (!offer && walk.loan > 0 ? walk.allIn : walk.cashIn) : 0;
  const walkShort = !!walk && !(v.cashAvailable > 0) && !cashTyped && planCash > 0 && walkNeed > planCash;
  // A saved deal under contract, won or bought: the price is fixed, not a bid or offer still to make.
  const cStage = savedStageOf(dealId);
  const cDeal = dealId ? loadDeals().find((x) => x.id === dealId) : undefined;
  const cctx: SettledContext = { kind: saleKind, state: commRegion.state ?? undefined, county: cDeal?.county, payOverdue: !!cDeal && pricePhase(cDeal) === 'owed' ? paymentPassed(cDeal) || undefined : undefined, noDeed: !!cDeal && !offer && noDeedOf(cDeal) };
  const cPhase: 'agreed' | 'won' | 'bought' | undefined = offer ? (cStage === 'contract' ? 'agreed' : ['closed', 'owned'].includes(cStage) ? 'bought' : undefined) : ['contract', 'closed', 'owned'].includes(cStage) ? 'won' : undefined;
  return (
    <div className="calc">
      <div className="calc-inputs"><ExampleInputs labels={still} all={allExample} /><CalcFields groups={groups} values={v} onChange={set} /></div>
      <div className="calc-results">
        {!offer && rentWaitNote(commRegion.state, saleKind, dealId) && <p className="caution" role="note"><strong>Plan for little or no rent until the redemption period ends.</strong> {rentWaitNote(commRegion.state, saleKind, dealId)} {RENT_WAIT_ADVICE}.</p>}
      <p className="small muted">Returns and cash flow are before income tax. Depreciation and your personal taxes are not included.</p>
        <CommercialAtPrice ctx={cctx} phase={cPhase} cashPhase={cDeal && cPhase ? pricePhase(cDeal) : null} v={v} offer={offer} setPrice={(price) => set('atPrice', price)} target={noReal ? NaN : r.maxBid} cashTyped={cashTyped} capTyped={typedKeys.has('targetCapPct')} rentTyped={!exactKey || typedKeys.has('monthlyRent')} dscrTyped={typedKeys.has('minDscr')} />
        {n.byLine && (() => {
          const blank = ([['opTaxYear', 'property tax'], ['opInsuranceYear', 'insurance'], ['opRepairsYear', 'repairs'], ['opUtilitiesYear', 'utilities'], ['opManagementPct', 'management']] as const).filter(([k]) => !(Number(v[k]) > 0)).map(([, label]) => label);
          if (!blank.length) return null;
          const estimate = Math.round((n.collected * Math.min(Number(v.expensePct) || 0, 100)) / 100);
          return <p className="verify" role="note"><strong>Check your cost lines.</strong> Once you enter any line, the lines replace the {v.expensePct}% estimate, and blank lines count as $0. Still blank: {blank.join(', ')}. Your lines total {fmtMoney(Math.round(n.expenses))} a year; the % estimate was {fmtMoney(estimate)}.</p>;
        })()}
        {/* An auction purchase's later loan is sized on the value: with no value entered, no loan is counted. */}
        {!offer && v.loanPct > 0 && !(v.value > 0) && <p className="calc-note small" role="note"><strong>No loan is counted yet: the value is blank.</strong> A loan after an auction is sized on the value an appraisal would support. Enter it (under the loan terms) to include the loan in the cash and the walk-away price.</p>}
        <HoldResults commercial ctx={{ ...cctx, quiet: true }} cashPhase={cDeal && cPhase ? pricePhase(cDeal) : null} priceWord={cPhase === 'agreed' ? 'the agreed price' : cPhase === 'won' ? 'your winning bid' : cPhase === 'bought' ? 'the price you paid' : 'your price'} headLabel="Walk-away price" agreed={cPhase === 'agreed'} after={cPhase === 'won' || cPhase === 'bought'} dscrTyped={typedKeys.has('minDscr')} capTarget={v.targetCapPct} r={r} title="Walk-away price for the income" target={`Yields ${typedKeys.has('targetCapPct') ? 'your' : 'our example'} ${v.targetCapPct}% cap rate on everything you pay before loan fees, including ${fmtMoney(r.leaseUpCost)} of costs while you lease it up${offer ? ' and the loan payments in those months' : ''}.`} noiNote={`Rent collected ${fmtMoney(Math.round(n.collected))} a year, operating costs ${fmtMoney(Math.round(n.expenses))} (${n.byLine ? 'from your line items; any line left at 0 counts as $0, not as the % estimate' : `${v.expensePct}% of rent collected`}).`} minDscr={v.minDscr} offer={offer} examples={still.length} allExample={allExample} noRealistic={noReal} hasLoan={v.loanPct > 0 && (offer || v.value > 0)} supported={uncapped.noBidWorks ? NaN : uncapped.maxBid} />
        {walkShort && !cPhase && <PlanCashNote need={walkNeed} planCash={planCash} offer={offer} auctionDay={r.cashAtAuction} noLoan={offer && !(v.loanPct > 0)} />}
      </div>
      <StickyResult label={cPhase === 'won' || cPhase === 'bought' ? 'Could have paid' : 'Walk-away price'} value={noReal ? (cPhase === 'won' || cPhase === 'bought' ? 'Cash is short' : 'No realistic price') : r.noBidWorks ? 'No price works' : Number.isFinite(r.maxBid) ? fmtMoney(r.maxBid) : 'No limit yet'} bad={r.noBidWorks || noReal} />
    </div>
  );
}

/** The commercial verdict at your price, naming each test it misses (return on cost, the coverage minimum, cash flow). */
function commercialVerdict(v: CommercialInputs, a: ReturnType<typeof commercialAtPrice>, capTyped: boolean, cashShort = false, dscrTyped = true): string {
  // The cash it needs is more than you entered (or My plan's): named in the verdict, with the figures just below.
  const short = cashShort ? ' It needs more cash than you have (below).' : '';
  const target = `${capTyped ? 'your' : 'our example'} ${v.targetCapPct}% return-on-cost target`;
  // A 0 target is no target (the walk-away price asks for one): nothing to meet or miss on return on cost.
  const noCap = !(v.targetCapPct > 0);
  const misses: string[] = [];
  if (!noCap && a.capOnCost !== null && capMisses(a.capOnCost, v.targetCapPct)) misses.push(`${target} (${capText(a.capOnCost, v.targetCapPct)}% at this price)`);
  if (!a.loanOk && a.dscr !== null) misses.push(`${dscrTyped ? 'your' : 'our example'} ${v.minDscr}× income coverage minimum (${dscrText(a.dscr)}×)`);
  const noFlow = a.cashFlow <= 0 ? 'has no positive cash flow' : '';
  if (noCap) {
    const parts = [...misses.map((m) => `misses ${m}`), ...(noFlow ? [noFlow] : [])];
    return `No return-on-cost target entered yet: enter the cap rate you require to compare.${parts.length ? ` It ${parts.join(' and ')}.` : ''}${cashShort ? ` It${parts.length ? ' also' : ''} needs more cash than you have (below).` : ''}`;
  }
  if (a.capOnCost === null && !misses.length && !noFlow) return `No return on cost to compare yet with these numbers.${short}`;
  if (!misses.length && !noFlow) return `Meets ${target}${a.loan > 0 ? ' and the income coverage minimum' : ''} and has positive cash flow with these numbers.${short}`;
  const missText = misses.length ? `Misses ${misses.join(' and ')}` : '';
  return `${missText}${missText && noFlow ? ', and ' : ''}${missText ? noFlow : noFlow.replace(/^h/, 'H')}.${cashShort ? ' It also needs more cash than you have (below).' : ''}`;
}

function CommercialAtPrice({ ctx, phase, cashPhase = null, v, offer, setPrice, target, cashTyped = false, capTyped = false, rentTyped = true, dscrTyped = false }: { /** A saved deal under contract, won or bought. */ phase?: 'agreed' | 'won' | 'bought'; /** The same for the cash advice: agreed, a won bid maybe still owed, or paid. */ cashPhase?: 'agreed' | 'owed' | 'paid' | null; /** The kind of sale and state for the after-price advice. */ ctx?: SettledContext; /** The minimum coverage was typed (else our example). */ dscrTyped?: boolean; /** The rent was typed (else our example: not saved to My deals). */ rentTyped?: boolean; v: CommercialInputs; offer: boolean; setPrice: (n: number) => void; target: number; /** A cash figure was typed here (a typed 0 is no limit). */ cashTyped?: boolean; /** The cap-rate target was typed (else it's our example). */ capTyped?: boolean }) {
  const a = v.atPrice > 0 ? commercialAtPrice(v, v.atPrice, offer) : null;
  const word = phase === 'bought' ? 'The price you paid' : phase === 'won' ? 'Your winning bid' : phase === 'agreed' ? 'The agreed price' : offer ? 'Your offer' : 'Your bid';
  const meets = a && v.targetCapPct > 0 && a.capOnCost !== null && !capMisses(a.capOnCost, v.targetCapPct) && a.loanOk && a.cashFlow > 0;
  // Your own cash at this price (all of it until an auction's refinance), against the cash entered here, else My plan's.
  const planCash = investorProfile().investable;
  const need = a ? (!offer && a.loan > 0 ? a.allIn : a.cashIn) : 0;
  const planShort = !!a && !(v.cashAvailable > 0) && !cashTyped && planCash > 0 && need > planCash;
  return (
    <section className="calc-at-price" aria-label="Commercial results at your price">
      <PriceHead level={3} kind="yours" label={word} price={a?.price ?? null} result={a ? a.cashFlow / 12 : null} note={phase ? `${word}: the result using the income, costs, lease-up period and loan entered above.` : 'Your actual price, using the income, costs, lease-up period and loan entered above.'} />
      <label className="field"><span>{word} ($)</span><NumInput blank max={1e9} value={v.atPrice} onValue={(n) => setPrice(n ?? 0)} /></label>
      {!phase && Number.isFinite(target) && target > 0 && <button type="button" className="linkish" onClick={() => setPrice(target)}>Use the walk-away price ({fmtMoney(target)})</button>}
      {!a ? <p>{phase ? `Enter ${word.toLowerCase()} to compare this property with your targets.` : offer ? 'Enter the asking price or your proposed price to compare this property with your targets.' : 'Enter the bid you plan to make to compare this property with your targets.'}</p> : <>
        {!rentTyped && <p className="calc-note small" role="note"><strong>This uses our example rent.</strong> Type the building’s rent to save these results to My deals and the deal packet.</p>}
        <p data-result className={meets && !planShort && !(v.cashAvailable > 0 && need > v.cashAvailable) ? 'notice' : 'caution'}>{commercialVerdict(v, a, capTyped, planShort || (v.cashAvailable > 0 && need > v.cashAvailable), dscrTyped)} Verify the income, costs and loan terms before relying on this result.</p>
        {v.cashAvailable > 0 && need > v.cashAvailable && <p className="caution">{cashPhase ? 'The cash you’re putting in' : 'Your entered cash'} does not cover this price and the modeled costs.{cashPhase ? ` ${cashPhase === 'paid' ? 'Update your cash with what you actually put in.' : cashPhase === 'owed' ? owedWords(a.price, v.cashAvailable, 'the cash you’re putting in', ctx) : cashShortAfter(cashPhase, ctx)}` : ''}</p>}
        {planShort && <p className="caution">It needs about {fmtMoney(Math.round(need))} of your cash, more than the {fmtMoney(Math.round(planCash))} of investable cash in My plan. {cashPhase ? (cashPhase === 'owed' ? owedWords(a.price, planCash, 'My plan’s cash', ctx) : cashShortAfter(cashPhase, ctx)) : <button type="button" className="linkish" onClick={(e) => focusCalcField(e.currentTarget, 'cashAvailable')}>Enter your cash</button>}</p>}
        {!offer && a.loan > 0 && <p className="caution">The loan is a later refinance, not cash available at the auction. Until it closes, the full purchase and costs are your cash.</p>}
        <dl className="calc-kv">
          <div><dt>Net operating income, per year</dt><dd>{fmtMoney(Math.round(a.noi))}</dd></div>
          <div><dt>Everything you pay, ready to lease, before loan fees</dt><dd>{fmtMoney(Math.round(a.allIn))}</dd></div>
          <div><dt>Lease-up carrying costs</dt><dd>{fmtMoney(Math.round(a.leaseUpCost))}</dd></div>
          {a.leaseUpDebt > 0 && <div><dt>Loan payments during lease-up (included above)</dt><dd>{fmtMoney(Math.round(a.leaseUpDebt))}</dd></div>}
          <div><dt>Your cash in, including loan fees</dt><dd>{a.cashIn < 0 ? `None: the refinance returns all your cash and ${fmtMoney(Math.round(-a.cashIn))} more, if approved` : fmtMoney(Math.round(a.cashIn))}</dd></div>
          <div><dt>Debt service, per year</dt><dd>{fmtMoney(Math.round(a.debtService))}</dd></div>
          <div><dt>Replacement reserves, per year</dt><dd>{fmtMoney(Math.round(a.reserves))}</dd></div>
          <div><dt>Cash flow per month, before income tax</dt><dd>{fmtMoney(Math.round(a.cashFlow / 12))}</dd></div>
          <div><dt>Cap rate on purchase price</dt><dd>{capPctText(a.capOnPrice, v.targetCapPct)}</dd></div>
          <div><dt>Cap rate on total cost before loan fees</dt><dd>{capPctText(a.capOnCost, v.targetCapPct)}{v.targetCapPct > 0 ? ` (target ${v.targetCapPct}%)` : ''}</dd></div>
          <div><dt>Cash-on-cash return, before income tax</dt><dd>{capPctText(a.cashOnCash)}</dd></div>
          {a.dscr !== null && <div><dt>Income coverage ({dscrTyped ? 'your' : 'our example'} minimum {v.minDscr}×)</dt><dd>{dscrText(a.dscr)}× — {a.loanOk ? 'meets' : 'below'} the minimum</dd></div>}
        </dl>
      </>}
    </section>
  );
}

// ---------------- Lien certificates ----------------

const LIEN_GROUPS: CalcGroup<LienInputs>[] = [
  {
    title: 'The certificate',
    fields: [
      { k: 'price', label: 'Certificate price', unit: '$', hint: 'What you pay for it.' },
      { k: 'fees', label: 'Fees you pay', unit: '$', hint: 'Anything not repaid to you.' },
      { k: 'ratePctMonth', label: 'Interest', unit: '%/mo', hint: '1% a month on the price in Nevada (NRS 271.610); confirm the terms on the Treasurer’s notice of sale.', more: 'Nevada gives the certificate buyer 1% a month on the price (NRS 271.610); NRS 271.595 caps redemption interest at 1% a month. Confirm the terms on the Treasurer’s notice of sale.' },
    ],
  },
  {
    title: 'Timing',
    fields: [
      { k: 'monthsToRedeem', label: 'Months until the owner pays', unit: 'mo', hint: 'Most owners redeem.*' },
      { k: 'payoutDelayMonths', label: 'Months until you’re paid', unit: 'mo', hint: 'After they redeem; often 1–2*.' },
    ],
  },
];

const AZ_LIEN_GROUPS: CalcGroup<LienInputs>[] = [
  {
    title: 'The certificate',
    fields: [
      { k: 'price', label: 'Lien amount you pay', unit: '$', hint: 'The unpaid taxes, interest and fees on the lien, plus the $10 certificate fee (repaid with interest).' },
      { k: 'fees', label: 'Fees you pay', unit: '$', hint: 'The processing fee (up to $10 per lien, not repaid) plus any fee the county’s online sale site charges (often a few dollars per parcel, not repaid*). Put the $10 certificate fee in the price instead: it’s repaid with interest. Confirm all fees in the county’s sale terms.', more: 'The treasurer may charge a processing fee of up to $10 per lien (A.R.S. 42-18116), which isn’t repaid. It also collects a $10 fee for each certificate (A.R.S. 42-18118); like the $5 fee each time you pay later years’ taxes (A.R.S. 42-18121), it’s repaid with interest at your rate if the owner redeems (A.R.S. 42-18153).' },
      { k: 'ratePctMonth', label: 'Interest', unit: '%/mo', hint: 'The rate you win, divided by 12. At most 16% a year (1.33% a month).', more: 'Bidders bid the interest rate down from 16% a year; the lien earns simple interest at the winning rate from the first day of the next month, and part of a month counts as a whole month (A.R.S. 42-18053 and 42-18114).' },
    ],
  },
  {
    title: 'Timing',
    fields: [
      { k: 'monthsToRedeem', label: 'Months until the owner pays', unit: 'mo', hint: 'Most owners redeem.*' },
      { k: 'payoutDelayMonths', label: 'Months until you’re paid', unit: 'mo', hint: 'After they redeem.' },
    ],
  },
];

const AZ_LIEN_DEFAULTS: LienInputs = { price: 2_000, fees: 10, ratePctMonth: 0.75, monthsToRedeem: 12, payoutDelayMonths: 1 };

export function LienCalculator({ storageKey }: { storageKey?: string } = {}) {
  const region = useCalcRegion();
  const az = region.state === 'AZ';
  // A saved deal keeps its own numbers; an unsaved one uses the draft key, which moves to the deal when it's saved.
  const [v, set, typed, typedKeys] = useSaved<LienInputs>(storageKey ?? (az ? 'fsf.calc.lien.az.v1' : 'fsf.calc.lien.v1'), az ? AZ_LIEN_DEFAULTS : LIEN_DEFAULTS);
  const y = lienYield(v);
  const groups = az ? AZ_LIEN_GROUPS : LIEN_GROUPS;
  const still = exampleLabels(visibleFields(groups, v), v, az ? AZ_LIEN_DEFAULTS : LIEN_DEFAULTS, typedKeys);
  // Above the legal rate (Arizona: 16% a year, A.R.S. 42-18053; Nevada: 1% a month, NRS 271.610): usually a yearly rate
  // typed into the monthly box.
  const overCap = v.ratePctMonth > (az ? 16 / 12 : 1) + 0.001;
  return (
    <div className="calc">
      <div className="calc-inputs"><ExampleInputs labels={still} all={!typed} /><CalcFields groups={groups} values={v} onChange={set} /></div>
      <div className="calc-results">
      <p className="small muted">Interest and yields are before income tax: the interest a certificate earns is usually taxable income.*</p>
        {overCap && <p className="calc-verdict bad" role="note"><strong>That’s more than {az ? 'Arizona’s legal maximum of 16% a year (1.33% a month)' : 'Nevada’s 1% a month'}.</strong> {az ? 'Enter the yearly rate you won divided by 12 (10% a year is 0.83% a month).' : 'Check the rate in the notice of sale and enter it as a monthly rate.'}</p>}
        <div className={`calc-max${overCap ? ' bad' : ''}`}>
          <span>Your yearly yield</span>
          <strong>{overCap ? 'Check the rate' : pctText(y.yearlyYield)}</strong>
          <small>{overCap ? 'The rate entered is above the legal maximum, so the yield it gives isn’t possible.' : 'On the cash you put in, counting the wait until you’re paid. Not a guarantee.'}</small>
        </div>
        <ExampleResults count={still.length} all={!typed} what="yield" />
        {/* Washoe County Treasurer (Special Assessments): "The monthly interest of one percent will not be prorated." */}
        {!az && region.county === 'Washoe' && !Number.isInteger(Math.round(v.monthsToRedeem * 100) / 100) && <p className="note small" role="note">Washoe County says its 1% a month “will not be prorated”, so a part month may not earn its share. This counts {Math.round(v.monthsToRedeem * 100) / 100} months; ask the Treasurer how a part month is counted.</p>}
        {!overCap && <dl className="calc-kv" data-result>
          <div><dt>Interest you’d earn</dt><dd>{fmtMoney(Math.round(y.interest))}</dd></div>
          <div><dt>You’re repaid</dt><dd>{fmtMoney(Math.round(y.payoff))}</dd></div>
          <div><dt>Profit after fees</dt><dd>{fmtMoney(Math.round(y.profit))}</dd></div>
        </dl>}
        {az ? (
          <>
            <p className="calc-note small">
              It’s a lien, not the property. The owner can pay it off at any time. After three years (and within ten) you can go to court to foreclose
              the right to redeem; if you don’t act within ten years, the lien expires. <a href="#/learn/forced-sales">How Arizona tax liens work&nbsp;→</a>
            </p>
            <p className="muted small">An estimate, not advice. Confirm the terms with the county treasurer before the February sale.</p>
          </>
        ) : (
          <>
            <p className="calc-note small">
              It’s a certificate, not the property. The owner keeps the home and can pay it off. You can ask for a deed only if they don’t redeem in time: 2 years if the parcel had a home or other significant permanent improvement (as the city, town or county decides), otherwise 120 days. After that, you must give the owner the notice the law requires (usually through your attorney), the owner still has 60 days to pay, and any delinquent taxes must be paid before the deed (NRS 271.595)*. The certificate expires 3 years after the redemption period ends (unless a court order or stay pauses that time), and no deed can be issued unless your demand for a deed reached the Treasurer before then (NRS 271.595(6), (7)). <a href="#/playbooks/sid">How lien certificates work&nbsp;→</a>
            </p>
            <p className="muted small">An estimate, not advice. Later taxes you pay can be added to the certificate with interest if you give the Treasurer written notice.</p>
          </>
        )}
      </div>
      <StickyResult label="Your yearly yield" value={overCap ? 'Check rate' : pctText(y.yearlyYield)} bad={overCap} />
    </div>
  );
}

// ---------------- Seller financing ----------------

const SELLER_FINANCE_GROUPS: CalcGroup<SellerFinanceInputs>[] = [
  {
    title: 'The seller’s terms',
    fields: [
      { k: 'price', label: 'Price', unit: '$' },
      { k: 'downPct', label: 'Down payment', unit: '%' },
      { k: 'ratePct', label: 'Interest rate', unit: '%/yr' },
      { k: 'amortYears', label: 'Payment figured over', unit: 'yr', hint: 'Often 30 years, even with a balloon.' },
      { k: 'balloonYears', label: 'Balloon due after', unit: 'yr', hint: '0 if it pays off over the term.', more: 'A balloon means the rest of the loan is due at once, years before it would be paid off. Most buyers plan to refinance with a bank by then. If you can’t (rates rose, the value fell, your credit changed), you can lose the property and what you’ve paid in.' },
    ],
  },
  {
    title: 'Compared with a bank loan',
    fields: [
      { k: 'bankDownPct', label: 'Bank’s down payment', unit: '%', hint: 'An investment property: often 20–25%.' },
      { k: 'bankRatePct', label: 'Bank’s rate', unit: '%/yr' },
    ],
  },
];

/** Seller financing next to a bank loan: the payment, the balloon and how you'd pay it, and the cash it saves now. */
export function SellerFinanceCalculator({ sticky = true }: { /** Off where it sits under another calculator, so only one pinned bar shows. */ sticky?: boolean } = {}) {
  const [v, set, typed, typedKeys] = useSaved<SellerFinanceInputs>('fsf.calc.sellerfinance.v1', SELLER_FINANCE_DEFAULTS);
  const r = sellerFinance(v);
  const still = exampleLabels(visibleFields(SELLER_FINANCE_GROUPS, v), v, SELLER_FINANCE_DEFAULTS, typedKeys);
  return (
    <div className="calc">
      <div className="calc-inputs"><ExampleInputs labels={still} all={!typed} /><CalcFields groups={SELLER_FINANCE_GROUPS} values={v} onChange={set} /></div>
      <div className="calc-results">
      <p className="small muted">Returns and cash flow are before income tax. Depreciation and your personal taxes are not included.</p>
        <div className={`calc-max${r.balloon > 0 ? ' bad' : ''}`}>
          <span>{r.balloon > 0 ? `Balloon due in year ${r.balloonYears}` : 'Monthly payment to the seller'}</span>
          <strong>{fmtMoney(Math.round(r.balloon > 0 ? r.balloon : r.monthly))}</strong>
          <small>{r.balloon > 0 ? `About ${Math.round(r.balloonPctOfPrice * 100)}% of the price, still owed. Plan now how you’ll pay it: usually a bank refinance, which needs the value, your income and rates to cooperate.` : 'It pays off over the term, with no balloon.'}</small>
        </div>
        <ExampleResults count={still.length} all={!typed} what="payment" />
        <dl className="calc-kv">
          <div><dt>Down payment</dt><dd>{fmtMoney(Math.round(r.down))}</dd></div>
          <div><dt>Monthly payment (principal and interest)</dt><dd>{fmtMoney(Math.round(r.monthly))}</dd></div>
          <div><dt>Interest paid {r.balloon > 0 ? 'before the balloon' : 'over the loan'}</dt><dd>{fmtMoney(Math.round(r.interestPaid))}</dd></div>
          <div><dt>Bank route: down payment</dt><dd>{fmtMoney(Math.round(r.bankDown))}</dd></div>
          <div><dt>Bank route: monthly payment (30 years)</dt><dd>{fmtMoney(Math.round(r.bankMonthly))}</dd></div>
          <div><dt>{r.cashSaved >= 0 ? 'Cash you keep now with the seller’s terms' : 'Extra cash the seller’s terms need up front'}</dt><dd>{fmtMoney(Math.abs(Math.round(r.cashSaved)))}</dd></div>
        </dl>
        <p className="calc-note small">
          Add property taxes and insurance to the payment, and check whether the seller still has a mortgage: a due-on-sale clause can let their lender call the
          loan. Have an attorney or title company prepare the note and deed of trust, record them, and use escrow for payments. <a href="#/learn/creative">Seller financing rules in your state&nbsp;→</a>
        </p>
      </div>
      {sticky && <StickyResult label={r.balloon > 0 ? 'Balloon due' : 'Monthly payment'} value={fmtMoney(Math.round(r.balloon > 0 ? r.balloon : r.monthly))} bad={r.balloon > 0} />}
    </div>
  );
}
