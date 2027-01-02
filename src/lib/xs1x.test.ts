import { describe, expect, it, vi } from 'vitest';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import AnalyzePage from '../components/AnalyzePage';
import planNextSource from '../components/PlanNext.tsx?raw';
import TaskActions from '../components/TaskActions';
import { CURRENT_KEY, loadDeals, saveDeals, type Deal } from './analyze';
import { dealPacketText, nextActionShown, overdueIntro, EMPTY_PACKET, loadPacket, savePacket, type PacketData } from './dealPacket';
import { azPayCase, dealNextTask, listIsNext, stageHint, stageTasks, stepParas, type PlanTask } from './dealStage';

vi.mock('./pressGuard', () => ({ pressGuard: () => () => true }));
vi.mock('../data/live', () => ({ useLiveFeed: () => ({ result: null }), useProperties: () => ({ properties: [], loading: false }) }));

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
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {}, location: { hash: '', pathname: '/', search: '' } };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  const now = new Date(clock); const dd = loadDeals().find((x) => x.id === d.id)!; const p = loadPacket(`analyzed:${d.id}`);
  return { d: dd, p, now, t: dealNextTask(dd, p, now) };
};
type R = ReturnType<typeof seed>;
const again = (r: R) => { const p = loadPacket(`analyzed:${r.d.id}`); const d = loadDeals().find((x) => x.id === r.d.id)!; return { d, p, now: r.now, t: dealNextTask(d, p, r.now) }; };
const analyze = (r: R) => { localStorage.setItem(CURRENT_KEY, JSON.stringify(r.d)); return parse(renderToStaticMarkup(createElement(AnalyzePage))).text.replace(/\u00a0/g, ' '); };
const list = (r: R) => stageTasks(r.d, r.d.stage, r.p, r.now);
const payTask = (r: R) => list(r).find((t) => t.key === 'ev-terms')!;
/** The stage list's pay task as My plan's “See all tasks” shows it (PlanNext: listLabel on an open task, else label), with its mark. */
const listed = (r: R) => ((t) => `${t.done ? '✓' : listIsNext(t, r.t) ? '→' : '○'} ${!t.done && t.listLabel ? t.listLabel : t.label}`)(payTask(r));
const btns = (t: PlanTask) => [t.redate?.label, t.tick?.label, t.advance?.label, t.advance2?.label].filter(Boolean);
/** Presses the task's button with this label, as the packet and My plan do (TaskActions is called as a function). */
const press = (r: R, task: PlanTask, label: string) => {
  const key = `analyzed:${r.d.id}`;
  const edit = (f: (p: PacketData) => PacketData) => savePacket(key, f(loadPacket(key)));
  const root = TaskActions({ task, dealId: r.d.id, edit, after: () => {} }) as ReactElement<{ children: ReactNode }>;
  const b = ([] as ReactNode[]).concat(root.props.children).filter((c): c is ReactElement<{ children: ReactNode; onClick: (e: unknown) => void }> => isValidElement(c)).find((x) => x.props.children === label);
  expect(b, `no “${label}” button`).toBeTruthy();
  b!.props.onClick({ currentTarget: {} });
};

const AZC = { id: 'a', state: 'AZ' as const, kind: 'court' as const, stage: 'contract' as const };
const SALE = [row('Sale day', '2027-01-05', true)];
const PAY = (when: string, who = '') => row('Payment deadline', when, false, who);
const NO_AGREE = 'If the sheriff didn’t agree to it in writing, contact the sheriff’s civil office and an attorney today.';
const LATER_ONLY = 'a later day applies only if the sheriff agreed to it in writing (A.R.S. 12-1624)*.';
const payRows = (r: R) => loadPacket(`analyzed:${r.d.id}`).dates.filter((x) => x.what === 'Payment deadline');

