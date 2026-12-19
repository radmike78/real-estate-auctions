import { type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_BID_ROW, CA_COURT_RED_NO, CA_COURT_RED_YES, CA_INTENT_ROW, caCourtAnswer, caCourtHoliday, caCourtUnconfirmed, caRedemption, caWindowEnd, dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, packetSections, rentWaitNote, savePacket, suggestedDates, type PacketData } from './dealPacket';
import { certificateFirst, dealNextTask, redemptionEnd, stageTasks } from './dealStage';
import { PLAYBOOKS } from './playbooks';
import TaskActions from '../components/TaskActions';

// California fixes from the second California review (cafix2): a court sale asks whether its notice of sale says it's
// subject to redemption (F1), the 2924m windows roll over court holidays (F2), are never a generic date task (F3) and
// show as worked out in Key dates (F4), and the guide team pages carry no Nevada statute outside Nevada (F5).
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
const row = (what: string, when = '', resolved = false): Row => ({ what, when, who: '', ...(resolved ? { resolved: true } : {}) });

const read = (id: string, clock: string) => {
  const now = new Date(clock);
  const d = loadDeals().find((x) => x.id === id)!;
  const p = loadPacket(`analyzed:${d.id}`);
  const t = dealNextTask(d, p, now);
  const lines = packetSections(d, p, now).find((x) => x.key === 'dates')!.lines;
  return { d, p, now, clock, t, words: t.text ?? t.label, lines, next: lines.find((x) => /^Next:/.test(x)) ?? '', dl: dealPacketText(d, p, now) };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', deal.state ?? 'CA');
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  return read(d.id, clock);
};
/** Presses one of a step's buttons as the packet page does (the real TaskActions handler), then reads the deal again. */
const press = (r: ReturnType<typeof seed>, label: string, day = r.clock.slice(0, 10)) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  const buttons = (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
  const b = buttons.find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${buttons.map((x) => x.props.children).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  return read(r.d.id, clock);
};
const buttons = (t: ReturnType<typeof dealNextTask>) => [t.tick, t.record, t.advance, t.advance2, t.redate, t.undo].filter(Boolean).map((b) => b!.label);
const pick = (id: string, state: string, kind: string, rule: 'caJudicialPaid' | 'none') => ({
  [`fsf.bid.analyzed-${id}.v1`]: { minimumBid: 240000, exitValue: 340000, repairs: 35000, redemptionMonths: rule === 'caJudicialPaid' ? 3 : 0, redemptionRatePct: rule === 'caJudicialPaid' ? 10 : 0, redemptionChecked: rule === 'none' ? 1 : 0 },
  [`fsf.bid.analyzed-${id}.v1.typed.v1`]: [`rulePick_${state}_${kind}_${rule}`],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
});
afterEach(() => { vi.useRealTimers(); });

const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
/** A California court win, paid, with the certificate-first rows "Start with the usual dates" gives. */
const courtWon = (cert = ''): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded', cert, !!cert), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];

describe('F1: a California court sale asks whether its notice of sale says it is subject to redemption', () => {
  it('won and paid, not answered: the question leads, with no redemption button, and every redemption line is conditional', () => {
    const r = seed({ id: 'c1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05');
    expect(caCourtUnconfirmed(r.d)).toBe(true);
    expect(r.t.key).toBe('ca-court-redemption');
    expect(r.t.label).toMatch(/^Check the notice of sale for 7 Elm St: does it say the property is sold subject to the right of redemption\?/);
    expect(r.t.label).toContain('CCP 701.660, 701.680)*');
    expect(buttons(r.t)).toEqual([NO, YES]);
    const g = dateGuide(r.d).find((x) => x.what === 'Redemption period ends')!;
    expect(g.when).toMatch(/^Only if the notice of sale says the property is sold subject to the right of redemption \(CCP 729\.010\(b\)\(1\)\): then 1 year after the sale/);
    expect(g.when).toContain('pick “No redemption” in Fix and sell');
    expect(r.lines).toContain('Dec 1, 2027: Redemption period ends (worked out from the sale day, if the notice of sale says the sale is subject to redemption; confirm it) — open');
    expect(r.dl).toContain('if the notice of sale says the sale is subject to redemption');
    expect(rentWaitNote('CA', 'court', 'c1')).toMatch(/^A California court sale has a redemption period only if the notice of sale says the property is sold subject to the right of redemption \(CCP 729\.010\)/);
    expect(rentWaitNote('CA', 'court', 'c1')).toContain('answer in the deal packet, or pick “No redemption” in Fix and sell and confirm it there with “I’ve checked the records”');
    // (The plan lists it right after the payment.)
    expect(stageTasks(r.d, 'contract', r.p, r.now).map((t) => t.key).slice(0, 2)).toEqual(['ev-terms', 'ca-court-redemption']);
  });

  it('not paid yet: the payment leads, and the question waits', () => {
    const r = seed({ id: 'c2', kind: 'court', stage: 'contract' }, [row('Sale day', '2026-12-01', true), row('Payment deadline'), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')], '2026-12-02');
    expect(r.t.key).not.toBe('ca-court-redemption');
    expect(stageTasks(r.d, 'contract', r.p, r.now).some((t) => t.key === 'ca-court-redemption')).toBe(false);
  });

  it('“No”: the plain deed steps, as “No redemption” in Fix and sell gives (rows dropped, the certificate row is the deed’s)', () => {
    const r = press(seed({ id: 'c3', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05'), NO);
    expect(caCourtAnswer('c3')).toBe('no');
    expect(caRedemption(r.d)).toBe(false);
    expect(certificateFirst(r.d)).toBe(false);
    expect(r.p.dates.map((x) => x.what)).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', CA_COURT_RED_NO]);
    expect(r.p.dates.find((x) => x.what === CA_COURT_RED_NO)).toMatchObject({ when: '2026-12-05', resolved: true });
    expect(suggestedDates(r.d)).not.toContain('Redemption period ends');
    expect(rentWaitNote('CA', 'court', 'c3')).toBeNull();
    expect(r.t.key).not.toBe('ca-court-redemption');
    expect(JSON.stringify(r.t)).not.toMatch(/redeem/i);
    expect(r.lines.join(' ')).not.toMatch(/Redemption period ends/);
    expect(stageTasks(r.d, 'contract', r.p, r.now).find((t) => t.key === 'record')!.label).toBe('Get the deed for 7 Elm St recorded');
  });

  it('“Yes”: the certificate steps, 1 year by default, worded as fact again', () => {
    const r = press(seed({ id: 'c4', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05'), YES);
    expect(caCourtAnswer('c4')).toBe('yes');
    expect(caCourtUnconfirmed(r.d)).toBe(false);
    expect(certificateFirst(r.d)).toBe(true);
    expect(redemptionEnd(r.d, r.p)).toBe('2027-12-01');
    expect(r.t.key).not.toBe('ca-court-redemption');
    expect(buttons(r.t)).toContain('Someone redeemed it: collect the payoff (the redemption period runs until Dec 1, 2027)');
    expect(dateGuide(r.d).find((x) => x.what === 'Redemption period ends')!.when).toMatch(/^1 year after the sale, or 3 months if/);
    expect(r.lines).toContain('Dec 1, 2027: Redemption period ends (worked out from the sale day; confirm it) — open');
    expect(rentWaitNote('CA', 'court', 'c4')).toMatch(/^After a California court sale subject to redemption/);
  });

  it('at the certificate stage, not answered: the question leads and the Next line carries the condition; the redeem button is conditional', () => {
    const r = seed({ id: 'c5', kind: 'court', stage: 'closed' }, courtWon('2026-12-04'), '2026-12-20');
    expect(r.t.key).toBe('ca-court-redemption');
    expect(r.next).toBe('Next: Redemption period ends, in 346 days (if the notice of sale says the sale is subject to redemption: see Your next action)');
    const fw = stageTasks(r.d, 'closed', r.p, r.now).find((t) => t.key === 'first-week')!;
    expect(fw.advance2!.label).toBe('Someone redeemed it: collect the payoff (if the sale is subject to redemption, the period runs until Dec 1, 2027)');
    // (“No” here: the ticked certificate row becomes the deed's, its date kept.)
    const no = press(r, NO);
    expect(no.p.dates.find((x) => x.what === 'Deed or certificate recorded')).toMatchObject({ when: '2026-12-04', resolved: true });
    expect(certificateFirst(no.d)).toBe(false);
    expect(no.t.key).toBe('first-week');
    expect(no.next).not.toMatch(/Redemption/);
  });

  it('the packet answer wins over Fix and sell’s pick; “debt paid” still sets 3 months after a “Yes”', () => {
    const a = seed({ id: 'c6', kind: 'court', stage: 'contract' }, [...courtWon(), row(CA_COURT_RED_YES, '2026-12-05', true)], '2026-12-05', pick('c6', 'CA', 'court', 'none'));
    expect(caRedemption(a.d)).toBe(true);
    const b = seed({ id: 'c7', kind: 'court', stage: 'contract' }, [...courtWon(), row(CA_COURT_RED_NO, '2026-12-05', true)], '2026-12-05', pick('c7', 'CA', 'court', 'caJudicialPaid'));
    expect(caRedemption(b.d)).toBe(false);
    const c = seed({ id: 'c8', kind: 'court', stage: 'closed' }, [...courtWon('2026-12-04'), row(CA_COURT_RED_YES, '2026-12-05', true)], '2026-12-20', pick('c8', 'CA', 'court', 'caJudicialPaid'));
    expect(redemptionEnd(c.d, c.p)).toBe('2027-03-01');
    // ("No redemption" picked in Fix and sell, no answer: the plain deed steps, no question.)
    const d = seed({ id: 'c9', kind: 'court', stage: 'contract' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Deed or certificate recorded')], '2026-12-05', pick('c9', 'CA', 'court', 'none'));
    expect(caCourtUnconfirmed(d.d)).toBe(false);
    expect(d.t.key).not.toBe('ca-court-redemption');
  });

  it('an HOA sale (always subject to redemption, Civil Code 5715(b)) and a Nevada sheriff’s sale are not asked', () => {
    const h = seed({ id: 'h1', kind: 'hoa', stage: 'contract' }, courtWon(), '2026-12-05');
    expect(caCourtUnconfirmed(h.d)).toBe(false);
    expect(h.t.key).not.toBe('ca-court-redemption');
    expect(dateGuide(h.d).find((x) => x.what === 'Redemption period ends')!.when).toBe('90 days after the sale.');
    const nv = seed({ id: 'n1', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05');
    expect(caCourtUnconfirmed(nv.d)).toBe(false);
    expect(nv.t.key).not.toBe('ca-court-redemption');
  });
});

describe('F2: the 2924m windows roll over California court holidays', () => {
  it('works out the judicial holidays for any year (CCP 135; Gov. Code 6700, 6701; Farmworkers Day 2027 observed Fri Apr 9)', () => {
    for (const day of ['2026-12-25', '2027-01-01', '2027-01-18', '2027-02-12', '2027-02-15', '2027-04-09', '2027-03-31', '2026-03-31', '2028-03-31', '2027-05-31', '2027-06-18', '2027-07-05', '2026-09-07', '2026-09-25', '2026-11-11', '2026-11-26', '2026-11-27', '2027-12-24', '2027-12-31', '2030-02-12', '2031-01-20']) expect([day, caCourtHoliday(day)]).toEqual([day, true]);
    // (Columbus Day, Admission Day, Genocide Remembrance Day and ordinary days aren't court holidays.)
    // (calows20, C28-F1: Mar 31, 2027 counts too, as Gov. Code 6700's day, beside the courts' Apr 9.)
    for (const day of ['2026-10-12', '2026-09-09', '2027-04-23', '2026-12-24', '2026-12-28', '2027-01-19', '2026-11-12']) expect([day, caCourtHoliday(day)]).toEqual([day, false]);
  });

  it('a 15-day window ending on Christmas runs to Monday, and the step says “when the 15-day window ends”', () => {
    const r = seed({ id: 't1', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2026-12-10', true), row('Payment deadline', '2026-12-10', true), row(CA_INTENT_ROW), row(CA_BID_ROW)], '2026-12-12');
    expect(caWindowEnd(r.p, 15)).toBe('2026-12-28');
    expect(r.t.key).toBe('ca-2924m');
    expect(r.t.label).toContain('until 5 p.m. on Dec 28, 2026, when the 15-day window ends (Civ. Code 2924m; its 15th day, Dec 25, 2026, is Christmas Day, a state holiday, so it runs to the next business day*)');
    expect(r.t.label).not.toContain('15 days after the sale');
    expect(r.lines).toContain('Dec 28, 2026: Intent-to-bid window ends (worked out from the sale day; confirm it with the trustee) — open');
  });

  it('a 45-day window ending on Martin Luther King Jr. Day runs to Tuesday', () => {
    const r = seed({ id: 't2', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2026-12-04', true), row('Payment deadline', '2026-12-04', true), row(CA_INTENT_ROW), row(CA_BID_ROW)], '2026-12-10');
    expect(caWindowEnd(r.p, 45)).toBe('2027-01-19');
    expect(caWindowEnd(r.p, 15)).toBe('2026-12-21');
    expect(r.t.label).toContain('Dec 21, 2026, when the 15-day window ends (Civ. Code 2924m; its 15th day, Dec 19, 2026, is a Saturday');
    const n = press(r, 'The trustee says an eligible bidder gave notice: mark it');
    expect(n.t.label).toContain('until 5 p.m. on Jan 19, 2027: until then that bidder can outbid you. That’s when the 45-day window ends (Civ. Code 2924m; its 45th day, Jan 18, 2027, is Martin Luther King Jr. Day, a state holiday');
  });

  it('a window that lands on a business day keeps “15 days after the sale”', () => {
    const r = seed({ id: 't3', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row(CA_INTENT_ROW), row(CA_BID_ROW)], '2026-12-05');
    expect(r.t.label).toContain('until 5 p.m. on Dec 16, 2026, 15 days after the sale (Civil Code 2924m)');
  });
});

describe('F3: the 2924m windows are never a generic date task', () => {
  const unpaid = (): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline'), row('Deed recorded'), row(CA_INTENT_ROW), row(CA_BID_ROW)];
  it('won, not paid: the payment leads every day, with the trustee’s deed, and the Next line names the payment', () => {
    for (const day of ['2026-12-05', '2026-12-15', '2026-12-16', '2026-12-17', '2027-01-20']) {
      const r = seed({ id: 'u1', kind: 'trustee', stage: 'contract' }, unpaid(), day);
      expect([day, r.t.key]).toEqual([day, 'ev-terms']);
      expect(r.t.produces).toBe('the receipt, and the trustee’s deed you’re owed once the sale is final, in its evidence log');
      expect(r.next).toBe('Next: the payment, until you mark it paid (see Your next action).');
      expect(r.words).not.toMatch(/Intent-to-bid|Eligible bid|the deadline met/);
      expect(r.dl).not.toMatch(/Today: Intent|the deadline met/);
    }
  });

  it('after the deed, a date typed on a window row never becomes “Today: … the deadline met”', () => {
    for (const stage of ['closed', 'owned'] as const) for (const day of ['2026-12-10', '2026-12-16', '2026-12-20']) {
      const r = seed({ id: 'u2', kind: 'trustee', stage }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Deed recorded', '2026-12-05', true), row(CA_INTENT_ROW, '2026-12-16'), row(CA_BID_ROW, '2026-12-20')], day);
      expect([stage, day, r.t.key === 'date' && /Intent-to-bid|Eligible bid/.test(r.t.label)]).toEqual([stage, day, false]);
      for (const t of stageTasks(r.d, stage, r.p, r.now)) expect(t.produces).not.toContain('the deadline met');
      expect(r.next).not.toMatch(/Intent-to-bid|Eligible bid/);
    }
  });

  it('Nevada trustee sales keep their own steps (no 2924m rows are touched)', () => {
    const r = seed({ id: 'nv', kind: 'trustee', stage: 'contract', state: 'NV', county: 'Clark' }, unpaid(), '2026-12-16');
    expect(r.t.produces).not.toContain('trustee’s deed you’re owed once the sale is final');
  });
});

describe('F4: Key dates shows the worked-out 2924m dates as worked out, and keeps them once answered', () => {
  const paid = (): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Deed recorded'), row(CA_INTENT_ROW), row(CA_BID_ROW)];
  it('the 15-day row says it was worked out, in the summary and the download', () => {
    const r = seed({ id: 'k1', kind: 'trustee', stage: 'contract' }, paid(), '2026-12-05');
    expect(r.lines).toContain('Dec 16, 2026: Intent-to-bid window ends (worked out from the sale day; confirm it with the trustee) — open');
    expect(r.dl).toContain('Dec 16, 2026: Intent-to-bid window ends (worked out from the sale day; confirm it with the trustee) — open');
  });

  it('after “an eligible bidder gave notice” the 15-day date stays, and the 45-day row is worked out too', () => {
    const r = press(seed({ id: 'k2', kind: 'trustee', stage: 'contract' }, paid(), '2026-12-05'), 'The trustee says an eligible bidder gave notice: mark it');
    expect(r.p.dates.find((x) => x.what === CA_INTENT_ROW)).toMatchObject({ when: '2026-12-16', resolved: true });
    expect(r.lines).toContain('Dec 16, 2026: Intent-to-bid window ends — handled');
    expect(r.lines).toContain('Jan 15, 2027: Eligible bid deadline (45 days; worked out from the sale day; confirm it with the trustee) — open');
    expect(r.lines.join(' ')).not.toMatch(/No date: Intent-to-bid/);
  });

  it('“No eligible bidder gave notice in time” stamps the window’s end, not today', () => {
    const r = press(seed({ id: 'k3', kind: 'trustee', stage: 'contract' }, paid(), '2026-12-17'), 'No eligible bidder gave notice in time: mark it handled');
    expect(r.p.dates.find((x) => x.what === CA_INTENT_ROW)).toMatchObject({ when: '2026-12-16', resolved: true });
    // (Paid after the window, from the unpaid branch: the same step and stamp.)
    const u = seed({ id: 'k4', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2026-12-01', true), row('Payment deadline'), row('Deed recorded'), row(CA_INTENT_ROW), row(CA_BID_ROW)], '2026-12-17');
    const paidNow = press(u, 'I paid: mark it handled');
    expect(paidNow.t.key).toBe('ca-2924m');
    const done = press(paidNow, 'No eligible bidder gave notice in time: mark it handled');
    expect(done.p.dates.find((x) => x.what === CA_INTENT_ROW)).toMatchObject({ when: '2026-12-16', resolved: true });
  });
});

describe('F5: the guide team pages name Nevada’s NRS 40.255 only on Nevada guides', () => {
  const eviction = (key: string) => PLAYBOOKS.find((g) => g.key === key)!.team.find((t) => t.role === 'Eviction help')!;
  it('California guides give California’s rules', () => {
    for (const key of ['caforeclosure', 'cahoa', 'casheriff', 'cairs']) {
      const e = eviction(key);
      expect([key, /Nevada|NRS/.test(e.when)]).toEqual([key, false]);
      expect(e.when).toContain('CCP 1161a');
      expect(e.when).toMatch(/\*$/);
    }
    expect(eviction('caforeclosure').when).toContain('trustee’s deed is recorded');
    expect(eviction('casheriff').when).toContain('CCP 729.080(a)');
    expect(eviction('cahoa').when).toContain('CCP 729.090');
    expect(eviction('cairs').when).toContain('26 U.S.C. 6337(b), 6338');
  });

  it('no guide outside Nevada mentions Nevada or an NRS section on its team page; Nevada keeps its note', () => {
    for (const g of PLAYBOOKS.filter((x) => x.state && x.state !== 'NV')) for (const t of g.team) expect([g.key, t.role, /Nevada|NRS /.test(t.when)]).toEqual([g.key, t.role, false]);
    const nv = PLAYBOOKS.filter((x) => (x.state ?? 'NV') === 'NV' && x.team.some((t) => t.role === 'Eviction help' && /NRS 40\.255/.test(t.when)));
    expect(nv.length).toBeGreaterThan(0);
  });
});
