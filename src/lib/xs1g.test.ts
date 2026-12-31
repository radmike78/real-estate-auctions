import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_LAND_CAME_ROW, AZ_LAND_MISSING_ROW, AZ_LAND_ROW, CA_TDS_REO_ROW, CA_TDS_ROW, caTdsNotReceived, caTdsOpenAgain, EMPTY_PACKET, loadPacket, packetSections, savePacket, windowEnded, type PacketData } from './dealPacket';
import { CA_TDS_MISSING_ROW, TX_NOTICE_ROW, TX_REQUEST_ROW, dealNextTask, fedSaleWords, taskHeadParts, stageTasks, txTypedPast } from './dealStage';
import { analyze as analyzeLesson } from './lessons/analyze';
import dealPacketPageSource from '../components/DealPacketPage.tsx?raw';
import calculatorPageSource from '../components/CalculatorPage.tsx?raw';

// X1g: the CA TDS heading never later than the law for a mailed copy, its body one sentence per way it came, the REO heading's
// action and day, the "didn't arrive" note settled by a re-dated TDS row and dated today when closing is near; the TX 209.011(m)
// 10th day moved past a closed day, action-led Texas ended headings, the request row dated the period's last day, a typed Texas
// end that has passed (the wait step's story, not "ask for the deed"); the CA lesson's 1102.2 exemptions; the AZ affidavit
// "not received" mark and "It came today"; Analyze's "120 days after the sale"; the Next line for an open note.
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