// A.R.S. 12-1624: "… within five working days after the sale, the officer shall immediately offer the property to the second
// highest bidder … The five day deadline set forth herein may be extended if agreed upon in writing by the officer conducting
// the sale." 1-243(A): the first day excluded, the last included. 1-301: the holidays. Sale Tue Jan 5, 2027 → count Tue Jan 12.
describe('the one case helper (azPayCase): none / counted / earlier / later, before / between / after', () => {
  it('decides every case from the current Sale day', () => {
    const c = (rows: Row[], day: string) => ((r) => azPayCase(r.d, r.p, r.now))(seed(AZC, rows, day));
    expect(c(SALE, '2027-01-08')).toMatchObject({ rel: 'none', at: 'before', count: '2027-01-12' });
    expect(c(SALE, '2027-01-13')).toMatchObject({ rel: 'none', at: 'after' });
    expect(c([...SALE, PAY('2027-01-12', 'Me')], '2027-01-12')).toMatchObject({ rel: 'counted', at: 'before' });
    expect(c([...SALE, PAY('2027-01-09')], '2027-01-10')).toMatchObject({ rel: 'earlier', at: 'between' });
    expect(c([...SALE, PAY('2027-01-15')], '2027-01-14')).toMatchObject({ rel: 'later', at: 'between' });
    expect(c([...SALE, PAY('2027-01-15')], '2027-01-16')).toMatchObject({ rel: 'later', at: 'after' });
    expect(c([row('Sale day', '2027-01-04', true), PAY('2027-01-12', 'Me')], '2027-01-08')).toMatchObject({ rel: 'later', at: 'before', count: '2027-01-11' });
    expect(c([...SALE, row('Payment deadline', '', true, 'Me')], '2027-01-08')).toBeUndefined();
  });
});

describe('item 1a (CC23-3, CL23-1): a row on another day than the count, neither passed: “Enter <count> as the Payment deadline” re-dates it', () => {
  it('the button row left behind when the Sale day was corrected earlier: offered beside “I paid”, and re-dates the one row', () => {
    const r = seed(AZC, [row('Sale day', '2027-01-04', true), PAY('2027-01-12', 'Me')], '2027-01-08');
    for (const t of [r.t, payTask(r)]) expect(btns(t)).toEqual(['Enter Jan 11, 2027 as the Payment deadline', 'I paid: mark it handled']);
    press(r, r.t, 'Enter Jan 11, 2027 as the Payment deadline');
    expect(payRows(r)).toHaveLength(1);
    expect(payRows(r)[0]).toMatchObject({ what: 'Payment deadline', when: '2027-01-11', who: 'Me' });
    expect(payRows(r)[0].resolved).toBeFalsy();
    const after = again(r);
    expect(after.t.label).toBe('Pay for 7 Elm St by its payment deadline (Jan 11, 2027), in 3 days. That’s the 5th working day after the sale (A.R.S. 12-1624)*; confirm the day with the sheriff’s civil office*. Mark it paid once you have.');
    expect(after.t.redate).toBeUndefined();
  });
  it('a typed later or earlier row too (who blank becomes “Me”); the Sale day corrected later', () => {
    for (const [rows, day, want] of [
      [[...SALE, PAY('2027-01-15')], '2027-01-06', 'Jan 12'],
      [[...SALE, PAY('2027-01-09')], '2027-01-06', 'Jan 12'],
      [[row('Sale day', '2027-01-07', true), PAY('2027-01-12', 'Me')], '2027-01-08', 'Jan 14'],
    ] as [Row[], string, string][]) {
      const r = seed(AZC, rows, day);
      expect(r.t.redate?.label).toBe(`Enter ${want}, 2027 as the Payment deadline`);
      press(r, r.t, `Enter ${want}, 2027 as the Payment deadline`);
      expect(payRows(r)).toHaveLength(1);
      expect(payRows(r)[0].who).toBe('Me');
      expect(again(r).t.label).toContain('That’s the 5th working day after the sale (A.R.S. 12-1624)*');
    }
  });
  it('not offered once either day has passed, nor for the counted row', () => {
    for (const [rows, day] of [[[...SALE, PAY('2027-01-15')], '2027-01-13'], [[...SALE, PAY('2027-01-09')], '2027-01-10'], [[...SALE, PAY('2027-01-12', 'Me')], '2027-01-08'], [[...SALE, PAY('2027-01-15')], '2027-01-16']] as [Row[], string][]) {
      const r = seed(AZC, rows, day);
      expect(r.t.redate, day).toBeUndefined();
      expect(payTask(r).redate, day).toBeUndefined();
    }
  });
});

