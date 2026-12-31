import { flipSaleLine } from '../lib/dealPacket';
import { planStepHref, stepHasActions } from './stepFocus';
import AlsoNote from './AlsoNote';
import { EVIDENCE_EVENT } from '../lib/evidence';
import { analyzeAllowsAds } from '../lib/contextAds';
import { useAccount } from '../lib/account';
import { useEffect, useRef, useState } from 'react';
import { useProperties } from '../data/live';
import type { Property } from '../types';
import { loadDeals, onDealsChange, removeDeal, updateDeal, type SavedDeal } from '../lib/deals';
import { DD_STEPS, loadDdDone } from '../lib/ddFunnel';
import { SALE_TYPE_LABEL } from '../lib/rules';
import { STATUS, fmtDate, fmtDateTime, fmtMoney } from '../lib/status';
import { savedMaxBid } from './BidCalculator';
import { daysUntil, whenLabel } from './ResultsList';
import PageHero from './PageHero';
import EvidenceLog from './EvidenceLog';
import { removeLog } from '../lib/evidence';
import { noRedemptionShort, shortestRedemptionWords, waitWords } from '../lib/dealPacket';
import { kindLabel, loadDeals as loadAnalyzed, makeRealDeal, openDeal, savingPractice, SALE_KINDS, checklistFor, type Deal } from '../lib/analyze';
import { focusDealId, progressChanged } from '../lib/roadmapState';
import { ownedSummary, loadOwned } from '../lib/owned';
import { projectedMonthly, useOwned } from './OwnedTracker';
import { countyName } from '../lib/regions';
import StatusBadge from './StatusBadge';
import { dealNumbers } from '../lib/propertyPacket';
import { loadPacket, cashShortAfter, noPriceAfter, owedWords, settledCtx, fixedPriceName, pricePhase, flipNeedsRepairs, nextActionShown, savedNumbers } from '../lib/dealPacket';
import { investorProfile } from '../lib/myPlan';
import { capMisses, capText, dscrText, refiValueWords, rentVerdict } from '../lib/holdCalc';
import { holdMonths, dayOf, beforeDeed, needsAnswerNow, pressingWeight, redeemingNow, redeemedWin, sidState, redemptionPast, dealNextTask, finishedDeal, prettyDay, liveIn, soldOf, stageLabel, stageOf, setDealStage, caRedeemedAfterSale } from '../lib/dealStage';
import AdSpot from './AdSpot';
import StepText from './StepText';

function DealCard({ d, p, loading, known }: { d: SavedDeal; p: Property | undefined; loading: boolean; known: boolean }) {
  const [notes, setNotes] = useState(d.notes);
  // Save notes shortly after typing stops, so closing the tab doesn't lose them.
  useEffect(() => {
    if (notes === d.notes) return;
    const t = setTimeout(() => updateDeal(d.id, { notes: notes.slice(0, 2000) }), 600);
    return () => clearTimeout(t);
  }, [notes, d.id, d.notes]);
  // Leaving the page within that pause still saves what was typed.
  const latest = useRef({ notes, saved: d.notes });
  latest.current = { notes, saved: d.notes };
  useEffect(() => () => {
    const { notes: n, saved } = latest.current;
    if (n !== saved) updateDeal(d.id, { notes: n.slice(0, 2000) });
  }, [d.id]);
  if (!p && loading) return <li className="deal-card"><p className="muted">Checking the official lists…</p></li>;
  // The list couldn't be verified just now (an update is late or the source is being re-checked): don't call it gone.
  if (!p && !known) {
    return (
      <li className="deal-card">
        <div className="deal-head">
          <div>
            <h2>Being re-verified</h2>
            <p className="muted">A property you saved on {fmtDate(d.savedAt)} isn’t shown while its official list is being re-verified. Your notes and evidence are kept. Check back shortly, or check the official source.</p>
          </div>
          <button className="linkish" aria-label="Remove this saved property and its notes" onClick={() => { if (window.confirm('Remove this saved property, with its notes and evidence?')) { removeDeal(d.id); removeLog(`listing:${d.id}`); } }}>Remove</button>
        </div>
      </li>
    );
  }
  if (!p) {
    return (
      <li className="deal-card">
        <div className="deal-head">
          <div>
            <h2>No longer listed</h2>
            <p className="muted">A property you saved on {fmtDate(d.savedAt)} is no longer in our listings. It may have sold, been paid off or been removed.</p>
          </div>
          <button className="linkish" aria-label="Remove property that is no longer listed" onClick={() => { removeDeal(d.id); removeLog(`listing:${d.id}`); }}>Remove</button>
        </div>
      </li>
    );
  }
  const s = p.sale;
  const was = d.statusAtSave ? STATUS[d.statusAtSave] : null;
  const changed = was !== null && p.status !== d.statusAtSave;
  const newPostponements = (s?.postponements ?? 0) - d.postponementsAtSave;
  const doneKeys = loadDdDone(p.id);
  const dd = DD_STEPS.filter((x) => doneKeys.includes(x.key)).length;
  const maxBid = savedMaxBid(p.id);
  const minBid = s?.minimumBid ?? null;
  const days = s?.startsAt ? daysUntil(s.startsAt) : null;
  const regDays = s?.registrationDeadline ? daysUntil(s.registrationDeadline) : null;
  const regClosed = !!s?.registrationDeadline && new Date(s.registrationDeadline).getTime() < Date.now();
  const base = `#/property/${p.id}`;

  return (
    <li className="deal-card">
      <div className="deal-head">
        <div>
          <div className="deal-badges"><StatusBadge status={p.status} />{s && <span className="deal-type">{SALE_TYPE_LABEL[s.saleType]}</span>}</div>
          <h2><a href={base}>{p.address}</a></h2>
          <p className="muted">{p.city}, {p.state} {p.zip} · <span className="nowrap">Parcel {p.apn}</span> · saved {fmtDate(d.savedAt)}</p>
        </div>
        <button className="linkish" aria-label={`Remove ${p.address} from My deals`} onClick={() => { removeDeal(p.id); removeLog(`listing:${p.id}`); }}>Remove</button>
      </div>

      {(changed || newPostponements > 0) && (
        <div className="caution" role="status">
          <strong>Changed since you saved it:</strong>{' '}
          {changed && <>status went from “{was?.label}” to “{STATUS[p.status].label}”. </>}
          {newPostponements > 0 && <>Postponed {newPostponements} more time{newPostponements === 1 ? '' : 's'}.</>}
          <button className="linkish" aria-label={`Mark changes to ${p.address} as seen`} onClick={() => updateDeal(p.id, { statusAtSave: p.status, postponementsAtSave: s?.postponements ?? 0 })}>Mark seen</button>
        </div>
      )}

      <dl className="deal-facts">
        <div><dt>Sale</dt><dd>{s?.startsAt ? <>{fmtDateTime(s.startsAt)}{days !== null && (days < 0 ? <span className="muted"> · passed</span> : <span className="deal-soon"> · {whenLabel(days)}</span>)}</> : '—'}</dd></div>
        <div><dt>Register by</dt><dd>{s?.registrationDeadline ? <>{fmtDateTime(s.registrationDeadline)}{regClosed ? <span className="deal-urgent"> · closed</span> : regDays !== null && regDays <= 7 && <span className="deal-urgent"> · {regDays === 0 ? 'closes today' : regDays === 1 ? 'closes tomorrow' : `${regDays} days left`}</span>}</> : '—'}</dd></div>
        <div><dt>Opening / minimum bid</dt><dd>{fmtMoney(minBid)}</dd></div>
        <div>
          <dt>Your walk-away price</dt>
          <dd>{maxBid === null ? <a href={`${base}/max-bid`}>Set it&nbsp;→</a> : <>{fmtMoney(maxBid)}{minBid !== null && <span className={minBid > maxBid ? 'deal-urgent' : 'deal-ok'}> · {minBid > maxBid ? 'opening bid is above your max' : 'room to bid'}</span>}</>}</dd>
        </div>
        <div>
          <dt>Due diligence</dt>
          <dd><a href={`${base}/due-diligence`}>{dd} of {DD_STEPS.length} steps</a><span className="deal-bar" aria-hidden><span style={{ width: `${(dd / DD_STEPS.length) * 100}%` }} /></span></dd>
        </div>
      </dl>

      <label className="field deal-notes">
        <span>Notes</span>
        <textarea rows={2} value={notes} placeholder="Questions for the title company, drive-by notes, your bid plan…" maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <EvidenceLog dealId={`listing:${p.id}`} name={p.address} />
    </li>
  );
}

