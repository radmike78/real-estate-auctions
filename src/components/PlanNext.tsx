import { syncRoadmapCredits } from '../lib/journey';
import AlsoNote from './AlsoNote';
import { workStorage as localStorage } from '../lib/workStorage';
import { useEffect, useState, type ReactNode } from 'react';
import '../styles/r8-plan.css';
import { loadDeals, openDeal, type Deal, type DealStage } from '../lib/analyze';
import { withoutAlso, taskHeadParts, sealedBid, nextOpenDeal, stageTasks, deadlinePassed, needsAnswerNow, pressingWeight, dealNextTask, finishedDeal, setDealStage, STAGE_STEPS, wayOf, stageHint, stageLabel, type PlanTask, stageOf, sellerName, owedAfterPass, handOffNote, listIsNext } from '../lib/dealStage';
import { EVIDENCE_AREAS, EVIDENCE_EVENT, loadLog } from '../lib/evidence';
import { PLAN_EVENT } from '../lib/myPlan';
import { OWNED_EVENT } from '../lib/owned';
import { loadPacket, sameDate, savePacket } from '../lib/dealPacket';
import TaskActions from './TaskActions';
import StepText, { ProducesText } from './StepText';
import StageSelect from './StageSelect';
import { guidedPracticeDone, practiceState, planNow, planStarted, roadmapNextStep, ROADMAP_TASK_HREF } from '../lib/planNext';
import { stepAdCategories, stepAllowsAds } from '../lib/contextAds';
import { useSpotCategories } from './AdSpot';
import { useDirectory } from './ProDirectory';
import { FixedAds, useAdShows } from './AdBoxes';
import { DECIDE_KEY, rank, type Answers } from '../lib/decide';
import { currentProgress, getMode } from '../lib/journey';
import { ROADMAP_PHASES, roadmapFor } from '../lib/roadmap';
import { DEAL_KEY } from '../lib/roadmapDeals';
import { NO_DEAL, pathForDeal, planPath, PROGRESS_EVENT, progressChanged, ROADMAP_PATH_KEY, roadmapProgress, settledFor, dropLinkedDeal } from '../lib/roadmapState';

/** The top strategy from a finished Decide quiz, so "Your goal" points forward instead of back to the quiz. */
function decidedPick(): string | null {
  if (!currentProgress().decided) return null;
  try {
    const answers = (JSON.parse(localStorage.getItem(DECIDE_KEY) ?? 'null') as { answers?: Answers } | null)?.answers;
    return answers ? rank(answers)[0]?.strategy.title ?? null : null;
  } catch { return null; }
}

const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode: not kept */
  }
};

/** Re-render when anything the next step depends on changes, here or in another tab. */
function usePlanTick() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((n) => n + 1);
    const events = [PROGRESS_EVENT, PLAN_EVENT, EVIDENCE_EVENT, OWNED_EVENT, 'deedowl:journey', 'deedowl:practice-deal', 'storage'];
    events.forEach((e) => window.addEventListener(e, on));
    return () => events.forEach((e) => window.removeEventListener(e, on));
  }, []);
}

/** The Continue button: opens where the task is done, or moves the deal on when that's the task. */
/** The plan's one Continue: it opens the task's deal or moves its stage when the task says so. `label` replaces the plain wording (the home page names the task). */
export function ContinueButton({ task, dealId, onPlan, label }: { task: PlanTask; dealId?: string; onPlan: boolean; label?: string }) {
  if (task.setStage && dealId)
    return <button type="button" className="btn big" onClick={(e) => { const box = e.currentTarget.closest('.plan-now-actions')?.parentElement; setDealStage(dealId, task.setStage!); focusTaskIn(box); }}>{label ?? 'Continue: move it on'}&nbsp;→</button>;
  if (task.openDeal && dealId) {
    const d = loadDeals().find((x) => x.id === dealId);
    if (d) return <a className="btn big" href="#/analyze" onClick={(e) => { e.preventDefault(); openDeal(d); }}>{label ?? 'Continue'}&nbsp;→</a>;
  }
  // A roadmap task opens that step in the roadmap (further down My plan), with the cursor in it.
  const step = task.key.startsWith('roadmap-') ? task.key.slice('roadmap-'.length) : '';
  const href = task.href === ROADMAP_TASK_HREF ? `#/toolkit/roadmap${step ? `?step=${encodeURIComponent(step)}` : ''}` : task.href;
  return <a className="btn big" href={href}>{label ?? 'Continue'}{task.href === ROADMAP_TASK_HREF && onPlan ? '\u00a0↓' : '\u00a0→'}</a>;
}

