import { describe, expect, it, vi } from 'vitest';
import { checklistFor, loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_LAND_ROW, CA_TDS_ROW, dateGuide, EMPTY_PACKET, loadPacket, packetSections, savePacket, windowEnded, type PacketData } from './dealPacket';
import { CA_TDS_MISSING_ROW, dealNextTask, stageHint, stageTasks, stateNextDay } from './dealStage';
import { DOC_GUIDES } from './docGuides';
import { forStateText } from './myState';
import { utHoliday } from './time';

// X1e: CA saved redemption-end rows on a closed day, TX Dec 24/26, the federal 120-day note on NV/CA trustee sales, the CA TDS
// step (never came; cancel end worked out; electronic delivery), Utah's Juneteenth from 2027, TX 209.011(m), UT 68-3-7 asterisk,
// AZ 12-1288(C), the AZ/UT court rental tracker, the disclosure document guide, the AZ land affidavit, and the AZ/UT extension order.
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
const FED = 'If the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026 (120 days after the sale, 26 U.S.C. 7425(d)): ask your title company.';
const caHoa = (end: string): Row[] => [row('Sale day', '2026-11-15', true), row('Payment deadline', '2026-11-15', true), row('Certificate of sale recorded', '2026-11-18', true), row('Redemption period ends', end, false, 'HOA agent'), row('Deed delivered (if no one redeemed)')];

describe('item 1, TX4-F5: a saved California “Redemption period ends” row on the law’s closed-day end tells the computed end’s story', () => {
  it('HOA (90th day Sat Feb 13, 2027): saved and unsaved give the same step on Feb 14-16, with the wait flag', () => {
    for (const day of ['2027-02-14', '2027-02-15', '2027-02-16']) {
      const s = seed({ id: 'h', state: 'CA', kind: 'hoa', stage: 'closed' }, caHoa('2027-02-13'), day);
      const u = seed({ id: 'h', state: 'CA', kind: 'hoa', stage: 'closed' }, caHoa(''), day);
      expect(s.t.label, day).toBe(u.t.label);
      expect(s.t.label, day).toMatch(/^The redemption period for 7 Elm St may (still run today, Feb 16, 2027: wait until after today|run to Feb 16, 2027: wait until after that day) before you mark that no one redeemed\./);
      expect(s.t.wait, day).toBe(true);
      expect(s.t.tick?.label).toBe('No one redeemed: mark it handled');
    }
  });
  it('HOA after the moved day: “ended yesterday (…, to be safe*…)”; court (Sun Jun 6, 2027): “may still run today” on Jun 7', () => {
    const dates = caHoa('2028-01-01').map((x) => (x.what === 'Sale day' || x.what === 'Payment deadline' ? { ...x, when: '2027-10-03' } : x));
    const s = seed({ id: 'h2', state: 'CA', kind: 'hoa', stage: 'closed' }, dates, '2028-01-04');
    expect(s.t.label).toMatch(/^The redemption period ended yesterday \(Jan 3, 2028, to be safe\*; its last day was Jan 1, 2028\)/);
    const c = seed({ id: 'c', state: 'CA', kind: 'court', stage: 'closed' }, [row('Sale day', '2027-03-06', true), row('Payment deadline', '2027-03-06', true), row('Certificate of sale recorded', '2027-03-09', true), row('Redemption period ends', '2027-06-06', false, 'Sheriff'), row('Notice of sale: sold subject to redemption', '2027-03-08', true, 'The notice of sale'), row('Sale proceeds: covered the debt (3-month redemption)', '2027-03-11', true, 'Me')], '2027-06-07');
    expect(c.t.label).toMatch(/^The redemption period for 7 Elm St may still run today, Jun 7, 2027: wait until after today/);
  });
  it('a weekday saved end keeps its own words', () => {
    const s = seed({ id: 'h3', state: 'CA', kind: 'hoa', stage: 'closed' }, caHoa('2027-02-16'), '2027-02-18');
    expect(s.t.label).toMatch(/^The redemption period ended 2 days ago/);
  });
});

