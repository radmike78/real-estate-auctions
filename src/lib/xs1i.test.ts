import { describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import TaskActions from '../components/TaskActions';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_LAND_CAME_ROW, AZ_LAND_MISSING_ROW, AZ_LAND_ROW, AZ_RESCINDED_ROW, CA_TDS_MISSING_ROW, CA_TDS_ROW, EMPTY_PACKET, azCameOn, azCameOnDay, azCameOnRow, caTdsCameOn, dealPacketText, enteredDay, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { TX_NOTICE_ROW, TX_REQUEST_ROW, dealNextTask, fedSaleWords, stageTasks, taskHeadParts, type PlanTask } from './dealStage';
import dealPacketPageSource from '../components/DealPacketPage.tsx?raw';

// X1i: Arizona's 5-day right to cancel over the affidavit of disclosure (A.R.S. 33-422(A), (D)) leads Your next action while it
// runs, worded for the deal's stage (closing ahead, closing passed, closed), with "It came on" as the one way to give the day it
// came; Texas 209.011(m) "came earlier" only of an earlier day, the wait step's "After <date>, DeedOwl asks here", the typed
// end's Next line; California's TDS "hasn't come" parity and a note that opens again; the re-date settles as it's typed; Analyze
// on the Sale day itself.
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
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  const now = new Date(clock); const dd = loadDeals()[0]; const p = loadPacket(`analyzed:${d.id}`);
  return { d: dd, p, now, t: dealNextTask(dd, p, now) };
};
const kd = (r: ReturnType<typeof seed>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')?.lines ?? []).join('\n');
/** Presses the task's button with this label, as the packet and My plan do. */
const press = (task: PlanTask, dealId: string, label: string) => {
  const key = `analyzed:${dealId}`;
  const edit = (f: (p: PacketData) => PacketData) => savePacket(key, f(loadPacket(key)));
  const root = TaskActions({ task, dealId, edit, after: () => {} }) as ReactElement<{ children: ReactNode }>;
  const buttons = ([] as ReactNode[]).concat(root.props.children).filter((c): c is ReactElement<{ children: ReactNode; onClick: (e: unknown) => void }> => isValidElement(c));
  const b = buttons.find((x) => x.props.children === label);
  expect(b, `no “${label}” button`).toBeTruthy();
  b!.props.onClick({ currentTarget: {} });
};
const az = (tail: Row[], day: string, closing = '2027-03-30', stage: Deal['stage'] = 'contract') => seed({ id: 'a', state: 'AZ', kind: 'listing', stage }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), row('Inspection period ends', '2026-12-12', true), ...tail, ...(closing ? [row('Closing', closing, false, 'Escrow')] : [])], day);
const came = (by: string, noted = '2027-01-12') => [row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_MISSING_ROW, noted, true, 'Me'), row(AZ_LAND_CAME_ROW, by, false, 'Me')];
const DECIDE = /^Decide by (\w{3} \d+, \d{4}) whether to cancel 7 Elm St over its affidavit of disclosure \(A\.R\.S\. 33-422\(D\)\)\./;

