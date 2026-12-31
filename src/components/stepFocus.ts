import type { PlanTask } from '../lib/dealStage';

/** X1r (CL17-1): where a link that says "on its step, press …" lands: the step's own button, in view below the sticky header
 *  and focused (with its ring), on the deal packet's "Your next action" or My plan's "Your next step". The button the step's
 *  words name (“…”) when there is one, else its main button (advance or tick), else its first action; with none, `fallback`. */
export const focusStepButton = (root: Element | null | undefined, task: Pick<PlanTask, 'produces' | 'label' | 'advance' | 'tick'> | undefined, fallback?: HTMLElement | null): boolean => {
  const buttons = [...(root?.querySelectorAll<HTMLButtonElement>('button') ?? [])].filter((b) => b.offsetParent !== null || b.getClientRects().length > 0);
  const text = (b: HTMLButtonElement) => (b.textContent ?? '').replace(/\s+/g, ' ').trim();
  const named = [...`${task?.produces ?? ''} ${task?.label ?? ''}`.matchAll(/“([^”]+)”/g)].map((m) => m[1]);
  const pick = buttons.find((b) => named.includes(text(b))) ?? buttons.find((b) => !!task && [task.advance?.label, task.tick?.label].includes(text(b))) ?? buttons[0];
  const el: HTMLElement | null | undefined = pick ?? fallback;
  if (!el) return false;
  if (el.tagName !== 'BUTTON' && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  const r = el.getBoundingClientRect();
  const top = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
  if (r.top < top || r.bottom > window.innerHeight) el.scrollIntoView({ block: 'center' });
  el.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
  return document.activeElement === el;
};

/** Whether a step has buttons of its own (on the deal packet and My plan; pages that only link to it don't show them). */
export const stepHasActions = (t: PlanTask): boolean => !!(t.advance || t.advance2 || t.tick || t.undo || t.redate || t.postpone || t.record || t.record2 || t.recordEnd || t.advanceEnd || t.answer);

/** A step link that lands on My plan's "Your next step" buttons instead of the page the step's own link opens (the roadmap,
 *  or Key dates): its `?deal=` (which property My plan opens on) is kept. */
export const planStepHref = (href: string): string => { const deal = new URLSearchParams(href.split('?')[1] ?? '').get('deal'); return `#/toolkit/next${deal ? `?deal=${encodeURIComponent(deal)}` : ''}`; };
