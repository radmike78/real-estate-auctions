import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import { BeforeYouCommit } from '../components/CalculatorPage';
import { focusStepButton, ownActionLabel, planStepHref, questionStep, stepHasActions, stepLinkHref } from '../components/stepFocus';
import appSource from '../App.tsx?raw';
import toolkitSource from '../components/ToolkitPage.tsx?raw';
import learnSource from '../components/LearnPage.tsx?raw';
import dealsSource from '../components/DealsPage.tsx?raw';
import dealPacketSource from '../components/DealPacketPage.tsx?raw';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { EMPTY_PACKET, dealPacketText, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { azSafeEndWords, certEndNote, dealNextTask, stageHint, stepParas, taskHeadParts, withoutAlso, type PlanTask } from './dealStage';
import { toolkitConfig } from './narrow';

vi.mock('./pressGuard', () => ({ pressGuard: () => () => true }));

class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  get length() { return this.m.size; }
}
type Row = PacketData['dates'][number];
const row = (what: string, when = '', resolved = false, who = ''): Row => ({ what, when, who, ...(resolved ? { resolved: true } : {}) });
const COUNTY: Record<string, string> = { NV: 'Clark', CA: 'Los Angeles', AZ: 'Maricopa', UT: 'Salt Lake', TX: 'Harris' };
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string, hour = 19) => {
  const clock = `${day}T${String(hour).padStart(2, '0')}:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  const now = new Date(clock); const dd = loadDeals().find((x) => x.id === d.id)!; const p = loadPacket(`analyzed:${d.id}`);
  return { d: dd, p, now, t: dealNextTask(dd, p, now) };
};
const AZ_CT = (sale: string, rec: string, end?: Row) => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Certificate of sale recorded', rec, true), end ?? row('Redemption period ends')];
const html = (state: Deal['state'], saleKind: string, plan: string, id = 's') => parse(renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state, saleKind, dealId: id })).replace(/&nbsp;|\u00a0/g, ' '));

// The leading step kinds the reviewers seeded (CL18-1, CL18-2, CL18-3), in all five states.
const KINDS: [string, Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, Row[], string, { own: string; question: boolean; link: RegExp }][] = [
  ['AZ insure, in the wait (CL18-1 azpaid)', { id: 'a1', state: 'AZ', kind: 'court', stage: 'contract' }, [row('Sale day', '2026-05-01', true), row('Payment deadline', '2026-05-01', true)], '2026-05-05', { own: '', question: false, link: /^#\/deals\/packet\/a1\/evidence$/ }],
  ['AZ first week, in the wait (CL18-1 azbefore)', { id: 'a3', state: 'AZ', kind: 'court', stage: 'closed' }, AZ_CT('2026-05-04', '2026-05-06'), '2026-08-03', { own: '', question: false, link: /^#\/toolkit\/roadmap\?deal=analyzed%3Aa3&step=first-week$/ }],
  ['UT first week, in the wait (CL18-1 utwait)', { id: 'u1', state: 'UT', kind: 'court', stage: 'closed' }, AZ_CT('2026-12-01', '2026-12-03'), '2027-03-08', { own: '', question: false, link: /^#\/toolkit\/roadmap\?deal=analyzed%3Au1&step=first-week$/ }],
  ['NV HOA first week, in the wait', { id: 'n1', state: 'NV', kind: 'hoa', stage: 'closed' }, [row('Sale day', '2027-01-02', true), row('Payment deadline', '2027-01-02', true), row('Certificate of sale recorded', '2027-01-04', true)], '2027-01-20', { own: '', question: false, link: /^#\/toolkit\/roadmap\?deal=analyzed%3An1&step=first-week$/ }],
  ['TX insure after the deed', { id: 't2', state: 'TX', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true)], '2027-01-08', { own: '', question: false, link: /^#\/deals\/packet\/t2\/evidence$/ }],
  ['AZ certificate tick', { id: 'a2', state: 'AZ', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Certificate of sale recorded', '2027-01-07', true)], '2027-01-08', { own: 'The certificate of sale is recorded: mark it', question: false, link: /^#\/toolkit\/next/ }],
  ['AZ payment reminder', { id: 'a5', state: 'AZ', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-12', false, 'Me')], '2027-01-06', { own: 'I paid: mark it handled', question: false, link: /^#\/toolkit\/next/ }],
  ['AZ owner’s period ended (CL18-2 azafter)', { id: 'a4', state: 'AZ', kind: 'court', stage: 'closed' }, AZ_CT('2026-05-04', '2026-05-06'), '2026-11-06', { own: '', question: true, link: /^#\/toolkit\/next/ }],
  ['NV did you pay (CL18-2 nvwon)', { id: 'n2', state: 'NV', kind: 'taxSale', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-09', false, 'Me')], '2027-01-08', { own: '', question: true, link: /^#\/toolkit\/next/ }],
  ['CA court notice question (CL18-2 cawait)', { id: 'c1', state: 'CA', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true)], '2027-01-08', { own: '', question: true, link: /^#\/toolkit\/next/ }],
  ['NV inspection: finished or cancelled?', { id: 'n3', state: 'NV', kind: 'listing', stage: 'contract' }, [row('Offer accepted (Day 0)', '2026-12-20', true), row('Inspection period ends', '2027-01-02')], '2027-01-08', { own: '', question: true, link: /^#\/toolkit\/next/ }],
  ['NV sale day: won or not?', { id: 'n4', state: 'NV', kind: 'hoa', stage: 'researching' }, [row('Sale day', '2027-01-08')], '2027-01-08', { own: '', question: true, link: /^#\/toolkit\/next/ }],
];

describe('item 1 (CL18-1, MED): a link to the step never lands on another action’s button', () => {
  for (const [name, deal, dates, day, want] of KINDS) it(`${name}: its own action, or its words (X1s, CL18-1, CL18-2)`, () => {
    const r = seed({ plan: 'rent', ...deal }, dates, day);
    expect(ownActionLabel(r.t)).toBe(want.own);
    expect(questionStep(r.t)).toBe(want.question);
    expect(stepLinkHref(r.t)).toMatch(want.link);
    // (never a redemption that can come at any time, an Undo or a postpone)
    expect(ownActionLabel(r.t)).not.toMatch(/^(Someone redeemed it|The owner paid for )|Undo|postpone/i);
  });
  it('during the wait the only button is “Someone redeemed it”: no landing on /next, and the step keeps its own link (X1s, CL18-1)', () => {
    for (const [, deal, dates, day] of KINDS.slice(0, 4)) {
      const r = seed({ plan: 'rent', ...deal }, dates, day);
      expect(r.t.advance2?.label).toMatch(/^Someone redeemed it: collect the payoff/);
      expect(stepHasActions(r.t)).toBe(false);
      expect(stepLinkHref(r.t)).toBe(r.t.href);
    }
  });
  it('the old fallback is gone: no first-button pick (X1s, CL18-1)', async () => {
    const src = (await import('../components/stepFocus.ts?raw')).default as string;
    expect(src).not.toContain('buttons[0]');
    expect(src).not.toMatch(/\?\? buttons\[/);
  });
});

// A small stand-in DOM for focusStepButton (vitest runs without one here).
type El = { tagName: string; textContent: string; attrs: Record<string, string>; rect: { top: number; bottom: number; height: number }; offsetParent: unknown; focused?: boolean;
  getBoundingClientRect: () => { top: number; bottom: number; height: number }; getClientRects: () => unknown[]; hasAttribute: (k: string) => boolean; setAttribute: (k: string, v: string) => void; scrollIntoView: () => void; focus: () => void; querySelectorAll?: (s: string) => El[] };
const dom = () => {
  let active: El | null = null;
  const mk = (tagName: string, text: string, top: number): El => { const e: El = { tagName, textContent: text, attrs: {}, rect: { top, bottom: top + 40, height: 40 }, offsetParent: {}, getBoundingClientRect: () => e.rect, getClientRects: () => [e.rect], hasAttribute: (k) => k in e.attrs, setAttribute: (k, v) => { e.attrs[k] = v; }, scrollIntoView: () => {}, focus: () => { active = e; } }; return e; };
  (globalThis as unknown as { document: unknown }).document = { querySelector: () => ({ getBoundingClientRect: () => ({ bottom: 60 }) }), get activeElement() { return active; } };
  (globalThis as unknown as { window: unknown }).window = { ...(globalThis as unknown as { window: object }).window, innerHeight: 900, scrollBy: () => {} };
  return { mk, active: () => active };
};
describe('item 1 and 2: focusStepButton picks only the step’s own button, else the step’s words', () => {
  const base = { produces: '', label: '' } as PlanTask;
  it('the redemption button beside the step is never focused (X1s, CL18-1)', () => {
    const { mk, active } = dom();
    const text = mk('P', 'Your first week with 7 Elm St', 200);
    const redeemed = mk('BUTTON', 'Someone redeemed it: collect the payoff (the owner’s redemption period runs until Nov 4, 2026)', 300);
    const root = { querySelectorAll: () => [redeemed], getBoundingClientRect: () => ({ top: 290, bottom: 350, height: 60 }) } as unknown as Element;
    expect(focusStepButton(root, { ...base, label: 'Your first week with 7 Elm St', advance2: { stage: 'redeemed' as never, label: redeemed.textContent } }, text as unknown as HTMLElement)).toBe(true);
    expect(active()).toBe(text);
    expect(text.attrs.tabindex).toBe('-1');
  });
  it('the step’s own tick, not the redemption beside it (X1s, CL18-1)', () => {
    const { mk, active } = dom();
    const text = mk('P', '…', 200);
    const own = mk('BUTTON', 'The certificate of sale is recorded: mark it', 300);
    const redeemed = mk('BUTTON', 'Someone redeemed it: collect the payoff', 350);
    const root = { querySelectorAll: () => [redeemed, own], getBoundingClientRect: () => ({ top: 290, bottom: 400, height: 110 }) } as unknown as Element;
    focusStepButton(root, { ...base, label: 'The certificate of sale for 7 Elm St is recorded: mark it to go on', produces: 'Now press “The certificate of sale is recorded: mark it”', advance: { stage: 'closed' as never, label: own.textContent }, advance2: { stage: 'redeemed' as never, label: redeemed.textContent } }, text as unknown as HTMLElement);
    expect(active()).toBe(own);
  });
  it('a question lands on its words, not on an answer, even one its words name (X1s, CL18-2)', () => {
    const { mk, active } = dom();
    const text = mk('H3', 'Did you pay for 7 Elm St?', 200);
    const a = mk('BUTTON', 'I paid the winning bid: mark it handled', 300);
    const b = mk('BUTTON', 'The Treasurer gave me this date in writing', 350);
    const root = { querySelectorAll: () => [a, b], getBoundingClientRect: () => ({ top: 290, bottom: 400, height: 110 }) } as unknown as Element;
    focusStepButton(root, { ...base, answer: true, label: 'Did you pay for 7 Elm St? … say so with “The Treasurer gave me this date in writing”', tick: { label: a.textContent, row: 'Payment deadline' } }, text as unknown as HTMLElement);
    expect(active()).toBe(text);
  });
  it('the named own button missing from the page: the words, never another button (X1s, CL18-1)', () => {
    const { mk, active } = dom();
    const text = mk('P', '…', 200);
    const other = mk('BUTTON', 'Not redeemed after all? Undo', 300);
    const root = { querySelectorAll: () => [other], getBoundingClientRect: () => ({ top: 290, bottom: 350, height: 60 }) } as unknown as Element;
    focusStepButton(root, { ...base, tick: { label: 'I collected it: mark it handled', row: 'x' } }, text as unknown as HTMLElement);
    expect(active()).toBe(text);
  });
});

describe('items 1 and 7: every link uses the same landing (CL18-1, CL18-3)', () => {
  it('Learn, My deals, My plan’s NarrowDown and the same-page link (X1s)', () => {
    expect(learnSource).toContain('deal ? stepLinkHref(t) : t.href');
    expect(dealsSource).toContain('stepHasActions(t) ? planStepHref(t.href) : t.href}>Open its step in My plan');
    expect(dealsSource).toContain("stepHasActions(t) ? `#/deals/packet/${d.id}/next` : `#/deals/packet/${d.id}`");
    expect(toolkitSource).toContain('href: now.deal && !now.deal.practice ? stepLinkHref(t) : t.href');
    expect(appSource).toContain("if (/\\/next$/.test(to.split('?')[0])) { window.dispatchEvent(new CustomEvent('deedowl:navigate')); return; }");
    expect(toolkitSource).toContain("window.addEventListener('deedowl:navigate', again)");
    expect(dealPacketSource).toContain('<p id="packet-next-step" aria-live="polite">');
  });
  it('NarrowDown’s “Working on …” Start → is the step’s landing (X1s, CL18-3)', () => {
    const r = seed({ id: 'a2', state: 'AZ', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Certificate of sale recorded', '2027-01-07', true)], '2027-01-08');
    const res = toolkitConfig({ label: 'x', href: stepLinkHref(r.t), deal: '7 Elm St' }).result({ stage: 'deal' });
    expect(res[0].href).toBe(planStepHref(r.t.href));
    expect(res[1].scrollTo).toBe('roadmap');
    const w = seed({ id: 'a3', state: 'AZ', kind: 'court', stage: 'closed' }, AZ_CT('2026-05-04', '2026-05-06'), '2026-08-03');
    expect(toolkitConfig({ label: 'x', href: stepLinkHref(w.t), deal: '7 Elm St' }).result({ stage: 'deal' })[0].href).toBe('#/toolkit/roadmap?deal=analyzed%3Aa3&step=first-week');
  });
});

