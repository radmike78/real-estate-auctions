import { analyzeAllowsAds } from '../lib/contextAds';
import NumInput from './NumInput';
import { useEffect, useLayoutEffect, useState, useRef } from 'react';
import PageHero from './PageHero';
import EvidenceLog, { DecisionGate } from './EvidenceLog';
import { kindLabel, loadDeals, openDeal, SALE_KINDS } from '../lib/analyze';
import { countyName } from '../lib/regions';
import { PACKET_KEY, laterRow, MAX_DATES, sidDeadline, calendarRows, dateRowComplete, roleTitleFor, dateGuide, calendarReady, sameDate, dealPacketText, FIT_LABEL, loadPacket, loadPacketRaw, sidTidy, sidUntidy, SID_NOTE, type SidMove, sidNamed, sidSamePayee, packetSections, savePacket, suggestedDates, type Fit, type PacketData, type SectionStatus, teamRolesFor } from '../lib/dealPacket';
import { missingUsualDates, keyDatesAsked, overdueIntro, sameEvent, RECORDED_ROWS, sidSiteFor, sidPayee, handledCopy, liveEvidence } from '../lib/dealPacket';
import { TEAM_ROLES } from '../lib/myPlan';
import { downloadText, fileName } from '../lib/download';
import { EVIDENCE_EVENT, loadLog } from '../lib/evidence';
import OwlNote from './OwlNote';
import AdSpot from './AdSpot';
import OwnedTracker from './OwnedTracker';
import { useNoIndex } from '../lib/noindex';
import { rentWaitsForDeed, LIVE_IN_ASK, LIVE_IN_NOTE, LIVE_IN_YES, LIVE_IN_NO, eventFor, sidNextDayLaw, sidClosedNote, sidRowClosedNote, usualExact, nvLienDue, washoeOpenDay, lienPayLater, irsPastMonth, irsPayLater, irsPaidLate, irsMonthEnd, paidIn, lawWindowEnd, dayOf, windowTickWait, saleDayOdd, certificateFirst, lawRedemptionEnd, redeemedIn, fixRedemptionRows, redemptionMarkWait,  unpaidAfterSale, beforeDeed, beforeWhat, clarkWinnerPast, nvLienDueLikelyPassed, nvLienDueToday, paidAtWin, sealedBid, fillSealedDay, decideAnswered, recordParts, asksHome, voidByLaw, forCalendar, liveIn, setDealHome, sidState, trackerAsksHome, prettyDay, redeemingNow, wayOf, DEED_AFTER_WAIT, dealNextTask, finishedDeal, REDEEMED_ROW, setDealStage, soldOf, stageHint, stageOf, NO_SID_ROW, SID_STANDS_ROW, SID_VOID_ROW } from '../lib/dealStage';
import { PROGRESS_EVENT } from '../lib/roadmapState';
import { planNow } from '../lib/planNext';
import TaskActions from './TaskActions';
import StageSelect from './StageSelect';
import { OWNED_EVENT } from '../lib/owned';

const STATUS_LABEL: Record<SectionStatus, string> = { done: 'Complete', started: 'In progress', missing: 'Missing' };

/**
 * The deal packet for a property you're analyzing: everything the decision needs on one page, each part marked
 * complete, in progress or missing, with the one next action at the top. Fill the gaps here or where each part lives.
 */
/** A one-line textarea that grows to show all of its text (where CSS field-sizing isn't supported). */
const fieldSizing = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content');
const growToFit = (el: HTMLTextAreaElement | null) => { if (!el || fieldSizing) return; el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; };
/** Every date name re-measured (after a Remove or a resize the rows' text moves), where CSS can't size them. */
const growAll = () => document.querySelectorAll<HTMLTextAreaElement>('.packet-what').forEach(growToFit);

/** After a stage button (it goes away), the cursor goes to the new next action. */
const focusNext = () => setTimeout(() => document.getElementById('packet-next-head')?.focus(), 0);

