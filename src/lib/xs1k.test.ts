import { describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import TaskActions from '../components/TaskActions';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_LAND_CAME_ROW, AZ_LAND_ROW, AZ_RESCINDED_ROW, CA_TDS_CANCELLED_ROW, CA_TDS_ROW, EMPTY_PACKET, RESCIND_WENT_AHEAD_ROW, dealPacketText, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, fedSaleWords, txLoanBuyBack, stateEndNote, stateNextDay, stepParas, taskHeadParts, type PlanTask } from './dealStage';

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
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string) => {
  const clock = `${day}T19:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  return again(d.id, clock);
};
const again = (id: string, clock: string) => { const now = new Date(clock); const d = loadDeals().find((x) => x.id === id)!; const p = loadPacket(`analyzed:${id}`); return { d, p, now, t: dealNextTask(d, p, now) }; };
const kd = (r: ReturnType<typeof seed>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')?.lines ?? []).join('\n');
const next = (r: ReturnType<typeof seed>) => kd(r).split('\n').find((l) => l.startsWith('Next:')) ?? '';
const press = (task: PlanTask, dealId: string, label: string) => {
  const key = `analyzed:${dealId}`;
  const edit = (f: (p: PacketData) => PacketData) => savePacket(key, f(loadPacket(key)));
  const root = TaskActions({ task, dealId, edit, after: () => {} }) as ReactElement<{ children: ReactNode }>;
  const buttons = ([] as ReactNode[]).concat(root.props.children).filter((c): c is ReactElement<{ children: ReactNode; onClick: (e: unknown) => void }> => isValidElement(c));
  const b = buttons.find((x) => x.props.children === label);
  expect(b, `no “${label}” button`).toBeTruthy();
  b!.props.onClick({ currentTarget: {} });
};
const buttons = (task: PlanTask): string[] => {
  const root = TaskActions({ task, dealId: 'x', edit: () => {}, after: () => {} }) as ReactElement<{ children: ReactNode }>;
  return ([] as ReactNode[]).concat(root.props.children).filter((c): c is ReactElement<{ children: ReactNode }> => isValidElement(c)).map((x) => String(x.props.children));
};
const words = (s: string) => s.trim().split(/\s+/).length;
const azBase = [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), row('Inspection period ends', '2026-12-12', true)];
const az = (tail: Row[], day: string, closing = '2027-01-30', stage: Deal['stage'] = 'contract', base = azBase) => seed({ id: 'a', state: 'AZ', kind: 'listing', stage }, [...base, ...tail, ...(closing ? [row('Closing', closing, stage !== 'contract', 'Escrow')] : [])], day);
const ca = (tail: Row[], day: string, closing = '2027-01-30', stage: Deal['stage'] = 'contract') => seed({ id: 'c', state: 'CA', kind: 'listing', stage }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), ...tail, ...(closing ? [row('Closing', closing, stage !== 'contract', 'Escrow')] : [])], day);
const came = (by: string) => [row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_CAME_ROW, by, false, 'Me')];
const file = (r: ReturnType<typeof seed>) => dealPacketText(r.d, r.p, r.now);

// X1k: the attorney follow-up after "I rescinded" or "I cancelled" (T10-1, CC10-2, CL10-1); named closing-week buttons after
// the decision's answers (CL10-2); California's TDS near closing (CL10-3), heading (CC10-3), delivery (CC10-5) and paragraphs
// (CL10-10); A.R.S. 1-303 (CC10-1, CL10-6, CL10-7, T10-4); closed "didn't arrive" (CC10-4); Key dates' Next line (CL10-4, CL10-8,
// CL10-9); earnest money and the closing named once (CL10-5, T10-2, T10-3); Texas 7425 (CL10-11); the download (T10-5).
describe('item 1 (T10-1, CC10-2, CL10-1): after “I rescinded” or “I cancelled”, the attorney follow-up leads everywhere', () => {
  it('Arizona, closed: the follow-up step, its two answers, Key dates and the download; nothing renamed', () => {
    const r = az(came('2027-02-01'), '2027-01-31', '', 'closed');
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    let n = again('a', '2027-02-02T19:00:00Z');
    expect(n.t.key).toBe('rescind-follow');
    expect(n.t.label).toMatch(/^You noted that you rescinded the purchase of 7 Elm St over its affidavit of disclosure on Jan 31, 2027: ask your attorney what comes next\. /); // (X1l, CC11-4)
    expect(n.t.label).toContain('Your other steps for it wait until you answer this step.');
    expect(n.t.label).not.toContain('Your first week');
    expect(taskHeadParts(n.t.label, '7 Elm St', 'AZ')[0]).toBe('You noted that you rescinded the purchase of 7 Elm St over its affidavit of disclosure on Jan 31, 2027: ask your attorney what comes next.'); // (X1l, CC11-4)
    expect(buttons(n.t)).toEqual(['Purchase undone: mark the deal passed', 'It went ahead after all']); // (X1l, CL11-5)
    expect(next(n)).toBe('Next: ask your attorney what comes next after your rescission note: see Your next action.'); // (X1l, CL11-6: every row handled, the follow-up still gets a Next line)
    expect(file(n)).toContain('NEXT ACTION: You noted that you rescinded the purchase of 7 Elm St');
    // (“It went ahead after all”: a new row, the old ones kept as they are; the normal steps come back)
    const before = loadPacket('analyzed:a').dates.map((x) => ({ ...x }));
    press(n.t, 'a', 'It went ahead after all');
    const after = loadPacket('analyzed:a').dates;
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.find((x) => x.what === RESCIND_WENT_AHEAD_ROW)).toMatchObject({ when: '2027-02-02', resolved: true, who: 'Me' });
    expect(after.find((x) => x.what === AZ_RESCINDED_ROW)).toMatchObject({ resolved: true });
    n = again('a', '2027-02-02T19:00:00Z');
    expect(n.t.key).not.toBe('rescind-follow');
    expect(n.t.label).not.toMatch(/rescinded|ask your attorney what comes next/);
  });
  it('“Purchase undone: mark the deal passed” moves the deal, its rows kept', () => { // (X1l, CL11-5: was “It’s settled”)
    const r = az(came('2027-02-01'), '2027-01-31', '', 'closed');
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const rows = loadPacket('analyzed:a').dates.length;
    press(again('a', '2027-02-01T19:00:00Z').t, 'a', 'Purchase undone: mark the deal passed');
    expect(loadDeals()[0].stage).toBe('passed');
    expect(loadPacket('analyzed:a').dates.length).toBe(rows);
  });
  it('California, closed: the same after “I cancelled”', () => {
    const r = ca([row(CA_TDS_ROW, '2027-02-03', false, 'Seller')], '2027-02-03', '2027-01-30', 'closed');
    press(r.t, 'c', 'I cancelled: note it, then ask my attorney');
    expect(loadPacket('analyzed:c').dates.find((x) => x.what === CA_TDS_CANCELLED_ROW)).toMatchObject({ when: '2027-02-03', resolved: true });
    const n = again('c', '2027-02-04T19:00:00Z');
    expect(n.t.label).toMatch(/^You noted that you cancelled the purchase of 7 Elm St over its Transfer Disclosure Statement on Feb 3, 2027: ask your attorney what comes next\./); // (X1l, CC11-4)
    expect(loadDeals()[0].stage).toBe('closed');
  });
  it('California under contract, its closing marked handled: the Next line points to the follow-up, not “mark it closed”', () => {
    const r = ca([row(CA_TDS_ROW, '2027-01-28', true, 'Seller'), row(CA_TDS_CANCELLED_ROW, '2027-01-31', true, 'Me'), row('Closing', '2027-01-30', true, 'Escrow')], '2027-01-31', '');
    expect(r.t.key).toBe('rescind-follow');
    expect(next(r)).toBe('Next: ask your attorney what comes next after your cancellation note: see Your next action.');
    expect(file(r)).toContain('Next: ask your attorney what comes next after your cancellation note: see NEXT ACTION above.');
  });
});

describe('item 2 (CL10-2): closing-week buttons name their task and come after the decision’s answers', () => {
  it('Arizona: each named button in turn, then “It closed” last on the closing day', () => {
    let r = az(came('2027-02-01'), '2027-01-28');
    expect(buttons(r.t)).toEqual(['Going ahead: mark it handled', 'I cancelled: mark it passed', 'Title commitment reviewed: mark it done']);
    press(r.t, 'a', 'Title commitment reviewed: mark it done');
    r = again('a', '2027-01-28T19:00:00Z');
    expect(buttons(r.t).slice(-1)[0]).toBe('Insurance in place: mark it done');
    press(r.t, 'a', 'Insurance in place: mark it done');
    r = again('a', '2027-01-28T19:00:00Z');
    expect(buttons(r.t).slice(-1)[0]).toBe('Walkthrough done: mark it done');
    press(r.t, 'a', 'Walkthrough done: mark it done');
    r = again('a', '2027-01-30T19:00:00Z');
    expect(buttons(r.t)).toEqual(['Going ahead: mark it handled', 'I cancelled: mark it passed', 'It closed: mark it closed']);
    const em = az(came('2027-02-01'), '2027-01-28', '2027-01-30', 'contract', [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2027-01-29', false, 'Me')]);
    expect(buttons(em.t).slice(-1)[0]).toBe('Earnest money sent: mark it done');
  });
  it('California: the decision’s answers first, then the named task', () => {
    const r = ca([row(CA_TDS_ROW, '2027-01-26', false, 'Seller')], '2027-01-27');
    expect(buttons(r.t)).toEqual(['Going ahead: mark it handled', 'It hasn’t come: note it, then ask my agent', 'I cancelled in writing: mark it passed', 'Title commitment reviewed: mark it done']);
  });
});

describe('items 3, 5, 7, 15 (CL10-3, CC10-3, CC10-5, CL10-10): California’s TDS step (Civil Code 1102.3(c))', () => {
  it('a decide-by day after the closing: the near-closing warning, with 1102.3(c)’s rule kept', () => {
    const t = ca([row(CA_TDS_ROW, '2027-01-26', false, 'Seller')], '2027-01-27').t.label;
    expect(t).toContain('Closing is on Jan 30, 2027, before your latest deadline (Jan 31, 2027), so your right to cancel may still be open at closing: ask your agent or attorney now whether to move the closing or decide before it*.');
    expect(t).toContain('you can cancel by written notice to the seller or the seller’s agent (Civil Code 1102.3(c)).');
    expect(t).toContain('Handed to you: 3 days, until Jan 29, 2027. Sent electronically, where you and the seller agreed to handle the sale that way: 5 days, until Jan 31, 2027. Mailed: 5 days after the postmark (the day it was mailed), so Jan 31, 2027 at the latest.');
    expect(ca([row(CA_TDS_ROW, '2027-01-25', false, 'Seller')], '2027-01-27', '2027-01-30').t.label).toContain('Closing is on Jan 30, 2027, your latest deadline, so');
    expect(ca([row(CA_TDS_ROW, '2027-01-20', false, 'Seller')], '2027-01-21', '2027-01-30').t.label).not.toContain('Closing is');
  });
  it('the clock starts once the completed statement is delivered (CC10-5)', () => {
    expect(ca([row(CA_TDS_ROW, '2027-01-20', false, 'Seller')], '2027-01-21', '2027-03-30').t.label).toContain('The days count from when it’s delivered with the seller’s sections completed (and the seller’s agent’s, if the seller has one).');
  });
  it('closed: the heading names both days and hedges the right (CC10-3)', () => {
    const r = ca([row(CA_TDS_ROW, '2027-02-03', false, 'Seller')], '2027-02-04', '2027-01-30', 'closed');
    expect(taskHeadParts(r.t.label, '7 Elm St', 'CA')[0]).toBe('Ask your attorney now (by Feb 6, 2027 if it was handed to you, Feb 8, 2027 at the latest) whether you can still cancel the purchase of 7 Elm St over its Transfer Disclosure Statement*.');
    expect(r.t.label).toContain('If it came after you signed your offer and the right still applies*, you can cancel');
    expect(r.t.label).not.toContain('your right runs until');
    expect(ca([row(CA_TDS_ROW, '2027-02-03', false, 'Seller')], '2027-02-07', '2027-01-30', 'closed').t.label).toMatch(/^Ask your attorney now \(by Feb 8, 2027 at the latest, if it was mailed or sent electronically\)/);
  });
  it('short paragraphs on the page, every fact kept, no sentence over 40 words (CL10-10)', () => {
    for (const [rcv, day] of [['2027-01-26', '2027-01-27'], ['2027-01-26', '2027-01-26'], ['2027-01-26', '2027-01-30']] as const) {
      const t = ca([row(CA_TDS_ROW, rcv, false, 'Seller')], day).t.label;
      const parts = stepParas(t, 'CA');
      expect(parts.length, day).toBeGreaterThanOrEqual(4);
      expect(parts.join(' ')).toBe(t);
      for (const p of parts) expect(words(p), p).toBeLessThanOrEqual(80);
      for (const s of t.split(/(?<=[.?]) (?=[A-Z])/)) expect(words(s), s).toBeLessThanOrEqual(40);
      for (const fact of ['1102.3(c)', '1102.13', 'written notice to the seller or the seller’s agent', 'Handed to you: 3 days', '5 days after the postmark', 'How weekends and holidays count is a legal question*', 'It hasn’t come']) expect(t, fact).toContain(fact);
    }
    expect(stepParas('Short step.', 'CA')).toEqual(['Short step.']);
    expect(stepParas(ca([row(CA_TDS_ROW, '2027-01-26', false, 'Seller')], '2027-01-27').t.label, 'NV')).toHaveLength(1);
  });
});

describe('items 4, 11, 12 (CC10-1, CL10-6, CL10-7, T10-4): Arizona’s moved day, A.R.S. 1-243(A), 1-301, 1-303', () => {
  it('a holiday or Sunday moves to the next business day, skipping Saturdays', () => {
    expect(stateNextDay('AZ', '2027-01-01')).toBe('2027-01-04');
    expect(stateNextDay('AZ', '2026-12-25')).toBe('2026-12-28');
    expect(stateNextDay('AZ', '2027-01-03')).toBe('2027-01-04');
    expect(stateNextDay('AZ', '2027-01-18')).toBe('2027-01-19');
    expect(stateNextDay('AZ', '2026-12-26')).toBe('');
    expect(stateEndNote('AZ', '2027-07-04', '2027-02-01')).toContain('lets something due on a holiday be done on the next business day (1-303), so the period may run to Jul 6, 2027');
  });
  it('Jan 1, 2027: the step leads with the action, gives the reason once, and names both days', () => {
    const r = az(came('2027-01-01'), '2027-01-02', '2027-03-30');
    expect(r.t.label).toMatch(/^Ask your agent or attorney today whether you can still cancel 7 Elm St over its affidavit of disclosure\*: to be safe, count that right as ended Jan 1, 2027; whether it runs to Jan 4, 2027 is a legal question\*\./);
    expect(r.t.label).toContain('Jan 1, 2027 (the 5th day after the day you recorded it came) was an Arizona legal holiday (A.R.S. 1-301). Arizona law leaves out a last day that is a holiday (1-243(A)) and lets something due on a holiday be done on the next business day (1-303), here Jan 4, 2027*.'); // (X1l, CC11-3)
    expect(r.t.label).not.toMatch(/, and Arizona law .*, and every Sunday/);
    expect(next(r)).toBe('Next: your right to cancel over the affidavit of disclosure ended Jan 1, 2027, to be safe*; it may run to Jan 4, 2027*: see Your next action.');
    expect(az(came('2027-01-01'), '2027-01-04', '2027-03-30').t.label).toContain('whether it runs to today (Jan 4, 2027) is a legal question*');
    const after = az(came('2027-01-01'), '2027-01-05', '2027-03-30');
    expect(after.t.label).toMatch(/^Your right to cancel over the affidavit of disclosure ended 4 days ago \(Jan 1, 2027; it may have run to Jan 4, 2027\*\)/);
    expect(next(after)).toBe('Next: your right to cancel over the affidavit of disclosure ended 4 days ago (Jan 1, 2027; it may have run to Jan 4, 2027*).');
  });
  it('a Sunday: “a Sunday, a holiday under Arizona law (A.R.S. 1-301)”; closed: rescind, for the attorney', () => {
    const r = az(came('2027-01-31'), '2027-02-01', '', 'closed');
    expect(r.t.label).toMatch(/^Ask your attorney today whether you can still rescind the purchase of 7 Elm St over its affidavit of disclosure\*/);
    expect(r.t.label).toContain('Jan 31, 2027 (the 5th day after the day you recorded it came) was a Sunday, a holiday under Arizona law (A.R.S. 1-301).');
  });
  it('court redemption wording cites 1-303 too', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-06-06', true), row('Payment deadline', '2026-06-06', true), row('Certificate of sale recorded', '2026-06-10', true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')], '2026-12-07');
    expect(r.t.label).toContain('so it may run to the next business day, Dec 7, 2026, today (A.R.S. 1-243(A), 1-301, 1-303;');
  });
});

describe('item 6 (CC10-4): closed “didn’t arrive” steps name the attorney', () => {
  it('California and Arizona', () => {
    const c = ca([row(CA_TDS_ROW, '2026-12-17', true, 'Seller'), row('Transfer Disclosure Statement didn’t arrive (ask your agent or attorney before closing, Civil Code 1102.3(c), 1102.13)*', '2027-01-27', false, 'Me')], '2027-02-03', '2027-01-30', 'closed');
    expect(c.t.tick?.label).toBe('I asked my attorney: mark it handled');
    expect(c.t.produces).toBe('your attorney’s answer, noted in its deal packet');
    const open = ca([row(CA_TDS_ROW, '2027-02-03', false, 'Seller')], '2027-02-04', '2027-01-30', 'closed');
    expect(open.t.record?.label).toBe('It hasn’t come: note it, then ask my attorney');
    expect(ca([row(CA_TDS_ROW, '2027-01-26', false, 'Seller')], '2027-01-27').t.record?.label).toBe('It hasn’t come: note it, then ask my agent');
  });
});

describe('items 8, 13, 14 (CL10-4, CL10-8, CL10-9): Key dates’ Next line and rows', () => {
  it('Arizona: the decide-by day dated; the other rows in date order, each dated', () => {
    const r = az(came('2027-02-01'), '2027-01-28', '2027-01-30', 'contract', [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2027-01-29', false, 'Me')]);
    expect(next(r)).toBe('Next: decide by Feb 1, 2027 (in 4 days) whether to cancel over the affidavit of disclosure: see Your next action. Also in Key dates: Earnest money due (tomorrow, Jan 29, 2027); Closing (in 2 days, Jan 30, 2027).');
    const late = az(came('2027-01-29'), '2027-01-25', '2027-01-29', 'contract', [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2027-01-20', false, 'Me')]);
    expect(next(late)).toBe('Next: decide by Jan 29, 2027 (in 4 days) whether to cancel over the affidavit of disclosure: see Your next action. Also in Key dates: Earnest money due (passed Jan 20, 2027); Closing (in 4 days, Jan 29, 2027).');
  });
  it('California: the decide-by days, day 0 through day 5, read the same way', () => {
    for (const [day, line] of [['2027-01-26', 'Next: decide on the Transfer Disclosure Statement by Jan 29, 2027 if it was handed to you, Jan 31, 2027 at the latest: see Your next action.'], ['2027-01-27', 'Next: decide on the Transfer Disclosure Statement by Jan 29, 2027 if it was handed to you, Jan 31, 2027 at the latest: see Your next action.'], ['2027-01-30', 'Next: decide on the Transfer Disclosure Statement by Jan 31, 2027 at the latest, if it was mailed or sent electronically: see Your next action.']] as const) {
      expect(next(ca([row(CA_TDS_ROW, '2027-01-26', false, 'Seller')], day, '2027-03-30')), day).toBe(line);
    }
  });
  it('a closed California deal after “It came today”: the TDS row agrees with the step', () => {
    const r = ca([row(CA_TDS_ROW, '2027-02-03', false, 'Seller')], '2027-02-04', '2027-01-30', 'closed');
    expect(kd(r)).toContain('Feb 3, 2027: Transfer Disclosure Statement (TDS) received (Seller) — open: ask your attorney now (by Feb 6, 2027 if it was handed to you, Feb 8, 2027 at the latest)');
    expect(kd(r)).not.toMatch(/TDS\) received \(Seller\) — passed/);
    expect(next(r)).toBe('Next: ask your attorney now (by Feb 6, 2027 if it was handed to you, Feb 8, 2027 at the latest) whether you can still cancel over the Transfer Disclosure Statement*: see Your next action.');
  });
});

describe('items 9, 10 (CL10-5, T10-2, T10-3): earnest money and the closing named once', () => {
  it('earnest money: once, with its own date', () => {
    const r = az(came('2027-02-01'), '2027-01-28', '2027-01-30', 'contract', [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2027-01-29', false, 'Me')]);
    expect(r.t.label.match(/[Ee]arnest money/g)).toHaveLength(1);
    expect(r.t.label).toContain('Earnest money due (tomorrow, Jan 29, 2027)');
  });
  it('the closing day: the closing once', () => {
    const r = az(came('2027-02-01'), '2027-01-30');
    expect(r.t.label.match(/Jan 30, 2027/g)).toHaveLength(1);
    expect(r.t.label).not.toContain('Also still open in Key dates: Closing');
  });
});

describe('item 16 (CL10-11): Texas trustee 7425(d)(1) line', () => {
  it('names the property tax loan foreclosure’s buy-back, and doesn’t read “passed” as final', () => {
    const s = (stage: Deal['stage'], day: string) => { const r = seed({ id: 's', state: 'TX', kind: 'trustee', stage }, [row('Sale day', '2026-12-18')], day); return fedSaleWords(r.d, r.now); };
    expect(s('researching', '2026-12-10')).toContain('or possibly longer* if this sale turns out to be a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period.'); // (X1l, CC11-2, CL11-7) // (X1m, CC12-2; CL12-5) // (X1n, CL13-1: the period itself is in Analyze's first point now) // (X1o, CL14-3: the reference back as its own sentence)
    expect(s('closed', '2027-05-01')).toContain('The 120 days have passed.'); // (X1l, CL11-7) // (X1n, CL13-1: whether that period has ended is asked in the first point)
    expect(txLoanBuyBack({ id: 's', state: 'TX' }, new Date('2027-05-01T18:00:00Z'))).toMatch(/whether it was one and, if it was, whether that period has ended\.$/); // (X1n, CL13-1)
  });
});

describe('item 17 (T10-5): the download names its own heading', () => {
  it('“see NEXT ACTION above” in the file; “see Your next action” on the page', () => {
    const r = az(came('2027-02-01'), '2027-01-28');
    expect(next(r)).toContain('see Your next action');
    const f = file(r);
    expect(f).toMatch(/^Next: decide by Feb 1, 2027 \(in 4 days\) whether to cancel over the affidavit of disclosure: see NEXT ACTION above\./m);
    expect(f.split('\n').filter((l) => /^\s*Next:/.test(l) && l.includes('see Your next action'))).toEqual([]);
  });
});
