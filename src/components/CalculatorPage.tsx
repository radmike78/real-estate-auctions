import { azutRunsWords, soldOf, payoffStepShown, REDEEMED_ROW, REDEEMED_SOLD_ROW, paidAtWin, redeemedDeal, caRedeemedAfterSale, caRedeemedSettled, redeemedFinished, savedStageOf, liveIn, prettyDay, redemptionEndedOn, redemptionOver, redemptionPast } from '../lib/dealStage';
import type { Deal } from '../lib/analyze';
import { useEffect, useState } from 'react';
import { CONFIRMED_EVENT } from '../lib/calcConfirmation';
import { CA_COURT_PAID_NO, CA_COURT_PAID_YES, CA_COURT_RED_NO, CA_COURT_RED_YES, caAskBack, caCourtAnswer, caCourtAsksNow, caCourtPaidAnswer, caRedemption, courtRedemption, azCourtAbandoned, txRedemption, ruleFor, irsWithoutRedemption, undoCaCourtNoneConfirm } from '../lib/dealPacket';
import { PROGRESS_EVENT } from '../lib/roadmapState';
import { stateByCode, type StateCode } from '../lib/regions';
import { investorProfile, profileStart, commercialProfileStart } from '../lib/myPlan';
import BidCalculator, { PacketLinked } from './BidCalculator';
import { CommercialCalculator, LienCalculator, RentCalculator, SellerFinanceCalculator } from './HoldCalculators';
import PageHero from './PageHero';
import StrategyTabs from './StrategyTabs';

