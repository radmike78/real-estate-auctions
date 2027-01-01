import { openDeal } from '../lib/analyze';
import { stepLinkHref } from './stepFocus';
import { planNow, planStarted } from '../lib/planNext';
import { LEARN_HEAD_WORDS, taskHeadParts, withoutAlso } from '../lib/dealStage';
import { producesLinked } from '../lib/dealPacket';
import StepText, { ProducesText } from './StepText';
import AlsoNote from './AlsoNote';
import { getMode } from '../lib/journey';
import StatePicker from './StatePicker';
import { LESSON_CHAPTER, journeyHref, lessonChapter } from '../practice/dealJourney';
import PageHero from './PageHero';
import PathNext from './PathNext';
import { LEARN_MODULES, LEARN_PATHS } from '../lib/learn';
import NarrowDown from './NarrowDown';
import { learnConfig } from '../lib/narrow';
import { useMarkStep, stepEyebrow } from '../lib/path';
import { lessonByKey } from '../lib/lessons';
import { useJourney } from '../lib/journey';
import { useMyState } from '../lib/myState';
import { guidesFor } from '../lib/playbooks';
import { STATES, stateByCode, type StateCode } from '../lib/regions';
import { oneState } from './LessonPage';
import '../styles/review-lessons.css';
import AdSpot from './AdSpot';

/**
 * Under a heading that already names the state, "Texas tax sales" reads "Tax sales" and "Most Texas home loans" reads
 * "Most home loans". Only the state's name as a describing word goes; "under Texas law" and the like stay.
 */
function withoutState(text: string, st: StateCode): string {
  const name = stateByCode(st)!.name;
  return text
    .replace(new RegExp(`^${name} (\\S)`), (_m, c: string) => c.toUpperCase())
    .replace(new RegExp(`\\b(A|a) ${name} ([aeiou])`, 'g'), '$1n $2')
    // "An Arizona homeowners association" → "A homeowners association".
    .replace(new RegExp(`\\b(A|a)n ${name} (?=[^aeiouAEIOU])`, 'g'), '$1 ')
    .replace(new RegExp(`\\b(a|A|an|An|the|The|Most|most|each|Each) ${name} (?=[a-z])`, 'g'), '$1 ');
}

/** The step-by-step sale guides, for the chosen state (or a way into each state's guides). */
function SaleGuides() {
  const [mine] = useMyState();
  const st = mine ? stateByCode(mine) : null;
  return (
    <section className="learn-path" aria-labelledby="path-guides">
      <h2 id="path-guides">{st ? `Sale guides for ${st.name}` : 'Sale guides for your state'}</h2>
      <p className="muted">How each kind of sale works, from forced sales to bank-owned homes, step by step: who sells, what you pay and when, and what can go wrong.</p>
      <ul className="lesson-list sale-guide-list">
        {st
          ? guidesFor(st.code).map((g) => (
              <li key={g.key}>
                <a className="lesson-card ready" href={`#/playbooks/${g.key}`}>
                  <span className="lesson-body"><strong>{withoutState(g.title, st.code)}</strong><span className="sale-guide-line">{withoutState(g.oneLine, st.code)}</span></span>
                  <span className="lesson-go" aria-hidden>→</span>
                </a>
              </li>
            ))
          : STATES.map((x) => (
              <li key={x.code}>
                <a className="lesson-card ready" href={`#/playbooks?state=${x.code}`}>
                  <span className="lesson-body"><strong>{x.name} sale guides</strong><span>{guidesFor(x.code).length} guides{x.code === 'NV' ? ', for Clark County' : ''}</span></span>
                  <span className="lesson-go" aria-hidden>→</span>
                </a>
              </li>
            ))}
      </ul>
    </section>
  );
}

