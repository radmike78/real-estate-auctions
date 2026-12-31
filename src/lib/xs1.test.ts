import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, packetSections, savePacket, txRedemption, type PacketData } from './dealPacket';
import { certificateFirst, dayOf, dealNextTask, redemptionEnd, rentWaitsForDeed, sellerShort, stageHint, stageLabel, stageOf, stageTasks, stateEndNote, stateNextDay, txRedemptionEnd } from './dealStage';
import { BeforeYouCommit } from '../components/CalculatorPage';
import { saleDocsFor } from './saleDocs';
import { STATE_GUIDES } from './stateGuides';
import { azHoliday, txHoliday, utHoliday } from './time';

// xs1: the Nevada (and California) fixes carried to every covered state, each by its own law: E1 Arizona and Utah court
// sales (certificate first), E2 Texas tax and HOA redemption after the deed, E3 the IRS 1-month rule everywhere, E4 "Did you
// pay…?" everywhere, E5 no-redemption wording, E6 the Arizona lien payoff, E7 redeemed after the reader sold, E8 Analyze's
// buy-back lines, E10 the Texas rescission window, E11 office names, E12 First Look exclusions, E13 the bank addendum,
// E14 the real button's name, E15 weekend and holiday ends, E16 Texas Mountain-time counties, E18 the Arizona lien label.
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
const labels = (r: ReturnType<typeof seed>, st?: string) => stageTasks(r.d, (st ?? stageOf(r.d)) as Deal['stage'] & string, r.p, r.now).map((t) => t.label);
const buttons = (r: ReturnType<typeof seed>) => [r.t.advance?.label, r.t.advance2?.label, r.t.tick?.label].filter(Boolean);
/** A rule saved in Fix and sell, as Fix and sell saves it. */
const pick = (id: string, st: string, kind: string, key: string, nums: Record<string, number>) => ({ [`fsf.bid.analyzed-${id}.v1`]: { redemptionMonths: 0, redemptionRatePct: 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, ...nums }, [`fsf.bid.analyzed-${id}.v1.typed.v1`]: [`rulePick_${st}_${kind}_${key}`] });
const sale = (d = '2026-06-01') => [row('Sale day', d, true), row('Payment deadline', d, true)];
const box = (state: Deal['state'], saleKind: string, dealId?: string) => renderToStaticMarkup(createElement(BeforeYouCommit, { plan: 'flip', state, saleKind, dealId }));