describe('item 3 (CC18-1): an Arizona owner’s period ending on a weekend or holiday: one end day on every surface', () => {
  const at = (day: string) => seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_CT('2026-05-01', '2026-05-05'), day);
  const kdNext = (r: ReturnType<typeof at>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')?.lines ?? []).find((l: string) => /^Next/.test(l)) ?? '';
  it('before and on the last day (Sun Nov 1, 2026): “runs until … or the next business day …*” (X1s, CC18-1)', () => {
    for (const day of ['2026-10-30', '2026-11-01']) {
      const r = at(day);
      const until = 'Nov 1, 2026, a Sunday (a holiday under Arizona law), or the next business day, Nov 2, 2026, if A.R.S. 1-303 applies*';
      expect(certEndNote(r.d, r.now)).toBe(` (the owner’s redemption period runs until ${until}, then each later lien creditor may redeem in a 5-day turn, A.R.S. 12-1282(C))`);
      expect(r.t.label).toContain(`runs until ${until}`);
      expect(kdNext(r)).toContain(`runs until ${until}`);
    }
  });
  it('the day it may still run to (Mon Nov 2): “may run to Nov 2, 2026, today*”, as the step, Key dates and Analyze (X1s, CC18-1)', () => {
    const r = at('2026-11-02');
    expect(certEndNote(r.d, r.now)).toBe(' (the owner’s redemption period’s last day, Nov 1, 2026, was a Sunday, a holiday under Arizona law, so it may run to Nov 2, 2026, today*, then each later lien creditor may redeem in a 5-day turn, A.R.S. 12-1282(C))');
    expect(certEndNote(r.d, r.now)).not.toContain('ended');
    expect(r.t.label).toContain('so it may run to the next business day, Nov 2, 2026, today');
    expect(kdNext(r)).toBe('Next: the owner’s redemption period may still run today, Nov 2, 2026: see Your next action.');
    expect(stageHint('closed', r.d)).toContain('so it may run to Nov 2, 2026, today*');
    expect(html('AZ', 'court', 'flip', 'a').text).toContain('so it may run to Nov 2, 2026, today*');
  });
  it('after that day: “ended Nov 2, 2026, to be safe*”, on the note, the step, Key dates and Analyze (X1s, CC18-1)', () => {
    for (const day of ['2026-11-03', '2026-11-12']) {
      const r = at(day);
      expect(certEndNote(r.d, r.now)).toBe(' (the owner’s redemption period ended Nov 2, 2026, to be safe* (its last day was Nov 1, 2026); then each later lien creditor may redeem in a 5-day turn, A.R.S. 12-1282(C), and the deed comes only after every turn, 12-1286(A))');
      expect(r.t.label).toMatch(/\(Nov 2, 2026, to be safe\*; its last day was Nov 1, 2026\)/);
      expect(kdNext(r)).toMatch(/\(Nov 2, 2026, to be safe\*\)/);
      expect(azSafeEndWords(r.d, r.now)).toBe('Nov 2, 2026, to be safe* (its last day was Nov 1, 2026)');
      expect(stageHint('closed', r.d)).toMatch(/^The owner’s redemption period ended on Nov 2, 2026, to be safe\* \(its last day was Nov 1, 2026\): find out whether anyone redeemed/);
      expect(html('AZ', 'court', 'flip', 'a').text).toContain('the owner’s redemption period ended on Nov 2, 2026, to be safe* (its last day was Nov 1, 2026); then each later lien creditor');
    }
  });
  it('a weekday end is unchanged, and so are other states (X1s, CC18-1)', () => {
    const w = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_CT('2026-05-04', '2026-05-06'), '2026-12-01');
    expect(certEndNote(w.d, w.now)).toBe(' (the owner’s redemption period ended Nov 4, 2026; then each later lien creditor may redeem in a 5-day turn, A.R.S. 12-1282(C), and the deed comes only after every turn, 12-1286(A))');
    expect(azSafeEndWords(w.d, w.now)).toBe('');
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_CT('2026-05-01', '2026-05-05'), '2026-11-02');
    expect(certEndNote(u.d, u.now)).toMatch(/* (X1u, CL20-3: a past end says ended) */ /^ \(the redemption period ended [A-Z][a-z]{2} \d+, 2026\)$/);
    expect(azSafeEndWords(u.d, u.now)).toBe('');
  });
});

