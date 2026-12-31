import { describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import TaskActions from '../components/TaskActions';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_LAND_CAME_ROW, AZ_LAND_MISSING_ROW, AZ_LAND_ROW, CA_TDS_CANCELLED_ROW, CA_TDS_MISSING_ROW, CA_TDS_ROW, EMPTY_PACKET, dealPacketText, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, fedSaleWords, taskHeadParts, type PlanTask } from './dealStage';
import calculatorSource from '../components/CalculatorPage.tsx?raw';

// X1j: Arizona's and California's decision steps keep the closing week in view (CLX9-1, TX9-F1); California's TDS decision
// leads while its 1102.3(c) right runs, on every surface (TX9-F1); an Arizona cancel-by day on a Sunday or holiday (A.R.S.
// 1-243(A), 1-301; CX9-F1); 26 U.S.C. 7425(d)(1) on the Texas trustee line (CX9-F2); closed deals (TX9-F2); the on-time
// "it came on" (TX9-F3); after "I rescinded" (CLX9-2); shorter headings and "in its deal packet" (CLX9-3); "rescind" (CLX9-4);
// the near-closing body (CLX9-5); the TDS row named (CLX9-6); Analyze on the Sale day (CLX9-7).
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
const words = (s: string) => s.trim().split(/\s+/).length;
const azBase = [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), row('Inspection period ends', '2026-12-12', true)];
const az = (tail: Row[], day: string, closing = '2027-01-30', stage: Deal['stage'] = 'contract') => seed({ id: 'a', state: 'AZ', kind: 'listing', stage }, [...azBase, ...tail, ...(closing ? [row('Closing', closing, false, 'Escrow')] : [])], day);
const ca = (tail: Row[], day: string, closing = '2027-01-30', stage: Deal['stage'] = 'contract') => seed({ id: 'c', state: 'CA', kind: 'listing', stage }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), ...tail, ...(closing ? [row('Closing', closing, stage !== 'contract', 'Escrow')] : [])], day);
const came = (by: string) => [row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_CAME_ROW, by, false, 'Me')];

describe('item 1 (CLX9-1): Arizona’s decision in the closing week keeps the closing week’s steps', () => {
  it('the decision leads with “Also before closing …” and that step’s own button, one step after another; the Next line names Closing', () => {
    let r = az(came('2027-02-01'), '2027-01-28');
    expect(r.t.label).toMatch(/^Decide by Feb 1, 2027 whether to cancel 7 Elm St/);
    expect(r.t.label).toContain(' Also before closing: review the title commitment for 7 Elm St.'); // (X1k, T10-3: the closing already named with its date above)
    expect(r.t.recordEnd?.label).toBe('Title commitment reviewed: mark it done'); // (X1k, CL10-2: named, after the decision's answers)
    expect(r.t.record).toBeUndefined();
    expect(r.t.tick?.label).toBe('Going ahead: mark it handled');
    expect(r.t.advance2?.label).toBe('I cancelled: mark it passed');
    expect(next(r)).toBe('Next: decide by Feb 1, 2027 (in 4 days) whether to cancel over the affidavit of disclosure: see Your next action. Also in Key dates: Closing (in 2 days, Jan 30, 2027).'); // (X1k, CL10-4)
    expect(dealPacketText(r.d, r.p, r.now)).toContain('Also before closing: review the title commitment for 7 Elm St.');
    press(r.t, 'a', 'Title commitment reviewed: mark it done'); // (X1k, CL10-2)
    r = again('a', '2027-01-28T19:00:00Z');
    expect(r.t.label).toContain(' Also before closing: have insurance in place for 7 Elm St.');
    expect(r.t.recordEnd?.label).toBe('Insurance in place: mark it done'); // (X1k, CL10-2)
    press(r.t, 'a', 'Insurance in place: mark it done');
    r = again('a', '2027-01-28T19:00:00Z');
    expect(r.t.label).toContain(' Also before closing: do the final walkthrough of 7 Elm St.');
    press(r.t, 'a', 'Walkthrough done: mark it done'); // (X1k, CL10-2)
    r = again('a', '2027-01-28T19:00:00Z');
    expect(r.t.label).toMatch(/^Decide by Feb 1, 2027/);
    expect(r.t.label).not.toContain('Also before closing');
    // (closing named in the decision's own words already: nothing added; on the closing day, "It closed" too)
    const day = again('a', '2027-01-30T19:00:00Z');
    expect(day.t.advanceEnd?.label).toBe('It closed: mark it closed'); // (X1k, CL10-2: after the decision's answers)
  });
  it('the earnest money not marked: its own answer marks the row, its date kept', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'listing', stage: 'contract' }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', false, 'Me'), ...came('2027-02-01'), row('Closing', '2027-01-30', false, 'Escrow')], '2027-01-28');
    expect(r.t.label).toMatch(/^Decide by Feb 1, 2027/);
    expect(r.t.label).toContain('Also still open in Key dates: Earnest money due (passed Dec 4, 2026).'); // (X1k, CL10-5, T10-2: named once, with its date)
    expect(r.t.label).not.toContain('send the earnest money');
    press(r.t, 'a', 'Earnest money sent: mark it done');
    expect(loadPacket('analyzed:a').dates.find((x) => x.what === 'Earnest money due')).toMatchObject({ when: '2026-12-04', resolved: true });
  });
  it('a closing more than a week away: unchanged', () => {
    const r = az(came('2027-02-01'), '2027-01-28', '2027-02-20');
    expect(r.t.label).not.toContain('Also before closing');
    expect(next(r)).not.toContain('Also coming');
  });
});

