import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { caCourtHoliday, caWindowEndOf, caWindowWords, dealPacketText, EMPTY_PACKET, loadPacket, nextAction, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, stageHint, stageTasks } from './dealStage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows20: LOW batch 20 (round CA-28). California court sales: the pick window's answers side by side, with the same
// weight (CL28-1); Mar 31 and the courts' Farmworkers Day both counted (C28-F1); the sold "No" deed step stays until it's
// marked (T28-F1); the 1-year answer isn't followed by the 3-month end (CL28-2); the question-open CCP 12a sentence
// (CL28-3); where the "debt paid" pick was made (CL28-4); no "start its record at the deed" after the sale (CL28-5).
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
const PRESS = 'then press “No one redeemed” or “Someone redeemed it” once they answer';

afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });

const classes = (r: R) => buttonsOf(r).map((b) => (b.props as unknown as { className: string }).className);
const DEED_OF_SALE = 'I have the deed of sale: mark it handled';

describe('CL28-1: the pick window’s answers, side by side', () => {
  it('“Yes” answered: 3 months, 1 year, then someone redeemed, all with the same weight', () => {
    const r = seed({ id: 'a1', kind: 'court', stage: 'owned' }, [...nocert('2026-06-01'), YES('2026-06-07'), ASKED('2026-12-10')], '2026-12-19', { ...pick('a1'), ...soldOwned('a1', '2026-06-02', '2026-11-01') });
    expect(labels(r)).toEqual([THREE, ONE_YEAR('Jun 1, 2027'), 'Someone redeemed it after I sold it: settle the money']);
    expect(classes(r)).toEqual(['btn btn-secondary', 'btn btn-secondary', 'btn btn-secondary']);
    // (the text names them in the same order: which period applies, then whether anyone redeemed)
    expect(r.t.label).toMatch(/which period applies to 7 Elm St and whether anyone redeemed: the redemption period ended on Sep 1, 2026 \(3 months\) if .*, or runs until Jun 1, 2027 \(1 year\) if not\./); // (X1c, item 20)
  });
  it('question open: “The notice doesn’t say so” stays last', () => {
    const r = seed({ id: 'a2', kind: 'court', stage: 'owned' }, nocert('2026-06-01'), '2026-12-19', { ...pick('a2'), ...soldOwned('a2', '2026-06-02', '2026-11-01') });
    expect(labels(r)).toEqual([THREE, ONE_YEAR('Jun 1, 2027'), 'Someone redeemed it after I sold it: settle the money', 'The notice doesn’t say so: mark it']);
    expect(new Set(classes(r))).toEqual(new Set(['btn btn-secondary']));
  });
  it('other ended steps keep their filled main button', () => {
    const r = seed({ id: 'a3', kind: 'court', stage: 'owned' }, [...nocert('2025-06-01'), YES('2025-06-07')], '2026-12-10', soldOwned('a3', '2025-06-02', '2026-11-20'));
    expect(labels(r)[0]).toBe('No one redeemed: mark it handled');
    expect(classes(r)[0]).toBe('btn');
  });
});