describe('E1: Arizona and Utah court sales give a certificate of sale first', () => {
  it('Arizona: 6 months, the junior creditors’ 5-day periods, the deed only after all of them', () => {
    const r = seed({ id: 'a1', kind: 'court', state: 'AZ', stage: 'closed' }, [...sale(), row('Certificate of sale recorded', '2026-06-05', true)], '2026-09-10');
    expect(certificateFirst(r.d)).toBe(true);
    expect(redemptionEnd(r.d, r.p)).toBe('2026-12-01');
    expect(stageLabel('closed', r.d)).toBe('Certificate of sale recorded');
    const wait = stageTasks(r.d, 'closed', r.p, r.now).find((t) => t.key === 'redemption-wait')!;
    expect(wait.label).toBe('Wait out 7 Elm St’s redemption period (ends Dec 1, 2026, 6 months after the sale; confirm with whoever ran the sale)');
    expect(wait.produces).toContain('each later lien creditor (a creditor whose lien came after the judgment) may redeem, one after another, in a 5-day turn each (12-1282(C)), and the sheriff gives the deed only after all of them (12-1286(A))'); // (X1r, CL17-2: one name for the later lien creditors)
    expect(stageTasks(r.d, 'closed', r.p, r.now).find((t) => t.key === 'deed')!.produces).toContain('Once every redemption period has ended, the later lien creditors’ 5-day turns included, you hand the sheriff your original certificate of sale, and the sheriff signs the deed'); // (X1q, CC16-4: the sheriff records the original, A.R.S. 12-1286(B); X1r, CL17-2: one hand-over)
  });
  it('Arizona: the 30-day rule picked in Fix and sell; “No redemption” turns it off', () => {
    const ab = seed({ id: 'a2', kind: 'court', state: 'AZ', stage: 'closed', plan: 'flip' }, [...sale(), row('Certificate of sale recorded', '2026-06-05', true)], '2026-06-10', pick('a2', 'AZ', 'court', 'azJudicialAbandoned', { redemptionMonths: 1, redemptionRatePct: 8, redemptionFlat: 1 }));
    expect(redemptionEnd(ab.d, ab.p)).toBe('2026-07-01');
    const none = seed({ id: 'a3', kind: 'court', state: 'AZ', stage: 'closed', plan: 'flip' }, [...sale(), row('Deed or certificate recorded', '2026-06-05', true)], '2026-06-10', pick('a3', 'AZ', 'court', 'none', {}));
    expect(certificateFirst(none.d)).toBe(false);
    expect(stageLabel('closed', none.d)).toBe('Deed recorded');
  });
  it('Arizona payoff: price plus 8%, taxes and assessments with interest; the sheriff may hold it', () => {
    const r = seed({ id: 'a4', kind: 'court', state: 'AZ', stage: 'closed' }, [...sale(), row('Certificate of sale recorded', '2026-06-05', true), row('Redemption money collected', '', false, 'x')], '2026-09-10');
    expect(r.t.key).toBe('payoff');
    expect(r.t.produces).toContain('your price plus 8%, plus the taxes and assessments you paid after the sale, with interest (A.R.S. 12-1285(A))');
    expect(r.t.produces).toContain('or pays the sheriff who made the sale (A.R.S. 12-1285(B))');
  });
  it('Utah: 180 days, notice recorded or it isn’t repaid, rents from the sale', () => {
    const r = seed({ id: 'u1', kind: 'court', state: 'UT', stage: 'closed' }, [...sale(), row('Deed or certificate recorded', '2026-06-05', true)], '2026-09-10');
    expect(certificateFirst(r.d)).toBe(true);
    expect(redemptionEnd(r.d, r.p)).toBe('2026-11-28');
    const wait = stageTasks(r.d, 'closed', r.p, r.now).find((t) => t.key === 'redemption-wait')!;
    expect(wait.produces).toContain('only with that notice recorded; without it, they aren’t repaid, URCP 69C(e)');
    expect(wait.produces).toContain('credited against the redemption price, 69C(i)');
    // (Utah gives the purchaser the rents from the sale, so the rent record doesn't wait for the deed.)
    expect(rentWaitsForDeed(r.d)).toBe(false);
    // (X1c, CX3-F1: nor an Arizona one: A.R.S. 12-1288(A) gives the purchaser the rents too, credited against the redemption money.)
    expect(rentWaitsForDeed({ ...r.d, state: 'AZ' })).toBe(false);
    expect(dateGuide(r.d).find((g) => g.what === 'Certificate of sale recorded')?.why).toBe('Utah Rule of Civil Procedure 69B(i)');
  });
  it('a saved “Deed or certificate recorded” row counts as the certificate row (no row renamed)', () => {
    const r = seed({ id: 'u2', kind: 'court', state: 'UT', stage: 'contract' }, [...sale(), row('Deed or certificate recorded', '2026-06-05', true)], '2026-06-10');
    expect(loadPacket('analyzed:u2').dates.map((x) => x.what)).toContain('Deed or certificate recorded');
    expect(r.t.label).toMatch(/certificate of sale for 7 Elm St is recorded: mark it/);
  });
  it('E15: Utah and Arizona closed last days', () => {
    expect(stateNextDay('UT', '2026-12-05')).toBe('2026-12-07'); // Saturday
    expect(stateNextDay('UT', '2026-07-24')).toBe('2026-07-27'); // Pioneer Day, a Friday
    expect(stateNextDay('AZ', '2026-12-05')).toBe(''); // a Saturday isn't an Arizona holiday
    expect(stateNextDay('AZ', '2026-12-06')).toBe('2026-12-07'); // Sunday
    expect(utHoliday(new Date('2026-04-03T12:00:00'))).toBe(true); // Good Friday
    expect(azHoliday(new Date('2026-10-12T12:00:00'))).toBe(true); // Columbus Day
    expect(stateEndNote('UT', '2026-12-05', '2026-12-06')).toContain('Utah Code 68-3-7(2)');
    expect(stateEndNote('UT', '2026-12-05', '2026-12-06')).toMatch(/legal question\*\.$/);
  });
});

