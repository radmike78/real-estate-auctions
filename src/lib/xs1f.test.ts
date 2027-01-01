import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_LAND_MISSING_ROW, AZ_LAND_ROW, CA_TDS_REO_ROW, CA_TDS_ROW, caTdsNotReceived, dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, savePacket, type PacketData } from './dealPacket';
import { CA_TDS_MISSING_ROW, TX_NOTICE_ROW, TX_REQUEST_ROW, dealNextTask, stageHint, stageTasks } from './dealStage';
import { analyze as analyzeLesson } from './lessons/analyze';

// X1f: the CA TDS step (mail counted from the mailing, the decision and its day first, the received day itself, "I cancelled",
// an open "didn't arrive" row that comes back before closing, a lender's resale led by its exemption), AZ/UT "If no one
// redeemed", the TX subdivision HOA request answer, UT 69C(i)(2)'s suit, the CA lesson table, the dated 7425(d) note (NV and
// CA HOA sales too), the AZ affidavit answers, TX "Its last day", and the AZ/UT redeem button's moved day.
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
  localStorage.setItem('deedowl.state.v1', deal.state);
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  const now = new Date(clock); const dd = loadDeals()[0]; const p = loadPacket(`analyzed:${d.id}`);
  return { d: dd, p, now, t: dealNextTask(dd, p, now) };
};
const task = (r: ReturnType<typeof seed>, key: string) => stageTasks(r.d, r.d.stage!, r.p, r.now).find((x) => x.key === key)!;
const deed = (sale: string, rec: string): Row[] => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Deed recorded', rec, true)];
const pick = (id: string, st: string, kind: string, rule: string, nums: Record<string, number> = {}) => ({ [`fsf.bid.analyzed-${id}.v1`]: { minimumBid: 200000, exitValue: 300000, ...nums }, [`fsf.bid.analyzed-${id}.v1.typed.v1`]: [`rulePick_${st}_${kind}_${rule}`] });
const offerDates = (tail: Row[]): Row[] => [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), row('Inspection period ends', '2026-12-12', true), ...tail, row('Closing', '2027-01-30', false, 'Escrow')];


const ct = (sale: string): Row[] => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Certificate of sale recorded', sale.replace(/-01$/, '-05'), true), row('Redemption period ends')];

