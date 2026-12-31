import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveDeals, type Deal } from './analyze';
import { loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, sidBeforePay, sidBeforePayNear, sidTickPayee, stageTasks } from './dealStage';
import { markDealStepDone } from './roadmapState';
import TaskActions from '../components/TaskActions';
import EvidenceLog, { DecisionGate } from '../components/EvidenceLog';

// (A press within 400 ms of another step's press is ignored by design; these tests press one button per reading, so the guard is off here. It has its own test.)
vi.mock('./pressGuard', () => ({ pressGuard: () => () => true }));

// Changes to which step leads, and to how a step's row is matched (worklist class C, medium risk, plus the round 154
// inspection step). Each item pins the new step and the neighbouring behaviour that must not move.
class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
type Row = PacketData['dates'][number];
const SIDQ = 'SID certificate payoff (if the Treasurer has an SID affidavit for the parcel)';
const SIDY = 'SID certificate payoff (affidavit filed)';
const NO_SID = 'Treasurer confirmed no SID affidavit';
const sale = (when: string): Row => ({ when, what: 'Sale day', who: 'Me', resolved: true });
const paid = (when: string): Row => ({ when, what: 'Payment deadline', who: 'Me', resolved: true });
const unpaid = (when = ''): Row => ({ when, what: 'Payment deadline', who: 'Me' });