describe('item 1b (CC23-3, CL23-1): a later row once the count has passed', () => {
  it('still open: the step, the packet/download note and Analyze name both days and say what to do without the sheriff’s written agreement', () => {
    const r = seed(AZC, [row('Sale day', '2027-01-04', true), PAY('2027-01-12', 'Me')], '2027-01-12');
    const count = 'The 5th working day after the sale was Jan 11, 2027*; ';
    expect(r.t.label).toBe(`Pay for 7 Elm St by its payment deadline (Jan 12, 2027), today. ${count}${LATER_ONLY} ${NO_AGREE} Mark it paid once you have.`);
    expect(stepParas(r.t.label, 'AZ')).toHaveLength(2);
    expect(nextActionShown(r.d, r.p, r.now)).toContain(NO_AGREE);
    const od = `You won the bid, and your Payment deadline is Jan 12, 2027. ${count}${LATER_ONLY} ${NO_AGREE}`;
    expect(overdueIntro(r.d)).toBe(od);
    expect(dealPacketText(r.d, r.p, r.now)).toContain(`NOW: ${od}`);
    expect(analyze(r)).toContain(od);
    expect(stageHint('contract', r.d)).toBe('The 5th working day after the sale was Jan 11, 2027*; your later Payment deadline (Jan 12, 2027) holds only if the sheriff agreed to it in writing (A.R.S. 12-1624)*. Then wait for the sheriff’s certificate of sale.');
  });
  it('once the later row itself has passed: the count* named too, never the generic text that drops it', () => {
    const r = seed(AZC, [row('Sale day', '2027-01-04', true), PAY('2027-01-12', 'Me')], '2027-01-13');
    expect(r.t.label).toBe('Did you pay for 7 Elm St? Your Payment deadline was Jan 12, 2027; the 5th working day after the sale was Jan 11, 2027*. If you haven’t paid, contact the sheriff’s civil office and an attorney today.');
    expect(btns(r.t)).toEqual(['I paid: mark it handled', 'I didn’t pay in time: mark it passed']);
    const od = 'You won the bid, and it isn’t marked paid. Your Payment deadline was Jan 12, 2027; the 5th working day after the sale was Jan 11, 2027*: mark it handled in Key dates if you paid, or contact the sheriff’s civil office and an attorney now.';
    expect(overdueIntro(r.d)).toBe(od);
    expect(dealPacketText(r.d, r.p, r.now)).toContain(`NOW: ${od}`);
    expect(analyze(r)).toContain(od.replace('mark it handled in Key dates', 'mark it handled in its deal packet’s Key dates'));
  });
});

describe('items 2 and 3 (CC23-1, CC23-2): the two legal judgments carry their own asterisk', () => {
  it('“so the last day to pay may be then*”', () => {
    const r = seed(AZC, [...SALE, PAY('2027-01-09')], '2027-01-10');
    expect(r.t.label).toContain('the 5th working day after the sale is Jan 12, 2027*, so the last day to pay may be then* (A.R.S. 12-1624).');
  });
  it('“a later day applies only if…*” on the step and Analyze, and the stage line’s “holds only if…*”', () => {
    const r = seed(AZC, [...SALE, PAY('2027-01-15')], '2027-01-06');
    expect(r.t.label).toContain(`The 5th working day after the sale is Jan 12, 2027*; ${LATER_ONLY} Mark it paid once you have.`);
    expect(analyze(r)).toContain(`then mark it paid in its deal packet. The 5th working day after the sale is Jan 12, 2027*; ${LATER_ONLY}`);
    const past = seed(AZC, [...SALE, PAY('2027-01-15')], '2027-01-13');
    expect(stageHint('contract', past.d)).toContain('holds only if the sheriff agreed to it in writing (A.R.S. 12-1624)*.');
  });
});

describe('item 4 (CL23-4): after “I didn’t pay in time”, the stage line names both days, as the step did', () => {
  it('between, after, and a later row; a counted row or no row keeps “You didn’t pay by the deadline”', () => {
    const P = { ...AZC, stage: 'passed' as const, passedFrom: 'won' as const };
    const h = (rows: Row[], day: string) => stageHint('passed', seed(P, rows, day).d);
    const rest = ' Ask the sheriff’s civil office and an attorney what you may owe. Find your next property when you’re ready.';
    expect(h([...SALE, PAY('2027-01-09')], '2027-01-11')).toBe(`You marked the payment not made. Your Payment deadline was Jan 9, 2027; the 5th working day after the sale is Jan 12, 2027*.${rest}`);
    expect(h([...SALE, PAY('2027-01-09')], '2027-01-13')).toBe(`You marked the payment not made. Your Payment deadline was Jan 9, 2027; the 5th working day after the sale was Jan 12, 2027*.${rest}`);
    expect(h([...SALE, PAY('2027-01-15')], '2027-01-16')).toBe(`You marked the payment not made. Your Payment deadline was Jan 15, 2027; the 5th working day after the sale was Jan 12, 2027*.${rest}`);
    expect(h([...SALE, PAY('2027-01-12', 'Me')], '2027-01-13')).toBe(`You didn’t pay by the deadline (Jan 12, 2027).${rest}`);
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'passed', passedFrom: 'won' }, [...SALE, PAY('2027-01-09')], '2027-01-11');
    expect(stageHint('passed', u.d)).toMatch(/^You didn’t pay by the deadline \(Jan 9, 2027\)\./);
  });
});

