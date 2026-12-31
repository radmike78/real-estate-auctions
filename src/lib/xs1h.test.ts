import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_LAND_CAME_ROW, AZ_LAND_MISSING_ROW, AZ_LAND_ROW, CA_TDS_REO_ROW, CA_TDS_ROW, EMPTY_PACKET, loadPacket, packetSections, savePacket, windowEnded, type PacketData } from './dealPacket';
import { TX_NOTICE_ROW, TX_REQUEST_ROW, dealNextTask, fedSaleWords, taskHeadParts, stageTasks, txTypedOpen } from './dealStage';
import dealPacketPageSource from '../components/DealPacketPage.tsx?raw';

// X1h: Arizona's affidavit of disclosure (A.R.S. 33-422(A), (D)): "It came today" on the due step and on whatever step leads
// while the "didn't arrive" note is open, the Key dates re-date, the 5-day decision step, the right still open at closing, no
// writing rule credited to 33-422(D); Texas: the wait step points to Your next action instead of a tick, a typed end is never a
// bare countdown, 209.011(m) said once and never shorter than the main end; California's TDS heading names electronic delivery,
// the re-date settles the note only for a day that has come and unticks the row; Analyze before a future Sale day; Nevada's
// Next line names the row its step is about.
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



const kd = (r: ReturnType<typeof seed>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')?.lines ?? []).join('\n');
const words = (t: string) => t.trim().split(/\s+/).length;
const az = (tail: Row[], day: string, closing = '2027-03-30') => seed({ id: 'a', state: 'AZ', kind: 'listing', stage: 'contract' }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), row('Inspection period ends', '2026-12-12', true), ...tail, row('Closing', closing, false, 'Escrow')], day);