const read = (d: Deal, clock: string) => {
  const now = new Date(clock);
  const p = loadPacket(`analyzed:${d.id}`);
  const t = dealNextTask(d, p, now);
  const lines = packetSections(d, p, now).find((x) => x.key === 'dates')!.lines;
  return { d, p, now, clock, t, words: t.text ?? t.label, lines, next: lines.find((x) => /^Next:/.test(x)) ?? '' };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = /T/.test(day) ? day : `${day}T18:00:00Z`;
  vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', deal.state ?? 'NV');
  const d = { name: '7 Elm St', state: 'NV', county: 'Clark', plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  localStorage.setItem('deedowl.dealPacket.v1', JSON.stringify({ [`analyzed:${d.id}`]: { dates } }));
  return read(d, clock);
};
/** Presses one of a step's buttons as the packet page does (the real TaskActions handler), then reads the deal again. */
const press = (r: ReturnType<typeof seed>, label: string) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  const buttons = (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
  const b = buttons.find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${buttons.map((x) => x.props.children).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  return read(r.d, r.clock);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
});
afterEach(() => { vi.useRealTimers(); });

describe('under contract on an offer: the inspection gets its own worded step (round 154 CL-1, C26)', () => {
  const bank = { id: 'cl1', name: '12 Bank Ct', kind: 'reo' as const, plan: 'rent' as const, stage: 'contract' as const };
  const rows = (o: { disc?: string; insp?: Partial<Row>; earnest?: Partial<Row>; more?: Row[] } = {}): Row[] => [
    { when: '2026-12-07', what: 'Offer accepted (Day 0)', who: 'Me', resolved: true },
    { when: '2026-12-08', what: 'Earnest money due', who: 'Escrow', resolved: true, ...o.earnest },
    { when: o.disc ?? '2026-12-14', what: 'Seller’s disclosure form due', who: 'Seller' },
    { when: '2026-12-17', what: 'Inspection period ends', who: 'Me', ...o.insp },
    { when: '2027-01-12', what: 'Closing', who: 'Title' },
    ...(o.more ?? []),
  ];

  it('leads the first week, over the countdown to the seller’s form, with its roadmap link and both answers', () => {
    const r = seed(bank, rows(), '2026-12-09');
    expect(r.t.label).toBe('Book the inspection for 12 Bank Ct now: the inspection period ends in 8 days (Dec 17, 2026). Then decide before that day. Also coming: Seller’s disclosure form due, Dec 14, 2026.');
    expect(r.t.key).toBe('inspection-complete');
    expect(r.t.href).toBe('#/toolkit/roadmap?deal=analyzed%3Acl1&step=inspect');
    expect(r.t.produces).toBe('the report, repair bids and your decision before the deadline: go ahead, ask for repairs or credits, or cancel in writing; the “going ahead” button also marks the inspection task in your plan');
    expect(r.t.tick).toEqual({ label: 'I inspected and I’m going ahead: mark it handled', row: 'Inspection period ends', step: 'inspect' });
    expect(r.t.advance2).toEqual({ stage: 'passed', label: 'I cancelled in writing: mark it passed' });
    expect(r.t.answer).toBeUndefined();
    // (More than a week out it isn't a countdown: no day count, not urgent.)
    expect(r.t.days).toBeUndefined();
    expect(r.t.urgent).toBeFalsy();
  });

  it('replaces its own bare countdown in the last week, and says what to do on the last two days', () => {
    const week = seed(bank, rows(), '2026-12-15');
    expect(week.t.label).toBe('Book the inspection for 12 Bank Ct now: the inspection period ends in 2 days (Dec 17, 2026). Then decide before that day. Also still open in Key dates: Seller’s disclosure form due (passed Dec 14, 2026).');
    expect(week.t.days).toBe(2);
    expect(week.t.urgent).toBe(false);
    const last = seed(bank, rows({ disc: '' }).filter((x) => x.what !== 'Seller’s disclosure form due'), '2026-12-17');
    expect(last.t.label).toBe('The inspection period for 12 Bank Ct ends today (Dec 17, 2026): finish your inspections and decide before it ends. Once you’ve decided to go ahead, mark it handled; if you cancel, do it in writing in time, as your contract allows*');
    expect(last.t.days).toBe(0);
    expect(last.t.urgent).toBe(true);
    expect(last.t.tick?.label).toBe('I inspected and I’m going ahead: mark it handled');
  });

  it('leads the calendar step too, which follows in a short “Also”', () => {
    const noDate = seed(bank, rows({ disc: '' }), '2026-12-09');
    expect(noDate.t.label).toBe('Book the inspection for 12 Bank Ct now: the inspection period ends in 8 days (Dec 17, 2026). Then decide before that day. Also: add the date for Seller’s disclosure form due for 12 Bank Ct.');
    const ready = seed(bank, rows().map((x) => (x.what === 'Seller’s disclosure form due' ? { ...x, resolved: true } : x)), '2026-12-09');
    expect(ready.t.label).toBe('Book the inspection for 12 Bank Ct now: the inspection period ends in 8 days (Dec 17, 2026). Then decide before that day. Also: confirm 12 Bank Ct’s calendar for this stage.');
    expect(ready.t.href).toBe('#/toolkit/roadmap?deal=analyzed%3Acl1&step=inspect');
  });

  it('marking the inspections done moves on, from the button or from the roadmap task', () => {
    const r = seed(bank, rows(), '2026-12-09');
    const after = press(r, 'I inspected and I’m going ahead: mark it handled');
    expect(after.p.dates.find((x) => x.what === 'Inspection period ends')?.resolved).toBe(true);
    expect(after.t.label).toBe('In 5 days: Seller’s disclosure form due for 12 Bank Ct (who: Seller).');
    expect(stageTasks(after.d, 'contract', after.p, after.now).find((t) => t.key === 'inspection-complete')?.done).toBe(true);
    const r2 = seed(bank, rows(), '2026-12-09');
    markDealStepDone('analyzed:cl1', 'inspect');
    expect(read(r2.d, r2.clock).t.label).toBe('In 5 days: Seller’s disclosure form due for 12 Bank Ct (who: Seller).');
  });

  it('still leads as before: a deadline due sooner, a seller’s form due today or passed, a reader’s reminder, the earnest money', () => {
    // Earnest money due tomorrow: its own countdown, as before.
    const earnest = seed(bank, rows({ earnest: { when: '2026-12-10', resolved: false } }), '2026-12-09');
    expect(earnest.t.label).toMatch(/^Tomorrow: Earnest money due for 12 Bank Ct/);
    expect(earnest.t.tick?.label).toBe('I sent it: mark it handled');
    // An appraisal deadline before the inspection end: its countdown.
    const appraisal = seed(bank, rows({ more: [{ when: '2026-12-12', what: 'Appraisal deadline', who: 'Lender' }] }), '2026-12-09');
    expect(appraisal.t.label).toBe('In 3 days: Appraisal deadline for 12 Bank Ct (who: Lender).');
    // The seller's form due today, or passed: its own step, as before.
    expect(seed(bank, rows(), '2026-12-14').t.label).toMatch(/^Today: Seller’s disclosure form due for 12 Bank Ct \(who: Seller\)\./);
    // (two days before the inspection end, the inspection leads over the passed form, as contingencyFirst always had it)
    const passedForm = seed(bank, rows({ disc: '2026-12-08' }), '2026-12-09');
    expect(passedForm.t.key).toBe('date');
    expect(passedForm.t.label).toMatch(/^The seller’s disclosure deadline ended 1 day ago/);
    // A reminder the reader added, due within a week while the contract's dates are further out: it leads, as before.
    const own = seed(bank, rows({ disc: '2026-12-30', insp: { when: '2026-12-28' }, more: [{ when: '2026-12-10', what: 'Call the lender', who: 'Me', own: true }] }), '2026-12-09');
    expect(own.t.label).toBe('Tomorrow: Call the lender for 12 Bank Ct (who: Me).');
    // The earnest money not sent, nothing dated within a week: sending it stays first.
    const first = seed(bank, rows({ earnest: { when: '', resolved: false }, disc: '2026-12-30', insp: { when: '2026-12-28' } }), '2026-12-09');
    expect(first.t.key).toBe('deposit-sent');
  });

  it('doesn’t appear where it doesn’t belong: no dated open inspection row, a short sale before approval, other kinds of period', () => {
    // The row ticked: the countdown to the seller's form, as before.
    expect(seed(bank, rows({ insp: { resolved: true } }), '2026-12-09').t.label).toBe('In 5 days: Seller’s disclosure form due for 12 Bank Ct (who: Seller).');
    // No date on the row: the calendar step, as before.
    expect(seed(bank, rows({ insp: { when: '' }, disc: '2026-12-30' }), '2026-12-09').t.key).toBe('dates');
    // The period already ended: the “ended” question, as before.
    const ended = seed(bank, rows({ insp: { when: '2026-12-08' }, disc: '2026-12-30' }), '2026-12-09');
    expect(ended.t.label).toMatch(/^The inspection period for 12 Bank Ct ended 1 day ago \(Dec 8, 2026\): did you finish your inspections/);
    // A short sale waiting for the lender: its dates haven't started.
    const short = seed({ ...bank, id: 'cl1s', kind: 'short' }, [{ when: '2026-12-07', what: 'Contract signed', who: 'Me', resolved: true }, { when: '2026-12-08', what: 'Earnest money due', who: 'Escrow', resolved: true }, { when: '2027-02-01', what: 'Lienholder approval deadline (from the short sale addendum)', who: 'Lender' }, { when: '', what: 'Approval notice received (dates count from here)', who: '' }, { when: '2026-12-17', what: 'Inspection period ends', who: 'Me' }, { when: '2027-03-01', what: 'Closing', who: 'Title' }], '2026-12-09');
    expect(short.t.key).not.toBe('inspection-complete');
    expect(short.t.label).not.toMatch(/Book the inspection/);
    // A Texas option period keeps its own countdown.
    const tx = seed({ ...bank, id: 'cl1t', state: 'TX', county: 'Harris' }, [{ when: '2026-12-07', what: 'Offer accepted (Day 0)', who: 'Me', resolved: true }, { when: '2026-12-08', what: 'Earnest money due', who: 'Escrow', resolved: true }, { when: '2026-12-12', what: 'Option period ends (5 p.m.)', who: 'You' }, { when: '2027-01-12', what: 'Closing', who: 'Title' }], '2026-12-09');
    expect(tx.t.label).toMatch(/^In 3 days: Option period ends \(5 p\.m\.\) for 12 Bank Ct/);
  });
});

describe('Nevada tax sale: SID payoff steps (class C, medium)', () => {
  it('C2: after the deed, a second payee’s undated SID row keeps its question while the 20 days run', () => {
    const rows = (who: string): Row[] => [sale('2026-11-17'), paid('2026-11-17'), { when: '2026-11-20', what: 'Treasurer’s deed recorded', who: 'The county treasurer', resolved: true }, { when: '2026-11-22', what: SIDY, who: 'City of Henderson', resolved: true }, { when: '', what: SIDQ, who }];
    for (const stage of ['closed', 'owned'] as const) {
      const r = seed({ id: 'c2', kind: 'taxSale', stage }, rows('City of Las Vegas'), '2026-11-24');
      expect(r.t.key).toBe('sid-affidavit');
      expect(r.t.label).toBe('Did a city, town or county file an SID affidavit for a payoff to City of Las Vegas too, on 7 Elm St? Its row in Key dates has no date');
      expect(r.t.redate?.label).toBe('Yes, an SID affidavit was filed: I’ll pay it to City of Las Vegas by Dec 7, 2026');
      expect(r.t.undo?.label).toBe('No SID affidavit was filed for a payoff to City of Las Vegas: remove that row');
    }
    // Answering "no" removes that row, and the first week leads again.
    const closed = seed({ id: 'c2', kind: 'taxSale', stage: 'closed' }, rows('City of Las Vegas'), '2026-11-24');
    const no = press(closed, 'No SID affidavit was filed for a payoff to City of Las Vegas: remove that row');
    expect(no.p.dates.filter((x) => x.what.startsWith('SID certificate payoff')).map((x) => x.who)).toEqual(['City of Henderson']);
    expect(no.t.key).toBe('first-week');
    // Just after the 20 days the question is still there, worded for a passed deadline.
    const justAfter = seed({ id: 'c2', kind: 'taxSale', stage: 'closed' }, rows('City of Las Vegas'), '2026-12-10');
    expect(justAfter.t.label).toBe('Was an SID affidavit filed for a payoff to City of Las Vegas too, on 7 Elm St, and was it paid by Dec 7, 2026? Its row in Key dates has no date');
  });

  it('C2: still leads as before with no payee on the row, with nothing marked yet, and more than a week after the 20 days', () => {
    const base: Row[] = [sale('2026-11-17'), paid('2026-11-17'), { when: '2026-11-20', what: 'Treasurer’s deed recorded', who: 'The county treasurer', resolved: true }];
    const noPayee = seed({ id: 'c2', kind: 'taxSale', stage: 'closed' }, [...base, { when: '2026-11-22', what: SIDY, who: 'City of Henderson', resolved: true }, { when: '', what: SIDQ, who: '' }], '2026-11-24');
    expect(noPayee.t.key).toBe('first-week');
    const nothingMarked = seed({ id: 'c2', kind: 'taxSale', stage: 'closed' }, [...base, { when: '', what: SIDQ, who: 'City of Las Vegas' }], '2026-11-24');
    expect(nothingMarked.t.key).toBe('first-week');
    const old = seed({ id: 'c2', kind: 'taxSale', stage: 'closed' }, [...base, { when: '2026-11-22', what: SIDY, who: 'City of Henderson', resolved: true }, { when: '', what: SIDQ, who: 'City of Las Vegas' }], '2026-12-15');
    expect(old.t.key).toBe('first-week');
    expect(old.lines.join(' ')).toMatch(/No date yet: SID certificate payoff to City of Las Vegas/);
  });

  it('C3: past the 20 days with two payees, the step, its answer and the Next line name the open payee, the same in every county', () => {
    const rows = (pay: string): Row[] => [sale('2026-11-17'), unpaid(pay), { when: '2026-11-20', what: SIDY, who: 'City of Henderson', resolved: true }, { when: '2026-12-07', what: SIDY, who: 'City of Las Vegas' }];
    const clark = seed({ id: 'c3', kind: 'taxSale', stage: 'contract' }, rows(''), '2026-12-09');
    const nye = seed({ id: 'c3', kind: 'taxSale', stage: 'contract', county: 'Nye' }, rows('2026-11-20'), '2026-12-09');
    for (const r of [clark, nye]) {
      expect(r.t.label).toMatch(/ The 20 days for your SID payoff to City of Las Vegas ended Dec 7, 2026: if it wasn’t paid by then, the sale is void \(NRS 361\.595\(6\)\); ask the Treasurer in writing whether the sale stands\*\.$/);
      expect(r.t.record?.label).toBe('I paid the SID payoff to City of Las Vegas by Dec 7, 2026: mark it handled');
      expect(r.t.tick?.label).toBe('I paid the winning bid: mark it handled');
    }
    expect(clark.next).toBe('Next: the SID payoff to City of Las Vegas, whose 20 days ended Dec 7, 2026 (see Your next action), and the winning bid.');
    expect(nye.next).toBe('Next: the SID payoff to City of Las Vegas, whose 20 days ended Dec 7, 2026 (see Your next action), and the winning bid (its payment date, Nov 20, 2026, has passed).');
    // The answer ticks the row it names.
    const done = press(clark, 'I paid the SID payoff to City of Las Vegas by Dec 7, 2026: mark it handled');
    expect(done.p.dates.find((x) => x.who === 'City of Las Vegas')).toMatchObject({ resolved: true, when: '2026-12-07' });
    // An undated row for the second payee: the question names it.
    const blank = seed({ id: 'c3', kind: 'taxSale', stage: 'contract' }, [sale('2026-11-17'), unpaid(), { when: '2026-12-04', what: SIDY, who: 'City of Henderson', resolved: true }, { when: '', what: SIDQ, who: 'City of Las Vegas' }], '2026-12-09');
    expect(blank.t.label).toMatch(/Ask the Treasurer in writing now whether an SID affidavit was filed for a payoff to City of Las Vegas, and whether the sale still stands\*: if an SID payoff was owed and not paid by Dec 7, 2026, the sale is void/);
  });

  it('C3: still as before with two open payees (none named) and with no row at all', () => {
    const two = seed({ id: 'c3', kind: 'taxSale', stage: 'contract' }, [sale('2026-11-17'), unpaid(), { when: '2026-12-05', what: SIDY, who: 'City of Henderson' }, { when: '2026-12-07', what: SIDY, who: 'City of Las Vegas' }], '2026-12-09');
    expect(two.t.label).toMatch(/ The 20 days for your SID payoff ended Dec 7, 2026: if it wasn’t paid by then, the sale is void \(NRS 361\.595\(6\)\); ask the Treasurer in writing whether the sale stands\*\.$/);
    // (the answer marks the open payoff due first: Henderson's)
    expect(two.t.record?.label).toBe('I paid the SID payoff to City of Henderson by Dec 7, 2026: mark it handled');
    expect(press(two, 'I paid the SID payoff to City of Henderson by Dec 7, 2026: mark it handled').p.dates.filter((x) => x.resolved && x.what === SIDY).map((x) => x.who)).toEqual(['City of Henderson']);
    const none = seed({ id: 'c3', kind: 'taxSale', stage: 'contract' }, [sale('2026-11-17'), unpaid(), { when: '', what: SIDQ, who: '' }], '2026-12-09');
    expect(none.t.label).toMatch(/Ask the Treasurer in writing now whether an SID affidavit was filed and whether the sale still stands\*/);
    expect(none.next).toBe('Next: the SID payoff question, past the 20-day deadline, and the payment (see Your next action).');
  });

  it('C4: a typed payment date well before the 20-day deadline keeps the SID sentence, and its answers', () => {
    // The payment date already passed, the SID question unanswered.
    const passed = seed({ id: 'c4', kind: 'taxSale', stage: 'contract', county: 'Nye' }, [sale('2026-11-17'), unpaid('2026-11-20'), { when: '', what: SIDQ, who: '' }], '2026-11-24');
    expect(passed.t.label).toBe('The payment deadline for 7 Elm St passed (Nov 20, 2026): if you haven’t paid, contact the Treasurer and an attorney today. Any SID payoff is due Dec 7, 2026, 20 days from the sale. Now, ask the Treasurer whether a special improvement district (SID) affidavit was filed. If one was, enter the SID payoff in Key dates and pay it by Dec 7, 2026, or the sale is void (NRS 361.595(6)).');
    expect(passed.t.redate?.label).toBe('Yes, there’s an SID affidavit: I’ll pay it by Dec 7, 2026');
    expect(passed.t.record?.label).toBe('The Treasurer confirmed no SID affidavit');
    expect(passed.t.tick?.label).toBe('I paid the winning bid: mark it handled');
    expect(passed.t.advance2?.label).toBe('I didn’t pay in time: mark it passed');
    expect(passed.next).toBe('Next: the payment, and the SID payoff question that comes with it (see Your next action).');
    // A payment date two days out with a dated SID row: the payoff is named with it.
    const dated = seed({ id: 'c4', kind: 'taxSale', stage: 'contract', county: 'Nye' }, [sale('2026-11-17'), unpaid('2026-11-26'), { when: '2026-12-07', what: SIDY, who: 'Town of Pahrump' }], '2026-11-24');
    expect(dated.t.label).toBe('Pay for 7 Elm St by its payment deadline, in 2 days (Nov 26, 2026): the amount due, as the notice says. If you can’t, contact the Treasurer today. Pay the special improvement district (SID) certificate to Town of Pahrump by Dec 7, 2026 too, or the sale is void (NRS 361.595(6)).');
    expect(dated.t.redate).toBeUndefined();
  });

  it('C4: still as before in the week before the deadline, once paid, and in Analyze’s short note', () => {
    const rows: Row[] = [sale('2026-11-17'), unpaid('2026-12-03'), { when: '', what: SIDQ, who: '' }];
    const near = seed({ id: 'c4', kind: 'taxSale', stage: 'contract', county: 'Nye' }, rows, '2026-12-02');
    expect(near.t.label).toBe('Pay for 7 Elm St by its payment deadline, tomorrow in Nevada (Dec 3, 2026): the amount due, as the notice says. If you can’t, contact the Treasurer today. Any SID payoff is due Dec 7, 2026, 20 days from the sale. Now, ask the Treasurer whether a special improvement district (SID) affidavit was filed. If one was, enter the SID payoff in Key dates and pay it by Dec 7, 2026, or the sale is void (NRS 361.595(6)).');
    // Analyze keeps its short note: nothing while the payment date is more than a week before the deadline.
    const early = seed({ id: 'c4', kind: 'taxSale', stage: 'contract', county: 'Nye' }, [sale('2026-11-17'), unpaid('2026-11-20'), { when: '', what: SIDQ, who: '' }], '2026-11-19');
    expect(sidBeforePayNear(early.d, early.p, early.now)).toBe('');
    expect(sidBeforePay(early.d, early.p, early.now)).toMatch(/^ Any SID payoff is due Dec 7, 2026, 20 days from the sale\./);
    expect(sidBeforePayNear(near.d, near.p, near.now)).toBe(sidBeforePay(near.d, near.p, near.now));
    // Paid: the SID question is its own step, as before.
    const paidWin = seed({ id: 'c4', kind: 'taxSale', stage: 'contract', county: 'Nye' }, [sale('2026-11-17'), paid('2026-11-20'), { when: '', what: SIDQ, who: '' }], '2026-11-24');
    expect(paidWin.t.key).toBe('sid-affidavit');
    expect(paidWin.t.label).toBe('Ask the Treasurer today whether a city, town or county filed a special improvement district (SID) affidavit for 7 Elm St');
  });

  it('C5: an unpaid win’s payment, due on or before the 20-day deadline, leads the SID payoff row in every county', () => {
    const rows = (pay: string): Row[] => [sale('2026-11-17'), unpaid(pay), { when: '2026-11-30', what: SIDY, who: 'Town of Pahrump' }];
    // More than a week out: the stage's payment step, with the payoff named.
    const far = seed({ id: 'c5', kind: 'taxSale', stage: 'contract', county: 'Nye' }, rows('2026-12-03'), '2026-11-24');
    expect(far.t.key).toBe('ev-terms');
    expect(far.t.label).toBe('Pay for 7 Elm St by its payment deadline (Dec 3, 2026): the amount due, as the notice says. Mark it paid once you have. Pay the special improvement district (SID) certificate to Town of Pahrump by Dec 7, 2026 too, or the sale is void (NRS 361.595(6)).');
    expect(far.t.tick?.label).toBe('I paid the winning bid: mark it handled');
    // Within a week: the payment's own countdown.
    const soon = seed({ id: 'c5', kind: 'taxSale', stage: 'contract', county: 'Nye' }, rows('2026-12-03'), '2026-11-28');
    expect(soon.t.key).toBe('date');
    expect(soon.t.days).toBe(5);
    expect(soon.t.label).toBe('Pay for 7 Elm St by its payment deadline, in 5 days (Dec 3, 2026): the amount due, as the notice says. If you can’t, contact the Treasurer today. Pay the special improvement district (SID) certificate to Town of Pahrump by Dec 7, 2026 too, or the sale is void (NRS 361.595(6)).');
    // Marked paid from that step: the SID payoff's own step follows.
    const after = press(soon, 'I paid the winning bid: mark it handled');
    expect(after.t.label).toMatch(/^In 9 days: the 20-day deadline for the SID certificate payoff for 7 Elm St \(who: Town of Pahrump\)\./);
    expect(after.t.tick?.label).toBe('I paid the SID payoff: mark it handled');
  });

  it('C5: the SID step still leads as before when the payment date is after the 20-day deadline, once the 20 days ended, and once paid', () => {
    const rows = (pay: Row): Row[] => [sale('2026-11-17'), pay, { when: '2026-11-30', what: SIDY, who: 'Town of Pahrump' }];
    const later = seed({ id: 'c5', kind: 'taxSale', stage: 'contract', county: 'Nye' }, rows(unpaid('2026-12-10')), '2026-11-24');
    expect(later.t.key).toBe('date');
    expect(later.t.label).toBe('In 13 days: the 20-day deadline for the SID certificate payoff for 7 Elm St (who: Town of Pahrump). The deadline is Dec 7, 2026, 20 days after the sale (your planned date, Nov 30, 2026, is earlier). If it isn’t paid by then, the sale is void (NRS 361.595(6)). Your winning bid is still due by Dec 10, 2026: mark it paid once you have.');
    const ended = seed({ id: 'c5', kind: 'taxSale', stage: 'contract', county: 'Nye' }, rows(unpaid('2026-12-12')), '2026-12-09');
    expect(ended.t.label).toMatch(/^The 20 days for the SID certificate payoff for 7 Elm St ended Dec 7, 2026\./);
    expect(ended.t.record?.label).toBe('I didn’t pay it by Dec 7, 2026: the sale is void');
    const paidWin = seed({ id: 'c5', kind: 'taxSale', stage: 'contract', county: 'Nye' }, rows(paid('2026-11-18')), '2026-11-24');
    expect(paidWin.t.label).toMatch(/^In 13 days: the 20-day deadline for the SID certificate payoff for 7 Elm St/);
  });

  it('C10: with two payees’ payoffs open, “I paid the SID payoff” names the payee of the row it ticks', () => {
    const rows = (a: string, b: string): Row[] => [sale('2026-11-17'), paid('2026-11-17'), { when: a, what: SIDY, who: 'City of Henderson' }, { when: b, what: SIDY, who: 'City of Las Vegas' }];
    const r = seed({ id: 'c10', kind: 'taxSale', stage: 'contract' }, rows('2026-12-01', '2026-12-03'), '2026-11-26');
    expect(r.t.label).toMatch(/^In 11 days: the 20-day deadline for the SID certificate payoff for 7 Elm St \(who: City of Henderson\)\./);
    expect(r.t.tick?.label).toBe('I paid the SID payoff to City of Henderson: mark it handled');
    const after = press(r, 'I paid the SID payoff to City of Henderson: mark it handled');
    expect(after.p.dates.filter((x) => x.what === SIDY).map((x) => [x.who, !!x.resolved])).toEqual([['City of Henderson', true], ['City of Las Vegas', false]]);
    // The next press is the other payee's, and says so.
    expect(after.t.tick?.label).toBe('I paid the SID payoff: mark it handled');
    expect(after.t.label).toMatch(/\(who: City of Las Vegas\)/);
    // The later-listed row dated first: the button names that one, and ticks it.
    const swapped = seed({ id: 'c10', kind: 'taxSale', stage: 'contract' }, rows('2026-12-03', '2026-12-01'), '2026-11-26');
    expect(swapped.t.tick?.label).toBe('I paid the SID payoff to City of Las Vegas: mark it handled');
    expect(press(swapped, 'I paid the SID payoff to City of Las Vegas: mark it handled').p.dates.filter((x) => x.what === SIDY).map((x) => [x.who, !!x.resolved])).toEqual([['City of Henderson', false], ['City of Las Vegas', true]]);
    // Both on the same day: the first listed.
    const tie = seed({ id: 'c10', kind: 'taxSale', stage: 'contract' }, rows('2026-12-03', '2026-12-03'), '2026-11-26');
    expect(tie.t.tick?.label).toBe('I paid the SID payoff to City of Henderson: mark it handled');
    expect(press(tie, 'I paid the SID payoff to City of Henderson: mark it handled').p.dates.filter((x) => x.what === SIDY).map((x) => [x.who, !!x.resolved])).toEqual([['City of Henderson', true], ['City of Las Vegas', false]]);
  });

  it('C10: one payee (or the same payee twice) keeps the plain button', () => {
    const one = seed({ id: 'c10', kind: 'taxSale', stage: 'contract' }, [sale('2026-11-17'), paid('2026-11-17'), { when: '2026-12-01', what: SIDY, who: 'City of Henderson' }], '2026-11-26');
    expect(one.t.tick?.label).toBe('I paid the SID payoff: mark it handled');
    expect(sidTickPayee(one.p, SIDY)).toBe('');
    const same: PacketData = { ...one.p, dates: [...one.p.dates, { when: '2026-12-03', what: SIDY, who: 'Henderson' }] };
    expect(sidTickPayee(same, SIDY)).toBe('');
    // A paid payee's row doesn't count as open.
    const onePaid: PacketData = { ...one.p, dates: [...one.p.dates, { when: '2026-11-20', what: SIDY, who: 'City of Las Vegas', resolved: true }] };
    expect(sidTickPayee(onePaid, SIDY)).toBe('');
  });

  it('C11: an unticked “no SID affidavit” row says what to do, with a button', () => {
    const rows = (resolved: boolean, own = false): Row[] => [sale('2026-11-17'), paid('2026-11-17'), { when: '2026-11-24', what: NO_SID, who: 'The county treasurer', ...(resolved ? { resolved } : {}), ...(own ? { own } : {}) }];
    const r = seed({ id: 'c11', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, rows(false), '2026-11-24');
    expect(r.t.label).toBe('“Treasurer confirmed no SID affidavit” for 7 Elm St isn’t ticked in Key dates (Nov 24, 2026). If the Treasurer confirmed it, tick it again. If not, remove the row in Key dates and ask the Treasurer again.');
    expect(r.t.produces).toBe('the row ticked again, or removed');
    const again = press(r, 'The Treasurer confirmed it: tick it again');
    expect(again.p.dates.find((x) => x.what === NO_SID)).toMatchObject({ resolved: true, when: '2026-11-24' });
    expect(again.t.label).not.toMatch(/isn’t ticked/);
    // Days later it reads the same (not “Overdue”), with the same button.
    const later = seed({ id: 'c11', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, rows(false), '2026-11-27');
    expect(later.t.label).toMatch(/isn’t ticked in Key dates \(Nov 24, 2026\)/);
    expect(later.t.tick?.label).toBe('The Treasurer confirmed it: tick it again');
    // Ticked, it isn't a step at all, as before.
    expect(seed({ id: 'c11', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, rows(true), '2026-11-24').t.label).not.toMatch(/Treasurer confirmed no SID affidavit/);
  });

  it('an unpaid win with a dated SID row past a Sunday deadline gets the closed-day sentences too', () => {
    // Sale Nov 16: the 20th day, Dec 6, 2026, is a Sunday.
    const r = seed({ id: 'x1', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, [sale('2026-11-16'), unpaid(), { when: '2026-12-04', what: SIDY, who: 'City of Reno' }], '2026-12-07');
    expect(r.t.label).toMatch(/ The 20 days for your SID payoff to City of Reno ended Dec 6, 2026: if it wasn’t paid by then, the sale is void \(NRS 361\.595\(6\)\)\. Dec 6, 2026 was a weekend day, when county and city offices were likely closed\*\. If you paid on the next day the office was open, type the day you paid on the payoff’s row in Key dates, tick it, and ask City of Reno in writing whether that payment counts\*\. Nevada law lets an act the law sets for a Sunday or a legal holiday be done on the next business day \(NRS 10\.165\), here Dec 7, 2026, today\./);
    // The question whether the sale stands is asked once.
    expect(r.t.label.split('whether the sale stands*').length - 1).toBe(1);
    // A deadline on an ordinary weekday keeps the short sentence, as before.
    const weekday = seed({ id: 'x1', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, [sale('2026-11-17'), unpaid(), { when: '2026-12-04', what: SIDY, who: 'City of Reno' }], '2026-12-09');
    expect(weekday.t.label).toMatch(/ The 20 days for your SID payoff to City of Reno ended Dec 7, 2026: if it wasn’t paid by then, the sale is void \(NRS 361\.595\(6\)\); ask the Treasurer in writing whether the sale stands\*\.$/);
  });
});

describe('wins with no Sale day (C17)', () => {
  it('asks for the Sale day on the payment step, and on a paid tax win’s SID question', () => {
    const blank: Row[] = [{ when: '', what: 'Sale day', who: '' }, { when: '', what: 'Payment deadline', who: '' }];
    for (const kind of ['taxSale', 'trustee', 'hoa', 'court', 'irs'] as const) expect(seed({ id: 'c17', kind, stage: 'contract' }, blank, '2026-11-24').t.label, kind).toBe('Pay for 7 Elm St as the sale requires. Enter the Sale day in Key dates to see your deadlines.');
    const paidTax = seed({ id: 'c17', kind: 'taxSale', stage: 'contract' }, [{ when: '', what: 'Sale day', who: '' }, { when: '', what: 'Payment deadline', who: 'Me', resolved: true }, { when: '', what: SIDQ, who: '' }], '2026-11-24');
    expect(paidTax.t.key).toBe('sid-affidavit');
    expect(paidTax.t.label).toBe('Ask the Treasurer today whether a city, town or county filed a special improvement district (SID) affidavit for 7 Elm St. An SID payoff is due 20 days after the sale, and if it isn’t paid by then, the sale is void (NRS 361.595(6)): enter the Sale day in Key dates to see that deadline');
    expect(paidTax.t.tick?.label).toBe('The Treasurer confirmed no SID affidavit');
    // With a dated SID row the added sentence about that row doesn't ask for the Sale day a second time.
    const withSid = seed({ id: 'c17', kind: 'taxSale', stage: 'contract', county: 'Nye' }, [...blank, { when: '2027-03-01', what: SIDY, who: 'City of Henderson', resolved: true }], '2026-11-24');
    expect(withSid.t.label.match(/nter the Sale day in Key dates/g)?.length).toBe(1);
  });

  it('a Eureka sealed bid left unticked asks whether it went in, and its button ticks that row', () => {
    const r = seed({ id: 'c17e', kind: 'taxSale', stage: 'contract', county: 'Eureka' }, [sale('2026-11-17'), { when: '2026-11-13', what: 'Sealed bid and full payment due', who: 'Me' }], '2026-11-24');
    expect(r.t.label).toMatch(/^Your sealed bid and full payment for 7 Elm St were due Nov 13, 2026: if they went in on time, mark “Sealed bid and full payment due” handled\. Any SID payoff is due Dec 7, 2026/);
    expect(r.next).toBe('Next: the payment, and the SID payoff question that comes with it (see Your next action).');
    const after = press(r, 'My sealed bid and payment went in on time: mark it handled');
    expect(after.p.dates.find((x) => x.what === 'Sealed bid and full payment due')).toMatchObject({ resolved: true, when: '2026-11-13' });
    expect(after.p.dates.some((x) => x.what === 'Payment deadline')).toBe(false);
    expect(after.t.key).toBe('sid-affidavit');
  });

  it('still as before with the Sale day in, outside Nevada, and with the reader’s own passed payment reminder', () => {
    const trustee = seed({ id: 'c17', kind: 'trustee', stage: 'contract' }, [sale('2026-11-17'), unpaid()], '2026-11-24');
    expect(trustee.t.label).toMatch(/^Pay for 7 Elm St now: Nevada trustee sales are usually paid in full at the sale/);
    const az = seed({ id: 'c17', kind: 'trustee', stage: 'contract', state: 'AZ', county: 'Maricopa' }, [{ when: '', what: 'Sale day', who: '' }, { when: '', what: 'Payment deadline', who: '' }], '2026-11-24');
    expect(az.t.label).toBe('Pay for 7 Elm St as the sale requires.');
    const own = seed({ id: 'c17', kind: 'trustee', stage: 'contract' }, [{ when: '', what: 'Sale day', who: '' }, { when: '2026-11-20', what: 'Pay the trustee', who: 'Me', own: true }], '2026-11-24');
    expect(stageTasks(own.d, 'contract', own.p, own.now).find((t) => t.key === 'ev-terms')!.label).toMatch(/^Pay for 7 Elm St as the sale requires\. Your own reminder’s date \(Nov 20, 2026\) has passed: .* and enter the Sale day in Key dates so the steps can check the deadline\. You typed a payment date/);
    expect(stageTasks(own.d, 'contract', own.p, own.now).find((t) => t.key === 'ev-terms')!.label).not.toMatch(/to see your deadlines/);
  });

  it('the no-Sale-day sentence follows a full stop, also after a step that ends on an asterisk', () => {
    const r = seed({ id: 'x2', kind: 'taxSale', stage: 'contract' }, [{ when: '', what: 'Sale day', who: '' }, unpaid(), { when: '2026-12-10', what: SIDY, who: 'City of Henderson' }, { when: '2026-11-25', what: 'Call the roofer', who: 'Me', own: true }], '2026-11-24');
    savePacket('analyzed:x2', { ...loadPacket('analyzed:x2'), qa: [{ role: 'attorney', q: 'Does the SID lien survive the sale*', a: '' }] } as PacketData);
    const t = read(r.d, r.clock).t;
    // (X1n, T13-1: won and not yet paid, the payment step leads and the professional's question is its "Also"; the
    //  no-Sale-day SID sentence still follows a full stop, and the question that ends on an asterisk still gets one)
    expect(t.key).toBe('ev-terms');
    expect(t.label).toMatch(/[.] Your SID certificate payoff row \(City of Henderson\) is dated Dec 10, 2026\./);
    expect(t.label).toMatch(/ Also: get an answer from your real estate attorney to “Does the SID lien survive the sale\*”, then record it under “Questions for your professionals” in its deal packet\.$/);
  });
});

describe('offers under contract: worded deadline steps (C27, C28, C32)', () => {
  const lst = (rows: Row[]): Row[] => [{ when: '2026-11-16', what: 'Offer accepted (Day 0)', who: 'Me', resolved: true }, { when: '2026-11-18', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-12-01', what: 'Inspection period ends', who: 'Me', resolved: true }, ...rows];
  const listing = { id: 'c28', kind: 'listing' as const, plan: 'rent' as const, stage: 'contract' as const };

  it('C28: a loan approval or appraisal deadline is a question on its own day, with its two answers', () => {
    const loan = seed(listing, lst([{ when: '2026-12-08', what: 'Loan approval deadline', who: 'Lender' }, { when: '2026-12-28', what: 'Closing', who: 'Title' }]), '2026-12-08');
    expect(loan.t.label).toBe('The loan approval deadline for 7 Elm St is today (Dec 8, 2026): is the loan approved? If not, ask your agent today whether to extend it or cancel in writing, as your contract allows*.');
    expect(loan.t.tick).toEqual({ label: 'It’s resolved: mark it handled', row: 'Loan approval deadline' });
    expect(loan.t.advance2?.label).toBe('I cancelled in writing: mark it passed');
    expect(loan.t.days).toBe(0);
    expect(press(loan, 'It’s resolved: mark it handled').p.dates.find((x) => x.what === 'Loan approval deadline')?.resolved).toBe(true);
    const appraisal = seed(listing, lst([{ when: '2026-12-08', what: 'Appraisal deadline', who: 'Lender' }, { when: '2026-12-28', what: 'Closing', who: 'Title' }]), '2026-12-08');
    expect(appraisal.t.label).toBe('The appraisal deadline for 7 Elm St is today (Dec 8, 2026): did the appraisal come in at the price, or is the gap settled? If not, ask your agent today whether to extend it or cancel in writing, as your contract allows*.');
    // The day before stays a plain countdown; the day after, the “ended” question, as before.
    expect(seed(listing, lst([{ when: '2026-12-08', what: 'Loan approval deadline', who: 'Lender' }, { when: '2026-12-28', what: 'Closing', who: 'Title' }]), '2026-12-07').t.label).toBe('Tomorrow: Loan approval deadline for 7 Elm St (who: Lender).');
    const after = seed(listing, lst([{ when: '2026-12-08', what: 'Loan approval deadline', who: 'Lender' }, { when: '2026-12-28', what: 'Closing', who: 'Title' }]), '2026-12-09');
    expect(after.t.label).toBe('The loan approval deadline for 7 Elm St ended 1 day ago (Dec 8, 2026): was the loan approved, or did you cancel in writing in time, as your contract allows*? Ask your agent if you’re not sure.');
    expect(after.t.tick?.label).toBe('It was resolved: mark it handled');
  });

  it('C28: a commercial feasibility period has the inspection row’s answers, and “ended”, not “overdue”', () => {
    const com: Row[] = [{ when: '2026-11-16', what: 'Contract signed', who: 'Me', resolved: true }, { when: '2026-11-18', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-11-30', what: 'Feasibility (due-diligence) period ends', who: 'Me' }, { when: '2026-12-28', what: 'Closing', who: 'Title' }];
    const deal = { id: 'c28b', kind: 'listing' as const, plan: 'commercial' as const, stage: 'contract' as const };
    const today = seed(deal, com, '2026-11-30');
    expect(today.t.label).toBe('Today: Feasibility (due-diligence) period ends for 7 Elm St (who: Me). It ends today: finish your inspections and reviews, or cancel in writing before it ends, as your contract allows*.');
    expect(today.t.tick?.label).toBe('I finished my reviews and I’m going ahead: mark it handled');
    expect(today.t.advance2?.label).toBe('I cancelled in writing: mark it passed');
    const ended = seed(deal, com, '2026-12-01');
    expect(ended.t.label).toBe('The feasibility (due-diligence) period for 7 Elm St ended 1 day ago (Nov 30, 2026): did you finish your inspections and reviews, or cancel in writing in time? If you finished them and decided to go ahead, mark it handled; if you cancelled, mark the deal passed.');
    expect(ended.t.tick?.label).toBe('I finished my reviews and I’m going ahead: mark it handled');
    expect(press(ended, 'I finished my reviews and I’m going ahead: mark it handled').t.label).not.toMatch(/feasibility/i);
    // Days before, the countdown's words are as before.
    const ahead = seed(deal, com, '2026-11-27').t;
    expect(ahead.label).toBe('In 3 days: Feasibility (due-diligence) period ends for 7 Elm St (who: Me). This is your time to check the building before you’re committed: inspect it and review its leases, income and expenses, title, survey, zoning and environmental reports. If you decide not to buy, cancel in writing before it ends, as your contract allows*, or your earnest money may be at risk. Once you finish your reviews and decide to go ahead, mark it handled: that also marks the inspection task done in your plan.');
    expect(ahead.produces).toBe('your reviews done and your decision before the deadline: go ahead, or cancel in writing');
    expect(ahead.tick).toEqual({ label: 'I finished my reviews and I’m going ahead: mark it handled', row: 'Feasibility (due-diligence) period ends', step: 'inspect' });
    // (round 160 T-1) The plan switched away from Commercial: the button no longer marks the inspection task, so the step doesn't promise it.
    const switched = seed({ ...deal, plan: 'rent' as const }, com, '2026-11-27').t;
    expect(switched.label).toBe('In 3 days: Feasibility (due-diligence) period ends for 7 Elm St (who: Me). This is your time to check the building before you’re committed: inspect it and review its leases, income and expenses, title, survey, zoning and environmental reports. If you decide not to buy, cancel in writing before it ends, as your contract allows*, or your earnest money may be at risk. Once you finish your reviews and decide to go ahead, mark it handled.');
    expect(switched.tick).toEqual({ label: 'I finished my reviews and I’m going ahead: mark it handled', row: 'Feasibility (due-diligence) period ends' });
  });

  it('C28: a short sale’s approval deadline says what to do when the approval comes, and an approval dated after it gets an answer', () => {
    const sh = (dl: string, ap = ''): Row[] => [{ when: '2026-11-16', what: 'Contract signed', who: 'Me', resolved: true }, { when: '2026-11-18', what: 'Earnest money due', who: 'Me', resolved: true }, { when: dl, what: 'Lienholder approval deadline (from the short sale addendum)', who: 'Lender' }, { when: ap, what: 'Approval notice received (dates count from here)', who: 'Lender', ...(ap ? { resolved: true } : {}) }, { when: '2027-02-20', what: 'Closing', who: 'Title' }];
    const deal = { id: 'c28c', kind: 'short' as const, plan: 'rent' as const, stage: 'contract' as const };
    expect(seed(deal, sh('2027-01-15'), '2027-01-10').t.label).toBe('In 5 days: Lienholder approval deadline (from the short sale addendum) for 7 Elm St (who: Lender). When the approval comes, enter its date in Key dates (“Approval notice received”).');
    const late = seed(deal, sh('2026-12-04', '2026-12-07'), '2026-12-08');
    expect(late.t.label).toBe('The lender’s approval for 7 Elm St is dated Dec 7, 2026, after the short sale addendum’s deadline (Dec 4, 2026): ask your agent whether the deadline was extended in writing*. If it was, type the new deadline in Key dates, or mark this row handled.');
    expect(late.t.advance2).toBeUndefined();
    const done = press(late, 'Done (or it no longer applies): mark it handled');
    expect(done.p.dates.find((x) => x.what.startsWith('Lienholder approval deadline'))?.resolved).toBe(true);
    expect(done.t.label).not.toMatch(/lender’s approval/);
    // Still as before: more than a week out, the wait; a deadline missed with no approval; an approval in time isn't a step.
    expect(seed(deal, sh('2027-01-15'), '2027-01-05').t.key).toBe('short-approval');
    const missed = seed(deal, sh('2026-12-04'), '2026-12-08');
    expect(missed.t.label).toMatch(/^The lender’s approval deadline for 7 Elm St passed \(Dec 4, 2026\) with no approval notice\./);
    expect(missed.t.advance2?.label).toBe('We cancelled: mark it passed');
    expect(seed(deal, sh('2026-12-04', '2026-12-03'), '2026-12-08').t.label).not.toMatch(/Lienholder approval deadline|lender’s approval/);
  });

  it('C27: the HOA resale package’s cancel-by day promises a decision, not “the deadline met”', () => {
    const r = seed(listing, lst([{ when: '2026-12-10', what: 'HOA resale package: cancel by (if in an HOA)', who: 'You' }, { when: '2026-12-28', what: 'Closing', who: 'Title' }]), '2026-12-08');
    expect(r.t.label).toBe('In 2 days: HOA resale package: cancel by (if in an HOA) for 7 Elm St (who: You).');
    expect(r.t.produces).toBe('the HOA resale package read and your decision made before that day, noted in its deal packet');
    // Once it has ended, its question and answers are as before.
    const ended = seed(listing, lst([{ when: '2026-12-05', what: 'HOA resale package: cancel by (if in an HOA)', who: 'You' }, { when: '2026-12-28', what: 'Closing', who: 'Title' }]), '2026-12-08');
    expect(ended.t.label).toMatch(/right to cancel over the HOA resale package ended 3 days ago/);
    expect(ended.t.produces).toBe('your answer on whether you cancelled, noted in its deal packet');
  });

  it('C32: a closing date that has passed leads over a deadline still to come, on the step and the Next line', () => {
    const rows = (closing: string): Row[] => [{ when: '2026-11-16', what: 'Offer accepted (Day 0)', who: 'Me', resolved: true }, { when: '2026-11-18', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-12-01', what: 'Seller’s disclosure form due', who: 'Seller' }, { when: closing, what: 'Closing', who: 'Title' }, { when: '2026-12-10', what: 'Loan approval deadline', who: 'Lender' }];
    const r = seed({ ...listing, id: 'c32' }, rows('2026-12-07'), '2026-12-08');
    expect(r.t.label).toBe('The closing date for 7 Elm St (Dec 7, 2026) has passed: if it closed, mark it closed; if it moved, type the new closing date on the Closing row in Key dates. Also still open in Key dates: Seller’s disclosure form due (passed Dec 1, 2026).');
    expect(r.t.advance?.label).toBe('It closed: mark it closed');
    expect(r.next).toBe('Next: Closing, date passed 1 day ago: see Your next action. Also still open in Key dates: Seller’s disclosure form due (passed Dec 1, 2026).');
    // The closing still ahead: the deadline two days out leads the passed form, as before.
    const ahead = seed({ ...listing, id: 'c32' }, rows('2026-12-20'), '2026-12-08');
    expect(ahead.t.label).toBe('In 2 days: Loan approval deadline for 7 Elm St (who: Lender). Also still open in Key dates: Seller’s disclosure form due (passed Dec 1, 2026).');
    // No deadline within two days: the passed form's own question leads, as before, closing passed or not.
    const far = seed({ ...listing, id: 'c32' }, rows('2026-12-07').map((x) => (x.what === 'Loan approval deadline' ? { ...x, when: '2026-12-20' } : x)), '2026-12-08');
    expect(far.t.label).toMatch(/^The seller’s disclosure deadline ended 7 days ago/);
  });
});

describe('trustee challenge window and SID lien certificates (C35, C40)', () => {
  const tr: Row[] = [sale('2026-11-02'), paid('2026-11-02'), { when: '2026-11-10', what: 'Deed recorded', who: 'Trustee', resolved: true }, { when: '', what: 'Challenge window ends', who: '' }];
  const owned = (id: string) => ({ 'deedowl.owned.v1': { [id]: { boughtOn: '2026-11-02', months: [] } } });

  it('C35: the worked-out window end can be confirmed with one press', () => {
    const r = seed({ id: 'c35', kind: 'trustee', stage: 'owned', plan: 'rent' }, tr, '2026-11-20', owned('c35'));
    expect(r.t.key).toBe('window');
    expect(r.t.label).toBe('Confirm the challenge window’s end for 7 Elm St (Dec 10, 2026, worked out from the deed’s recording) with your title company');
    expect(r.t.redate).toEqual({ label: 'My title company confirmed Dec 10, 2026: use it', row: 'Challenge window ends', when: '2026-12-10', who: 'Me, with my title company' });
    const after = press(r, 'My title company confirmed Dec 10, 2026: use it');
    expect(after.p.dates.find((x) => x.what === 'Challenge window ends')).toMatchObject({ when: '2026-12-10', who: 'Me, with my title company' });
    expect(after.p.dates.find((x) => x.what === 'Challenge window ends')?.resolved).toBeFalsy();
    expect(after.t.key).not.toBe('window');
    expect(stageTasks(after.d, 'closed', after.p, after.now).find((t) => t.key === 'window')?.done).toBe(true);
    // A tax sale's recovery-suit window can't be worked out: no such button.
    const tax = seed({ id: 'c35t', kind: 'taxSale', stage: 'closed' }, [sale('2026-11-02'), paid('2026-11-02'), { when: '2026-11-10', what: 'Treasurer’s deed recorded', who: 'T', resolved: true }, { when: '2026-11-12', what: NO_SID, who: 'T', resolved: true }], '2026-11-20');
    expect(stageTasks(tax.d, 'closed', tax.p, tax.now).find((t) => t.key === 'window')?.redate).toBeUndefined();
  });

  it('C35: a rental at Owned gets the “window ended” question once the worked-out end has passed, as at Deed recorded', () => {
    const r = seed({ id: 'c35', kind: 'trustee', stage: 'owned', plan: 'rent' }, tr, '2026-12-28', owned('c35'));
    const closed = seed({ id: 'c35c', kind: 'trustee', stage: 'closed', plan: 'rent' }, tr, '2026-12-28');
    expect(r.t.label).toMatch(/^The challenge window ended 18 days ago \(Dec 10, 2026, worked out from the deed’s recording\): ask your title company or attorney whether any suit was filed/);
    expect(r.t.label).toBe(closed.t.label);
    expect(r.t.tick?.label).toBe(closed.t.tick?.label);
    expect(r.t.redate?.label).toBe('Wait for the 90-day limit: move the end to Jan 31, 2027');
    // Sold, it's behind the reader: no question.
    const sold = seed({ id: 'c35', kind: 'trustee', stage: 'owned', plan: 'rent' }, tr, '2026-12-28', { 'deedowl.owned.v1': { c35: { boughtOn: '2026-11-02', months: [], sold: { on: '2026-12-20', price: 300000 } } } });
    expect(sold.t.label).not.toMatch(/challenge window/);
  });

  it('C35: still as before at Deed recorded, and for a flip at Owned', () => {
    expect(seed({ id: 'c35c', kind: 'trustee', stage: 'closed', plan: 'rent' }, tr, '2026-11-20').t.key).toBe('first-week');
    const flip = seed({ id: 'c35f', kind: 'trustee', stage: 'owned', plan: 'flip' }, tr, '2026-12-28', owned('c35f'));
    expect(flip.t.label).toMatch(/^The challenge window ended 18 days ago \(Dec 10, 2026, worked out from the deed’s recording\)/);
    expect(flip.t.tick?.label).toBe('My attorney or title company confirmed proper notice and no suit*: mark it handled');
  });

  it('C40: a lien certificate’s last week says to demand the deed, with a button', () => {
    const lien = { id: 'c40', name: 'SID cert 44', kind: 'lien' as const, plan: 'lien' as const };
    const r = seed({ ...lien, stage: 'owned' }, [sale('2026-12-15'), paid('2026-12-16'), { when: '2031-12-15', what: 'Certificate expires', who: 'Me' }], '2031-12-10');
    expect(r.t.label).toBe('In 5 days: Certificate expires for SID cert 44 (who: Me). If the lien isn’t paid, demand the deed from the treasurer who sold the certificate before then, with your attorney’s help; after that day the certificate is void, and no deed can be issued to you (NRS 271.595(6) and (7)).');
    expect(r.t.tick).toEqual({ label: 'I demanded the deed: mark it handled', row: 'Certificate expires' });
    // (the usual ending, a payoff, stays one press away)
    expect(r.t.advance2?.label).toBe('The owner paid for SID cert 44: collect it from the Treasurer');
    expect(press(r, 'I demanded the deed: mark it handled').p.dates.find((x) => x.what === 'Certificate expires')?.resolved).toBe(true);
    // More than a week out it isn't a step, as before.
    expect(seed({ ...lien, stage: 'owned' }, [sale('2026-12-15'), paid('2026-12-16'), { when: '2031-12-15', what: 'Certificate expires', who: 'Me' }], '2031-11-10').t.key).toBe('hold');
  });

  it('C40: in Clark, the day before the payment says whose time 10:00 a.m. is', () => {
    const lien = { id: 'c40', name: 'SID cert 44', kind: 'lien' as const, plan: 'lien' as const, stage: 'contract' as const };
    const rows: Row[] = [sale('2026-12-15'), { when: '2026-12-16', what: 'Payment deadline', who: 'Me' }];
    const r = seed(lien, rows, '2026-12-15T17:00:00Z');
    expect(r.t.label).toBe('Tomorrow in Nevada, by 10:00 a.m. Nevada time: Payment deadline for SID cert 44 (who: Me). That time is the winner’s*. If you were picked as an alternate, you pay only if the Treasurer offers you the parcel that day: by 2:00 p.m. (first alternate) or 5:00 p.m. (second), unless it sets other times. These are the Clark County Treasurer’s times (its FAQ); a city’s own SID sale may differ*.');
    expect(r.t.tick?.label).toBe('I paid: mark it handled');
    // On the day itself, and outside Clark, the words are as before.
    expect(seed(lien, rows, '2026-12-16T16:00:00Z').t.label).toMatch(/^Pay for SID cert 44 by 10:00 a\.m\. Nevada time today if you were the winner\*\./);
    expect(seed({ ...lien, county: 'Washoe' }, rows, '2026-12-15T17:00:00Z').t.label).toBe('Tomorrow in Nevada, before 10 a.m. Nevada time: Payment deadline for SID cert 44 (who: Me).');
  });
});

describe('evidence log on a finished deal (C41)', () => {
  const log = { rows: { sale: { source: '', checked: '', finding: '', open: 'Who signed the notice?', owner: '', done: false } }, gate: 'proceed' };
  it('counts an open question as part of the record, and drops the “before you commit money” caution', () => {
    seed({ id: 'c41', kind: 'lien', plan: 'lien', stage: 'passed' }, [sale('2026-11-02'), paid('2026-11-03'), { when: '2026-11-20', what: 'Redemption money collected', who: 'The county treasurer', resolved: true }], '2026-11-24', { 'deedowl.evidence.v1': { 'analyzed:c41': log } });
    const html = renderToStaticMarkup(createElement(EvidenceLog, { dealId: 'analyzed:c41', name: '7 Elm St', kind: 'lien' }));
    expect(html).toContain('1 open question kept as a record)');
    expect(html).not.toContain('Resolve them before you commit money');
  });
  it('a deal still running counts it as open, as before', () => {
    seed({ id: 'c41', kind: 'lien', plan: 'lien', stage: 'owned' }, [sale('2026-11-02'), paid('2026-11-03')], '2026-11-24', { 'deedowl.evidence.v1': { 'analyzed:c41': log } });
    const html = renderToStaticMarkup(createElement(EvidenceLog, { dealId: 'analyzed:c41', name: '7 Elm St', kind: 'lien' }));
    expect(html).toContain('1 open question)');
    expect(html).toContain('Resolve them before you commit money');
  });
});

describe('the decision past the sale is a kept record (round 160 CL-5, round 156 T-3)', () => {
  const log = { rows: { sale: { source: 'Notice', checked: '2026-11-01', finding: 'Clear', open: '', owner: '', done: true } }, gate: 'proceed' };
  it('the evidence log shows the decision as a record, without the choices, and leaves the saved choice as it was', () => {
    seed({ id: 'c50', kind: 'taxSale', plan: 'rent', stage: 'contract' }, [sale('2026-11-02'), paid('2026-11-02')], '2026-11-24', { 'deedowl.evidence.v1': { 'analyzed:c50': log } });
    const before = localStorage.getItem('deedowl.evidence.v1');
    const html = renderToStaticMarkup(createElement(EvidenceLog, { dealId: 'analyzed:c50', name: '7 Elm St', kind: 'taxSale', record: 'you won' }));
    expect(html).toContain('<strong>Your decision before you won:</strong> Proceed with professional review. <span class="muted">Kept as your record.</span>');
    expect(html).not.toContain('type="radio"');
    expect(html).not.toContain('no longer fits your buy box');
    expect(localStorage.getItem('deedowl.evidence.v1')).toBe(before);
    // Before the sale, the choice is still asked, as before.
    const live = renderToStaticMarkup(createElement(EvidenceLog, { dealId: 'analyzed:c50', name: '7 Elm St', kind: 'taxSale' }));
    expect(live.match(/type="radio"/g)?.length).toBe(3);
  });
  it('after “Move it to Passed”, Your decision says it moved, beside the record', () => {
    seed({ id: 'c51', kind: 'taxSale', plan: 'rent', stage: 'passed' }, [], '2026-11-24', { 'deedowl.evidence.v1': { 'analyzed:c51': { rows: {}, gate: 'pass' } } });
    const moved = renderToStaticMarkup(createElement(DecisionGate, { dealId: 'analyzed:c51', record: true, passed: true, movedNow: true }));
    expect(moved).toContain('<strong>Your decision:</strong> Pass (you moved it to Passed).');
    expect(moved).toContain('<p role="status"><strong>Moved to Passed.</strong> My plan moves on to your next property.</p>');
    // Opened later (not just moved), only the record.
    expect(renderToStaticMarkup(createElement(DecisionGate, { dealId: 'analyzed:c51', record: true, passed: true }))).not.toContain('Moved to Passed.');
  });
});

describe('a commercial offer: going ahead after the feasibility period also finishes the inspection task (round 156 T-1)', () => {
  const com = { id: 'cm1', name: '12 Bank Ct', kind: 'listing' as const, plan: 'commercial' as const, stage: 'contract' as const };
  const rows = (o: { feas?: Partial<Row> } = {}): Row[] => [
    { when: '2026-12-07', what: 'Contract signed', who: 'Me', resolved: true },
    { when: '2026-12-08', what: 'Earnest money due', who: 'Escrow', resolved: true },
    { when: '2026-12-17', what: 'Feasibility (due-diligence) period ends', who: 'Me', ...o.feas },
    { when: '2026-12-28', what: 'Title and survey objections due', who: 'Me' },
    { when: '2027-01-05', what: 'Loan approval deadline', who: 'Lender' },
    { when: '2027-01-12', what: 'Closing', who: 'Title' },
  ];
  const inspTask = (r: ReturnType<typeof read>) => stageTasks(r.d, 'contract', r.p, r.now).find((t) => t.key === 'inspection-complete')!;

  it('before the period ends: the button ticks the row, marks the inspection step and closes the task', () => {
    const r = seed(com, rows(), '2026-12-12');
    expect(r.t.tick).toEqual({ label: 'I finished my reviews and I’m going ahead: mark it handled', row: 'Feasibility (due-diligence) period ends', step: 'inspect' });
    const a = press(r, 'I finished my reviews and I’m going ahead: mark it handled');
    expect(a.p.dates.find((x) => x.what.startsWith('Feasibility'))!.resolved).toBe(true);
    expect(inspTask(a).done).toBe(true);
    expect(a.words).not.toMatch(/^Inspect /);
    expect(JSON.stringify(stageTasks(a.d, 'contract', a.p, a.now))).not.toContain('“going ahead” button');
  });

  it('after the period ended: the same answer closes the task too', () => {
    const r = seed(com, rows(), '2026-12-18');
    expect(r.t.tick?.step).toBe('inspect');
    const a = press(r, r.t.tick!.label);
    expect(inspTask(a).done).toBe(true);
    expect(a.words).not.toMatch(/^Inspect /);
  });

  it('a feasibility row ticked by hand counts; the inspection task without a dated row names no button', () => {
    const r = seed(com, rows({ feas: { resolved: true } }), '2026-12-12');
    expect(inspTask(r).done).toBe(true);
    const open = seed(com, rows().filter((x) => !x.what.startsWith('Feasibility')), '2026-12-12');
    expect(inspTask(open).produces).toBe('the report, repair bids and your decision before the deadline: go ahead, ask for repairs or credits, or cancel in writing; once you go ahead, mark the inspection task done in My plan');
  });
});

describe('a commercial offer: marking the plan’s inspection step leaves the feasibility row to the reader (round 157 T-1)', () => {
  const com = { id: 'cm2', name: '12 Bank Ct', kind: 'listing' as const, plan: 'commercial' as const, stage: 'contract' as const };
  const rows: Row[] = [
    { when: '2026-12-07', what: 'Contract signed', who: 'Me', resolved: true },
    { when: '2026-12-08', what: 'Earnest money due', who: 'Escrow', resolved: true },
    { when: '2026-12-21', what: 'Feasibility (due-diligence) period ends', who: 'Me' },
    { when: '2027-01-12', what: 'Closing', who: 'Title' },
  ];
  it('Done on the plan step closes the inspection task but keeps the feasibility deadline open', () => {
    const r = seed(com, rows, '2026-12-14');
    markDealStepDone('analyzed:cm2', 'inspect');
    const a = read(r.d, r.clock);
    expect(a.p.dates.find((x) => x.what.startsWith('Feasibility'))!.resolved).toBeFalsy();
    expect(stageTasks(a.d, 'contract', a.p, a.now).find((t) => t.key === 'inspection-complete')!.done).toBe(true);
    expect(a.next).toContain('Feasibility');
  });
});