describe('items 4, 5 and 8 (CC18-2, CC18-3, CL18-4): the record boxes', () => {
  const box = (deal: Partial<Deal> & { state: Deal['state']; kind: Deal['kind'] }, plan: string, dates: Row[] = [row('Sale day', '2026-12-01', true)]) => { seed({ id: 's', stage: 'passed', ...deal }, dates, '2027-01-08'); return html(deal.state, deal.kind, plan).text; };
  it('a win passed with no payment on record: the certificate and the deed only “if you paid” (X1s, CC18-2)', () => {
    const t = box({ state: 'AZ', kind: 'court', passedFrom: 'won' }, 'rent');
    expect(t).toContain(/* (X1u, CC20-1: “If you paid” once, with the buy-back price) */ 'If you paid, you got a certificate of sale first, and the buy-back price was your price plus 8%');
    expect(t).toContain('The sheriff’s deed could come only after every period (12-1286).');
    expect(box({ state: 'NV', kind: 'trustee', passedFrom: 'won' }, 'flip')).toContain('but a challenge window applied if you paid: 30 days after the trustee’s deed was recorded');
    expect(box({ state: 'AZ', kind: 'trustee', passedFrom: 'won' }, 'flip')).toContain('trustee’s sale: if you paid, the trustee’s deed conveyed the title');
    expect(box({ state: 'CA', kind: 'hoa', passedFrom: 'won' }, 'flip')).toContain('If you paid, the trustee’s deed came after that period, if no one redeemed (CCP 729.080(a)).');
    expect(box({ state: 'TX', kind: 'hoa', passedFrom: 'won' }, 'flip')).toContain('If you paid, you got the deed first, but until the period ended you could sell it');
  });
  it('a win marked paid, or a deal owned: as a fact (X1s, CC18-2)', () => {
    expect(box({ state: 'AZ', kind: 'court', passedFrom: 'won' }, 'rent', [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true)])).toContain('. You got a certificate of sale first, and the sheriff’s deed could come only after every period (12-1286).');
    expect(box({ state: 'AZ', kind: 'court', passedFrom: 'owned' }, 'rent')).toContain('. You got a certificate of sale first, and');
    expect(box({ state: 'NV', kind: 'trustee', passedFrom: 'owned' }, 'flip')).toContain('but a challenge window applied: 30 days after');
  });
  it('“you” throughout, never “the buyer” beside it (X1s, CL18-4)', () => {
    for (const [st, kind] of [['NV', 'court'], ['NV', 'hoa'], ['NV', 'taxSale'], ['UT', 'irs'], ['CA', 'trustee'], ['CA', 'taxSale'], ['CA', 'hoa'], ['AZ', 'court'], ['UT', 'court'], ['TX', 'taxSale'], ['TX', 'hoa']] as const) for (const from of ['won', 'owned'] as const) {
      const t = box({ state: st, kind, passedFrom: from }, 'rent');
      expect(t, `${st} ${kind} ${from}`).not.toMatch(/\bthe buyer\b|buyer’s/);
    }
    expect(box({ state: 'AZ', kind: 'court', passedFrom: 'owned' }, 'rent')).toContain('The price was your price plus 8%, plus the taxes and assessments you paid, with interest (A.R.S. 12-1282, 12-1285). Rents you collected meanwhile were yours, credited against that price;');
  });
  it('CA trustee: the 2027 change only for a sale from 2027, in the past tense (X1s, CC18-3)', () => {
    expect(box({ state: 'CA', kind: 'trustee', passedFrom: 'owned' }, 'rent', [row('Sale day', '2026-11-01', true)])).not.toContain('January 1, 2027');
    expect(box({ state: 'CA', kind: 'trustee', passedFrom: 'owned' }, 'rent', [row('Sale day', '2027-01-04', true)])).toContain('(Civil Code 2924m). From January 1, 2027, the wait covered sales under a first deed of trust or mortgage.');
    expect(box({ state: 'CA', kind: 'trustee', passedFrom: 'owned' }, 'rent', [])).toContain('From January 1, 2027, the wait covered sales');
    expect(box({ state: 'CA', kind: 'trustee', passedFrom: 'owned' }, 'rent', [])).not.toContain('this covers sales');
  });
  it('CA court: “it was 3 months if it did” (X1s, CC18-3)', () => {
    seed({ id: 's', state: 'CA', kind: 'court', stage: 'passed', passedFrom: 'won' }, [row('Sale day', '2026-12-01', true), row('Notice of sale: sold subject to redemption', '', true, 'Me'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '', true, 'Me')], '2027-01-08');
    const t = html('CA', 'court', 'rent').text;
    expect(t).toContain('so the deal packet planned for the longer period, 1 year (it was 3 months if it did; CCP 729.010, 729.030). If you paid, you got a certificate of sale first (CCP 729.040).');
    expect(t).not.toContain('(it’s 3 months if it did;');
  });
});