describe('item 1: Arizona’s affidavit of disclosure (A.R.S. 33-422(A), (D))', () => {
  it('a: on time, the due step offers “It came today” before and after its day', () => {
    const before = az([row(AZ_LAND_ROW, '2026-12-12', false, 'The seller')], '2026-12-08');
    expect(before.t.label).toBe('In 4 days: Affidavit of disclosure due (if buying unsubdivided land outside city or town limits) for 7 Elm St (who: The seller). If it came today, press “It came today” for your deadline to cancel, the 5th day after it came (A.R.S. 33-422(D)); if it came on an earlier day, enter that day under “It came on” on its row in Key dates.'); // (X1i, CX8-F2)
    expect(before.t.record).toEqual({ label: 'It came today: record it', row: { when: '2026-12-13', what: AZ_LAND_CAME_ROW, who: 'Me' }, closes: AZ_LAND_ROW });
    const after = az([row(AZ_LAND_ROW, '2026-12-12', false, 'The seller')], '2026-12-18');
    expect(after.t.label).toContain('if it came today, press “It came today”; if it came on an earlier day, enter that day under “It came on” on its row in Key dates. Either way, DeedOwl adds that deadline.'); // (X1i, CX8-F2)
    expect(after.t.tick?.label).toBe('Going ahead, or my sale doesn’t need one: mark it handled');
    expect(after.t.record2).toEqual({ label: 'It came today: record it', row: { when: '2026-12-23', what: AZ_LAND_CAME_ROW, who: 'Me' }, closes: AZ_LAND_ROW });
    expect(after.t.record?.label).toBe('It hasn’t come, and my sale needs one: note it, then ask my agent');
  });
  it('a: with the note open, whatever step leads offers “It came today” from the day it was pressed', () => {
    const r = az([row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_MISSING_ROW, '2027-03-27', false, 'Me')], '2027-01-08');
    expect(r.t.label).toContain('The affidavit of disclosure hasn’t come yet: when it does, press “It came today” (or, if it came on an earlier day, enter that day under “It came on” on its “Affidavit of disclosure due” row in Key dates) for your deadline to cancel, 5 days after it’s given to you (A.R.S. 33-422(D)).'); // (X1i, CX8-F2)
    expect(r.t.record).toEqual({ label: 'It came today: record it', row: { when: '2027-01-13', what: AZ_LAND_CAME_ROW, who: 'Me' }, closes: AZ_LAND_MISSING_ROW, closesAt: '2027-01-08' });
    expect(words(taskHeadParts(r.t.label, '7 Elm St', 'AZ')[0])).toBeLessThanOrEqual(30);
    expect(kd(r)).toContain('— not received (see “Affidavit of disclosure didn’t arrive”)');
  });
  it('a: the Key dates re-date (DealPacketPage): a day that has come settles the note and adds or moves the cancel-by row; the row note', () => {
    const src = dealPacketPageSource;
    // (X1i, TX8-F5, CX8-F2: settled from the packet at focus as each change is typed; "It came on" is the method taught; xs1i.test.ts tests the rules)
    expect(src).toContain("deal.state === 'AZ' && sameDate(x, AZ_LAND_ROW) && q.dates.some((y) => !y.own && !y.resolved && sameDate(y, AZ_LAND_MISSING_ROW))");
    expect(src).toContain('When it comes, enter the day it came under “It came on” below, or press “It came today” in Your next action: your deadline to cancel, the 5th day after it came (A.R.S. 33-422(D)), is then added to Key dates.');
  });
  it('b: while the 5 days run, the decision and its answers; then the ended step without a writing rule (item 3)', () => {
    const tail = [row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_MISSING_ROW, '2027-01-08', true, 'Me'), row(AZ_LAND_CAME_ROW, '2027-01-13', false, 'Me')];
    for (const day of ['2027-01-08', '2027-01-11', '2027-01-13']) {
      const r = az(tail, day);
      expect(taskHeadParts(r.t.label, '7 Elm St', 'AZ')[0], day).toBe('Decide by Jan 13, 2027 whether to cancel 7 Elm St over its affidavit of disclosure (A.R.S. 33-422(D)).');
      expect(r.t.label).toContain('Cancel in writing, to be safe, and keep proof of the day you sent it.');
      expect(r.t.tick).toMatchObject({ label: 'Going ahead: mark it handled', row: AZ_LAND_CAME_ROW });
      expect(r.t.advance2).toEqual({ stage: 'passed', label: 'I cancelled: mark it passed' });
      expect(r.t.label).not.toContain('Closing is on');
    }
    const e = az(tail, '2027-01-14');
    expect(e.t.label).toBe('Your right to cancel over the affidavit of disclosure ended 1 day ago (Jan 13, 2027): if you cancelled in time (A.R.S. 33-422(D); in writing, to be safe), mark the deal passed; if not, mark it handled.');
    expect(e.t.advance2?.label).toBe('I cancelled: mark it passed');
    expect(windowEnded(AZ_LAND_CAME_ROW, 1, 'listing', 'AZ')?.then).not.toContain('cancelled in writing in time');
  });
  it('c: a cancel-by day on or after closing: the closing step and the decision step say the right may still be open', () => {
    const tail = (by: string) => [row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_MISSING_ROW, '2027-01-27', true, 'Me'), row(AZ_LAND_CAME_ROW, by, false, 'Me')];
    const c = az(tail('2027-02-01'), '2027-01-27', '2027-01-30');
    // (X1i, CLX8-1, TX8-F3: the decision step leads the closing step now, and says once that the right may still be open)
    expect(c.t.label).toMatch(/^Decide by Feb 1, 2027 whether to cancel 7 Elm St/);
    expect(c.t.label).toContain('Closing is on Jan 30, 2027, before the Feb 1, 2027 deadline, so your right to cancel may still be open at closing: ask your agent or attorney now whether to move the closing or decide before it* (a seller the law covers must give it to you at least 7 days before the transfer, 33-422(A)).'); // (X1j, CLX9-5)
    const same = az(tail('2027-01-30'), '2027-01-26', '2027-01-30');
    expect(same.t.label).toMatch(/^Decide by Jan 30, 2027 whether to cancel 7 Elm St/);
    expect(same.t.label).toContain('Closing is on Jan 30, 2027, the same day as that deadline, so your right to cancel may still be open at closing'); // (X1j, CLX9-5)
    const other = az([...tail('2027-01-30'), row('Appraisal deadline', '2027-01-28', false, 'Lender')], '2027-01-27', '2027-01-30');
    expect(other.t.label).toMatch(/^Decide by Jan 30, 2027 whether to cancel 7 Elm St/); // (X1i: ahead of the appraisal step)
    expect(other.t.label).toContain('Closing is on Jan 30, 2027, the same day as that deadline, so your right to cancel may still be open at closing'); // (X1j, CLX9-5)
    const lead = az(tail('2027-02-01'), '2027-01-28', '2027-02-01');
    expect(lead.t.label).toMatch(/^Decide by Feb 1, 2027 whether to cancel 7 Elm St/);
    expect(lead.t.label).toContain('Closing is on Feb 1, 2027, the same day as that deadline, so your right to cancel may still be open at closing: ask your agent or attorney now whether to move the closing or decide before it* (a seller the law covers must give it to you at least 7 days before the transfer, 33-422(A)).'); // (X1j, CLX9-5)
  });
  it('“it came after all” only after a “didn’t arrive” note', () => {
    const r = az([row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_CAME_ROW, '2026-12-17', false, 'Me')], '2026-12-14');
    expect(kd(r)).not.toContain('it came after all');
  });
});