describe('item 5 (CL23-2): “See all tasks” marks the pay task next while its Payment deadline’s step leads, at any distance', () => {
  it('every state: a row 3 days out and a passed row', () => {
    const cases: [Deal['state'], Deal['kind']][] = [['NV', 'trustee'], ['NV', 'hoa'], ['CA', 'trustee'], ['UT', 'court'], ['TX', 'trustee'], ['AZ', 'trustee'], ['AZ', 'court']];
    for (const [state, kind] of cases) for (const [when, day] of [['2027-01-15', '2027-01-12'], ['2027-01-09', '2027-01-14'], ['2027-01-25', '2027-01-06']]) {
      const r = seed({ id: 's', state, kind, stage: 'contract' }, [...SALE, PAY(when)], day);
      expect(listed(r), `${state} ${kind} ${day}`).toMatch(/^→ /);
      expect(list(r).filter((t) => listIsNext(t, r.t)), `${state} ${kind} ${day}`).toHaveLength(1);
    }
  });
  it('a done pay task is never next; PlanNext uses the rule for the mark and “(next)”', () => {
    const r = seed(AZC, [...SALE, row('Payment deadline', '2027-01-12', true, 'Me')], '2027-01-08');
    expect(listed(r)).toBe('✓ Pay for 7 Elm St as the sale requires.');
    expect(planNextSource.match(/listIsNext\(t, task\)/g)).toHaveLength(3);
  });
});

describe('item 6 (CL23-3): the Arizona sheriff’s-sale list item is short in every case', () => {
  it('no row, a row, between, late, a later row', () => {
    const cases: [Row[], string, string][] = [
      [SALE, '2027-01-08', '→ Pay for 7 Elm St by Jan 12, 2027*.'],
      [SALE, '2027-01-13', '→ Did you pay for 7 Elm St? The 5th working day after the sale was Jan 12, 2027*.'],
      [[...SALE, PAY('2027-01-12', 'Me')], '2027-01-08', '→ Pay for 7 Elm St by its payment deadline (Jan 12, 2027). The 5th working day after the sale is Jan 12, 2027*.'],
      [[...SALE, PAY('2027-01-09')], '2027-01-10', '→ Did you pay for 7 Elm St? The 5th working day after the sale is Jan 12, 2027*.'],
      [[...SALE, PAY('2027-01-09')], '2027-01-13', '→ Did you pay for 7 Elm St? The 5th working day after the sale was Jan 12, 2027*.'],
      [[...SALE, PAY('2027-01-15')], '2027-01-14', '→ Pay for 7 Elm St by its payment deadline (Jan 15, 2027). The 5th working day after the sale was Jan 12, 2027*.'],
      [[...SALE, PAY('2027-01-15')], '2027-01-16', '→ Did you pay for 7 Elm St? The 5th working day after the sale was Jan 12, 2027*.'],
    ];
    for (const [rows, day, want] of cases) {
      const r = seed(AZC, rows, day);
      expect(listed(r), day).toBe(want);
      expect(want.split(/\s+/).length).toBeLessThanOrEqual(25);
    }
  });
  it('the pay task’s own words (the step) and the done words are unchanged', () => {
    const r = seed(AZC, SALE, '2027-01-08');
    expect(payTask(r).label).toBe(r.t.label);
    expect(r.t.label).toMatch(/^Pay for 7 Elm St by Jan 12, 2027\*\. An Arizona sheriff’s sale is paid in full/);
  });
});