describe('C28-F1: Mar 31, 2027 and Apr 9, 2027 both count', () => {
  it('caCourtHoliday and the 2924m windows', () => {
    expect(['2027-03-31', '2027-04-09', '2026-03-31', '2028-03-31'].map(caCourtHoliday)).toEqual([true, true, true, true]);
    const p = (s: string) => ({ ...EMPTY_PACKET, dates: [row('Sale day', s)] });
    expect(caWindowEndOf(p('2027-03-16'), 15)).toEqual({ end: '2027-04-01', raw: '2027-03-31' });
    expect(caWindowEndOf(p('2027-03-25'), 15)).toEqual({ end: '2027-04-12', raw: '2027-04-09' });
    expect(caWindowWords(p('2027-03-16'), 15)).toBe('when the 15-day window ends (its 15th day, Mar 31, 2027, is Farmworkers Day, a state holiday, so it runs to the next business day*)');
  });
  it('a court 1-year end on Wed Mar 31, 2027: the asterisked note, naming both days', () => {
    const r = seed({ id: 'h1', kind: 'court', stage: 'owned' }, [...nocert('2026-03-31'), YES('2026-04-01'), row(PAID_NO, '2026-04-02', true, 'The sheriff’s civil office')], '2027-04-01', owned('h1', '2026-04-01'));
    expect(r.t.label).toBe('The redemption period for 7 Elm St may still run today, Apr 1, 2027: wait until after today before you mark that no one redeemed. Its last day, Mar 31, 2027, was Farmworkers Day (Gov. Code 6700), so it may run to the next court day, Apr 1, 2027, today (CCP 12a; the courts close for it on Apr 9, 2027, so whether it applies is a legal question*). After that day, ask the sheriff’s civil office in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.');
    expect(read('h1', '2027-04-02T19:00:00Z').t.label).toMatch(/^The redemption period ended 2 days ago \(Mar 31, 2027\)/);
  });
  it('an end on Fri Apr 9, 2027 still runs to Mon Apr 12', () => {
    const a = seed({ id: 'h2', kind: 'hoa', stage: 'closed' }, sale('2027-01-09'), '2027-04-10');
    expect(a.t.label).toMatch(/^The redemption period for 7 Elm St may run to Apr 12, 2027: wait until after that day before you mark that no one redeemed\. Its last day, Apr 9, 2027, was a court holiday, so it may run to the next court day, Apr 12, 2027 \(CCP 12a/);
  });
});

describe('T28-F1: the sold “No” deed step stays until it’s marked', () => {
  const rows = (): Row[] => [...sale('2026-10-01'), row('Deed or certificate recorded', '2027-01-05', false, 'Escrow Co'), row('Notice of sale: no redemption (deed of sale)', '2026-10-07', true, 'The notice of sale')];
  it('Cancel on the confirm, then the typed day comes: the step asks, and the press keeps the date', () => {
    const r = seed({ id: 's1', kind: 'court', stage: 'owned' }, rows(), '2026-12-19', soldOwned('s1', '2026-10-02', '2026-12-01'));
    expect(r.t.key).toBe('ca-court-sold-no');
    let asked = '';
    (globalThis as unknown as { window: unknown }).window = { confirm: (m: string) => { asked = m; return false; } };
    const c = press(r, DEED_OF_SALE);
    expect(asked).toContain('If not, choose Cancel: your date stays, and you can mark it once you have it.');
    expect(c.p.dates).toEqual(r.p.dates);
    for (const day of ['2027-01-05', '2027-01-06', '2027-01-20']) {
      const later = read('s1', `${day}T19:00:00Z`);
      expect(later.t.key).toBe('ca-court-sold-no');
      expect(later.t.label).toBe(`Do you have your deed of sale for 7 Elm St? Your date for it in Key dates, Jan 5, 2027, ${day === '2027-01-05' ? 'is today' : 'has passed'}. If you don’t have the deed of sale yet, ask the levying officer (usually the sheriff) for it (CCP 701.660). Once you have it, ask your attorney whether your buyer needs anything more from you*, then mark it handled`);
      expect(labels(later)).toEqual([DEED_OF_SALE]);
      expect(stageHint('owned', later.d)).toBe('You sold it on Dec 1, 2026, and the sale had no redemption period: get your deed of sale if you don’t have it. See the next step, below.');
      expect(surfaces(later)).not.toMatch(/Renting or holding|rent and costs/);
      expect(datesLines(later)).toContain('Jan 5, 2027: Deed or certificate recorded (Escrow Co) — open: see Your next action');
    }
    (globalThis as unknown as { window: unknown }).window = { confirm: () => { throw new Error('asked'); } };
    const done = press(read('s1', '2027-01-06T19:00:00Z'), DEED_OF_SALE);
    expect(done.p.dates.find((x) => x.what === 'Deed or certificate recorded')).toEqual(row('Deed or certificate recorded', '2027-01-05', true, 'Escrow Co'));
    expect(done.p.dates).toHaveLength(r.p.dates.length);
    expect(done.t.key).not.toBe('ca-court-sold-no');
  });
  it('a ticked deed of sale: nothing to ask', () => {
    const r = seed({ id: 's2', kind: 'court', stage: 'owned' }, rows().map((x) => (x.what === 'Deed or certificate recorded' ? { ...x, when: '2026-12-10', resolved: true } : x)), '2026-12-19', soldOwned('s2', '2026-10-02', '2026-12-01'));
    expect(r.t.key).not.toBe('ca-court-sold-no');
  });
});

describe('CL28-2: after the 1-year answer, no 3-month end', () => {
  it('question open → “It’s 1 year”: the attorney step names only the 1-year end', () => {
    const r = seed({ id: 'y1', kind: 'court', stage: 'owned' }, nocert('2026-06-01'), '2026-12-19', { ...pick('y1'), ...soldOwned('y1', '2026-06-02', '2026-11-01') });
    const y = press(r, ONE_YEAR('Jun 1, 2027'));
    expect(y.t.key).toBe('ca-court-sold-yes');
    expect(y.t.label).toBe('Ask your attorney what your sale of 7 Elm St on Nov 1, 2026 means for your buyer’s title*: the sale was subject to redemption, so someone may still redeem until Jun 1, 2027 (1 year, as you marked). Once the period ends, Your next action asks whether anyone redeemed.');
    expect(surfaces(y)).not.toMatch(/Sep 1, 2026|3 months/);
  });
  it('a sold “Yes” deal with no 1-year answer keeps both ends', () => {
    const r = seed({ id: 'y2', kind: 'court', stage: 'owned' }, [...nocert('2026-06-01'), YES('2026-06-07')], '2026-12-19', soldOwned('y2', '2026-06-02', '2026-11-01'));
    expect(r.t.label).toContain('someone may still redeem until Jun 1, 2027; if the sale paid off the judgment with interest and costs, the period ended on Sep 1, 2026.');
  });
});

describe('CL28-3: the question-open step with a CCP 12a note', () => {
  it('no “has ended” beside “may still run”; the day to ask from, named', () => {
    const r = seed({ id: 'c1', kind: 'court', stage: 'owned' }, nocert('2026-03-06'), '2027-03-08', soldOwned('c1', '2026-03-07', '2026-11-01'));
    expect(r.t.label).toContain(`If it does, the redemption period was 1 year after the sale, or 3 months if the sale paid off the judgment with interest and costs. If it was 1 year, it may still run today, Mar 8, 2027, since its last day was a Saturday (CCP 12a*). From Mar 9, 2027, ask the sheriff’s civil office in writing whether anyone redeemed, ${PRESS}.`);
    expect(r.t.label).not.toMatch(/has ended|After that day/);
    // (the day before the next court day: “may run to”)
    expect(read('c1', '2027-03-07T19:00:00Z').t.label).toContain('If it was 1 year, it may run to Mar 8, 2027, since its last day was a Saturday (CCP 12a*). From Mar 9, 2027, ask');
  });
});

describe('CL28-4: where the “debt paid” pick was made', () => {
  it('rent and commercial name the Analyze tab and what the pick did (calows21, C29-F2)', () => {
    const base = (): Row[] => [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)'), YES('2026-06-07')];
    const r = seed({ id: 'p1', kind: 'court', stage: 'owned' }, base(), '2026-12-19', { ...pick('p1'), ...owned('p1', '2026-06-02') });
    expect(r.t.key).toBe('ca-court-paid');
    expect(r.t.label).toMatch(/\. You picked “debt paid” earlier, in Analyze’s “Fix and flip \(fix and sell\)” numbers; that pick set the date on the “Redemption period ends” row in your Key dates to 3 months after the sale\. Your answer here replaces it$/);
    const c = seed({ id: 'p2', kind: 'court', stage: 'owned', plan: 'commercial' }, base(), '2026-12-19', { ...pick('p2'), ...owned('p2', '2026-06-02') });
    expect(c.t.label).toBe(r.t.label);
    expect(labels(r)).toEqual(['It didn’t, or I’m not sure: use 1 year', 'The sale paid the debt: mark it (3 months)']);
  });
});

describe('CL28-5: a deal sold before its deed date', () => {
  it('isn’t told to start its record at the deed', () => {
    // (the deed typed for a later day, then “It was 3 months…” and “I have the deed…”, OK on the confirm: dated today)
    const r = seed({ id: 'm1', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)', '2027-01-15'), YES('2026-06-07'), ASKED('2026-12-10')], '2026-12-19', { ...pick('m1'), ...soldOwned('m1', '2026-06-02', '2026-11-01') });
    (globalThis as unknown as { window: unknown }).window = { confirm: () => true };
    const deed = press(press(r, THREE), 'I have the deed, and it’s recorded: mark it handled');
    expect(deed.p.dates.find((x) => x.what === 'Deed delivered (if no one redeemed)')).toMatchObject({ when: '2026-12-19', resolved: true });
    const month = stageTasks(deed.d, 'owned', deed.p, deed.now).find((x) => x.key === 'month')!;
    // (calows21, CL29-5: the costs named, and a result under “You’ll have”)
    expect(month.label).toBe('Record Jul 2026’s costs for 7 Elm St, then each month’s costs up to its sale (Nov 1, 2026): months before the deed are holding time, not missed rent, so record what you paid (with any rent a tenant paid you)');
    expect(month.produces).toBe('its holding costs up to the sale, in its deal packet');
    expect(surfaces(deed)).not.toMatch(/start its record at the deed|change “Bought on”/);
  });
  it('an unsold deal keeps the option', () => {
    const r = seed({ id: 'm2', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)', '2027-01-15'), YES('2026-06-07'), ASKED('2026-12-10')], '2026-12-19', { ...pick('m2'), ...soldOwned('m2', '2026-06-02', '2026-11-01') });
    (globalThis as unknown as { window: unknown }).window = { confirm: () => true };
    const deed = press(press(r, THREE), 'I have the deed, and it’s recorded: mark it handled');
    localStorage.setItem(OWNED_KEY, JSON.stringify(owned('m2', '2026-06-02')[OWNED_KEY]));
    const u = read('m2', deed.clock);
    const month = stageTasks(u.d, 'owned', u.p, u.now).find((x) => x.key === 'month')!;
    expect(month.label).toBe('Record Jul 2026’s costs for 7 Elm St, or start its record at the deed (Dec 19, 2026)');
  });
});
