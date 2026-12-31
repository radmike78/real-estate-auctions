import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { caCivilOnlyHoliday, caCourtHoliday, caWindowDayName, caWindowEndOf, caWindowWords, dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, nextAction, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, stageHint, stageLabel, stageTasks, taskHeadParts } from './dealStage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows22: LOW batch 22 (round CA-30). California court, HOA and trustee sales: the 2924m windows' holidays and roll
// note (C30-F1, T30-F1, CL30-5); the HOA sold step's CCP 12a end (T30-F2); the month step and closing step of a deal sold
// before its deed (T30-F3, CL30-4); the money after a redemption of a sold deal (C30-F2, CL30-3); heading splits on Home and
// My plan (CL30-1); the sold "No" deed step (CL30-2); the debt-paid question's Key dates pointer (CL30-6).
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
const mo = (m: string): Month => ({ month: m, rent: 0, costs: 900, note: '' });
const nocert = (s: string): Row[] => [...sale(s), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const pick = (id: string) => ({ [`fsf.bid.analyzed-${id}.v1`]: { redemptionMonths: 3, redemptionRatePct: 10 }, [`fsf.bid.analyzed-${id}.v1.typed.v1`]: ['rulePick_CA_court_caJudicialPaid'] });
const YES = (on: string) => row('Notice of sale: sold subject to redemption', on, true, 'The notice of sale');
const NO = (on: string) => row('Notice of sale: no redemption (deed of sale)', on, true, 'The notice of sale');
const ASKED = (on: string) => row('Asked my attorney about my buyer’s title', on, true, 'Me');
const datesLines = (r: R) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;
const surfaces = (r: R) => [stageHint(r.d.stage ?? 'owned', r.d), r.t.label, datesLines(r).join('\n'), dealPacketText(r.d, r.p, r.now), nextAction(r.d, r.p, r.now).text].join('\n');
const REDEEMED = 'Someone redeemed it: collect the payoff';
const REDEEMED_SOLD = 'Someone redeemed it after I sold it: settle the money'; // (calows24, T32-F2: a sold California court or HOA deal)

afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });


const court1y = (): Row[] => [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), YES('2026-06-07'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2026-06-08', true, 'Me'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)'), ASKED('2026-12-01')];
const P = (s: string) => ({ ...EMPTY_PACKET, dates: [row('Sale day', s)] });