/** Properties you've marked as bought: how each is really doing against the plan, and all of them together. */
function OwnedPortfolio({ deals }: { deals: ReturnType<typeof loadAnalyzed> }) {
  const owned = useOwned();
  // (A property redeemed from you and repaid isn't one you own.)
  const rows = deals.filter((d) => owned[d.id] && !(finishedDeal(d) && !soldOf(d)) && sidState(d) !== 'void').map((d) => ({ d, o: owned[d.id], s: ownedSummary(owned[d.id], projectedMonthly(d)) }));
  if (!rows.length) return null;
  const total = rows.reduce((t, r) => t + r.s.actual, 0);
  const signed = (n: number) => `${n < 0 ? '−' : ''}${fmtMoney(Math.abs(Math.round(n)))}`;
  return (
    <section className="analyzed-deals" aria-labelledby="owned-head">
      <h2 id="owned-head">Properties you bought</h2>
      <table className="lesson-table owned-table">
        <thead><tr><th>Property</th><th>Bought</th><th>Months recorded</th><th>Average month</th><th>Against your plan</th></tr></thead>
        <tbody>
          {rows.map(({ d, o, s }) => (
            <tr key={d.id}>
              <td><a href={`#/deals/packet/${d.id}`}>{d.name}</a>{o.sold ? <span className="muted"> · sold {prettyDay(o.sold.on)} for {fmtMoney(o.sold.price)}</span> : null}</td>
              <td data-label="Bought">{prettyDay(o.boughtOn)}</td>
              <td data-label="Months recorded">{s.months}</td>
              <td data-label="Average month">{s.months ? (liveIn(d) && s.averageMonthly > 0 ? <>{fmtMoney(Math.round(s.averageMonthly))}<span className="muted"> to spare (the other units’ rent covers the building’s costs)</span></> : d.plan === 'flip' ? <>{fmtMoney(Math.round(s.costs / s.months))}<span className="muted"> paid</span></> : <>{signed(liveIn(d) ? -s.averageMonthly : s.averageMonthly)}{liveIn(d) ? <span className="muted"> (what living in your unit costs)</span> : null}</>) : '—'}</td>
              <td data-label="Against your plan">{s.gapMonthly === null ? '—' : Math.round(s.gapMonthly) === 0 ? 'on plan' : liveIn(d) ? `${fmtMoney(Math.abs(Math.round(s.gapMonthly)))} a month ${s.gapMonthly < 0 ? 'more' : 'less'} than planned` : `${signed(s.gapMonthly)} a month (${s.gapMonthly < 0 ? 'behind' : 'ahead'})${s.gapMonthly < 0 && holdMonths(d, o, loadPacket(`analyzed:${d.id}`), dayOf(d, new Date())) > 0 ? '; it includes months before the deed, when little or no rent was realistic' : ''}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">{rows.every((r) => liveIn(r.d)) ? `What ${rows.length === 1 ? 'it' : 'they'} cost${rows.some((r) => loadOwned()[r.d.id]?.months.some((m) => m.rent > 0)) ? ', after the other units’ rent,' : ','} recorded so far` : rows.every((r) => r.d.plan === 'flip') ? 'What you’ve paid in repairs and holding costs, recorded so far' : `Rent minus costs recorded so far${rows.length === 1 ? '' : ', across all of them'}`}: <strong>{rows.every((r) => liveIn(r.d)) && total > 0 ? `${fmtMoney(Math.round(total))} to spare` : rows.every((r) => r.d.plan === 'flip') ? fmtMoney(Math.round(rows.reduce((t, r) => t + r.s.costs, 0))) : signed(rows.every((r) => liveIn(r.d)) ? -total : total)}</strong>{rows.some((r) => r.o.sold) ? (rows.filter((r) => r.o.sold).every((r) => /Rough profit/.test(flipSaleLine({ ...r.d, plan: 'flip' }) ?? '')) ? ' (sales not included: each sold property’s packet shows a rough profit against the one you planned)' : ' (sales not included: enter each sold property’s numbers in Analyze to see a rough profit)') : ''}. Add each month on the property’s deal packet.</p>
    </section>
  );
}

/** A fix-and-sell or lien deal's numbers in one line, from the same figures as its deal packet. */
function OtherNumbers({ d }: { d: Deal }) {
  if (d.plan !== 'flip' && d.plan !== 'lien' && d.plan !== 'commercial') return null;
  const { bid, lien, commercial } = savedNumbers(d);
  if (commercial) {
    // The same order as the deal packet: no price works, a price over $1 billion (a typo), no target, then your price.
    // A price already agreed, won or paid: its own result first, not the pre-sale screening lines.
    const ownFixed = !!pricePhase(d) && !!commercial.at;
    if (!ownFixed && pricePhase(d)) return <p>Enter {fixedPriceName(d) ?? 'your price'} in Analyze, under Commercial income, to check this deal’s numbers at it.</p>;
    if (!ownFixed && commercial.noRealistic && (commercial.none || !commercial.at)) return <p className="deal-urgent">No realistic price fits the cash you entered: {commercial.none ? 'it doesn’t cover the repairs and costs, before any price' : commercial.hasLoan ? `with what’s left for the down payment, the most you could pay is about ${fmtMoney(commercial.maxBid)}` : `it covers the costs but leaves only about ${fmtMoney(commercial.maxBid)} for the price`}.</p>;
    if (!ownFixed && commercial.none && commercial.weakSupported) return <p className="deal-urgent">The income supports a price of only about {fmtMoney(commercial.weakSupported)}, far below the value, and the cash you entered doesn’t cover the costs either.</p>;
    if (!ownFixed && commercial.none && commercial.loanTooBig) return <p className="deal-urgent">The refinance you entered costs more a year than the property earns, so no price works with that loan. Try a smaller loan, or run it all cash.</p>;
    if (!ownFixed && commercial.none && !(commercial.capPct > 0)) return <p className="deal-urgent">No price works with the income, costs and loan entered: open it to see what limits it.</p>;
    if (!ownFixed && commercial.none) return <p className="deal-urgent">No price meets {commercial.capTyped ? 'your' : 'our example'} {commercial.capPct}% return on cost with the income and costs entered.</p>;
    if (commercial.noTarget && commercial.overCap) return <p className="deal-urgent">The price comes out over $1 billion with the rent and costs entered: check them for a typo.</p>;
    if (commercial.at) {
      const a = commercial.at;
      // The same test as Commercial income: the return on cost, the lender's coverage and positive cash flow.
      const missed = a.cashFlow <= 0 || !a.loanOk || (commercial.capPct > 0 && a.capOnCost !== null && capMisses(a.capOnCost, commercial.capPct));
      // The same cash check as Commercial income: the cash entered there, else My plan's (a typed 0 is no limit).
      const planCash = investorProfile().investable;
      const limit = commercial.cashLimit && commercial.cashLimit > 0 ? commercial.cashLimit : commercial.cashTyped ? 0 : planCash;
      const need = commercial.atNeed ?? 0;
      const short = limit > 0 && need > limit;
      return <p className={missed || short ? 'deal-urgent' : undefined}>At {fixedPriceName(d) ?? 'your price'}, {fmtMoney(a.price)}: {a.cashFlow < 0 ? `loses ${fmtMoney(Math.round(-a.cashFlow / 12))}` : `${fmtMoney(Math.round(a.cashFlow / 12))} cash flow`} a month{a.capOnCost !== null ? ` · ${capText(a.capOnCost, commercial.capPct)}% return on cost${commercial.capPct > 0 ? ` (target ${commercial.capPct}%${commercial.capTyped ? '' : ', our example'})` : ''}` : ''}{!a.loanOk && a.dscr !== null ? ` · income coverage ${dscrText(a.dscr)}× (below ${commercial.dscrTyped ? 'your' : 'our example'} ${commercial.minDscr ?? 1.25}× minimum)` : ''}{short ? ` · needs about ${fmtMoney(Math.round(need))} of your cash (${commercial.cashLimit && commercial.cashLimit > 0 ? (pricePhase(d) ? 'you’re putting in' : 'your limit') : 'My plan'}: ${fmtMoney(Math.round(limit))})` : ''}{short && pricePhase(d) ? `. The cash at ${fixedPriceName(d) ?? 'your price'} is more than ${limit === commercial.cashLimit ? 'the cash you’re putting in' : 'My plan’s cash'}. ${pricePhase(d) === 'paid' && limit === commercial.cashLimit ? 'Update the cash you entered in Commercial income with what you actually put in.' : (pricePhase(d) === 'owed' ? owedWords(a.price, limit, limit === commercial.cashLimit ? 'the cash you’re putting in' : 'My plan’s cash', settledCtx(d)) : cashShortAfter(pricePhase(d)!, settledCtx(d)))}` : ''}</p>;
    }
    if (commercial.noTarget) return <p className="muted">No target return entered yet: open it and enter the cap rate you require under Commercial income.</p>;
    // The cash at that price, against the cash entered in Commercial income, else My plan's (as the packet counts it).
    const planCash = investorProfile().investable;
    const limit = commercial.cashLimit && commercial.cashLimit > 0 ? commercial.cashLimit : commercial.cashTyped ? 0 : planCash;
    const need = commercial.refi ? commercial.allIn : commercial.cashLeft;
    const short = limit > 0 && need > limit;
    return <p className={short ? 'deal-urgent' : undefined}>{commercial.limitedBy === 'cash' ? 'Walk-away price, set by the cash you entered' : commercial.limitedBy === 'dscr' ? `Walk-away price, set by ${commercial.dscrTyped ? 'your' : 'our example'} minimum income coverage` : `Highest price for ${commercial.capTyped ? 'your' : 'our example'} ${commercial.capPct}% return on cost`}: {fmtMoney(commercial.maxBid)} · {fmtMoney(Math.round(commercial.noi))} a year of net operating income{short ? ` · needs about ${fmtMoney(Math.round(need))} of your cash at that price (${commercial.cashLimit && commercial.cashLimit > 0 ? (pricePhase(d) ? 'you’re putting in' : 'your limit') : 'My plan'}: ${fmtMoney(Math.round(limit))})` : ''}</p>;
  }
  if (bid) {
    // A typed what-if wait (a sale with no right of redemption) is named even when no bid works, as the packet does.
    const whatIf = bid.redeem && !bid.redeem.who ? ` · built on a ${bid.redeem.months}-month what-if wait you typed (${noRedemptionShort(d)})` : '';
    // A real wait with no price to work it out at (no bid works, or the walk-away is below the opening bid): named too.
    const waitOnly = bid.redeem && bid.redeem.who && !(bid.redeem.price > 0) ? ` · built on ${waitWords(bid.redeem.months)}${bid.redeem.shortest ? `, shorter than any period the law sets (at least ${shortestRedemptionWords(d, true)})*` : ''} (${bid.redeem.who} can redeem until it ends)` : '';
    // (After a line that ends in a full stop, as its own sentence.)
    const whatIfSentence = whatIf || waitOnly ? ` Built on${(whatIf || waitOnly).slice(' · built on'.length)}.` : '';
    const fixedOwn = pricePhase(d) && bid.at?.source === 'yours' ? bid.at : null;
    // Won or bought with no price of your own entered yet: ask for it (as Analyze and the packet do).
    const askOwn = pricePhase(d) && (['listing', 'reo', 'short'].includes(d.kind) || pricePhase(d) !== 'agreed') && bid.at?.source !== 'yours' ? ` Enter ${fixedPriceName(d) ?? 'your price'} in Analyze, under Fix and flip, to check the cash at it.` : '';
    if (bid.none && fixedOwn && bid.cashBlocked) return <p className="deal-urgent">At {fixedPriceName(d)}, {fmtMoney(fixedOwn.price)}: profit about {fmtMoney(Math.round(fixedOwn.profit))} · the cash you’re putting in doesn’t cover every cost until you sell. {noPriceAfter(pricePhase(d)!, settledCtx(d))}{whatIfSentence}</p>;
    if (bid.none && fixedOwn) return <p className="deal-urgent">At {fixedPriceName(d)}, {fmtMoney(fixedOwn.price)}: profit about {fmtMoney(Math.round(fixedOwn.profit))} · no price would have met {bid.noTarget ? 'break-even' : bid.targetTyped ? 'your profit target' : 'our example profit target'} with these numbers. {noPriceAfter(pricePhase(d)!, settledCtx(d))}{whatIfSentence}</p>;
    if (bid.none && bid.cashBlocked && pricePhase(d)) return <p className="deal-urgent">Your cash doesn’t cover the repairs and costs: the deal itself could have met {bid.noTarget ? 'break-even' : bid.targetTyped ? 'your goal' : 'our example profit target'} at prices up to {fmtMoney(bid.profitBid)}, but every cost until you sell takes more than the cash you’re putting in.{whatIfSentence}{askOwn}</p>;
    if (bid.none && bid.cashBlocked) return <p className="deal-urgent">No bid fits the cash you entered: the deal itself meets {bid.noTarget ? 'break-even' : bid.targetTyped ? 'your goal' : 'our example profit target'} at bids up to {fmtMoney(bid.profitBid)}, but every cost until you sell needs more than the cash you entered.{whatIfSentence}</p>;
    if (bid.none) return <p className="deal-urgent">No price works at a {fmtMoney(bid.exitValue)} resale value with these costs and {bid.noTarget ? 'break-even' : bid.targetTyped ? 'your profit target' : 'our example profit target'}.{whatIfSentence}</p>;
    // Below the opening bid (or asking price): no bid you'd make works, whatever the walk-away price says.
    if (bid.at?.source === 'listed' && bid.maxBid < bid.at.price) return <p className="deal-urgent">{bid.at.profit >= bid.target && bid.limitedBy === 'cash' ? 'Your cash doesn’t cover this deal at' : bid.noTarget ? 'Doesn’t break even at' : bid.targetTyped ? 'Doesn’t meet your profit target at' : 'Doesn’t meet our example profit target at'} the {d.kind === 'listing' || d.kind === 'reo' || d.kind === 'short' ? 'asking price' : 'opening bid'} of {fmtMoney(bid.at.price)}{askOwn ? ' (not your price)' : ''}.{(() => {
      // The cash it needs there, against your limit (as Analyze and the packet say), when that's short too.
      const pc = investorProfile().investable;
      const lim = bid.cashLimit > 0 ? bid.cashLimit : bid.cashTyped ? 0 : pc;
      return lim > 0 && bid.at.cashPeak > lim && !(bid.at.profit >= bid.target && bid.limitedBy === 'cash') ? ` It also needs about ${fmtMoney(bid.at.cashPeak)} of your cash, with the loan (if any) and costs entered in Fix and flip (${bid.cashLimit > 0 ? (pricePhase(d) ? 'the cash you’re putting in' : 'the cash you entered') : 'My plan'}: ${fmtMoney(lim)}).` : '';
    })()}{whatIfSentence}{askOwn}</p>;
    // The redemption wait the price was built on, and a redemption's result at its end (as the packet says).
    const redeemClause = redemptionPast(d) || redeemedWin(d) ? '' : bid.redeem && !bid.redeem.who ? whatIf : bid.redeem && !(bid.redeem.price > 0) ? waitOnly : bid.redeem ? ` · built on a ${bid.redeem.months}-month redemption wait${bid.redeem.shortest ? `, shorter than any period the law sets (at least ${shortestRedemptionWords(d, true)})*` : ''} (if ${bid.redeem.who} redeems, at ${bid.redeem.source === 'yours' ? fixedPriceName(d) ?? 'your bid' : pricePhase(d) && pricePhase(d) !== 'agreed' ? 'the most this plan could have paid' : 'the walk-away price'}: about ${fmtMoney(Math.round(Math.abs(bid.redeem.net)))} ${bid.redeem.net < 0 ? 'short' : 'ahead'}*)` : '';
    const planCash = investorProfile().investable;
    // The same rule as Fix and sell: no warning once a cash limit is entered there (the price is already capped by it).
    const short = !(bid.cashLimit > 0) && !bid.cashTyped && planCash > 0 && bid.cashPeak > planCash;
    // Your own bid or offer first, else the opening bid or asking price (as Fix and sell and the packet judge it), with
    // its cash against your limit; then the walk-away price.
    if (bid.at) {
      const a = bid.at;
      const limit = bid.cashLimit > 0 ? bid.cashLimit : bid.cashTyped ? 0 : planCash;
      const mine = limit > 0 && a.cashPeak > limit;
      const listed = d.kind === 'listing' || d.kind === 'reo' || d.kind === 'short';
      const phase = pricePhase(d);
      const at = a.source === 'yours' ? `At ${fixedPriceName(d) ?? `your ${listed ? 'offer' : 'bid'}`}` : `At the ${listed ? 'asking price' : 'opening bid'}${askOwn ? ` of ${fmtMoney(a.price)} (not your price)` : ''}`;
      // After a win, a cash-capped 'most you could have paid' far under your price reads as broken math: name the cash instead.
      const cashCapped = !!phase && a.source === 'yours' && bid.limitedBy === 'cash' && bid.maxBid < a.price && bid.profitBid >= a.price;
      return (
        <p className={mine || (short && !phase) || a.profit < bid.target || a.price > bid.maxBid ? 'deal-urgent' : undefined}>
          {at}{askOwn ? '' : `, ${fmtMoney(a.price)}`}: profit about {fmtMoney(Math.round(a.profit))} · needs about {fmtMoney(Math.round(a.cashPeak))} of your cash{mine ? ` (${bid.cashLimit > 0 ? (pricePhase(d) ? 'you’re putting in' : 'your limit') : 'My plan'}: ${fmtMoney(Math.round(limit))})` : ''} · {cashCapped ? `the deal itself allows up to ${fmtMoney(bid.profitBid)}; your cash is what’s short` : <>{phase === 'owed' || phase === 'paid' ? 'the most this plan could have paid' : 'walk-away price'} {fmtMoney(bid.maxBid)}</>}{short && !mine && !phase ? ` (needs about ${fmtMoney(Math.round(bid.cashPeak))} of your cash; My plan: ${fmtMoney(Math.round(planCash))}; ${listed ? 'offer only what fits your cash' : 'enter your cash in Fix and flip to cap it'})` : ''}{mine && bid.cashLimit <= 0 && !phase ? (` · even this ${listed ? 'price' : 'bid'} needs more than My plan’s cash: skip this one, or update My plan if you have more`) : ''}{bid.unentered.length ? ' · some costs still $0 (not entered)' : ''}
          {redeemClause}{askOwn ? `.${askOwn}` : ''}{mine && phase && a.source === 'yours' ? `. The cash at ${fixedPriceName(d) ?? 'your price'} is more than ${bid.cashLimit > 0 ? 'the cash you’re putting in' : 'My plan’s cash'}. ${phase === 'paid' && bid.cashLimit > 0 ? 'Update your cash in Fix and flip with what you actually put in.' : phase === 'owed' ? owedWords(a.price, limit, bid.cashLimit > 0 ? 'the cash you’re putting in' : 'My plan’s cash', settledCtx(d)) : cashShortAfter(phase, settledCtx(d))}` : ''}
        </p>
      );
    }
    return (
      <p className={short ? 'deal-urgent' : undefined}>
        {pricePhase(d) && pricePhase(d) !== 'agreed' ? 'The most this plan could have paid' : 'Walk-away price'} {fmtMoney(bid.maxBid)} · needs about {fmtMoney(Math.round(bid.cashPeak))} of your cash at that price{short ? ` (My plan: ${fmtMoney(Math.round(planCash))})` : ''}{bid.unentered.length ? ' · some costs still $0 (not entered)' : ''}
        {redeemClause}{askOwn ? `.${askOwn}` : ''}
      </p>
    );
  }
  if (lien?.overCap) return <p className="deal-urgent">{fmtMoney(lien.price)} certificate · the interest rate entered is above {d.state === 'AZ' ? 'Arizona’s legal maximum of 16% a year' : 'Nevada’s 1% a month'}: fix it under Lien certificate to see the yield.</p>;
  if (lien) return <p>{fmtMoney(lien.price)} certificate · {lien.yearly === null ? 'no yield' : `${(lien.yearly * 100).toFixed(1)}% a year`} if paid off in {lien.months} months{lien.partMonth ? ' · Washoe doesn’t prorate its 1% a month, so the part month may not count' : ''}</p>;
  // The resale value is in, only the repairs are missing: ask for just those.
  if (flipNeedsRepairs(d)) return <p className="muted">Almost there: open it and enter the repairs under Fix and flip, or 0 if there are none.</p>;
  return <p className="muted">No numbers yet: open it and enter {d.plan === 'flip' ? 'the resale value and repairs under Fix and flip' : d.plan === 'commercial' ? 'the building’s rent under Commercial income (our example rent doesn’t count)' : 'the certificate price under Lien certificate'}.</p>;
}

export default function DealsPage() {
  const account=useAccount();
  const [deals, setDeals] = useState(loadDeals);
  const { properties, loading, known } = useProperties();
  const [analyzed, setAnalyzed] = useState(loadAnalyzed);
  // A practice analysis just made a real deal here (its id): its card says so once.
  const [madeReal, setMadeReal] = useState<string | null>(null);
  useEffect(() => onDealsChange(() => setDeals(loadDeals())), []);
  // A decision in an evidence log changes the card's next action: re-read it.
  const [, bump] = useState(0);
  useEffect(() => { const on = () => { bump((n) => n + 1); setAnalyzed(loadAnalyzed()); }; window.addEventListener(EVIDENCE_EVENT, on); return () => window.removeEventListener(EVIDENCE_EVENT, on); }, []);
  const sorted = [...deals].sort((a, b) => {
    // Upcoming sales soonest first, then sales that have passed, then anything without a date.
    const rank = (id: string) => {
      const t = Date.parse(properties.find((p) => p.id === id)?.sale?.startsAt ?? '');
      return Number.isNaN(t) ? Infinity : t >= Date.now() ? t : 1e15 - t;
    };
    return rank(a.id) - rank(b.id);
  });

  return (
    <main className="page">
      <PageHero
        title={<>My <span className="grad">deals</span></>}
        sub="Your saved properties: what changed, what’s due, and whether your numbers still fit."
      />
      <OwnedPortfolio deals={analyzed} />
      {analyzed.length > 0 && (
        <section className="analyzed-deals" aria-labelledby="analyzed-head">
          <h2 id="analyzed-head">Deals you’ve analyzed</h2>
          <ul className="deal-list">
            {/* Deadlines within a week first, then deals in progress, then finished or passed ones. */}
            {[...analyzed].map((d, i) => ({ d, i, r: stageOf(d) === 'passed' || finishedDeal(d) ? 3 : needsAnswerNow(dealNextTask(d)) ? -1 + pressingWeight(dealNextTask(d)) / 10 : dealNextTask(d).urgent ? 0 : ['contract', 'closed', 'owned'].includes(stageOf(d)) ? 1 : 2 })).sort((a, b) => a.r - b.r || (a.r < 0 ? (dealNextTask(a.d).days ?? 99) - (dealNextTask(b.d).days ?? 99) : 0) || a.i - b.i).map(({ d }) => {
              const k = SALE_KINDS.find((x) => x.key === d.kind)!;
              const all = checklistFor(d, { liveIn: liveIn(d) }).flatMap((g) => g.items);
              const done = all.filter((i) => d.done.includes(i.id)).length;
              return (
                <li key={d.id} className="deal-card">
                  <div className="deal-head">
                    <div>
                      <h3><button type="button" className="linkish" onClick={() => openDeal(d)}>{d.name}</button>{d.practice && <span className="muted"> (practice analysis)</span>}</h3>
                      <p className="muted"><strong>{stageLabel(stageOf(d), d)}</strong> · {kindLabel(k, d.state)} · {countyName(d.county)}, {d.state}{finishedDeal(d) || ['closed', 'owned', 'passed'].includes(stageOf(d)) ? '' : ` · Analyze checklist: ${done} of ${all.length}`}</p>
                      {(() => {
                        const n = dealNumbers(d);
                        // The same check as Keep and rent: the cash it needs against My plan's, unless a limit was entered there.
                        const planCash = investorProfile().investable;
                        const limit = n && n.cashLimit > 0 ? n.cashLimit : n?.cashTyped ? 0 : planCash;
                        const short = !!n && limit > 0 && n.cashNeeded > limit;
                        // You plan to live there: a monthly loss is what living there costs you (as Keep and rent says).
                        const living = !!n && liveIn(d);
                        if (sidState(d) === 'void') return null;
                        return n && !(finishedDeal(d) && !soldOf(d)) ? (
                          <p className={rentVerdict({ coverageShort: n.coverageShort, cashFlow: n.monthly, cashOnCash: n.cashOnCash, targetPct: n.target, cashShort: short, exampleRefi: n.exampleValue && n.refiValue > 0, living }) === 'bad' ? 'deal-urgent' : undefined}>
                            At {fixedPriceName(d) ?? 'your price'}, {fmtMoney(n.price)}: {living && !(n.exampleValue && n.refiValue > 0) ? <>{Math.round(Math.abs(n.monthly)) === 0 ? 'the other units’ rent about breaks even with every cost' : n.monthly < 0 ? `living in your unit costs you about ${fmtMoney(Math.round(-n.monthly))} a month${n.noRent ? '' : ' after the other units’ rent'}${n.noRent ? `, plus your own upkeep (about ${fmtMoney(Math.round(n.price * 0.01 / 12))} a month at 1% of the price a year*)` : ''}` : `the other units’ rent covers every cost, with about ${fmtMoney(Math.round(n.monthly))} a month to spare`}{n.mi > 0 ? `, before mortgage insurance (about ${fmtMoney(n.mi)} a month on an FHA loan; not counted)` : ''}{short ? ` · needs about ${fmtMoney(Math.round(n.cashNeeded))} of your cash (${n.cashLimit > 0 ? (pricePhase(d) ? 'you’re putting in' : 'your limit') : 'My plan'}: ${fmtMoney(Math.round(limit))})` : ''}</> : <>{n.monthly < 0 ? `loses ${fmtMoney(Math.round(-n.monthly))}` : `${fmtMoney(Math.round(n.monthly))} cash flow`} a month{n.exampleValue ? ` (${refiValueWords(n.refiValue)})` : n.refi ? ' after the refinance' : ''} · {n.exampleValue && n.refiValue > 0 ? 'enter the value after repairs to see the return' : n.cashOnCash === null ? 'all your cash back' : `${capText(n.cashOnCash, n.target)}% a year on ${fmtMoney(Math.round(n.cashIn))} of your cash`} (target {n.target}%{n.targetTyped ? '' : ', our example'}){n.coverageShort && !living ? ` · income coverage under ${n.dscrTyped ? 'your' : 'our example'} ${n.minDscr}× minimum` : ''}{short ? ` · needs about ${fmtMoney(Math.round(n.cashNeeded))} of your cash (${n.cashLimit > 0 ? (pricePhase(d) ? 'you’re putting in' : 'your limit') : 'My plan'}: ${fmtMoney(Math.round(limit))})` : ''}{n.loanHigh ? ' · a bigger loan than most investment lenders make (they usually want 15% to 25% down*; ask your lender) and mortgage insurance not included' : n.miLeftOut ? ' · mortgage insurance not included (ask your lender)' : ''}</>}{short && pricePhase(d) ? `. The cash at ${fixedPriceName(d) ?? 'your price'} is more than ${n.cashLimit > 0 ? 'the cash you’re putting in' : 'My plan’s cash'}. ${pricePhase(d) === 'paid' && n.cashLimit > 0 ? 'Update the cash you entered in Buy and hold with what you actually put in.' : (pricePhase(d) === 'owed' ? owedWords(n.price, limit, n.cashLimit > 0 ? 'the cash you’re putting in' : 'My plan’s cash', settledCtx(d)) : cashShortAfter(pricePhase(d)!, settledCtx(d)))}` : ''}
                          </p>
                        ) : finishedDeal(d) && !soldOf(d) ? <p><strong>Finished:</strong> {d.kind === 'lien' ? 'paid off, and the Treasurer repaid you' : 'redeemed, and you were repaid'}.</p> : redeemingNow(d) ? <p className="muted">{d.kind === 'lien' ? 'Paid off: keep the receipt for the payoff.' : /* (calows23, CL31-2) */ caRedeemedAfterSale(d) ? 'Redeemed after you sold it: settle the redemption money as your attorney advises (see its deal packet).' : 'Redeemed: keep the receipt for the payoff.'}</p> : stageOf(d) === 'passed' ? null : d.plan === 'rent' ? <p className="muted">{liveIn(d) ? `No numbers yet: open it and enter the ${['closed', 'owned'].includes(stageOf(d)) ? (['listing', 'reo', 'short'].includes(d.kind) ? 'price you paid' : 'winning bid') : stageOf(d) === 'contract' ? (['listing', 'reo', 'short'].includes(d.kind) ? 'agreed price' : 'winning bid') : 'price you’d pay'} under Buy and hold (with only the rent from the other units, not the one you’ll live in).` : `No numbers yet: open it and type its rent, and the ${['closed', 'owned'].includes(stageOf(d)) ? (['listing', 'reo', 'short'].includes(d.kind) ? 'price you paid' : 'winning bid') : stageOf(d) === 'contract' ? (['listing', 'reo', 'short'].includes(d.kind) ? 'agreed price' : 'winning bid') : 'price you’d pay'}, under Buy and hold (our example rent doesn’t count).`}</p> : soldOf(d) ? <p><strong>Finished:</strong> sold on {prettyDay(soldOf(d)!.on)} for {fmtMoney(soldOf(d)!.price)}.</p> : <OtherNumbers d={d} />;
                      })()}
                      {!d.locationConfirmed && <p className="muted">Its location isn’t confirmed: open it in Analyze and confirm it, so its costs follow its state and county.</p>}
                      {madeReal === d.id && !d.practice && <p className="note" tabIndex={-1} id={`made-real-${d.id}`}>“{d.name}” is now a real deal, so My plan can follow it.</p>}
                      <p><strong>Next action.</strong> <StepText text={/* (X1p, CL15-4; X1q, CL16-3: My deals shows a link, not the step's buttons: the button is named on its step, and "Open its step" is said once, by the link) */ nextActionShown(d, undefined, undefined, undefined, true)} state={d.state} />{(() => { const t = dealNextTask(d); return t.tick || t.advance || (t.advance2 && !/^Find your next /.test(t.label)) || t.undo || t.redate || /* (an open question on a deal whose evidence log now lives in its packet: the link stays, with or without a button) */ (t.key === 'open' && (['closed', 'owned'].includes(stageOf(d)) || finishedDeal(d))) ? <> {/* (My plan shows one property: its link only when the link names this property or My plan is already on it, else My plan would open another property's step.) */ t.href.startsWith('#/toolkit') && !t.answer && (/[?&]deal=/.test(t.href) || focusDealId() === `analyzed:${d.id}`) ? <a href={/* (X1r, CL17-1: onto the step's own buttons, not the roadmap below them) */ stepHasActions(t) ? planStepHref(t.href) : t.href}>Open its step in My plan&nbsp;→</a> : <a href={stepHasActions(t) ? `#/deals/packet/${d.id}/next` : `#/deals/packet/${d.id}`}>{t.answer && t.key !== 'sid-refund' ? 'Answer it in its deal packet' : 'Do it in its deal packet'}&nbsp;→</a>}</> : null; })()}</p>
                      {/* (X1o, CL14-1, CL14-2: a question that waits behind the step: its own paragraph, with its own link) */ ((t) => (t.also ? <AlsoNote also={t.also} dealId={d.id} className="deal-next-also" /> : null))(dealNextTask(d))}
                    </div>
                    <div className="deal-actions">
                      <a className="btn" href={`#/deals/packet/${d.id}`} aria-label={`Deal packet: ${d.name}`}>Deal packet&nbsp;→</a>
                      <button type="button" className="btn btn-secondary" onClick={() => openDeal(d)} aria-label={`Open in Analyze: ${d.name}`}>Open in Analyze&nbsp;→</button>
                      {/* A real property saved as a practice analysis while My plan was on a practice step: once that step is
                          settled, it can become a real deal here too (as in Analyze). */}
                      {d.practice && !savingPractice() && stageOf(d) !== 'passed' && <button type="button" className="btn btn-secondary" onClick={() => { makeRealDeal(d.id); setAnalyzed(loadAnalyzed()); progressChanged(); setMadeReal(d.id); /* the button goes away: a short line says what changed, and focus moves there */ setTimeout(() => document.getElementById(`made-real-${d.id}`)?.focus(), 0); }}>Make it a real deal</button>}
                    </div>
                  </div>
                  {redeemedWin(d) ? <p className="muted small">Redeemed: its evidence log stays in its <a href={`#/deals/packet/${d.id}`}>deal packet</a>.</p> : finishedDeal(d) ? <p className="muted small">Finished: its evidence log and records stay in its <a href={`#/deals/packet/${d.id}`}>deal packet</a>.</p> : ['closed', 'owned'].includes(stageOf(d)) ? <p className="muted small">{d.kind === 'lien' ? 'Certificate held' : beforeDeed(d) ? 'Certificate of sale (no deed yet)' : 'Bought'}: its evidence log stays in its <a href={`#/deals/packet/${d.id}`}>deal packet</a>.</p> : <EvidenceLog dealId={`analyzed:${d.id}`} name={d.name} kind={d.kind} onPass={stageOf(d) === 'passed' ? undefined : () => { setDealStage(d.id, 'passed'); setAnalyzed(loadAnalyzed()); }} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {analyzed.length > 0 && sorted.length > 0 && <h2>Saved Clark County listings</h2>}
      {sorted.length === 0 && analyzed.length > 0 ? null : sorted.length === 0 ? (
        <section className="deals-empty">
          <img className="owl-empty" src="/logo.svg" alt="" width={112} height={112} />
          <h2>No saved deals yet</h2>
          <p>Found a property you like? Describe it in <strong>Analyze a deal</strong> and save it: it will show up here with its checklist.</p>
          <a className="btn big" href="#/analyze">Analyze a deal</a>
        </section>
      ) : (
        <ul className="deal-list">{sorted.map((d) => <DealCard key={d.id} d={d} p={properties.find((x) => x.id === d.id)} loading={loading} known={known(d.id)} />)}</ul>
      )}
      {/* No ad beside a forced-sale or lien deal (the same rule as Analyze and the deal packet). */}
      <AdSpot spot="deals" allow={!analyzed.some((d) => !analyzeAllowsAds(d.kind)) && sorted.every((d) => properties.find((x) => x.id === d.id)?.sale?.saleType === 'REO')} />
      <p className="muted">{account.account ? 'Use Save my work to keep these properties in your account. Notes are download-only and are not saved to your account.' : 'Saved only in this browser. Clearing your browser data removes it.'}</p>
    </main>
  );
}
