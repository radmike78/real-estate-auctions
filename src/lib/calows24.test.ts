import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { caRedeemedSettled, dealNextTask, redeemedRowShown, redeemedRowStored, REDEEMED_ROW, stageHint, stageTasks, taskHeadParts } from './dealStage';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { BeforeYouCommit } from '../components/CalculatorPage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows24: LOW batch 24 (round CA-32). California HOA redemption ends: the rule that gives the later day named (C32-F1),
// "is"/"was" by today (T32-F1), the wait step and Next line warn before the day, with the days DeedOwl doesn't work out
// (C32-F2, CL32-5), the extension day's heading says to wait (CL32-1). Redeemed after the reader sold: the button (T32-F2),
// Key dates' row (CL32-4), the purchaser named (CL32-3), Analyze's list (T32-F3). The sold court certificate step leads
// with its question (CL32-6).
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
const read = (id: string, clock: string) => {
  vi.setSystemTime(new Date(clock));
  const now = new Date(clock);
  const d = loadDeals().find((x) => x.id === id)!;
  const p = loadPacket(`analyzed:${d.id}`);
  return { d, p, now, clock, t: dealNextTask(d, p, now) };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', deal.state ?? 'CA');
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  return read(d.id, clock);
};
type R = ReturnType<typeof seed>;
const buttonsOf = (r: R) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  return (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
};
const labels = (r: R) => buttonsOf(r).map((b) => b.props.children);
const press = (r: R, label: string) => {
  const b = buttonsOf(r).find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${labels(r).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  return read(r.d.id, r.clock);
};
const sale = (day: string): Row[] => [row('Sale day', day, true), row('Payment deadline', day, true)];
type Month = { month: string; rent: number; costs: number; note: string };
const owned = (id: string, boughtOn: string, sold?: { on: string; price: number }, months: Month[] = []) => ({ [OWNED_KEY]: { [id]: { boughtOn, months, ...(sold ? { sold } : {}) } } });
const soldOwned = (id: string, bought: string, on: string, months: Month[] = []) => owned(id, bought, { on, price: 300000 }, months);
const nocert = (s: string): Row[] => [...sale(s), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const YES = (on: string) => row('Notice of sale: sold subject to redemption', on, true, 'The notice of sale');
const datesLines = (r: R) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;
const REDEEMED = 'Someone redeemed it: collect the payoff';
const REDEEMED_SOLD = 'Someone redeemed it after I sold it: settle the money'; // (calows24, T32-F2: a sold California court or HOA deal)


const HEDGE = 'DeedOwl doesn’t work out Lunar New Year, Diwali, the two Eids or days the Governor or President appoints: if the end, or the day it would move to, falls on one, it may move later, so confirm it with whoever ran the sale*.'; // (calows25, CL34-4)
const add = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
/** A CA HOA deal whose 90th day is `end`: sold on `soldOn`, or held (certificate stage) when it's undefined. */
const hoa = (id: string, end: string, day: string, soldOn?: string) => soldOn
  ? seed({ id, kind: 'hoa', stage: 'owned' }, sale(add(end, -90)), day, soldOwned(id, add(end, -90), soldOn))
  : seed({ id, kind: 'hoa', stage: 'closed' }, [...sale(add(end, -90)), row('Certificate of sale recorded', add(end, -87), true)], day);
const waitOf = (r: R) => stageTasks(r.d, r.d.stage!, r.p, r.now).find((t) => t.key === 'redemption-wait')!.label;

afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });

describe('C32-F1 and T32-F1: the rule named for an HOA end, and its tense', () => {
  it('a Civil Code-only holiday names Civ. Code 10 alone; a weekend or court holiday keeps CCP 12a', () => {
    const a = hoa('a', '2027-10-11', '2027-10-01', '2027-09-01').t.label;
    expect(a).not.toMatch(/CCP 12a/);
    expect(a).toContain('so someone may still redeem until Oct 11, 2027, Columbus Day, a state holiday, or until the next business day, Oct 12, 2027, if Civ. Code 10 applies*.');
    expect(hoa('b', '2027-09-09', '2027-09-01', '2027-08-01').t.label).toContain('until Sep 9, 2027, Admission Day, a state holiday, or until the next business day, Sep 10, 2027, if Civ. Code 10 applies*.');
    expect(hoa('c', '2029-09-09', '2029-09-01', '2029-08-01').t.label).toContain('until Sep 9, 2029, a Sunday, or until the next business day, Sep 11, 2029 (Sep 10, 2029, is the Monday after Admission Day, a state holiday), if Civ. Code 10 applies*.');
    expect(hoa('d', '2027-03-06', '2027-03-01', '2027-02-01').t.label).toContain('until Mar 6, 2027, a Saturday, or until the next court day, Mar 8, 2027, if CCP 12a applies*.');
  });
  it('a mix of rules: what each gives, and DeedOwl’s later day to be safe', () => {
    const a = hoa('m', '2027-10-09', '2027-10-01', '2027-09-01');
    expect(a.t.label).toContain('so someone may still redeem until Oct 9, 2027, a Saturday, or to be safe until Oct 12, 2027*. CCP 12a would run it to Oct 11, 2027, Columbus Day, a state holiday, so DeedOwl counts to the next business day*.'); // (calows25, CL34-2)
    expect(stageHint('owned', a.d)).toBe('You sold it on Sep 1, 2027, while the redemption period may still run: someone may still redeem until Oct 9, 2027, a Saturday, or to be safe until Oct 12, 2027*. See the next step, below.'); // (calows25, CL34-2: two sentences, no chain of colons)
    const on = read('m', '2027-10-11T19:00:00Z');
    expect(on.t.label).toContain('until Oct 12, 2027, to be safe*. The period’s last day, Oct 9, 2027, was a Saturday, and CCP 12a would run it to Oct 11, 2027, Columbus Day, a state holiday, so DeedOwl counts to the next business day*.'); // (calows25, CL34-2)
    expect(on.t.label).not.toMatch(/was Columbus Day/);
    const f = hoa('f', '2026-04-24', '2026-04-20', '2026-04-01');
    expect(f.t.label).toContain('until Apr 24, 2026, Genocide Remembrance Day, a state holiday, or to be safe until Apr 27, 2026*. Civ. Code 10 moves a holiday end to the next business day, and it’s unclear whether that’s Saturday, Apr 25, 2026 (Civ. Code 9 makes Saturday a business day, but Gov. Code 6702 closes public offices on Saturday afternoons), so DeedOwl counts to Monday, Apr 27, 2026*.'); // (calows25, C34-F1)
  });
  it('a later holiday is “is” until it has passed (T32-F1)', () => {
    hoa('t', '2029-09-09', '2029-09-01', '2029-08-01');
    expect(read('t', '2029-09-10T19:00:00Z').t.label).toContain('The period’s last day, Sep 9, 2029, was a Sunday, and Sep 10, 2029, is the Monday after Admission Day, a state holiday (Civ. Code 10*).'); // (calows25, CL34-2: its own sentence)
    expect(read('t', '2029-09-11T19:00:00Z').t.label).toContain('until the next business day, Sep 11, 2029, today. The period’s last day, Sep 9, 2029, was a Sunday, and Sep 10, 2029, was the Monday after Admission Day, a state holiday (Civ. Code 10*)');
    const u = hoa('tu', '2029-09-09', '2029-09-10');
    expect(u.t.label).toContain('Its last day, Sep 9, 2029, was a Sunday, and Sep 10, 2029, is the Monday after Admission Day, a state holiday, so it may run to the next business day (Civ. Code 10; whether it applies is a legal question*).');
  });
  it('court periods keep CCP 12a', () => {
    const c = seed({ id: 'k', kind: 'court', stage: 'closed' }, [...sale('2026-10-11'), YES('2026-10-12'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2026-10-12', true, 'Me'), row('Certificate of sale recorded', '2026-10-14', true)], '2027-10-12');
    expect(c.t.label).not.toMatch(/Civ\. Code 10|business day/);
  });
});

describe('CL32-1: the extension day’s heading says to wait', () => {
  it('Home and My plan carry the wait, not only the holiday', () => {
    const r = hoa('x', '2027-10-11', '2027-10-12');
    const [head, rest] = taskHeadParts(r.t.label, r.d.name, 'CA');
    expect(head).toBe('The redemption period for 7 Elm St may still run today, Oct 12, 2027: wait until after today before you mark that no one redeemed.');
    expect(rest).toMatch(/^Its last day, Oct 11, 2027, was Columbus Day, a state holiday, so it may run to the next business day \(Civ\. Code 10; whether it applies is a legal question\*\)\. DeedOwl doesn’t work out [^*]*\*\. After today, ask the HOA’s foreclosure agent in writing whether anyone redeemed\./); // (calows25, CL34-4)
    const s = hoa('y', '2027-10-09', '2027-10-10');
    expect(taskHeadParts(s.t.label, s.d.name, 'CA')[0]).toBe('The redemption period for 7 Elm St may run to Oct 12, 2027: wait until after that day before you mark that no one redeemed.');
    expect(s.t.label).toContain('After that day, ask');
    expect(read('y', '2027-10-13T19:00:00Z').t.label).toMatch(/^The redemption period ended yesterday \(Oct 12, 2027, to be safe\*; its last day was Oct 9, 2027\): / /* (xs1, CL35-1) */);
  });
});

describe('C32-F2 and CL32-5: the wait step and Next line warn before the day', () => {
  it('a holiday end, before the day: the wait step and the download’s Next line', () => {
    const r = hoa('w', '2027-09-09', '2027-09-08');
    expect(waitOf(r)).toBe(`Wait out 7 Elm St’s redemption period until Sep 9, 2027, Admission Day, a state holiday, or the next business day, Sep 10, 2027, if Civ. Code 10 applies*. ${HEDGE}`);
    expect(taskHeadParts(waitOf(r), r.d.name, 'CA')[0]).toBe('Wait out 7 Elm St’s redemption period until Sep 9, 2027, Admission Day, a state holiday, or the next business day, Sep 10, 2027, if Civ. Code 10 applies*.');
    expect(datesLines(r)).toContain('Next: Redemption period ends, tomorrow: someone may still redeem until Sep 9, 2027, Admission Day, a state holiday, or until the next business day, Sep 10, 2027, if Civ. Code 10 applies*.');
    const s = hoa('ws', '2027-03-06', '2027-03-06');
    expect(waitOf(s)).toBe(`Wait out 7 Elm St’s redemption period until Mar 6, 2027, a Saturday, or the next court day, Mar 8, 2027, if CCP 12a applies*. ${HEDGE}`);
    expect(datesLines(s)).toContain('Next: Redemption period ends, today: someone may still redeem until Mar 6, 2027, a Saturday, or until the next court day, Mar 8, 2027, if CCP 12a applies*.');
  });
  it('a wait step whose heading would run over 30 words puts its dates after a colon', () => {
    const g = hoa('wg', '2027-04-14', '2027-04-13');
    expect(taskHeadParts(waitOf(g), g.d.name, 'CA')[0]).toBe('Wait out 7 Elm St’s redemption period until Apr 14, 2027, Sylvia Mendez Day, a state holiday, or the next business day, Apr 15, 2027, if Civ. Code 10 applies*.');
    const r = hoa('wl', '2029-09-09', '2029-09-05');
    expect(waitOf(r)).toBe(`Wait out 7 Elm St’s redemption period: it may run until Sep 9, 2029, a Sunday, or the next business day, Sep 11, 2029 (Sep 10, 2029, is the Monday after Admission Day, a state holiday), if Civ. Code 10 applies*. ${HEDGE}`);
    expect(taskHeadParts(waitOf(r), r.d.name, 'CA')[0]).toBe('Wait out 7 Elm St’s redemption period');
  });
  it('an ordinary end: the hedge on the wait step, and on the ended step only until it can matter', () => {
    const r = hoa('o', '2027-09-16', '2027-09-01');
    expect(waitOf(r)).toBe(`Wait out 7 Elm St’s redemption period (ends Sep 16, 2027, 90 days after the sale). ${HEDGE}`);
    expect(datesLines(r).find((l) => l.startsWith('Next: Redemption period ends'))).toBe('Next: Redemption period ends, in 15 days');
    expect(read('o', '2027-09-17T19:00:00Z').t.label).toBe(`The redemption period ended 1 day ago (Sep 16, 2027): ask the HOA’s foreclosure agent in writing whether anyone redeemed. ${HEDGE} If no one redeemed, mark it handled and ask for the deed.`); // (calows25, CL34-4: before what to mark; xs1, CL35-7)
    expect(read('o', '2027-09-20T19:00:00Z').t.label).not.toContain('Lunar New Year');
  });
  it('a court sale and a Nevada HOA sale get no hedge', () => {
    const c = seed({ id: 'nc', kind: 'court', stage: 'closed' }, [...sale('2026-01-05'), YES('2026-01-06'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2026-01-06', true, 'Me'), row('Certificate of sale recorded', '2026-01-08', true)], '2027-01-06');
    expect(c.t.label).not.toContain('Lunar New Year');
    const n = seed({ id: 'nv', kind: 'hoa', stage: 'closed', state: 'NV', county: 'Clark' }, [...sale('2027-01-05'), row('Certificate of sale recorded', '2027-01-08', true)], '2027-03-08');
    expect(stageTasks(n.d, 'closed', n.p, n.now).map((t) => t.label).join(' ')).not.toContain('Lunar New Year');
  });
});

describe('T32-F2, CL32-3, CL32-4 and CL32-2: redeemed after the reader sold', () => {
  it('the button says settle; the purchaser is named; Key dates and the download show the row as settled', () => {
    const r = seed({ id: 's1', kind: 'court', stage: 'owned' }, [...nocert('2025-06-01'), YES('2025-06-07')], '2026-12-10', soldOwned('s1', '2025-06-02', '2026-11-20'));
    expect(labels(r)).toContain(REDEEMED_SOLD);
    expect(labels(r)).not.toContain(REDEEMED);
    const a = press(r, REDEEMED_SOLD);
    expect(a.t.produces).toContain('who pays it to the purchaser at the sheriff’s sale (you, on its records), and a certificate of redemption is recorded');
    expect(datesLines(a)).toContain('Next: settle the redemption money (see Your next action).');
    const done = press(a, 'The redemption money for 7 Elm St is settled: mark it finished');
    expect(done.p.dates.filter((x) => x.what === REDEEMED_ROW)).toHaveLength(1);
    expect(caRedeemedSettled(done.d)).toBe(true);
    expect(datesLines(done).some((l) => /: Redemption money settled \(/.test(l))).toBe(true);
    expect(datesLines(done).join('\n')).not.toContain('Redemption money collected');
    expect(redeemedRowShown(done.d, 'Redemption money collected (note)')).toBe('Redemption money settled (note)');
    expect(redeemedRowStored(done.d, 'Redemption money settled (note)')).toBe('Redemption money collected (note)');
    // (T33-F1: one letter deleted renames the saved row; typing it back still stores the row's own name.)
    savePacket(`analyzed:${done.d.id}`, { ...done.p, dates: done.p.dates.map((x) => (x.what === REDEEMED_ROW ? { ...x, what: 'Redemption money settle' } : x)) });
    expect(redeemedRowStored(done.d, 'Redemption money settled')).toBe(REDEEMED_ROW);
    expect(redeemedRowStored(done.d, 'Redemption money settled', true)).toBe('Redemption money settled');
    const h = seed({ id: 's2', kind: 'hoa', stage: 'owned' }, sale('2026-11-01'), '2027-02-02', soldOwned('s2', '2026-11-02', '2026-12-01'));
    expect(press(h, REDEEMED_SOLD).t.produces).toContain('who pays it to the purchaser at the trustee’s sale (you, on its records*), and');
  });
  it('unsold and Nevada deals keep their words and their row', () => {
    const u = seed({ id: 'u1', kind: 'court', stage: 'closed' }, [...nocert('2025-06-01'), YES('2025-06-07'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2025-06-08', true, 'Me')], '2026-12-10');
    expect(labels(u)).toContain(REDEEMED);
    const ua = press(u, REDEEMED);
    expect(datesLines(ua)).toContain('Next: collect the redemption money (see Your next action).');
    expect(redeemedRowShown(ua.d, REDEEMED_ROW)).toBe(REDEEMED_ROW);
    expect(redeemedRowStored(ua.d, 'Redemption money settled')).toBe('Redemption money settled');
  });
  it('Analyze’s list: no live right to buy it back once redeemed (T32-F3)', () => {
    const r = seed({ id: 'a1', kind: 'court', stage: 'owned' }, [...nocert('2025-06-01'), YES('2025-06-07')], '2026-12-10', soldOwned('a1', '2025-06-02', '2026-11-20'));
    const a = press(r, REDEEMED_SOLD);
    const html = () => renderToStaticMarkup(createElement(BeforeYouCommit, { plan: 'rent', state: 'CA', saleKind: 'court', dealId: 'a1' }));
    expect(html()).toContain('Check these now that you won it');
    expect(html()).toContain('someone redeemed it after you sold it, so these numbers no longer apply: settle the redemption money as your attorney advises');
    expect(html()).not.toMatch(/can redeem for 1 year/);
    press(a, 'The redemption money for 7 Elm St is settled: mark it finished');
    expect(html()).toContain('Check these now that you won it');
    expect(html()).toContain('you marked the redemption money settled, so these numbers no longer apply; its deal packet keeps the record.');
    expect(html()).not.toMatch(/payment rules/);
  });
});

describe('CL32-6: the sold court certificate step leads with its question', () => {
  it('Ask the sheriff’s civil office … 7 Elm St, then the certificate and the period', () => {
    const r = seed({ id: 'c1', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-06', true), row('Redemption period ends')], '2026-12-10', soldOwned('c1', '2025-06-02', '2026-11-20'));
    const [head, rest] = taskHeadParts(r.t.label, r.d.name, 'CA');
    expect(head).toBe('Ask the sheriff’s civil office in writing whether anyone redeemed 7 Elm St.');
    expect(rest).toMatch(/^You marked the certificate of sale recorded, so the sale was subject to redemption \(CCP 729\.040\), and the redemption period has ended \(.*\)\. Once they answer, press “No one redeemed” or “Someone redeemed it”\.$/);
    const s = seed({ id: 'c2', kind: 'court', stage: 'owned' }, [...sale('2025-03-07'), row('Certificate of sale recorded', '2025-03-12', true), row('Redemption period ends')], '2026-03-09', soldOwned('c2', '2025-03-08', '2026-02-15'));
    expect(taskHeadParts(s.t.label, s.d.name, 'CA')[0]).toBe('From Mar 10, 2026, ask the sheriff’s civil office in writing whether anyone redeemed 7 Elm St.');
  });
});