describe('item 2, TX4-F1: Dec 24 and 26 are Texas state holidays, not legal holidays (Gov. Code 662.003(b)(7), (8), 662.021)', () => {
  it('a tax sale ending on Thu Dec 24, 2026 still counts to Dec 28, named as a state holiday', () => {
    const r = seed({ id: 't', state: 'TX', kind: 'taxSale', stage: 'closed' }, deed('2026-06-20', '2026-06-27'), '2026-12-10', pick('t', 'TX', 'taxSale', 'txTaxOther', { redemptionMonths: 6, redemptionRatePct: 25, redemptionFlat: 1 }));
    const w = task(r, 'redemption-wait');
    expect(w.label).toContain('until Dec 28, 2026');
    expect(w.produces).toContain('Its last day, Dec 24, 2026, is a Texas state holiday (Gov. Code 662.003(b)(7)), though not a legal holiday (662.021).');
    expect(w.produces).toContain('so DeedOwl counts to the next business day, Dec 28, 2026, to be safe*');
    expect(w.produces).not.toContain('Texas legal holiday');
  });
});

describe('item 3, TX4-F2: the federal 120-day note on Nevada and California trustee sales', () => {
  it('Nevada: the stage line and the before-remodel step', () => {
    const r = seed({ id: 'n', state: 'NV', kind: 'trustee', stage: 'closed', plan: 'flip' }, deed('2026-06-01', '2026-06-10'), '2026-07-20');
    expect(stageHint('closed', r.d)).toMatch(/check possession and title before you remodel\. If the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026 \(120 days after the sale, 26 U\.S\.C\. 7425\(d\)\): ask your title company\.$/); // (X1f, CLX5-4)
    expect(task(r, 'before-remodel').produces).toBe('a written answer on lawful possession and when title insurance is available (there’s no owner buy-back after a Nevada trustee’s sale; if the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026, 120 days after the sale, 26 U.S.C. 7425(d))');
  });
  it('California: the stage line and the before-remodel step; a California tax sale stays as it was', () => {
    const c = seed({ id: 'c', state: 'CA', kind: 'trustee', stage: 'closed', plan: 'flip' }, deed('2026-06-01', '2026-06-10'), '2026-07-20');
    expect(stageHint('closed', c.d)).toBe(`The deed is yours: check possession and title before you remodel. ${FED}`);
    expect(task(c, 'before-remodel').produces).toContain('(no owner buy-back after a California trustee’s sale; if the sale wiped out a junior federal tax lien');
    const t = seed({ id: 't', state: 'CA', kind: 'taxSale', stage: 'closed', plan: 'flip' }, deed('2026-06-01', '2026-06-10'), '2026-07-20');
    expect(stageHint('closed', t.d)).toBe('The deed is yours: check possession and title before you remodel.');
  });
});

describe('items 4, 8, 11: California’s TDS step (Civil Code 1102.3(c), 1102.13)', () => {
  it('the cancel end worked out from the day received, past tense once over, and the “It hasn’t come” answer', () => {
    const r = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, offerDates([row(CA_TDS_ROW, '2026-12-17', false, 'Seller')]), '2026-12-18');
    // (X1f, CX5-F1: mail counts from the day it was mailed; CLX5-3: the decision and its day lead)
    expect(r.t.label).toContain('You recorded it as received on Dec 17, 2026. If it came after you signed your offer, you can cancel by written notice to the seller or the seller’s agent (Civil Code 1102.3(c)). The days count from when it’s delivered with the seller’s sections completed (and the seller’s agent’s, if the seller has one). Handed to you: 3 days, until Dec 20, 2026. Sent electronically, where you and the seller agreed to handle the sale that way: 5 days, until Dec 22, 2026. Mailed: 5 days after the postmark (the day it was mailed), so Dec 22, 2026 at the latest. How weekends and holidays count is a legal question*.'); // (X1k, CC10-5, CC10-7, CL10-10: how many days, the clock from completed delivery, shorter sentences) // (X1g, CLX6-4: one sentence per way it came)
    expect(r.t.label).toContain('liable for your actual damages (Civil Code 1102.13)');
    expect(r.t.tick?.label).toBe('Going ahead: mark it handled');
    expect(r.t.record?.label).toBe('It hasn’t come: note it, then ask my agent');
    expect(r.t.record?.row.what).toBe(CA_TDS_MISSING_ROW);
    expect(JSON.stringify(r.t)).not.toContain('NRS');
    const old = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, offerDates([row(CA_TDS_ROW, '2026-12-10', false, 'Seller')]), '2026-12-18');
    expect(old.t.label).toContain('Handed to you: 3 days, which ended Dec 13, 2026. Sent electronically, where you and the seller agreed to handle the sale that way: 5 days, which ended Dec 15, 2026.'); // (X1k, CL10-10)
    expect(old.t.label).toContain(' All of these have ended.');
  });
  it('the electronic 5 days only where both agreed to deal electronically, in every TDS text', () => {
    const g = JSON.stringify(dateGuide({ state: 'CA', kind: 'listing' })) + JSON.stringify(dateGuide({ state: 'CA', kind: 'reo' }));
    expect(g).not.toContain('mailed or sent electronically');
    expect(g).toContain('or after it’s sent electronically if you and the seller agreed to handle the sale electronically');
    const c = JSON.stringify(['listing', 'short', 'reo'].flatMap((kind) => ['flip', 'rent', 'commercial'].flatMap((plan) => checklistFor({ county: 'Los Angeles', state: 'CA', kind, plan } as never))));
    expect(c).not.toContain('mailed or sent electronically');
  });
  it('Nevada’s disclosure step is unchanged; no CA answer elsewhere', () => {
    const nv = seed({ id: 'n', state: 'NV', kind: 'listing', stage: 'contract' }, offerDates([row('Seller’s disclosure form due', '2026-12-15', false, 'Seller')]), '2026-12-18');
    expect(nv.t.record?.label).toBe('It never came: note it, then ask my agent');
    expect(windowEnded(CA_TDS_ROW, 2, 'listing', 'NV')).toBeNull();
  });
});