describe('item 1 (CLX8-1, TX8-F1, TX8-F3): Arizona’s decision step leads while the 5 days run', () => {
  it('ahead of an overdue appraisal, an earlier loan approval and the closing step, on every surface', () => {
    for (const [extra, day] of [[row('Appraisal deadline', '2027-01-10', false, 'Lender'), '2027-01-12'], [row('Loan approval deadline', '2027-01-15', false, 'Lender'), '2027-01-13'], [row('Loan approval deadline', '2027-01-15', false, 'Lender'), '2027-01-17']] as const) {
      const r = az([...came('2027-01-17'), extra], day);
      expect(r.t.label, day).toMatch(DECIDE);
      expect(r.t.tick).toMatchObject({ label: 'Going ahead: mark it handled', row: AZ_LAND_CAME_ROW });
      expect(r.t.advance2).toEqual({ stage: 'passed', label: 'I cancelled: mark it passed' });
      expect(kd(r)).toMatch(/Next: decide by Jan 17, 2027 \((in \d days|tomorrow|today)\) whether to cancel over the affidavit of disclosure: see Your next action\./); // (X1k, CL10-4: the decide-by day, dated)
      expect(dealPacketText(r.d, r.p, r.now)).toContain('Decide by Jan 17, 2027 whether to cancel 7 Elm St');
      expect(taskHeadParts(r.t.label, '7 Elm St', 'AZ')[0]).toBe('Decide by Jan 17, 2027 whether to cancel 7 Elm St over its affidavit of disclosure (A.R.S. 33-422(D)).');
    }
  });
  it('cancel-by on or after closing: the decision leads before and on closing day, and says once that the right may still be open', () => {
    for (const day of ['2027-01-26', '2027-01-29', '2027-01-30']) {
      const r = az([row(AZ_LAND_ROW, '2027-01-23', true, 'The seller'), row(AZ_LAND_CAME_ROW, '2027-01-31', false, 'Me')], day, '2027-01-30');
      expect(r.t.label, day).toMatch(DECIDE);
      expect(r.t.label.match(/may still be open at closing/g)?.length, day).toBe(1);
      expect(r.t.label).not.toContain('runs until Jan 31, 2027, after closing');
      expect(r.t.label).toContain(day === '2027-01-30' ? 'Closing is today (Jan 30, 2027), before the Jan 31, 2027 deadline, so your right to cancel may still be open at closing: ask your agent or attorney now whether to move the closing or decide before it* (a seller the law covers must give it to you at least 7 days before the transfer, 33-422(A)).' : 'Closing is on Jan 30, 2027, before the Jan 31, 2027 deadline, so your right to cancel may still be open at closing:'); // (X1j, CLX9-5)
      expect(r.t.advance2?.label).toBe('I cancelled: mark it passed');
    }
    // (the closing ticked handled while the right runs: worded for a closed deal, no "mark the deal passed")
    const ticked = az([row(AZ_LAND_ROW, '2027-01-23', true, 'The seller'), row(AZ_LAND_CAME_ROW, '2027-01-31', false, 'Me'), row('Closing', '2027-01-30', true, 'Escrow')], '2027-01-30', '');
    expect(ticked.t.label).toMatch(/^Ask your attorney by Jan 31, 2027 whether you can still rescind the purchase of 7 Elm St over its affidavit of disclosure\*\. Now that its closing is marked handled, whether that right still applies, and how, is a question for your attorney\*\./); // (X1j, CLX9-3)
    expect(ticked.t.advance2).toBeUndefined();
  });
  it('a closing date that passed unmarked: the decision with “It closed” too, and the attorney for after closing', () => {
    const r = az(came('2027-02-07', '2027-02-02'), '2027-02-02', '2027-01-30');
    expect(r.t.label).toMatch(DECIDE);
    expect(r.t.label).toContain('Closing (Jan 30, 2027) has passed: if it closed, mark it closed; whether you can still rescind after closing, and how, is a question for your attorney*. If it hasn’t closed, cancel in writing, to be safe, and keep proof of the day you sent it: if you’re going ahead, mark this handled; if you cancelled in time, mark the deal passed.');
    expect(r.t.advance?.label).toBe('It closed: mark it closed');
    expect(r.t.advance2?.label).toBe('I cancelled: mark it passed');
  });
  it('Closed stage: no bare countdown, no “mark the deal passed”; “I rescinded” notes it and keeps every row', () => {
    const r = az(came('2027-02-01', '2027-01-27'), '2027-01-31', '', 'closed');
    expect(r.t.label).toBe('Ask your attorney by Feb 1, 2027 whether you can still rescind the purchase of 7 Elm St over its affidavit of disclosure*. Now that it’s marked closed, whether that right still applies, and how, is a question for your attorney*. The law gives you 5 days after it’s given to you to rescind (A.R.S. 33-422(D)): Key dates has that as Feb 1, 2027, the 5th day after the day you recorded it came (if it came on an earlier day, enter that day under “It came on” on that row in Key dates). How weekends and holidays count is a legal question*. If you’re going ahead, mark it handled; if you rescind, record it with “I rescinded” in its deal packet and follow your attorney’s advice.'); // (X1j, CLX9-3)
    expect(r.t.tick).toMatchObject({ label: 'Going ahead: mark it handled', row: AZ_LAND_CAME_ROW });
    expect(r.t.advance2).toBeUndefined();
    expect(r.t.record).toEqual({ label: 'I rescinded: note it, then ask my attorney', row: { when: '2027-01-31', what: AZ_RESCINDED_ROW, who: 'Me', resolved: true }, closes: AZ_LAND_CAME_ROW });
    const before = loadPacket('analyzed:a').dates.length;
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const after = loadPacket('analyzed:a').dates;
    expect(after.length).toBe(before + 1);
    expect(after.find((x) => x.what === AZ_LAND_CAME_ROW)).toMatchObject({ when: '2027-02-01', resolved: true });
    expect(after.find((x) => x.what === AZ_RESCINDED_ROW)).toMatchObject({ when: '2027-01-31', resolved: true, who: 'Me' });
    expect(loadDeals()[0].stage).toBe('closed');
    // (ended, on a closed deal)
    const e = az(came('2027-02-01', '2027-01-27'), '2027-02-03', '', 'closed');
    expect(e.t.label).toBe('Your right to rescind the purchase of 7 Elm St over its affidavit of disclosure ended 2 days ago (Feb 1, 2027). If you rescinded in time (A.R.S. 33-422(D)), whether that holds now that it’s marked closed, and what comes next, is a question for your attorney*: record it with “I rescinded” in its deal packet. If you didn’t, mark it handled.'); // (X1j, CLX9-3, CLX9-4)
    expect(e.t.advance2).toBeUndefined();
    expect(e.t.tick?.label).toBe('I didn’t rescind: mark it handled'); // (X1j, CLX9-4)
    expect(e.t.record?.label).toBe('I rescinded: note it, then ask my attorney');
  });
});