describe('item 6 (CC18-4): Arizona court, won and not yet paid: the payment deadline only (A.R.S. 12-1624)', () => {
  it('the stage line (X1s, CC18-4)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-12', false, 'Me')], '2027-01-06');
    // (X1v, CC21-2: the row is the site's own count, the 5th working day after the sale: the line names it, asterisked)
    expect(stageHint('contract', r.d)).toBe('The payment deadline is running: 5 working days after the sale (Jan 12, 2027*), unless the sheriff agrees in writing to more time (A.R.S. 12-1624). Then wait for the sheriff’s certificate of sale.');
    expect(stageHint('contract', r.d)).not.toMatch(/recording/);
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-12', false, 'Me')], '2027-01-06');
    expect(stageHint('contract', u.d)).toBe('Payment and recording deadlines are running.');
  });
});

describe('item 9 (CL18-5): the Arizona owner’s-period step in short paragraphs, every word kept', () => {
  for (const [day, sale, n] of [['2026-11-12', '2026-05-04', 3], ['2026-11-03', '2026-05-01', 3], ['2026-11-02', '2026-05-01', 4]] as const) it(`${day}: ${n} paragraphs under the head (X1s, CL18-5)`, () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_CT(sale, '2026-05-06'), day);
    const label = withoutAlso(r.t, r.t.label);
    const [, rest] = taskHeadParts(label, r.d.name, r.d.state, r.t.headSplit);
    const paras = stepParas(rest, 'AZ');
    expect(paras.length).toBe(n);
    expect(paras.join(' ')).toBe(rest);
    expect(paras[paras.length - 1]).toMatch(/^If no one redeemed and no creditor still can, mark it handled and ask for the deed/);
    expect(paras[paras.length - 2]).toMatch(/^If the owner or a creditor demanded in writing, before the period ended, a sworn statement of the rents you received/);
    expect(stepParas(label, 'AZ').join(' ')).toBe(label);
    for (const p of paras) expect(p.split(/\s+/).length).toBeLessThanOrEqual(70);
    expect(dealPacketText(r.d, r.p, r.now)).toContain(label.slice(0, 60));
  });
});