describe('items 1-3: California’s TDS step (Civil Code 1102.3(c), 1102.13, 1102.2(c), (j))', () => {
  const listing = (rcv: string, day: string, extra: Row[] = []) => seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, offerDates([row(CA_TDS_ROW, rcv, false, 'Seller'), ...extra]), day);
  it('CX5-F1: mail counts from the day it was mailed; the received-day date only as the latest', () => {
    const r = listing('2026-12-17', '2026-12-18');
    expect(r.t.label).toContain('Handed to you: 3 days, until Dec 20, 2026. Sent electronically, where you and the seller agreed to handle the sale that way: 5 days, until Dec 22, 2026. Mailed: 5 days after the postmark (the day it was mailed), so Dec 22, 2026 at the latest.'); // (X1k, CC10-5, CC10-7, CL10-10: how many days, the clock from completed delivery, shorter sentences) // (X1g, CLX6-4)
    expect(r.t.label).not.toContain('if it was mailed, or sent electronically');
  });
  it('CLX5-3: the decision and its day lead, on the received day itself too; then the 5-day end; then ended', () => {
    const d0 = listing('2026-12-17', '2026-12-17');
    expect(d0.t.label).toMatch(/^Decide whether to cancel 7 Elm St over its Transfer Disclosure Statement by Dec 20, 2026 if handed to you, or 5 days after mailing or electronic delivery\. You recorded it as received today, Dec 17, 2026\. /); // (X1g, CX6-F1)
    expect(d0.t.tick?.label).toBe('Going ahead: mark it handled');
    expect(listing('2026-12-17', '2026-12-21').t.label).toMatch(/^Decide by Dec 22, 2026 at the latest whether to cancel 7 Elm St over its Transfer Disclosure Statement, if it was mailed or sent electronically\. You recorded it as received on Dec 17, 2026\. If it came after/);
    const done = listing('2026-12-17', '2026-12-23');
    expect(done.t.label).toMatch(/^The time to cancel 7 Elm St over its Transfer Disclosure Statement, received on Dec 17, 2026, has ended: if you’re going ahead, mark it handled\. /);
    expect(done.t.advance2).toBeUndefined();
    expect(listing('2026-12-20', '2026-12-18').t.label).toMatch(/^In 2 days: Transfer Disclosure Statement \(TDS\) received/);
  });
  it('TX5-F4: “I cancelled in writing: mark it passed” while a cancel day still runs', () => {
    for (const day of ['2026-12-17', '2026-12-20', '2026-12-22']) expect(listing('2026-12-17', day).t.advance2, day).toEqual({ stage: 'passed', label: 'I cancelled in writing: mark it passed' });
  });
  it('CLX5-3, TX5-F2: “It hasn’t come” keeps the note open, dated 3 days before closing; the TDS row reads “not received”', () => {
    const r = listing('2026-12-17', '2026-12-18');
    expect(r.t.label).toContain('Not really here yet? Press “It hasn’t come”.'); // (X1k, CC10-5, CC10-7, CL10-10: how many days, the clock from completed delivery, shorter sentences)
    expect(r.t.record).toEqual({ label: 'It hasn’t come: note it, then ask my agent', row: { when: '2027-01-27', what: CA_TDS_MISSING_ROW, who: 'Me' }, closes: CA_TDS_ROW, reopen: true }); // (X1i, TX8-F4: a settled note opens again)
    const after = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, offerDates([row(CA_TDS_ROW, '2026-12-17', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-27', false, 'Me')]), '2027-01-24');
    expect(after.t.label).toBe('7 Elm St’s Transfer Disclosure Statement hasn’t come: before closing on Jan 30, 2027, ask your agent or attorney whether to cancel or close without it*. The time to cancel starts only once it’s delivered (Civil Code 1102.3(c)), and the sale stays valid without it, but a seller who willfully or negligently fails to give it is liable for your actual damages (Civil Code 1102.13). If it comes, press “It came today” to see your deadline to cancel (if it came on an earlier day, enter that day on its “Transfer Disclosure Statement (TDS) received” row in Key dates instead).'); // (X1j, CLX9-6)
    expect(after.t.tick?.label).toBe('I asked my agent or attorney: mark it handled');
    expect(after.t.redate).toEqual({ label: 'It came today: record it', row: CA_TDS_ROW, when: '2027-01-24', closes: CA_TDS_MISSING_ROW });
    const txt = dealPacketText(after.d, after.p, after.now);
    expect(txt).toContain('Transfer Disclosure Statement (TDS) received (Seller) — not received (see “Transfer Disclosure Statement didn’t arrive”)');
    expect(txt).not.toContain('Transfer Disclosure Statement (TDS) received (Seller) — handled');
    // (rows written by the earlier build: the note handled, dated the day it was pressed)
    const old = { ...EMPTY_PACKET, dates: [row(CA_TDS_ROW, '2026-12-17', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2026-12-18', true, 'Me')] };
    expect(caTdsNotReceived(old, old.dates[0])).toBe(true);
    // (it came after all: re-dated to the day it came, and its note settled that day)
    const came = { ...EMPTY_PACKET, dates: [row(CA_TDS_ROW, '2027-01-24', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-24', true, 'Me')] };
    expect(caTdsNotReceived(came, came.dates[0])).toBe(false);
    const cameT = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, offerDates([row(CA_TDS_ROW, '2027-01-24', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-24', true, 'Me')]), '2027-01-25');
    expect(dealPacketText(cameT.d, cameT.p, cameT.now)).toContain('Transfer Disclosure Statement didn’t arrive (ask your agent or attorney before closing, Civil Code 1102.3(c), 1102.13)* (Me) — it came after all (see “Transfer Disclosure Statement (TDS) received”)');
    expect(dealPacketText(cameT.d, cameT.p, cameT.now)).toContain('Transfer Disclosure Statement (TDS) received (Seller) — handled');
    const back = listing('2027-01-24', '2027-01-24', [row(CA_TDS_MISSING_ROW, '2027-01-27', false, 'Me')]);
    expect(back.t.label).toMatch(/^Decide whether to cancel 7 Elm St over its Transfer Disclosure Statement by Jan 27, 2027 /);
    expect(back.t.tick).toMatchObject({ label: 'Going ahead: mark it handled', closes: CA_TDS_MISSING_ROW, closesWhen: '2027-01-24' });
  });
  it('the note’s date stays after the TDS row’s date, and is today with no closing date', () => {
    const r = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row(CA_TDS_ROW, '2026-12-10', false, 'Seller'), row('Closing', '', false, 'Escrow')], '2026-12-18');
    expect(r.t.record?.row.when).toBe('2026-12-18');
    const s = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row(CA_TDS_ROW, '2026-12-18', false, 'Seller'), row('Closing', '', false, 'Escrow')], '2026-12-18');
    expect(s.t.record?.row.when).toBe('2026-12-19');
  });
  it('TX5-F1: a lender’s or agency’s resale leads with its exemption, no seller liability and no “It hasn’t come”', () => {
    const r = seed({ id: 'r', state: 'CA', kind: 'reo', stage: 'contract' }, offerDates([row(CA_TDS_REO_ROW, '2026-12-14', false, 'Seller')]), '2026-12-15');
    expect(r.t.label).toMatch(/^If 7 Elm St’s seller isn’t exempt, decide whether to cancel over its TDS by Dec 17, 2026 if handed to you, or 5 days after mailing or electronic delivery\. You recorded it as received on Dec 14, 2026\. Its seller may not have to give one: a lender reselling a home it took back at a foreclosure sale or by a deed in lieu, and a government agency such as HUD or the VA, don’t have to give one \(Civil Code 1102\.2\(c\), \(j\)\), and whether a Fannie Mae or Freddie Mac resale is exempt is a legal question\*\. If the seller is exempt, there’s no TDS cancel right: rely on your inspection period\. If it isn’t exempt, and it came after you signed your offer, you can cancel by written notice/); // (X1k, CC10-5, CC10-7, CL10-10: how many days, the clock from completed delivery, shorter sentences)
    expect(r.t.label).not.toContain('liable');
    expect(r.t.label).not.toContain('hasn’t come');
    expect(r.t.record).toBeUndefined();
    expect(r.t.advance2?.label).toBe('I cancelled in writing: mark it passed');
    expect(JSON.stringify(r.t)).not.toContain('NRS');
  });
  it('Nevada’s disclosure step is unchanged', () => {
    const nv = seed({ id: 'n', state: 'NV', kind: 'listing', stage: 'contract' }, offerDates([row('Seller’s disclosure form due', '2026-12-15', false, 'Seller')]), '2026-12-18');
    expect(nv.t.record?.label).toBe('It never came: note it, then ask my agent');
    expect(nv.t.record?.row.resolved).toBe(true);
  });
});

describe('item 4, CLX5-1: AZ/UT “If no one redeemed” after the extension sentence', () => {
  it('both states; Nevada and California keep “If no one did”', () => {
    for (const st of ['AZ', 'UT'] as const) {
      const r = seed({ id: 'x', state: st, kind: 'court', stage: 'closed' }, ct('2026-05-01'), '2026-12-18');
      expect(r.t.label, st).toMatch(st === 'AZ' ? /\. If no one redeemed and no creditor still can, mark it handled and ask for the deed: the sheriff gives it only once every redemption period has ended \(A\.R\.S\. 12-1286\(A\)\)\.$/ : /\. If no one redeemed, mark it handled and ask for the deed\.$/); // (X1p, CC15-1: Arizona's lien creditors and 12-1286(A))
      expect(r.t.label, st).not.toContain('If no one did');
    }
    const nv = seed({ id: 'x', state: 'NV', kind: 'court', stage: 'closed' }, ct('2025-05-01'), '2026-12-18');
    expect(nv.t.label).toContain('If no one did, mark it handled and ask for the deed.');
  });
});

describe('item 5, CLX5-2: Texas subdivision HOA, a written request to redeem (Property Code 209.011(m), (n))', () => {
  const base = deed('2026-03-01', '2026-03-05');
  const tx = (extra: Row[], day: string) => { const r = seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, [...base, ...extra], day); return task(r, 'redemption-wait'); };
  it('the ended step: “No request was sent” first, and the answer that keeps it open', () => {
    const t = tx([], '2026-10-05');
    expect(t.tick?.label).toBe('No request was sent, and no one redeemed: mark it handled');
    expect(t.record).toEqual({ label: 'A request to redeem was sent: keep the period open', row: { when: '2026-09-28', what: TX_REQUEST_ROW, who: 'The owner or a lienholder', resolved: true } }); // (X1g, CLX6-2: dated the period's last day, sent by the owner or a lienholder)
  });
  it('then the notice of the amounts, then 10 days after it, then the affidavit', () => {
    const q = tx([row(TX_REQUEST_ROW, '2026-10-05', true, 'Me')], '2026-10-06');
    expect(q.label).toBe('Give written notice of the amounts to pay to redeem 7 Elm St: a written request to redeem was sent by Sep 28, 2026, so the redemption period runs until the 10th day after the HOA and you give the redeeming party that notice (Property Code 209.011(m)). Have the HOA’s attorney or trustee, or your own attorney, work it out and send it, keep proof of the day it was given, and record that day here (if it was given on an earlier day, record it, then change that day on its row in Key dates).');
    expect(q.tick).toBeUndefined();
    expect(q.record?.row).toEqual({ when: '2026-10-06', what: TX_NOTICE_ROW, who: 'Me', resolved: true });
    const w = tx([row(TX_REQUEST_ROW, '2026-10-05', true, 'Me'), row(TX_NOTICE_ROW, '2026-10-07', true, 'Me')], '2026-10-17');
    expect(w.label).toBe('You own 7 Elm St, but whoever asked to redeem it can redeem until Oct 19, 2026, to be safe*'); // (X1g, CX6-F2: the 10th day, Sat Oct 17, moved; CLX6-3: short)
    expect(w.produces).toContain('under Property Code 209.011(m) it runs until the 10th day after the written notice of the amounts to pay was given, counted from the day you recorded, Oct 7, 2026*: Oct 17, 2026. Oct 17, 2026 is a Saturday, and Texas law moves the end of a period that falls on a Saturday, Sunday or legal holiday to the next day that isn’t one (Gov. Code 311.014(b)), so DeedOwl counts to Oct 19, 2026.');
    expect(tx([row(TX_REQUEST_ROW, '2026-10-05', true, 'Me'), row(TX_NOTICE_ROW, '2026-10-07', true, 'Me')], '2026-10-19').label).toBe(w.label);
    expect(w.tick).toBeUndefined();
    const e = tx([row(TX_REQUEST_ROW, '2026-10-05', true, 'Me'), row(TX_NOTICE_ROW, '2026-10-07', true, 'Me')], '2026-10-20');
    expect(e.label).toMatch(/^Ask your title company whether anyone redeemed 7 Elm St: its redemption period under Property Code 209\.011\(m\) ended Oct 19, 2026, to be safe\*; its last day was Oct 17, 2026, the 10th day after the written notice of the amounts to pay was given on Oct 7, 2026\*\. It can check .*record an affidavit that no one redeemed \(209\.011\(n\)\)/);
    expect(e.tick).toMatchObject({ label: 'No one redeemed: mark it handled', row: 'Redemption period ends', when: '2026-10-19' });
  });
  it('a condominium sale keeps its own step', () => {
    const r = seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, base, '2026-06-10', pick('h', 'TX', 'hoa', 'txHoaCondo', { redemptionMonths: 3, redemptionRatePct: 6 }));
    expect(task(r, 'redemption-wait').tick?.label).toBe('No one redeemed: mark it handled');
    expect(task(r, 'redemption-wait').record).toBeUndefined();
  });
});

describe('item 6, CX5-F2: URCP 69C(i)(2)’s suit, where Arizona’s 12-1288(C) is', () => {
  it('wait step, Key dates row and ended step', () => {
    const SUIT = 'if you don’t serve it within 30 days after the request, they can sue within 60 days after the request to compel one, and the period then runs until 21 days after the court’s order (69C(i)(2))';
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, ct('2026-05-01'), '2026-06-01');
    expect(task(u, 'redemption-wait').produces).toContain(/* (X1u, CL20-4: the wait step's sentence split, every word kept) */ SUIT.replace(/^if/, 'If'));
    expect(dateGuide(u.d).find((g) => g.what === 'Redemption period ends')!.todo).toContain(SUIT);
    const e = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, ct('2026-05-01'), '2026-12-18');
    expect(e.t.label).toContain('; if you didn’t serve it within 30 days after the request, they can sue within 60 days after the request to compel one, and the period then runs until 21 days after the court’s order (URCP 69C(i)(2)).');
  });
});

describe('item 7, CX5-F3: the Analyze lesson’s California row', () => {
  it('mail from the mailing, electronic only where both agreed', () => {
    const s = JSON.stringify(analyzeLesson);
    expect(s).toContain('the buyer can cancel within 3 days after it’s handed over, or 5 days after it’s mailed, or after it’s sent electronically if both sides agreed to handle the sale electronically (Civil Code 1102.3(c)).');
    expect(s).not.toContain('5 days if it came by mail or electronically');
  });
});

describe('items 8-9, CX5-F4, CLX5-4: the United States’ 120 days (26 U.S.C. 7425(d)), dated', () => {
  it('trustee sales: until the day while it runs, then past tense', () => {
    const run = seed({ id: 'n', state: 'NV', kind: 'trustee', stage: 'closed', plan: 'flip' }, deed('2026-06-01', '2026-06-10'), '2026-09-29');
    expect(stageHint('closed', run.d)).toMatch(/ If the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026 \(120 days after the sale, 26 U\.S\.C\. 7425\(d\)\): ask your title company\.$/);
    const past = seed({ id: 'n', state: 'NV', kind: 'trustee', stage: 'closed', plan: 'flip' }, deed('2026-06-01', '2026-06-10'), '2026-09-30');
    expect(stageHint('closed', past.d)).toMatch(/ If the sale wiped out a junior federal tax lien, the United States could redeem until Sep 29, 2026 \(120 days after the sale, 26 U\.S\.C\. 7425\(d\)\), and that time has passed\.$/);
    expect(task(past, 'before-remodel').produces).toContain('; if the sale wiped out a junior federal tax lien, the United States could redeem until Sep 29, 2026, 120 days after the sale, 26 U.S.C. 7425(d), and that time has passed)');
    const nod = seed({ id: 'n', state: 'NV', kind: 'trustee', stage: 'closed', plan: 'flip' }, [row('Deed recorded', '2026-06-10', true)], '2026-07-20');
    expect(stageHint('closed', nod.d)).toMatch(/the United States can still redeem for 120 days after the sale \(26 U\.S\.C\. 7425\(d\)\): ask your title company\.$/);
  });
  it('Nevada and California HOA sales: the stage line and the before-remodel step, with the owner’s shorter period', () => {
    for (const [st, days, end] of [['NV', 60, '2026-07-31'], ['CA', 90, '2026-08-30']] as const) {
      const r = seed({ id: 'h', state: st, kind: 'hoa', stage: 'closed', plan: 'flip' }, [row('Sale day', '2026-06-01', true), row('Payment deadline', '2026-06-01', true), row('Certificate of sale recorded', '2026-06-03', true), row('Redemption period ends', end, true, 'HOA agent'), row('Deed delivered (if no one redeemed)')], '2026-09-10');
      expect(stageHint('closed', r.d), st).toMatch(new RegExp(` If the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026 \\(120 days after the sale, longer than the owner’s ${days} days, 26 U\\.S\\.C\\. 7425\\(d\\)\\): ask your title company before you remodel\\.$`));
      expect(task(r, 'before-remodel').produces, st).toBe(`a written answer on lawful possession and title insurance (if the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026, 120 days after the sale, longer than the owner’s ${days} days, 26 U.S.C. 7425(d))`);
    }
    const az = seed({ id: 'x', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, ct('2026-05-01'), '2026-12-18');
    expect(JSON.stringify(stageTasks(az.d, 'closed', az.p, az.now)) + stageHint('closed', az.d)).not.toContain('7425');
  });
});

describe('item 10, CLX5-5: the Arizona affidavit step', () => {
  it('which day to add, and the “hasn’t come” answer and its own step', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'listing', stage: 'contract' }, offerDates([row(AZ_LAND_ROW, '2026-12-12', false, 'The seller')]), '2026-12-18');
    expect(r.t.label).toContain('if it came today, press “It came today”; if it came on an earlier day, enter that day under “It came on” on its row in Key dates. Either way, DeedOwl adds that deadline.'); // (X1h, CLX7-4; X1i, CX8-F2: one method, no counting)
    expect(r.t.record).toEqual({ label: 'It hasn’t come, and my sale needs one: note it, then ask my agent', row: { when: '2027-01-27', what: AZ_LAND_MISSING_ROW, who: 'Me' }, closes: AZ_LAND_ROW, reopen: true }); // (X1i)
    const m = seed({ id: 'a', state: 'AZ', kind: 'listing', stage: 'contract' }, offerDates([row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_MISSING_ROW, '2027-01-27', false, 'Me')]), '2027-01-25');
    expect(m.t.label).toMatch(/^7 Elm St’s affidavit of disclosure hasn’t come: before closing on Jan 30, 2027, ask your agent or attorney what that means for your right to cancel\*\. A seller the law covers must give it to you at least 7 days before the transfer \(A\.R\.S\. 33-422\(A\)\)/);
    expect(m.t.tick?.label).toBe('I asked my agent or attorney: mark it handled');
    expect(m.t.redate).toBeUndefined();
  });
});