describe('C30-F1, T30-F1 and CL30-5: the 2924m windows and their roll note', () => {
  it('Sylvia Mendez Day (Apr 14) counts from 2027 on', () => {
    expect(['2026-04-14', '2027-04-14', '2028-04-14'].map(caCivilOnlyHoliday)).toEqual([false, true, true]);
    expect(caCourtHoliday('2027-04-14')).toBe(false);
    expect(caWindowEndOf(P('2027-03-30'), 15)).toEqual({ end: '2027-04-15', raw: '2027-04-14' });
    expect(caWindowWords(P('2027-03-30'), 15)).toBe('when the 15-day window ends (its 15th day, Apr 14, 2027, is Sylvia Mendez Day, a state holiday, so it runs to the next business day*)');
    expect(caWindowEndOf(P('2026-03-30'), 15)).toEqual({ end: '2026-04-14', raw: '2026-04-14' });
  });
  it('the note names the day: a weekend day, a state holiday, or a court-only holiday', () => {
    expect(caWindowWords(P('2027-09-26'), 15)).toBe('when the 15-day window ends (its 15th day, Oct 11, 2027, is Columbus Day, a state holiday, so it runs to the next business day*)');
    expect(caWindowWords(P('2027-01-01'), 15)).toBe('when the 15-day window ends (its 15th day, Jan 16, 2027, is a Saturday, and Jan 18, 2027, is Martin Luther King Jr. Day, a state holiday, so it runs to the next business day*)');
    expect(caWindowWords(P('2027-11-11'), 15)).toBe('when the 15-day window ends (its 15th day, Nov 26, 2027, is the day after Thanksgiving, a court holiday, so DeedOwl runs it to the next business day to be safe*)');
    // (calows23, T31-F1: a Saturday whose Monday is a state holiday names that Monday too.)
    expect(caWindowWords(P('2027-03-25'), 15)).toContain('is the day the courts observe Farmworkers Day, a court holiday');
    expect(caWindowDayName('2027-06-18')).toEqual({ name: 'the Friday before Juneteenth, a court holiday', court: true });
    expect(caWindowDayName('2028-11-10')).toEqual({ name: 'the Friday before Veterans Day, a state holiday', court: false });
    expect(caWindowDayName('2029-09-10')).toEqual({ name: 'the Monday after Admission Day, a state holiday', court: false });
    expect(caWindowDayName('2027-04-13')).toBeUndefined();
    expect(caWindowWords(P('2027-03-17'), 15)).toBe('15 days after the sale');
    expect(caWindowWords(P('2027-03-17'), 15, 'Civil Code 2924m')).toBe('15 days after the sale (Civil Code 2924m)');
  });
  it('the step: one parenthesis, one code spelling, and “You’ll have” doesn’t repeat the rule', () => {
    const r = seed({ id: 'w1', kind: 'trustee', stage: 'contract' }, sale('2027-09-26'), '2027-09-30');
    expect(r.t.key).toBe('ca-2924m');
    expect(r.t.label).toMatch(/until 5 p\.m\. on Oct 12, 2027, when the 15-day window ends \(Civ\. Code 2924m; its 15th day, Oct 11, 2027, is Columbus Day, a state holiday, so it runs to the next business day\*\)$/);
    expect(r.t.label).not.toMatch(/\) \(|Civil Code/);
    expect(r.t.produces).toBe('the trustee’s answer once the window ends. Until the sale is final, title stays with the former owner: hold off on the deed, possession and repairs');
    const n = press(r, 'The trustee says an eligible bidder gave notice: mark it');
    expect(n.t.label).toBe('An eligible bidder gave notice for 7 Elm St, so your win isn’t final until 5 p.m. on Nov 10, 2027, 45 days after the sale: until then that bidder can outbid you (Civil Code 2924m)');
    const u = seed({ id: 'w2', kind: 'trustee', stage: 'contract' }, sale('2027-09-20'), '2027-09-30');
    expect(u.t.label).toMatch(/until 5 p\.m\. on Oct 5, 2027, 15 days after the sale \(Civil Code 2924m\)$/);
    expect(u.t.produces).toMatch(/^the trustee’s answer once the 15 days pass \(a weekend or holiday moves the end to the next business day\*\)\. /);
    const m = seed({ id: 'w3', kind: 'trustee', stage: 'contract' }, [...sale('2027-10-06'), row('An eligible bidder gave notice of intent to bid', '2027-10-07', true, 'The trustee')], '2027-10-08');
    expect(m.t.label).toBe('An eligible bidder gave notice for 7 Elm St, so your win isn’t final until 5 p.m. on Nov 22, 2027: until then that bidder can outbid you. That’s when the 45-day window ends (Civ. Code 2924m; its 45th day, Nov 20, 2027, is a Saturday, so it runs to the next business day*)');
  });
  it('guide rows: what DeedOwl skips, and the state holidays it doesn’t work out', () => {
    const g = dateGuide({ kind: 'trustee', state: 'CA' } as Deal).filter((x) => /window|bid deadline/i.test(x.what));
    for (const x of g.slice(0, 2)) {
      expect(x.when).toMatch(/skipping weekends, court holidays and the state holidays it can work out/);
      expect(x.when).toMatch(/It doesn’t work out Lunar New Year, Diwali, the two Eids or days the Governor or President appoints/);
      expect(x.when).toMatch(/confirm the date with the trustee\*/);
      expect(x.when).not.toMatch(/though not Lunar New Year or Diwali/);
    }
  });
});