/**
 * The top of My plan, and its copy on the home page: your goal, the next task, what it gives you, and one Continue.
 * On My plan, the property you're working on and its stage can be changed here, with the optional "Not sure where to
 * start?" helper beside it and the roadmap or evidence summary alongside on wide screens.
 */
/** After a stage button (it goes away), the cursor goes to the new task's heading in the same card. */
const focusTaskIn = (box: Element | null | undefined) => setTimeout(() => { const h = box && document.contains(box) ? box.querySelector<HTMLElement>('h3') : null; if (h) { h.setAttribute('tabindex', '-1'); h.focus(); } }, 0);

export default function PlanNext({ variant, helper }: { variant: 'plan' | 'home'; helper?: ReactNode }) {
  // A deal just finished from here (passed or repaid): say so, so the next property's task isn't mistaken for it.
  const [finishedNote, setFinishedNote] = useState('');
  // (Which deal the note is about: it goes once that deal is moved back off Passed.)
  const [noteDeal, setNoteDeal] = useState('');
  // A finished or passed property leaves the plan: the next one comes up (one with a deadline first), with a note.
  // (The same whichever page marked it: My plan's buttons, or its deal packet.)
  const handOff = (deal: Deal) => { write(DEAL_KEY, ''); progressChanged(); const nextOne = nextOpenDeal(deal.id); const due = nextOne && (deadlinePassed(dealNextTask(nextOne)) || dealNextTask(nextOne).urgent) ? nextOne : undefined; if (nextOne) { write(DEAL_KEY, `analyzed:${nextOne.id}`); write(ROADMAP_PATH_KEY, pathForDeal(nextOne)); } else { /* (nothing else open: it stays, with its "Find your next …") */ write(DEAL_KEY, `analyzed:${deal.id}`); } setNoteDeal(deal.id); setFinishedNote(handOffNote(deal, nextOne, due)); setTimeout(() => document.getElementById('plan-finished-note')?.focus(), 0); };
  useEffect(() => {
    const k = (() => { try { return JSON.parse(localStorage.getItem(DEAL_KEY) ?? '""') as string; } catch { return ''; } })();
    const d = typeof k === 'string' && k.startsWith('analyzed:') ? loadDeals().find((x) => `analyzed:${x.id}` === k) : undefined;
    if (d && !d.practice && (stageOf(d) === 'passed' || finishedDeal(d)) && nextOpenDeal(d.id)) handOff(d);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => syncRoadmapCredits(), []);
  usePlanTick();
  const now = planNow();
  const { task, deal, stage } = now;
  const onPlan = variant === 'plan';
  const deals = onPlan ? loadDeals() : [];
  const focus = deal ? `analyzed:${deal.id}` : '';
  // A practice analysis isn't a property you work on (Analyze says so): only the one already chosen stays listed.
  // (Nor one you passed on: none of its tasks are next.)
  const choices = deals.filter((d) => (!d.practice && d.stage !== 'passed') || `analyzed:${d.id}` === focus);
  // The property My plan follows (none while a guided learner's property waits), as the roadmap below counts it.
  const prog = roadmapProgress(deal ? `analyzed:${deal.id}` : '');
  const chooseDeal = (v: string) => {
    dropLinkedDeal();
    setFinishedNote('');
    write(DEAL_KEY, v || NO_DEAL);
    // (Home has no list of deals: look it up, so the route follows the property there too.)
    const d = loadDeals().find((x) => `analyzed:${x.id}` === v);
    if (d) write(ROADMAP_PATH_KEY, pathForDeal(d));
    progressChanged();
  };
  const log = deal ? loadLog(`analyzed:${deal.id}`) : null;
  const checked = log ? EVIDENCE_AREAS.filter((a) => log.rows[a.key]?.done).length : 0;
  // Working on a property doesn't finish the groundwork: the goal, cash, buy box and payment plan still open stay in view.
  const settledOwn = settledFor('');
  // (Not on a finished deal, sold or passed: nothing is running on it.)
  // (Under contract too: the groundwork can wait while the purchase runs.)
  const finished = !!deal && (stage === 'passed' || finishedDeal(deal) || stage === 'closed' || stage === 'owned' || stage === 'contract');
  const foundations = deal && !finished ? roadmapFor(planPath(), practiceState()).filter((s) => s.phase <= 2 && !settledOwn(s)) : [];

  // The same label My plan's roadmap uses: "Next roadmap task · Get ready".
  const nextLabel = now.context.startsWith('Roadmap · ') ? `Next roadmap task · ${now.context.slice('Roadmap · '.length)}` : `Next task · ${now.context}`;

  // Another property with a passed deadline: the one that costs most if missed first (a sale that may be void), with a count.
  const pressing = loadDeals().filter((x) => x.id !== deal?.id && !x.practice && stageOf(x) !== 'passed' && !finishedDeal(x) && needsAnswerNow(dealNextTask(x)));
  const weight = (x: Deal) => pressingWeight(dealNextTask(x));
  const other = [...pressing].sort((a, b) => weight(a) - weight(b) || (dealNextTask(a).days ?? 99) - (dealNextTask(b).days ?? 99))[0];
  const otherWhat = (x: Deal) => { const t0 = dealNextTask(x); const l = /* (X1p, T15-2: never its “Also”) */ withoutAlso(t0, t0.label); /* (A sealed-bid deadline's own warnings stay whole.) */ if (sealedBid(x)) return l.replace(/([^.?!])$/, '$1.'); const at = l.indexOf(x.name); const from = at >= 0 ? at + x.name.length : 0; const m = (x.state === 'CA' ? /(?<![ap]\.m|\bCiv|\bGov|\bProc|\bJr)\. / : /(?<![ap]\.m)\. /).exec(l.slice(from)); /* (calows22, CL30-1: not inside a California citation) */ const i = m ? from + m.index : -1; return (i >= 0 ? l.slice(0, i + 1) : l).replace(/([^.?!])$/, '$1.'); };
  const otherNote = other ? <p className="caution" role="note"><strong>Another property needs {dealNextTask(other).answer && dealNextTask(other).key !== 'sid-refund' ? 'an answer' : 'your attention'}.</strong> {otherWhat(other).includes(other.name) ? '' : `${other.name}. `}{otherWhat(other)}<br /><button type="button" className="linkish" onClick={() => { chooseDeal(`analyzed:${other.id}`); setTimeout(() => focusTaskIn(document.querySelector('.plan-now-actions')?.parentElement), 0); }}>Work on it now&nbsp;→</button>{pressing.length > 1 ? <> · {pressing.length - 1} more {pressing.length === 2 ? 'property needs' : 'properties need'} your attention: <a href="#/deals">see My deals&nbsp;→</a></> : null}</p> : null;

  const side = (
    <aside className="plan-now-side" aria-labelledby={`plan-now-where-${variant}`}>
      <h3 id={`plan-now-where-${variant}`}>Where you are</h3>
      {/* My plan shows this count once, at the top of its roadmap. */}
      {variant !== 'plan' && (
        <p className="plan-now-count">
          <span><strong>{prog.done} of {prog.total}</strong> roadmap tasks done</span>
          <span className="decide-bar" role="progressbar" aria-label="Investing roadmap" aria-valuemin={0} aria-valuemax={prog.total} aria-valuenow={prog.done}><span style={{ width: `${Math.round((prog.done / Math.max(1, prog.total)) * 100)}%` }} /></span>
        </p>
      )}
      {deal && now.tasks && stage ? (
        <>
          <h4>{stageLabel(stage, deal)}: {deal.name}</h4>
          <details><summary>See all tasks in this stage</summary><ol className="plan-now-tasks">
            {now.tasks.map((t) => (
              <li key={t.key} className={t.done ? 'done' : listIsNext(t, task) ? 'now' : undefined}>
                <span className="plan-now-mark" aria-hidden>{t.done ? '✓' : /* (X1x, CL23-2: also the pay task its Payment deadline's step is working on) */ listIsNext(t, task) ? '→' : '○'}</span>
                <span>{/* (X1q, T16-1: a stage task that is Your next action never shows its “Also” here) */ withoutAlso(t, /* (X1w, T22-3: a passed Payment deadline's words, as the step that leads says them; X1x, CL23-3: short words, even while it leads) */ !t.done && t.listLabel ? t.listLabel : t.label)}{t.done && t.doneLabel ? <span className="plan-now-done-note"> ({t.doneLabel})</span> : t.done ? <span className="sr-only"> (done)</span> : listIsNext(t, task) ? <span className="sr-only"> (next)</span> : null}</span>
              </li>
            ))}
          </ol></details>
          {!finishedDeal(deal) && !['closed', 'owned'].includes(stageOf(deal)) && <p className="plan-now-evidence">Evidence: <strong>{checked} of {EVIDENCE_AREAS.length}</strong> areas checked. <a href={`#/deals/packet/${deal.id}`}>Open its deal packet&nbsp;→</a></p>}
          {!finishedDeal(deal) && ['closed', 'owned'].includes(stageOf(deal)) && <p className="plan-now-evidence"><a href={`#/deals/packet/${deal.id}`}>Open its deal packet&nbsp;→</a></p>}
        </>
      ) : (
        !onPlan && <details><summary>See all roadmap phases</summary><PhaseSummary /></details>
      )}
      {!onPlan && <p><a href="#/toolkit">Open My plan&nbsp;→</a></p>}
      {onPlan && deal && stage && <PlanStepAd deal={deal} stage={stage} inline />}
    </aside>
  );

  return (
    <section className={`plan-now plan-now-${variant}${helper ? ' with-helper' : ''}`} aria-labelledby={`plan-now-head-${variant}`}>
      <div className="plan-now-main">
        <h2 id={`plan-now-head-${variant}`}>{onPlan || now.source === 'starter' ? 'Your next step' : 'Your next real-world step'}</h2>
        <p className="plan-now-goal">
          <span className="plan-now-k">Your goal</span>
          {now.goal ? <span>{now.goal}</span> : decidedPick() ? <span>Not written yet. Decide suggests <strong>{decidedPick()}</strong>. <a href="#/toolkit/roadmap?step=goal">Put your goal in one sentence&nbsp;→</a></span> : <span>Not written yet. <a href="#/decide">Choose my goal</a> (a few questions), then write it in a sentence in your roadmap.</span>}
        </p>
        {otherNote}
        {onPlan && choices.length > 0 && (
          <div className="plan-now-deal">
            <label className="field">
              <span>Property you’re working on</span>
              <select value={focus} onChange={(e) => chooseDeal(e.target.value)}>
                <option value="">None yet (learning)</option>
                {choices.map((d) => <option key={d.id} value={`analyzed:${d.id}`}>{d.name}{d.practice ? " (practice)" : finishedDeal(d) ? ` (${stageLabel(stageOf(d), d).toLowerCase().replace(/ \((.*)\)$/, ', $1')})` : d.stage === 'passed' ? ' (passed)' : ''}</option>)}
              </select>
            </label>
            {(() => {
              // Only while a guided beginner is still learning (as My plan's next task says), and only properties
              // still being researched: a passed one isn't waiting.
              const waiting = deals.filter((d) => !d.practice && d.stage !== 'passed');
              if (focus || !waiting.length || getMode() !== 'guided' || guidedPracticeDone()) return null;
              return <p className="muted small">{waiting.length > 1 ? `Your ${waiting.length} saved properties wait` : `Your saved property, ${waiting[0].name || 'unnamed'}, waits`} while you finish the lessons and practice. Choose {waiting.length > 1 ? 'one' : 'it'} here to work on it now.</p>;
            })()}
            {deal && stage && (
              <StageSelect stage={stage} deal={deal} onMove={(st) => { setDealStage(deal.id, st); /* Passed or finished here: the next property comes up, as from the packet. */ const after = loadDeals().find((x) => x.id === deal.id); if (after && (st === 'passed' || finishedDeal(after)) && nextOpenDeal(deal.id)) handOff(after); }} />
            )}
            {deal && stage && <p className="muted plan-now-hint">{stageHint(stage, deal)}{deal.stage ? '' : ' (We worked this out from what you’ve recorded; change it if it’s wrong.)'}</p>}
          </div>
        )}
        {finishedNote && (() => { const nd = loadDeals().find((x) => x.id === noteDeal); return !nd || stageOf(nd) === 'passed' || finishedDeal(nd); })() && <p id="plan-finished-note" className="notice" role="status" tabIndex={-1}>{/* (X1n, CL13-3: "its deal packet" links to the passed deal's packet, where its last step is) */ (() => { const k = 'Its last step is still in its deal packet.'; const i = finishedNote.lastIndexOf(k); return i < 0 || !noteDeal ? finishedNote : <>{finishedNote.slice(0, i)}Its last step is still in <a href={`#/deals/packet/${noteDeal}`}>its deal packet</a>.{finishedNote.slice(i + k.length)}</>; })()}{/in Find deals\.$/.test(finishedNote) && <> <a href="#/find-deals">Open Find deals&nbsp;→</a></>}</p>}
        {owedAfterPass().filter((x) => x.id !== deal?.id).map((x) => <p key={x.id} className="caution" role="note">You passed {x.name || 'a property'} after winning it, and the payment isn’t marked paid: ask {sellerName(x.kind, x.state)} and an attorney what you may owe. <a href={`#/deals/packet/${x.id}`}>Open its deal packet&nbsp;→</a></p>)}
        <div className={`plan-now-task${task.urgent ? ' urgent' : ''}`}>
          <p className="plan-now-k">{nextLabel}</p>
          {(() => { const [head, rest] = taskHeadParts(withoutAlso(task, task.label), deal?.name, deal?.state, task.headSplit); return <><h3>{head}</h3>{rest && <p className="plan-now-detail"><StepText text={rest} state={deal?.state} /></p>}</>; })()}
          <p className="plan-now-produces">{/* (X1u, CL20-4) */}<ProducesText lead={<><strong>You’ll have:</strong> </>} produces={task.produces} state={deal?.state} end="." /></p>
          <div className="plan-now-actions">
            {!(task.answer && deal) && <ContinueButton task={task} dealId={deal?.id} onPlan={onPlan} label={planStarted(now) ? undefined : 'Start'} />}
            {deal && task.answer && /change the Sale day/.test(task.label) && <a className="btn btn-secondary" href={`#/deals/packet/${deal.id}/sale-day`}>Change {deal.name ? `${deal.name}’s` : 'its'} Sale day&nbsp;→</a>}
            {deal && <TaskActions task={task} dealId={deal.id} big edit={(f) => { const k = `analyzed:${deal.id}`; savePacket(k, f(loadPacket(k))); progressChanged(); }} after={(el, done) => { if (done) { /* It leaves the plan: the next property comes up (one with a deadline first). */ handOff(deal); } else { setFinishedNote(''); /* (stays on the deal just answered) */ write(DEAL_KEY, `analyzed:${deal.id}`); write(ROADMAP_PATH_KEY, pathForDeal(deal)); progressChanged(); focusTaskIn(el.closest('.plan-now-actions')?.parentElement); } }} />}
          </div>
          {/* (X1o, CL14-1, CL14-2: a question that waits behind the step: its own paragraph, after the step's buttons, with its own link) */}
          {/* (X1p, CL15-2: "in its deal packet" once, in the link) */ deal && task.also && <AlsoNote also={task.also} dealId={deal.id} />}
          {task.support.length > 0 && (
            <details className="plan-now-support"><summary>Help with this step</summary><p>
              <span>Helps with this:</span>{' '}
              {task.support.map((s, i) => <span key={s.href + s.label}>{i > 0 && ' · '}<a href={s.href}>{s.label}</a></span>)}
            </p></details>
          )}
        </div>
        {onPlan && deal && stage === 'contract' && wayOf(deal) === 'offer' && !(deal.kind === 'short' && !loadPacket(`analyzed:${deal.id}`).dates.some((x) => sameDate(x, 'Approval notice received') && !!x.when && x.when <= new Date().toLocaleDateString('en-CA'))) && stageTasks(deal, 'contract').some((t) => !t.done && ['deposit-sent', 'inspection-complete', 'final-financing', 'appraisal-complete', 'contract-title'].includes(t.key)) && (
          <section aria-labelledby="contract-workstreams">
            <p id="contract-workstreams"><strong>Arrange the deposit, inspection, loan and title work promptly.</strong> These tasks run together.</p><details><summary>Who does what, and when</summary>
            <p>Do not wait for one to finish before arranging the others. Your signed contract controls deadlines; ask your team to confirm them.</p>
            <div className="table-wrap"><table><caption>Who handles each part of the purchase</caption><thead><tr><th scope="col">Work</th><th scope="col">Responsible people</th><th scope="col">Checkpoint</th></tr></thead><tbody>
              <tr><th scope="row">{deal?.state === 'TX' ? 'Earnest money and any option fee' : 'Earnest money'}</th><td>You and escrow</td><td>Deliver by the contract deadline; confirm receipt</td></tr>
              <tr><th scope="row">Inspection and repair decision</th><td>You, inspector and agent</td><td>{deal?.state === 'TX' ? 'Before the inspection or option deadline' : 'Before the inspection deadline'}</td></tr>
              <tr><th scope="row">Underwriting and appraisal</th><td>You and lender</td><td>Loan and appraisal deadlines; rate-lock expiration</td></tr>
              <tr><th scope="row">Title and HOA review</th><td>You, title officer and agent or attorney</td><td>Objection and document-review deadlines</td></tr>
              <tr><th scope="row">Insurance activation</th><td>You and insurer</td><td>Proof for lender; coverage coordinated with closing</td></tr>
              <tr><th scope="row">Walkthrough and closing figures</th><td>You, agent and closing officer</td><td>Resolve discrepancies before signing</td></tr>
            </tbody></table></div>
            <p><a href={`#/deals/packet/${deal.id}/dates`}>Open this property’s deadline calendar</a>. Record the responsible person and any unresolved question in its evidence log.</p></details>
          </section>
        )}
        {deal && foundations.length > 0 && (
          <div className="plan-now-foundations" role="note">
            <details><summary>Getting ready: {foundations.length} items still open</summary>
            <ul>{foundations.map((s) => <li key={s.id}>{s.href ? <a href={s.href}>{s.title}</a> : s.title}</li>)}</ul>
            <p>{stage === 'researching' || stage === 'offer' ? 'Finish these before you offer or bid.' : 'Review these gaps with your team now; keep meeting the deadlines already running.'} Record each milestone in <a href="#/toolkit/roadmap">your roadmap</a>.</p></details>
          </div>
        )}
      </div>
      {(!onPlan || (deal && now.tasks && stage)) ? side : onPlan && now.source === 'roadmap' ? <PlanStepAd /> : null}
      {helper && <div className="plan-now-help">{helper}</div>}
    </section>
  );
}

/** My plan, beside "Your next step": one labeled ad for whoever that step says to call (contextAds.ts), buying through
 *  an agent only, never beside an official seller. */
function PlanStepAd({ deal, stage, inline = false }: { deal?: Deal; stage?: DealStage; /** Inside the "Where you are" panel, not a panel of its own. */ inline?: boolean } = {}) {
  // With a property in focus, the roadmap step for its stage (make an offer, inspect, title, insurance, close).
  const path = deal ? pathForDeal(deal) : planPath();
  const settled = settledFor(deal ? `analyzed:${deal.id}` : '');
  // The stage's first open step that names someone to call ("Find a property" names no one).
  const open = deal && stage ? roadmapFor(path, practiceState()).filter((s) => STAGE_STEPS[stage].includes(s.id) && !settled(s)) : [];
  const step = deal && stage ? open.find((s) => stepAllowsAds(s, path) && stepAdCategories(s, path).length > 0) ?? open[0] ?? null : roadmapNextStep();
  // (A commercial building's task names a commercial broker: no home-buyer agent ad beside it.)
  const cats = useSpotCategories('toolkit', step ? stepAdCategories(step, path).filter((c) => !(deal?.plan === 'commercial' && c === 'agent')) : []);
  const allowed = step && stepAllowsAds(step, path) ? cats : [];
  const { pros } = useDirectory();
  const shows = useAdShows(allowed, pros);
  if (!shows || !step) return null;
  const ad = <FixedAds spot="toolkit" key={step.id} pros={pros} categories={allowed} placeholder />;
  return inline ? ad : <div className="plan-now-side">{ad}</div>;
}

/** Without a property: the roadmap's phases, each with how many of its steps are done. */
function PhaseSummary() {
  const deals = loadDeals();
  const steps = roadmapFor(planPath(deals), practiceState());
  const followed = planNow().deal;
  const settled = settledFor(followed ? `analyzed:${followed.id}` : '');
  const phases = ([1, 2, 3, 4, 5, 6, 7] as const).map((n) => ({ n, steps: steps.filter((s) => s.phase === n) })).filter((p) => p.steps.length);
  return (
    <ol className="plan-now-phases">
      {phases.map((p) => {
        const d = p.steps.filter(settled).length;
        return (
          <li key={p.n} className={d === p.steps.length ? 'done' : undefined}>
            <span>{ROADMAP_PHASES[p.n]}</span>
            <span className="muted">{d === p.steps.length ? '✓ Done' : `${d} of ${p.steps.length}`}</span>
          </li>
        );
      })}
    </ol>
  );
}