describe('E2: Texas tax and HOA sales: the deed first, then the owner’s redemption period', () => {
  it('tax sale: 2 years from the deed’s recording, the wait step and its button; still “You own it”', () => {
    const r = seed({ id: 't1', kind: 'taxSale', state: 'TX', stage: 'owned' }, [...sale(), row('Deed or certificate recorded', '2026-06-20', true), row('Redemption period ends')], '2026-09-10');
    expect(txRedemption(r.d)).toBe(true);
    expect(txRedemptionEnd(r.d, r.p).end).toBe('2028-06-20');
    expect(r.t.label).toBe('You own 7 Elm St, but the former owner can redeem it until Jun 20, 2028 (2 years after your deed was recorded)');
    expect(r.t.label).not.toContain('certificate');
    expect(buttons(r)).toContain('Someone redeemed it: collect the payoff');
    expect(r.t.produces).toContain('only the repairs a code, an ordinance or an existing lease requires');
  });
  it('tax sale: a weekend end moves to the next business day, asterisked (Gov. Code 311.014(b))', () => {
    const r = seed({ id: 't2', kind: 'taxSale', state: 'TX', stage: 'owned' }, [row('Sale day', '2024-06-01', true), row('Payment deadline', '2024-06-01', true), row('Deed or certificate recorded', '2024-06-20', true), row('Redemption period ends')], '2026-09-10');
    expect(txRedemptionEnd(r.d, r.p)).toMatchObject({ last: '2026-06-20', end: '2026-06-22' });
    expect(r.t.label).toMatch(/^Ask whether anyone redeemed 7 Elm St: its redemption period ended Jun 22, 2026, to be safe\*; its last day was Jun 20, 2026\. Ask the county tax assessor-collector/); // (X1f, CLX5-6; X1g, CLX6-3: action first)
    expect(buttons(r)).toEqual(['Someone redeemed it: collect the payoff', 'No one redeemed: mark it handled']);
    expect(txHoliday(new Date('2026-03-02T12:00:00'))).toBe(true); // Texas Independence Day
  });
  it('tax sale redeemed: the Texas payoff, and the property goes back', () => {
    const r = seed({ id: 't3', kind: 'taxSale', state: 'TX', stage: 'closed' }, [...sale(), row('Deed or certificate recorded', '2026-06-20', true), row('Redemption money collected', '', false, 'x')], '2026-09-10');
    expect(r.t.key).toBe('payoff');
    expect(r.t.produces).toContain('plus a premium of 25% in the first year or 50% in the second (Tax Code 34.21(a), (e), (g))');
    expect(r.t.produces).toContain('who pays you on demand (Tax Code 34.21(f), (f-1))');
    expect(stageLabel('closed', r.d)).toBe('Redeemed: collecting the payoff');
    expect(stageHint('closed', r.d)).toContain('the former owner gets the property back');
  });
  it('HOA sale: the latest end (30 + 180 days), no sale to anyone but the owner meanwhile; condo 90 days', () => {
    const r = seed({ id: 't4', kind: 'hoa', state: 'TX', stage: 'closed' }, [...sale(), row('Deed or certificate recorded', '2026-06-05', true)], '2026-09-10');
    const w = stageTasks(r.d, 'closed', r.p, r.now).find((t) => t.key === 'redemption-wait')!;
    expect(w.label).toContain('until Dec 28, 2026');
    expect(w.produces).toContain('you can’t sell it to anyone but a redeeming owner (209.011(c))');
    const c = seed({ id: 't5', kind: 'hoa', state: 'TX', stage: 'closed', plan: 'flip' }, [...sale(), row('Deed or certificate recorded', '2026-06-05', true)], '2026-06-10', pick('t5', 'TX', 'hoa', 'txHoaCondo', { redemptionMonths: 3, redemptionRatePct: 6 }));
    expect(txRedemptionEnd(c.d, c.p).end).toBe('2026-08-31');
    // (A condominium sale: the last sentence of Property Code 82.113(g) bars a transfer during the period too.)
    const cw = stageTasks(c.d, 'closed', c.p, c.now).find((t) => t.key === 'redemption-wait')!;
    expect(cw.produces).toContain('you can’t sell it to anyone but a redeeming owner (82.113(g))');
  });
});