describe('items 2, 4, 6, 9: Texas redemption steps', () => {
  const base = [row('Sale day', '2026-03-01', true), row('Payment deadline', '2026-03-01', true), row('Deed or certificate recorded', '2026-03-05', true)];
  const road = (id: string) => ({ 'deedowl.roadmap.deals.v1': { [`analyzed:${id}`]: { done: ['first-week', 'a-before-remodel'], status: {} } } });
  const hoa = (tail: Row[], day: string) => seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, [...base, row('Redemption period ends'), ...tail], day, road('h'));
  it('CLX7-2: the wait step points to Your next action, never to ticking the row', () => {
    const w = stageTasks(hoa([], '2026-09-20').d, 'closed', hoa([], '2026-09-20').p, new Date('2026-09-20T19:00:00Z')).find((x) => x.key === 'redemption-wait')!;
    expect(w.produces).toContain('After Sep 28, 2026, DeedOwl asks in its deal packet first whether a written request to redeem was sent, then whether anyone redeemed'); // (X1i, CLX8-3; X1j, CLX9-3)
    expect(w.produces).not.toContain('handled in its dates');
    const t = seed({ id: 't', state: 'TX', kind: 'taxSale', stage: 'closed' }, [row('Sale day', '2026-03-01', true), row('Payment deadline', '2026-03-01', true), row('Deed recorded', '2026-03-03', true)], '2026-07-01');
    const tw = stageTasks(t.d, 'closed', t.p, t.now).find((x) => x.key === 'redemption-wait')!;
    expect(tw.produces).toMatch(/After Mar 3, 2028, DeedOwl asks in its deal packet whether anyone redeemed$/); // (X1i, CLX8-3; X1j, CLX9-3)
  });
  it('CLX7-3: a typed end on a closed day is never a bare countdown; Key dates gives the moved end', () => {
    const fsb = { 'fsf.bid.analyzed-x.v1': { minimumBid: 200000, exitValue: 300000, redemptionMonths: 6, redemptionRatePct: 25, redemptionFlat: 1 }, 'fsf.bid.analyzed-x.v1.typed.v1': ['minimumBid', 'exitValue', 'repairs', 'rulePick_TX_taxSale_txTaxOther'] };
    for (const day of ['2026-12-20', '2026-12-24']) {
      const r = seed({ id: 'x', state: 'TX', kind: 'taxSale', stage: 'closed', plan: 'flip' }, [row('Sale day', '2026-06-20', true), row('Payment deadline', '2026-06-20', true), row('Deed or certificate recorded', '2026-06-27', true), row('Redemption period ends', '2026-12-24')], day, { ...fsb, ...road('x') });
      expect(txTypedOpen(r.d, r.p)).toBe(true);
      expect(r.t.label, day).toBe('You own 7 Elm St, but the former owner can redeem it until Dec 28, 2026 (the date you entered, moved past a closed day*)');
      expect(r.t.advance2?.label).toBe('Someone redeemed it: collect the payoff');
      expect(kd(r)).toContain('Next: the redemption period may still run to Dec 28, 2026*: see Your next action.');
    }
  });
  it('CLX7-6 and TX7-F3: the title company named once; a notice whose 10th day comes before the main end leaves the main end', () => {
    const e = hoa([row(TX_REQUEST_ROW, '2026-10-05', true, 'Me'), row(TX_NOTICE_ROW, '2026-10-07', true, 'Me')], '2026-10-20');
    expect(e.t.label.match(/title company/g)?.length).toBe(1);
    expect(e.t.label).toContain('It can check whether a deed or affidavit of redemption was recorded in the county records (Property Code 209.011(h))');
    const early = hoa([row(TX_REQUEST_ROW, '2026-09-28', true, 'The owner or a lienholder'), row(TX_NOTICE_ROW, '2026-09-01', true, 'Me')], '2026-09-29');
    expect(early.t.label).toBe('Ask your title company whether anyone redeemed 7 Elm St: its redemption period ended Sep 28, 2026, to be safe*; its last day was Sep 27, 2026. The 10th day after the written notice of the amounts to pay was given on Sep 1, 2026* came earlier, Sep 11, 2026, and a written request to redeem extends the period (Property Code 209.011(m)), so DeedOwl counts to the later day*. It can check whether a deed or affidavit of redemption was recorded in the county records (Property Code 209.011(h)); if no one redeemed, record an affidavit that no one redeemed (209.011(n)) and mark “Redemption period ends” handled.');
    expect(early.t.tick).toMatchObject({ row: 'Redemption period ends', when: '2026-09-28' });
  });
});