describe('item 10 (T18-1): a second-outcome button is never the step’s action', () => {
  it('“The owner paid … collect it” or “Someone redeemed it” alone: no /next link, the step’s own href (X1s, T18-1)', () => {
    for (const [label, href, other] of [['Track 7 Elm St’s payoff, interest and later taxes', '#/toolkit/roadmap?deal=analyzed%3Ad&step=c-hold', 'The owner paid for 7 Elm St: collect it from the county treasurer'], ['The deed date you entered for 7 Elm St: move it in Key dates', '#/deals/packet/d/dates', 'Someone redeemed it: collect the payoff'], ['Get an answer to: Is it occupied?', '#/deals/packet/d/evidence', 'Someone redeemed it: collect the payoff (the redemption period runs until Jan 25, 2027)']] as const) {
      const t = { label, href, produces: '', advance2: { stage: 'redeemed', label: other } } as unknown as PlanTask;
      expect(ownActionLabel(t)).toBe('');
      expect(stepHasActions(t)).toBe(false);
      expect(stepLinkHref(t)).toBe(href);
    }
  });
});

describe('item 11 (T18-3): a ?deal= for another property on /toolkit/next', () => {
  it('lands on the “This step link is for …” notice or the heading, never that property’s button (X1s, T18-3)', () => {
    expect(toolkitSource).toContain("if (k && (!now.deal || `analyzed:${now.deal.id}` !== k)) { const note = [...document.querySelectorAll<HTMLElement>('p.caution[role=\"note\"]')].find((e) => /^This step link is for /.test(e.textContent ?? '')); const box = note?.closest('details'); if (box && !box.open) box.open = true; focusStepButton(null, undefined, note ??");
  });
});
