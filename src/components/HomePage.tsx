import { roadmapDone } from '../lib/roadmapState';
import { loadDeals } from '../lib/analyze';
import { IconBank, IconBadge, IconCalc, IconCheckList, IconFile, IconLayers, IconShield, IconStar } from './Icons';

import { PATH, useStepsSeen } from '../lib/path';
import { currentProgress, setMode, unfinished, useJourney } from '../lib/journey';
import { roadmapProgress } from '../lib/roadmapState';
import PlanNext, { ContinueButton } from './PlanNext';
import { planNow, planStarted } from '../lib/planNext';
import { navigate } from '../lib/nav';
import { taskHeadParts, withoutAlso } from '../lib/dealStage';
import { getMyState, nameYourState } from '../lib/myState';
import { ProducesText } from './StepText';


// Straight to the tools and references, for "I know the basics", in the site's order (practice, team, deals, analyze).
const EXPLORE = [
  { href: '#/playbooks', icon: <IconFile />, title: 'Sale guides', what: 'Tax, foreclosure, sheriff, HOA, IRS and bank-owned sales, by state' },
  { href: '#/practice/drills', icon: <IconCheckList />, title: 'All practice', what: 'Full practice purchases and more than 40 drills' },
  { href: '#/pros', icon: <IconBadge />, title: 'Your team', what: 'Who you need, what to ask, and how to check a license' },
  { href: '#/find-deals', icon: <IconBank />, title: 'Find deals', what: 'Official sellers and sale lists for your county' },
  { href: '#/live', icon: <IconLayers />, title: 'Live tax sales', what: 'County tax sale dates and lists, with verified parcels when we have them' },
  { href: '#/analyze', icon: <IconCalc />, title: 'Analyze a deal', what: 'Your walk-away price, with every cost' },
];

// The homepage starts with an optional choice: be guided one step at a time, or go straight to the tools. The six-
// step path below always lists everything. All of it is kept only in this browser.
export default function HomePage() {
  const seen = useStepsSeen();
  const { mode, last: lastOpened } = useJourney();
  const progress = currentProgress();
  const last = unfinished(lastOpened, progress);
  const { total } = roadmapProgress();
  // The one Continue on the site is My plan's next task (planNext.ts); the last page you had open is a plain "Back to".
  const plan = planNow();
  const continueLink = last && last.href !== plan.task.href && (
    <a className="btn big btn-secondary" href={last.href}>Back to {last.label}&nbsp;→</a>
  );

  return (
    <main className="home">
      <section className="hero simple-hero">
        <div className="hero-grid" aria-hidden />
        <div className="hero-glow" aria-hidden />
        <div className="hero-inner">
          <h1>
            Become a real estate investor, <span className="grad">step by step.</span>
          </h1>
          <p className="hero-sub">Learn it, practice it, then find and analyze real deals, from foreclosures and tax sales to bank-owned homes. You always buy from the official seller.</p>

          {!mode && (
            <div className="start-choice" role="group" aria-label="How do you want to start?">
              <button type="button" className="start-card" onClick={() => { setMode('guided'); navigate(planNow().task.href); }}>
                <strong>I’m new: guide me&nbsp;→</strong>
                <span>Your goal and cash first (2 minutes), then the first lessons, then a fictional property to practice on.</span>
              </button>
              <button type="button" className="start-card" onClick={() => setMode('explore')}>
                <strong>I know the basics: let me explore&nbsp;→</strong>
                <span>Go straight to the calculators, sale guides, deal sources and your team.</span>
              </button>
            </div>
          )}
          {!mode && continueLink && <div className="hero-ctas">{continueLink}</div>}

          {mode === 'guided' && (
            <div className="guided-next">
              {/* One row of actions, one short line of why: no stack of separate lines before the six steps. */}
              <div className="hero-ctas">
                <ContinueButton task={plan.task} dealId={plan.deal?.id} onPlan={false} label={`${planStarted(plan) ? 'Continue' : 'Start'}: ${taskHeadParts(withoutAlso(plan.task, plan.task.label), plan.deal?.name, plan.deal?.state, plan.task.headSplit)[0]}`} />
                {continueLink}
              </div>
              <p>{plan.task.key === 'practice-deal' || plan.task.key === 'decide' || plan.task.key.startsWith('lesson-') ? <><strong>{plan.context}:</strong> {plan.task.text}</> : /* (X1u, CL20-4) */ <ProducesText lead={<><strong>You’ll have:</strong> </>} produces={plan.task.produces} state={plan.deal?.state} end="." />}</p>
            </div>
          )}

          {mode === 'explore' && (
            <>
              {continueLink && <div className="hero-ctas">{continueLink}</div>}
              <ul className="explore-grid" aria-label="Go straight to">
                {EXPLORE.map((x) => (
                  <li key={x.href}>
                    <a href={x.href}>
                      <span className="explore-icon" aria-hidden>{x.icon}</span>
                      <strong>{x.title}</strong>
                      <span>{x.what}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}

          <p className="hero-foot">
            <span className="hero-trust"><IconStar /> Free, no sign-up</span>
            <span className="hero-trust"><IconShield /> Official sources first</span>
            <span className="hero-trust"><IconCheckList /> We never take bids or money</span>
            {mode && (
              <button type="button" className="linkish" onClick={() => setMode(mode === 'guided' ? 'explore' : 'guided')}>
                {mode === 'guided' ? 'Explore on your own' : 'Get guided step by step'}
              </button>
            )}
          </p>
        </div>
      </section>

      <section className="path" id="everything" aria-labelledby="path-head">
        <details open>
        <summary>Explore everything DeedOwl offers</summary>
        <h2 id="path-head">Everything, in six steps</h2>
        <ol className="path-steps">
          {PATH.map((s) => {
            const opened = seen.includes(s.key);
            return (
              <li key={s.key}>
                {/* Opening a step isn't finishing it: a visited step keeps its number and says "Visited", and only the
                    roadmap below counts real progress. */}
                <a className={`path-step${opened ? ' visited' : ''}`} href={s.href}>
                  <span className="path-n" aria-hidden>{s.n}</span>
                  <span className="path-body">
                    <strong>{s.label}</strong>
                    <span>{nameYourState(s.blurb, getMyState())}</span>
                    {opened && <span className="path-visited">Visited</span>}
                  </span>
                  <span className="path-go" aria-hidden>→</span>
                </a>
              </li>
            );
          })}
        </ol>
        </details>
        {/* My plan's next step, the same one as the Continue above and in My plan: the progress that counts. */}
        {/* Explorers asked to skip the guided start: their plan box appears once they've started a plan. */}
        {(mode !== 'explore' || roadmapDone().length > 0 || loadDeals().length > 0) && <PlanNext variant="home" />}
        <details>
        <summary>How DeedOwl counts your progress</summary>
        <p>My plan ({total} roadmap tasks) counts your real progress, and your next step comes from it. Practice and lessons build skill. A few things tick roadmap tasks for you: finishing Decide, writing your goal, the scam-warning lesson and, if your plan is to buy through an agent, finishing part 2 of the practice purchase. Practice missions are rehearsal on made-up deals, so finishing them doesn’t mean you’re ready to buy.</p>
        </details>
      </section>
    </main>
  );
}