const kd = (r: ReturnType<typeof seed>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')?.lines ?? []).join('\n');
const words = (t: string) => t.trim().split(/\s+/).length;
const listing = (rcv: string, day: string, extra: Row[] = [], kind: Deal['kind'] = 'listing') => seed({ id: 'c', state: 'CA', kind, stage: 'contract' }, offerDates([row(kind === 'reo' ? CA_TDS_REO_ROW : CA_TDS_ROW, rcv, false, 'Seller'), ...extra]), day);

describe('items 1, 8, 9: California’s TDS heading and body (Civil Code 1102.3(c), 1102.2(b), (c), (j))', () => {
  it('CX6-F1: days 0-3 give the in-person day and the mail rule, never a later mailed date; days 4-5 “at the latest”; then ended', () => {
    for (const day of ['2026-12-15', '2026-12-16', '2026-12-18']) {
      const h = taskHeadParts(listing('2026-12-15', day).t.label, '7 Elm St', 'CA')[0];
      expect(h, day).toBe('Decide whether to cancel 7 Elm St over its Transfer Disclosure Statement by Dec 18, 2026 if handed to you, or 5 days after mailing or electronic delivery.'); // (X1h, CLX7-5)
      expect(words(h)).toBeLessThanOrEqual(30);
    }
    expect(taskHeadParts(listing('2026-12-15', '2026-12-19').t.label, '7 Elm St', 'CA')[0]).toBe('Decide by Dec 20, 2026 at the latest whether to cancel 7 Elm St over its Transfer Disclosure Statement, if it was mailed or sent electronically.');
    expect(listing('2026-12-15', '2026-12-21').t.label).toMatch(/^The time to cancel 7 Elm St over its Transfer Disclosure Statement, received on Dec 15, 2026, has ended: /);
  });
  it('CLX6-4: one short sentence per way it came, past tense once over', () => {
    const t = listing('2026-12-15', '2026-12-15').t.label;
    expect(t).toContain('You recorded it as received today, Dec 15, 2026. If it came after you signed your offer, you can cancel by written notice to the seller or the seller’s agent (Civil Code 1102.3(c)). The days count from when it’s delivered with the seller’s sections completed (and the seller’s agent’s, if the seller has one). Handed to you: 3 days, until Dec 18, 2026. Sent electronically, where you and the seller agreed to handle the sale that way: 5 days, until Dec 20, 2026. Mailed: 5 days after the postmark (the day it was mailed), so Dec 20, 2026 at the latest. How weekends and holidays count is a legal question*.'); // (X1k, CC10-5, CC10-7, CL10-10: how many days, the clock from completed delivery, shorter sentences)
    expect(t).toContain('Not really here yet? Press “It hasn’t come”. The sale stays valid without it'); // (X1k, CC10-5, CC10-7, CL10-10: how many days, the clock from completed delivery, shorter sentences)
    const done = listing('2026-12-15', '2026-12-21').t.label;
    expect(done).toContain('you could cancel by written notice');
    expect(done).toContain('Handed to you: 3 days, which ended Dec 18, 2026.'); // (X1k, CC10-5, CC10-7, CL10-10: how many days, the clock from completed delivery, shorter sentences)
    expect(done).toContain('All of these have ended.');
    for (const s of t.split(/(?<=[.?]) (?=[A-Z])/)) expect(words(s), s).toBeLessThanOrEqual(40);
  });
  it('CLX6-5: a lender’s or agency’s resale: the decision and its day, if its seller isn’t exempt; ended once over', () => {
    expect(taskHeadParts(listing('2026-12-14', '2026-12-14', [], 'reo').t.label, '7 Elm St', 'CA')[0]).toBe('If 7 Elm St’s seller isn’t exempt, decide whether to cancel over its TDS by Dec 17, 2026 if handed to you, or 5 days after mailing or electronic delivery.'); // (X1h, CLX7-5)
    expect(taskHeadParts(listing('2026-12-14', '2026-12-18', [], 'reo').t.label, '7 Elm St', 'CA')[0]).toBe('If 7 Elm St’s seller isn’t exempt, decide by Dec 19, 2026 at the latest whether to cancel over its TDS, if it was mailed or sent electronically.');
    const done = listing('2026-12-14', '2026-12-21', [], 'reo').t;
    expect(taskHeadParts(done.label, '7 Elm St', 'CA')[0]).toBe('If 7 Elm St’s seller wasn’t exempt, the time to cancel over its TDS, received on Dec 14, 2026, has ended: if you’re going ahead, mark it handled.');
    expect(done.label).toMatch(/^If 7 Elm St’s seller wasn’t exempt, the time to cancel over its TDS, received on Dec 14, 2026, has ended: if you’re going ahead, mark it handled\. Its seller may not have to give one: .*\(Civil Code 1102\.2\(c\), \(j\)\)/);
    expect(done.label).not.toContain('liable');
    expect(done.advance2).toBeUndefined();
  });
});

describe('items 4, 10, 13: the “didn’t arrive” note', () => {
  it('TX6-F1: a TDS row open again with a date leads over the open note (any date, on or after the note’s)', () => {
    for (const rcv of ['2027-01-27', '2027-01-28']) {
      const r = listing(rcv, '2027-01-28', [row(CA_TDS_MISSING_ROW, '2027-01-27', false, 'Me')]);
      expect(caTdsOpenAgain(r.p)).toBe(true);
      expect(r.t.label, rcv).toMatch(/^Decide whether to cancel 7 Elm St over its Transfer Disclosure Statement by Jan (30|31), 2027 /);
      expect(r.t.advance2?.label).toBe('I cancelled in writing: mark it passed');
    }
    // (the note settled as the Key dates edit settles it: received, handled, no “hasn’t come”)
    const s = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, offerDates([row(CA_TDS_ROW, '2027-01-05', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-05', true, 'Me')]), '2027-01-24');
    expect(caTdsNotReceived(s.p, s.p.dates.find((x) => x.what === CA_TDS_ROW)!)).toBe(false);
    expect(s.t.label).not.toContain('hasn’t come');
    expect(kd(s)).toContain('Jan 5, 2027: Transfer Disclosure Statement (TDS) received (Seller) — handled');
  });
  it('the Key dates edit settles the open note when the TDS row gets a new date (DealPacketPage)', () => {
    const src = dealPacketPageSource;
    // (X1i, TX8-F5: settled as each change is typed, from the packet at focus; the rule itself is tested in xs1i.test.ts)
    expect(src).toContain("(deal.state === 'CA' ? caTdsCameOn(base, v) : azCameOn(base, v)).dates");
    expect(src).toContain("deal.state === 'CA' && sameDate(x, CA_TDS_ROW) && q.dates.some((y) => !y.own && !y.resolved && sameDate(y, CA_TDS_MISSING_ROW))");
  });
  it('CLX6-6: with closing 3 days away or less the note is dated today and leads', () => {
    const r = listing('2027-01-26', '2027-01-28');
    expect(r.t.record?.row.when).toBe('2027-01-28');
    const after = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, offerDates([row(CA_TDS_ROW, '2027-01-26', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-28', false, 'Me')]), '2027-01-28');
    expect(after.t.label).toMatch(/^7 Elm St’s Transfer Disclosure Statement hasn’t come: before closing on Jan 30, 2027/);
    expect(listing('2026-12-17', '2026-12-18').t.record?.row.when).toBe('2027-01-27'); // (3 days before a later closing, as before)
  });
  it('TX6-F3: the Next line calls the open note a reminder before closing, not “ended”', () => {
    const r = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, offerDates([row(CA_TDS_ROW, '2026-12-17', true, 'Seller'), row(CA_TDS_MISSING_ROW, '2027-01-27', false, 'Me')]), '2027-01-28');
    expect(kd(r)).toContain(`Next: ${CA_TDS_MISSING_ROW}, before closing on Jan 30, 2027: see Your next action`);
    expect(kd(r)).not.toMatch(/didn’t arrive[^\n]*ended \d+ day/);
  });
});

describe('item 11: Arizona’s affidavit (A.R.S. 33-422(D))', () => {
  it('CLX6-7: “not received” on the due row, and “It came today” adds the 5-day cancel row', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'listing', stage: 'contract' }, offerDates([row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_MISSING_ROW, '2027-01-27', false, 'Me')]), '2027-01-27');
    expect(kd(r)).toContain('Dec 12, 2026: Affidavit of disclosure due (if buying unsubdivided land outside city or town limits) (The seller) — not received (see “Affidavit of disclosure didn’t arrive”)');
    expect(r.t.record).toEqual({ label: 'It came today: record it', row: { when: '2027-02-01', what: AZ_LAND_CAME_ROW, who: 'Me' }, closes: AZ_LAND_MISSING_ROW, closesAt: '2027-01-27' }); // (X1h: the note settled on the day it came)
    expect(r.t.label).toContain('If it comes, press “It came today” to add your deadline to cancel, the 5th day after it came');
    const c = seed({ id: 'a', state: 'AZ', kind: 'listing', stage: 'contract' }, offerDates([row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_MISSING_ROW, '2027-01-27', true, 'Me'), row(AZ_LAND_CAME_ROW, '2027-01-20', false, 'Me')]), '2027-01-22');
    expect(kd(c)).toContain('— it came after all');
    expect(windowEnded(AZ_LAND_CAME_ROW, 2, 'listing', 'AZ')?.cancel).toBe(true);
    expect(c.t.label).toMatch(/^Your right to cancel over the affidavit of disclosure ended 2 days ago/);
    expect(c.t.advance2?.label).toBe('I cancelled: mark it passed'); // (X1h, CX7-F2: 33-422(D) has no writing rule)
  });
});

describe('items 2, 3, 6, 7: Texas (Property Code 209.011(m), (n); Gov. Code 311.014(b); Tax Code 34.21)', () => {
  const base = deed('2026-03-01', '2026-03-05');
  const ROAD = (id: string) => ({ 'deedowl.roadmap.deals.v1': { [`analyzed:${id}`]: { done: ['first-week', 'a-before-remodel'], status: {} } } });
  const tx = (extra: Row[], day: string, end = '') => seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, [...base, row('Redemption period ends', end), ...extra], day, ROAD('h'));
  const RQ = row(TX_REQUEST_ROW, '2026-10-05', true, 'Me'); const NT = row(TX_NOTICE_ROW, '2026-10-07', true, 'Me');
  it('CX6-F2, TX6-F2: the 10th day (Sat Oct 17) moves to Mon Oct 19; “No one redeemed” dates the row there, and the wait doesn’t return', () => {
    for (const day of ['2026-10-17', '2026-10-18', '2026-10-19']) expect(task(tx([RQ, NT], day), 'redemption-wait').label, day).toBe('You own 7 Elm St, but whoever asked to redeem it can redeem until Oct 19, 2026, to be safe*');
    const e = task(tx([RQ, NT], '2026-10-20'), 'redemption-wait');
    expect(taskHeadParts(e.label, '7 Elm St', 'TX', e.headSplit)[0]).toBe('Ask your title company whether anyone redeemed 7 Elm St');
    expect(e.tick).toMatchObject({ row: 'Redemption period ends', when: '2026-10-19' });
    const after = tx([RQ, NT], '2026-10-20', '2026-10-19');
    after.p.dates.find((x) => x.what === 'Redemption period ends')!.resolved = true; savePacket('analyzed:h', after.p);
    const p2 = loadPacket('analyzed:h');
    expect(JSON.stringify(stageTasks(after.d, 'closed', p2, after.now).find((x) => x.key === 'redemption-wait') ?? {})).not.toMatch(/can redeem until/);
  });
  it('CX6-F3: the subdivision ended step names the moved day’s hedge; CLX6-2: the request row is dated the last day, by the owner or a lienholder', () => {
    const t = task(tx([], '2026-10-05'), 'redemption-wait');
    expect(t.label).toContain('its redemption period ended Sep 28, 2026, to be safe*; its last day was Sep 27, 2026');
    expect(taskHeadParts(t.label, '7 Elm St', 'TX', t.headSplit)[0]).toBe('Ask the HOA’s attorney or trustee in writing whether a written request to redeem 7 Elm St was sent');
    expect(t.record?.row).toEqual({ when: '2026-09-28', what: TX_REQUEST_ROW, who: 'The owner or a lienholder', resolved: true });
    expect(task(tx([RQ], '2026-10-06'), 'redemption-wait').label).toContain('(if it was given on an earlier day, record it, then change that day on its row in Key dates)');
  });
  it('CLX6-1: a typed end that has passed: the wait step’s own ended step, the request answer, no “ask for the deed”', () => {
    const r = tx([], '2026-09-29', '2026-09-28');
    expect(txTypedPast(r.d, r.p, r.now)).toBe(true);
    expect(r.t.label).toMatch(/^Ask the HOA’s attorney or trustee in writing whether a written request to redeem 7 Elm St was sent: its redemption period ended Sep 28, 2026,/);
    expect(r.t.record?.label).toBe('A request to redeem was sent: keep the period open');
    expect(r.t.label).not.toContain('ask for the deed');
    expect(kd(r)).toContain('Sep 28, 2026: Redemption period ends — ended: see Your next action');
    expect(kd(r)).toContain('Next: the redemption period ended Sep 28, 2026: see Your next action.');
    // (a request was sent: the notice step, and the row says the period is extended)
    const q = tx([row(TX_REQUEST_ROW, '2026-09-28', true, 'The owner or a lienholder')], '2026-10-01', '2026-09-28');
    expect(q.t.label).toMatch(/^Give written notice of the amounts to pay to redeem 7 Elm St/);
    expect(kd(q)).toContain('— extended by a written request to redeem (Property Code 209.011(m)): see Your next action');
    // (before its date: as before)
    expect(tx([], '2026-09-20', '2026-09-28').t.label).toBe('You own 7 Elm St, but the former owner can redeem it until Sep 28, 2026 (the date you entered)');
  });
  it('CLX6-1: a Texas tax sale with a typed end on Dec 24: may still run to Dec 28, to be safe; then its own ended step', () => {
    const P = { ...pick('t', 'TX', 'taxSale', 'txTaxOther', { redemptionMonths: 6, redemptionRatePct: 25, redemptionFlat: 1 }), ...ROAD('t') };
    const d = [...deed('2026-06-20', '2026-06-27'), row('Redemption period ends', '2026-12-24')];
    const w = seed({ id: 't', state: 'TX', kind: 'taxSale', stage: 'closed' }, d, '2026-12-26', P);
    expect(w.t.label).toMatch(/^You own 7 Elm St, but the former owner can redeem it until Dec 28, 2026/);
    expect(kd(w)).toContain('Dec 24, 2026: Redemption period ends — may still run to Dec 28, 2026*: see Your next action');
    const e = seed({ id: 't', state: 'TX', kind: 'taxSale', stage: 'closed' }, d, '2026-12-30', P);
    expect(e.t.label).toMatch(/^Ask whether anyone redeemed 7 Elm St: its redemption period ended Dec 28, 2026, to be safe\*; its last day was Dec 24, 2026\. Ask the county tax assessor-collector/);
    expect(e.t.label).not.toContain('Treasurer');
    expect(kd(e)).toContain('Next: the redemption period ended Dec 28, 2026, to be safe*: see Your next action.');
  });
  it('the generic ended text: the state’s office and no “ask for the deed” on a deed-first sale (Nevada’s tax and trustee sales too); certificate-first sales keep it', () => {
    expect(windowEnded('Redemption period ends', 3, 'taxSale', 'TX', true)!.then).toBe('ask the county tax assessor-collector in writing whether anyone redeemed. If no one did, mark it handled');
    expect(windowEnded('Redemption period ends', 3, 'hoa', 'TX', true)!.then).toBe('ask the HOA’s attorney or trustee named on the notice in writing whether anyone redeemed. If no one did, mark it handled');
    expect(windowEnded('Redemption period ends', 3, 'taxSale', 'NV', true)!.then).toBe('ask the Treasurer in writing whether anyone redeemed. If no one did, mark it handled');
    expect(windowEnded('Redemption period ends', 3, 'trustee', 'NV', true)!.then).not.toContain('ask for the deed');
    expect(windowEnded('Redemption period ends', 3, 'hoa', 'NV', false)!.then).toContain('mark it handled and ask for the deed');
    expect(windowEnded('Redemption period ends', 3, 'court', 'AZ', false)!.then).toBe('ask the sheriff’s civil office in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed');
  });
});

describe('items 5, 12: the lesson table and Analyze', () => {
  it('CX6-F4: the CA cell names the 1102.2 exemptions', () => {
    expect(JSON.stringify(analyzeLesson)).toContain('Some sales are exempt, such as a foreclosure sale, a lender’s resale of a home it took back at a foreclosure sale or by a deed in lieu, or a sale by a government agency (Civil Code 1102.2(b), (c), (j)).');
  });
  it('CLX6-8: “120 days after the sale”, dated from a Sale day', () => {
    const src = calculatorPageSource;
    expect(src).not.toContain('can still redeem for 120 days (26 U.S.C. 7425(d))');
    const r = seed({ id: 'n', state: 'NV', kind: 'trustee', stage: 'closed' }, deed('2026-06-01', '2026-06-10'), '2026-07-20');
    expect(fedSaleWords(r.d)).toBe(' If the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026 (120 days after the sale, 26 U.S.C. 7425(d)).');
    const u = seed({ id: 'u', state: 'UT', kind: 'taxSale', stage: 'researching' }, [row('Sale day')], '2026-07-20');
    expect(fedSaleWords(u.d)).toBe('');
  });
});