/** The four calculators, one per strategy (also used on Analyze a deal). */
/** The calculators. `initial` opens a tab; `state` hides tools that don’t apply there (liens: Nevada SID and Arizona tax liens). */
export function Calculators({ initial, onTab, state, offer = false, dealId, onAnalyze = false, lien = true, saleKind }: { /** The kind of sale chosen in Analyze. */ saleKind?: string; initial?: string; onTab?: (key: string) => void; state?: StateCode; offer?: boolean; /** Show the lien tab (Analyze shows it only for lien sales). */ lien?: boolean; /** A deal saved in Analyze: its numbers are kept with it. */ dealId?: string; /** On Analyze before the deal is saved: numbers are kept as a draft and move to the deal when it's saved. */ onAnalyze?: boolean } = {}) {
  const k = (kind: string) => (dealId ? `fsf.calc.${kind}.${dealId}${offer ? '-offer' : ''}.v1` : undefined);
  const bid = offer ? 'offer' : 'bid';
  // (An offer under contract: the price is agreed, not yet closed.)
  const agreedDeal = offer && !!dealId && savedStageOf(dealId) === 'contract';
  // (The live-in-one-unit answer changes the Buy and hold description.)
  const [, setHomeTick] = useState(0);
  useEffect(() => { const on = () => setHomeTick((n) => n + 1); window.addEventListener(PROGRESS_EVENT, on); return () => window.removeEventListener(PROGRESS_EVENT, on); }, []);
  return (
    <>
      <StrategyTabs
        initial={initial}
        onChange={onTab}
        hideTabs={onAnalyze}
        strategies={[
          { key: 'flip', label: 'Fix and flip (fix and sell)', about: dealId && (offer ? ['closed', 'owned'] : ['contract', 'closed', 'owned']).includes(savedStageOf(dealId) ?? '') ? `Its numbers at ${offer ? 'the price you paid' : 'your winning bid'} (enter it in the results, below the breakdown), against the most this plan could have paid, when you fix it up and sell it.` : agreedDeal ? 'Its numbers at the agreed price, against the most this plan could pay, when you fix it up and sell it.' : `The most you can ${bid} and still make your profit when you fix it up and sell it.`, render: () => <BidCalculator headingLevel={2} offer={offer} saleKind={saleKind} saveAs={dealId ? `analyzed-${dealId}` : onAnalyze ? 'analyze-draft' : undefined} /> },
          { key: 'rent', label: 'Buy and hold (keep and rent)', about: offer && (dealId && saleKind ? liveIn({ id: dealId, kind: saleKind as Deal['kind'], plan: 'rent' }) : !!investorProfile().ownerOccupant) ? (dealId && ['closed', 'owned'].includes(savedStageOf(dealId) ?? '') ? 'What living in one unit costs each month, after the other units’ rent, at the price you paid (enter it under Start with these numbers).' : (agreedDeal ? 'What living in one unit costs each month, after the other units’ rent, at the agreed price, and the cash it needs.' : 'What living in one unit costs each month, after the other units’ rent, at your offer, and the cash it needs.')) : dealId && (offer ? ['closed', 'owned'] : ['contract', 'closed', 'owned']).includes(savedStageOf(dealId) ?? '') ? `Its numbers as a rental at ${offer ? 'the price you paid' : 'your winning bid'} (enter it under Start with these numbers), against the most this plan could have paid.` : agreedDeal ? 'Its numbers as a rental at the agreed price, against the most this plan could pay.' : `The most you can ${bid} and still get your return on the cash you leave in, with or without a loan afterward.`, render: () => <RentCalculator saleKind={saleKind} dealId={dealId} regional={!!state} offer={offer} storageKey={k('rent')} exactKey={!!dealId} start={onAnalyze ? profileStart(investorProfile(), offer) : undefined} /> },
          { key: 'commercial', label: 'Commercial income', about: dealId && (offer ? ['closed', 'owned'] : ['contract', 'closed', 'owned']).includes(savedStageOf(dealId) ?? '') ? `Its income numbers at ${offer ? 'the price you paid' : 'your winning bid'} (enter it in the results), counting the months it takes to lease it up.` : agreedDeal ? 'Its income numbers at the agreed price, counting the months it takes to lease it up.' : `The most you can ${bid} for a building’s income, counting the months it takes to lease it up.`, render: () => <CommercialCalculator saleKind={saleKind} dealId={dealId} regional={!!state} offer={offer} storageKey={k('commercial')} exactKey={!!dealId} start={onAnalyze ? commercialProfileStart(investorProfile(), offer) : undefined} /> },
          { key: 'seller', label: 'Seller financing', about: 'When the seller is the lender: the payment, the balloon you’ll have to pay off, and the cash it saves against a bank loan.', render: () => <SellerFinanceCalculator /> },
          { key: 'lien', label: 'Lien certificate', about: 'What a special improvement district (SID) lien certificate earns per year, counting the wait to be paid.', render: () => <LienCalculator storageKey={dealId ? `fsf.calc.lien.${dealId}${state === 'AZ' ? '-az' : ''}.v1` : undefined} /> },
        ].filter((s) => (s.key !== 'lien' || (lien && (!state || state === 'NV' || state === 'AZ'))) && (s.key !== 'seller' || offer || !state)).map((s) => (s.key === 'lien' && state === 'AZ' ? { ...s, label: 'Tax lien', about: 'What an Arizona tax lien certificate earns per year at the rate you win, counting the wait to be paid.' } : s))}
      />
      <p className="muted small">The results are only as good as the numbers you enter; they aren’t a guarantee of profit.</p>
      <BeforeYouCommit plan={initial} state={state} saleKind={saleKind} dealId={dealId} />
    </>
  );
}

