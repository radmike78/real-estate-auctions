import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { caCourtHoliday, caWindowEndOf, dealPacketText, EMPTY_PACKET, loadPacket, nextAction, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, stageHint } from './dealStage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows19: LOW batch 19 (round CA-27). California court sales: Farmworkers Day as the courts observe it (C27-F1); the
// "debt paid" pick window's wording (C27-F2, CL27-2) and answers (T27-F1); both ends in Key dates before the 3-month end
// (T27-F4) and after the 1-year end (CL27-3); the CCP 12a note named as one period's end (T27-F5) and put before what to
// ask and press (CL27-1); the press sentence on every ended form (T27-F3); a deed date after today (T27-F2).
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
const owned = (id: string, boughtOn: string, sold?: { on: string; price: number }) => ({ [OWNED_KEY]: { [id]: { boughtOn, months: [], ...(sold ? { sold } : {}) } } });
const soldOwned = (id: string, bought: string, on: string) => owned(id, bought, { on, price: 300000 });
const nocert = (s: string): Row[] => [...sale(s), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const pick = (id: string) => ({ [`fsf.bid.analyzed-${id}.v1`]: { redemptionMonths: 3, redemptionRatePct: 10 }, [`fsf.bid.analyzed-${id}.v1.typed.v1`]: ['rulePick_CA_court_caJudicialPaid'] });
const YES = (on: string) => row('Notice of sale: sold subject to redemption', on, true, 'The notice of sale');
const ASKED = (on: string) => row('Asked my attorney about my buyer’s title', on, true, 'Me');
const datesLines = (r: R) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;
const surfaces = (r: R) => [stageHint(r.d.stage ?? 'owned', r.d), r.t.label, datesLines(r).join('\n'), dealPacketText(r.d, r.p, r.now), nextAction(r.d, r.p, r.now).text].join('\n');
const PAID_NO = 'Sale proceeds: not confirmed to cover the debt (1-year redemption)';
const ONE_YEAR = (y: string) => `It’s 1 year, so it runs until ${y}: mark it`;
const THREE = 'It was 3 months (ended Sep 1, 2026), and no one redeemed: mark it handled';
const PICK = 'if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick)';
const PRESS = 'then press “No one redeemed” or “Someone redeemed it” once they answer';

afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });

describe('C27-F1: Farmworkers Day as the Judicial Council observes it', () => {
  it('Mar 31, 2026; Apr 9, 2027 and (calows20, C28-F1) Mar 31, 2027; Mar 31 in years not yet published', () => {
    expect(['2026-03-31', '2027-04-09', '2027-03-31', '2028-03-31'].map(caCourtHoliday)).toEqual([true, true, true, true]);
    expect(['2027-04-08', '2027-04-12'].map(caCourtHoliday)).toEqual([false, false]);
  });
  it('the 2924m windows roll over Apr 9, 2027, and (calows20) over Mar 31, 2027 too', () => {
    const w = (s: string, days: 15 | 45) => caWindowEndOf({ ...EMPTY_PACKET, dates: [row('Sale day', s)] }, days);
    expect(w('2027-03-16', 15)).toEqual({ end: '2027-04-01', raw: '2027-03-31' });
    expect(w('2027-03-25', 15)).toEqual({ end: '2027-04-12', raw: '2027-04-09' });
    expect(w('2026-03-16', 15)).toEqual({ end: '2026-04-01', raw: '2026-03-31' });
  });
  it('the CCP 12a note: an HOA end on Fri Apr 9, 2027 runs to Mon Apr 12; one on Wed Mar 31, 2027 (calows20) to Thu Apr 1', () => {
    const a = seed({ id: 'f1', kind: 'hoa', stage: 'closed' }, sale('2027-01-09'), '2027-04-10');
    expect(a.t.label).toBe('The redemption period for 7 Elm St may run to Apr 12, 2027: wait until after that day before you mark that no one redeemed. Its last day, Apr 9, 2027, was a court holiday, so it may run to the next court day, Apr 12, 2027 (CCP 12a; whether it applies is a legal question*). DeedOwl doesn’t work out Lunar New Year, Diwali, the two Eids or days the Governor or President appoints: if the end, or the day it would move to, falls on one, it may move later, so confirm it with whoever ran the sale*. After that day, ask the HOA’s foreclosure agent in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.'); // (calows24, C32-F2; calows25, CL34-4: before what to mark)
    expect(read('f1', '2027-04-13T19:00:00Z').t.label).toMatch(/^The redemption period ended yesterday \(Apr 12, 2027, to be safe\*; its last day was Apr 9, 2027\)/ /* (xs1, CL35-1) */);
    const b = seed({ id: 'f2', kind: 'hoa', stage: 'closed' }, sale('2026-12-31'), '2027-04-01');
    expect(b.t.label).toBe('The redemption period for 7 Elm St may still run today, Apr 1, 2027: wait until after today before you mark that no one redeemed. Its last day, Mar 31, 2027, was Farmworkers Day (Gov. Code 6700), so it may run to the next court day, Apr 1, 2027, today (CCP 12a; the courts close for it on Apr 9, 2027, so whether it applies is a legal question*). DeedOwl doesn’t work out Lunar New Year, Diwali, the two Eids or days the Governor or President appoints: if the end, or the day it would move to, falls on one, it may move later, so confirm it with whoever ran the sale*. After that day, ask the HOA’s foreclosure agent in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.'); // (calows24, C32-F2)
  });
});