describe('items 5, 8: California’s TDS', () => {
  const listing = (kind: Deal['kind']) => seed({ id: 'c', state: 'CA', kind, stage: 'contract' }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row(kind === 'reo' ? CA_TDS_REO_ROW : CA_TDS_ROW, '2026-12-15', false, 'Seller'), row('Closing', '2027-01-30', false, 'Escrow')], '2026-12-16');
  it('CLX7-5: the heading names electronic delivery with no date later than the law’s, in 30 words or fewer', () => {
    const h = taskHeadParts(listing('listing').t.label, '7 Elm St', 'CA')[0];
    expect(h).toBe('Decide whether to cancel 7 Elm St over its Transfer Disclosure Statement by Dec 18, 2026 if handed to you, or 5 days after mailing or electronic delivery.');
    const reo = taskHeadParts(listing('reo').t.label, '7 Elm St', 'CA')[0];
    expect(reo).toBe('If 7 Elm St’s seller isn’t exempt, decide whether to cancel over its TDS by Dec 18, 2026 if handed to you, or 5 days after mailing or electronic delivery.');
    for (const x of [h, reo]) expect(words(x)).toBeLessThanOrEqual(30);
  });
  it('TX7-F2 and CLX7-8 (DealPacketPage): only a day that has come settles the note, and the TDS row is unticked then', () => {
    expect(dealPacketPageSource).toContain('!enteredDay(v, dayOf(deal, new Date()))) return base.dates;'); // (X1i, TX8-F5: the rule is tested in xs1i.test.ts)
    expect(dealPacketPageSource).toContain('When it comes, enter the day it came here: Your next action then gives your deadline to cancel.');
  });
});

describe('items 7, 10: Nevada’s Next line; Analyze before a future Sale day', () => {
  it('CLX7-7: the Next line names the row Your next action is about', () => {
    const r = seed({ id: 'n', state: 'NV', kind: 'trustee', stage: 'closed' }, [row('Sale day', '2026-03-01', true), row('Payment deadline', '2026-03-01', true), row('Deed recorded', '2026-03-05', true), row('Redemption period ends', '2026-09-28')], '2026-10-01');
    expect(r.t.label).toMatch(/^The redemption period ended 3 days ago: ask the trustee in writing whether anyone redeemed/);
    expect(kd(r)).toContain('Next: the redemption period ended 3 days ago (Sep 28, 2026): see Your next action.');
  });
  it('TX7-F4: a Sale day still to come: “can redeem for 120 days after the sale”, dated if it goes ahead; Nevada too', () => {
    const fut = (state: Deal['state']) => seed({ id: 'u', state, kind: 'trustee', stage: 'researching' }, [row('Sale day', '2027-01-15')], '2026-12-18');
    for (const st of ['AZ', 'UT', 'TX', 'CA', 'NV'] as Deal['state'][]) { const r = fut(st); expect(fedSaleWords(r.d, r.now), st).toBe(st === 'TX' /* (X1j, CX9-F2: its line names a property tax loan foreclosure's buy-back, 7425(d)(1)) */ ? ' If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale (until May 15, 2027 if the sale goes ahead on Jan 15, 2027), or possibly longer* if this sale turns out to be a property tax loan foreclosure. That kind of foreclosure has its own redemption period: 180 days after the purchaser’s deed is filed, or 2 years for a residence homestead, land designated for agricultural use or a mineral interest (Tax Code 32.06(k), (k-1); 26 U.S.C. 7425(d)(1)). Ask the trustee or your attorney whether this sale is one.' /* (X1k, CL10-11; X1l, CC11-2, CL11-7) (X1m, CC12-2: the statute's words; CL12-5: the longer case its own sentence, and who can tell) */ : ' If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale (until May 15, 2027 if the sale goes ahead on Jan 15, 2027; 26 U.S.C. 7425(d)).'); }
    const past = seed({ id: 'u', state: 'UT', kind: 'taxSale', stage: 'closed' }, [row('Sale day', '2026-06-01', true)], '2026-07-01');
    expect(fedSaleWords(past.d, past.now)).toBe(' If the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026 (120 days after the sale, 26 U.S.C. 7425(d)).');
  });
});