describe('item 5, TX4-F4: Utah’s Juneteenth (63G-1-301 as of Jan 1, 2027)', () => {
  it('2026 keeps the old rule; from 2027 June 19 is a fixed day (Saturday → Friday, Sunday → Monday)', () => {
    expect(utHoliday(new Date('2026-06-15T12:00:00'))).toBe(true); // Jun 19, 2026 is a Friday: the Monday before
    expect(utHoliday(new Date('2026-06-19T12:00:00'))).toBe(false);
    expect(stateNextDay('UT', '2027-06-18')).toBe('2027-06-21'); // Jun 19, 2027 is a Saturday: Friday is the holiday
    expect(utHoliday(new Date('2027-06-21T12:00:00'))).toBe(false);
    expect(stateNextDay('UT', '2029-06-19')).toBe('2029-06-20'); // a Tuesday
    expect(stateNextDay('UT', '2029-06-18')).toBe('');
    expect(stateNextDay('UT', '2030-06-19')).toBe('2030-06-20');
    expect(utHoliday(new Date('2033-06-20T12:00:00'))).toBe(true); // Jun 19, 2033 is a Sunday: the Monday after
  });
});

describe('item 6, CX4-F1: Texas subdivision HOA 209.011(m), whoever receives the request', () => {
  it('the wait, the ended step and the Key dates row', () => {
    const r = seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, deed('2026-03-01', '2026-03-05'), '2026-07-01');
    expect(task(r, 'redemption-wait').produces).toContain('(if the owner or a lienholder sends a written request to redeem, by certified mail, by then, to you or the HOA*, it runs until');
    const e = seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, deed('2026-03-01', '2026-03-05'), '2026-10-05');
    expect(task(e, 'redemption-wait').label).toContain('Ask the HOA’s attorney or trustee in writing whether a written request to redeem 7 Elm St was sent'); // (X1g, CLX6-3)
    expect(task(e, 'redemption-wait').label).toContain('It may have gone to you or to the HOA (the law doesn’t say who receives it*).');
    expect(JSON.stringify(dateGuide(r.d))).toContain('sends a written request to redeem (to you or the HOA*) by certified mail');
  });
});