export default function DealPacketPage({ dealId, section }: { dealId: string; section?: string }) {
  // (Date names: re-measured after each render and on resize, where CSS field-sizing isn't supported.)
  useLayoutEffect(() => { growAll(); });
  useEffect(() => { if (fieldSizing) return; window.addEventListener('resize', growAll); return () => window.removeEventListener('resize', growAll); }, []);
  const deal = loadDeals().find((d) => d.id === dealId);
  const key = `analyzed:${dealId}`;
  // (A sealed-bid sale with a dated sale day: a blank bid deadline is filled in, the day before, and kept.)
  const [p, setP] = useState<PacketData>(() => { /* (loadPacket puts a Nevada tax sale's hand-typed SID payoff dates on the sale's own rows: keep that) */ const raw = loadPacket(key); const f = deal ? fillSealedDay(deal, raw) : raw; if (f !== raw || JSON.stringify(raw.dates) !== JSON.stringify(loadPacketRaw(key).dates)) savePacket(key, f); return f; });
  /* (names of the reader's dates just moved onto the sale's SID payoff rows: said once, under Key dates) */
  const [sidMoved, setSidMoved] = useState<SidMove[]>([]);
  /* (the packet as last rendered, for work that runs a moment after an event) */
  const pRef = useRef(p); pRef.current = p;
  // (Saved in another tab: show that, so editing here doesn't save an old copy over it.)
  useEffect(() => { const on = (e: StorageEvent) => { if (!e.key || e.key === PACKET_KEY) setP(loadPacket(key)); else if (e.key === 'deedowl.analyze.v1' || e.key === 'deedowl.owned.v1') bump((n) => n + 1); }; window.addEventListener('storage', on); return () => window.removeEventListener('storage', on); }, [key]);
  // The evidence log below saves on its own; re-render so the status and next action follow it.
  const [, bump] = useState(0);
  // A redemption end ticked before it has come: someone can still redeem, so the tick waits (with a note on that row).
  const [earlyEnd, setEarlyEnd] = useState<string>('');
  useNoIndex(!deal);
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    const events = [EVIDENCE_EVENT, PROGRESS_EVENT, OWNED_EVENT];
    events.forEach((e) => window.addEventListener(e, on));
    return () => events.forEach((e) => window.removeEventListener(e, on));
  }, []);
  // The Sale day's date field (the SID payment question asks to change it first); else the Key dates heading.
  const focusSaleDay = () => { const i = loadPacket(key).dates.findIndex((x) => sameDate(x, 'Sale day')); const el = (i >= 0 ? document.querySelectorAll('.packet-dates > li')[i]?.querySelector<HTMLElement>('input[type="date"]') : null) ?? document.getElementById('packet-dates'); el?.setAttribute('tabindex', el.tagName === 'INPUT' ? '0' : '-1'); el?.scrollIntoView({ block: 'center' }); el?.focus(); };
  // A link from My plan's next step opens the part of the packet the task is in.
  useEffect(() => {
    if (section === 'sale-day') { const t = setTimeout(() => focusSaleDay(), 50); return () => clearTimeout(t); }
    if (section) document.getElementById(`packet-${section}`)?.scrollIntoView({ block: 'start' });
  }, [section]);
  const update = (patch: Partial<PacketData>, reviewDates = true) =>
    setP((cur) => {
      const merged = { ...cur, ...patch, ...(patch.dates && reviewDates ? { calendarReviewedFor: undefined } : {}) };
      // (A sealed-bid sale's first or changed sale date: a blank bid deadline, or one still on the usual day before the
      // old date, follows; a date typed from the notice is kept.)
      const next = patch.dates && deal ? fillSealedDay(deal, merged, cur) : merged;
      savePacket(key, next);
      // (Saving can settle a row a roadmap step answered: show what was saved.)
      return patch.dates ? loadPacketRaw(key) : next;
    });

  const [editDates, setEditDates] = useState(false);
  // (The deal just moved to Passed with Your decision's button: its status line says so once, on this deal.)
  const [passedNow, setPassedNow] = useState('');
  if (!deal) {
    return (
      <main className="page">
        <PageHero title={<>Deal <span className="grad">packet</span></>} sub="One page per property you’re analyzing." />
        <section className="deals-empty">
          <img className="owl-empty" src="/logo.svg" alt="" width={112} height={112} />
          <h2>We couldn’t find that deal</h2>
          <p>It may have been deleted, or saved in another browser. Packets are not included in account saves. Keep a download of your packet.</p>
          <a className="btn big" href="#/deals">Back to My deals</a>
        </section>
      </main>
    );
  }

  const kind = SALE_KINDS.find((k) => k.key === deal.kind);
  const sections = packetSections(deal, p);
  const stage = stageOf(deal);
  const next = dealNextTask(deal, p, undefined, stage);
  const done = sections.filter((s) => s.status === 'done').length;
  const sec = (k: string) => sections.find((s) => s.key === k)!;
  const guideRows = dateGuide(deal).filter((g) => g.when);

  // Bought (closed or owned), or finished: the decision parts are records now.
  // (A won auction counts too: only payment and recording are left.)
  const wonAuction = stageOf(deal) === 'contract' && wayOf(deal) !== 'offer';
  // (A void sale marked passed went past the sale too: its parts are records.)
  // Passed, sold or repaid: its dates are a record (the rows fold under "Edit these dates").
  const finalDeal = stageOf(deal) === 'passed' || !!soldOf(deal) || finishedDeal(deal);
  // (A deal moved to Passed by its repayment is finished, not passed on.)
  // A void tax sale (the law undid it) isn't the reader's pass: it reads as the sale's records, not a decision to walk away.
  const passedOn = stageOf(deal) === 'passed' && !finishedDeal(deal) && sidState(deal) !== 'void';
  // An offer bought with no dates in its packet: Key dates is a record left blank, like the other parts from before.
  const boughtNoDates = wayOf(deal) === 'offer' && ['closed', 'owned'].includes(stageOf(deal)) && p.dates.length === 0;
  // Usual dates removed (or added since the packet was started): add back only those, at the end.
  // (Past the sale, not the dates already behind it; once redeemed, not the deed.)
  const missingUsual = missingUsualDates(deal, p);
  const pastSale = ['closed', 'owned'].includes(stageOf(deal)) || finishedDeal(deal) || wonAuction || sidState(deal) === 'void';
  // The parts from before you bought: records now, not homework.
  // (After the closing or the deed, the evidence log and the questions were for before you bought: records too.)
  const RECORD_PARTS = recordParts(deal);
  // (Called as a plain function, {Head({ k })}, not as <Head />: a component made anew on each render would be
  //  put on the page afresh each time, and a heading that “Go to Key dates” had just focused would lose the focus.)
  const Head = ({ k }: { k: string }) => {
    const s = sec(k);
    return (
      <>
        <h2 id={`packet-${k}`}>
          {s.title} {pastSale && RECORD_PARTS.includes(k) && s.status !== 'done' ? <span className={`packet-status ${liveEvidence(s) ? 'started' : 'record'}`}>{s.status === 'missing' ? 'Left blank' : 'Partly filled in'}</span> : (k === 'dates' && boughtNoDates ? <span className="packet-status record">Left blank</span> : k === 'dates' && finalDeal && stageOf(deal) !== 'passed' && p.dates.length === 0 ? <span className="packet-status record">Not needed now</span> : stageOf(deal) === 'passed' && sidState(deal) !== 'void' && s.status !== 'done' && (k !== 'dates' || p.dates.length === 0) && k !== 'decision' ? <span className="packet-status record">Not needed (you passed)</span> : s.status === 'missing' && (stageOf(deal) === 'researching' || (wayOf(deal) === 'offer' && stageOf(deal) === 'offer' && k === 'dates')) ? <span className="packet-status record">{k === 'dates' && wayOf(deal) === 'offer' ? 'Not needed yet' : 'Not started'}</span> : <span className={`packet-status ${k === 'dates' && finalDeal && p.dates.length ? 'record' : s.status}`}>{k === 'dates' && finalDeal && p.dates.length ? 'Kept as a record' : s.status === 'done' && s.doneLabel ? s.doneLabel : STATUS_LABEL[s.status]}</span>)}
        </h2>
        {pastSale && RECORD_PARTS.includes(k) && /* (not above a live evidence log: its open question isn't a record yet) */ sections.find((x) => RECORD_PARTS.includes(x.key) && !liveEvidence(x))?.key === k && <p className="muted small">{sidState(deal) === 'void' ? 'From before the sale: kept as your records.' : `From before ${beforeWhat(deal)}: kept as your records.`}</p>}
      </>
    );
  };
  const Lines = ({ k }: { k: string }) => {
    const s = sec(k);
    return (
      <>
        <ul className="packet-lines">{s.lines.map((l, i) => <li key={i}>{k === 'dates' && /Usual dates for this sale not in this packet: /.test(l) ? `${l.replace(/; add any that apply\.$/, '')}; add any that apply with “Add the usual dates that are missing” above.` : k === 'dates' && /^Recovery-suit window ends: /.test(l) ? l.replace(/Add it to Key dates\.$/, 'Add it with “Add the usual dates that are missing” above.') : l}</li>)}</ul>
        {s.fix && <p><a href={s.fix.href} onClick={s.fix.href === '#/analyze' ? (e) => { e.preventDefault(); openDeal(deal); } : undefined}>{s.fix.label}&nbsp;→</a></p>}
      </>
    );
  };

  return (
    <main className="page deal-packet">
      <PageHero
        title={<>Deal <span className="grad">packet</span></>}
        sub={`${deal.name} · ${kind ? kindLabel(kind, deal.state) : deal.kind} · ${countyName(deal.county)}, ${deal.state}`}
      />
      <p>{sidState(deal) === 'void' && stageOf(deal) !== 'passed' ? <>This sale is void: what’s left is the refund*. Its dates and your records from the sale are kept here.</> : sidState(deal) === 'void' ? <>Everything about this property, on one page: its dates and your records from the sale (the sale was void).</> : stageOf(deal) === 'passed' && sidState(deal) !== 'void' && !finishedDeal(deal) ? <>Everything about this property, on one page. You passed on it: its dates and notes are kept as records.</> : finishedDeal(deal) ? <>Everything about this property, on one page: its dates and your records from the sale.</> : wonAuction ? <>{wayOf(deal) === 'lien' ? (paidAtWin(deal) ? 'You were picked and paid: the certificate comes next.' : overdueIntro(deal) || (nvLienDueLikelyPassed(deal) ? 'You were picked. Your next action below asks whether you paid.' : clarkWinnerPast(deal) ? 'You were picked. Your next action below asks whether you paid.' : nvLienDueToday(deal) ? 'You were picked. Your next action below has the payment step.' : 'You were picked: pay on time.')) : (paidAtWin(deal) ? (sealedBid(deal) ? 'You won the bid; the payment went in with your sealed bid. Your next action below says what comes next.' : 'You won the bid and paid. Your next action below says what comes next.') : overdueIntro(deal) ? overdueIntro(deal) : unpaidAfterSale(deal) ? 'You won the bid, and nothing is marked paid yet: see Your next action about the payment.' : 'You won the bid: pay and record it on time.')} The parts from before {beforeWhat(deal)} are kept as your records.</> : redeemingNow(deal) ? <>Everything about this property, on one page: its dates, the payoff and your records from the sale.</> : pastSale ? <>Everything about this property, on one page: its dates, costs and results, with the records from before {beforeWhat(deal)}. {(() => { const live = sections.filter((x) => !RECORD_PARTS.includes(x.key) && !(x.key === 'dates' && boughtNoDates)); return live.length === 0 ? '' : live.length === 1 ? (live[0].status === 'done' ? `The ${live[0].title} part is complete.` : live[0].key === 'dates' && keyDatesAsked(deal) ? 'Key dates: Your next action above says what it still needs.' : live[0].key === 'dates' && calendarReady(forCalendar(deal, p, stageOf(deal)), stageOf(deal)) && !p.dates.some((x) => x.when && !x.resolved) ? 'Key dates: tick “I checked every deadline…” to finish.' : live[0].status === 'started' ? `The ${live[0].title} part is in progress.` : `Still to fill in: ${live[0].title}.`) : `${live.filter((x) => x.status === 'done').length} of ${live.length} parts after the sale are filled in.`; })()}</> : <>Everything this decision needs, on one page: your plan, the dates, the cash and when it’s due, your numbers with a downside case, what you’ve verified, your professionals’ answers and your decision. {done} of {sections.length} {done === 1 ? 'part is' : 'parts are'} complete.</>} Every number is your estimate until a source backs it.</p>

      <div className="packet-stage">
        <StageSelect stage={stage} deal={deal} onMove={(st) => { /* Moved back off a repaid finish: the payoff isn't collected after all. */ if (st !== 'passed' && p.dates.some((x) => sameDate(x, REDEEMED_ROW) && x.resolved)) update({ dates: p.dates.map((x) => (sameDate(x, REDEEMED_ROW) ? { ...x, resolved: false } : x)) }, false); setDealStage(deal.id, st); /* (A stage change can save rows, such as a sealed bid's payment: show them.) */ setP(loadPacket(key)); }} />
        <p className="muted">{stageHint(stage, deal)} {(() => { const plan = planNow(); return plan.source === 'deal' && plan.deal?.id === deal.id ? 'Change the stage when something happens; Your next action below and My plan follow it.' : stage === 'passed' || soldOf(deal) ? 'Change the stage when something happens; Your next action below follows it.' : <>Change the stage when something happens; Your next action below follows it. <a href="#/toolkit">My plan</a> {plan.source === 'deal' ? 'is working on another property' : 'shows the lessons and practice first'}; choose this property there to work on it now.</>; })()}</p>
      </div>
      <div className="packet-next">
        <h2 id="packet-next-head" className="packet-next-head" tabIndex={-1}>Your next action</h2>
        <p aria-live="polite">{next.label}{next.urgent ? (/[?.!]$/.test(next.label) ? '' : '.') : <>{/[?.!]$/.test(next.label) ? '' : '.'} <span className="muted">You’ll have: {next.produces}.</span></>}{' '}
          {next.openDeal ? <a href="#/analyze" onClick={(e) => { e.preventDefault(); openDeal(deal); }}>Open in Analyze&nbsp;→</a>
            : next.setStage ? <button type="button" className="linkish" onClick={() => { setDealStage(deal.id, next.setStage!); setP(loadPacket(key)); focusNext(); }}>Do it now&nbsp;→</button>
            : next.key === 'qa-wait' ? <button type="button" className="linkish" onClick={() => { const i = p.qa.findIndex((x) => x.q && !x.a); const el = document.querySelectorAll<HTMLElement>('textarea[aria-label="Their answer"]')[i]; el?.scrollIntoView({ block: 'center' }); el?.focus(); }}>Record their answer&nbsp;↓</button>
            : /^Enter the new sale date/.test(next.label) ? <button type="button" className="linkish" onClick={() => { const i = p.dates.findIndex((x) => sameDate(x, 'Sale day')); const el = document.querySelectorAll('.packet-dates > li')[i]?.querySelector<HTMLElement>('input[type="date"]'); el?.scrollIntoView({ block: 'center' }); el?.focus(); }}>Enter the date&nbsp;↓</button>
            : /change the Sale day/.test(next.label) ? <button type="button" className="linkish" onClick={() => focusSaleDay()}>Change the Sale day&nbsp;↓</button>
            : !next.answer && next.advance ? null
            : !next.answer && !next.href.startsWith(`#/deals/packet/${deal.id}`) ? <a href={next.href}>Go there&nbsp;→</a>
            : !next.answer && /\/(plan|dates|cash|evidence|pros|decision|owned)$/.test(next.href) ? (() => { const sec = /\/(\w+)$/.exec(next.href)![1]; return <button type="button" className="linkish" onClick={() => { const h = document.getElementById(`packet-${sec}`); h?.setAttribute('tabindex', '-1'); /* (the evidence log opens) */ h?.closest('section')?.querySelectorAll('details').forEach((x, i) => { if (i === 0) x.open = true; }); /* (an open question's step: straight to that area's “Open question” box, not just the section's heading) */ if (sec === 'evidence' && next.key === 'open') { const title = /“([^”]+)”/.exec(next.produces)?.[1]; const li = title ? [...(h?.closest('section')?.querySelectorAll<HTMLLIElement>('.evidence-areas > li') ?? [])].find((l) => l.querySelector('.evidence-done strong')?.textContent === title) : undefined; const box = li ? [...li.querySelectorAll<HTMLLabelElement>('.evidence-fields label.field')].find((l) => l.querySelector('span')?.textContent === 'Open question')?.querySelector('input') : null; if (box) { box.scrollIntoView({ block: 'center' }); box.focus(); return; } } h?.scrollIntoView({ block: 'start' }); h?.focus(); }}>Go to {sec === 'dates' ? 'Key dates' : sec === 'evidence' ? 'the evidence log' : sec === 'owned' ? 'After you buy' : sec === 'decision' ? 'Your decision' : sec === 'pros' ? 'the questions' : sec === 'cash' ? 'the cash' : 'your plan'}&nbsp;↓</button>; })() : null}
        </p>
        {(next.advance || next.advance2 || next.tick || next.undo || next.redate || next.postpone || next.record) && <div className="packet-next-actions">
          <TaskActions task={next} dealId={deal.id} edit={(f) => setP((cur) => { /* (an answer pressed straight after typing an SID reminder acts on the tidied rows) */ const tidy = deal.state === 'NV' && deal.kind === 'taxSale' && !['closed', 'owned', 'passed'].includes(stageOf(deal)) ? sidTidy(cur.dates) : null; const n = f(tidy && tidy.moved.length ? { ...cur, dates: tidy.dates } : cur); savePacket(key, n); /* (a California court answer can tidy or restore its redemption rows as it saves: show what was saved) */ return deal.state === 'CA' && deal.kind === 'court' ? loadPacketRaw(key) : n; })} after={() => focusNext()} />
        </div>}
      </div>
      <div className="row packet-actions">
        <button type="button" className="btn btn-secondary" onClick={() => downloadText(fileName(`deal packet ${deal.name}`, 'txt'), dealPacketText(deal, p))}>Download the packet</button>
        <button type="button" className="btn btn-secondary" onClick={() => openDeal(deal)}>Open in Analyze</button>
        <a className="btn btn-secondary" href="#/deals">My deals</a>
      </div>

      <section className="deal-setup packet-section" aria-labelledby="packet-plan">
        {Head({ k: 'plan' })}
        <Lines k="plan" />
        {asksHome(deal) && !trackerAsksHome(deal) && stageOf(deal) !== 'passed' && (
          <fieldset className="packet-fit">
            <legend>{LIVE_IN_ASK}</legend>
            <p className="muted small packet-fit-note">{LIVE_IN_NOTE}</p>
            {(deal.homeFrom === 'plan' || (!deal.home && decideAnswered())) && <p className="muted small packet-fit-note">Your plan says {liveIn(deal) ? 'you’ll live in one unit' : 'you won’t live there'}. Pick Yes or No to confirm it for this property.</p>}
            <label className="check"><input type="radio" name="packet-home" checked={deal.home === 'live' && deal.homeFrom !== 'plan'} onChange={() => setDealHome(deal.id, 'live')} /> {LIVE_IN_YES}</label>
            <label className="check"><input type="radio" name="packet-home" checked={deal.home === 'rent' && deal.homeFrom !== 'plan'} onChange={() => setDealHome(deal.id, 'rent')} /> {LIVE_IN_NO}</label>
          </fieldset>
        )}
        {(() => { const fit = (<>
        <fieldset className="packet-fit">
          <legend>Does it fit your buy box?</legend>
          {(Object.keys(FIT_LABEL) as Exclude<Fit, ''>[]).map((f) => (
            <label key={f} className="check"><input type="radio" name="packet-fit" checked={p.fit === f} onChange={() => update({ fit: f })} /> {FIT_LABEL[f]}</label>
          ))}
        </fieldset>
        <label className="field wide">
          <span>Why (the evidence, not the feeling)</span>
          <textarea rows={2} maxLength={600} value={p.fitWhy} onChange={(e) => update({ fitWhy: e.target.value })} placeholder={liveIn(deal) ? 'e.g. Under my price limit, a triplex near work, but my monthly cost after the other units’ rent is $150 over my budget unless the inspection comes back clean.' : 'e.g. Under my price limit, 3 bed, but the cash flow only works if rent is $2,300 and comparables say $2,150.'} />
        </label>
        </>); return (pastSale || stageOf(deal) === 'passed') && !p.fit ? <details><summary>Add to the record: did it fit your buy box?</summary>{fit}</details> : fit; })()}
      </section>

      <section className="deal-setup packet-section" aria-labelledby="packet-property">
        {Head({ k: 'property' })}
        <Lines k="property" />
      </section>

      <section className="deal-setup packet-section" aria-labelledby="packet-dates">
        {Head({ k: 'dates' })}
        {finalDeal || boughtNoDates ? null : <p className="muted">{wayOf(deal) === 'offer' ? (['researching', 'offer'].includes(stageOf(deal)) ? 'From the listing and your offer; once it’s signed, the contract wins over anything here.' : 'From the signed contract: the contract wins over anything here.') : 'From the official notice: the notice wins over anything here.'}</p>}
        {p.dates.length === 0 && <OwlNote>{boughtNoDates ? 'No dates were recorded before you bought. Add one if you want it on file.' : passedOn ? 'No dates were added before you passed. Add one if you want it on file.' : finalDeal ? 'No dates were added for this property. Add one if you want it on file.' : wayOf(deal) === 'offer' && ['researching', 'offer'].includes(stageOf(deal)) ? 'No dates yet. Nothing needs a date until your offer is accepted; then the contract’s deadlines go here.' : `No dates yet. Start with the usual dates for this kind of sale below (the ${wayOf(deal) === 'offer' ? 'signed contract' : 'official notice'} wins), then fill in each one.`}</OwlNote>}
        {(() => { const rows = (<>
        {sidMoved.length > 0 && <p className="small packet-row-note" role="status">{sidMoved.map((m, k) => <span key={k}>{m.how === 'dropped' ? `Your date “${m.from}” had no day and named no payee, so it added nothing to this sale’s own SID certificate payoff row: it was removed. Type the day on that row. ` : m.how === 'filled' ? `Your date “${m.from}” is now on this sale’s own SID certificate payoff row, with your words kept in its name, so the 20-day deadline is tracked (NRS 361.595(6)). ` : `Your date “${m.from}” is now one of this sale’s SID certificate payoff rows, with your words kept in its name, so the 20-day deadline is tracked (NRS 361.595(6)). `}</span>)}{sidMoved.some((m) => m.how !== 'dropped') ? 'Check the day and “Who handles it” on that row. If it isn’t one of this sale’s SID payoffs, press “It’s my own reminder” on it.' : ''}</p>}
        <ul className="packet-dates">
          {p.dates.map((x, i) => (
            <li key={i} onBlur={(e) => { /* (a Nevada tax sale, before the deed: once the reader leaves a date they named as an SID payoff, it goes on the sale's own SID rows, so its 20-day deadline is tracked) */ if (deal.state !== 'NV' || deal.kind !== 'taxSale' || !x.own || x.notAs || !(sidNamed(x.what) || (!!x.as && sameDate(x.as, 'SID certificate payoff')))) return; if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return; /* (after the deed, or passed: an “SID …” reminder is the reader's own; no step reads it as the sale's payoff) */ if (['closed', 'owned', 'passed'].includes(stageOf(deal))) { if (!x.as) setTimeout(() => { const cur = pRef.current; if (!cur.dates.some((y) => !!y.own && !y.notAs && !y.as && sidNamed(y.what))) return; const n = { ...cur, dates: cur.dates.map((y) => (!!y.own && !y.notAs && !y.as && sidNamed(y.what) ? { ...y, notAs: true } : y)) }; savePacket(key, n); setP(n); }, 250); return; } const ul = e.currentTarget.closest('ul'); /* (after the click or key that moved focus has finished, so nothing shifts under it; focus then follows its row) */ setTimeout(() => { const lis = ul ? [...ul.querySelectorAll<HTMLLIElement>(':scope > li')] : []; const a = document.activeElement; const from = a ? lis.findIndex((l) => l.contains(a)) : -1; const sel = 'textarea, input, button'; const nth = from >= 0 && a ? [...lis[from].querySelectorAll(sel)].indexOf(a as Element) : -1; const cur = pRef.current; const t = sidTidy(cur.dates); if (!t.moved.length) return; const to = from >= 0 ? t.map[from] : -1; const n = { ...cur, dates: t.dates }; savePacket(key, n); setP(n); setSidMoved(t.moved); setTimeout(() => { if (to >= 0 && nth >= 0) (ul?.querySelectorAll<HTMLLIElement>(':scope > li')[to]?.querySelectorAll<HTMLElement>(sel)[nth])?.focus(); }, 30); }, 250); }}>
              <label className="packet-f packet-what-f"><span aria-hidden="true">What</span><textarea className="packet-what" rows={1} ref={growToFit} onInput={(e) => growToFit(e.currentTarget)} aria-label={`Name of date ${i + 1}`} maxLength={200} value={x.what} onChange={(e) => update({ dates: p.dates.map((y, j) => { if (j !== i) return y; const what = e.target.value.replace(/\n/g, ' '); /* (a note added to its name: still the same date, still handled) */ const same = !!y.as || !!y.own || [...suggestedDates(deal), REDEEMED_ROW].some((n) => sameDate(y.what, n) && sameDate(what, n)); /* (by its words, so typing a note never clears a tick) */ return { ...y, what, resolved: same ? y.resolved : false }; }) })} /></label>
              <label className="packet-f"><span aria-hidden="true">Date</span><input type="date" aria-label={`Date: ${x.what || 'new date'}`} value={x.when} onChange={(e) => update({ dates: p.dates.map((y, j) => (j === i ? { ...y, when: e.target.value } : y)) }, !laterRow(x))}  onBlur={() => { /* (an SID payoff marked paid can't carry a day still to come: checked once the date is typed in full; a payment deadline's tick means paid by that deadline, so it stays) */ if (x.resolved && x.when && x.when > dayOf(deal, new Date()) && ((deal.state === 'NV' && deal.kind === 'taxSale' && (sameDate(x, 'SID certificate payoff') || (!!x.own && /* (a reminder the reader said is their own, not this sale's SID payoff, ticks like any reminder) */ !x.notAs && /^\s*(SID (certificate )?pay(off|ment)|(pay|paid)( the)? SID)\b/i.test(x.what)))))) { update({ dates: p.dates.map((y, j) => (j === i ? { ...y, resolved: false } : y)) }); setEarlyEnd(`${x.what}|future`); return; } const q = fixRedemptionRows(deal, p); if (q) update({ dates: q.dates }); }} /></label>
              <label className="packet-f"><span aria-hidden="true">Who handles it</span><input aria-label={`Who handles ${x.what || 'this date'}`} placeholder="Who" maxLength={120} value={x.who} onChange={(e) => update({ dates: p.dates.map((y, j) => (j === i ? { ...y, who: e.target.value } : y)) }, !laterRow(x))} /></label>
              <label><input type="checkbox" aria-label={`${x.what || 'This date'}: handled`} checked={!!x.resolved} onChange={(e) => { if (e.target.checked && x.when && x.when > dayOf(deal, new Date()) && ([...RECORDED_ROWS, DEED_AFTER_WAIT].some((r) => sameDate(x, r)) || (deal.state === 'NV' && deal.kind === 'taxSale' && (sameDate(x, 'SID certificate payoff') || (!!x.own && /* (a reminder the reader said is their own, not this sale's SID payoff, ticks like any reminder) */ !x.notAs && /^\s*(SID (certificate )?pay(off|ment)|(pay|paid)( the)? SID)\b/i.test(x.what)))))) { setEarlyEnd(`${x.what}|future`); e.target.checked = false; return; } const wait = !e.target.checked ? '' : sameDate(x, 'Redemption period ends') || sameDate(x, DEED_AFTER_WAIT) ? redemptionMarkWait(deal, p) : windowTickWait(deal, p, x); if (wait) { setEarlyEnd(`${x.what}|${wait}`); e.target.checked = false; return; } if (e.target.checked && deal.state === 'NV' && deal.kind === 'trustee' && sameDate(x, 'Challenge window ends')) { const sale = p.dates.find((y) => sameEvent(y, 'Sale day') && y.when)?.when; if (sale) { const t = new Date(`${sale}T12:00:00`); t.setDate(t.getDate() + 90); const lim = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; if (lim >= dayOf(deal, new Date()) && !window.confirm(`Has your attorney or title company confirmed that no suit was filed and that everyone entitled to notice got it? If not, someone who wasn’t properly notified can sue until ${prettyDay(lim)} (90 days after the sale, NRS 107.080(6)).`)) { e.target.checked = false; return; } } } setEarlyEnd(''); { /* (Ticking one row of a date ticks its twins — the site's and a reader's row that count as the same date — and a blank one takes the dated one's date.) */ const evOf = (y: PacketData['dates'][number]) => (y.own ? '' : usualExact(deal, y.what)); const ev = evOf(x); const twin0 = (y: PacketData['dates'][number], j: number) => j !== i && !!ev && evOf(y) === ev && !y.resolved && !y.notAs; const dated = x.when || p.dates.find((y, j) => twin0(y, j) && !!y.when)?.when || ''; /* (only twins on the same day, or blank) */ /* (a recording or deed twin on another date is a different answer; an SID payoff is never a twin; other dates — a payment, registration, inspection — already past are the same one) */ const legalDate = [...RECORDED_ROWS, DEED_AFTER_WAIT].some((r) => sameDate(ev, r)); const twin = (y: PacketData['dates'][number], j: number) => twin0(y, j) && !sameDate(ev, 'SID certificate payoff') && (!y.when || !dated || y.when === dated || (!legalDate && y.when <= dayOf(deal, new Date()))); if ((e.target.checked && !!dated && dated > dayOf(deal, new Date()) && [...RECORDED_ROWS, DEED_AFTER_WAIT].some((r) => sameDate(x, r) || sameDate(ev, r))) || (e.target.checked && /* (before the win there's nothing to pay yet, whatever the date) */ !x.own && sameDate(x, 'Payment deadline') && ['researching', 'offer'].includes(stageOf(deal)) && (wayOf(deal) === 'auction' || wayOf(deal) === 'lien') && !sealedBid(deal))) { setEarlyEnd(`${x.what}|future`); e.target.checked = false; return; } update({ dates: p.dates.map((y, j) => j === i ? { ...y, resolved: e.target.checked, ...(e.target.checked && !y.when && dated ? { when: dated } : {}) } : e.target.checked && twin(y, j) ? { ...y, resolved: true, ...(!y.when && dated ? { when: dated } : {}) } : y) }, false); } }} /> Handled</label>
              {(() => { const lw = x.when && (sameDate(x, 'Challenge window ends') || sameDate(x, 'Recovery-suit window ends')) ? lawWindowEnd(deal, p, x.what) : ''; return lw && x.when < lw ? <p className="caution small packet-row-note" role="note">{sameDate(x, 'Recovery-suit window ends') ? <>This date is earlier than the law allows: the window runs until at least {prettyDay(lw)}, 2 years from the deed’s recording (the law counts from its delivery, which comes after)*. Every step uses that date; change this one if it’s a mistake.</> : <>This date is earlier than the law allows: the window runs until {prettyDay(lw)}, counted from the deed’s recording. Every step uses that date; change this one if it’s a mistake.</>}</p> : null; })()}
              {(() => { const law = sameDate(x, 'Redemption period ends') && !!x.when && !redeemedIn(p) ? lawRedemptionEnd(deal, p) : ''; return law && x.when < law ? <p className="caution small packet-row-note" role="note">This date is earlier than the law allows after this sale: someone can redeem until {prettyDay(law)}, counted from the Sale day. If the date here is a mistake, change it.</p> : null; })()}
              {irsPaidLate(deal, p, x) && <p className="caution small packet-row-note" role="note">This date is after the 1-month limit ({prettyDay(irsMonthEnd(p))}, 26 U.S.C. 6335(e)). If you paid by then, keep the IRS’s receipt showing the day. If you paid after it, the IRS can cancel the sale and keep what was paid: ask the IRS sale officer in writing whether the sale stands*.</p>}
              {!x.own && stageOf(deal) === 'contract' && irsPayLater(deal, p, x) && <p className="caution small packet-row-note" role="note">This date is more than 1 month after the sale. An IRS sale can defer part of the price for no more than 1 month (26 U.S.C. 6335(e)): pay by the notice of sale’s date, and no later than {prettyDay(irsMonthEnd(p))}.</p>}
              {!x.own && stageOf(deal) === 'contract' && lienPayLater(deal, p, x) && <p className="caution small packet-row-note" role="note">This date is after the law’s payment day for an SID lien: before 10:00 a.m. Nevada time on {prettyDay(nvLienDue(deal, p))} (NRS 271.560).{washoeOpenDay(deal, nvLienDue(deal, p)) !== nvLienDue(deal, p) ? ` That’s a weekend day or Nevada holiday, so this site’s steps use ${prettyDay(washoeOpenDay(deal, nvLienDue(deal, p)))}, the first day after it the Treasurer’s office is likely open*.` : ' This site’s steps use that day.'} Count on your later date only if the notice of sale, or the treasurer that held the sale in writing, sets it*; if so, mark the payment paid once you pay.</p>}
              {earlyEnd === `${x.what}|future` && !x.resolved && !x.own && sameDate(x, 'Payment deadline') && ['researching', 'offer'].includes(stageOf(deal)) && <p className="caution small packet-row-note" role="status">{wayOf(deal) === 'lien' ? 'Not yet: mark it paid once you’ve been picked and paid it.' : 'Not yet: mark it paid once you’ve won the bid and paid it.'}</p>}
              {earlyEnd === `${x.what}|future` && !x.resolved && !(!x.own && sameDate(x, 'Payment deadline') && ['researching', 'offer'].includes(stageOf(deal))) && (!x.when || x.when > dayOf(deal, new Date())) && <p className="caution small packet-row-note" role="status">{x.when ? 'Not yet: this date is after today.' : 'Not yet: the date on its other row is after today.'} {/^\s*(SID |(pay|paid)( the)? SID\b)/i.test(x.what) || (!x.own && sameDate(x, 'Payment deadline')) ? 'Mark it paid once you’ve paid it, with the day you paid.' : /received/i.test(x.what) ? 'Mark it handled once you have it, with the day you received it.' : 'Mark it handled once it’s recorded, with the day it was recorded.'}</p>}
              {(() => { const wait = earlyEnd.startsWith(`${x.what}|`) && earlyEnd !== `${x.what}|future` && !x.resolved ? (sameDate(x, 'Challenge window ends') || sameDate(x, 'Recovery-suit window ends') ? windowTickWait(deal, p, x) : redemptionMarkWait(deal, p)) : ''; return wait ? <p className="caution small packet-row-note" role="status">{wait === 'no-deed' ? 'Not yet: mark the deed recorded, with its date, first. This window’s end is worked out from it.' : (sameDate(x, 'Challenge window ends') || sameDate(x, 'Recovery-suit window ends')) ? `Not yet: this window runs until ${sameDate(x, 'Recovery-suit window ends') ? 'at least ' : ''}${prettyDay(wait)}. Mark it once that day has passed and your title company or attorney confirms no suit${sameDate(x, 'Recovery-suit window ends') ? ' or counterclaim' : ''} was filed.` : wait === 'no-sale' ? 'Not yet: enter the Sale day in Key dates first (press “Add the usual dates that are missing” if it has no row), so the redemption period can be worked out. Someone can redeem until it ends.' : `Not yet: someone can still redeem until the period ends (${prettyDay(wait)}). Mark it once that day has passed and you’ve confirmed in writing that no one redeemed${sameDate(x, DEED_AFTER_WAIT) ? ' and you have the deed' : ''}.`}</p> : null; })()}
              <button type="button" className="linkish" aria-label={`Remove ${x.what || 'date'}`} onClick={() => { if (sameEvent(x, 'Sale day') && stageOf(deal) !== 'researching' && !window.confirm('Remove the Sale day? Dates worked out from it (such as payment and SID deadlines) will stop showing until you add it again.')) return; update({ dates: p.dates.filter((_, j) => j !== i) }); }}>Remove</button>
              {x.own && (() => { /* (A reader's row named like one of the sale's dates: it stays their reminder unless they make it the sale's row.) */ const ev = usualExact(deal, x.what) || eventFor(deal, x.what); if (!ev) return null; /* (a Nevada tax sale's “SID …” reminder the reader keeps as their own, or one typed after the deed: no offer to make it the sale's row) */ if (deal.state === 'NV' && deal.kind === 'taxSale' && sameDate(ev, 'SID certificate payoff') && (x.notAs || ['closed', 'owned', 'passed'].includes(stageOf(deal)))) return null; /* (the sale's payment is done: a payment reminder is the reader's own, unless they tick it) */ if (sameDate(ev, 'Payment deadline') && x.resolved && (['closed', 'owned'].includes(stageOf(deal)) || paidIn(p, deal))) return null; if (sameDate(ev, 'Payment deadline') && !x.resolved && (['closed', 'owned'].includes(stageOf(deal)) || paidIn(p, deal))) return <p className="small muted packet-row-note" role="note">Your own reminder. {paidIn(p, deal) ? 'This sale’s payment is marked paid' : 'You’ve bought it, so the sale’s payment is done'}: if this reminder was for that payment, tick Handled on it; if it’s another bill (a contractor’s, say), keep it.</p>; /* (a Nevada SID lien's payment day is the law's: a reader's own payment date isn't offered as the sale's row) */ if (deal.state === 'NV' && deal.kind === 'lien' && sameDate(ev, 'Payment deadline') && !['closed', 'owned'].includes(stageOf(deal)) && !(/* (Washoe: a date up to the next open day after a weekend or holiday may be the Treasurer's; it can become the sale's row) */ !!x.when && !!nvLienDue(deal, p) && x.when > nvLienDue(deal, p) && x.when <= washoeOpenDay(deal, nvLienDue(deal, p)))) { const due = nvLienDue(deal, p); return <p className="small packet-row-note" role="note">Your own reminder. On a Nevada SID lien, payment is due before 10:00 a.m. Nevada time {due ? `on ${prettyDay(due)}` : 'the day after the sale (in Clark, the next day the Treasurer’s office is open)'} (NRS 271.560), unless the notice of sale sets other times*.{due && washoeOpenDay(deal, due) !== due ? ` ${prettyDay(due)} is a weekend day or Nevada holiday, when the Treasurer’s office is likely closed*, so this sale’s steps count from ${prettyDay(washoeOpenDay(deal, due))}. Ask the Washoe County Treasurer in writing when payment is due.` : ` This sale’s steps count from that day${x.when && due && x.when > due ? '; count on your later date only if the notice of sale, or the treasurer that held the sale in writing, sets it*' : ''}.`}</p>; } /* (an IRS sale's payment more than 1 month after the sale isn't offered as the sale's row: 26 U.S.C. 6335(e)) */ if (deal.kind === 'irs' && sameDate(ev, 'Payment deadline') && irsPastMonth(deal, p.dates.find((y) => sameDate(y, 'Sale day') && !!y.when)?.when ?? p.dates.find((y) => !!y.own && !!y.when && sameDate(eventFor(deal, y.what) || '-', 'Sale day'))?.when ?? '', x.when)) return <p className="small packet-row-note" role="note">Your own reminder. This date is more than 1 month after the sale. An IRS sale can defer part of the price for no more than 1 month (26 U.S.C. 6335(e)): check the date with the IRS sale officer named in the notice.</p>; /* (once it's bought, a reader's “Sale day” or “Closing” is about the resale: no note) */ if (['closed', 'owned'].includes(stageOf(deal)) && ![...RECORDED_ROWS, DEED_AFTER_WAIT, 'Challenge window ends', 'Recovery-suit window ends', 'Redemption period ends', 'SID certificate payoff'].some((n) => sameDate(ev, n)) && (!sameDate(ev, 'Sale day') || p.dates.some((y) => !y.own && sameDate(y, ev) && !!y.when))) return null; let tickNote = x.resolved ? ' Your Handled tick here doesn’t count for the sale’s steps.' : ''; /* (an SID payoff the sale's row already marks paid, same payee and day: nothing to do) */ /* (counted as the sale's paid payoff that names no payee (“Me”): say so, and offer its own row if it's a different payoff) */ const meRow = sameDate(ev, 'SID certificate payoff') && !!sidPayee(x) ? (() => { const sale = p.dates.filter((y) => !y.own && sameDate(y, 'SID certificate payoff')); return sale.length === 1 && !!sale[0].resolved && !sidPayee(sale[0]) && handledCopy(p, { ...x, resolved: false }) ? sale[0] : null; })() : null; if (!meRow && sameDate(ev, 'SID certificate payoff') && handledCopy(p, { ...x, resolved: false })) return null; if (meRow) tickNote = ''; /* (an SID payoff is never merged into another payee's row: only into the same payee's open row, or the site's blank one that names no payee) */ /* (a sale with split payment rows (deposit and balance): don't guess which one the reminder is) */ if (sameDate(ev, 'Payment deadline') && p.dates.filter((y) => !y.own && sameDate(y, ev)).length > 1) return <p className="small muted packet-row-note" role="note">Your own reminder. This sale has more than one payment row (such as a deposit and a balance): if your date is for one of them, change the date on that row, and keep each row’s own date.{tickNote}</p>; const site = sameDate(ev, 'SID certificate payoff') ? sidSiteFor(p, x) : p.dates.findIndex((y) => !y.own && sameDate(y, ev)); const s0 = site >= 0 ? p.dates[site] : null; if (s0 && s0.when && s0.when !== x.when && !(sameDate(ev, 'SID certificate payoff') && !sidPayee(s0) && !!sidPayee(x))) { if (sameDate(ev, 'SID certificate payoff') && !sidPayee(x) && sidPayee(s0)) return <p className="small muted packet-row-note" role="note">Your own reminder, with no payee. If it’s the payoff to {sidPayee(s0)}, this sale’s row for it says {prettyDay(s0.when)}{x.when && sidDeadline(p) && x.when > sidDeadline(p) ? `; your date is after the 20-day deadline (${prettyDay(sidDeadline(p))}), and a payoff after it voids the sale (NRS 361.595(6))` : x.when ? ': if yours is right, change the date on that row' : ''}. If it’s a different payoff, type who it’s paid to in “Who handles it”.{tickNote}</p>; return <p className="small muted packet-row-note" role="note">Your own reminder. This sale’s “{s0.what}” row says {prettyDay(s0.when)}{x.when && sameDate(ev, 'SID certificate payoff') && sidDeadline(p) && x.when > sidDeadline(p) ? `. Your date is after the 20-day deadline (${prettyDay(sidDeadline(p))}): a payoff after it voids the sale (NRS 361.595(6)).` : x.when ? ': if yours is right, change the date on that row.' : '.'}{tickNote}</p>; } if (s0 && s0.when === x.when) return null; /* (What the button does besides the move, in one bracket, on the button and in its spoken name: the reminder goes; and a Handled tick isn't carried to a payment, recording, window or redemption row, which the reader confirms on the sale's own row or step.) */ const tickGoes = !!x.resolved && !(s0 && s0.resolved) && [...RECORDED_ROWS, DEED_AFTER_WAIT, 'Challenge window ends', 'Recovery-suit window ends', 'Redemption period ends', 'Payment deadline'].some((n) => sameDate(ev, n)); const tailParts = [s0 ? 'this reminder is removed' : '', tickGoes ? (sameDate(ev, 'Payment deadline') ? 'its Handled tick is cleared: confirm you paid in Your next action' : 'its Handled tick is cleared: tick the sale’s row to confirm it') : ''].filter(Boolean); const tail = tailParts.length ? ` (${tailParts.join('; ')})` : ''; return <p className="small packet-row-note" role="note">{s0 ? `Your own reminder: this sale’s steps use its own “${ev.replace(/\s*\([^)]*\)$/, '')}” row.` : (sameDate(ev, 'SID certificate payoff') && p.dates.some((y) => !y.own && sameDate(y, ev)) ? (sidPayee(x) ? (meRow ? `Your own reminder. It’s counted as the payoff this sale’s row (which names no payee) marks paid${meRow.when ? ` on ${prettyDay(meRow.when)}` : ''}. If that was a different payoff, make this its own row so its deadline is tracked:` : `Your own reminder: each SID payoff needs its own row in this sale’s dates.${x.when && sidDeadline(p) && x.when > sidDeadline(p) ? ` Your date is after the 20-day deadline (${prettyDay(sidDeadline(p))}): if a city, town or county filed an SID affidavit for it, a payoff after the deadline voids the sale (NRS 361.595(6)).` : ''}`) : `Your own reminder, with no payee. If it’s one of this sale’s SID payoffs, type its date on the row that names that payee, then remove this reminder. If it’s a different payoff, type who it’s paid to in “Who handles it”, then press the button below.`) : `Your own reminder: this sale’s steps use ${/^[aeiou]/i.test(ev) ? 'an' : 'a'} “${ev.replace(/\s*\([^)]*\)$/, '')}” row, which this packet doesn’t have yet.`)}{tickNote} <button type="button" className="linkish" aria-label={`${x.what || 'This date'}: ${s0 ? 'move this date to' : 'make this'} the sale’s “${ev}” row${tail}`} onClick={(e) => { const at = s0 ? (site > i ? site - 1 : site) : i; const ul = e.currentTarget.closest('ul'); setTimeout(() => ul?.querySelectorAll<HTMLLIElement>(':scope > li')[at]?.querySelector<HTMLInputElement>('input[type="date"]')?.focus(), 0); update({ dates: s0 ? p.dates.flatMap((y, j) => (j === i ? [] : j === site ? [{ ...y, when: x.when || y.when, who: sameDate(ev, 'SID certificate payoff') && !sidPayee(y) && sidPayee(x) ? sidPayee(x) : y.who || x.who, ...(x.resolved && ![...RECORDED_ROWS, DEED_AFTER_WAIT, 'Challenge window ends', 'Recovery-suit window ends', 'Redemption period ends'].some((n) => sameDate(ev, n)) && !(sameDate(ev, 'SID certificate payoff') && !!x.when && x.when > dayOf(deal, new Date())) && !sameDate(ev, 'Payment deadline') ? { resolved: true } : {}) }] : [y])) : p.dates.map((y, j) => { if (j !== i) return y; const { own: _o, as: _a, asAuto: _b, notAs: _c, ...rest } = y; return { ...rest, what: sameDate(y.what, ev) ? y.what : ev, ...(sameDate(ev, 'SID certificate payoff') && sidPayee(y) && sidPayee(y) !== (y.who ?? '').trim() ? { who: sidPayee(y) } : {}), ...(y.resolved && ([...RECORDED_ROWS, DEED_AFTER_WAIT, 'Challenge window ends', 'Recovery-suit window ends', 'Redemption period ends', 'Payment deadline'].some((n) => sameDate(ev, n))) ? { resolved: false } : {}) }; }) }); }}>{s0 ? `Move this date to the sale’s ${ev.replace(/\s*\([^)]*\)$/, '')} row` : `Make this the sale’s ${ev.replace(/\s*\([^)]*\)$/, '')} row`}{tail}</button></p>; })()}
              {(() => { const evOf = (y: PacketData['dates'][number]) => (y.own ? '' : usualExact(deal, y.what)); const ev = evOf(x); return ev && !sameDate(ev, 'SID certificate payoff') && x.when && p.dates.some((y, j) => j !== i && !!y.when && y.when !== x.when && evOf(y) === ev) ? <p className="caution small packet-row-note" role="note">Two rows are this sale’s “{ev}”, with different dates. Remove the wrong one: the site counts from only one of them.</p> : null; })()}
              {sameEvent(x, 'Sale day') && !!x.when && (() => { const odd = saleDayOdd(deal, p); return odd ? <p className="caution small packet-row-note" role="note">{odd} {certificateFirst(deal) ? 'The redemption period is counted from the Sale day.' : deal.state === 'NV' && deal.kind === 'trustee' ? 'The 90-day limit for a challenge by someone who wasn’t properly notified is counted from the Sale day.' : deal.state === 'NV' && deal.kind === 'taxSale' && !p.dates.some((y) => sameDate(y, 'Treasurer confirmed no SID affidavit')) ? (p.dates.some((y) => sameDate(y, 'SID certificate payoff') && !!y.when) ? 'The 20-day SID payoff deadline is counted from the Sale day.' : 'If an SID affidavit was filed, the 20-day SID payoff deadline is counted from the Sale day.') : ''}</p> : null; })()}
              {sameEvent(x, 'Closing') && !!x.when && (() => { const acc = p.dates.find((y) => (!y.own && /^(Offer accepted|Acceptance|Contract signed)/i.test(y.what)) && y.when)?.when; return acc && x.when < acc ? <p className="caution small packet-row-note" role="note">This closing date is before the contract date ({prettyDay(acc)}): check both dates.</p> : null; })()}
              {deal.state === 'NV' && deal.kind === 'taxSale' && !!x.own && !x.notAs && !!x.resolved && /^\s*(SID (certificate )?pay(off|ment)|(pay|paid)( the)? SID)\b/i.test(x.what) && !handledCopy(p, { ...x, resolved: false }) && !!x.when && !!sidDeadline(p) && x.when > sidDeadline(p) && x.when <= dayOf(deal, new Date()) && <p className="caution small packet-row-note" role="note">You marked this paid on {prettyDay(x.when)}, after the 20-day deadline ({prettyDay(sidDeadline(p))}). If that’s when the payoff was made, the sale may be void (NRS 361.595(6)): ask the Treasurer in writing whether it stands*.</p>}
              {deal.state === 'NV' && deal.kind === 'taxSale' && (sameDate(x, 'SID certificate payoff') || (!!x.own && !x.notAs && /^\s*(SID (certificate )?pay(off|ment)|(pay|paid)( the)? SID)\b/i.test(x.what))) && !!sidRowClosedNote(deal, p, x) && <p className="caution small packet-row-note" role="note">{sidRowClosedNote(deal, p, x)}</p>}
              {/* (a row made from the reader's own SID-named date: their words are in its name, and they can take it back) */ deal.state === 'NV' && deal.kind === 'taxSale' && !x.own && SID_NOTE.test(x.what) && <p className="small muted packet-row-note" role="note">You typed this one. It’s tracked as one of this sale’s SID payoffs{sidPayee(x) ? `, paid to ${sidPayee(x)}` : ': type who it’s paid to in “Who handles it”'}.{/* (no Sale day on file: the 20 days can't be counted yet) */ sidDeadline(p) ? '' : ' Enter the Sale day so its 20-day deadline can be worked out.'} <button type="button" className="linkish" aria-label={`${x.what}: it’s my own reminder, not one of this sale’s SID payoffs`} onClick={() => { setSidMoved([]); /* (the sale keeps its SID question: with no other SID row left, the blank one comes back) */ const rest = p.dates.filter((y, j) => j !== i && !y.own && sameDate(y, 'SID certificate payoff')); update({ dates: p.dates.flatMap((y, j) => (j === i ? [...(rest.length || /* (the SID question already has its answer on file: no blank question row beside it) */ p.dates.some((z) => sameDate(z, NO_SID_ROW) || sameDate(z, SID_STANDS_ROW) || sameDate(z, SID_VOID_ROW)) ? [] : [{ when: '', what: suggestedDates(deal).find((n) => sameDate(n, 'SID certificate payoff')) ?? 'SID certificate payoff', who: '' }]), sidUntidy(y)] : [y])) }); }}>It’s my own reminder, not one of this sale’s SID payoffs</button></p>}
              {/* (two of the sale's SID rows that may be one payoff: say so plainly, and let the reader decide; each row is tracked as its own payment) */ deal.state === 'NV' && deal.kind === 'taxSale' && !x.own && !x.resolved && (!!x.when || !!sidPayee(x)) && sameDate(x, 'SID certificate payoff') && (() => { const others = p.dates.filter((y, j) => j !== i && !y.own && !y.resolved && !!y.when && sameDate(y, 'SID certificate payoff')); const paidRows = p.dates.filter((y, j) => j !== i && !y.own && !!y.resolved && sameDate(y, 'SID certificate payoff')); const paidTwin = sidPayee(x) ? paidRows.find((y) => sidSamePayee(x, y) || !sidPayee(y)) : paidRows[0]; if (paidTwin && !(sidPayee(x) && others.some((y) => sidSamePayee(x, y)))) return <p className="small packet-row-note" role="note">Another row here marks an SID payoff{sidPayee(paidTwin) ? ` to ${sidPayee(paidTwin)}` : ''} paid{paidTwin.when ? ` (${prettyDay(paidTwin.when)})` : ''}. If this row is that same payoff, remove this row. If it’s a separate payoff, keep it{sidPayee(x) ? '' : ' and type who it’s paid to in “Who handles it”'}.</p>; if (!others.length) return null; if (!sidPayee(x)) return <p className="small packet-row-note" role="note">This payoff row names no payee, and this sale has another SID payoff row. If they’re the same payoff, remove one of them. If this is a separate payoff, type who it’s paid to in “Who handles it”.</p>; const twin = others.find((y) => sidSamePayee(x, y)); return twin ? <p className="small packet-row-note" role="note">Two rows here name {sidPayee(x)}{x.when && twin.when ? ` (${prettyDay(x.when)} and ${prettyDay(twin.when)})` : ''}. If they’re the same payoff, remove one of them: each row is tracked as its own payment.</p> : null; })()}
              {/* (an open SID payoff dated on a closed deadline day: the last open day before it) */ deal.state === 'NV' && deal.kind === 'taxSale' && sameDate(x, 'SID certificate payoff') && !x.resolved && !!x.when && x.when === sidDeadline(p) && !!sidClosedNote(deal, p, new Date(), sidPayee(x)) && <p className="caution small packet-row-note" role="note">{sidClosedNote(deal, p, new Date(), sidPayee(x)).trim()}</p>}
              {deal.state === 'NV' && deal.kind === 'taxSale' && sameDate(x, 'SID certificate payoff') && !!x.when && !!sidDeadline(p) && x.when > sidDeadline(p) && <p className="caution small packet-row-note" role="note">{sidState(deal) === 'void' ? (voidByLaw(p) ? 'Not paid within 20 days: the sale is void.' : 'Paid after the deadline: the sale is void.') : /* (paid late, and the Treasurer's written answer is on file: say that, not the warning it settled) */ x.resolved && p.dates.some((y) => sameDate(y, SID_STANDS_ROW)) ? (() => { const st = p.dates.find((y) => sameDate(y, SID_STANDS_ROW)); return <>Paid after {prettyDay(sidDeadline(p))}, the 20-day deadline; you recorded{st?.when ? ` on ${prettyDay(st.when)}` : ''} that the Treasurer confirmed in writing that the sale stands.</>; })() : <>{sidState(deal) === 'late' ? <>Paid after {prettyDay(sidDeadline(p))}, the 20-day deadline. Under NRS 361.595(6) the sale may be void*: ask the Treasurer in writing whether it stands.{/* (a payoff already marked paid gets the statute, not the pay-today clause) */ sidNextDayLaw(p).replace(/ If you haven’t paid yet.*$/, '')}</> : <>This is after {prettyDay(sidDeadline(p))}, 20 days after the sale. If it {sidDeadline(p) < new Date().toLocaleDateString('en-CA') ? 'wasn’t' : 'isn’t'} paid by then, the sale is void (NRS 361.595(6)).{x.resolved ? sidNextDayLaw(p).replace(/ If you haven’t paid yet.*$/, '') : sidNextDayLaw(p)}</>}{/* (the NRS 10.165 sentence already ends on asking the Treasurer) */ sidNextDayLaw(p) ? '' : ' Check the date with the Treasurer.'}</>}</p>}
            </li>
          ))}
        </ul>
        <div className="row">
          {p.dates.length === 0 && !finalDeal && !boughtNoDates && <button type="button" className={wayOf(deal) === 'offer' && ['researching', 'offer'].includes(stageOf(deal)) ? 'btn btn-secondary' : 'btn'} onClick={() => { update({ dates: suggestedDates(deal).map((what) => ({ when: '', what, who: '' })) }); setTimeout(() => document.querySelector<HTMLInputElement>('#dates input, [data-section="dates"] input, .packet-dates input')?.focus(), 0); }}>{wayOf(deal) === 'offer' && ['researching', 'offer'].includes(stageOf(deal)) ? 'Add the contract’s usual dates now (they can stay blank)' : 'Start with the usual dates for this sale'}</button>}
          {(() => {
            // (missingUsual:) usual dates removed (or added since the packet was started): add back only those, at the end.
            const missing = missingUsual;
            return missing.length && !finalDeal ? <button type="button" className="btn btn-secondary" onClick={() => {
              // Each one after the nearest usual date before it that's still there (the list reads as a timeline).
              const usual = suggestedDates(deal);
              const rows = [...p.dates];
              let first = -1;
              for (const what of missing) {
                const before = usual.slice(0, usual.indexOf(what)).reverse().map((w) => rows.findIndex((x) => sameDate(x, w))).find((k) => k >= 0);
                const at = before === undefined ? 0 : before + 1;
                rows.splice(at, 0, { when: '', what, who: '' });
                if (first < 0 || at <= first) first = at;
              }
              update({ dates: rows });
              setTimeout(() => document.querySelectorAll<HTMLInputElement>('.packet-dates input[type="date"]')[first]?.focus(), 0);
            }}>Add the usual dates that are missing ({missing.length})</button> : null;
          })()}
          <button type="button" className="btn btn-secondary" disabled={p.dates.length >= MAX_DATES} onClick={() => { setEditDates(true); const at = p.dates.length; update({ dates: [...p.dates, { when: '', what: '', who: '', own: true }] }); setTimeout(() => document.querySelector<HTMLElement>(`[aria-label="Name of date ${at + 1}"]`)?.focus(), 0); }}>Add a date</button>
          {p.dates.length >= MAX_DATES && <span className="muted small">{MAX_DATES} dates is the most a packet keeps: remove one you don’t need.</span>}
        </div>
        </>); return finalDeal && p.dates.length ? <details open={editDates} onToggle={(e) => setEditDates(e.currentTarget.open)}><summary>Edit these dates</summary>{rows}</details> : rows; })()}
        {p.dates.length > 0 && !finalDeal && !(wayOf(deal) === 'offer' && ['researching', 'offer'].includes(stageOf(deal))) && sidState(deal) !== 'void' && <>
        <label className="check packet-reviewed"><input type="checkbox" checked={p.calendarReviewedFor === stageOf(deal)} disabled={p.calendarReviewedFor !== stageOf(deal) && (!calendarReady(forCalendar(deal, p, stageOf(deal)), stageOf(deal)) || !!sec('dates').hold)} onChange={(e) => update({ calendarReviewedFor: e.target.checked ? stageOf(deal) : undefined })} /> <strong>I checked every deadline for this stage against the {wayOf(deal) === 'offer' ? 'signed contract' : 'official notice'}, including who acts and how notice must be delivered.</strong></label>
        <p className="muted small">{stageOf(deal) !== 'passed' && !(wayOf(deal) === 'offer' && ['closed', 'owned'].includes(stageOf(deal))) && !calendarReady(forCalendar(deal, p, stageOf(deal)), stageOf(deal)) && <span>{p.dates.length === 0 ? (wayOf(deal) === 'offer' && ['researching', 'offer'].includes(stageOf(deal)) ? 'Nothing needs a date until your offer is accepted. ' : 'Add this sale’s dates first: use “Start with the usual dates for this sale” above. ') : `${(() => { const miss = calendarRows(forCalendar(deal, p, stageOf(deal)), stageOf(deal)).filter((x) => !dateRowComplete(x)); /* (a date the steps need that this packet has no row for, such as a contract's Closing: say it's missing, not that its date is blank) */ const absent = miss.filter((x) => !!x.what.trim() && !p.dates.some((y) => y.what === x.what)).map((x) => x.what); const noDate = miss.filter((x) => (!x.when || !x.what.trim()) && !absent.includes(x.what)).map((x) => x.what || 'an unnamed date'); const noWho = miss.filter((x) => x.when && x.what.trim()).map((x) => x.what); return [absent.length ? `Not in this packet yet: ${absent.join('; ')}${missingUsual.some((w) => absent.some((a) => sameDate(w, a))) ? ' (press “Add the usual dates that are missing”)' : ''}.` : '', noDate.length ? `No date yet: ${noDate.join('; ')}.` : '', noWho.length ? `Who handles it is still blank for: ${noWho.join('; ')}.` : ''].filter(Boolean).join(' '); })()} `}{wayOf(deal) === 'offer' && ['researching', 'offer'].includes(stageOf(deal)) && p.dates.length === 0 ? null : <>Fill in the date, task and who handles it for every entry first; a date marked “(if …)” {['researching', 'offer'].includes(stageOf(deal)) ? (wayOf(deal) === 'offer' ? 'and the contract’s dates (until your offer is accepted)' : 'and the dates after the sale') : 'and one that counts from a later event'} can stay blank for now.</>}</span>}</p>
        </>}
        {p.dates.length > 0 && !finalDeal && <p className="muted small">Past dates stay open until you mark them handled. Confirm completion or an agreed resolution with your team, and remove entries that do not apply. Ask your {wayOf(deal) === 'offer' ? 'agent' : 'title company'} or attorney to confirm the calendar.{!(wayOf(deal) === 'offer' && ['researching', 'offer'].includes(stageOf(deal))) && sidState(deal) !== 'void' ? ' Adding or changing a date requires another review.' : ''}</p>}
        {!((passedOn || boughtNoDates) && p.dates.length === 0) && <Lines k="dates" />}
        {guideRows.length > 0 && !finalDeal && !boughtNoDates && (
          <>
            <details><summary>What the less familiar {deal.state === 'TX' ? (['listing', 'reo', 'short'].includes(deal.kind) ? 'Texas contract ' : 'Texas ') : ''}dates mean</summary>
            <div className="table-wrap">
              <table className="lesson-table doc-guide-table packet-date-guide">
                <thead>
                  <tr><th scope="col">Date</th><th scope="col">When, or how it’s counted</th><th scope="col">Who acts</th><th scope="col">What to do</th><th scope="col">If it’s missed</th></tr>
                </thead>
                <tbody>
                  {guideRows.map((g) => (
                    <tr key={g.what}>
                      <th scope="row">{g.what}{g.why && <span className="packet-date-why small muted">Why: {g.why}</span>}</th>
                      <td data-label="When">{g.when}</td>
                      <td data-label="Who acts">{g.who}</td>
                      <td data-label="What to do">{g.todo}</td>
                      <td data-label="If it’s missed">{g.missed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div></details>
          </>
        )}
      </section>

      <section className="deal-setup packet-section" aria-labelledby="packet-cash">
        {Head({ k: 'cash' })}
        <label className="field">
          <span>{deal.kind === 'listing' || deal.kind === 'reo' || deal.kind === 'short' ? 'Earnest money deposit' : (deal.kind === 'lien' ? (paidAtWin(deal) || ['closed', 'owned'].includes(stageOf(deal)) ? 'Certificate payment you made' : 'Certificate payment, due by the Treasurer’s deadline') : sealedBid(deal) && (['contract', 'closed', 'owned'].includes(stageOf(deal)) || (stageOf(deal) === 'passed' && paidAtWin(deal))) ? 'Full payment you sent with your sealed bid' : sealedBid(deal) && stageOf(deal) === 'passed' ? 'Full payment you planned to send with a sealed bid' : sealedBid(deal) ? 'Full payment, enclosed with your sealed bid (due by the notice’s deadline, usually 4 p.m. the day before the sale; the office is open Monday to Thursday except holidays, so if it’s closed that day the deadline may be earlier*)' : ['contract', 'closed', 'owned'].includes(stageOf(deal)) ? 'Bidder deposit you paid, if the sale required one' : 'Bidder deposit, if the sale requires one')}</span>
          <NumInput blank value={p.earnest} onValue={(n) => update({ earnest: n ?? 0 })} />
        </label>
        {(deal.kind === 'listing' || deal.kind === 'reo' || deal.kind === 'short') && <details><summary>{deal.state === 'TX' ? 'Separate fees and confirmed deposit credits' : 'Confirmed deposit credits'}</summary>
          {deal.state === 'TX' ? <p className="muted small">If your saved amount combined earnest money and an option fee, split them here. Enter only credits your title or escrow professional has confirmed. Include any uncredited fee once in your calculator’s acquisition costs; this field does not add it automatically.</p> : <p className="muted small">Enter only credits your title or escrow professional has confirmed toward closing.</p>}
          {deal.state === 'TX' && <label className="field"><span>Option fee, if applicable</span><NumInput blank max={1e9} value={p.optionFee} onValue={(n) => update({ optionFee: n ?? 0 })} /></label>}
          <label className="field"><span>{deal.state === 'TX' ? 'Confirmed deposit/fee credits toward closing' : 'Confirmed deposit credits toward closing'}</span><NumInput blank max={1e9} value={p.depositCredit} onValue={(n) => update({ depositCredit: n ?? 0 })} /></label>
          <p className="muted small"><a href="https://www.consumerfinance.gov/owning-a-home/closing-disclosure/" target="_blank" rel="noopener noreferrer">CFPB: understand cash to close ↗</a>. This consumer-mortgage example may use different documents from your purchase{liveIn(deal) ? '' : ' of an investment property'}.</p>
        </details>}
        <Lines k="cash" />
      </section>

      <section className="deal-setup packet-section" aria-labelledby="packet-numbers">
        {Head({ k: 'numbers' })}
        <Lines k="numbers" />
      </section>

      <section className="deal-setup packet-section" aria-labelledby="packet-evidence">
        {Head({ k: 'evidence' })}
        <Lines k="evidence" />
        <EvidenceLog dealId={key} name={deal.name} kind={deal.kind} initiallyOpen={section === 'evidence'} record={pastSale ? beforeWhat(deal) : undefined} />
      </section>

      <section className="deal-setup packet-section" aria-labelledby="packet-pros">
        {Head({ k: 'pros' })}
        <p className="muted">One question per professional that this deal raises, and their answer with the date. Their written answers are the evidence; this page only records them.</p>
        <ul className="packet-qa">
          {p.qa.map((x, i) => (
            <li key={i}>
              <label className="packet-f"><span aria-hidden="true">Professional</span><select aria-label="Professional" value={x.role} onChange={(e) => update({ qa: p.qa.map((y, j) => (j === i ? { ...y, role: e.target.value } : y)) })}>
                {TEAM_ROLES.map((r) => <option key={r} value={r}>{roleTitleFor(deal, r)}</option>)}
                <option value="other">Other</option>
              </select></label>
              <label className="packet-f"><span aria-hidden="true">Your question</span><textarea aria-label="Your question" rows={2} maxLength={500} placeholder="Your question" value={x.q} onChange={(e) => update({ qa: p.qa.map((y, j) => (j === i ? { ...y, q: e.target.value } : y)) })} /></label>
              <label className="packet-f"><span aria-hidden="true">Their answer</span><textarea aria-label="Their answer" rows={2} maxLength={1000} placeholder="Their answer" value={x.a} onChange={(e) => update({ qa: p.qa.map((y, j) => (j === i ? { ...y, a: e.target.value } : y)) })} /></label>
              <label className="packet-f"><span aria-hidden="true">Answered on</span><input type="date" aria-label="Date answered" value={x.on} onChange={(e) => update({ qa: p.qa.map((y, j) => (j === i ? { ...y, on: e.target.value } : y)) })} /></label>
              <button type="button" className="linkish" aria-label="Remove this question" onClick={() => update({ qa: p.qa.filter((_, j) => j !== i) })}>Remove</button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-secondary" onClick={() => { const team = teamRolesFor(deal); update({ qa: [...p.qa, { role: team.length ? team[p.qa.length % team.length] : TEAM_ROLES[p.qa.length % TEAM_ROLES.length], q: '', a: '', on: '' }] }); setTimeout(() => [...document.querySelectorAll<HTMLElement>('textarea[aria-label="Your question"]')].pop()?.focus(), 0); }}>Add a question</button>
        {p.qa.length === 0 ? <OwlNote>{sec('pros').lines[0]}</OwlNote> : <Lines k="pros" />}
      </section>

      <section className="deal-setup packet-section" aria-labelledby="packet-decision">
        {Head({ k: 'decision' })}
        <DecisionGate dealId={key} record={pastSale || stageOf(deal) === 'passed'} passed={passedOn} before={beforeWhat(deal)} movedNow={passedNow === deal.id && passedOn} onPass={stageOf(deal) === 'passed' ? undefined : () => { setDealStage(deal.id, 'passed'); setPassedNow(deal.id); focusNext(); }} />
        {passedOn ? <p className="muted">You passed on this property: nothing needs deciding here now.</p> : pastSale ? <p className="muted">{loadLog(key).gate ? `This records the choice you made before ${beforeWhat(deal)}: nothing needs deciding here now.` : `No decision was recorded before ${beforeWhat(deal)}. Nothing needs deciding here now; add your reasons below if you’d like them on file.`}</p> : <p className="muted">Write down why, and anything that must be true before you sign or bid. The same choice shows at the end of the evidence log.</p>}
        {(() => { const boxes = (<>
        <label className="field wide">
          <span>Why</span>
          <textarea rows={2} maxLength={1000} value={p.decisionWhy} onChange={(e) => update({ decisionWhy: e.target.value })} />
        </label>
        <label className="field wide">
          <span>{pastSale || stageOf(deal) === 'passed' ? 'Conditions you had (optional)' : 'Still to resolve before you commit'}</span>
          <textarea rows={2} maxLength={1000} value={p.conditions} onChange={(e) => update({ conditions: e.target.value })} placeholder="e.g. Title company confirms the 2023 lien will be released; insurance quote under $1,500." />
        </label>
        </>); return pastSale || stageOf(deal) === 'passed' ? <details open={p.decisionWhy || p.conditions ? true : undefined}><summary>{passedOn ? (p.decisionWhy || p.conditions ? 'Why you passed' : 'Add why you passed (optional)') : 'Add to the record'}</summary>{boxes}</details> : boxes; })()}
        {!(pastSale || stageOf(deal) === 'passed') && <Lines k="decision" />}
      </section>
      <section className="deal-setup packet-section" aria-labelledby="packet-owned">
        <h2 id="packet-owned">After you buy: actual results</h2>
        {/* A lien certificate earns interest, not rent: no monthly rent tracker. */}
        {deal.kind === 'lien' ? <p>{finishedDeal(deal) ? 'Paid off: keep the Treasurer’s payoff receipt with the certificate record for your taxes.' : redeemingNow(deal) ? 'Paid off: collect the Treasurer’s payoff and keep the receipt with the certificate record.' : 'Holding the certificate? Keep the Treasurer’s certificate record (the city or county that sold it), any later taxes you pay to protect it with the written notice of them you gave the Treasurer (without it they aren’t repaid, NRS 271.595(1)), and the payoff when the owner redeems, with your notes and the Treasurer’s receipts.'}</p> : ['closed', 'owned'].includes(stageOf(deal)) && beforeDeed(deal) ? <p className="caution" role="note">You hold a certificate of sale, not the deed yet{beforeDeed(deal) !== 'unknown' ? ` (the redemption period ends ${prettyDay(beforeDeed(deal))})` : ''}. Keep receipts for what you pay while you wait; Key dates say what a redemption repays. {rentWaitsForDeed(deal) ? 'The rent record starts here once you have the deed: its first month is the first full month after the deed’s date in Key dates. The wait before the deed is holding time, not missed rent.' : 'Tracking costs and a sale start here once you have the deed.'}</p> : <OwnedTracker deal={deal} />}
      </section>
      <AdSpot spot="dealPacket" allow={analyzeAllowsAds(deal.kind)} />
      <p className="muted">This packet is not included in account saves. Download it to keep a copy; guest packets also stay in this browser. This packet records your own review; it doesn’t clear title or certify a deal.</p>
    </main>
  );
}
