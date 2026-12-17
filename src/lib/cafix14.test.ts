import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_COURT_PAID_NO, CA_COURT_PAID_YES, caCourtAsksNow, caCourtConflict, caCourtMonths, caCourtPaidAnswer, caCourtThreeMonthNote, dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, rentWaitNote, savePacket, syncCaCourtNoneRows, undoCaCourtNoneConfirm, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask, lawRedemptionEnd, redemptionEnd, redemptionMarkWait, stageTasks } from './dealStage';
import TaskActions from '../components/TaskActions';
import { BeforeYouCommit } from '../components/CalculatorPage';

// California fixes from round CA-14 TOOLS (cafix14): T14-F1 (a 3-month redemption end on rent and commercial) and
// T14-F2 (the notice-of-sale question at Owned after "undo the confirmation").
vi.mock('./pressGuard', () => ({ pressGuard: () => () => true }));
vi.mock('../data/live', async (orig) => ({ ...(await orig<typeof import('../data/live')>()), useLiveFeed: () => ({ result: { ok: false, reason: 'MISSING' } }), useProperties: () => ({ properties: [], loading: false, known: () => false }) }));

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
const fresh = (state = 'CA') => {
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', state);
};
const read = (id: string, clock: string) => {
  const now = new Date(clock);
  const d = loadDeals().find((x) => x.id === id)!;
  const p = loadPacket(`analyzed:${d.id}`);
  return { d, p, now, clock, t: dealNextTask(d, p, now), rows: p.dates.map((x) => x.what) };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  fresh(deal.state ?? 'CA');
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  return read(d.id, clock);
};
const press = (r: ReturnType<typeof seed>, label: string) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  const buttons = (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
  const b = buttons.find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${buttons.map((x) => x.props.children).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  return read(r.d.id, r.clock);
};
const BID = { minimumBid: 240000, exitValue: 340000, repairs: 35000, holdingMonths: 6, monthlyCarry: 1200, sellingCostPct: 8, targetProfitPct: 15, contingencyPct: 15, titleLegal: 2500, transferTaxPer500: 0.55 };
const CALC = (id: string) => `fsf.bid.analyzed-${id}.v1`;
const numbers = (id: string, months: number, opts: { pick?: string; checked?: boolean } = {}) => ({
  [CALC(id)]: { ...BID, redemptionMonths: months, redemptionRatePct: months ? 10 : 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: opts.checked ? 1 : 0 },
  [`${CALC(id)}.typed.v1`]: ['exitValue', 'repairs', ...(opts.pick ? [`rulePick_CA_court_${opts.pick}`] : [])],
});
const courtWon = (cert: Row = row('Certificate of sale recorded')): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), cert, row('Redemption period ends'), row(DEED_AFTER_WAIT)];
const DAY = '2026-12-05T19:00:00Z';
const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
const RED = 'Redemption period ends';
const box = (kind: string, plan = 'flip', st = 'CA', dealId?: string) => { if (!dealId) fresh(st); return renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state: st as never, saleKind: kind, dealId })); };



const guideRed = (id: string) => dateGuide(loadDeals().find((x) => x.id === id)!).find((g) => g.what === RED)!.when ?? '';
const typeEnd = (id: string, when: string) => { const p = loadPacket(`analyzed:${id}`); savePacket(`analyzed:${id}`, { ...p, dates: p.dates.map((x) => (x.what === RED ? { ...x, when } : x)) }); };
const PAID = 'The sale paid the debt: mark it (3 months)';
const UNPAID = 'It didn’t, or I’m not sure: keep 1 year';
const OLD_NOTE = 'earlier than the law allows';
const TYPE_IT = 'type that date, 3 months after the sale, into the “Redemption period ends” row';

describe('T14-F1 repro: what the guide row tells a rent or commercial reader to do is what the steps accept', () => {
  it('the guide never asks for a typed date the steps then reject', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      const r0 = seed({ id: 'x1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('x1', 12));
      const r = press(r0, YES);
      typeEnd('x1', '2027-03-01');
      const d = read('x1', DAY).d;
      const p = loadPacket('analyzed:x1');
      // (At 8bcaaf07 the guide said to type the date, and the steps kept 1 year: Dec 1, 2027.)
      if (guideRed('x1').includes(TYPE_IT)) expect(redemptionEnd(d, p)).toBe('2027-03-01');
      else expect(guideRed('x1')).toContain('Your certificate of sale states which redemption period applies (CCP 729.040): if it says 3 months, answer “The sale paid the debt” when the deal packet asks, in Your next action.'); // (calows7, C15-F1)
      expect(r.t.key).toBe('ca-court-paid');
    }
  });
});

