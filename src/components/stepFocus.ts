import { REDEEMED_ROW, type PlanTask } from '../lib/dealStage';

type FocusTask = Pick<PlanTask, 'produces' | 'label' | 'advance' | 'advance2' | 'tick' | 'answer' | 'wait' | 'record' | 'record2' | 'redate' | 'also'>;

/** A button for a redemption that can come at any time during the wait ("Someone redeemed it: collect the payoff", "The
 *  owner paid for …"): never the step's own action, and never an answer to the step's own question. */
const redemptionEvent = (a: PlanTask['advance2']): boolean => !!a && (a.addRow?.what === REDEEMED_ROW || /^(Someone redeemed it|The owner paid for )/.test(a.label));
const quoted = (t: FocusTask): string[] => [...`${t.produces ?? ''} ${t.label ?? ''}`.matchAll(/“([^”]+)”/g)].map((m) => m[1]);
/** The other answers to the step's own event (beside its tick or advance): "I cancelled in writing", "It hasn’t come", "I didn’t win". */
const otherAnswers = (t: FocusTask): number => [redemptionEvent(t.advance2) ? undefined : t.advance2, t.record, t.record2, t.redate].filter(Boolean).length;

/** X1s (CL18-2): a question the step's buttons answer, which the reader checks before choosing: a step marked as one, a step
 *  that says to wait first, a step whose words ask (“?”, its “Also” aside), or one with another answer beside its tick or
 *  advance that the step's words don't single out. */
export const questionStep = (t: FocusTask): boolean => {
  const own = [t.tick?.label, t.advance?.label].filter((x): x is string => !!x);
  return !!t.answer || !!t.wait || /\?/.test(t.also?.own?.label ?? t.label) || (otherAnswers(t) > 0 && !own.some((x) => quoted(t).includes(x)));
};

/** X1s (CL18-1): the step's own action: its tick or advance button (the event the step is about; the one its words name in
 *  “…” first), never a button for another event beside it ("Someone redeemed it: collect the payoff", an Undo, a postpone,
 *  another task's answer). '' for a step with none, and for a question (CL18-2). */
export const ownActionLabel = (t: FocusTask | undefined): string => {
  if (!t || questionStep(t)) return '';
  const own = [t.tick?.label, t.advance?.label].filter((x): x is string => !!x);
  return own.find((x) => quoted(t).includes(x)) ?? own[0] ?? '';
};

/** The answers a question's buttons give (a redemption that can come at any time, an Undo and a postpone aside). */
const answerCount = (t: PlanTask): number => [t.tick, t.advance, t.advance2 && !redemptionEvent(t.advance2), t.redate, t.record, t.record2].filter(Boolean).length;

/** X1r (CL17-1), X1s (CL18-1, CL18-2): where a link to the step lands (#/toolkit/next, #/deals/packet/<id>/next), on the deal
 *  packet's "Your next action" or My plan's "Your next step": in view below the sticky header and focused, with its ring.
 *  - A step with its own action: that button (ownActionLabel), never another button in `root`.
 *  - A question, or a step with no button of its own: `text`, the step's own words (its heading or paragraph, tabindex -1),
 *    scrolled so the answers below it are in view too where they fit. Never a button: one Enter press on a landing records
 *    nothing the reader hasn't chosen. */
export const focusStepButton = (root: Element | null | undefined, task: FocusTask | undefined, text?: HTMLElement | null): boolean => {
  const own = ownActionLabel(task);
  const label = (b: HTMLButtonElement) => (b.textContent ?? '').replace(/\s+/g, ' ').trim();
  const btn = own ? [...(root?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((b) => (b.offsetParent !== null || b.getClientRects().length > 0) && label(b) === own) : undefined;
  const el: HTMLElement | null | undefined = btn ?? text;
  if (!el) return false;
  if (el.tagName !== 'BUTTON' && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  const top = (document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0) + 8;
  const r = el.getBoundingClientRect();
  if (btn) { if (r.top < top || r.bottom > window.innerHeight) el.scrollIntoView({ block: 'center' }); }
  else {
    /* (the words at the top, below the header, and the answers under them on screen where they fit) */
    const acts = root?.getBoundingClientRect();
    const bottom = Math.max(r.bottom, acts && acts.height ? acts.bottom : 0);
    if (r.top < top || bottom > window.innerHeight) window.scrollBy(0, bottom - r.top <= window.innerHeight - top ? bottom - window.innerHeight + 16 : r.top - top);
    const r2 = el.getBoundingClientRect(); if (r2.top < top) window.scrollBy(0, r2.top - top);
  }
  el.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
  return document.activeElement === el;
};

/** X1s (CL18-1): whether a link to the step lands on its buttons (#/toolkit/next, #/deals/packet/<id>/next): a step with an
 *  action of its own (ownActionLabel), or a question with its answers there (on its words). Any other step keeps its own link (the roadmap
 *  step it opens, Key dates, the evidence log), as before X1r. */
export const stepHasActions = (t: PlanTask): boolean => !!ownActionLabel(t) || (questionStep(t) && answerCount(t) > 0);

/** A step link that lands on My plan's "Your next step" buttons instead of the page the step's own link opens (the roadmap,
 *  or Key dates): its `?deal=` (which property My plan opens on) is kept. */
export const planStepHref = (href: string): string => { const deal = new URLSearchParams(href.split('?')[1] ?? '').get('deal'); return `#/toolkit/next${deal ? `?deal=${encodeURIComponent(deal)}` : ''}`; };

/** X1s (CL18-3): the href a link to the step uses on pages that don't show its buttons (Learn, My plan's "Not sure where to
 *  start?"): onto its buttons on My plan when it has them, else its own link. */
export const stepLinkHref = (t: PlanTask): string => (!t.openDeal && stepHasActions(t) ? planStepHref(t.href) : t.href);