describe('item 3 (CX8-F2, CLX8-2): one way to give the day it came, with no counting', () => {
  it('"It came on": the cancel-by day worked out, the note settled that day, the due row keeps its due day', () => {
    const p = { ...EMPTY_PACKET, dates: [row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_MISSING_ROW, '2027-03-27', false, 'Me')] };
    expect(azCameOnRow(p, p.dates[0])).toBe(true);
    const q = azCameOn(p, '2027-01-08');
    expect(q.dates).toEqual([row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_MISSING_ROW, '2027-01-08', true, 'Me'), { when: '2027-01-13', what: AZ_LAND_CAME_ROW, who: 'Me' }]);
    expect(azCameOnDay(q)).toBe('2027-01-08');
    expect(azCameOnRow(q, q.dates[0])).toBe(false);
    expect(azCameOnRow(q, q.dates[2])).toBe(true);
    // (corrected again: the same rows, moved; on time, the open due row is handled with its own date)
    expect(azCameOn(q, '2027-01-06').dates.filter((x) => x.what === AZ_LAND_CAME_ROW)).toEqual([{ when: '2027-01-11', what: AZ_LAND_CAME_ROW, who: 'Me' }]);
    const onTime = azCameOn({ ...EMPTY_PACKET, dates: [row(AZ_LAND_ROW, '2026-12-12', false, 'The seller')] }, '2026-12-10');
    expect(onTime.dates).toEqual([row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), { when: '2026-12-15', what: AZ_LAND_CAME_ROW, who: 'Me' }]);
  });
  it('every step names the same method', () => {
    const pre = az([row(AZ_LAND_ROW, '2026-12-12', false, 'The seller')], '2026-12-08');
    expect(pre.t.label).toBe('In 4 days: Affidavit of disclosure due (if buying unsubdivided land outside city or town limits) for 7 Elm St (who: The seller). If it came today, press “It came today” for your deadline to cancel, the 5th day after it came (A.R.S. 33-422(D)); if it came on an earlier day, enter that day under “It came on” on its row in Key dates.');
    const due = az([row(AZ_LAND_ROW, '2026-12-12', false, 'The seller')], '2026-12-18');
    expect(due.t.label).toContain('If it came, you can cancel within 5 days after it was given to you (A.R.S. 33-422(D)): if it came today, press “It came today”; if it came on an earlier day, enter that day under “It came on” on its row in Key dates. Either way, DeedOwl adds that deadline.');
    const dec = az(came('2027-01-17'), '2027-01-12');
    expect(dec.t.label).toContain('(if it came on an earlier day, enter that day under “It came on” on that row in Key dates)');
    for (const t of [pre.t.label, due.t.label, dec.t.label]) expect(t).not.toMatch(/5th day after that day/);
    expect(dealPacketPageSource).toContain('When it comes, enter the day it came under “It came on” below');
    expect(kd(az(came('2027-01-17'), '2027-01-12'))).toContain('Dec 12, 2026: Affidavit of disclosure due (if buying unsubdivided land outside city or town limits) (The seller) — it came on Jan 12, 2027 (see “Affidavit of disclosure: cancel by (5 days after it came, A.R.S. 33-422(D))”)');
  });
});

