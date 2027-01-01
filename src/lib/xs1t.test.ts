import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import { BeforeYouCommit } from '../components/CalculatorPage';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { azSafeEndWords, certEndNote, dealNextTask, latePayRule, stageHint } from './dealStage';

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
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string, hour = 19) => {
  const clock = `${day}T${String(hour).padStart(2, '0')}:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  const now = new Date(clock); const dd = loadDeals().find((x) => x.id === d.id)!; const p = loadPacket(`analyzed:${d.id}`);
  return { d: dd, p, now, t: dealNextTask(dd, p, now) };
};
const kd = (r: ReturnType<typeof seed>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')?.lines ?? []).join('\n');
const CT = (sale: string, rec: string, end?: Row) => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Certificate of sale recorded', rec, true), end ?? row('Redemption period ends')];
const html = (state: Deal['state'], saleKind: string, plan: string, id = 's') => parse(renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state, saleKind, dealId: id })).replace(/&nbsp;|\u00a0/g, ' '));

// Arizona: sale May 1, 2026; the owner's last day is Sun Nov 1, 2026, so it may run to Mon Nov 2 (A.R.S. 1-243(A), 1-301, 1-303).
describe('item 1 (CL19-2): after “No one redeemed” is marked, the certificate note keeps the safe day', () => {
  const marked = row('Redemption period ends', '', true, 'Me');
  it('Nov 4 and Nov 9: “ended Nov 2, 2026, to be safe* (its last day was Nov 1, 2026), and you marked …” (X1t, CL19-2)', () => {
    for (const day of ['2026-11-04', '2026-11-09']) {
      const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, CT('2026-05-01', '2026-05-05', marked), day);
      expect(certEndNote(r.d, r.now)).toBe(' (the owner’s redemption period ended Nov 2, 2026, to be safe* (its last day was Nov 1, 2026), and you marked that no one redeemed and no later lien creditor still can: the sheriff gives the deed once every redemption period has ended, A.R.S. 12-1286(A))');
    }
  });
  it('the note before the mark names the same day (X1t, CL19-2)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, CT('2026-05-01', '2026-05-05'), '2026-11-04');
    expect(certEndNote(r.d, r.now)).toContain('ended Nov 2, 2026, to be safe* (its last day was Nov 1, 2026); then each later lien creditor');
  });
  it('marked on the day it may still run to: “may run to Nov 2, 2026, today*” (X1t, CL19-2)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, CT('2026-05-01', '2026-05-05', marked), '2026-11-02');
    expect(certEndNote(r.d, r.now)).toBe(' (the owner’s redemption period’s last day, Nov 1, 2026, was a Sunday, a holiday under Arizona law, so it may run to Nov 2, 2026, today*, and you marked that no one redeemed and no later lien creditor still can: the sheriff gives the deed once every redemption period has ended, A.R.S. 12-1286(A))');
  });
  it('a weekday last day, marked: unchanged (X1t, CL19-2)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, CT('2026-05-04', '2026-05-06', marked), '2026-11-09');
    expect(certEndNote(r.d, r.now)).toBe(' (the owner’s redemption period ended Nov 4, 2026, and you marked that no one redeemed and no later lien creditor still can: the sheriff gives the deed once every redemption period has ended, A.R.S. 12-1286(A))');
  });
});

describe('item 2 (CC19-1, CL19-1): a win passed with no payment on record: every sentence about what you paid is “If you paid”', () => {
  const box = (deal: Partial<Deal> & { state: Deal['state']; kind: Deal['kind'] }, dates: Row[] = [row('Sale day', '2026-11-01', true)]) => { seed({ id: 's', stage: 'passed', passedOn: '2027-01-15', ...deal }, dates, '2027-01-20'); return html(deal.state, deal.kind, 'rent').text; };
  const won = { passedFrom: 'won' as const };
  it('AZ court (X1t, CL19-1)', () => {
    const t = box({ state: 'AZ', kind: 'court', ...won });
    expect(t).toContain(/* (X1u, CC20-1: the buy-back price, “If you paid” once) */ 'If you paid, you got a certificate of sale first, and the buy-back price was your price plus 8%, plus the taxes and assessments you paid, with interest (A.R.S. 12-1282, 12-1285), and rents you collected meanwhile were yours, credited against that price; a written demand');
    expect(t).toContain(/* (X1u, CC20-1: the buy-back price, “If you paid” once) */ '(12-1288). The sheriff’s deed could come only after every period (12-1286).');
    expect(t).not.toMatch(/\. The price was your price|\. Rents you collected/);
  });
  it('UT court (X1t, CL19-1)', () => {
    const t = box({ state: 'UT', kind: 'court', ...won });
    expect(t).toContain(/* (X1u, CC20-1: the buy-back price, “If you paid” once) */ 'had 180 days after the sheriff’s sale. If you paid, you got a certificate of sale first, and the buy-back price was your price plus 6%, plus the taxes, assessments, insurance, upkeep and repairs you paid, plus 6%, but only those you recorded notice of with the county recorder (URCP 69C(d), (e)), and rents you collected meanwhile were yours, credited against that price (69C(i));');
    expect(t).not.toContain(/* (X1u, CC20-1: the buy-back price, “If you paid” once) */ 'If you paid, you got a certificate of sale first.');
  });
  it('NV HOA, NV court and IRS (X1t, CL19-1)', () => {
    expect(box({ state: 'NV', kind: 'hoa', ...won })).toContain(/* (X1u, CC20-1: the buy-back price, “If you paid” once) */ 'had 60 days after the HOA sale. If you paid, you got a certificate of sale first, and the buy-back price was your price plus 1% a month, plus the taxes, assessments, payments on liens from before the sale and needed upkeep you paid (NRS 116.31166(3)).');
    expect(box({ state: 'NV', kind: 'court', ...won })).toContain(/* (X1u, CC20-1: the buy-back price, “If you paid” once) */ 'had 1 year after the sheriff’s sale. If you paid, you got a certificate of sale first, and the buy-back price was your price plus 1% a month, plus taxes, assessments and earlier liens you paid (NRS 21.200, 21.210).');
    expect(box({ state: 'NV', kind: 'irs', ...won })).toContain(/* (X1u, CC20-1: the buy-back price, “If you paid” once) */ 'had 180 days after the IRS sale. If you paid, you got a certificate of sale first, and the buy-back price was your price plus 20% a year, compounded daily (26 U.S.C. 6337(b), 6622).');
  });
  it('NV tax: the SID payment too (X1t, CL19-1)', () => {
    const t = box({ state: 'NV', kind: 'taxSale', ...won });
    expect(t).toContain('but if you paid, a suit to recover it could be brought');
    expect(t).toContain(/* (X1u, CC20-1) */ 'certificate of sale, then, if you paid the price, you also had to pay the city, town or county what was owed within 20 days after the sale, or the sale was void and the Treasurer could keep up to 10% of what you paid (NRS 361.595(6)).');
  });
  it('TX tax: the purchaser’s deed, and the price only if you paid (X1t, CC19-1)', () => {
    const t = box({ state: 'TX', kind: 'taxSale', ...won });
    expect(t).toContain(/* (X1u, CC20-1: the buy-back price, “If you paid” once) */ 'or else 180 days, counted from the day the purchaser’s deed was recorded. If you paid, you got the deed first, and the buy-back price was your price plus the recording fee and the taxes and costs you paid');
    expect(t).not.toContain('your deed was recorded');
    expect(t).toContain(/* (X1u, CC20-1: the buy-back price, “If you paid” once) */ '(Tax Code 34.21).');
    expect(t).not.toContain('If you paid, you got the deed first.');
  });
  it('CA tax: the rescission refund (X1t, CL19-1)', () => {
    expect(box({ state: 'CA', kind: 'taxSale', ...won })).toContain('The board could also rescind the sale; if you paid, you then got back only the price plus county interest');
  });
  it('a win marked paid and a deal owned keep the plain words (X1t, CL19-1)', () => {
    const paid = [row('Sale day', '2026-11-01', true), row('Payment deadline', '2026-11-01', true)];
    expect(box({ state: 'AZ', kind: 'court', ...won }, paid)).toContain('. The price was your price plus 8%, plus the taxes and assessments you paid, with interest (A.R.S. 12-1282, 12-1285). Rents you collected meanwhile were yours,');
    expect(box({ state: 'UT', kind: 'court', passedFrom: 'owned' })).toContain('had 180 days after the sheriff’s sale, at your price plus 6%,');
    expect(box({ state: 'NV', kind: 'hoa', passedFrom: 'owned' })).toContain('had 60 days after the HOA sale, at your price plus 1% a month,');
    expect(box({ state: 'TX', kind: 'taxSale', passedFrom: 'owned' })).toContain('counted from the day your deed was recorded. The price was your price plus');
    expect(box({ state: 'NV', kind: 'taxSale', passedFrom: 'owned' })).toContain('certificate of sale, you had to pay the city, town or county');
    expect(box({ state: 'CA', kind: 'taxSale', passedFrom: 'owned' })).toContain('rescind the sale; you then got back only');
  });
  it('no “you paid”, “you collected” or “your deed” before an “If you paid” in an unpaid win’s box (X1t, CL19-1)', () => {
    for (const [st, kind] of [['NV', 'court'], ['NV', 'hoa'], ['NV', 'irs'], ['NV', 'taxSale'], ['AZ', 'court'], ['UT', 'court'], ['TX', 'taxSale'], ['TX', 'hoa'], ['CA', 'taxSale'], ['CA', 'hoa'], ['CA', 'trustee']] as const) {
      const t = box({ state: st, kind, ...won });
      for (const s of t.split(/(?<=\.)\s+(?=[A-Z])/)) if (/\byou (paid|collected)\b|\byour deed\b/.test(s)) expect(s, `${st} ${kind}: ${s}`).toMatch(/if you paid/i);
    }
  });
});

describe('item 3 (CC19-2): Arizona court win with no payment row: the law’s deadline (A.R.S. 12-1624)', () => {
  it('the step (X1t, CC19-2)', () => {
    for (const day of [/* (X1u, CL20-1: Jan 6 is inside the 5 working days, to Jan 12, so it asks only after; xs1u.test.ts pins Jan 5–12) */ '2027-01-13', '2027-01-20']) {
      const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true)], day);
      expect(r.t.label).toBe(/* (X1v, CL21-6: the day that passed is named) */ 'Did you pay for 7 Elm St? The payment was due by Jan 12, 2027*, the 5th working day after the sale (A.R.S. 12-1624). An Arizona sheriff’s sale is paid in full, with the statutory fees, within 5 working days after the sale, unless the sheriff agrees in writing to more time (A.R.S. 12-1624). If you haven’t paid, contact the sheriff’s civil office and an attorney today. If the sheriff agreed in writing to a later deadline, enter it as the Payment deadline in Key dates.');
      expect(r.t.label).not.toMatch(/seller sets|sale notice\*/);
    }
  });
  it('the rule, and other sales unchanged (X1t, CC19-2)', () => {
    expect(latePayRule({ kind: 'court', state: 'AZ' })).toBe('An Arizona sheriff’s sale is paid in full, with the statutory fees, within 5 working days after the sale, unless the sheriff agrees in writing to more time (A.R.S. 12-1624)');
    expect(latePayRule({ kind: 'court', state: 'UT' })).toBe('The seller sets the payment deadline, usually in the sale notice*');
    expect(latePayRule({ kind: 'hoa', state: 'AZ' })).toBe('The seller sets the payment deadline, usually in the sale notice*');
  });
});

describe('item 4 (CC19-3): Arizona Owned stage line before a Sunday last day', () => {
  it('Oct 30 and Nov 1: both days, as the certificate note and the step (X1t, CC19-3)', () => {
    for (const day of ['2026-10-30', '2026-11-01']) {
      const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned' }, CT('2026-05-01', '2026-05-05'), day);
      const words = 'Nov 1, 2026, a Sunday (a holiday under Arizona law), or the next business day, Nov 2, 2026, if A.R.S. 1-303 applies*';
      expect(stageHint('owned', r.d)).toBe(`You hold a certificate of sale, not the deed: the owner’s redemption period runs until ${words}, then each later lien creditor may redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)). Repairs or a sale before the deed put that money at risk if someone redeems.*`);
      expect(certEndNote(r.d, r.now)).toContain(`runs until ${words}`);
      expect(r.t.label).toContain(`until ${words}`);
    }
  });
  it('a weekday last day keeps “ends” (X1t, CC19-3)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned' }, CT('2026-05-04', '2026-05-06'), '2026-10-30');
    expect(stageHint('owned', r.d)).toMatch(/^You hold a certificate of sale, not the deed: the owner’s redemption period ends Nov 4, 2026, then each later lien creditor/);
  });
});

describe('item 5 (T19-1): a typed end earlier than the law’s Sunday end: the Key dates row waits too', () => {
  const rows = [row('Sale day', '2026-08-14', true), row('Payment deadline', '2026-08-14', true), row('Certificate of sale recorded', '2026-08-17', true), row('Redemption period ends', '2027-02-12')];
  it('Feb 15, 2027 (Presidents’ Day): “may still run to Feb 16, 2027”, as Next and the step (X1t, T19-1)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned' }, rows, '2027-02-15');
    const k = kd(r);
    expect(k).toContain('Feb 12, 2027: Redemption period ends (the date you entered; someone could redeem until Feb 14, 2027, the law’s end after this sale) — may still run to Feb 16, 2027: see Your next action');
    expect(k).not.toContain('ended: ask whether anyone redeemed');
    expect(k).toContain('Next: the owner’s redemption period may still run to Feb 16, 2027: see Your next action.');
    expect(r.t.label).toMatch(/^Wait until after Feb 16, 2027, to ask whether anyone redeemed 7 Elm St/);
  });
  it('after Feb 16: “ended … (Feb 16, 2027, to be safe*)”, as Next and the step (X1t, T19-1)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned' }, rows, '2027-02-18');
    const k = kd(r);
    expect(k).toContain('Feb 12, 2027: Redemption period ends (the date you entered; someone could redeem until Feb 14, 2027, the law’s end after this sale) — ended 2 days ago (Feb 16, 2027, to be safe*): see Your next action');
    expect(r.t.label).toContain('(Feb 16, 2027, to be safe*; its last day was Feb 14, 2027)');
  });
  it('a typed end on a weekday law end: unchanged (X1t, T19-1)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned' }, [...rows.slice(0, 3), row('Redemption period ends', '2027-02-10')], '2027-02-11');
    expect(kd(r)).toContain('Feb 10, 2027: Redemption period ends (the date you entered; someone can redeem until Feb 14, 2027, the law’s end after this sale)');
  });
});

// Utah: sale May 5, 2026 + 180 days = Sun Nov 1, 2026 (URCP 69C(d)); Utah Code 68-3-7(2) moves a Saturday, Sunday or holiday end.
describe('item 6 (Utah owner note): a Utah court sale’s closed last day on the certificate note, the stage line and Analyze', () => {
  const UT = (end?: Row) => CT('2026-05-05', '2026-05-08', end);
  it('before it: both days (X1t)', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned' }, UT(), '2026-10-30');
    expect(certEndNote(r.d, r.now)).toBe(' (the redemption period runs until Nov 1, 2026, a Sunday, or the next business day, Nov 2, 2026, if Utah Code 68-3-7(2) applies*)');
    expect(stageHint('owned', r.d)).toBe('You hold a certificate of sale, not the deed: the redemption period runs until Nov 1, 2026, a Sunday, or the next business day, Nov 2, 2026, if Utah Code 68-3-7(2) applies*. Remodeling or a sale before the deed puts that money at risk if someone redeems.*');
    expect(r.t.label).toBe('Wait out 7 Elm St’s redemption period until Nov 1, 2026, a Sunday, or the next business day, Nov 2, 2026, if Utah Code 68-3-7(2) applies*');
  });
  it('the day it may run to (X1t)', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned' }, UT(), '2026-11-02');
    expect(certEndNote(r.d, r.now)).toBe(' (the redemption period’s last day, Nov 1, 2026, was a Sunday, so it may run to Nov 2, 2026, today*)');
  });
  it('after it: “ended Nov 2, 2026, to be safe*”, on the note, the stage line, Analyze and the step (X1t)', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned' }, UT(), '2026-11-04');
    expect(certEndNote(r.d, r.now)).toBe(' (the redemption period ended Nov 2, 2026, to be safe* (its last day was Nov 1, 2026))');
    expect(stageHint('owned', r.d)).toBe('The redemption period ended on Nov 2, 2026, to be safe* (its last day was Nov 1, 2026): find out whether anyone redeemed, then get the deed.');
    expect(azSafeEndWords({ id: 'u', state: 'UT', kind: 'court' }, r.now)).toBe('Nov 2, 2026, to be safe* (its last day was Nov 1, 2026)');
    expect(r.t.label).toContain('(Nov 2, 2026, to be safe*; its last day was Nov 1, 2026)');
    expect(kd(r)).toContain('Next: the redemption period ended 2 days ago (Nov 2, 2026, to be safe*): see Your next action.');
  });
  it('marked “No one redeemed”: the same safe day (X1t)', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned' }, UT(row('Redemption period ends', '', true, 'Me')), '2026-11-04');
    expect(certEndNote(r.d, r.now)).toBe(' (the redemption period ended Nov 2, 2026, to be safe* (its last day was Nov 1, 2026))');
  });
  it('a weekday Utah end, and other states: unchanged (X1t)', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned' }, CT('2026-05-07', '2026-05-09'), '2026-10-30');
    expect(certEndNote(r.d, r.now)).toBe(' (the redemption period ends Nov 3, 2026)');
    expect(stageHint('owned', r.d)).toMatch(/^You hold a certificate of sale, not the deed: the redemption period ends Nov 3, 2026\. /);
    const n = seed({ id: 'n', state: 'NV', kind: 'court', stage: 'owned' }, CT('2025-11-01', '2025-11-03'), '2026-10-30');
    expect(certEndNote(n.d, n.now)).toBe(' (the redemption period ends Nov 1, 2026)');
  });
});