describe('T30-F2: a CA HOA sold step on a weekend 90th day runs to the next court day', () => {
  it('Sat Mar 6, 2027: the step and line through Mon Mar 8, then the ended step', () => {
    const r = seed({ id: 'h1', kind: 'hoa', stage: 'owned' }, sale('2026-12-06'), '2027-03-05', soldOwned('h1', '2026-12-07', '2027-01-10'));
    expect(r.t.key).toBe('ca-hoa-sold');
    expect(r.t.label).toBe('Ask your attorney what your sale of 7 Elm St on Jan 10, 2027 means for your buyer’s title*: an HOA foreclosure sale is subject to redemption (Civ. Code 5715(b)), so someone may still redeem until Mar 6, 2027, a Saturday, or until the next court day, Mar 8, 2027, if CCP 12a applies*. Once the period ends, Your next action asks whether anyone redeemed.');
    expect(stageHint('owned', r.d)).toBe('You sold it on Jan 10, 2027, while the redemption period may still run: someone may still redeem until Mar 6, 2027, a Saturday, or until the next court day, Mar 8, 2027, if CCP 12a applies*. See the next step, below.');
    const m8 = read('h1', '2027-03-08T19:00:00Z');
    expect(m8.t.key).toBe('ca-hoa-sold');
    expect(m8.t.label).toContain('so someone may still redeem until the next court day, Mar 8, 2027, today. The period’s last day, Mar 6, 2027, was a Saturday (CCP 12a*).'); // (calows25, CL34-2: no chain of colons)
    const m9 = read('h1', '2027-03-09T19:00:00Z');
    expect(m9.t.key).not.toBe('ca-hoa-sold');
    expect(m9.t.label).toMatch(/^The redemption period ended yesterday \(Mar 8, 2027, to be safe\*; its last day was Mar 6, 2027\)/ /* (xs1, CL35-1) */);
  });
  it('sold on the Sunday after: inside the extended period; a weekday end is unchanged', () => {
    const r = seed({ id: 'h2', kind: 'hoa', stage: 'owned' }, sale('2026-12-06'), '2027-03-08', soldOwned('h2', '2026-12-07', '2027-03-07'));
    expect(r.t.key).toBe('ca-hoa-sold');
    const w = seed({ id: 'h3', kind: 'hoa', stage: 'owned' }, sale('2026-12-08'), '2027-02-01', soldOwned('h3', '2026-12-09', '2027-01-10'));
    expect(w.t.label).toContain('so someone may still redeem until Mar 8, 2027. Once the period ends');
    expect(stageHint('owned', w.d)).toBe('You sold it on Jan 10, 2027, before the redemption period ends (Mar 8, 2027): someone may still redeem until then. See the next step, below.');
  });
});