describe('items 7, 9, 14: Utah 68-3-7 asterisk; Arizona 12-1288(C); the extension before what to mark', () => {
  it('UT row and AZ row', () => {
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-05-01', true), row('Payment deadline', '2026-05-01', true), row('Certificate of sale recorded', '2026-05-05', true), row('Redemption period ends')], '2026-06-01');
    expect(dateGuide(u.d).find((g) => g.what === 'Redemption period ends')!.when).toContain('Utah Code 68-3-7(2); whether that applies to a redemption is a legal question*');
    const a = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-05-01', true), row('Payment deadline', '2026-05-01', true), row('Certificate of sale recorded', '2026-05-05', true), row('Redemption period ends')], '2026-06-01');
    expect(dateGuide(a.d).find((g) => g.what === 'Redemption period ends')!.when).toContain('within a month after the demand, they can sue for an accounting, and it then runs until 15 days after that case is finally decided (12-1288(C))');
    expect(task(a, 'redemption-wait').produces).toContain('(12-1288(C))');
  });
  it('AZ and UT ended steps: the extension comes before “If no one did, mark it handled”', () => {
    for (const st of ['AZ', 'UT'] as const) {
      const r = seed({ id: 'x', state: st, kind: 'court', stage: 'closed' }, [row('Sale day', '2026-05-01', true), row('Payment deadline', '2026-05-01', true), row('Certificate of sale recorded', '2026-05-05', true), row('Redemption period ends')], '2026-12-18');
      const l = r.t.label;
      expect(l.indexOf('the redemption period instead runs until'), st).toBeGreaterThan(0);
      expect(l.indexOf('the redemption period instead runs until'), st).toBeLessThan(l.indexOf(st === 'AZ' ? 'If no one redeemed and no creditor still can, mark it handled' : 'If no one redeemed, mark it handled')); // (X1f, CLX5-1) // (X1p, CC15-1: Arizona's lien creditors, 12-1282(C))
    }
  });
});

describe('items 12, 13: the disclosure document guide and the Arizona land affidavit', () => {
  it('each state gets a “What changes a deadline” text; Nevada’s view is unchanged', () => {
    const g = DOC_GUIDES.find((x) => x.key === 'disclosure')!;
    expect(forStateText('CA', g.changes)).toContain('(Civil Code 1102.3(c))');
    expect(forStateText('TX', g.changes)).toContain('(Property Code 5.008(f))');
    expect(forStateText('AZ', g.changes)).toContain('(A.R.S. 33-422(D))');
    expect(forStateText('UT', g.changes)).toContain('Seller Disclosure Deadline');
    expect(forStateText('NV', g.changes)).toBe('If the seller doesn’t give you the form at least 10 days before closing, you can cancel at any time before closing without penalty (NRS 113.150(1)). Cancel in writing, so there’s a record; your agent or attorney can help. If the form, or an update before closing, discloses a defect whose repair your contract doesn’t already limit, you can cancel only by a written, notarized notice served on escrow (or on the seller or the seller’s agent if there’s no escrow) within 4 working days after you’re told of it; otherwise you close and accept it (NRS 113.150(2), (3)). The seller must tell you in writing about new or worsened defects before closing (NRS 113.130(1)(b)).');
    expect(forStateText('CA', g.from)).toContain('(Civil Code 1102.2(b), (c), (j))');
  });
  it('the AZ affidavit row: due date, its overdue step and its wording', () => {
    const g = dateGuide({ state: 'AZ', kind: 'listing' }).find((x) => x.what === AZ_LAND_ROW)!;
    expect(g.todo).toContain('Enter the day it’s due');
    expect(g.when).toContain('unincorporated area of the county (outside city or town limits)');
    const r = seed({ id: 'a', state: 'AZ', kind: 'listing', stage: 'contract' }, offerDates([row(AZ_LAND_ROW, '2026-12-12', false, 'The seller')]), '2026-12-18');
    expect(r.t.label).toMatch(/^The affidavit of disclosure was due 6 days ago: did the seller give you the affidavit of disclosure\?/);
    expect(r.t.tick?.label).toBe('Going ahead, or my sale doesn’t need one: mark it handled'); // (X1h, CLX7-4: “It came today” records an arrival)
    expect(JSON.stringify(checklistFor({ county: 'Maricopa', state: 'AZ', kind: 'listing', plan: 'flip' } as never))).toContain('unincorporated area of the county (outside city or town limits)');
  });
});

describe('item 10, CX4-F5: packet sections still build for an Arizona court rental before the deed', () => {
  it('no throw', () => {
    const r = seed({ id: 'z', state: 'AZ', kind: 'court', stage: 'owned' }, [row('Sale day', '2026-10-01', true), row('Payment deadline', '2026-10-01', true)], '2026-12-18');
    expect(packetSections(r.d, r.p, r.now).length).toBeGreaterThan(0);
  });
});