/** Step 2 of the path: the lessons, in order. */
export default function LearnPage() {
  useMarkStep('learn');
  const { read } = useJourney();
  const [mine] = useMyState();
  const paths = LEARN_PATHS;
  const next = LEARN_MODULES.find((m) => lessonByKey(m.key) && !read.includes(m.key)) ?? LEARN_MODULES[0];
  const lesson = lessonByKey(next.key)!;
  const guidedPlan = getMode() === 'guided' ? planNow() : null;
  return (
    <main className="page">
      <PageHero
        eyebrow={<span className="eyebrow">{stepEyebrow('learn')}</span>}
        title={<>Learn <span className="grad">real estate investing</span></>}
        sub="Residential and commercial: the markets, the property types, and how deals are found, analyzed and paid for."
      />
      {guidedPlan && !guidedPlan.task.href.startsWith('#/learn/') ? (
      <section className="learn-path" aria-labelledby="learn-next">
        {/* Guided readers past the Start-here lessons: the plan's next step leads, the next lesson stays one link away. */}
        {/* (X1p, T15-2: the step without its “Also”; a question waiting behind it gets its own paragraph and link, as on My plan) */}
        {/* (X1q, T16-2, CL16-1: the heading is the step's head, split as on Home and My plan, and the rest of the step follows
            as its own paragraph; CL16-3: the “You’ll have” names its step's button, not one this page has; CL16-2: the
            “Also” after the step's button, as on every other page) */}
        {(() => { const t = guidedPlan.task; const deal = guidedPlan.deal; const label = withoutAlso(t, t.label); const [head, rest] = taskHeadParts(label, deal?.name, deal?.state, t.headSplit, /* (X1r, CL17-4) */ LEARN_HEAD_WORDS); const text = t.text ? withoutAlso(t, t.text, 'text') : ''; return <>
        {/* (X1r, CL17-4: the section heading stays short; the step's head is its own smaller heading under it, as My plan shows it, so a long head is a few lines at 360, not a block of large bold text) */}
        <h2 id="learn-next">Your next step</h2>
        <h3 className="learn-next-head">{head}</h3>
        {rest && <p><StepText text={rest} state={deal?.state} /></p>}
        <p>{!rest && text && text.replace(/\.$/, '') !== label.replace(/\.$/, '') ? text : /* (X1u, CL20-4) */ <ProducesText lead="You’ll have " produces={deal ? producesLinked(t) : t.produces} state={deal?.state} end="." />}</p>
        <a className="btn" href={/* (X1r, CL17-1; X1s, CL18-1: a property's step with an action of its own, or a question: onto it on My plan, in view and focused; any other step keeps its own link, such as the roadmap step with its instructions) */ deal ? stepLinkHref(t) : t.href} onClick={(e) => { if (t.openDeal && deal) { e.preventDefault(); openDeal(deal); } }}>{planStarted(guidedPlan) ? 'Continue' : 'Start'}&nbsp;→</a>
        {deal && t.also && <AlsoNote also={t.also} dealId={deal.id} />}
        </>; })()}
        <p className="muted">Or keep reading: <a href={`#/learn/${next.key}`}>{next.title}&nbsp;→</a></p>
      </section>
      ) : (
      <section className="learn-path" aria-labelledby="learn-next">
        <h2 id="learn-next">Your next lesson: {next.title}</h2>
        <p>You’ll learn: {oneState(lesson.takeaways[0], mine).replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase())}</p>
        <a className="btn" href={`#/learn/${next.key}`}>Read the lesson →</a>
        <p className="muted">{lesson.minutes} minutes.{LESSON_CHAPTER[next.key] && ' Then apply it to Cedar House, your fictional practice property.'}</p>
        {LESSON_CHAPTER[next.key] && (guidedPlan?.task.key.startsWith('lesson-') ? <a href={journeyHref(lessonChapter(next.key, true))}>After the Start-here lessons: try it on Cedar House →</a> : <a href={journeyHref(lessonChapter(next.key, true))}>Practice this idea →</a>)}
      </section>
      )}
      <NarrowDown config={learnConfig()} intro="Answer two quick questions and we’ll suggest which lessons to read first. Browse the lessons below, or follow your next step above." />
      <details className="plan-section" open><summary>Browse all lessons</summary>
      <section className="learn-money" aria-labelledby="learn-money">
        <div>
          <h2 id="learn-money">Before the lessons: ways to make money</h2>
          <p>Renting, flipping, BRRRR, auctions, apartments and more, each with how the money is made and what goes wrong.</p>
        </div>
        <a className="btn" href="#/learn/strategies">Compare the strategies&nbsp;→</a>
      </section>
      {paths.map((path) => (
        <section key={path.title} className="learn-path" aria-labelledby={`path-${path.keys[0]}`}>
          <h2 id={`path-${path.keys[0]}`}>{path.title}</h2>
          <p className="muted">{mine ? path.what.replace(/in your state/g, `in ${stateByCode(mine)?.name ?? 'your state'}`) : path.what}</p>
          <ol className="lesson-list" start={LEARN_MODULES.findIndex((m) => m.key === path.keys[0]) + 1}>
            {path.keys.map((k) => {
              const m = LEARN_MODULES.find((x) => x.key === k)!;
              const i = LEARN_MODULES.indexOf(m);
              const href = lessonByKey(m.key) ? `#/learn/${m.key}` : m.href;
              return (
                <li key={m.key}>
                  {href ? (
                    <a className="lesson-card ready" href={href}>
                      {/* Only lessons are numbered, so the count matches "Lesson N of M"; extras like the reading list get a plus. */}
                      <span className="lesson-n" aria-hidden>{lessonByKey(m.key) ? i + 1 : '+'}</span>
                      <span className="lesson-body">
                        <strong>{m.title}</strong>
                        <span>{oneState(m.summary, mine)}</span>
                        {(lessonByKey(m.key) || read.includes(m.key)) && (
                          <span className="lesson-meta">
                            {lessonByKey(m.key) && `${lessonByKey(m.key)!.minutes} min`}
                            {read.includes(m.key) && <> · <span className="lesson-read">✓ Read</span></>}
                          </span>
                        )}
                      </span>
                      <span className="lesson-go" aria-hidden>→</span>
                    </a>
                  ) : (
                    <div className="lesson-card">
                      <span className="lesson-n" aria-hidden>{i + 1}</span>
                      <span className="lesson-body"><strong>{m.title}</strong><span>{mine ? m.summary.replace(/in your state/g, `in ${stateByCode(mine)?.name ?? 'your state'}`) : m.summary}</span></span>
                      <span className="badge tone-info">Coming soon</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      </details>
      {/* Above the sale guides, so an ad never sits under the tax-sale, trustee and sheriff guides. */}
      <AdSpot spot="learn" />
      <details className="plan-section"><summary>{mine === 'NV' ? 'Nevada sale guides: trustee, tax, HOA, SID lien, sheriff and IRS sales, plus bank-owned homes, short sales and commercial property' : mine ? `${stateByCode(mine)?.name ?? 'Your state’s'} sale guides` : 'Sale guides for your selected state'}</summary><StatePicker label="Show rules for" /><SaleGuides /></details>
      <PathNext step="learn" />
    </main>
  );
}