describe('T30-F3 and CL30-4: a deal sold before its deed, with no deed date yet', () => {
  it('no month after the sale; once each month up to it is recorded, a closing step, not the keep-or-sell review', () => {
    const r = seed({ id: 'm1', kind: 'court', stage: 'owned' }, court1y(), '2027-01-20', soldOwned('m1', '2026-06-02', '2026-10-15', ['2026-06', '2026-07'].map(mo)));
    expect(r.t.label).toBe('Record Aug 2026’s costs for 7 Elm St, then each month’s costs up to its sale (Oct 15, 2026): months before the deed are holding time, not missed rent, so record what you paid (with any rent a tenant paid you)');
    const all = seed({ id: 'm2', kind: 'court', stage: 'owned' }, court1y(), '2027-01-20', soldOwned('m2', '2026-06-02', '2026-10-15', ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10'].map(mo)));
    const tasks = stageTasks(all.d, 'owned', all.p, all.now);
    expect(tasks.find((x) => x.key === 'month')).toBeUndefined();
    expect(tasks.find((x) => x.key === 'review')).toBeUndefined();
    expect(tasks.find((x) => x.key === 'sold-close')).toMatchObject({ label: 'You sold 7 Elm St on Oct 15, 2026: its record runs to the sale, so there’s nothing more to record for it', done: true });
    expect(surfaces(all)).not.toMatch(/Nov 2026’s|keep it as it is, improve it, refinance or sell/);
  });
  it('a CA HOA deal sold before its deed with no deed date; NV and unsold deals keep their steps', () => {
    const h = seed({ id: 'm3', kind: 'hoa', stage: 'owned' }, [...sale('2026-06-01'), row('Redemption period ends', '', true, 'The trustee'), row('Deed delivered (if no one redeemed)')], '2027-01-20', soldOwned('m3', '2026-06-02', '2026-08-15', ['2026-06', '2026-07', '2026-08'].map(mo)));
    expect(stageTasks(h.d, 'owned', h.p, h.now).map((x) => x.key)).toContain('sold-close');
    const u = seed({ id: 'm4', kind: 'court', stage: 'owned' }, court1y(), '2027-01-20', owned('m4', '2026-06-02', undefined, ['2026-06', '2026-07'].map(mo)));
    expect(stageTasks(u.d, 'owned', u.p, u.now).map((x) => x.key)).not.toContain('sold-close');
    const nv = seed({ id: 'm5', kind: 'court', stage: 'owned', state: 'NV', county: 'Clark' }, [...sale('2026-06-01'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')], '2027-01-20', soldOwned('m5', '2026-06-02', '2026-10-15', ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10'].map(mo)));
    expect(stageTasks(nv.d, 'owned', nv.p, nv.now).map((x) => x.key)).not.toContain('sold-close');
  });
});

describe('C30-F2 and CL30-3: a sold deal that was redeemed', () => {
  it('court: the money goes to the purchaser; whether that is the reader or the buyer is the attorney’s question', () => {
    const r = seed({ id: 'r1', kind: 'court', stage: 'owned' }, nocert('2026-06-01'), '2026-12-19', { ...pick('r1'), ...soldOwned('r1', '2026-06-02', '2026-11-01') });
    const a = press(r, REDEEMED_SOLD);
    expect(a.t.label).toBe('Settle the redemption money for 7 Elm St. Someone redeemed it after you sold it on Nov 1, 2026, which ends your buyer’s ownership: ask your attorney now whether the redemption money is yours or your buyer’s, and what you owe your buyer*');
    expect(a.t.produces).toMatch(/^the redemption money settled as your attorney advises, with a receipt\. /);
    expect(a.t.produces).toContain('The person who redeemed deposits it with the levying officer (usually the sheriff), who pays it to the purchaser at the sheriff’s sale (you, on its records), and a certificate of redemption is recorded (CCP 729.060, 729.080(b)). Ask the sheriff’s civil office when it will be paid.');
    expect(a.t.produces).not.toMatch(/your price|passes it on to you/);
    expect(labels(a)[0]).toBe('The redemption money for 7 Elm St is settled: mark it finished');
    expect(a.p.dates.find((x) => x.what === 'Redemption money collected')!.who).toBe('The levying officer (usually the sheriff), who holds the redemption money');
    expect(stageLabel(a.d.stage!, a.d)).toBe('Redeemed: settling the money');
    expect(stageHint(a.d.stage!, a.d)).toBe('It was redeemed after you sold it on Nov 1, 2026: no deed will come, and that ends your buyer’s ownership*. Ask your attorney now whose the redemption money is and what you owe your buyer, then settle it with a receipt and mark it finished.');
    const done = press(a, 'The redemption money for 7 Elm St is settled: mark it finished');
    expect(done.p.dates.some((x) => x.what === 'Redemption money collected' && x.resolved)).toBe(true);
    expect(stageLabel('passed', done.d)).toBe('Redeemed (settled)');
    expect(stageHint('passed', done.d)).toBe('It was redeemed after you sold it, and the redemption money is settled. Keep the receipt and your attorney’s advice with its records, then find your next property.');
  });
  it('HOA: the trustee who ran the sale; unsold deals keep “your price” and “I was repaid”', () => {
    const h = seed({ id: 'r2', kind: 'hoa', stage: 'owned' }, sale('2026-11-01'), '2027-02-02', soldOwned('r2', '2026-11-02', '2026-12-01'));
    const a = press(h, REDEEMED_SOLD);
    expect(a.t.produces).toContain('deposits it with the trustee who ran the sale*, who pays it to the purchaser');
    const u = seed({ id: 'r3', kind: 'court', stage: 'closed' }, [...nocert('2025-06-01'), YES('2025-06-07'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2025-06-08', true, 'Me')], '2026-12-10');
    const ua = press(u, REDEEMED);
    expect(ua.t.label).toBe('Collect the redemption money for 7 Elm St');
    expect(ua.t.produces).toMatch(/^the payoff \(your price, plus /);
    expect(ua.t.produces).toContain('who passes it on to you');
    expect(labels(ua)[0]).toBe('I was repaid for 7 Elm St: mark it finished');
    expect(ua.p.dates.find((x) => x.what === 'Redemption money collected')!.who).toBe('The levying officer (usually the sheriff), who holds the redemption money for you');
    expect(stageLabel(ua.d.stage!, ua.d)).toBe('Redeemed: collecting the payoff');
    expect(stageHint('passed', press(ua, 'I was repaid for 7 Elm St: mark it finished').d)).toBe('It was redeemed and you were repaid your price plus what the law adds. A fine result: find your next property.');
  });
});

describe('CL30-1: Home and My plan headings on California deals', () => {
  it('never split inside a citation, and the text under the heading keeps its period', () => {
    const r = seed({ id: 'h1', kind: 'hoa', stage: 'owned' }, sale('2026-11-01'), '2026-12-19', soldOwned('h1', '2026-11-02', '2026-12-01'));
    const [head, rest] = taskHeadParts(r.t.label, r.d.name, 'CA');
    // (calows23, CL31-1: a California heading over 30 words splits at its first ": " outside a citation.)
    expect(head).toBe('Ask your attorney what your sale of 7 Elm St on Dec 1, 2026 means for your buyer’s title*');
    expect(rest).toMatch(/^An HOA foreclosure sale is subject to redemption \(Civ\. Code 5715\(b\)\), so someone may still redeem until Jan 30, 2027, a Saturday, or until the next court day, Feb 1, 2027, if CCP 12a applies\*\. Once the period ends, Your next action asks whether anyone redeemed\.$/);
    const f = seed({ id: 'f2', kind: 'hoa', stage: 'closed' }, sale('2026-12-31'), '2027-04-01');
    // (X1c, item 18: the heading is now the action; the note, with its citation whole, is the text under it.)
    expect(taskHeadParts(f.t.label, f.d.name, 'CA')[0]).toBe('The redemption period for 7 Elm St may still run today, Apr 1, 2027: wait until after today before you mark that no one redeemed.');
    expect(taskHeadParts(f.t.label, f.d.name, 'CA')[1]).toMatch(/\(Gov\. Code 6700\), so it may run to the next court day, Apr 1, 2027, today \(CCP 12a; .*\*\)\./);
    const d = seed({ id: 'd1', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), NO('2026-06-07'), row('Deed or certificate recorded', '2026-12-01')], '2026-12-19', soldOwned('d1', '2026-06-02', '2026-12-01'));
    expect(taskHeadParts(d.t.label, d.d.name, 'CA')[1]).toMatch(/then mark it handled\.$/);
    const l = 'Do it for Pine St before the window ends (Civ. Code 2924m; its 15th day is Martin Luther King Jr. Day, a state holiday). The rule (Gov. Code 6700) says so';
    expect(taskHeadParts(l, 'Pine St', 'CA')).toEqual(['Do it for Pine St before the window ends (Civ. Code 2924m; its 15th day is Martin Luther King Jr. Day, a state holiday).', 'The rule (Gov. Code 6700) says so.']);
    expect(taskHeadParts(l, 'Pine St')[0]).toBe('Do it for Pine St before the window ends (Civ.');
  });
  it('other states keep their split', () => {
    const l = 'Check 9 Oak St with the county: the clerk says the sale is final (Civ. Prac. & Rem. Code 34.0445), and the deed comes next week. Then record it';
    expect(taskHeadParts(l, '9 Oak St', 'TX')).toEqual(taskHeadParts(l, '9 Oak St'));
    expect(taskHeadParts(l, '9 Oak St', 'TX')[1]).not.toMatch(/\.$/);
  });
});

describe('CL30-2 and CL30-6: the sold “No” deed step and the debt-paid pointer', () => {
  it('“If you don’t have the deed of sale yet”', () => {
    const d = seed({ id: 'd1', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), NO('2026-06-07'), row('Deed or certificate recorded', '2026-12-01')], '2026-12-19', soldOwned('d1', '2026-06-02', '2026-12-01'));
    expect(d.t.label).toBe('Do you have your deed of sale for 7 Elm St? Your date for it in Key dates, Dec 1, 2026, has passed. If you don’t have the deed of sale yet, ask the levying officer (usually the sheriff) for it (CCP 701.660). Once you have it, ask your attorney whether your buyer needs anything more from you*, then mark it handled');
  });
  it('the pick set the “Redemption period ends” row to 3 months after the sale', () => {
    const y = seed({ id: 'y2', kind: 'court', stage: 'closed' }, [...sale('2026-10-01'), YES('2026-10-02')], '2026-12-19', pick('y2'));
    expect(y.t.label).toMatch(/that pick set the date on the “Redemption period ends” row in your Key dates to 3 months after the sale\. Your answer here replaces it$/);
    expect(datesLines(y).some((l) => /^Jan 1, 2027: Redemption period ends/.test(l))).toBe(true);
  });
});