describe('item 11, CLX5-6: Texas “Its last day”', () => {
  it('the wait sentence and the ended step', () => {
    const P = pick('t', 'TX', 'taxSale', 'txTaxOther', { redemptionMonths: 6, redemptionRatePct: 25, redemptionFlat: 1 });
    const w = seed({ id: 't', state: 'TX', kind: 'taxSale', stage: 'closed' }, deed('2026-06-20', '2026-06-27'), '2026-12-10', P);
    expect(task(w, 'redemption-wait').produces).toContain('Its last day, Dec 24, 2026, is a Texas state holiday (Gov. Code 662.003(b)(7))');
    const e = seed({ id: 't', state: 'TX', kind: 'taxSale', stage: 'closed' }, deed('2026-06-20', '2026-06-27'), '2026-12-30', P);
    expect(task(e, 'redemption-wait').label).toMatch(/^Ask whether anyone redeemed 7 Elm St: its redemption period ended Dec 28, 2026, to be safe\*; its last day was Dec 24, 2026\. Ask the county tax assessor-collector/); // (X1g, CLX6-3)
  });
});

describe('item 12, CLX5-7: the Arizona and Utah “Someone redeemed it” button names the moved day', () => {
  it('Arizona Sunday end', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, ct('2026-05-01'), '2026-08-01');
    expect(r.t.advance2?.label).toBe('Someone redeemed it: collect the payoff'); // (X1k, CC10-1: A.R.S. 1-303) // (X1l, CC11-3) // (X1m, CL12-6: a short button; the date note is in the step's text)
    expect(r.t.label).toContain('The owner’s redemption period runs until Nov 1, 2026, a Sunday (a holiday under Arizona law), or the next business day, Nov 2, 2026, if A.R.S. 1-303 applies*.'); // (X1m, CL12-6; X1n, CC13-1: the owner's period)
    const w = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, ct('2026-06-01'), '2026-08-01');
    expect(w.t.advance2?.label).toBe('Someone redeemed it: collect the payoff (the owner’s redemption period runs until Dec 1, 2026)'); // (X1p, CC15-1: the owner's period)
  });
});