/** The checks that most often change a beginner's numbers, shown where the decision is made. */
export function BeforeYouCommit({ plan, state, saleKind, dealId }: { plan?: string; state?: StateCode; saleKind?: string; dealId?: string }) {
  // (Re-read when Fix and sell saves a rule: the redemption lines follow it.)
  const [, setTick] = useState(0);
  useEffect(() => { const on = () => setTick((n) => n + 1); window.addEventListener(CONFIRMED_EVENT, on); window.addEventListener(PROGRESS_EVENT, on); return () => { window.removeEventListener(CONFIRMED_EVENT, on); window.removeEventListener(PROGRESS_EVENT, on); }; }, []);
  // An IRS sale with "No redemption" picked (a court-ordered sale): no 180-day line.
  const irsNone = saleKind === 'irs' && !!dealId && !!state && irsWithoutRedemption({ state, kind: 'irs', id: dealId, plan: 'flip' });
  // A home you'll live in with no rent counted: no vacancies or renting rules.
  const living = !!dealId && !!saleKind && plan === 'rent' && liveIn({ id: dealId, kind: saleKind as Deal['kind'], plan: 'rent' });
  // Past the sale (won, closed or owned): not "before you bid".
  // (calows24, T32-F3: a California court or HOA deal marked redeemed: still past the sale at Passed, and told it was redeemed.)
  const azUtCourtRed0 = !!state && saleKind === 'court' && courtRedemption({ state, kind: 'court', id: dealId });
  const txRed0 = !!state && (saleKind === 'taxSale' || saleKind === 'hoa') && txRedemption({ state, kind: saleKind as Deal['kind'], id: dealId });
  // (xs1, E7: and any state's deal redeemed after the reader sold it, told it the same way.)
  const soldRedeemed = !!dealId && !!state && !!saleKind && redeemedDeal({ id: dealId }) && caRedeemedAfterSale({ id: dealId, state, kind: saleKind as Deal['kind'] });
  const caRedeemed = (!!dealId && state === 'CA' && (saleKind === 'court' || saleKind === 'hoa') && redeemedDeal({ id: dealId })) || soldRedeemed || /* (xs1: an Arizona or Utah court sale, or a Texas tax or HOA sale, marked redeemed: past the sale, as in California) */ (!!dealId && redeemedDeal({ id: dealId }) && (azUtCourtRed0 || txRed0));
  const won = (!!dealId && ['contract', 'closed', 'owned'].includes(savedStageOf(dealId) ?? '')) || caRedeemed;
  // (A win whose redemption period is already behind it: no buy-back line to plan around.)
  // (xs1, E1, E2: an Arizona or Utah court sale with a redemption period, and a Texas tax or HOA sale.)
  const azUtCourt = !!state && saleKind === 'court' && courtRedemption({ state, kind: 'court', id: dealId });
  const txRed = !!state && (saleKind === 'taxSale' || saleKind === 'hoa') && txRedemption({ state, kind: saleKind as Deal['kind'], id: dealId });
  const certKind = (state === 'NV' && (saleKind === 'court' || saleKind === 'hoa')) || (saleKind === 'irs' && !irsNone) || azUtCourt || txRed;
  const wasRedeemed = won && certKind && !!dealId && redeemedDeal({ id: dealId });
  const pastRedeem = won && certKind && !!dealId && !!state && redemptionPast({ kind: saleKind as Deal['kind'], state, id: dealId });
  const endedE = pastRedeem && dealId && state && !redemptionOver({ kind: saleKind as Deal['kind'], state, id: dealId }) ? redemptionEndedOn({ kind: saleKind as Deal['kind'], state, id: dealId }) : '';
  // An offer is yours from the closing (Under contract, it's still ahead).
  const owns = !!dealId && ['closed', 'owned'].includes(savedStageOf(dealId) ?? '');
  const name = state ? stateByCode(state)?.name : undefined;
  // Renting rules matter only when you'd keep it and rent it out.
  const renting = plan !== 'flip' && plan !== 'lien';
  // A lien certificate isn't the property: no tax bill, insurance or repairs of your own; these checks instead.
  // A forced sale (auction): paid to the officer or trustee on the sale's terms, often with no inside look.
  if (saleKind && ['trustee', 'taxSale', 'court', 'hoa', 'irs'].includes(saleKind) && plan !== 'lien') return (
    <section className="before-commit" aria-labelledby="before-commit-head">
      <h3 id="before-commit-head">{won ? 'Check these now that you won it' : 'Before you commit, check these'}</h3>
      <ul>
        {!won && <li><strong>The sale’s payment rules:</strong> the form, amount and deadline, paid to {({ trustee: 'the trustee', taxSale: state === 'CA' ? 'the county tax collector' : state === 'UT' ? 'the county auditor' : state === 'TX' ? 'the sheriff or constable who runs the sale' : 'the Treasurer', court: state === 'TX' ? 'the sheriff’s or constable’s civil office' : 'the sheriff’s civil office', hoa: state === 'TX' ? 'the HOA’s attorney or trustee named on the notice' : 'the HOA’s foreclosure agent', irs: 'the IRS office named on the notice of sale' } as Record<string, string>)[saleKind ?? ''] ?? 'the official seller'}, from the official notice.</li>}
        <li><strong>Liens and taxes that survive this sale,</strong> from a title search.</li>
        {/* Nevada's own periods, from statute (leg.state.nv.us; 26 U.S.C. 6337(b) for the IRS): no asterisk there. */}
        {wasRedeemed && !soldRedeemed && !(azUtCourtRed0 || txRed0) ? <li><strong>The right to buy it back:</strong> you marked it redeemed, so these numbers no longer apply: collect the payoff (see Your next action in its deal packet).</li>
          : caRedeemed && dealId ? <li><strong>The right to buy it back:</strong> {caRedeemedAfterSale({ id: dealId, state, kind: saleKind as Deal['kind'] }) ? (caRedeemedSettled({ id: dealId, state, kind: saleKind as Deal['kind'] }) ? 'someone redeemed it after you sold it, and you marked the redemption money settled, so these numbers no longer apply; its deal packet keeps the record.' : (/* (calows25, T33-F2: pointed to what the packet shows) */ payoffStepShown(dealId) ? 'someone redeemed it after you sold it, so these numbers no longer apply: settle the redemption money as your attorney advises (see Your next action in its deal packet).' : /* (xs1, T35-F1: a link, as the other Key dates pointers) */ <PacketLinked dealId={dealId} text={`someone redeemed it after you sold it, so these numbers no longer apply: settle the redemption money as your attorney advises, then mark “${REDEEMED_SOLD_ROW}” handled in the deal packet’s Key dates.`} />)) : redeemedFinished({ id: dealId }) ? 'you marked it redeemed and the redemption money collected, so these numbers no longer apply; its deal packet keeps the record.' : (payoffStepShown(dealId) ? 'you marked it redeemed, so these numbers no longer apply: collect the redemption money (see Your next action in its deal packet).' : /* (xs1, T35-F1: a link, as the other Key dates pointers) */ <PacketLinked dealId={dealId} text={`you marked it redeemed, so these numbers no longer apply: collect the redemption money, then mark “${REDEEMED_ROW}” handled in the deal packet’s Key dates.`} />)}</li>
          : pastRedeem ? <li><strong>The right to buy it back:</strong> {endedE ? (/* (X1b, TX1-F2: an Arizona or Utah court end on a closed day, while it may still run) */ azutRunsWords({ kind: saleKind as Deal['kind'], state, id: dealId }) || `the redemption period ended on ${prettyDay(endedE)}: confirm in writing that no one redeemed before you spend on repairs.`) : 'the redemption period is over, and you marked it (or the deed) handled in Key dates.'}</li>
          : state === 'NV' && saleKind === 'court' ? <li><strong>The right to buy it back:</strong> the former owner (the judgment debtor), or a creditor whose judgment or mortgage lien came after the one sold on, has 1 year after a sheriff’s sale, at your price plus 1% a month, plus taxes, assessments and earlier liens you paid (NRS 21.200, 21.210). You get a certificate of sale first.</li>
          : state === 'NV' && saleKind === 'hoa' ? <li><strong>The right to buy it back:</strong> the former owner, or a lender whose recorded loan ranked below the HOA’s lien, has 60 days after an HOA sale, at your price plus 1% a month, plus the taxes, assessments, payments on liens from before the sale and needed upkeep you paid (NRS 116.31166(3)). You get a certificate of sale first.</li>
          : saleKind === 'irs' && !irsNone ? <li><strong>The right to buy it back:</strong> the owner, or anyone with an interest in the property or a lien on it, has 180 days after an IRS sale, at your price plus 20% a year, compounded daily (26 U.S.C. 6337(b), 6622). You get a certificate of sale first.</li>
          : state === 'NV' && saleKind === 'trustee' ? <li><strong>No owner buy-back after a Nevada trustee’s sale</strong> (NRS 107.080(5)), but a challenge window: 30 days after the trustee’s deed is recorded, or 90 days after the sale for anyone who didn’t get proper notice (NRS 107.080(5), (6)).</li>
          : state === 'NV' && saleKind === 'taxSale' ? <><li><strong>No owner buy-back after the Treasurer’s sale,</strong> but a suit to recover it can be brought for 2 years after the deed is delivered (NRS 361.600).</li><li><strong>Any SID certificate on the parcel:</strong> if a city, town or county gave the Treasurer an affidavit, by 3 business days before the sale, that the parcel has an unpaid special improvement district (SID) certificate of sale, you must pay the city, town or county what’s owed within 20 days after the sale, or the sale is void and the Treasurer may keep up to 10% of what you paid (NRS 361.595(6)).</li></>
          : state === 'CA' && saleKind === 'trustee' ? <li><strong>No owner buy-back after a California trustee’s sale, but the 2924m wait:</strong> on a home of 1–4 units, the sale isn’t final for 15 days, or up to 45 days if an eligible bidder gives notice of intent to bid. Until then your money is tied up and you don’t get the deed (Civil Code 2924m). From January 1, 2027, this covers sales under a first deed of trust or mortgage. {plan === 'commercial' ? 'If it’s a 1–4 unit home, add those weeks to Months to lease it up and keep that cash free for up to 45 days; a building of more than 4 units isn’t covered by this wait.' : plan !== 'rent' ? 'Add those weeks (about half a month to 1½ months) to Months to fix and sell, not to Redemption wait.' : 'Keep that cash free for up to 45 days, and expect rent to start later.'}</li>
          : state === 'CA' && saleKind === 'taxSale' ? <li><strong>No owner buy-back after a California tax sale, once the full price is paid:</strong> the owner can redeem only until the close of business on the last business day before the sale starts (R&T 3707). The right comes back only if the parcel doesn’t sell, or if the tax collector let the buyer pay later (a credit sale) and the buyer doesn’t finish paying on time. Check the day before the sale that the parcel is still offered. Anyone who claims the sale was invalid can still challenge it, though: a petition to the county board of supervisors within 1 year after the tax deed is signed, then a lawsuit within 1 year after the board decides not to undo the sale (R&T 3725). The board can also rescind the sale. Then you get back only your price plus county interest, not what you spent on repairs (R&T 3731). Many buyers hold off on repairs until at least 1 year after the tax collector’s deed is executed (signed), and until they can get title insurance.</li>
          /* (California court sale: the notice of sale decides it, CCP 729.010; once settled as none, no question to check) */
          : state === 'CA' && saleKind === 'court' ? (dealId && !caRedemption({ state: 'CA', kind: 'court', id: dealId })
            ? <li><strong>No owner buy-back:</strong> {caCourtAnswer(dealId) === 'no' ? 'you marked in the deal packet' : 'you confirmed in Fix and sell'} that the notice of sale doesn’t say the sale is subject to redemption, so the levying officer gives you a deed of sale once you{won && (savedStageOf(dealId) !== 'contract' || caCourtAsksNow(dealId)) ? '’ve paid' /* (calows8, T16-F2) */ : ' pay'} (CCP 701.660). {caCourtAnswer(dealId) === 'no' ? /* (calows13, T21-F2: what really follows once the row is removed, as the deal packet's own line says) */ <PacketLinked dealId={dealId} text={`If that’s wrong, remove the “${CA_COURT_RED_NO}” row in the deal packet’s Key dates; ${caAskBack(dealId, CA_COURT_RED_NO, 'analyze')}.`} /> : plan === 'flip' ? 'If that’s wrong, press “Undo”, under the redemption rule above.' : plan === 'rent' || plan === 'commercial'
              /* (Fix and sell, with its rule and Undo, isn't shown on this plan, and the plan may be locked: the same Undo here) */
              /* (calows6, CL13-3: the packet asks only once the win is paid, or at the certificate stage: say when) */
              ? <>If that’s wrong, <button type="button" className="linkish" onClick={() => { if (undoCaCourtNoneConfirm(dealId)) { try { window.dispatchEvent(new CustomEvent(CONFIRMED_EVENT)); } catch { /* the page re-reads on its next change */ } } }}>undo the confirmation</button>; {caCourtAsksNow(dealId) ? 'the deal packet then asks what the notice of sale says.' : !won ? 'it’s then on this list as a question to check before you bid, and the deal packet asks what the notice of sale says once you’ve won and paid.' : savedStageOf(dealId) === 'contract' ? 'it’s then on this list as a question, and the deal packet asks what the notice of sale says once you’ve paid.' : 'it’s then on this list as a question to check with the notice of sale.'}</>
              : 'If that’s wrong, press “Undo” under the redemption rule in Fix and sell.'}</li>
            /* (calows7, CL15-4: once the packet's follow-up is answered, the period it set) */
            : dealId && caCourtAnswer(dealId) === 'yes' && caCourtPaidAnswer(dealId) ? <li><strong>The right to buy it back:</strong> you marked in the deal packet that the notice of sale says the sale is subject to redemption, and that {caCourtPaidAnswer(dealId) === 'paid' ? 'the sale paid the debt with interest and costs, so the former owner can redeem for 3 months (CCP 729.010, 729.030).' : 'you haven’t confirmed the sale paid the debt with interest and costs, so the deal packet plans for the longer period, 1 year (it’s 3 months if it did; CCP 729.010, 729.030).' /* (calows8, C16-F1: the packet's default, not the law) */} You get a certificate of sale first (CCP 729.040). <PacketLinked dealId={dealId} text={`If the notice-of-sale answer is wrong, remove the “${CA_COURT_RED_YES}” row in the deal packet’s Key dates; ${caAskBack(dealId, CA_COURT_RED_YES, 'analyze')}. ${/* (xs1, CL35-3: a sold deal's “not confirmed” answer: removing it changes nothing, so say what a paid debt means) */ caCourtPaidAnswer(dealId) !== 'paid' && savedStageOf(dealId) === 'owned' && !!soldOf({ id: dealId }) ? 'If you learn the sale did pay the debt, the period was 3 months: ask your attorney what that means for your buyer; the steps keep the longer period, 1 year, to be safe*.' : `If the answer on whether the sale paid the debt is wrong, remove the “${caCourtPaidAnswer(dealId) === 'paid' ? CA_COURT_PAID_YES : CA_COURT_PAID_NO}” row there; ${caAskBack(dealId, caCourtPaidAnswer(dealId) === 'paid' ? CA_COURT_PAID_YES : CA_COURT_PAID_NO, 'analyze')}.`}`} /></li>
            : dealId && caCourtAnswer(dealId) === 'yes' ? <li><strong>The right to buy it back:</strong> you marked in the deal packet that the notice of sale says the sale is subject to redemption, so the former owner can redeem for 1 year, or 3 months if the sale paid the debt with interest and costs (CCP 729.010, 729.030). You get a certificate of sale first (CCP 729.040). <PacketLinked dealId={dealId} text={`If that’s wrong, remove the “${CA_COURT_RED_YES}” row in the deal packet’s Key dates; ${caAskBack(dealId, CA_COURT_RED_YES, 'analyze')}.`} /></li>
            : <li><strong>Whether the notice of sale says the sale is subject to redemption</strong> (CCP 729.010): if it does, the former owner can redeem for 1 year, or 3 months if the sale paid the debt with interest and costs (CCP 729.030), and you get a certificate of sale first (CCP 729.040); if it doesn’t, the levying officer gives you a deed of sale once you{won && (savedStageOf(dealId) !== 'contract' || caCourtAsksNow(dealId)) ? '’ve paid' /* (calows7, CL15-5) */ : ' pay'} (CCP 701.660).</li>)
          /* (California HOA sale for unpaid assessments: a 90-day right of redemption, Civil Code 5715(b), CCP 729.035; the trustee's deed after it, 729.080(a)) */
          : state === 'CA' && saleKind === 'hoa' ? <li><strong>The right to buy it back:</strong> after an HOA’s nonjudicial foreclosure sale for unpaid assessments, the former owner (or a successor in interest) can redeem for 90 days after the sale (Civil Code 5715(b); CCP 729.035). The trustee’s deed comes after that period, if no one redeemed (CCP 729.080(a)).</li>
          /* (xs1, E8: Arizona, Utah and Texas, each by its own law) */
          : (state === 'AZ' || state === 'UT') && saleKind === 'trustee' && ruleFor({ state, kind: 'trustee', id: dealId }) === 'none' ? <li><strong>No owner buy-back after {state === 'AZ' ? 'an Arizona' : 'a Utah'} trustee’s sale:</strong> the trustee’s deed conveys the title {state === 'AZ' ? '“absolute without right of redemption” (A.R.S. 33-811(E))' : '“without right of redemption” (Utah Code 57-1-28(3))'}. If the sale wiped out a junior federal tax lien, the United States can still redeem for 120 days (26 U.S.C. 7425(d)).</li>
          : state === 'TX' && saleKind === 'trustee' ? <li><strong>No owner buy-back after a Texas mortgage foreclosure*,</strong> though a property tax loan foreclosure has one (Tax Code 32.06). For a home of 1 to 4 units, a condo or a co-op unit, the lender or trustee can rescind the sale for 15 days after it, for a reason the law lists (Property Code 51.016): hold repairs and new contracts until then.</li>
          : state === 'AZ' && saleKind === 'court' ? (azUtCourt ? <li><strong>The right to buy it back:</strong> the former owner (the judgment debtor) has {azCourtAbandoned({ state, kind: 'court', id: dealId }) ? '30 days after a sheriff’s sale (you picked the rule for a judgment that found the property abandoned)' : '6 months after a sheriff’s sale, or 30 days if the judgment found the property abandoned and not used mainly for farming or grazing'}; then each creditor with a junior lien may redeem in turn, 5 days each. The price is yours plus 8%, plus the taxes and assessments you paid, with interest (A.R.S. 12-1282, 12-1285). Rents you collect meanwhile are yours, credited against that price; a written demand for a sworn statement of them, made before the period ends, extends it to 5 days after you give it (12-1288). You get a certificate of sale first; the sheriff gives the deed only after every period (12-1286).</li>
            : <li><strong>No owner buy-back is planned:</strong> you picked “No redemption” in Fix and sell. An Arizona sheriff’s sale is usually subject to a 6-month redemption, or 30 days for property the judgment found abandoned (A.R.S. 12-1282): confirm with the notice of sale or your attorney*.</li>)
          : state === 'UT' && saleKind === 'court' ? (azUtCourt ? <li><strong>The right to buy it back:</strong> the former owner, or a creditor with a junior lien, has 180 days after a sheriff’s sale, at your price plus 6%, plus the taxes, assessments, insurance, upkeep and repairs you paid, plus 6%, but only those you record notice of with the county recorder (URCP 69C(d), (e)). Rents you collect meanwhile are yours, credited against that price (69C(i)); a written request for an accounting of them, made before the period ends, extends it to 7 days after you serve the accounting (69C(i)(2)). You get a certificate of sale first.</li>
            : <li><strong>No owner buy-back is planned:</strong> you picked “No redemption” in Fix and sell. A Utah sheriff’s sale of real property is subject to a 180-day redemption unless the estate sold is a leasehold with less than 2 years left (URCP 69C(a), (d)): confirm with the notice of sale or your attorney*.</li>)
          : state === 'UT' && saleKind === 'taxSale' ? <li><strong>No owner buy-back after a Utah tax sale:</strong> the owner can redeem only before it (Utah Code 59-2-1346(1)). If the sale wiped out a junior federal tax lien, the United States can still redeem for 120 days (26 U.S.C. 7425(d)).</li>
          : state === 'TX' && saleKind === 'taxSale' ? <li><strong>The right to buy it back:</strong> after a Texas tax sale the former owner can redeem for 2 years if it was their home (homestead), land designated for agricultural use or a mineral interest, or else 180 days, counted from the day your deed is recorded. The price is yours plus the recording fee and the taxes and costs you paid, plus 25% in the first year or 50% in the second (at most 25% on the 180-day kind) (Tax Code 34.21). You get the deed first.</li>
          : state === 'TX' && saleKind === 'hoa' ? <li><strong>The right to buy it back:</strong> after a subdivision HOA sale, the former owner (or a lienholder) has 180 days after the HOA mails its notice of the sale; after a condominium association sale, 90 days after the sale (Property Code 209.011, 82.113(g)). You get the deed first, but until the period ends you can’t sell it to anyone but a redeeming owner (209.011(c), 82.113(g)).</li>
          : <li><strong>Any right to buy it back (redemption)</strong> and how long it lasts for this kind of sale in your state.*</li>}
        <li><strong>Who lives there,</strong> and the court process to get possession.</li>
        <li><strong>Insurance from the day it’s yours.</strong> <a href="#/learn/analyze">What to ask</a></li>
        <li><strong>Your tax bill, not the last owner’s.</strong> It can change when you buy or rent it out. <a href={`#/learn/analyze?section=your-tax-bill-after-you-buy${state ? `&state=${state}` : ''}`}>{name ? `${name} property tax rules` : 'Property tax rules by state'}</a></li>
        {renting && plan === 'commercial' && <li><strong>The rules for leasing it:</strong> zoning and permitted uses, the existing leases and their terms, and for apartments any local rent rules.</li>}
        {renting && plan !== 'commercial' && <li><strong>{living ? 'The rules for renting the other units:' : 'The rules for renting it:'}</strong> HOA limits, short-term rental rules and local rent rules.</li>}
        <li><strong>Your deal, your decision.</strong> Verify with the official source, and get advice from your own attorney, tax advisor and financial advisor {won ? 'before you spend more on it' : 'before you bid'}.</li>
      </ul>
      <p className="muted small">Can’t check one yet? Get the answer {won ? 'before you rely on these numbers' : 'before you bid'}.</p>
    </section>
  );
  if (plan === 'lien') return (
    <section className="before-commit" aria-labelledby="before-commit-head">
      <h3 id="before-commit-head">{won ? 'Check these before you rely on these numbers' : 'Before you commit, check these'}</h3>
      <ul>
        {won ? <li><strong>The sale’s payment deadline and terms,</strong> from the treasurer that held the sale{dealId && (paidAtWin({ id: dealId, state: state ?? undefined, kind: saleKind as Deal['kind'] }) || ['closed', 'owned'].includes(savedStageOf(dealId))) ? ', and the receipt for what you paid' : ''}.</li> : <li><strong>The county’s {state === 'NV' ? 'sale rules' : 'bidder rules'} and payment deadline,</strong> from the treasurer’s own sale page.</li>}
        <li><strong>Later years’ taxes</strong> you may pay to protect the lien, in your holding budget.</li>
        <li><strong>The parcel itself:</strong> would you accept owning it if the lien is never paid?</li>
        <li><strong>When you’d call an attorney</strong> to enforce an unpaid lien, and what that would cost.</li>
        <li><strong>Your deal, your decision.</strong> Verify with the official source, and get advice from your own attorney and tax advisor before {won ? 'you rely on these numbers' : state === 'NV' ? 'the sale' : 'you bid'}.</li>
      </ul>
      <p className="muted small">Can’t check one yet? Get the answer before {won ? 'you rely on these numbers' : state === 'NV' ? 'the sale' : 'you bid'}.</p>
    </section>
  );
  return (
    <section className="before-commit" aria-labelledby="before-commit-head">
      <h3 id="before-commit-head">{owns ? 'Check these now that you own it' : 'Before you commit, check these'}</h3>
      <ul>
        <li><strong>Your tax bill, not the seller’s.</strong> It can change when you buy or rent it out. <a href={`#/learn/analyze?section=your-tax-bill-after-you-buy${state ? `&state=${state}` : ''}`}>{name ? `${name} property tax rules` : 'Property tax rules by state'}</a></li>
        <li><strong>{owns ? 'Your insurance policy' : 'A written insurance quote'}</strong> {owns ? 'in your name, for how you use it (including while it’s empty).' : 'for how you’ll use it, including while it’s empty.'} <a href="#/learn/analyze">What to ask</a></li>
        <li><strong>A reserve cushion after closing and repairs.</strong> Plan for {living ? 'empty units, repairs' : 'vacancies'} and unexpected costs, and confirm any reserve requirement with your lender.</li>
        {renting && plan === 'commercial' && <li><strong>The rules for leasing it:</strong> zoning and permitted uses, the existing leases and their terms, and for apartments any local rent rules.</li>}
        {renting && plan !== 'commercial' && <li><strong>{living ? 'The rules for renting the other units:' : 'The rules for renting it:'}</strong> HOA limits, short-term rental rules and local rent rules.</li>}
        {!owns && <li><strong>Wire instructions confirmed by phone</strong> with your title or escrow company, using a number you looked up yourself. <a href="#/learn/negotiate">Why</a></li>}
        <li><strong>Your deal, your decision.</strong> Verify with the official source, and get advice from your own attorney, tax advisor, agent and financial advisor {owns ? 'before you spend more on it or borrow against it' : !!dealId && ['listing', 'reo', 'short'].includes(saleKind ?? '') && savedStageOf(dealId) === 'contract' ? 'before you close or borrow' : 'before you bid, buy or borrow'}.</li>
      </ul>
      <p className="muted small">Can’t check one yet? Get the answer {owns ? 'before you rely on these numbers' : !!dealId && ['listing', 'reo', 'short'].includes(saleKind ?? '') && savedStageOf(dealId) === 'contract' ? 'before you close' : 'before you sign or bid'}.</p>
    </section>
  );
}

export default function CalculatorPage() {
  return (
    <main className="page">
      <PageHero
        title={<>Your maximum <span className="grad">bid</span></>}
        sub="Count every cost, and know when to stop bidding."
      />
      <Calculators />
    </main>
  );
}