describe('T14-F1: the packet asks whether the sale paid the debt (rent and commercial)', () => {
  it('“The sale paid the debt”: 3 months everywhere, and the typed 3-month date is accepted', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      let r = press(seed({ id: 'a1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('a1', 12)), YES);
      expect(r.t.key).toBe('ca-court-paid');
      expect(r.t.label).toContain('the redemption period is 3 months after the sale; if not, 1 year (CCP 729.030)');
      expect(r.t.label).toMatch(/\*$/);
      expect(r.t.tick?.label).toBe(UNPAID);
      expect(r.t.record?.label).toBe(PAID);
      expect(r.t.advance2).toBeUndefined();
      expect(caCourtMonths(r.d)).toBe(12);
      r = press(r, PAID);
      expect(caCourtPaidAnswer('a1')).toBe('paid');
      expect(r.rows).toContain(CA_COURT_PAID_YES);
      expect(loadPacket('analyzed:a1').dates.find((x) => x.what === CA_COURT_PAID_YES)).toMatchObject({ resolved: true, when: '2026-12-05' });
      expect(caCourtMonths(r.d)).toBe(3);
      expect(redemptionEnd(r.d, r.p)).toBe('2027-03-01');
      expect(lawRedemptionEnd(r.d, r.p)).toBe('2027-03-01');
      expect(r.t.key).not.toBe('ca-court-paid');
      // (The wait step, the redemption button and the reminders count to Mar 1, 2027.)
      const wait = stageTasks(r.d, 'closed', r.p, r.now).find((t) => t.key === 'redemption-wait')!;
      expect(wait.label).toContain('ends Mar 1, 2027, 3 months after the sale');
      expect(r.t.advance2?.label ?? '').toContain('Mar 1, 2027');
      expect(guideRed('a1')).toBe(`3 months after the sale (you marked in the deal packet that the sale’s proceeds covered the debt with interest and costs; CCP 729.030). If they didn’t, it’s 1 year: remove the “${CA_COURT_PAID_YES}” row in Key dates and answer again.`);
      expect(rentWaitNote('CA', 'court', 'a1')).toContain('the former owner can redeem for 3 months, because you marked in the deal packet that the sale paid the debt with interest and costs (CCP 729.030)'); // (calows7, CL15-4)
      // (The typed 3-month date: no "earlier than the law allows", and it can be marked once it's passed.)
      typeEnd('a1', '2027-03-01');
      r = read('a1', DAY);
      expect(caCourtThreeMonthNote(r.d, r.p, '2027-03-01', lawRedemptionEnd(r.d, r.p))).toBe('');
      expect(redemptionMarkWait(r.d, r.p, new Date('2027-03-02T19:00:00Z'))).toBe('');
      expect(redemptionMarkWait(r.d, r.p, new Date('2027-02-20T19:00:00Z'))).toBe('2027-03-01');
      const dl = dealPacketText(r.d, r.p, new Date('2027-01-10T19:00:00Z'));
      expect(dl).not.toContain('Dec 1, 2027');
      expect(dl).toContain(CA_COURT_PAID_YES);
    }
  });
  it('“It didn’t, or I’m not sure”: 1 year, and a typed 3-month date says why instead of “earlier than the law allows”', () => {
    let r = press(seed({ id: 'b1', kind: 'court', stage: 'closed', plan: 'rent' }, courtWon(row('Certificate of sale recorded', '2026-12-03', true)), '2026-12-05', numbers('b1', 12)), YES);
    expect(r.t.key).toBe('ca-court-paid');
    r = press(r, UNPAID);
    expect(caCourtPaidAnswer('b1')).toBe('unpaid');
    expect(caCourtMonths(r.d)).toBe(12);
    expect(redemptionEnd(r.d, r.p)).toBe('2027-12-01');
    expect(guideRed('b1')).toContain('1 year after the sale (you marked in the deal packet that you haven’t confirmed'); // (calows7, CL15-3)
    typeEnd('b1', '2027-03-01');
    r = read('b1', DAY);
    const note = caCourtThreeMonthNote(r.d, r.p, '2027-03-01', lawRedemptionEnd(r.d, r.p));
    expect(note).toContain('These steps count the redemption period to Dec 1, 2027, 1 year after the Sale day, so this date is earlier.'); // (calows7, CL15-3)
    expect(note).toContain(`the “${CA_COURT_PAID_NO}” row`);
    expect(note).not.toContain(OLD_NOTE);
    expect(dealPacketText(r.d, r.p, r.now)).toContain('1 year after the sale, unless the sale’s proceeds covered the debt with interest and costs: then 3 months, CCP 729.030');
    // (A date under 3 months is still earlier than the law allows: the plain note.)
    expect(caCourtThreeMonthNote(r.d, r.p, '2027-02-28', lawRedemptionEnd(r.d, r.p))).toBe('');
    // (Taking the answer back, by un-ticking, asks again.)
    const p = loadPacket('analyzed:b1');
    savePacket('analyzed:b1', { ...p, dates: p.dates.map((x) => (x.what === CA_COURT_PAID_NO ? { ...x, resolved: false } : x)) });
    r = read('b1', DAY);
    expect(caCourtPaidAnswer('b1')).toBe('');
    expect(r.t.key).toBe('ca-court-paid');
    // (…and answering the other way leaves one answer.)
    r = press(r, PAID);
    expect(r.rows.filter((x) => x.startsWith('Sale proceeds'))).toEqual([CA_COURT_PAID_YES]);
    expect(caCourtMonths(r.d)).toBe(3);
  });
  it('before the follow-up answer: the guide and the row note point to it', () => {
    const r = press(seed({ id: 'c1', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('c1', 12)), YES);
    expect(guideRed('c1')).not.toContain(TYPE_IT);
    typeEnd('c1', '2027-03-01');
    const q = read('c1', DAY);
    expect(caCourtThreeMonthNote(q.d, q.p, '2027-03-01', lawRedemptionEnd(q.d, q.p))).toContain('answer “The sale paid the debt” when the deal packet asks (in Your next action)');
    expect(q.t.key).toBe('ca-court-paid');
    expect(r.t.key).toBe('ca-court-paid');
    // (The question still open: the guide says the packet asks after it.)
    seed({ id: 'c2', kind: 'court', stage: 'contract', plan: 'commercial' }, courtWon(), '2026-12-05', numbers('c2', 12));
    expect(guideRed('c2')).toContain('Answer the question in Your next action; if the sale is subject to redemption, the deal packet then asks whether the sale paid the debt.'); // (calows7, CL15-3; calows8, CL16-3)
    expect(guideRed('c2')).not.toContain(TYPE_IT);
  });
  it('a Fix and sell pick that disagrees is named; the packet answer wins', () => {
    let r = press(seed({ id: 'f1', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('f1', 3, { pick: 'caJudicialPaid' })), YES);
    expect(caCourtMonths(r.d)).toBe(3);
    expect(r.t.key).toBe('ca-court-paid');
    r = press(r, UNPAID);
    expect(caCourtMonths(r.d)).toBe(12);
    expect(caCourtConflict(r.d)).toMatch(/^Your answer here and your earlier Fix and sell pick disagree: you marked that you haven’t confirmed .*but you picked “Judicial foreclosure, debt paid: 3 months, \+10% a year” earlier, in Fix and sell\. These dates and steps follow your answer here/);
    r = press(seed({ id: 'f2', kind: 'court', stage: 'contract', plan: 'commercial' }, courtWon(), '2026-12-05', numbers('f2', 12, { pick: 'caJudicialShort' })), YES);
    r = press(r, PAID);
    expect(caCourtMonths(r.d)).toBe(3);
    expect(caCourtConflict(r.d)).toContain('you marked that the sale’s proceeds covered the debt with interest and costs (3 months, CCP 729.030)');
    // (No pick of the reader's: nothing to name.)
    r = press(press(seed({ id: 'f3', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('f3', 12)), YES), PAID);
    expect(caCourtConflict(r.d)).toBe('');
  });
  it('flip is unchanged: no follow-up question; “debt paid” in Fix and sell still gives 3 months; a packet answer also applies', () => {
    let r = press(seed({ id: 'h1', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('h1', 12)), YES);
    expect(r.t.key).not.toBe('ca-court-paid');
    expect(stageTasks(r.d, 'closed', r.p, r.now).some((t) => t.key === 'ca-court-paid')).toBe(false);
    expect(guideRed('h1')).toContain('pick “debt paid” in Fix and sell');
    // (The 3-month date typed on flip without "debt paid": pointed to Fix and sell.)
    typeEnd('h1', '2027-03-01');
    const q = read('h1', DAY);
    expect(caCourtThreeMonthNote(q.d, q.p, '2027-03-01', lawRedemptionEnd(q.d, q.p))).toContain('pick “debt paid” in Fix and sell');
    r = press(seed({ id: 'h2', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('h2', 3, { pick: 'caJudicialPaid' })), YES);
    expect(caCourtMonths(r.d)).toBe(3);
    expect(redemptionEnd(r.d, r.p)).toBe('2027-03-01');
    seed({ id: 'h3', kind: 'court', stage: 'contract', plan: 'flip' }, [...courtWon(), row('Notice of sale: sold subject to redemption', '2026-12-05', true, 'The notice of sale'), row(CA_COURT_PAID_YES, '2026-12-05', true)], '2026-12-05', numbers('h3', 12));
    expect(caCourtMonths({ id: 'h3' })).toBe(3);
  });
  it('a follow-up answer counts only with the “Yes” answer; Nevada and other kinds are untouched', () => {
    seed({ id: 'n1', kind: 'court', stage: 'contract', plan: 'rent' }, [...courtWon(), row(CA_COURT_PAID_YES, '2026-12-05', true)], '2026-12-05', numbers('n1', 12));
    expect(caCourtPaidAnswer('n1')).toBe('');
    expect(caCourtMonths({ id: 'n1' })).toBe(12);
    const r = seed({ id: 'n2', kind: 'court', stage: 'contract', plan: 'rent', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05', numbers('n2', 12));
    typeEnd('n2', '2027-03-01');
    const q = read('n2', DAY);
    expect(caCourtThreeMonthNote(q.d, q.p, '2027-03-01', lawRedemptionEnd(q.d, q.p))).toBe('');
    expect(stageTasks(r.d, 'closed', q.p, q.now).some((t) => t.key === 'ca-court-paid')).toBe(false);
    const h = seed({ id: 'n3', kind: 'hoa', stage: 'closed', plan: 'rent' }, courtWon(), '2026-12-05');
    expect(stageTasks(h.d, 'closed', h.p, h.now).some((t) => t.key === 'ca-court-paid')).toBe(false);
  });
});

describe('T14-F2: after “undo the confirmation” at Owned, the packet asks the notice-of-sale question', () => {
  it('both answers are offered, then the follow-up', () => {
    seed({ id: 'o1', kind: 'court', stage: 'owned', plan: 'rent' }, courtWon(row('Certificate of sale recorded', '2026-12-03', true)), '2026-12-05', numbers('o1', 0, { pick: 'none', checked: true }));
    syncCaCourtNoneRows({ id: 'o1', state: 'CA', kind: 'court' });
    expect(caCourtAsksNow('o1')).toBe(true);
    expect(box('court', 'rent', 'CA', 'o1')).toContain('undo the confirmation</button>; the deal packet then asks what the notice of sale says.');
    expect(undoCaCourtNoneConfirm('o1')).toBe(true);
    let r = read('o1', DAY);
    expect(r.t.key).toBe('ca-court-redemption');
    expect(r.t.tick?.label).toBe(NO);
    expect(r.t.record?.label).toBe(YES);
    r = press(r, YES);
    expect(r.t.key).toBe('ca-court-paid');
    r = press(r, PAID);
    expect(caCourtMonths(r.d)).toBe(3);
    expect(stageTasks(r.d, 'owned', r.p, r.now)[0].label).toContain('Mar 1, 2027');
    // (Or "No": the deed-of-sale steps.)
    seed({ id: 'o2', kind: 'court', stage: 'owned', plan: 'commercial' }, courtWon(row('Certificate of sale recorded', '2026-12-03', true)), '2026-12-05', numbers('o2', 0, { pick: 'none', checked: true }));
    syncCaCourtNoneRows({ id: 'o2', state: 'CA', kind: 'court' });
    undoCaCourtNoneConfirm('o2');
    r = press(read('o2', DAY), NO);
    expect(r.t.key).not.toBe('ca-court-redemption');
    // (A rental sold, or a flip: unchanged wording.)
    seed({ id: 'o3', kind: 'court', stage: 'owned', plan: 'flip' }, courtWon(), '2026-12-05', numbers('o3', 0, { pick: 'none', checked: true }));
    expect(box('court', 'flip', 'CA', 'o3')).toContain('If that’s wrong, press “Undo”, under the redemption rule above.');
  });
});
