import { useSiteFeatures } from '../lib/siteFeatures';
import { roadmapNextStep, stepContext } from '../lib/planNext';
import { AreaLine } from './AreaPicker';
import NumInput from './NumInput';
import { syncRoadmapCredits } from '../lib/journey';
import { useAccount } from '../lib/account';
import { workStorage as localStorage } from '../lib/workStorage';
import { useEffect, useId, useRef, useState } from 'react';
import { useLastActivity } from '../lib/journey';
import PageHero from './PageHero';
import { STATES, countyName, stateByCode } from '../lib/regions';
import { dropStateLead, forStateText, getMyState, nameYourState, useMyState } from '../lib/myState';
import { fmtMoney } from '../lib/status';
import { getMyArea, useMyArea } from '../lib/myArea';
import { countyTaxLine, countyTaxRate, stateMedianTaxRate } from '../lib/stateCosts';
import { cleanAssumptions, cleanBuyBox, dealBreakersFor, EMPTY_BUY_BOX, EXAMPLE_BUY_BOX, PROPERTY_TYPE_OPTIONS, ROADMAP_PATHS, ROADMAP_PHASES, ROADMAP_PHASE_HELP, roadmapFor, LIEN_STRATEGY, STEP_STATUS_LABEL, STRATEGY_OPTIONS, TOOLKIT, WORKSHEETS, worksheetText, type BuyBox, type RoadmapPath, type RoadmapStep, type StepStatus } from '../lib/toolkit';
import { downloadText, fileName } from '../lib/download';
import { cleanLog, logText } from '../lib/evidence';
import { makeBackup, readBackup, restoreBackup } from '../lib/progressBackup';
import { loadDeals as loadAnalyzed } from '../lib/analyze';
import { docGuide, DOC_GUIDES } from '../lib/docGuides';
import NarrowDown from './NarrowDown';
import { toolkitConfig } from '../lib/narrow';
import DocGuideView from './DocGuideView';
import { EvidenceArea } from './EvidenceLog';
import { cleanDealSteps, DEAL_KEY, DEAL_STEPS_KEY, type DealSteps } from '../lib/roadmapDeals';
import { cleanStatus, creditStep, dealScoped, focusDealId, NO_DEAL, pathForDeal, planPath, practiceDoneElsewhere, PRACTICE_NAME, PROGRESS_EVENT, progressChanged, ROADMAP_KEY, ROADMAP_PATH_KEY, roadmapDone, roadmapPath, roadmapProgress, STATUS_KEY, pastStage, adoptLinkedDeal } from '../lib/roadmapState';
import type { Deal } from '../lib/analyze';
import { ASTERISK_NOTE } from '../lib/disclaimers';
import AnnouncedResults from './AnnouncedResults';
import { settleAllSteps, unsettleStep, stageLabel, stageOf, stageOfStep, STAGE_STEPS, DEAL_STAGES, finishedDeal, withoutAlso, stepHead } from '../lib/dealStage';
import PlanNext from './PlanNext';
import { planNow, practiceLienDeal, practiceState } from '../lib/planNext';
import { focusStepButton, stepLinkHref } from './stepFocus';
import { CORE_TEAM } from '../lib/proGuide';
import { COMMERCIAL_OFFER_ROLES, teamRolesFor } from '../lib/dealPacket';
import { cashForPrice, cleanGoal, investorProfile, cleanTeamList, GOAL_KEY, PLAN_EVENT, PRICE_DEFAULTS, priceForCash, TEAM_LIST_KEY, TEAM_ROLES, type PriceAssumptions, type TeamList, type TeamMember } from '../lib/myPlan';
import { currentProgress } from '../lib/journey';
import { DECIDE_KEY, QUESTIONS, rank, type Answers } from '../lib/decide';
import { loadCase } from '../practice/caseProgress';
import { caseFor, tasksFor } from '../practice/rentalCase';
import { proGuideByKey } from '../lib/proGuide';
import { PRO_SCRIPTS } from '../lib/proScripts';

const BUYBOX_KEY = 'deedowl.buybox.v1';

function read<T>(key: string, fallback: T, clean: (v: unknown) => T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? clean(JSON.parse(raw)) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode: not kept */
  }
}
// Where the roadmap's progress is kept, and how it's counted, lives in roadmapState.ts (the home page and My plan's
// next step count the same way). Re-exported for the pages that used to read it from here.
export { roadmapDone, roadmapPath, roadmapProgress };

/** Fired when the cash, buy box or team changes, so the roadmap can offer to mark their steps done. */
const PLAN_CHANGED = 'deedowl:plan-changed';
/** Paying cash at the price (no loan): My plan's route at an auction or lien sale, an auction strategy in the buy box, or
 *  Decide's "Cash only". The buy box, the cash worksheet and Download my plan all use this. */
function paysCash(strategy = read(BUYBOX_KEY, EMPTY_BUY_BOX, cleanBuyBox).strategy): { auction: boolean; cash: boolean } {
  const route = planPath();
  const auction = route === 'auction' || strategy === 'Tax and foreclosure auctions';
  return { auction, cash: auction || route === 'certificate' || investorProfile().loan === 'cash' };
}
const planChanged = () => window.dispatchEvent(new CustomEvent(PLAN_CHANGED));

/** The investable cash from the worksheet, or 0. */
const investableCash = () => {
  const c = read(CASH_KEY, cleanCash(null), cleanCash);
  return Math.max(0, c.savings - c.spending * c.months - c.promised - c.debt);
};

/** What you've already made that a step asks for, so you can mark it done (a step is never ticked for you). */
function stepEvidence(id: string): string | null {
  if (id === 'goal') return read(GOAL_KEY, '', cleanGoal).trim() ? 'You’ve written your goal.' : null;
  if (id === 'money') return investableCash() > 0 ? `Your cash worksheet shows ${fmtMoney(investableCash())} of investable cash.` : null;
  if (id === 'buybox') {
    const b = read(BUYBOX_KEY, EMPTY_BUY_BOX, cleanBuyBox);
    return b.area && b.types.length && b.priceMax && b.dealBreakers.filter((t) => dealBreakersFor(b.strategy, b.state || getMyState() || '').includes(t)).length >= 3 ? 'Your buy box has an area, property types, a price limit and at least three deal breakers.' : null;
  }
  if (id === 'c-buybox') {
    const b = read(BUYBOX_KEY, EMPTY_BUY_BOX, cleanBuyBox);
    return b.strategy === LIEN_STRATEGY && b.cashMax > 0 && b.priceMax > 0 ? 'Your buy box shows Lien certificates, the cash you’ll tie up and the most for one certificate.' : null;
  }
  if (id === 'practice') {
    const c = caseFor(getMyState());
    const p = loadCase(c.state);
    const finished = c.stages.every((st) => tasksFor(st, p.answers).every((t) => p.done.includes(`${st.key}/${t.id}`)));
    return finished || p.walked ? 'You finished the practice purchase and have its deal packet.' : null;
  }
  if (id === 'team') {
    const t = read(TEAM_LIST_KEY, {}, cleanTeamList);
    const named = Object.values(t).filter((m) => m && m.name.trim());
    return named.length >= 3 ? `Your team list has ${named.length} people${named.every((m) => m!.licenseChecked) ? ', each one checked' : ''}.` : null;
  }
  return null;
}

/** The goal shows in "Your next step" and again in its phase: both copies stay in step. */
function GoalField({ markedDone = false }: { markedDone?: boolean }) {
  const noteId = useId();
  const [g, setG] = useState(() => read(GOAL_KEY, '', cleanGoal));
  // A first draft from the answers given in Decide (goal, budget, time), to edit rather than retype.
  const fromDecide = (() => {
    const a = read<{ answers?: Answers } | null>(DECIDE_KEY, null, (v) => (v && typeof v === 'object' ? (v as { answers?: Answers }) : null))?.answers ?? {};
    const text = (k: string) => QUESTIONS.find((q) => q.key === k)?.options.find((o) => o.value === a[k as keyof Answers])?.text;
    const goal = text('goal');
    if (!goal || a.goal === 'learn') return '';
    return [goal, text('cash') && `with ${text('cash')!.replace(/^[A-Z]/, (c) => c.toLowerCase())} to put in`, text('time')?.toLowerCase()].filter(Boolean).join(', ') + '.';
  })();
  useEffect(() => {
    const on = () => setG(read(GOAL_KEY, '', cleanGoal));
    window.addEventListener(PLAN_EVENT, on);
    return () => window.removeEventListener(PLAN_EVENT, on);
  }, []);
  const change = (v: string) => {
    setG(v);
    write(GOAL_KEY, v);
    window.dispatchEvent(new CustomEvent(PLAN_EVENT));
  };
  // A written goal ticks "Write your goal" (a full sentence, so a stray letter doesn't).
  const settle = (v: string) => { if (v.trim().length >= 12) { creditStep('goal'); progressChanged(); } };
  // Leaving the box by pressing a button (the step's own "Done"): tick it after that click, not before it. Ticking on
  // the press would move the card on, and the click would land on the next step's "Done".
  const settleAfterPress = (v: string) => {
    if (!pressing) { settle(v); return; }
    // However long the press lasts: tick after its click, or shortly after it's released without one (dragged away).
    let done = false;
    const run = () => {
      if (done) return;
      done = true;
      window.removeEventListener('click', run, true);
      window.removeEventListener('pointerup', released, true);
      window.removeEventListener('pointercancel', released, true);
      setTimeout(() => settle(v), 0);
    };
    const released = () => setTimeout(run, 400);
    window.addEventListener('click', run, true);
    window.addEventListener('pointerup', released, true);
    window.addEventListener('pointercancel', released, true);
  };
  return (
    <>
    <label className="field roadmap-goal">
      <span>Your goal, in one sentence</span>
      <textarea rows={2} maxLength={400} value={g} aria-describedby={markedDone && !g.trim() ? noteId : undefined} onChange={(e) => change(e.target.value)} onBlur={(e) => {
        // Moving on within this step (Tab to its "Done" or its status buttons): those buttons decide, so the step
        // doesn't move away from under the keyboard. Leaving the step straight from the box ticks it as before.
        const here = e.currentTarget.closest('.roadmap-next, .roadmap-step');
        if (here && e.relatedTarget instanceof Node && here.contains(e.relatedTarget)) return;
        settleAfterPress(e.target.value);
      }} placeholder="e.g. A rental I’ll hold 10 years, where the rent covers the costs. About 6 hours a week." />
      {!g.trim() && fromDecide && <button type="button" className="linkish" onClick={() => { change(fromDecide); settle(fromDecide); }}>Start from my Decide answers: “{fromDecide}”</button>}
    </label>
    {/* Marked done without a sentence: My plan and the packets still read "not written yet" until one is saved.
        Outside the label, so it isn't read as part of the box's name. */}
    {markedDone && !g.trim() && <p id={noteId} className="note small" role="note">This step shows Done, but no goal sentence is saved yet. Write it in the box above so it shows at the top of My plan and in your packets.</p>}
    </>
  );
}

// Whether a press (mouse button, finger) is down now: a box that loses focus during one was left by pressing something.
let pressing = false;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { pressing = true; }, true);
  const up = () => { setTimeout(() => { pressing = false; }, 0); };
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
}

/** The step a link names (/toolkit/roadmap?step=goal), if any. */
const linkedStep = (): string | null => {
  try {
    const q = new URLSearchParams(window.location?.search ?? '');
    // (A link for another property than the one in focus: the notice above leads, not the step.)
    const k = q.get('deal');
    if (k && focusDealId() !== k) return null;
    return q.get('step');
  } catch {
    return null;
  }
};

/** After a step's status changes, keep the keyboard in place: its pressed status button, else (the step moved away, e.g.
 *  the next task changed) the next task's heading, else the roadmap's. */