describe('item 7 (TX8-F5): the day typed settles the note, blur or no blur', () => {
  it('a day typed in full, today or earlier: never a year half typed, never a day still to come', () => {
    for (const v of ['0002-01-08', '0020-01-08', '0202-01-08', '2027-01-11', '', '2027-02-30']) expect(enteredDay(v, '2027-01-10'), v).toBe(false);
    for (const v of ['2027-01-10', '2027-01-08', '2026-06-01']) expect(enteredDay(v, '2027-01-10'), v).toBe(true);
  });
  it('California: the note settled that day, the TDS row re-dated and unticked; the page settles on change and on a retyped day', () => {
    const p = { ...EMPTY_PACKET, dates: [row(CA_TDS_ROW, '2026-12-17', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-27', false, 'Me')] };
    expect(caTdsCameOn(p, '2027-01-08').dates).toEqual([{ ...row(CA_TDS_ROW, '2027-01-08', false, 'Seller'), resolved: false }, row(CA_TDS_MISSING_ROW, '2027-01-08', true, 'Me')]);
    expect(dealPacketPageSource).toContain('const sn = settleSnap.current && settleSnap.current.i === i ? settleSnap.current.p : null; if (sn) { update({ dates: settleRedated(sn, i, v) }, !laterRow(x)); return; }');
    expect(dealPacketPageSource).toContain('if (typed && settleNoteOpen(p, x) && enteredDay(x.when, dayOf(deal, new Date()))) { update({ dates: settleRedated(p, i, x.when) }); return; }');
  });
});

describe('item 6 (CLX8-5, TX8-F4): California’s TDS “hasn’t come”, as Arizona', () => {
  const ca = (dates: Row[], day: string) => seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), ...dates, row('Closing', '2027-01-30', false, 'Escrow')], day);
  it('from the day it’s pressed, the leading step says so and offers “It came today”, which settles the note and unticks the row', () => {
    const r = ca([row(CA_TDS_ROW, '2026-12-17', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-27', false, 'Me')], '2027-01-10');
    expect(r.t.label).toBe('Confirm 7 Elm St’s calendar for this stage. The Transfer Disclosure Statement hasn’t come yet: when it does, press “It came today” (or, if it came on an earlier day, enter that day on its “Transfer Disclosure Statement (TDS) received” row in Key dates) for your deadline to cancel (Civil Code 1102.3(c)).');
    expect(r.t.redate).toEqual({ label: 'It came today: record it', row: CA_TDS_ROW, when: '2027-01-10', closes: CA_TDS_MISSING_ROW });
    press(r.t, 'c', 'It came today: record it');
    const after = loadPacket('analyzed:c').dates;
    expect(after.find((x) => x.what === CA_TDS_ROW)).toMatchObject({ when: '2027-01-10' }); expect(after.find((x) => x.what === CA_TDS_ROW)?.resolved).toBeFalsy();
    expect(after.find((x) => x.what === CA_TDS_MISSING_ROW)).toMatchObject({ when: '2027-01-10', resolved: true });
    expect(dealNextTask(loadDeals()[0], loadPacket('analyzed:c'), r.now).label).toMatch(/^Decide whether to cancel 7 Elm St over its Transfer Disclosure Statement by Jan 13, 2027/);
  });
  it('“It hasn’t come” after a re-date settled the note opens it again; the row is never ticked silently', () => {
    const r = ca([row(CA_TDS_ROW, '2027-01-08', false, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-08', true, 'Me')], '2027-01-10');
    expect(r.t.record).toMatchObject({ label: 'It hasn’t come: note it, then ask my agent', reopen: true });
    press(r.t, 'c', 'It hasn’t come: note it, then ask my agent');
    const after = loadPacket('analyzed:c').dates;
    expect(after.find((x) => x.what === CA_TDS_MISSING_ROW)).toMatchObject({ when: '2027-01-27' }); expect(after.find((x) => x.what === CA_TDS_MISSING_ROW)?.resolved).toBeFalsy(); expect(after.find((x) => x.what === CA_TDS_ROW)).toMatchObject({ when: '2027-01-08', resolved: true });
    expect(after.filter((x) => x.what === CA_TDS_MISSING_ROW).length).toBe(1);
    const p = loadPacket('analyzed:c'); const t = dealNextTask(loadDeals()[0], p, r.now);
    expect(t.label).toContain('The Transfer Disclosure Statement hasn’t come yet');
    expect(kd({ ...r, p })).toContain('Transfer Disclosure Statement (TDS) received (Seller) — not received');
  });
});

describe('items 2, 4, 5: Texas', () => {
  const base = [row('Sale day', '2026-03-01', true), row('Payment deadline', '2026-03-01', true), row('Deed or certificate recorded', '2026-03-05', true)];
  const road = (id: string) => ({ 'deedowl.roadmap.deals.v1': { [`analyzed:${id}`]: { done: ['first-week', 'a-before-remodel'], status: {} } } });
  const hoa = (tail: Row[], day: string) => seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, [...base, row('Redemption period ends'), ...tail], day, road('h'));
  it('CX8-F1: “came earlier” only of a 10th day before the period’s last day', () => {
    const tie = hoa([row(TX_REQUEST_ROW, '2026-09-27', true, 'The owner or a lienholder'), row(TX_NOTICE_ROW, '2026-09-17', true, 'Me')], '2026-09-30');
    expect(tie.t.label).toMatch(/^Ask your title company whether anyone redeemed 7 Elm St: its redemption period under Property Code 209\.011\(m\) ended Sep 28, 2026, to be safe\*; its last day was Sep 27, 2026, the 10th day after the written notice of the amounts to pay was given on Sep 17, 2026\*\./);
    const next = hoa([row(TX_REQUEST_ROW, '2026-09-27', true, 'The owner or a lienholder'), row(TX_NOTICE_ROW, '2026-09-18', true, 'Me')], '2026-09-30');
    expect(next.t.label).toMatch(/^Ask your title company whether anyone redeemed 7 Elm St: its redemption period under Property Code 209\.011\(m\) ended Sep 28, 2026, the 10th day after the written notice of the amounts to pay was given on Sep 18, 2026\*\./);
    for (const x of [tie, next]) { expect(x.t.label).not.toContain('came earlier'); expect(x.t.tick).toMatchObject({ when: '2026-09-28' }); }
    const early = hoa([row(TX_REQUEST_ROW, '2026-09-27', true, 'The owner or a lienholder'), row(TX_NOTICE_ROW, '2026-09-16', true, 'Me')], '2026-09-30');
    expect(early.t.label).toContain('came earlier, Sep 26, 2026');
  });
  it('CLX8-3: the wait step names the day and says “here”', () => {
    const h = hoa([], '2026-09-20');
    const w = stageTasks(h.d, 'closed', h.p, h.now).find((x) => x.key === 'redemption-wait')!;
    expect(w.produces).toContain('After Sep 28, 2026, DeedOwl asks in its deal packet first whether a written request to redeem was sent, then whether anyone redeemed.'); // (X1j, CLX9-3)
    expect(w.produces).not.toMatch(/Your next action|Once it has passed/);
  });
  it('CLX8-4, TX8-F2: the typed end’s Next line points to Your next action only while the wait step is there, and never has a blank date', () => {
    const fsb = { 'fsf.bid.analyzed-x.v1': { minimumBid: 200000, exitValue: 300000, redemptionMonths: 6, redemptionRatePct: 25, redemptionFlat: 1 }, 'fsf.bid.analyzed-x.v1.typed.v1': ['minimumBid', 'exitValue', 'repairs', 'rulePick_TX_taxSale_txTaxOther'] };
    const dates = [row('Sale day', '2026-06-20', true), row('Payment deadline', '2026-06-20', true), row('Deed or certificate recorded', '2026-06-27', true), row('Redemption period ends', '2026-12-24')];
    const behind = seed({ id: 'x', state: 'TX', kind: 'taxSale', stage: 'closed', plan: 'flip' }, dates, '2026-12-20', fsb);
    expect(behind.t.label).toMatch(/^Your first week with 7 Elm St/);
    expect(kd(behind)).toContain('Next: the redemption period may still run to Dec 28, 2026*.');
    expect(kd(behind)).not.toContain('see Your next action');
    const lead = seed({ id: 'x', state: 'TX', kind: 'taxSale', stage: 'closed', plan: 'flip' }, dates, '2026-12-20', { ...fsb, 'deedowl.roadmap.deals.v1': { 'analyzed:x': { done: ['first-week', 'a-before-remodel'], status: {} } } });
    expect(kd(lead)).toContain('Next: the redemption period may still run to Dec 28, 2026*: see Your next action.');
    const blank = seed({ id: 'u', state: 'TX', kind: 'taxSale', stage: 'closed' }, [row('Sale day', '2024-12-03', true), row('Payment deadline', '2024-12-03', true), row('Deed or certificate recorded'), row('Redemption period ends', '2026-12-20')], '2026-12-22', road('u'));
    expect(kd(blank)).not.toMatch(/ended :|ended: see/);
    expect(kd(blank)).toContain('Next: the date 7 Elm St’s deed was recorded, so the redemption period’s end can be worked out: see Your next action.');
    expect(kd(blank)).toContain('Dec 20, 2026: Redemption period ends — enter the date 7 Elm St’s deed was recorded first: see Your next action');
  });
});

describe('item 8: Analyze 7425(d) on the Sale day itself', () => {
  it('“if the sale goes ahead” on the Sale day until the deal is marked won', () => {
    const r = (stage: Deal['stage']) => seed({ id: 's', state: 'AZ', kind: 'trustee', stage }, [], '2027-01-15', { 'deedowl.packets.v1': JSON.stringify({ 'analyzed:s': { ...EMPTY_PACKET, dates: [row('Sale day', '2027-01-15')] } }) });
    const pre = r('researching'); savePacket('analyzed:s', { ...EMPTY_PACKET, dates: [row('Sale day', '2027-01-15')] });
    expect(fedSaleWords(pre.d, pre.now)).toBe(' If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale (until May 15, 2027 if the sale goes ahead today, Jan 15, 2027; 26 U.S.C. 7425(d)).'); // (X1j, CLX9-7)
    const won = r('contract'); savePacket('analyzed:s', { ...EMPTY_PACKET, dates: [row('Sale day', '2027-01-15')] });
    expect(fedSaleWords(won.d, won.now)).toBe(' If the sale wiped out a junior federal tax lien, the United States can still redeem until May 15, 2027 (120 days after the sale, 26 U.S.C. 7425(d)).');
  });
});