describe('item 7a (T23-1): a later own “Payment deadline” reminder after the sale’s row has passed', () => {
  it('the late step points to the sale’s row instead of asking to enter a day already typed', () => {
    const own = { what: 'Payment deadline', when: '2027-01-19', who: 'The sheriff', own: true } as Row;
    const r = seed(AZC, [...SALE, PAY('2027-01-12', 'Me'), own], '2027-01-13');
    expect(r.t.label).toContain('If you haven’t paid, contact the sheriff’s civil office and an attorney today. You typed a later payment date on your own “Payment deadline” reminder (Jan 19, 2027): if the sheriff agreed to it in writing, change the date on the sale’s Payment deadline row to it in Key dates.');
    expect(r.t.label).not.toContain('enter it as the Payment deadline');
    expect(stepParas(r.t.label, 'AZ')).toHaveLength(3);
    const none = seed(AZC, [...SALE, PAY('2027-01-12', 'Me')], '2027-01-13');
    expect(none.t.label).toMatch(/If the sheriff agreed in writing to a later deadline, enter it as the Payment deadline in Key dates\.$/);
  });
});

describe('item 7b (T23-2): a passed, unpaid Payment deadline keeps its late question whatever other row is overdue', () => {
  it('an earlier recording row: each state’s own late step leads, with its answers', () => {
    const cases: [Deal['state'], Deal['kind'], RegExp][] = [
      ['AZ', 'court', /^Did you pay for 7 Elm St\? The payment was due by Jan 12, 2027\*/],
      ['UT', 'court', /^Did you pay for 7 Elm St\? Payment was due Jan 12, 2027\. .*URCP 69B\(f\)/],
      ['CA', 'trustee', /^Did you pay for 7 Elm St\? Payment was due Jan 12, 2027\./],
      ['TX', 'trustee', /Property Code 51\.0075\(f\)/],
      ['NV', 'trustee', /^Did you pay for 7 Elm St\? Payment was due Jan 12, 2027\. .*NRS 107\.083/],
    ];
    for (const [state, kind, want] of cases) {
      const rec = state === 'AZ' || state === 'UT' ? 'Certificate of sale recorded' : 'Deed recorded';
      const r = seed({ id: 's', state, kind, stage: 'contract' }, [...SALE, PAY('2027-01-12', 'Me'), row(rec, '2027-01-08')], '2027-01-14');
      expect(r.t.label, `${state} ${kind}`).toMatch(want);
      expect(r.t.advance2?.label, `${state} ${kind}`).toBe('I didn’t pay in time: mark it passed');
    }
    const b = seed(AZC, [...SALE, PAY('2027-01-10'), row('Certificate of sale recorded', '2027-01-08')], '2027-01-11');
    expect(b.t.label).toMatch(/^Did you pay for 7 Elm St\? Your Payment deadline was Jan 10, 2027, but the 5th working day after the sale is Jan 12, 2027\*, tomorrow/);
  });
  it('a recording row with the payment not yet due is unchanged', () => {
    const r = seed(AZC, [...SALE, PAY('2027-01-12', 'Me'), row('Certificate of sale recorded', '2027-01-08')], '2027-01-09');
    expect(r.t.label).toMatch(/^Pay for 7 Elm St by its payment deadline \(Jan 12, 2027\), in 3 days\./);
  });
});

describe('unchanged: the in-window step, the counted row and other states', () => {
  it('byte for byte', () => {
    expect(seed(AZC, [...SALE, PAY('2027-01-12', 'Me')], '2027-01-08').t.label).toBe('Pay for 7 Elm St by its payment deadline (Jan 12, 2027), in 4 days. That’s the 5th working day after the sale (A.R.S. 12-1624)*; confirm the day with the sheriff’s civil office*. Mark it paid once you have.');
    expect(seed(AZC, [...SALE, PAY('2027-01-09')], '2027-01-06').t.label).toBe('Pay for 7 Elm St by its payment deadline (Jan 9, 2027), in 3 days. The 5th working day after the sale is Jan 12, 2027*; confirm the day with the sheriff’s civil office*. Mark it paid once you have.');
    expect(seed({ id: 'u', state: 'UT', kind: 'court', stage: 'contract' }, [...SALE, PAY('2027-01-09')], '2027-01-14').t.label).toBe('Did you pay for 7 Elm St? Payment was due Jan 9, 2027. If you haven’t paid, contact the sheriff’s civil office and an attorney today; a bidder who refuses to pay is liable for the difference between the bid and the final sale price (URCP 69B(f)).');
  });
});