function keepFocus(host: HTMLElement | null) {
  // (Read now, before React shows the new status: which task the next-task card holds.)
  const taskOf = () => document.querySelector('#roadmap-next h3')?.textContent ?? null;
  const before = taskOf();
  setTimeout(() => {
    // In the next-task card, a status that moves the task on (Done, Stopped) shows a new one: its name then. A status
    // that keeps it there (Working on it, Waiting) keeps the pressed button, as elsewhere: the pressed status, if the
    // step is still there and shown; else the next task; else the roadmap's heading. Each tried until focus sticks.
    const inNext = !!host?.closest('#roadmap-next');
    const sameTask = inNext && before !== null && taskOf() === before;
    const pressed = sameTask ? document.querySelector<HTMLElement>('#roadmap-next .roadmap-status button[aria-pressed="true"]')
      : !inNext && host && document.contains(host) ? host.querySelector<HTMLElement>('.roadmap-status button[aria-pressed="true"]') : null;
    const shown = (x: HTMLElement | null): x is HTMLElement => !!x && (typeof x.checkVisibility === 'function' ? x.checkVisibility() : x.offsetParent !== null);
    for (const t of [pressed, document.querySelector<HTMLElement>('#roadmap-next h3'), document.querySelector<HTMLElement>('#roadmap-next .roadmap-next-label'), document.querySelector<HTMLElement>('main h2')]) {
      if (!shown(t)) continue;
      if (t.tagName !== 'BUTTON' && !t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
      t.focus({ preventScroll: t === pressed });
      if (document.activeElement === t) return;
    }
  }, 0);
}

/** One roadmap step, opened: what you'll have, what to do, what to say, the documents, when to stop, and when it's done. */
function StepBody({ s, status, setStatus, deal, elsewhere, past }: { s: RoadmapStep; status: StepStatus | 'done' | 'todo'; setStatus: (v: StepStatus | 'done' | 'todo') => void; deal?: { id: string; name: string; kind?: string }; elsewhere?: keyof typeof PRACTICE_NAME | null; /** Done because this property is past the step's stage. */ past?: string }) {
  const [myState] = useMyState();
  return (
    <div className="roadmap-step-body">
      <p>{dropStateLead(forStateText(myState, s.text), myState)}</p>
      <p className="roadmap-outcome"><strong>You’ll have:</strong> {nameYourState(s.outcome, myState)}</p>
      <div className="roadmap-actions">
        <div>
          <h4>What to do</h4>
          <ol>{s.steps.map((x) => [x, dropStateLead(forStateText(myState, x), myState)]).filter(([, t]) => t).map(([x, t]) => <li key={x}>{t}</li>)}</ol>
        </div>
      </div>
      {(s.say || s.docs || s.guides?.length) ? <details className="roadmap-help">
        <summary>More help: questions to ask and documents to check</summary>
        {(s.say || s.docs) && (
          <div>
            {s.say && (
              <>
                <h4>What to say: {s.say.to}</h4>
                <blockquote className="roadmap-script">{s.say.script}</blockquote>
              </>
            )}
            {s.docs && (
              <>
                <h4>Documents</h4>
                <ul>{s.docs.map((d) => <li key={d}>{d}</li>)}</ul>
              </>
            )}
          </div>
        )}
      {s.guides?.map((k) => docGuide(k)).filter((g) => g !== undefined).map((g) => <DocGuideView key={g.key} g={g} label={`How to read it: ${g.title}`} />)}
      </details> : null}
      {deal && s.evidence && dealScoped(s) && <EvidenceArea key={`${deal.id}|${s.evidence}`} dealId={deal.id} dealName={deal.name} area={s.evidence} askFinding={status === 'done'} kind={deal.kind} />}
      {!deal && s.evidence && dealScoped(s) && <p className="muted">Working on a real property? Save it in <a href="#/analyze">Analyze</a> (it becomes the property you’re working on, shown above) to record what you find here.</p>}
      {s.id === 'goal' && <GoalField markedDone={status === 'done'} />}
      {(s.id === 'buybox' || s.id === 'c-buybox') && status === 'done' && isBlank(read(BUYBOX_KEY, EMPTY_BUY_BOX, cleanBuyBox)) && <p className="note small" role="note">This step shows Done, but no buy box is saved yet. <button type="button" className="linkish" onClick={showBuyBox}>Fill it in</button> so you can judge each property against it in its deal packet.</p>}
      {s.id === 'market' && <AreaLine county what="Your sources, rules and checklists follow it." />}
      {s.stop && forStateText(myState, s.stop) && <p className="roadmap-stop"><strong>When to pause:</strong> {dropStateLead(forStateText(myState, s.stop), myState)}</p>}
      <p className="roadmap-done"><strong>Done when:</strong> {nameYourState(s.doneWhen, myState)}</p>
      {elsewhere && <p className="roadmap-has"><strong>Counted done:</strong> {PRACTICE_NAME[elsewhere].replace(/^t/, 'T')} is done in My plan, which counts as practice part 2. This practice is still there if you’d like it.</p>}
      {status !== 'done' && stepEvidence(s.id) && (
        <p className="roadmap-has">✓ {stepEvidence(s.id)} <button type="button" className="linkish" onClick={(e) => { const host = e.currentTarget.closest<HTMLElement>('.roadmap-step-body'); setStatus('done'); keepFocus(host); }}>Mark it done</button></p>
      )}
      {s.skip && <p className="muted roadmap-skip"><strong>Doesn’t apply if:</strong> {s.skip}</p>}
      <div className="roadmap-status" role="group" aria-label={`Status: ${s.title}`}>
        {/* Counted done by another practice: its status follows that practice, so there's nothing to set here. */}
        {past && <p className="muted small">Done: {past} is past this stage.</p>}
        {!elsewhere && !past && (['todo', 'doing', 'waiting', 'done', 'stopped', 'na'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={status === k} onClick={(e) => { const host = e.currentTarget.closest<HTMLElement>('.roadmap-step-body'); setStatus(k); keepFocus(host); }}>{STEP_STATUS_LABEL[k]}</button>
        ))}
        {s.href && <a className="btn" href={s.href}>{s.id === 'goal' && currentProgress().decided ? 'Review your Decide results' : s.action ?? 'Open'}&nbsp;→</a>}
        {s.also && <a className="btn btn-secondary" href={s.also.href}>{s.also.label}&nbsp;→</a>}
      </div>
    </div>
  );
}

/** The investing roadmap in six phases and three routes, with the next step open. */
export function FirstDealRoadmap() {
  const [done, setDone] = useState<string[]>(roadmapDone);
  const [status, setStatusMap] = useState<Record<string, StepStatus>>(() => read(STATUS_KEY, {}, cleanStatus));
  const [path, setPath] = useState<RoadmapPath>(() => planPath());
  const [mine] = useMyState();
  // A state change can move the plan off a lien route (no lien sales there): follow it.
  useEffect(() => { setPath(planPath()); }, [mine]);
  const [deals, setDeals] = useState(loadAnalyzed);
  // The property in focus: the one chosen here or at the top of My plan, else the one you worked on last.
  const [dealId, setDealId] = useState(() => focusDealId());
  const [perDeal, setPerDeal] = useState<DealSteps>(() => read(DEAL_STEPS_KEY, {}, cleanDealSteps));
  // Saved when you change something (not on every visit), then every "next step" on the site is told.
  const save = (key: string, v: unknown) => {
    write(key, v);
    progressChanged();
  };
  // Redraw when your goal, cash, buy box or team changes elsewhere on the page, and follow the property and its
  // stage when they're changed at the top of My plan.
  const [, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((n) => n + 1);
    const reload = () => {
      setDone(roadmapDone());
      setStatusMap(read(STATUS_KEY, {}, cleanStatus));
      setPath(planPath());
      setDeals(loadAnalyzed());
      setDealId(focusDealId());
      setPerDeal(read(DEAL_STEPS_KEY, {}, cleanDealSteps));
    };
    window.addEventListener(PLAN_CHANGED, on);
    window.addEventListener(PLAN_EVENT, on);
    window.addEventListener(PROGRESS_EVENT, reload);
    // Steps ticked for you before this listener was added (My plan's check-in runs first) show now.
    reload();
    return () => {
      window.removeEventListener(PLAN_CHANGED, on);
      window.removeEventListener(PLAN_EVENT, on);
      window.removeEventListener(PROGRESS_EVENT, reload);
    };
  }, []);
  const focused = deals.find((d) => `analyzed:${d.id}` === dealId);
  // A guided beginner's saved property waits while they finish the lessons and practice: My plan's top picker shows
  // "None yet (learning)" then, and so does this one, and phases 4 to 7 don't track it yet.
  const waits = !!focused && planNow().deal?.id !== focused.id;
  const active = waits ? undefined : focused;
  const deal = active ? { id: `analyzed:${active.id}`, name: active.name, kind: active.kind } : undefined;
  const stage = active ? stageOf(active) : undefined;
  const scoped = (s: RoadmapStep) => !!deal && dealScoped(s);
  const pastOf = deal ? pastStage(deal.id.startsWith('analyzed:') ? deal.id : `analyzed:${deal.id}`) : () => false;
  const doneOf = (s: RoadmapStep) => (scoped(s) ? (perDeal[deal!.id]?.done ?? []).includes(s.id) || pastOf(s) : done.includes(s.id));
  const statusOf = (s: RoadmapStep): StepStatus | undefined => (scoped(s) ? perDeal[deal!.id]?.status[s.id] : status[s.id]);
  // On the lien route, a focused lien deal's state decides its practice step (an Arizona deal for a Texas reader).
  const steps = roadmapFor(path, practiceState());
  // A step that doesn't apply (with its stated reason) counts as settled, so it never blocks the next one.
  // A route's practice step settled by another practice (done on another route, or the rental purchase) counts done.
  const elsewhere = (s: RoadmapStep) => (scoped(s) ? null : practiceDoneElsewhere(s.id));
  const settled = (s: RoadmapStep) => doneOf(s) || statusOf(s) === 'na' || !!elsewhere(s);
  const count = steps.filter(settled).length;
  const naCount = steps.filter((s) => !doneOf(s) && statusOf(s) === 'na' && !elsewhere(s)).length;
  const stateOf = (s: RoadmapStep): StepStatus | 'done' | 'todo' => (doneOf(s) || elsewhere(s) ? 'done' : statusOf(s) ?? 'todo');
  const walked = steps.find((s) => statusOf(s) === 'stopped' && !doneOf(s) && !elsewhere(s));
  // With a property chosen, the next step follows its stage: a candidate you're researching gets the "find and check"
  // steps, and the offer, deposit and inspection steps only come once it's at that stage.
  const stageNext = stage ? steps.find((s) => STAGE_STEPS[stage].includes(s.id) && !settled(s) && statusOf(s) !== 'stopped') : undefined;
  // After walking away, the step you stopped at stays the next step (start it again with the next property),
  // rather than the later steps of a deal you left.
  const next = walked ?? stageNext ?? steps.find((s) => !settled(s) && statusOf(s) !== 'stopped' && (!stage || !dealScoped(s) || DEAL_STAGES.indexOf(stageOfStep(s.id) ?? 'researching') <= DEAL_STAGES.indexOf(stage)));
  // A step that belongs to a later stage of the property in focus.
  const later = (s: RoadmapStep) => {
    const st = stageOfStep(s.id);
    return !!stage && stage !== 'passed' && !!st && dealScoped(s) && DEAL_STAGES.indexOf(st) > DEAL_STAGES.indexOf(stage) ? st : undefined;
  };
  // Before the roadmap starts, My plan's task can still be one of its steps (an auction or lien route's own practice,
  // practice part 2): that step is the one shown here, with its phase open.
  // Also with a property saved: a guided learner stays on practice part 2 until it's done.
  const plan = planNow();
  const starterStep = plan.source === 'starter' ? steps.find((s) => `roadmap-${s.id}` === plan.task.key) : undefined;
  const shown = starterStep ?? (!deal && plan.source === 'roadmap' ? next : undefined);
  // The phase holding the next step starts open; after that, phases stay as the reader leaves them.
  const [openPhase, setOpenPhase] = useState(() => {
    // A link to one step (below) opens on that step's phase.
    const linked = steps.find((x) => x.id === linkedStep());
    return linked?.phase ?? (starterStep ?? next)?.phase ?? 1;
  });
  // On the first visit from a link to one step (below), that step's phase stays open.
  const firstPhase = useRef(true);
  useEffect(() => {
    const linked = firstPhase.current && !!linkedStep();
    firstPhase.current = false;
    if (!linked) setOpenPhase((starterStep ?? next)?.phase ?? 1);
  }, [deal?.id, stage, starterStep?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // A link to one step (/toolkit/roadmap?step=goal, from "Put your goal in one sentence"): open its phase and the
  // step, with the cursor in it.
  useEffect(() => {
    const go = () => {
      const id = linkedStep();
      const s = id ? steps.find((x) => x.id === id) : undefined;
      if (!s) return;
      setOpenPhase(s.phase);
      setTimeout(() => {
        const el = document.querySelector<HTMLDetailsElement>(`details.roadmap-step[data-step="${s.id}"]`);
        if (!el) return;
        // Open it and everything around it now (the phase may not have re-rendered open yet): a closed one can't take focus.
        for (let x: HTMLElement | null = el; x; x = x.parentElement) if (x instanceof HTMLDetailsElement) x.open = true;
        el.scrollIntoView({ block: 'start' });
        // The goal step's field is its task: the cursor goes there. Any other step: its summary, so its instructions come
        // first (an evidence field sits below them).
        (s.id === 'goal' ? el.querySelector<HTMLElement>('.roadmap-step-body textarea, .roadmap-step-body input') ?? el.querySelector<HTMLElement>('summary') : el.querySelector<HTMLElement>('summary'))?.focus({ preventScroll: true });
      }, 0);
    };
    go();
    window.addEventListener('deedowl:navigate', go);
    return () => window.removeEventListener('deedowl:navigate', go);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const phases = ([1, 2, 3, 4, 5, 6, 7] as const).map((n) => ({ n, title: ROADMAP_PHASES[n], steps: steps.filter((s) => s.phase === n) })).filter((ph) => ph.steps.length);
  const nextDone = (d: string[], id: string, v: StepStatus | 'done' | 'todo') => (v === 'done' ? (d.includes(id) ? d : [...d, id]) : d.filter((x) => x !== id));
  const nextStatus = (m: Record<string, StepStatus>, id: string, v: StepStatus | 'done' | 'todo') => {
    const n = { ...m };
    if (v === 'done' || v === 'todo') delete n[id];
    else n[id] = v;
    return n;
  };
  // `learner`: your own progress, even with a property in focus (the practice-time task shown above the roadmap).
  const setStatus = (s: RoadmapStep, v: StepStatus | 'done' | 'todo', learner = false) => {
    if (scoped(s) && !learner) {
      const k = deal!.id;
      // From storage, not this page's first read: steps ticked for you since (an auto-credit) aren't written over.
      const stored = read(DEAL_STEPS_KEY, {}, cleanDealSteps);
      const cur = stored[k] ?? { done: [], status: {} };
      const all = { ...stored, [k]: { done: nextDone(cur.done, s.id, v), status: nextStatus(cur.status, s.id, v) } };
      setPerDeal(all);
      save(DEAL_STEPS_KEY, all);
      if (v === 'done' || (v === 'na' && s.id !== 'deposit')) settleAllSteps(k);
      else unsettleStep(k, s.id);
      return;
    }
    const d = nextDone(roadmapDone(), s.id, v);
    const m = nextStatus(read(STATUS_KEY, {}, cleanStatus), s.id, v);
    setDone(d);
    setStatusMap(m);
    write(ROADMAP_KEY, d);
    save(STATUS_KEY, m);
  };
  const choosePath = (k: RoadmapPath) => {
    setPath(k);
    save(ROADMAP_PATH_KEY, k);
  };
  const learnerNext = deal && planNow().source === 'roadmap' ? roadmapNextStep() : null;
  return (
    <section id="roadmap" aria-labelledby="roadmap-head">
      <h2 id="roadmap-head">Your investing roadmap</h2>
      <p>Start with your next step above. Open a phase below to see its checklist, then open a task for instructions. Mark it done when you have the result described—not just when you have read the page.</p>
      <p className="muted">The steps depend on how you buy. Confirm the current sale rules, contract terms and local requirements with the official seller and appropriate professionals.</p>
      <div className="roadmap-path" role="group" aria-label="How you’ll buy">
        <span className="roadmap-path-label">How you’ll buy:</span>
        {/* Lien certificates are sold only in Arizona (tax liens) and Nevada (SID liens): other states don't see the route. */}
        {(Object.keys(ROADMAP_PATHS) as RoadmapPath[]).filter((k) => k !== 'certificate' || path === k || liensSoldIn(mine)).map((k) => (
          <button key={k} type="button" aria-pressed={path === k} onClick={() => choosePath(k)}>{ROADMAP_PATHS[k].label}</button>
        ))}
        <span className="muted">{dropStateLead(forStateText(getMyState(), ROADMAP_PATHS[path].hint), getMyState())}</span>
      </div>
      {/* After a switch to a state that doesn't sell lien certificates, the plan follows the auction route there: say why. */}
      {path === 'auction' && roadmapPath() === 'certificate' && mine && !liensSoldIn(mine) && !routeMismatch(active, path) && (
        <p className="notice" role="status">Lien certificates are sold in Arizona and Nevada, not {STATES.find((x) => x.code === mine)?.name ?? mine}, so your plan follows buying at an auction here.{' '}
          <button type="button" className="linkish" onClick={() => { choosePath('auction'); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.roadmap-path button[aria-pressed="true"]')?.focus()); }}>Keep the auction route</button>
        </p>
      )}
      {/* The property you're working on is bought another way than this roadmap: say so, with a one-click switch. */}
      {(() => {
        const mm = routeMismatch(active, path);
        if (!mm || !active) return null;
        return <p className="notice" role="note">“{active.name || 'Your property'}” is bought {mm === 'listing' ? 'through an agent' : 'at an auction'}, but this roadmap (and Download my plan) shows the {ROUTE_STEPS_WORD[path]} steps.{' '}
          <button type="button" className="linkish" onClick={() => { choosePath(mm); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.roadmap-path button[aria-pressed="true"]')?.focus()); }}>Switch the roadmap to {mm === 'listing' ? 'buying through an agent' : 'buying at an auction'}</button>
        </p>;
      })()}
      {(() => {
        // Opened from a link for another property (a new tab, a bookmark): say so, and offer to switch.
        let k = '';
        try { k = new URLSearchParams(window.location?.search ?? '').get('deal') ?? ''; } catch { /* no address */ }
        const other = k && (!deal || deal.id !== k) ? deals.find((x) => `analyzed:${x.id}` === k) : undefined;
        const closedOut = !!other && (other.stage === 'passed' || other.practice || finishedDeal(other));
        if (other && closedOut) return <p className="caution" role="note" tabIndex={-1} ref={(el) => { if (el && !el.dataset.shown) { el.dataset.shown = '1'; setTimeout(() => { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); }, 250); } }}>This step link is for {other.name || 'another property'}, {other.practice ? 'a practice analysis' : other.stage === 'passed' && !finishedDeal(other) ? 'which you passed' : 'which is finished'}: {other.practice ? <>open it in <a href="#/analyze">Analyze</a></> : <>its record is in <a href={`#/deals/packet/${other.id}`}>its deal packet</a></>}.</p>;
        return other ? <p className="caution" role="note" tabIndex={-1} ref={(el) => { if (el && !el.dataset.shown) { el.dataset.shown = '1'; setTimeout(() => { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); }, 250); } }}>This step link is for {other.name || 'another property'}; the roadmap below is {deal?.name ? `for ${deal.name}` : 'your learning roadmap (no property picked)'}. <button type="button" className="linkish" onClick={() => { adoptLinkedDeal(window.location.search); setDealId(k); setTimeout(() => window.dispatchEvent(new CustomEvent('deedowl:navigate')), 0); }}>Switch to {other.name || 'it'}</button></p> : null;
      })()}
      <div className="roadmap-deal">
        <label className="field">
          <span>Roadmap for</span>
          <select
            value={deal ? deal.id : ''}
            onChange={(e) => {
              // (A step link's property no longer applies: drop it from the address, so its notice doesn't come back.)
              try { const u = new URL(window.location.href); if (u.searchParams.has('deal')) { u.searchParams.delete('deal'); u.searchParams.delete('step'); window.history.replaceState(window.history.state, '', u.toString()); } } catch { /* no address */ }
              setDealId(e.target.value);
              write(DEAL_KEY, e.target.value || NO_DEAL);
              // The route follows the property's kind of sale, so its steps fit it.
              const d = deals.find((x) => `analyzed:${x.id}` === e.target.value);
              if (d) {
                setPath(pathForDeal(d));
                write(ROADMAP_PATH_KEY, pathForDeal(d));
              }
              progressChanged();
            }}
          >
            <option value="">None yet (learning)</option>
            {/* A practice analysis isn't a property you work on (Analyze says so): only one already chosen stays listed. */}
            {/* Nor one you passed on (none of its tasks are next), unless it's the one shown. */}
            {deals.filter((d) => (!d.practice && d.stage !== 'passed') || (deal && deal.id === `analyzed:${d.id}`)).map((d) => <option key={d.id} value={`analyzed:${d.id}`}>{d.name}{d.practice ? " (practice)" : finishedDeal(d) ? ` (${stageLabel(stageOf(d), d).toLowerCase().replace(/ \((.*)\)$/, ', $1')})` : d.stage === 'passed' ? ' (passed)' : ''}</option>)}
          </select>
        </label>
        <p className="muted">
          {waits && focused
            ? `Phases 4 to 7 (find, buy, own and sell) start for ${focused.name || 'your saved property'} once you choose it here or at the top of My plan.`
            : deal
            ? `Phases 4 to 7 (find, buy, own, then sell, refinance or trade) are tracked for ${deal.name} only, and what you record goes into its evidence log. Phases 1 to 3 are yours, whatever the property.`
            : deals.some((d) => !d.practice)
              ? 'Choose a property to track phases 4 to 7 (find, buy, own and sell) for it. Each property keeps its own progress and evidence.'
              : deals.length
              ? 'Practice analyses aren’t tracked here. If one is a real property, choose “Make it a real deal” on its card in My deals once My plan’s practice step is done.'
              : 'To track phases 4 to 7 (find, buy, own and sell) for a real property, save it in Analyze first. Each property keeps its own progress and evidence.'}
        </p>
      </div>
      {active && stage && (
        <p className="roadmap-stage-note">
          <strong>{active.name}: {stageLabel(stage, active)}.</strong>{' '}
          {stage === 'passed'
            ? 'You walked away from it, so none of its tasks are next. Choose another property, or find the next one.'
            : 'The next task at the top of My plan follows that stage; tasks for later stages are marked and wait until you get there. Change the stage at the top of My plan.'}
        </p>
      )}
      <p className="decide-progress">
        {count} of {steps.length} roadmap tasks done{naCount > 0 && ` (${naCount} marked “doesn’t apply”)`}
        <span className="decide-bar" role="progressbar" aria-label="Investing roadmap" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={count}><span style={{ width: `${Math.round((count / steps.length) * 100)}%` }} /></span>
      </p>
      {walked && (
        <p className="roadmap-walked" role="status">
          You stopped at “{walked.title}”. Walking away from a deal that doesn’t fit is a good result. When you find the next one, set that task back to “Working on it”.
        </p>
      )}
      {shown ? (
        <div>
          <div className="roadmap-next" id="roadmap-next">
            <p className="roadmap-next-label">Next task · {starterStep ? plan.context : stepContext(shown)}</p>
            <h3>{shown.title}</h3>
            <StepBody s={shown} status={stateOf(shown)} setStatus={(v) => setStatus(shown, v, !!starterStep)} deal={starterStep ? undefined : deal} />
          </div>
        </div>
      ) : deal && learnerNext ? (
        // Practice analyses saved, but the plan is still on your own task (paper practice, finding a sale): show it here.
        <div className="roadmap-next" id="roadmap-next">
          <p className="roadmap-next-label">Next task · {stepContext(learnerNext)}</p>
          <h3>{learnerNext.title}</h3>
          <StepBody s={learnerNext} status={done.includes(learnerNext.id) ? 'done' : status[learnerNext.id] ?? 'todo'} setStatus={(v) => setStatus(learnerNext, v, true)} />
        </div>
      ) : (
        <p className="next-step" role="status">Use the task details below to record each milestone{stage === 'contract' ? '; contract tasks may run at the same time' : ''}.</p>
      )}
      <h3 className="roadmap-all-head">All tasks</h3>
      {phases.map((ph) => {
        const phDone = ph.steps.filter(settled).length;
        return (
          <details key={ph.n} className="roadmap-phase" name="roadmap-phases" open={openPhase === ph.n}>
            <summary>
              <span className="roadmap-phase-title">Phase {ph.n}: {ph.title}</span>
              <span className="muted">{phDone === ph.steps.length ? '✓ All done' : `${phDone} of ${ph.steps.length} done`}</span>
            </summary>
            <p className="roadmap-phase-help">{ROADMAP_PHASE_HELP[ph.n]}</p>
            <div className="roadmap-steps">
              {ph.steps.map((s) => {
                const st = stateOf(s);
                const wait = st === 'todo' ? later(s) : undefined;
                return (
                  <details key={s.id} name="roadmap-tasks" className={`roadmap-step ${st}`} data-step={s.id}>
                    <summary>
                      <span className="roadmap-step-title">{s.title}{wait && active && <span className="roadmap-later"> · Later stage: {stageLabel(wait, active)}</span>}</span>
                      <span className={`roadmap-chip ${st}`}>{STEP_STATUS_LABEL[st]}</span>
                    </summary>
                    <StepBody s={s} status={st} setStatus={(v) => setStatus(s, v)} deal={deal} elsewhere={elsewhere(s)} past={pastOf(s) ? deal?.name || 'this property' : undefined} />
                  </details>
                );
              })}
            </div>
          </details>
        );
      })}
    </section>
  );
}

/** Investable cash: savings minus the emergency fund and money promised elsewhere. Kept in this browser. */
const CASH_KEY = 'deedowl.cash.v1';
interface Cash { savings: number; spending: number; months: number; promised: number; debt: number }
const cleanCash = (v: unknown): Cash => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const n = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x < 1e9 ? x : d);
  return { savings: n(o.savings, 0), spending: n(o.spending, 0), months: n(o.months, 6), promised: n(o.promised, 0), debt: n(o.debt, 0) };
};
export function CashWorksheet() {
  const [c, setC] = useState<Cash>(() => read(CASH_KEY, cleanCash(null), cleanCash));
  useEffect(() => {
    write(CASH_KEY, c);
    planChanged();
  }, [c]);
  const fund = c.spending * c.months;
  const investable = Math.max(0, c.savings - fund - c.promised - c.debt);
  const field = (k: keyof Cash, label: string, hint?: string) => (
    <label className="field">
      <span>{label}</span>
      <NumInput blank value={c[k] || undefined} placeholder="0" onValue={(v) => setC((x) => ({ ...x, [k]: v ?? 0 }))} />
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
  return (
    <section id="cash" aria-labelledby="cash-head">
      <h2 id="cash-head">Your investable cash</h2>
      <p>Start with money you could use, then subtract what you want to protect for emergencies, other goals and debt payments. This is a planning worksheet, not a loan approval. Numbers stay in this browser.</p>
      {/* What you can invest is announced once after you stop typing. */}
      <AnnouncedResults>
      <div className="deal-fields cash-fields">
        {field('savings', 'Savings and investments you could sell')}
        {field('spending', 'Household spending each month')}
        {field('months', 'Emergency fund (months of spending)', 'A planning choice: many people keep 3 to 6 months or more.')}
        {field('promised', 'Set aside for other goals this year')}
        {field('debt', 'Money set aside to repay high-interest debt', 'Enter the amount you plan to protect for debt payments. Consider interest costs and your other needs.')}
      </div>
      <dl className="cash-result">
        <div><dt>Emergency fund</dt><dd>{fmtMoney(fund)}</dd></div>
        <div className="cash-main" data-result><dt>What you can invest</dt><dd>{fmtMoney(investable)}</dd></div>
      </dl>
      {c.savings > 0 && investable === 0 && <p className="roadmap-stop" data-result><strong>Not yet.</strong> Your choices leave no cash for a deal in this worksheet. Review your savings, emergency fund and debt plan. You can keep learning and practicing while you prepare.</p>}
      {investable > 0 && <PriceFromCash cash={investable} />}
      </AnnouncedResults>
    </section>
  );
}

/** What price your investable cash can support with a loan: down payment, closing costs and the lender's reserves. */
/** Open the buy box (and any closed section around it), bring it into view and put focus on its first field. */
function showBuyBox() {
  const el = document.getElementById('buy-box');
  if (!el) return;
  for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
  setTimeout(() => {
    el.scrollIntoView({ block: 'start' });
    el.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
  }, 0);
}

const ESTIMATES_KEY = 'deedowl.cash.estimates.v1';

function PriceFromCash({ cash }: { cash: number }) {
  // Your area, kept current when you change it in the header (its county's tax rate is named below).
  const [area] = useMyArea();
  // Starts from the estimates you last changed here, else those saved with the buy box, else ours. A change is kept
  // at once (a live-in buyer's 3.5% down shouldn't go back to 25% on the next visit).
  const [a, setA0] = useState<PriceAssumptions>(() => read(ESTIMATES_KEY, null, cleanAssumptions) ?? read(BUYBOX_KEY, EMPTY_BUY_BOX, cleanBuyBox).priceAssumptions ?? PRICE_DEFAULTS);
  const setA = (f: (x: PriceAssumptions) => PriceAssumptions) => setA0((x) => { const n = f(x); write(ESTIMATES_KEY, n); return n; });
  const price = priceForCash(cash, a);
  // An investment-property loan (Decide) with under 15% down: the price is likely too high.
  const investLow = a.downPct < 15 && investorProfile().loan === 'yes' && !investorProfile().ownerOccupant;
  // The buy box's property types (kept current when the buy box changes below).
  const [types, setTypes] = useState<string[]>(() => read(BUYBOX_KEY, EMPTY_BUY_BOX, cleanBuyBox).types);
  useEffect(() => {
    const on = () => setTypes(read(BUYBOX_KEY, EMPTY_BUY_BOX, cleanBuyBox).types);
    window.addEventListener(PLAN_CHANGED, on);
    return () => window.removeEventListener(PLAN_CHANGED, on);
  }, []);
  // 15% to under 25% down with a duplex to fourplex in the buy box: investment loans on 2 to 4 units usually need 25%.
  const multiLow = !investLow && a.downPct < 25 && investorProfile().loan === 'yes' && !investorProfile().ownerOccupant && types.includes('Duplex to fourplex');
  const c = cashForPrice(Number.isFinite(price) ? price : 0, a);
  const num = (k: keyof PriceAssumptions, label: string, unit: string) => (
    <label className="field">
      <span>{label} ({unit})</span>
      <NumInput percent max={100} value={a[k]} onValue={(n) => setA((x) => ({ ...x, [k]: n ?? 0 }))} />
    </label>
  );
  const useIt = () => {
    const b = read(BUYBOX_KEY, { ...EMPTY_BUY_BOX, state: getMyState() ?? '' }, cleanBuyBox);
    // The assumptions go with the price, so the buy box checks it the same way instead of with our defaults.
    write(BUYBOX_KEY, { ...b, priceMax: price, cashMax: Math.round(cash), priceAssumptions: a });
    window.dispatchEvent(new CustomEvent(PLAN_EVENT));
    showBuyBox();
  };
  // Paying cash (Decide: cash only), or buying at an auction or a lien sale (no loan at the sale): the cash is the limit
  // for the price and everything else, so no loan-sized price. The route is the one the roadmap shows (planPath), and
  // follows a change to it at once.
  const [, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((n) => n + 1);
    window.addEventListener(PROGRESS_EVENT, on);
    // (The buy box's strategy counts too: an auction strategy pays cash.)
    window.addEventListener(PLAN_CHANGED, on);
    return () => { window.removeEventListener(PROGRESS_EVENT, on); window.removeEventListener(PLAN_CHANGED, on); };
  }, []);
  const route = planPath();
  const atSale = paysCash().auction || route === 'certificate';
  const payingCash = paysCash().cash;
  const [savedNote, setSavedNote] = useState('');
  const useCash = () => {
    const b = read(BUYBOX_KEY, { ...EMPTY_BUY_BOX, state: getMyState() ?? '' }, cleanBuyBox);
    // Only the cash limit changes. A price limit already there stays (it may be yours): say when it's more than the cash.
    write(BUYBOX_KEY, { ...b, cashMax: Math.round(cash) });
    window.dispatchEvent(new CustomEvent(PLAN_EVENT));
    setSavedNote(`Saved: ${fmtMoney(Math.round(cash))} as the cash limit in your buy box.${b.priceMax > cash ? ` Its ${b.strategy === LIEN_STRATEGY ? '“Most for one certificate”' : 'price limit'} is still ${fmtMoney(b.priceMax)}, more than this cash: lower it if it no longer fits.` : ''}`);
  };
  if (payingCash) return (
    <div className="price-from-cash">
      <h3>What your investable cash covers</h3>
      <p>
        {route === 'certificate'
          ? <>Buying lien certificates, your {fmtMoney(cash)} is the most you’d tie up: the certificate prices and fees, paid by the county’s deadline, plus any later taxes you pay to protect them. A certificate can take years to pay off, or not pay at all.</>
          : <>Paying cash, your {fmtMoney(cash)} is your limit for the price plus closing costs, repairs and reserves{atSale ? '. An auction wants the full amount by its payment deadline, with no loan at the sale' : ''}. Leave room for repairs and holding costs, so the price itself is less than {fmtMoney(cash)}.</>}
      </p>
      <p className="muted" role="note">A planning limit, not advice. What you tie up in one deal depends on your situation, finances and risk tolerance.</p>
      <button type="button" className="btn btn-secondary" onClick={useCash}>Use {fmtMoney(Math.round(cash))} as the cash limit in my buy box</button>
      {savedNote && <p className="muted small" role="status">{savedNote}</p>}
    </div>
  );
  const taxWarn = (() => {
          // Where the county's tax alone is near or above the estimate for tax and insurance together (Texas rates are
          // often 2% or more), the price above is likely too high: said on its own, not only in the folded estimates.
          const rate = area?.county && area.state !== 'NV' && area.state !== 'AZ' ? countyTaxRate(area.state, area.county) : null;
          // No county yet: the state's middle county, so a Texas reader isn't handed a 1.2% price before choosing one.
          const mid = !area?.county && area?.state && area.state !== 'NV' && area.state !== 'AZ' ? stateMedianTaxRate(area.state) : null;
          if (!rate && mid !== null && mid > a.taxInsPct - 0.4) return <p className="caution" data-result>In {stateByCode(area!.state)?.name}, property tax alone is about {mid.toLocaleString('en-US', { maximumFractionDigits: 2 })}% of value a year in the middle county, {mid >= a.taxInsPct ? 'more than' : 'nearly all of'} the {a.taxInsPct}% this uses for tax and insurance together, so this price is likely too high. Choose your county with the area button at the top of the page (it shows your state) for its rate, or raise “Property tax and insurance” under Change the planning estimates.</p>;
          if (!rate || !(rate.pct > a.taxInsPct - 0.4)) return null;
          const place = /\bCity$/.test(area!.county!) ? area!.county : `${area!.county} County`;
          return <p className="caution" data-result>{place}’s property tax alone is about {rate.pct.toLocaleString('en-US', { maximumFractionDigits: 2 })}% of value a year, {rate.pct >= a.taxInsPct ? 'more than' : 'nearly all of'} the {a.taxInsPct}% this uses for tax and insurance together, so this price is likely too high. Raise “Property tax and insurance” under Change the planning estimates.</p>;
  })();
  return (
    <div className="price-from-cash">
      <h3>What price your investable cash supports</h3>
      {Number.isFinite(price) ? (<>
        <p data-result>
          With {a.downPct}% down, closing costs of about {a.closingPct}% and {a.reserveMonths} months of payments kept in reserve, your {fmtMoney(cash)} supports a price up to about <strong>{fmtMoney(price)}</strong>:
          {' '}{fmtMoney(Math.round(c.down))} down, {fmtMoney(Math.round(c.closing))} closing costs and {fmtMoney(Math.round(c.reserves))} in reserve (about {fmtMoney(Math.round(c.monthly))} a month in loan, tax and insurance, at {a.taxInsPct}% of the price a year for tax and insurance). Repairs come out of the same cash, so leave room for them.{a.downPct < 20 && !investLow ? ' Mortgage insurance, which most loans add with under 20% down, isn’t included: ask your lender for it.' : ''}{investorProfile().ownerOccupant && a.downPct >= 20 ? ` ${a.downPct}% down is common for an investment; a duplex, triplex or fourplex you’ll live in can need less, so replace it below with your lender’s figure.` : ''}
        </p>
        {investLow && <p className="caution" data-result>Loans for a property you won’t live in usually need 15% to 25% down,* so this price is likely too high: low-down-payment programs are for a property you live in, such as one unit of a duplex, triplex or fourplex. Raise “Down payment” under Change the planning estimates, or ask your lender. Mortgage insurance, which most loans add with under 20% down, isn’t included either.</p>}
        {multiLow && <p className="caution" data-result>Loans for a duplex to fourplex you won’t live in usually need 25% down,* so for one of those this price is likely too high. Raise “Down payment” under Change the planning estimates, or ask your lender.</p>}
        {taxWarn}
      </>) : (
        <p>With no down payment, closing costs or reserves, these assumptions don’t limit the price. Enter what your lender expects below to see a price.</p>
      )}
      <details>
        <summary>Change the planning estimates</summary>
        <div className="deal-fields">
          {num('downPct', 'Down payment', '% of price')}
          {num('closingPct', 'Closing costs', '% of price')}
          {num('reserveMonths', 'Reserves', 'months of payments')}
          {num('ratePct', 'Loan rate', '% a year')}
          {num('taxInsPct', 'Property tax and insurance', '% of price a year')}
        </div>
        {(() => {
          // The area's own property tax rate, so the estimate can match it (Texas rates are often 2% or more alone).
          const line = area?.county ? countyTaxLine(area.state, area.county) : null;
          return line ? <p className="muted small">Property tax alone, {line.short.replace(/\.$/, '')}; add insurance to it for this estimate.{area && area.state === 'AZ' ? ' That rate is on the county’s value, which is often below the price.' : ''}</p> : null;
        })()}
        <p className="muted small">These are starting estimates, not loan requirements or an affordability decision. Down payment, interest rate and money kept in reserve depend on the loan and your situation. Confirm financing with your lender, and costs with the relevant providers.</p>
      </details>
      <p className="muted" role="note">Cash-budget estimate—not loan approval or proof you can afford the monthly costs. Check ongoing expenses, repairs and your lender’s requirements before using it as a price limit.</p>
      {Number.isFinite(price) && <button type="button" className="btn btn-secondary" onClick={useIt}>{(investLow || multiLow) && taxWarn ? `Use ${fmtMoney(price)} in my buy box anyway (likely high ${multiLow ? 'for a duplex to fourplex ' : ''}at this down payment and tax rate)` : investLow || multiLow ? `Use ${fmtMoney(price)} in my buy box anyway (likely high ${multiLow ? 'for a duplex to fourplex ' : ''}at this down payment)` : taxWarn ? `Use ${fmtMoney(price)} in my buy box anyway (likely high until you raise the tax estimate)` : `Use ${fmtMoney(price)} in my buy box`}</button>}
    </div>
  );
}

/** The buy-box strategy as the end of the summary sentence ("…, to fix and flip"). */
function strategyPhrase(st: string): string {
  if (st === 'Bank-owned and government homes') return ', to buy bank-owned and government homes';
  if (st === 'Tax and foreclosure auctions') return ', to buy at tax and foreclosure auctions';
  if (st === 'Still deciding') return ', strategy still to be decided';
  if (st === 'Apartments and commercial property') return ', to buy for the income';
  return `, to ${st.charAt(0).toLowerCase()}${st.slice(1)}`;
}

/** The top strategy from Decide, as a buy-box strategy, if Decide has been answered. */
const DECIDE_STRATEGY: Record<string, string> = {
  rental: 'Buy and hold a rental', househack: 'Live in one unit, rent the others', brrrr: 'Buy, fix, rent and refinance (BRRRR)', flip: 'Fix and flip', reo: 'Bank-owned and government homes', auction: 'Tax and foreclosure auctions', apartments: 'Apartments and commercial property',
};
function decideStrategy(): string | null {
  const d = read<{ answers?: Answers } | null>(DECIDE_KEY, null, (v) => (v && typeof v === 'object' ? (v as { answers?: Answers }) : null));
  if (!d?.answers || !currentProgress().decided) return null;
  const top = rank(d.answers)[0]?.strategy.key;
  return top ? DECIDE_STRATEGY[top] ?? null : null;
}

/** Whether lien certificates are sold in a state: Arizona tax liens and Nevada SID liens (and every state shows them with none chosen). */
const liensSoldIn = (st: string | null | undefined) => !st || st === 'AZ' || st === 'NV';

function BuyBoxBuilder() {
  const [mine] = useMyState();
  const [switched, setSwitched] = useState('');
  const [b, setB] = useState<BuyBox>(() => read(BUYBOX_KEY, { ...EMPTY_BUY_BOX, state: getMyState() ?? '' }, cleanBuyBox));
  useEffect(() => {
    // A buy box with nothing in it (and your own state) isn't stored, so its state keeps following yours (a state you
    // only passed through isn't written into it). A State you picked for it is kept.
    if (isBlank(b) && !b.priceAssumptions && (!b.state || b.state === (getMyState() ?? ''))) {
      try { localStorage.removeItem(BUYBOX_KEY); } catch { /* storage unavailable */ }
    } else write(BUYBOX_KEY, b);
    planChanged();
  }, [b]);
  // Still blank: it moves with your state.
  // (Only when your state changes, not on opening the page: a State you picked for it stays.)
  const lastMine = useRef(mine);
  useEffect(() => {
    if (lastMine.current === mine) return;
    lastMine.current = mine;
    // A blank box you set a State for is stored: it keeps that State.
    let stored = false;
    try { stored = localStorage.getItem(BUYBOX_KEY) !== null; } catch { /* storage unavailable */ }
    if (mine && isBlank(b) && !b.priceAssumptions && !stored && b.state !== mine) setB({ ...b, state: mine });
  }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  // The cash helper can fill in the price and cash: pick that up.
  useEffect(() => {
    const on = () => setB(read(BUYBOX_KEY, { ...EMPTY_BUY_BOX, state: getMyState() ?? '' }, cleanBuyBox));
    window.addEventListener(PLAN_EVENT, on);
    return () => window.removeEventListener(PLAN_EVENT, on);
  }, []);
  const suggested = decideStrategy();
  const set = <K extends keyof BuyBox>(k: K, v: BuyBox[K]) => setB((x) => ({ ...x, [k]: v }));
  // The cash check uses the assumptions saved with a price from the cash worksheet, else our usual ones.
  const pa = b.priceAssumptions ?? PRICE_DEFAULTS;
  // Paying cash, as the cash worksheet and Download my plan read it: My plan's route at an auction or lien sale, or
  // Decide's "Cash only" (no loan at the price).
  const { auction: buyAuction, cash: buyCash } = paysCash(b.strategy);
  // A cash buyer's price and repairs both come from the cash (closing and holding costs on top).
  const cashNeed = b.priceMax + Math.max(0, b.repairsMax || 0);
  // With a loan: the down payment, closing costs and reserves, and repairs from the same cash.
  const repairsIn = Math.max(0, b.repairsMax || 0);
  const loanNeed = cashForPrice(b.priceMax, pa).total;
  const toggle = (k: 'types' | 'dealBreakers', v: string) => set(k, b[k].includes(v) ? b[k].filter((x) => x !== v) : [...b[k], v]);
  const money = (k: 'priceMax' | 'repairsMax' | 'cashMax' | 'minCashFlow', label: string, hint?: string) => (
    <label className="field">
      <span>{label}</span>
      <NumInput blank value={b[k]} onValue={(n) => set(k, n ?? 0)} />
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
  const state = STATES.find((s) => s.code === b.state);
  const lien = b.strategy === LIEN_STRATEGY;
  // Ones ticked under another strategy that this one doesn't offer stay saved, but aren't shown.
  const shownBreakers = b.dealBreakers.filter((t) => dealBreakersFor(b.strategy, b.state || getMyState() || '').includes(t));
  // A flip is sold, not rented: no rental cash-flow target. Flips and auctions set a price to bid or pay, not a loan size.
  const flip = b.strategy === 'Fix and flip';
  const bidPrice = flip || b.strategy === 'Tax and foreclosure auctions';
  // Lien certificates only where they're sold (Arizona and Nevada), unless already chosen.
  // Lien certificates are offered where liens are sold, and for the Nevada or Arizona lien deal your plan is built
  // around (your own state may sell none).
  const lienDeal = practiceLienDeal();
  const strategies = STRATEGY_OPTIONS.filter((s) => s !== LIEN_STRATEGY || lien || liensSoldIn(b.state || mine) || !!lienDeal);
  return (
    <section id="buy-box" aria-labelledby="buybox-head">
      <h2 id="buybox-head">Your buy box: what you’re looking for</h2>
      <p>Write down your target area, property type, budget and limits. Investors call this a “buy box.” Use it to decide which properties deserve a closer look; it does not prove a property is a good deal.</p>
      {/* After a state switch, the buy box still names the old state: say so, and offer to move it. */}
      {/* Not for a lien buy box while your plan is built around a Nevada or Arizona lien deal (the note below asks for its state). */}
      {mine && b.state && b.state !== mine && !(lien && lienDeal) && (
        <p className="notice" role="status">Your buy box is for {STATES.find((x) => x.code === b.state)?.name ?? b.state}, but you’ve chosen {STATES.find((x) => x.code === mine)?.name ?? mine}.{' '}
          <button type="button" className="linkish" onClick={() => { setSwitched(b.area ? `Switched to ${STATES.find((x) => x.code === mine)?.name ?? mine}. Your area (${b.area}) was cleared: add one there.` : `Switched to ${STATES.find((x) => x.code === mine)?.name ?? mine}.`); setB({ ...b, state: mine, area: '' }); }}>Switch it to {STATES.find((x) => x.code === mine)?.name ?? mine}</button>
        </p>
      )}
      {switched && <p className="notice" role="status">{switched}</p>}
      <p className="buybox-help">Not sure of your numbers yet? That’s normal. Leave a field blank, start from an example, or work them out with <a href="#/decide">Decide</a> (your goal and budget) and <a href="#/analyze">Analyze a deal</a> (what a property costs).{' '}
        <button type="button" className="linkish" onClick={() => { if (isBlank(b) || window.confirm('Replace your buy box with the example?')) setB({ ...b, ...EXAMPLE_BUY_BOX }); }}>Show an example</button>
      </p>
      <div className="buybox-grid">
        <label className="field">
          <span>State</span>
          <select id="buybox-state" value={b.state} onChange={(e) => set('state', e.target.value)}>
            <option value="">Choose</option>
            {STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </label>
        <div className="buybox-area-cell">
        <label className="field">
          <span>Counties, cities or neighborhoods</span>
          <input id="buybox-area" type="text" maxLength={200} value={b.area} onChange={(e) => set('area', e.target.value)} />
        </label>
        {(() => {
          // Your area (from the county step or the header), offered when this is still empty, for the same state.
          const my = getMyArea();
          const cn = my?.county ? countyName(my.county) : '';
          const words = my?.county && (!b.state || b.state === my.state) ? (my.city && my.city !== cn ? `${my.city}, ${cn}` : cn) : '';
          return !b.area.trim() && words ? <p className="buybox-use-area"><button type="button" className="linkish small" onClick={() => { set('area', words); if (!b.state) set('state', my!.state); requestAnimationFrame(() => document.getElementById('buybox-area')?.focus()); }}>Use my area ({words})</button></p> : null;
        })()}
        </div>
        <label className="field strategy-field">
          <span>Strategy</span>
          <select value={b.strategy} onChange={(e) => set('strategy', e.target.value)}>
            <option value="">Choose</option>
            {strategies.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        {lien ? (
          <>
            {money('priceMax', 'Most for one certificate ($)', b.state === 'AZ' ? 'The lien amount (Arizona bids the interest rate, not a premium).' : b.state === 'NV' ? 'The certificate’s price, the amount owed (no bidding up: Clark County picks buyers by a random drawing; Washoe County’s pages describe a show of hands with numbers drawn, or a random number program; confirm it in the sale notice).*' : 'The lien amount plus any premium you’d bid.')}
            {money('cashMax', 'Cash you’ll tie up, all in ($)', 'Every certificate, plus later taxes or assessments you may pay to protect them. It can be tied up for years: whether that fits depends on your situation, finances and risk tolerance.')}
          </>
        ) : (
          <>
            <label className="field">
              <span>Bedrooms or units</span>
              <input type="text" maxLength={40} value={b.beds} onChange={(e) => set('beds', e.target.value)} placeholder="e.g. 3+ beds, or 2–4 units" />
            </label>
            {money('priceMax', 'Highest price ($)', bidPrice ? `The most you’d bid or pay, before repairs and costs (Analyze gives the walk-away price).${b.strategy === 'Tax and foreclosure auctions' ? ' Auctions want cash by their payment deadline; any loan comes afterward.' : ''}` : 'Use your own budget and financing information. Pre-approval does not guarantee a loan or show what you can comfortably afford.')}
            {money('repairsMax', 'Most repairs you’ll take on ($)', 'New investors often start with cosmetic work only.')}
            {money('cashMax', 'Cash you can put in, all in ($)', b.strategy === 'Tax and foreclosure auctions' ? 'The winning bid, fees, repairs and reserves: the whole price is due by the sale’s deadline.' : flip ? 'The price or down payment, closing costs, repairs and holding costs until it sells.' : 'Down payment, closing costs, repairs and reserves.')}
            {!flip && money('minCashFlow', b.strategy === 'Tax and foreclosure auctions' ? 'Monthly cash left if rented ($)' : 'Minimum monthly cash left from a rental ($)', 'Your cash-flow target after operating costs, loan payments and planned reserves, before income tax.')}
          </>
        )}
      </div>
      {lien && lienDeal && (b.state || mine) !== lienDeal.state && <p className="note" role="note">Your lien deal is in {stateByCode(lienDeal.state)?.name ?? lienDeal.state}, where lien certificates are sold: set this buy box’s State to {stateByCode(lienDeal.state)?.name ?? lienDeal.state} so its limits fit that sale. <button type="button" className="linkish" onClick={() => { const nm = stateByCode(lienDeal.state)?.name ?? lienDeal.state; const area = countyName(lienDeal.county); setSwitched(`Switched to ${nm}, with your lien deal’s county (${area}) as the area.`); setB({ ...b, state: lienDeal.state, area }); setTimeout(() => document.getElementById('buybox-state')?.focus(), 0); }}>Set it to {stateByCode(lienDeal.state)?.name ?? lienDeal.state}</button></p>}
      {lien && <p className="muted">A lien certificate isn’t the property: there’s no rent and nothing to repair. Your buy box is the parcels you’ll bid on, what you’ll pay, and how long your money can wait. Property types and deal breakers below describe the land behind each lien.</p>}
      {!b.strategy && suggested && <p className="roadmap-has">Decide suggested: <strong>{suggested}</strong>. <button type="button" className="linkish" onClick={() => set('strategy', suggested)}>Use it</button></p>}
      {lien && b.priceMax > 0 && b.cashMax > 0 && b.priceMax > b.cashMax && (
        <p className="caution" role="status">
          <strong>Your per-certificate limit is more than your cash.</strong> A certificate’s full price, plus any fees, is due by the sale’s payment deadline. Your {fmtMoney(b.cashMax)} can’t cover {fmtMoney(b.priceMax)} for one certificate. Lower the most for one certificate to what your cash covers, leaving room for later taxes you may pay to protect it.
        </p>
      )}
      {/* Paying cash (an auction, or Decide's "Cash only"): the whole price comes from your cash, with no loan. */}
      {!lien && b.priceMax > 0 && b.cashMax > 0 && buyCash && cashNeed > b.cashMax && (
        <p className="caution" role="status">
          <strong>{b.priceMax > b.cashMax ? 'Your price limit is more than your cash.' : 'Your price and repair limits are more than your cash.'}</strong> Your {fmtMoney(b.cashMax)} can’t cover {fmtMoney(b.priceMax)} for the {buyAuction ? 'bid' : 'price'}{b.priceMax > b.cashMax ? '' : <> plus {fmtMoney(b.repairsMax)} of repairs</>}, and holding costs come on top{buyAuction ? '' : ' (paying cash, the whole price comes from your cash)'}. Lower the {b.priceMax > b.cashMax ? 'price' : 'price or repairs'} to what your cash covers{buyAuction ? ', or line up funding that’s in hand before the sale' : ''}.
        </p>
      )}
      {!lien && !buyCash && b.priceMax > 0 && b.cashMax > 0 && loanNeed + repairsIn > b.cashMax && (
        <p className="caution" role="status">
          <strong>{repairsIn > 0 ? 'Your price and repair limits need more cash than you have.' : 'Your price limit needs more cash than you have.'}</strong> At {fmtMoney(b.priceMax)}, {pa.downPct}% down, about {pa.closingPct}% closing costs and {pa.reserveMonths} months of reserves take about {fmtMoney(Math.round(loanNeed))}{repairsIn > 0 ? <>; with {fmtMoney(repairsIn)} of repairs that’s about {fmtMoney(Math.round(loanNeed + repairsIn))}</> : ''}, more than your {fmtMoney(b.cashMax)}. Lower the price{repairsIn > 0 ? ' or the repairs' : ''}, or check a lower down payment with your lender.
        </p>
      )}
      {(() => {
        // The cash limit here was set before My plan's investable cash went down: offer the current figure.
        const now = Math.round(investorProfile().investable);
        return b.cashMax > 0 && now > 0 && b.cashMax > now ? (
          <p className="note" role="status">Your cash limit here, {fmtMoney(b.cashMax)}, is more than the {fmtMoney(now)} of investable cash My plan shows now. <button type="button" className="linkish" onClick={() => set('cashMax', now)}>Use {fmtMoney(now)}</button></p>
        ) : null;
      })()}
      <fieldset className="buybox-checks">
        <legend>Property types</legend>
        {PROPERTY_TYPE_OPTIONS.map((t) => <label key={t}><input type="checkbox" checked={b.types.includes(t)} onChange={() => toggle('types', t)} /> {t}</label>)}
      </fieldset>
      <fieldset className="buybox-checks">
        <legend>Deal breakers: I walk away if…</legend>
        {dealBreakersFor(b.strategy, b.state || getMyState() || '').map((t) => <label key={t}><input type="checkbox" checked={b.dealBreakers.includes(t)} onChange={() => toggle('dealBreakers', t)} /> {t}</label>)}
      </fieldset>
      <label className="field">
        <span>Notes</span>
        <textarea maxLength={1000} rows={3} value={b.notes} onChange={(e) => set('notes', e.target.value)} placeholder={lien ? ((b.state || getMyState()) === 'NV' ? 'e.g. the longest wait I’ll accept, and the parcels I’ll skip' : 'e.g. the lowest interest rate I’ll accept, and the counties I’ll bid in') : undefined} />
      </label>
      <div className="buybox-summary">
        <h3>My buy box</h3>
        <p>
          {lien ? `Lien certificates on ${b.types.length ? b.types.join(', ').toLowerCase() : 'any kind of parcel'}` : b.types.length ? b.types.join(', ') : b.strategy === 'Apartments and commercial property' ? 'Apartments or commercial property' : 'Any property type'}
          {b.beds && !lien ? ` (${b.beds})` : ''}
          {b.area ? ` in ${b.area}${state ? `, ${state.name}` : ''}` : state ? `, anywhere in ${state.name}` : ' in any area'}
          {b.strategy && !lien ? strategyPhrase(b.strategy) : ''}.
          {b.priceMax ? (lien ? ` Up to ${fmtMoney(b.priceMax)} for one certificate.` : ` Price up to ${fmtMoney(b.priceMax)}.`) : ''}
          {b.repairsMax && !lien ? ` Repairs up to ${fmtMoney(b.repairsMax)}.` : ''}
          {b.cashMax ? ` No more than ${fmtMoney(b.cashMax)} of my cash in it.` : ''}
          {b.minCashFlow && !lien && !flip ? ` At least ${fmtMoney(b.minCashFlow)} a month of cash flow.` : ''}
        </p>
        {shownBreakers.length > 0 && <p><strong>I walk away if:</strong> {shownBreakers.map((d) => (/^[A-Z][a-z]/.test(d) ? d.charAt(0).toLowerCase() + d.slice(1) : d)).join('; ')}.</p>}
        <div className="decide-nav">
          <button type="button" className="btn btn-secondary" onClick={() => printWith('print-buybox')}>Print</button>
          <button type="button" className="btn btn-secondary" onClick={() => downloadText('my-buy-box.txt', buyBoxText(b, state?.name))}>Download</button>
          <button type="button" className="btn btn-secondary" onClick={() => setB({ ...EMPTY_BUY_BOX })}>Clear</button>
        </div>
      </div>
      <p className="muted">Your roadmap and buy box are saved only in this browser.</p>
    </section>
  );
}

const isBlank = (b: BuyBox) => !b.area && !b.types.length && !b.strategy && !b.priceMax && !b.repairsMax && !b.cashMax && !b.minCashFlow && !b.beds && !b.dealBreakers.length && !b.notes;

function buyBoxText(b: BuyBox, stateName?: string): string {
  const money = (n: number) => (n ? fmtMoney(n) : '');
  return [
    'My buy box',
    'DeedOwl educational worksheet.',
    '',
    `State: ${stateName ?? ''}`,
    `Area: ${b.area}`,
    `Property types: ${b.types.join(', ')}`,
    ...(b.strategy === LIEN_STRATEGY
      ? [`Strategy: ${b.strategy}`, `Most for one certificate: ${money(b.priceMax)}`, `Cash I’ll tie up, all in: ${money(b.cashMax)}`]
      : [
          `Bedrooms or units: ${b.beds}`,
          `Strategy: ${b.strategy}`,
          `Highest price: ${money(b.priceMax)}`,
          `Most repairs I’ll take on: ${money(b.repairsMax)}`,
          `Cash I can put in, all in: ${money(b.cashMax)}`,
          ...(b.strategy === 'Fix and flip' ? [] : [`Least cash flow per month: ${money(b.minCashFlow)}`]),
        ]),
    `I walk away if: ${b.dealBreakers.filter((t) => dealBreakersFor(b.strategy, b.state || getMyState() || '').includes(t)).join('; ')}`,
    `Notes: ${b.notes}`,
  ]
    // A field left blank says so, instead of a bare label.
    .map((l) => (/^[^:]+: *$/.test(l) && !/^(My buy box|DeedOwl)/.test(l) ? `${l.trimEnd()} not set` : l))
    .join('\n');
}

/** Required credentials depend on the service and location; qualifications do not replace a required license. */
function licenseCheckLabel(k: keyof TeamList, state: string | null): string {
  if (k === 'inspector') return state === 'CA'
    ? 'I checked their insurance, training and a sample report (California doesn’t license home inspectors)'
    : 'I checked any required inspector license or registration, insurance, training and a sample report';
  if (k === 'lender') return 'I looked them up on NMLS Consumer Access (a state license, or a bank loan officer’s federal registration)';
  if (k === 'attorney') return 'I checked their license with the state bar';
  if (k === 'contractor') return state === 'TX'
    ? 'I checked required trade licenses, local registration and insurance (Texas has no statewide general contractor license)'
    : 'I checked required contractor or trade licenses, local registration and insurance for this work';
  if (k === 'private_lender') return 'I checked which licenses or registrations apply to this lender and loan, and verified any claimed exemption with the regulator';
  if (k === 'title') return 'I checked the required title or escrow license or registration with the appropriate regulator';
  if (k === 'cpa') return 'I checked their claimed tax credentials (CPA, enrolled agent or attorney), any required registration, and experience with my tax situation';
  if (k === 'eviction') return 'I checked the state bar license for legal advice or representation, and any required credentials for other eviction services';
  if (k === 'environmental') return 'I checked qualifications and insurance for the assessment, plus any licenses or certifications required for the specific work';
  return 'I checked the licenses or registrations required for their services, their qualifications and insurance';
}

/** The people you'll call, with what to say to each: kept, printed and downloaded with your plan. */
function TeamListSection() {
  const [myState] = useMyState();
  const [t, setT] = useState<TeamList>(() => read(TEAM_LIST_KEY, {}, cleanTeamList));
  useEffect(() => {
    write(TEAM_LIST_KEY, t);
    planChanged();
  }, [t]);
  const set = (k: keyof TeamList, patch: Partial<TeamMember>) => setT((x) => ({ ...x, [k]: { name: '', contact: '', licenseChecked: false, fees: '', ...x[k], ...patch } }));
  return (
    <section id="team" aria-labelledby="team-head">
      <h2 id="team-head">Your team</h2>
      <p>You may not need every role listed. Add the people your purchase needs and what they charge. Check any licenses or registrations required for their work and location. Where no license is required, check qualifications, experience and insurance. Experience does not replace a required license.</p>
      <ol className="team-list">
        {TEAM_ROLES.map((k) => {
          const g = proGuideByKey(k);
          const m = t[k];
          if (!g) return null;
          return (
            <li key={k} className="team-member">
              <h3><a href={`#/pros/${k}`}>{g.title}</a></h3>
              <div className="deal-fields">
                <label className="field"><span>Name and company</span><input type="text" maxLength={120} value={m?.name ?? ''} onChange={(e) => set(k, { name: e.target.value })} /></label>
                <label className="field"><span>Phone or email</span><input type="text" maxLength={160} value={m?.contact ?? ''} onChange={(e) => set(k, { contact: e.target.value })} /></label>
                <label className="field"><span>Fees</span><input type="text" maxLength={200} value={m?.fees ?? ''} onChange={(e) => set(k, { fees: e.target.value })} placeholder="What they charge, and when" /></label>
              </div>
              <label className="check"><input type="checkbox" checked={!!m?.licenseChecked} onChange={(e) => set(k, { licenseChecked: e.target.checked })} /> {licenseCheckLabel(k, myState)}</label>
              {PRO_SCRIPTS[k] && (
                <details>
                  <summary>What to say</summary>
                  <blockquote className="roadmap-script">{PRO_SCRIPTS[k].say}</blockquote>
                </details>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** How a route's steps are named in a sentence ("the auction steps"). */
const ROUTE_STEPS_WORD: Record<RoadmapPath, string> = { listing: 'listed-home', auction: 'auction', certificate: 'lien certificate' };

/** The property you're working on is bought another way than the roadmap shows (a listed home while a route you picked
 * holds, or an auction property on the agent route): its own route, else null. Lien deals aren't counted (outside
 * Arizona and Nevada the lien route follows auctions). */
function routeMismatch(d: Deal | undefined, path: RoadmapPath): RoadmapPath | null {
  // A property you passed on, or a practice analysis, isn't one you'll buy: no mismatch to point out.
  if (!d || d.practice || d.stage === 'passed') return null;
  const dp = pathForDeal(d);
  return dp !== path && dp !== 'certificate' ? dp : null;
}

/** Everything in My plan as one text file: goal, cash, buy box, roadmap and team. */
function planText(): string {
  const path = planPath();
  const steps = roadmapFor(path, practiceState());
  const done = roadmapDone();
  const status = read(STATUS_KEY, {}, cleanStatus);
  const b = read(BUYBOX_KEY, EMPTY_BUY_BOX, cleanBuyBox);
  const team = read(TEAM_LIST_KEY, {}, cleanTeamList);
  const cash = investableCash();
  const now = planNow();
  const lines = ['MY INVESTING PLAN', 'DeedOwl educational worksheet.', '', 'GOAL', read(GOAL_KEY, '', cleanGoal) || '(not written yet)', '', `NEXT STEP (${now.context})`, /* (X1p, CL15-1: the step, its “You’ll have”, then any “Also”) */ ((l) => `${l.replace(/[.?!]$/, '')}${/\?$/.test(l) ? '?' : '.'} You’ll have ${now.task.produces.replace(/\.$/, '')}.${now.task.also ? ` ${now.task.also.text}` : ''}`)(withoutAlso(now.task, now.task.label)), '', 'CASH'];
  // The estimates the cash worksheet uses (the ones you changed there, else the buy box's, else ours).
  const pa = read(ESTIMATES_KEY, null, cleanAssumptions) ?? b.priceAssumptions ?? PRICE_DEFAULTS;
  const supports = priceForCash(cash, pa);
  // The worksheet's county tax caution, in words.
  const taxNote = (() => {
    // No limit from these estimates: no price to call too high (the worksheet shows no caution then either).
    if (!Number.isFinite(supports)) return '';
    const ar = getMyArea();
    const rate = ar?.county && ar.state !== 'NV' && ar.state !== 'AZ' ? countyTaxRate(ar.state, ar.county) : null;
    // No county yet: the state's middle county, as on screen.
    const mid = !ar?.county && ar?.state && ar.state !== 'NV' && ar.state !== 'AZ' ? stateMedianTaxRate(ar.state) : null;
    if (!rate && mid !== null && mid > pa.taxInsPct - 0.4) return ` Caution: in ${stateByCode(ar!.state)?.name}, property tax alone is about ${mid.toLocaleString('en-US', { maximumFractionDigits: 2 })}% of value a year in the middle county, ${mid >= pa.taxInsPct ? 'more than' : 'nearly all of'} the ${pa.taxInsPct}% this uses for tax and insurance together, so this price is likely too high. Choosing your county gives its rate.`;
    if (!rate || !(rate.pct > pa.taxInsPct - 0.4)) return '';
    const place = /\bCity$/.test(ar!.county!) ? ar!.county : `${ar!.county} County`;
    return ` Caution: ${place}’s property tax alone is about ${rate.pct.toLocaleString('en-US', { maximumFractionDigits: 2 })}% of value a year, ${rate.pct >= pa.taxInsPct ? 'more than' : 'nearly all of'} the ${pa.taxInsPct}% this uses for tax and insurance together, so this price is likely too high.`;
  })();
  // The same as the worksheet on screen: paying cash (an auction, lien certificates, or Decide's "Cash only") has no
  // down-payment price.
  const atSale = paysCash(b.strategy).auction || path === 'certificate';
  if (cash > 0 && path === 'certificate') lines.push(`Investable cash: ${fmtMoney(cash)}. Buying lien certificates, that’s the most you’d tie up: the certificate prices and fees, paid by the county’s deadline, plus any later taxes you pay to protect them.`);
  else if (cash > 0 && paysCash(b.strategy).cash) lines.push(`Investable cash: ${fmtMoney(cash)}. Paying cash, that’s your limit for the price plus closing costs, repairs and reserves${atSale ? '; an auction wants the full amount by its payment deadline, with no loan at the sale' : ''}, so the price itself is less than ${fmtMoney(cash)}.`);
  else lines.push(cash > 0 ? `Investable cash: ${fmtMoney(cash)}. With ${pa.downPct}% down, ${pa.closingPct}% closing costs and ${pa.reserveMonths} months of reserves, it supports ${Number.isFinite(supports) ? `a price up to about ${fmtMoney(supports)}` : 'any price (these assumptions set no limit)'}.${Number.isFinite(supports) && pa.downPct < 15 && investorProfile().loan === 'yes' && !investorProfile().ownerOccupant ? ' Caution: loans for a property you won’t live in usually need 15% to 25% down,* so this price is likely too high; low-down-payment programs are for a property you live in, such as one unit of a duplex, triplex or fourplex. Ask your lender. Mortgage insurance, which most loans add with under 20% down, isn’t included either.' : Number.isFinite(supports) && pa.downPct < 25 && investorProfile().loan === 'yes' && !investorProfile().ownerOccupant && b.types.includes('Duplex to fourplex') ? ` Caution: loans for a duplex to fourplex you won’t live in usually need 25% down,* so for one of those this price is likely too high. Ask your lender.${pa.downPct < 20 ? ' Mortgage insurance, which most loans add with under 20% down, isn’t included.' : ''}` : Number.isFinite(supports) && pa.downPct < 20 ? ' Mortgage insurance, which most loans add with under 20% down, isn’t included: ask your lender for it.' : Number.isFinite(supports) && investorProfile().ownerOccupant ? ` ${pa.downPct}% down is common for an investment; a duplex, triplex or fourplex you’ll live in can need less, so replace it in the cash worksheet with your lender’s figure.` : ''}${taxNote}` : '(not worked out yet)');
  lines.push('', isBlank(b) ? 'BUY BOX: not written yet (My plan → Your buy box)' : buyBoxText(b, STATES.find((x) => x.code === b.state)?.name).replace('\nDeedOwl educational worksheet.', ''), '', `ROADMAP: ${ROADMAP_PATHS[path].label}${now.deal && !now.deal.practice ? `. Phases 1 to 3 are your own; phases 4 and later track ${now.deal.name || 'the property you’re working on'}` : ''}`);
  { const mm = routeMismatch(now.deal, path); if (mm && now.deal) lines.push(`Note: ${now.deal.name || 'the property you’re working on'} is bought ${mm === 'listing' ? 'through an agent' : 'at an auction'}, and the next step above follows that, but this plan’s cash, roadmap and team lines are for ${path === 'listing' ? 'buying a listed home' : path === 'auction' ? 'buying at an auction' : 'buying lien certificates'}. Use “Switch the roadmap” in My plan → See my full roadmap if this property is your plan.`); }
  // (The property you're working on: its own steps from phase 4 on, as My plan shows them.)
  const fd = now.deal && !now.deal.practice ? now.deal : null;
  const dk = fd ? `analyzed:${fd.id}` : '';
  const per = fd ? read(DEAL_STEPS_KEY, {}, cleanDealSteps)[dk] : undefined;
  const past = fd ? pastStage(dk) : () => false;
  const doneS = (s: RoadmapStep) => (fd && dealScoped(s) ? (per?.done ?? []).includes(s.id) || past(s) : done.includes(s.id));
  const statusS = (s: RoadmapStep) => (fd && dealScoped(s) ? per?.status[s.id] : status[s.id]);
  for (const s of steps) { const el = practiceDoneElsewhere(s.id); lines.push(`[${doneS(s) || el ? 'x' : statusS(s) === 'na' ? '-' : ' '}] ${ROADMAP_PHASES[s.phase]}: ${s.title}${el ? ` (counted done: ${PRACTICE_NAME[el]} is done)` : statusS(s) && !doneS(s) ? ` (${STEP_STATUS_LABEL[statusS(s)!]})` : ''}`); }
  lines.push('', 'TEAM');
  // The people you've chosen, with what to say to each; the roles still open on one line (a lien or auction plan
  // doesn't need the listed-home team's scripts).
  const open: string[] = [];
  // A commercial building bought through a broker or from a bank: the commercial team, as Your team shows it.
  const commercialPlan = path === 'listing' && b.strategy === 'Apartments and commercial property';
  // (The property you're working on: its own team, as its packet lists it.)
  const dealRoles: string[] | null = fd ? teamRolesFor(fd) : null;
  const core: string[] = dealRoles ?? (commercialPlan ? COMMERCIAL_OFFER_ROLES : CORE_TEAM);
  for (const k of TEAM_ROLES) {
    const m = team[k];
    const g = proGuideByKey(k);
    // Anything entered for the role counts (a contact or fees with no name yet, a credentials check).
    // Only the core team is listed as still open (the other professionals come in only for some deals).
    if (!m?.name?.trim() && !m?.contact?.trim() && !m?.fees?.trim() && !m?.licenseChecked) { if (core.includes(k) || (!dealRoles && path === 'certificate' && k === 'cpa')) open.push(g?.title ?? k); continue; }
    lines.push(`${g?.title ?? k}: ${m.name.trim() || '(name not entered)'}${m.contact ? `, ${m.contact}` : ''}${m.licenseChecked ? ', credentials checked' : ''}${m.fees ? `. Fees: ${m.fees}` : ''}`);
    // The scripts are written for a listed home's purchase: not printed on an auction or lien plan.
    if (PRO_SCRIPTS[k] && path === 'listing' && !commercialPlan) lines.push(`  What to say: ${PRO_SCRIPTS[k].say}`);
  }
  // At an auction or for lien certificates there's no agent, loan or inspection at the sale: those roles aren't listed as open.
  // (A lien certificate has no property to insure either; its team adds a tax adviser.)
  const skip = path === 'listing' ? [] : [...['agent', 'lender', 'inspector'], ...(path === 'certificate' ? ['insurance'] : [])].map((k) => proGuideByKey(k as Parameters<typeof proGuideByKey>[0])?.title ?? k);
  const openShown = dealRoles ? open : open.filter((t) => !skip.includes(t));
  if (openShown.length) lines.push(`Not chosen yet${fd ? ` (for ${fd.name || 'the property you’re working on'})` : ''}: ${openShown.join(', ')}. The Your team page shows who you need for your route and when.`);
  // A line above marked with an asterisk: say what it means, as every page's footer does.
  if (lines.some((l) => l.includes('*'))) lines.push('', ASTERISK_NOTE);
  return lines.join('\n');
}

function Worksheets() {
  const [myState] = useMyState();
  return (
    <section id="worksheets" aria-labelledby="worksheets-head">
      <h2 id="worksheets-head">Worksheets to download</h2>
      <p>Plain-text files you can print, fill in on paper, or keep with your deal notes.</p>
      <ul className="lesson-links ref-grid">
        {WORKSHEETS.map((w) => (
          <li key={w.key}>
            <button type="button" className="linkish" onClick={() => downloadText(fileName(w.title, 'txt'), worksheetText(w))}>{w.title}&nbsp;↓</button>
            <span className="muted">{dropStateLead(forStateText(myState, w.intro), myState)}</span>
          </li>
        ))}
        <li>
          <button type="button" className="linkish" onClick={() => downloadText('evidence-log.txt', logText('(property)', cleanLog({})))}>Evidence log&nbsp;↓</button>
          <span className="muted">For each thing you verify: the source, the date, what you found, what’s still open, and who handles it by when. Saved deals have one built in, under My deals.</span>
        </li>
      </ul>
    </section>
  );
}

/** Prints with a body class on, so a print rule can show one part of the page (the buy box's own Print button). */
function printWith(cls: string) {
  document.body.classList.add(cls);
  const done = () => {
    document.body.classList.remove(cls);
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}

function ProgressBackup() {
  const accountsOn = !!useSiteFeatures()?.accounts;
  const account = useAccount();
  const [msg, setMsg] = useState('');
  // Guests get their download back into a browser here; nothing is uploaded. Signed in, the account holds the work.
  const onFile = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    input.value = ''; // so choosing the same file again still works
    if (!f) return;
    if (f.size > 4_000_000) return setMsg('That file is too large to be a DeedOwl progress file.');
    let text: string;
    try {
      text = await f.text();
    } catch {
      return setMsg('That file couldn’t be read.');
    }
    const r = readBackup(text);
    if (!r.ok) return setMsg(r.error);
    const count = Object.keys(r.data).length;
    const when = r.saved ? ` saved ${new Date(r.saved).toLocaleString()}` : '';
    if (!window.confirm(`Replace your progress in this browser with this file${when} (${count} item${count === 1 ? '' : 's'})? Items in the file replace what’s here now.`)) return setMsg('Nothing was changed.');
    const n = restoreBackup(r.data);
    setMsg(`Restored ${n} item${n === 1 ? '' : 's'}. Reloading…`);
    setTimeout(() => window.location.reload(), 800);
  };
  return (
    <section id="backup" aria-labelledby="backup-head">
      <h2 id="backup-head">Download your progress</h2>
      <p>{account.account ? 'This downloads the work in your account workspace, including notes and written answers from this visit that are not saved to your account.' : 'Without an account, your work stays in this browser. Download a copy to read or keep for your records.'} Keep the file private: it may contain notes you entered.{account.account ? '' : ' To bring it back, load it here on the same or another device; nothing is sent anywhere.'}</p>
      <div className="decide-nav">
        <button type="button" className="btn" onClick={() => downloadText(`deedowl-progress-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(makeBackup()), 'application/json')}>Download my progress</button>
        {!account.account && (
          <label className="btn btn-secondary file-btn">
            Load a progress file
            <input type="file" accept="application/json,.json" onChange={(e) => onFile(e.target)} />
          </label>
        )}
        <a className="btn btn-secondary" href="#/account">{accountsOn ? 'Optional account saving' : 'Account saving (coming soon)'}</a>
      </div>
      <p role="status" aria-live="polite">{msg}</p>
    </section>
  );
}

/** Everything free in one place: the first-deal roadmap, a buy box, and the calculators and checklists. */
export default function ToolkitPage({ section }: { section?: string }) {
  const accountsReady = !!useSiteFeatures()?.accounts;
  useEffect(() => syncRoadmapCredits(), []);
  useLastActivity('#/toolkit', 'My plan');
  useEffect(() => {
    if (!section) return;
    /* (X1r, CL17-1: "Open its step in My plan" and Learn's "Continue" land on the step's own button, in view and focused) */
    /* (X1s, CL18-1, CL18-2, CL18-3: only the step's own button; a question, or a step with none, on its heading (the step's
     *  words), never another button; again when a link to it is followed from this page) */
    if (section === 'next') { const go = () => { const now = planNow();
      /* (X1s, T18-3: a ?deal= for another property, loaded directly, reloaded or reached by Back (only a click adopts it): never
       *  that other property's button; the notice "This step link is for …" with its Switch (its section opened), or else the step's heading) */
      let k = ''; try { k = new URLSearchParams(window.location.search).get('deal') ?? ''; } catch { /* no address */ }
      if (k && (!now.deal || `analyzed:${now.deal.id}` !== k)) { const note = [...document.querySelectorAll<HTMLElement>('p.caution[role="note"]')].find((e) => /^This step link is for /.test(e.textContent ?? '')); const box = note?.closest('details'); if (box && !box.open) box.open = true; focusStepButton(null, undefined, note ?? document.querySelector<HTMLElement>('.plan-now-plan .plan-now-task h3') ?? document.getElementById('plan-now-head-plan')); return; }
      focusStepButton(document.querySelector('.plan-now-plan .plan-now-actions'), now.task, document.querySelector<HTMLElement>('.plan-now-plan .plan-now-task h3') ?? document.getElementById('plan-now-head-plan')); }; const t = setTimeout(go, 80); const again = () => { if (/\/toolkit\/next$/.test(window.location.pathname)) setTimeout(go, 80); }; window.addEventListener('deedowl:navigate', again); return () => { clearTimeout(t); window.removeEventListener('deedowl:navigate', again); }; }
    const target = document.getElementById(section);
    for (let parent = target?.parentElement; parent; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    }
    target?.scrollIntoView();
  }, [section]);
  return (
    <main className="page toolkit">
      <PageHero
        title={<>My <span className="grad">plan</span></>}
        sub="Build your investing plan one step at a time. Start with the next task, then open the checklist or tools when you need more help."
      />
      {/* One panel: your goal, the next task, what it gives you and one Continue; for a saved property, its stage
          (which picks the task); the roadmap or evidence summary alongside; and the optional helper. */}
      <PlanNext variant="plan" helper={<NarrowDown config={toolkitConfig((() => { const now = planNow(); const t = now.task; return { /* (X1q, T16-1: its head, as My plan's heading shows it, never its “Also”) */ label: stepHead(t, now.deal), /* (X1s, CL18-3: "Working on <name>"'s Start → lands where Learn's Continue does: the step's own button, or its own link) */ href: now.deal && !now.deal.practice ? stepLinkHref(t) : t.href, /* (X1r, CL17-5: a property under way gets its own answer) */ deal: now.deal && !now.deal.practice ? (now.deal.name?.trim() || 'your property') : undefined }; })())} intro="Tell us where you are in the process and we’ll suggest where to start." />} />
      <details className="plan-section" open={section === 'roadmap'}><summary>See my full roadmap</summary><FirstDealRoadmap /></details>
      <details className="plan-section"><summary>Your investable cash</summary><CashWorksheet /></details>
      <details className="plan-section"><summary>Your buy box</summary><BuyBoxBuilder /></details>
      <details className="plan-section"><summary>Your team and contacts</summary><TeamListSection /></details>
      <section className="plan-download" aria-labelledby="plan-dl-head">
        <h2 id="plan-dl-head">Print or share your plan</h2>
        <p>Download a summary of your goal, budget, property preferences, checklist progress and contacts. You can keep it or share it with your agent or lender. {accountsReady ? 'Optional account saving keeps supported property work and learning progress across devices.' : 'Account saving is coming soon.'} This summary is for reading and sharing; it can’t be loaded back. To move your work to another browser, use Download my progress below.</p>
        <div className="decide-nav">
          <button type="button" className="btn" onClick={() => downloadText('my-investing-plan.txt', planText())}>Download my plan</button>
          <button type="button" className="btn btn-secondary" onClick={() => { document.querySelectorAll<HTMLDetailsElement>('.toolkit details.plan-section').forEach((d) => { d.open = true; }); window.print(); }}>Print this page</button>
        </div>
      </section>
      <details className="plan-section"><summary id="reference-head">Worksheets, paperwork and tools</summary>
      <Worksheets />
      <section id="paperwork" aria-labelledby="paperwork-head">
        <h2 id="paperwork-head">Read the paperwork</h2>
        <p>Open a document guide when you need it. Each guide explains who provides the document, what to check, and which parts you or a professional prepare.</p>
        {DOC_GUIDES.map((g) => <DocGuideView key={g.key} g={g} label={g.title} />)}
      </section>
      {TOOLKIT.map((g) => (
        <section key={g.group} id={`tools-${g.group.toLowerCase().replace(/[^a-z]+/g, '-')}`}>
          <h2>{g.group}</h2>
          <ul className="lesson-links ref-grid">
            {g.items.map((x) => (
              <li key={x.label}>
                <a href={x.href}>{x.label}&nbsp;→</a>
                <span className="muted">{x.what}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      </details>
      <ProgressBackup />
    </main>
  );
}