describe('C27-F2 and CL27-2: the pick window’s words', () => {
  it('“with interest and costs”, and the pick named as earlier, on every surface', () => {
    const r = seed({ id: 'w1', kind: 'court', stage: 'owned' }, [...nocert('2026-06-01'), YES('2026-06-07'), ASKED('2026-12-10')], '2026-12-19', { ...pick('w1'), ...soldOwned('w1', '2026-06-02', '2026-11-01') });
    expect(r.t.label).toBe(`Ask the sheriff’s civil office in writing which period applies to 7 Elm St and whether anyone redeemed: the redemption period ended on Sep 1, 2026 (3 months) ${PICK}, or runs until Jun 1, 2027 (1 year) if not. Then press the answer that fits once they answer.`); // (X1c, item 20)
    expect(datesLines(r)).toContain(`Sep 1, 2026: Redemption period ends ${PICK}; if not, Jun 1, 2027 — see Your next action`);
    expect(surfaces(r)).not.toMatch(/in Fix and sell\)|pick in Fix and sell|judgment \(your/);
  });
  it('the debt-paid question says where the pick was made and that the answer replaces it; “use 1 year”', () => {
    const r = seed({ id: 'w2', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)'), YES('2026-06-07')], '2026-12-19', { ...pick('w2'), ...owned('w2', '2026-06-02') });
    expect(r.t.key).toBe('ca-court-paid');
    expect(r.t.label).toMatch(/\. You picked “debt paid” earlier, in Analyze’s “Fix and flip \(fix and sell\)” numbers; that pick set the date on the “Redemption period ends” row in your Key dates to 3 months after the sale\. Your answer here replaces it$/);
    expect(labels(r)).toEqual(['It didn’t, or I’m not sure: use 1 year', 'The sale paid the debt: mark it (3 months)']);
  });
});

describe('T27-F1: the pick window’s answers', () => {
  it('“Yes” answered: 3 months and no one redeemed | someone redeemed | 1 year, still running', () => {
    const r = seed({ id: 'a1', kind: 'court', stage: 'owned', plan: 'commercial' }, [...nocert('2026-06-01'), YES('2026-06-07'), ASKED('2026-12-10')], '2026-12-19', { ...pick('a1'), ...soldOwned('a1', '2026-06-02', '2026-11-01') });
    expect(labels(r)).toEqual([THREE, ONE_YEAR('Jun 1, 2027'), 'Someone redeemed it after I sold it: settle the money']);
    const y = press(r, ONE_YEAR('Jun 1, 2027'));
    expect(y.p.dates.find((x) => x.what === PAID_NO)).toEqual(row(PAID_NO, '2026-12-19', true, 'The sheriff’s civil office'));
    expect(y.p.dates.filter((x) => x.what === 'Redemption period ends')).toEqual([row('Redemption period ends')]);
    expect(y.t.key).not.toBe('date');
    expect(stageHint('owned', y.d)).toBe('You sold it on Nov 1, 2026, and the sale was subject to redemption: once the period ends (see Key dates), Your next action asks whether anyone redeemed.');
    expect(datesLines(y)).toContain('Jun 1, 2027: Redemption period ends (worked out from the sale day; confirm it) — open');
    // (after the 1-year end, the redemption step asks again)
    expect(read('a1', '2027-06-03T19:00:00Z').t.label).toMatch(/^The redemption period ended 2 days ago \(Jun 1, 2027\)/);
    // (the 3-month answer is a confirmed one: the deed step follows)
    const t = press(seed({ id: 'a2', kind: 'court', stage: 'owned' }, [...nocert('2026-06-01'), YES('2026-06-07'), ASKED('2026-12-10')], '2026-12-19', { ...pick('a2'), ...soldOwned('a2', '2026-06-02', '2026-11-01') }), THREE);
    expect(t.p.dates.find((x) => x.what === 'Redemption period ends')).toEqual(row('Redemption period ends', '', true, 'The sheriff’s civil office'));
    expect(t.t.key).toBe('ca-court-sold-deed');
  });
  it('question open: the 1-year answer records the notice too, and the attorney step follows with the 1-year end', () => {
    const r = seed({ id: 'q1', kind: 'court', stage: 'owned' }, nocert('2026-06-01'), '2026-12-19', { ...pick('q1'), ...soldOwned('q1', '2026-06-02', '2026-11-01') });
    expect(r.t.label).toContain(`If it does, the redemption period ended on Sep 1, 2026 (3 months) ${PICK}, or runs until Jun 1, 2027 (1 year) if not: ask the sheriff’s civil office in writing which applies and whether anyone redeemed, then press the answer that fits once they answer.`);
    expect(labels(r)).toEqual([THREE, ONE_YEAR('Jun 1, 2027'), 'Someone redeemed it after I sold it: settle the money', 'The notice doesn’t say so: mark it']);
    const y = press(r, ONE_YEAR('Jun 1, 2027'));
    expect(y.p.dates.filter((x) => x.resolved && /^(Notice of sale|Sale proceeds)/.test(x.what)).map((x) => x.what).sort()).toEqual(['Notice of sale: sold subject to redemption', PAID_NO]);
    expect(y.t.key).toBe('ca-court-sold-yes');
    expect(y.t.label).toContain('someone may still redeem until Jun 1, 2027');
    expect(surfaces(y)).not.toMatch(/has ended|— ended/);
  });
  it('a typed deed date in the window: the same answers', () => {
    const r = seed({ id: 'd1', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)', '2026-12-10'), YES('2026-06-07'), ASKED('2026-12-10')], '2026-12-19', { ...pick('d1'), ...soldOwned('d1', '2026-06-02', '2026-11-01') });
    expect(r.t.label).not.toMatch(/is over/);
    expect(labels(r)).toEqual([THREE, ONE_YEAR('Jun 1, 2027'), 'Someone redeemed it after I sold it: settle the money']);
  });
});

describe('T27-F4 and CL27-3: Key dates gives both ends', () => {
  it('after “I asked my attorney”, before the 3-month end', () => {
    const r = seed({ id: 'k1', kind: 'court', stage: 'owned' }, [...nocert('2026-10-01'), YES('2026-10-07')], '2026-12-19', { ...pick('k1'), ...soldOwned('k1', '2026-10-02', '2026-12-01') });
    const a = press(r, 'I asked my attorney: mark it');
    expect(stageHint('owned', a.d)).toContain('once the period ends (see Key dates)');
    expect(datesLines(a)).toContain(`Jan 1, 2027: Redemption period ends ${PICK}; if not, Oct 1, 2027 — open`);
  });
  it('after the 1-year end: “has ended”, with both dates, on the step, stage line, row and (unsold) Next line', () => {
    const r = seed({ id: 'k2', kind: 'court', stage: 'owned' }, [...nocert('2026-10-01'), YES('2026-10-07'), ASKED('2026-12-10')], '2027-10-05', { ...pick('k2'), ...soldOwned('k2', '2026-10-02', '2026-12-01') });
    const both = `on Jan 1, 2027 ${PICK}, or on Oct 1, 2027 if not`;
    expect(r.t.label).toBe(`Ask the sheriff’s civil office in writing whether anyone redeemed 7 Elm St: the redemption period has ended, ${both}. If no one did, mark it handled and ask for the deed.`); // (X1c, item 20)
    expect(stageHint('owned', r.d)).toBe(`The redemption period has ended, ${both}: find out whether anyone redeemed, then get the deed.`);
    expect(datesLines(r)).toContain(`Jan 1, 2027: Redemption period ends ${PICK}; if not, Oct 1, 2027 — ended`);
    expect(surfaces(r)).not.toMatch(/ended \d+ days? ago/);
    // (“No one redeemed” writes no date: the 3-month pick isn't the end)
    const n = press(r, 'No one redeemed: mark it handled');
    expect(n.p.dates.find((x) => x.what === 'Redemption period ends')).toEqual(row('Redemption period ends', '', true, 'The sheriff’s civil office'));
    // (unsold, the Next line says the same)
    const u = seed({ id: 'k4', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-06', true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)'), YES('2025-06-07')], '2026-12-19', { ...pick('k4'), ...owned('k4', '2025-06-02') });
    expect(datesLines(u)).toContain(`Next: the redemption period has ended, on Sep 1, 2025 ${PICK}, or on Jun 1, 2026 if not (see Your next action).`);
  });
  it('question open, sold between the ends: the buyer’s-title sentence for a 1-year period', () => {
    const r = seed({ id: 'k3', kind: 'court', stage: 'owned' }, nocert('2025-06-01'), '2026-12-19', { ...pick('k3'), ...soldOwned('k3', '2025-06-02', '2025-11-01') });
    expect(r.t.label).toContain(`If it does, the redemption period has ended, on Sep 1, 2025 ${PICK}, or on Jun 1, 2026 if not: ask the sheriff’s civil office in writing whether anyone redeemed, ${PRESS}. You sold it on Nov 1, 2025: if the period was 1 year, you sold before it ended, so ask your attorney what that means for your buyer’s title*.`);
  });
});

describe('T27-F5 and CL27-1: the CCP 12a note', () => {
  it('pick window, answered: named as the 3-month end, before what to ask and press', () => {
    const r = seed({ id: 'n1', kind: 'court', stage: 'owned' }, [...nocert('2026-06-05'), YES('2026-06-08'), ASKED('2026-09-08')], '2026-09-08', { ...pick('n1'), ...soldOwned('n1', '2026-06-06', '2026-08-01') });
    expect(r.t.label).toBe(`Wait until after today, Sep 8, 2026, to ask which period applies to 7 Elm St: the redemption period’s last day fell on Sep 5, 2026 (3 months) ${PICK}, or falls on Jun 5, 2027 (1 year) if not. If it was 3 months, its last day, Sep 5, 2026, was a Saturday, so it may run to the next court day, Sep 8, 2026, today (CCP 12a; whether it applies is a legal question*). After that day, ask the sheriff’s civil office in writing which applies and whether anyone redeemed, then press the answer that fits once they answer.`);
  });
  it('the sold question-open step: well under its old length', () => {
    const r = seed({ id: 'n2', kind: 'court', stage: 'owned' }, nocert('2026-03-06'), '2027-03-08', soldOwned('n2', '2026-03-07', '2026-11-01'));
    // (calows20, CL28-3: no “has ended” beside “may still run”; the day to ask from, named)
    expect(r.t.label).toContain(`If it does, the redemption period was 1 year after the sale, or 3 months if the sale paid off the judgment with interest and costs. If it was 1 year, it may still run today, Mar 8, 2027, since its last day was a Saturday (CCP 12a*). From Mar 9, 2027, ask the sheriff’s civil office in writing whether anyone redeemed, ${PRESS}.`);
    expect(r.t.label.split(/\s+/).length).toBeLessThanOrEqual(155); // (was 187)
    expect(read('n2', '2027-03-09T19:00:00Z').t.label).not.toContain('CCP 12a');
  });
});

describe('T27-F3: the press sentence on every ended form', () => {
  it('a past deed date typed on a sold deal, question open, with and without a certificate', () => {
    const r = seed({ id: 'p1', kind: 'court', stage: 'owned' }, [...sale('2025-10-01'), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)', '2026-12-01')], '2026-12-19', soldOwned('p1', '2025-10-02', '2026-02-15'));
    expect(r.t.label).toContain(`If it does, the redemption period is over: ask the sheriff’s civil office in writing whether anyone redeemed, ${PRESS}.`);
    expect(labels(r)).toEqual(['No one redeemed: mark it handled', 'Someone redeemed it after I sold it: settle the money', 'The notice doesn’t say so: mark it']);
    const c = seed({ id: 'p2', kind: 'court', stage: 'owned' }, [...sale('2025-10-01'), row('Certificate of sale recorded', '2025-10-06', true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)', '2026-12-01')], '2026-12-19', soldOwned('p2', '2025-10-02', '2026-02-15'));
    expect(c.t.label).toMatch(/^Ask the sheriff’s civil office in writing whether anyone redeemed 7 Elm St\. .* is over\. Once they answer, press “No one redeemed” or “Someone redeemed it”\./); // (calows24, CL32-6: the question first)
    expect(labels(c)).toEqual(['No one redeemed: mark it handled', 'Someone redeemed it after I sold it: settle the money']);
  });
});

describe('T27-F2: “I have the deed” and a deed date', () => {
  it('a date today or earlier is kept without asking', () => {
    (globalThis as unknown as { window: unknown }).window = { confirm: () => { throw new Error('asked'); } };
    const r = seed({ id: 'g1', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-10', true), row('Redemption period ends', '', true), row('Deed delivered (if no one redeemed)', '2026-12-19', false, 'The levying officer')], '2026-12-19', soldOwned('g1', '2025-06-02', '2026-11-20'));
    expect(r.t.key).toBe('ca-court-sold-deed');
    const done = press(r, 'I have the deed, and it’s recorded: mark it handled');
    expect(done.p.dates.find((x) => x.what === 'Deed delivered (if no one redeemed)')).toEqual(row('Deed delivered (if no one redeemed)', '2026-12-19', true, 'The levying officer'));
  });
  it('a date after today: Cancel keeps it unticked; OK dates it today, so the row and its own checkbox agree', () => {
    const r = seed({ id: 'g2', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-10', true), row('Redemption period ends', '', true), row('Deed delivered (if no one redeemed)', '2027-01-10', false, 'The levying officer')], '2026-12-19', soldOwned('g2', '2025-06-02', '2026-11-20'));
    let asked = '';
    (globalThis as unknown as { window: unknown }).window = { confirm: (m: string) => { asked = m; return false; } };
    const kept = press(r, 'I have the deed, and it’s recorded: mark it handled');
    expect(asked).toBe('The date in Key dates for “Deed delivered (if no one redeemed)” (Jan 10, 2027) is after today. If you have it now, choose OK to date it today (Dec 19, 2026). If not, choose Cancel: your date stays, and you can mark it once you have it.');
    expect(kept.p.dates).toEqual(r.p.dates);
    (globalThis as unknown as { window: unknown }).window = { confirm: () => true };
    const ok = press(kept, 'I have the deed, and it’s recorded: mark it handled');
    expect(ok.p.dates.find((x) => x.what === 'Deed delivered (if no one redeemed)')).toEqual(row('Deed delivered (if no one redeemed)', '2026-12-19', true, 'The levying officer'));
    expect(ok.t.key).not.toBe('ca-court-sold-deed');
  });
});