describe('item 2 (TX9-F1): California’s TDS decision leads while 1102.3(c) runs', () => {
  const tail = [row('Appraisal deadline', '2027-01-10', false, 'Lender'), row(CA_TDS_ROW, '2026-12-17', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-27', false, 'Me')];
  it('“It came today” on the appraisal step: the decision leads from that day through the 5th day, on every surface', () => {
    let r = ca(tail, '2027-01-12');
    expect(r.t.label).toMatch(/^The appraisal deadline for 7 Elm St ended/);
    expect(r.t.redate?.label).toBe('It came today: record it');
    press(r.t, 'c', 'It came today: record it');
    for (const [day, head] of [['2027-01-12', /^Decide whether to cancel 7 Elm St over its Transfer Disclosure Statement by Jan 15, 2027 if handed to you/], ['2027-01-14', /^Decide whether to cancel 7 Elm St over its Transfer Disclosure Statement by Jan 15, 2027 if handed to you/], ['2027-01-16', /^Decide by Jan 17, 2027 at the latest whether to cancel 7 Elm St over its Transfer Disclosure Statement/]] as const) {
      r = again('c', `${day}T19:00:00Z`);
      expect(r.t.label, day).toMatch(head);
      expect(r.t.tick?.label).toBe('Going ahead: mark it handled');
      expect(r.t.advance2?.label).toBe('I cancelled in writing: mark it passed');
      expect(r.t.label).toContain('Also still open in Key dates: Appraisal deadline (passed Jan 10, 2027).');
      expect(next(r)).toMatch(/^Next: decide on the Transfer Disclosure Statement by Jan (15, 2027 if it was handed to you, Jan 17, 2027 at the latest|17, 2027 at the latest, if it was mailed or sent electronically): see Your next action\./); // (X1k, CL10-9)
      expect(next(r)).not.toContain('(passed Jan 12, 2027)');
      expect(dealPacketText(r.d, r.p, r.now)).toMatch(/NEXT ACTION: Decide (whether|by Jan 17)/);
      expect(taskHeadParts(r.t.label, '7 Elm St', 'CA')[0]).toMatch(/^Decide/);
    }
    // (after the 5th day: the appraisal leads again)
    r = again('c', '2027-01-18T19:00:00Z');
    expect(r.t.label).toMatch(/^The appraisal deadline for 7 Elm St ended/);
  });
  it('the closing week too: “Also before closing …” with its button', () => {
    const r = ca([row(CA_TDS_ROW, '2027-01-26', false, 'Seller')], '2027-01-27');
    expect(r.t.label).toMatch(/^Decide whether to cancel 7 Elm St over its Transfer Disclosure Statement by Jan 29, 2027/);
    expect(r.t.label).toContain('Also before closing: review the title commitment for 7 Elm St.'); // (X1k, T10-3)
    expect(r.t.recordEnd?.label).toBe('Title commitment reviewed: mark it done'); // (X1k, CL10-2)
    expect(next(r)).toContain('Also in Key dates: Closing (in 3 days, Jan 30, 2027).'); // (X1k, CL10-4)
  });
});

describe('item 3 (CX9-F1): an Arizona cancel-by day on a Sunday or an Arizona holiday', () => {
  it('the day after, through the day it may run to: “ended <day>, to be safe*; whether it runs to … is a legal question*”', () => {
    // (Jan 18, 2027: Martin Luther King, Jr./Civil Rights Day, A.R.S. 1-301(A)(3); Jan 31, 2027: a Sunday, 1-301(A)(1).)
    const mlk = az(came('2027-01-18'), '2027-01-19', '2027-03-30');
    expect(mlk.t.label).toBe('Ask your agent or attorney today whether you can still cancel 7 Elm St over its affidavit of disclosure*: to be safe, count that right as ended Jan 18, 2027; whether it runs to today (Jan 19, 2027) is a legal question*. Jan 18, 2027 (the 5th day after the day you recorded it came) was an Arizona legal holiday (A.R.S. 1-301). Arizona law leaves out a last day that is a holiday (1-243(A)) and lets something due on a holiday be done on the next business day (1-303), here Jan 19, 2027*. If they say you still can and you want to cancel, cancel in writing and keep proof of the day you sent it. If you’re going ahead, mark it handled; if you cancelled, mark the deal passed.'); // (X1k, CC10-1, CL10-6, CL10-7) // (X1l, CC11-3: the moved day asterisked)
    expect(mlk.t.label).not.toMatch(/ended 1 day ago|If you didn’t, mark it handled/);
    expect(mlk.t.tick?.label).toBe('Going ahead: mark it handled');
    expect(next(mlk)).toBe('Next: your right to cancel over the affidavit of disclosure ended Jan 18, 2027, to be safe*; it may run to today (Jan 19, 2027)*: see Your next action.');
    const sun = az(came('2027-01-31'), '2027-02-01', '2027-03-30');
    expect(sun.t.label).toContain('count that right as ended Jan 31, 2027; whether it runs to today (Feb 1, 2027) is a legal question*. Jan 31, 2027 (the 5th day after the day you recorded it came) was a Sunday, a holiday under Arizona law (A.R.S. 1-301).'); // (X1k)
    // (the day after that: ended, as before; a Saturday doesn't move, 1-301 lists Sundays only)
    expect(az(came('2027-01-18'), '2027-01-20', '2027-03-30').t.label).toMatch(/^Your right to cancel over the affidavit of disclosure ended 2 days ago \(Jan 18, 2027; it may have run to Jan 19, 2027\*\)/); // (X1k, T10-4: both days named)
    expect(az(came('2027-01-30'), '2027-01-31', '2027-03-30').t.label).toMatch(/^Your right to cancel over the affidavit of disclosure ended 1 day ago/);
  });
  it('on a closed deal the same, in the statute’s word', () => {
    const r = az(came('2027-01-18'), '2027-01-19', '', 'closed');
    expect(r.t.label).toMatch(/^Ask your attorney today whether you can still rescind the purchase of 7 Elm St over its affidavit of disclosure\*: to be safe, count that right as ended Jan 18, 2027; whether it runs to today \(Jan 19, 2027\) is a legal question\*\./); // (X1k, CL10-7)
    expect(r.t.label).toContain('Now that it’s marked closed, how you would rescind is a question for your attorney too* (A.R.S. 33-422(D)).'); // (X1k)
    expect(r.t.record?.label).toBe('I rescinded: note it, then ask my attorney');
    expect(r.t.advance2).toBeUndefined();
    expect(next(r)).toBe('Next: your right to rescind over the affidavit of disclosure ended Jan 18, 2027, to be safe*; it may run to today (Jan 19, 2027)*: see Your next action.');
  });
});

describe('items 4, 12 (CX9-F2, CLX9-7): Analyze’s 7425(d) line', () => {
  const sale = (state: Deal['state'], kind: Deal['kind'], stage: Deal['stage'], day: string) => { const r = seed({ id: 's', state, kind, stage }, [row('Sale day', '2026-12-18')], day); return fedSaleWords(r.d, r.now); };
  it('the Texas trustee line, which names a property tax loan foreclosure’s buy-back: “or longer” (26 U.S.C. 7425(d)(1))', () => {
    expect(sale('TX', 'trustee', 'researching', '2026-12-10')).toBe(' If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale (until Apr 17, 2027 if the sale goes ahead on Dec 18, 2026), or possibly longer* if this sale turns out to be a property tax loan foreclosure. That kind of foreclosure has its own redemption period: 180 days after the purchaser’s deed is filed, or 2 years for a residence homestead, land designated for agricultural use or a mineral interest (Tax Code 32.06(k), (k-1); 26 U.S.C. 7425(d)(1)). Ask the trustee or your attorney whether this sale is one.'); // (X1k, CL10-11, T10-4) // (X1l, CC11-2, CL11-7) // (X1m, CC12-2: the statute's words; CL12-5: the longer case its own sentence, and who can tell)
    expect(sale('TX', 'trustee', 'contract', '2026-12-20')).toBe(' If the sale wiped out a junior federal tax lien, the United States can still redeem until Apr 17, 2027 (120 days after the sale), or possibly longer* if this sale was a property tax loan foreclosure. That kind of foreclosure has its own redemption period: 180 days after the purchaser’s deed is filed, or 2 years for a residence homestead, land designated for agricultural use or a mineral interest (Tax Code 32.06(k), (k-1); 26 U.S.C. 7425(d)(1)). Your title company or your attorney can tell you whether it was one.'); // (X1l, CC11-2, CL11-7) // (X1m, CC12-2: the statute's words; CL12-5: the longer case its own sentence, and who can tell)
    expect(sale('TX', 'trustee', 'closed', '2027-05-01')).toBe(' If the sale wiped out a junior federal tax lien, the United States could redeem until Apr 17, 2027 (120 days after the sale), or possibly longer* if this sale was a property tax loan foreclosure. That kind of foreclosure has its own redemption period: 180 days after the purchaser’s deed is filed, or 2 years for a residence homestead, land designated for agricultural use or a mineral interest (Tax Code 32.06(k), (k-1); 26 U.S.C. 7425(d)(1)). The 120 days have passed; if it was a property tax loan foreclosure, ask your title company whether that period has ended too.'); // (X1l, CC11-2, CL11-7) // (X1m, CC12-2: the statute's words; CL12-5: the longer case its own sentence, and who can tell)
    expect(calculatorSource).toContain('the United States can still redeem for 120 days after the sale, or possibly longer* if this sale was a property tax loan foreclosure. That kind of foreclosure has its own redemption period: 180 days after the purchaser’s deed is filed, or 2 years for a residence homestead, land designated for agricultural use or a mineral interest (Tax Code 32.06(k), (k-1); 26 U.S.C. 7425(d)(1)). Your title company or your attorney can tell you whether it was one.'); // (X1k, CL10-11) // (X1l, CC11-2, CL11-7) // (X1m, CC12-2: the statute's words; CL12-5: the longer case its own sentence, and who can tell)
    // (Nevada, Arizona, Utah, California: their lines name no longer owner period, so unchanged)
    for (const st of ['NV', 'AZ', 'UT', 'CA'] as Deal['state'][]) expect(sale(st, 'trustee', 'contract', '2026-12-20'), st).toBe(' If the sale wiped out a junior federal tax lien, the United States can still redeem until Apr 17, 2027 (120 days after the sale, 26 U.S.C. 7425(d)).');
  });
  it('on the Sale day itself: “if the sale goes ahead today”', () => {
    for (const st of ['NV', 'AZ', 'UT', 'CA'] as Deal['state'][]) expect(sale(st, 'trustee', 'researching', '2026-12-18'), st).toBe(' If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale (until Apr 17, 2027 if the sale goes ahead today, Dec 18, 2026; 26 U.S.C. 7425(d)).');
    expect(sale('TX', 'trustee', 'offer', '2026-12-18')).toContain('(until Apr 17, 2027 if the sale goes ahead today, Dec 18, 2026), or possibly longer*'); // (X1l, CC11-2, CL11-7)
  });
});

describe('item 5 (TX9-F2): the “didn’t arrive” note on a closed deal', () => {
  it('Arizona: worded for the closed deal; “It came today” then shows the decision', () => {
    const r = az([row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_MISSING_ROW, '2027-01-20', false, 'Me')], '2027-01-25', '', 'closed');
    expect(r.t.label).toMatch(/^7 Elm St’s affidavit of disclosure hasn’t come, and it’s marked closed: ask your attorney what that means for your right to rescind\*\./);
    expect(r.t.label).not.toContain('before closing');
    press(r.t, 'a', 'It came today: record it');
    expect(again('a', '2027-01-25T19:00:00Z').t.label).toMatch(/^Ask your attorney by Jan 30, 2027 whether you can still rescind the purchase of 7 Elm St/);
  });
  it('California: the same; “It came today” shows the deadline, with “I cancelled” noted, not “mark it passed”', () => {
    const r = ca([row(CA_TDS_ROW, '2026-12-17', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-27', false, 'Me')], '2027-02-03', '2027-01-30', 'closed');
    expect(r.t.label).toMatch(/^7 Elm St’s Transfer Disclosure Statement hasn’t come, and it’s marked closed: ask your attorney what that means for you\*\./);
    expect(r.t.label).not.toContain('before closing');
    press(r.t, 'c', 'It came today: record it');
    const t = again('c', '2027-02-05T19:00:00Z').t;
    expect(t.label).toMatch(/^Ask your attorney now \(by Feb 6, 2027 if it was handed to you, Feb 8, 2027 at the latest\) whether you can still cancel the purchase of 7 Elm St over its Transfer Disclosure Statement\*\. Now that it’s marked closed/); // (X1k, CC10-3)
    expect(t.label).toContain('Handed to you: 3 days, until Feb 6, 2027.'); // (X1k, CC10-3)
    expect(t.advance2).toBeUndefined();
    expect(t.record2?.label).toBe('I cancelled: note it, then ask my attorney');
    press(t, 'c', 'I cancelled: note it, then ask my attorney');
    const after = loadPacket('analyzed:c').dates;
    expect(after.find((x) => x.what === CA_TDS_CANCELLED_ROW)).toMatchObject({ when: '2027-02-05', resolved: true });
    expect(after.find((x) => x.what === CA_TDS_ROW)).toMatchObject({ resolved: true });
    expect(loadDeals()[0].stage).toBe('closed');
  });
});

describe('item 6 (TX9-F3): Arizona’s on-time path names the day it came', () => {
  it('“— it came on <day>” on the due row, as on the note path', () => {
    const r = az([row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_CAME_ROW, '2026-12-15', false, 'Me')], '2026-12-13', '2027-03-30');
    expect(kd(r)).toContain('Dec 12, 2026: Affidavit of disclosure due (if buying unsubdivided land outside city or town limits) (The seller) — it came on Dec 10, 2026 (see “Affidavit of disclosure: cancel by (5 days after it came, A.R.S. 33-422(D))”)');
    expect(kd(r)).not.toMatch(/\(The seller\) — handled/);
  });
});

describe('item 7 (CLX9-2): after “I rescinded”, the next step points to it', () => {
  it('the first-week step names the rescinded row and the attorney', () => {
    const r = az([row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_CAME_ROW, '2027-02-01', false, 'Me')], '2027-01-31', '', 'closed');
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const t = again('a', '2027-01-31T19:00:00Z').t;
    // (X1k, T10-1: replaced by a dedicated attorney follow-up step; see xs1k.test.ts)
    expect(t.label).toMatch(/^You noted that you rescinded the purchase of 7 Elm St over its affidavit of disclosure on Jan 31, 2027: ask your attorney what comes next\./); // (X1l, CC11-4: plain advice, no asterisk)
    expect(taskHeadParts(t.label, '7 Elm St', 'AZ')[0]).toBe('You noted that you rescinded the purchase of 7 Elm St over its affidavit of disclosure on Jan 31, 2027: ask your attorney what comes next.'); // (X1l, CC11-4)
  });
});

describe('items 8, 9, 10 (CLX9-3, CLX9-4, CLX9-5): headings, words, the near-closing body', () => {
  it('closed-deal headings are short; “note it here” is named; one word for the right', () => {
    const open = az(came('2027-02-01'), '2027-01-31', '', 'closed');
    const h = taskHeadParts(open.t.label, '7 Elm St', 'AZ')[0];
    expect(h).toBe('Ask your attorney by Feb 1, 2027 whether you can still rescind the purchase of 7 Elm St over its affidavit of disclosure*.');
    expect(words(h)).toBeLessThanOrEqual(23); // (31 before)
    const ended = az(came('2027-02-01'), '2027-02-03', '', 'closed');
    const eh = taskHeadParts(ended.t.label, '7 Elm St', 'AZ')[0];
    expect(eh).toBe('Your right to rescind the purchase of 7 Elm St over its affidavit of disclosure ended 2 days ago (Feb 1, 2027).');
    expect(words(eh)).toBeLessThanOrEqual(23); // (45 before)
    for (const x of [open, ended]) { expect(x.t.label).not.toMatch(/note it here|\bcancel\b/); expect(dealPacketText(x.d, x.p, x.now)).not.toMatch(/note it here/); }
    expect(ended.t.tick?.label).toBe('I didn’t rescind: mark it handled');
    expect(ended.t.record?.label).toBe('I rescinded: note it, then ask my attorney');
    expect(next(ended)).toBe('Next: your right to rescind over the affidavit of disclosure ended 2 days ago (Feb 1, 2027).');
  });
  it('the near-closing decision: a shorter body that names both days', () => {
    const r = az([row(AZ_LAND_ROW, '2027-01-23', true, 'The seller'), row(AZ_LAND_CAME_ROW, '2027-01-31', false, 'Me'), row('Title commitment reviewed', '2027-01-20', true, 'Me'), row('Insurance in place', '2027-01-20', true, 'Me'), row('Final walkthrough done', '2027-01-20', true, 'Me')], '2027-01-24', '2027-01-30');
    const [head, body] = taskHeadParts(r.t.label, '7 Elm St', 'AZ');
    expect(head).toBe('Decide by Jan 31, 2027 whether to cancel 7 Elm St over its affidavit of disclosure (A.R.S. 33-422(D)).');
    expect(body).toBe('Key dates counts it to Jan 31, 2027, 5 days after the day you recorded it came (“It came on” in Key dates corrects that day); how weekends and holidays count is a legal question*. Closing is on Jan 30, 2027, before the Jan 31, 2027 deadline, so your right to cancel may still be open at closing: ask your agent or attorney now whether to move the closing or decide before it* (a seller the law covers must give it to you at least 7 days before the transfer, 33-422(A)). Cancel in writing, to be safe, keeping proof of the day you sent it. Going ahead: mark it handled. Cancelled in time: mark the deal passed.');
    expect(words(body)).toBeLessThan(120); // (143 before)
  });
  it('the Texas wait step names where DeedOwl asks', () => {
    // (covered with its exact words in xs1h and xs1i; here, that "here" is gone from every step's words)
    const r = seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, [row('Sale day', '2026-03-01', true), row('Payment deadline', '2026-03-01', true), row('Deed or certificate recorded', '2026-03-05', true), row('Redemption period ends')], '2026-09-20');
    expect(dealPacketText(r.d, r.p, r.now)).not.toContain('DeedOwl asks here');
  });
});

describe('item 11 (CLX9-6): California’s note step names the TDS row', () => {
  it('“enter that day on its “Transfer Disclosure Statement (TDS) received” row”', () => {
    const r = ca([row(CA_TDS_ROW, '2026-12-17', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-27', false, 'Me')], '2027-01-27');
    expect(r.t.label).toContain('(if it came on an earlier day, enter that day on its “Transfer Disclosure Statement (TDS) received” row in Key dates instead).');
    expect(r.t.label).not.toContain('change that day on its row in Key dates');
  });
});