describe('E3, E4: an unpaid win past its sale day asks “Did you pay…?” in every state', () => {
  it('IRS (federal) in every state', () => {
    for (const st of ['CA', 'AZ', 'UT', 'TX'] as const) {
      const r = seed({ id: `i${st}`, kind: 'irs', state: st, stage: 'contract', plan: 'flip' }, [row('Sale day', '2026-12-01', true), row('Payment deadline')], '2026-12-10');
      expect(r.t.label, st).toContain('contact the IRS sale officer named in the notice today (26 U.S.C. 6335(e))');
      expect(buttons(r), st).toContain('I didn’t pay in time: mark it passed');
    }
  });
  it('each state’s trustee rule; a neutral asterisked line elsewhere', () => {
    const want: Record<string, string> = { AZ: '(A.R.S. 33-811(A))', UT: '(Utah Code 57-1-27(1)(j))', TX: '(Property Code 51.0075(f))', CA: 'The seller sets the payment deadline, usually in the sale notice*' };
    for (const st of ['CA', 'AZ', 'UT', 'TX'] as const) {
      const r = seed({ id: `p${st}`, kind: 'trustee', state: st, stage: 'contract', plan: 'flip' }, [row('Sale day', '2026-12-01', true), row('Payment deadline')], '2026-12-10');
      expect(r.t.label, st).toMatch(/^Did you pay for 7 Elm St\? /);
      expect(r.t.label, st).toContain(want[st]);
      expect(buttons(r), st).toContain('I didn’t pay in time: mark it passed');
    }
    const ut = seed({ id: 'pu', kind: 'court', state: 'UT', stage: 'contract', plan: 'flip' }, [row('Sale day', '2026-12-01', true), row('Payment deadline')], '2026-12-10');
    expect(ut.t.label).toContain('(URCP 69B(f))');
  });
  it('a typed future Payment deadline still holds the question back', () => {
    const r = seed({ id: 'pf', kind: 'trustee', state: 'AZ', stage: 'contract', plan: 'flip' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-20')], '2026-12-10');
    expect(r.t.label).not.toMatch(/^Did you pay/);
  });
  it('Arizona tax lien: the treasurer’s time within 15 days, then the question (A.R.S. 42-18116)', () => {
    const early = seed({ id: 'l1', kind: 'lien', state: 'AZ', stage: 'contract', plan: 'lien' }, [row('Sale day', '2026-12-01', true), row('Payment deadline')], '2026-12-06');
    expect(early.t.label).toMatch(/^Pay for 7 Elm St at the time the county treasurer sets, within 15 days after the sale closes \(A\.R\.S\. 42-18116\(A\)\)/);
    expect(stageLabel('contract', early.d)).toBe('Won: paying for the certificate'); // E18
    const late = seed({ id: 'l2', kind: 'lien', state: 'AZ', stage: 'contract', plan: 'lien' }, [row('Sale day', '2026-11-16', true), row('Payment deadline')], '2026-12-10');
    expect(late.t.label).toMatch(/^Did you pay for 7 Elm St\? /);
    expect(buttons(late)).toContain('I didn’t pay in time: mark it passed');
  });
});

describe('E5, E10, E11: no-redemption wording, the Texas rescission window, office names', () => {
  it('trustee sales with no owner redemption, and a Utah tax sale', () => {
    for (const st of ['AZ', 'UT', 'TX'] as const) {
      const r = seed({ id: `n${st}`, kind: 'trustee', state: st, stage: 'closed' }, [row('Sale day', '2026-06-01', true), row('Payment deadline', '2026-06-01', true), row('Deed recorded', '2026-06-03', true)], '2026-12-05');
      expect(stageHint('closed', r.d), st).toBe('The deed is yours: check possession and title before you remodel. If the sale wiped out a junior federal tax lien, the United States could redeem until Sep 29, 2026 (120 days after the sale, 26 U.S.C. 7425(d)), and that time has passed.'); // (X1c, CX3-F6)
      expect(labels(r, 'closed'), st).toContain('Check possession and title insurance for 7 Elm St before you remodel');
    }
    const ut = seed({ id: 'nt', kind: 'taxSale', state: 'UT', stage: 'closed' }, [...sale('2026-05-20'), row('Deed or certificate recorded', '2026-08-01', true)], '2026-12-05');
    expect(stageTasks(ut.d, 'closed', ut.p, ut.now).find((t) => t.key === 'before-remodel')!.produces).toContain('Utah Code 59-2-1346(1)');
  });
  it('Texas trustee: 15 days after the sale (Property Code 51.016)', () => {
    const r = seed({ id: 'r1', kind: 'trustee', state: 'TX', stage: 'closed', plan: 'flip' }, [...sale('2026-12-01'), row('Rescission window ends'), row('Deed recorded', '2026-12-03', true)], '2026-12-05');
    expect(stageHint('closed', r.d)).toContain('can rescind the sale until Dec 16, 2026');
    expect(labels(r, 'closed')).toContain('Wait out 7 Elm St’s rescission window (ends Dec 16, 2026, 15 days after the sale; Property Code 51.016)');
  });
  it('office names', () => {
    expect(sellerShort('taxSale', 'UT')).toBe('the county auditor');
    expect(sellerShort('taxSale', 'TX')).toBe('the sheriff or constable who ran the sale');
    expect(sellerShort('hoa', 'TX')).toBe('the HOA’s attorney or trustee named on the notice');
    expect(sellerShort('taxSale', 'NV')).toBe('the Treasurer');
  });
});

describe('E6, E7, E14: the Arizona lien payoff; redeemed after the reader sold; the real button', () => {
  it('Arizona lien: “The owner paid” and the county treasurer’s payoff (A.R.S. 42-18155(A))', () => {
    const r = seed({ id: 'z1', kind: 'lien', state: 'AZ', stage: 'closed', plan: 'lien' }, [row('Sale day', '2026-02-01', true), row('Payment deadline', '2026-02-02', true)], '2026-12-10');
    expect(buttons(r)).toContain('The owner paid for 7 Elm St: collect it from the county treasurer');
    const paid = seed({ id: 'z2', kind: 'lien', state: 'AZ', stage: 'owned', plan: 'lien' }, [row('Sale day', '2026-02-01', true), row('Payment deadline', '2026-02-02', true), row('Redemption money collected', '', false, 'x')], '2026-12-10');
    expect(paid.t.produces).toContain('on demand when you surrender the certificate of purchase (A.R.S. 42-18155(A))');
  });
  it('sold, then redeemed: settle the money in every state, keeping each state’s mechanics', () => {
    for (const [st, kind, how] of [['NV', 'court', '(NRS 21.230)'], ['NV', 'hoa', '(NRS 116.31166(3))'], ['TX', 'irs', '(26 U.S.C. 6337(b)(2))'], ['AZ', 'court', '(A.R.S. 12-1285(B))']] as const) {
      const own = { 'deedowl.owned.v1': { s: { boughtOn: '2026-06-01', months: [], sold: { on: '2026-09-01', price: 300000 } } } };
      const r = seed({ id: 's', kind, state: st, stage: 'closed', plan: 'flip' }, [...sale(), row('Certificate of sale recorded', '2026-06-05', true), row('Redemption money collected', '', false, 'x')], '2026-12-10', own);
      expect(r.t.label, st + kind).toMatch(/^Settle the redemption money for 7 Elm St\. Someone redeemed it after you sold it on Sep 1, 2026: ask your attorney now/);
      expect(r.t.produces, st + kind).toContain(how);
      expect(stageLabel('closed', r.d), st + kind).toBe('Redeemed: settling the money');
      expect(packetSections(r.d, r.p, r.now).find((x) => x.key === 'cash')!.lines[0], st + kind).toMatch(/^This property was redeemed after you sold it/);
    }
  });
  it('the deed step names the real button; unsold Nevada keeps its payoff words', () => {
    const r = seed({ id: 'b1', kind: 'court', state: 'NV', stage: 'closed' }, [...sale(), row('Certificate of sale recorded', '2026-06-05', true)], '2026-09-10');
    const deed = stageTasks(r.d, 'closed', r.p, r.now).find((t) => t.key === 'deed')!;
    expect(deed.produces).toContain('press “Someone redeemed it: collect the payoff”');
    expect(deed.produces).not.toContain('“It was redeemed”');
  });
});

describe('E8, E12, E13, E16: Analyze, guides, documents, the day', () => {
  it('Analyze names each state’s own buy-back rule', () => {
    expect(box('UT', 'trustee')).toContain('(Utah Code 57-1-28(3))');
    expect(box('TX', 'trustee')).toContain('No owner buy-back after a Texas mortgage foreclosure*,');
    expect(box('UT', 'court')).toContain('only those you record notice of with the county recorder (URCP 69C(d), (e))');
    expect(box('TX', 'taxSale')).toContain('(Tax Code 34.21)');
    expect(box('UT', 'taxSale')).toContain('(Utah Code 59-2-1346(1))');
    expect(box('NV', 'court')).toContain('has 1 year after a sheriff’s sale');
  });
  it('HomeSteps First Look exclusions in Arizona, Utah and Texas', () => {
    for (const st of ['AZ', 'UT', 'TX']) expect(JSON.stringify(STATE_GUIDES.filter((g) => g.state === st)), st).toContain('First Look doesn’t cover multi-family homes, vacant land or homes with known extreme environmental conditions');
  });
  it('the bank addendum cites Nevada’s law only on Nevada documents', () => {
    expect(JSON.stringify(saleDocsFor('reo', 'NV'))).toContain('NRS 113.150(6)');
    for (const st of ['AZ', 'UT'] as const) expect(JSON.stringify(saleDocsFor('reo', st)), st).not.toContain('NRS 113.150(6)');
  });
  it('El Paso and Hudspeth counties keep Mountain time', () => {
    const at = new Date('2026-12-11T06:30:00Z'); // 12:30 a.m. in Houston, 11:30 p.m. in El Paso
    expect(dayOf({ state: 'TX', county: 'Harris' }, at)).toBe('2026-12-11');
    expect(dayOf({ state: 'TX', county: 'El Paso' }, at)).toBe('2026-12-10');
  });
});

describe('T35-F1, T35-F2: the download names Key dates; Undo puts the deal back where it was', () => {
  it('the download says where to mark the row; the page keeps “here”', () => {
    const own = { 'deedowl.owned.v1': { k: { boughtOn: '2025-12-02', months: [], sold: { on: '2026-06-01', price: 300000 } } } };
    const r = seed({ id: 'k', kind: 'court', state: 'CA', stage: 'passed' }, [...sale('2025-12-01'), row('Notice of sale: sold subject to redemption', '2025-12-07', true, 'The notice of sale'), row('Certificate of sale recorded', '2025-12-05', true), row('Redemption money collected', '', false, 'x')], '2026-12-19', own);
    const page = packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')!.lines;
    expect(page).toContain('Next: settle the redemption money, then mark “Redemption money settled” handled here.');
    const file = dealPacketText(r.d, r.p, r.now);
    expect(file).toContain('Next: settle the redemption money, then mark “Redemption money settled” handled in its deal packet’s Key dates.');
    expect(file).not.toContain('handled here.');
  });
  it('Undo returns to the stage saved on the redemption row (Owned), in any state; old rows keep the old rule', () => {
    for (const st of ['CA', 'NV', 'AZ'] as const) {
      const r = seed({ id: 'u', kind: 'court', state: st, stage: 'closed' }, [...sale(), row('Certificate of sale recorded'), { ...row('Redemption money collected', '', false, 'x'), from: 'owned' }], '2026-09-10');
      expect(r.t.key, st).toBe('payoff');
      expect(r.t.undo?.then, st).toBe('owned');
    }
    const old = seed({ id: 'v', kind: 'court', state: 'NV', stage: 'closed' }, [...sale(), row('Certificate of sale recorded'), row('Redemption money collected', '', false, 'x')], '2026-09-10');
    expect(old.t.undo?.then).toBe('contract');
  });
});

describe('C35-F1: the California HOA hedge covers the day an end moves to', () => {
  it('names the moved-to day too (CA only)', () => {
    const r = seed({ id: 'h', kind: 'hoa', state: 'CA', stage: 'closed' }, [...sale('2026-09-05'), row('Certificate of sale recorded', '2026-09-08', true)], '2026-10-10');
    const w = stageTasks(r.d, 'closed', r.p, r.now).map((t) => `${t.label} ${t.produces}`).join(' ') + r.t.label;
    expect(w).toContain('if the end, or the day it would move to, falls on one, it may move later, so confirm it with whoever ran the sale*');
    const nv = seed({ id: 'h2', kind: 'hoa', state: 'NV', stage: 'closed' }, [...sale('2026-09-05'), row('Certificate of sale recorded', '2026-09-08', true)], '2026-10-10');
    expect(JSON.stringify(stageTasks(nv.d, 'closed', nv.p, nv.now)) + nv.t.label).not.toContain('Lunar New Year');
  });
});
