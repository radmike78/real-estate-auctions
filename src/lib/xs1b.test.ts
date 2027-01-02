import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { dealPacketText, EMPTY_PACKET, loadPacket, savePacket, type PacketData } from './dealPacket';
import { azutMoveRuns, azutRunsWords, dealNextTask, moveRiskWords, stageHint, stageOf, stageTasks } from './dealStage';

// X1b: the carried fixes finished in every state. TX1-F1 "Did you pay…?" on a dated payment deadline that has passed;
// TX1-F2 an Arizona or Utah court sale's redemption end on a closed day tells one story (as California's); TX1-F3 a deal sold
// while its redemption period runs keeps the attorney step and the redemption's answer; TX1-F4 a sold Texas tax or HOA deal
// reaches its redemption flow; TX1-F5 Utah's "Where it stands" caution follows URCP 69C(e).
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
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  const now = new Date(clock); const dd = loadDeals()[0]; const p = loadPacket(`analyzed:${d.id}`);
  return { d: dd, p, now, t: dealNextTask(dd, p, now) };
};
const PASS = 'I didn’t pay in time: mark it passed';
const SETTLE = 'Someone redeemed it after I sold it: settle the money';
const sold = (on = '2026-07-10') => ({ 'deedowl.owned.v1': { a: { boughtOn: '2026-06-01', months: [], sold: { on, price: 300000 } } } });
const soldDates = (st: string, kind: string, sale = '2026-06-01'): Row[] => { const tx = st === 'TX' && (kind === 'taxSale' || kind === 'hoa'); return [row('Sale day', sale, true), row('Payment deadline', sale, true), row(tx ? 'Deed or certificate recorded' : kind === 'irs' ? 'Certificate of sale received' : 'Certificate of sale recorded', '2026-06-05', true), row('Redemption period ends'), ...(tx ? [] : [row('Deed delivered (if no one redeemed)')])]; };

describe('X1b TX1-F1: a dated payment deadline that has passed asks "Did you pay…?" in every state', () => {
  const win = (st: Deal['state'], kind: Deal['kind'], day = '2026-06-10') => seed({ id: 'a', state: st, kind, stage: 'contract' }, [row('Sale day', '2026-06-02', true), row('Payment deadline', '2026-06-03')], day);
  const cases: [Deal['state'], Deal['kind'], string][] = [
    ['CA', 'trustee', 'contact the trustee and an attorney today.'], ['CA', 'court', 'contact the sheriff’s civil office and an attorney today.'], ['CA', 'taxSale', 'contact the county tax collector and an attorney today.'], ['CA', 'hoa', 'contact the HOA’s foreclosure agent and an attorney today.'], ['CA', 'irs', 'contact the IRS sale officer named in the notice and an attorney today.'],
    ['AZ', 'trustee', '(A.R.S. 33-811(A))'], ['AZ', 'court', 'contact the sheriff’s civil office and an attorney today.'], ['AZ', 'irs', 'the IRS sale officer'], ['AZ', 'lien', 'bar you from buying tax liens in any Arizona county for up to a year (A.R.S. 42-18116(B)).'],
    ['UT', 'trustee', '(Utah Code 57-1-27(1)(j))'], ['UT', 'court', '(URCP 69B(f))'], ['UT', 'taxSale', 'contact the county auditor and an attorney today.'], ['UT', 'irs', 'the IRS sale officer'],
    ['TX', 'trustee', '(Property Code 51.0075(f))'], ['TX', 'court', 'the sheriff’s or constable’s civil office'], ['TX', 'taxSale', 'the sheriff or constable who ran the sale'], ['TX', 'hoa', 'the HOA’s attorney or trustee named on the notice'], ['TX', 'irs', 'the IRS sale officer'],
  ];
  it.each(cases)('%s %s: the question, the state’s words and both answers', (st, kind, words) => {
    const { t } = win(st, kind);
    // (X1w, CC22-3, CL22-2: an Arizona sheriff's sale's row on or before the site's count (Jun 9, 2026 for a Jun 2 sale), with
    //  that count passed too, names the count and the 12-1624 rule, as the no-row late step does)
    if (st === 'AZ' && kind === 'court') expect(t.label.startsWith('Did you pay for 7 Elm St? The payment was due by Jun 9, 2026*, the 5th working day after the sale: an Arizona sheriff’s sale is paid in full, with the statutory fees, by then, unless the sheriff agrees in writing to more time (A.R.S. 12-1624). If you haven’t paid, contact ')).toBe(true);
    else expect(t.label.startsWith('Did you pay for 7 Elm St? Payment was due Jun 3, 2026. If you haven’t paid, contact ')).toBe(true);
    expect(t.label).toContain(words);
    expect(t.advance2?.label).toBe(PASS);
    expect(t.advance2?.stage).toBe('passed');
  });
  it('not before the deadline has passed, and Nevada keeps its own words', () => {
    expect(win('UT', 'court', '2026-06-03').t.label).not.toContain('Did you pay');
    expect(win('UT', 'court', '2026-06-03').t.advance2?.label).not.toBe(PASS);
    expect(win('NV', 'irs').t.label).toBe('The payment deadline for 7 Elm St passed (Jun 3, 2026): if you haven’t paid, contact the IRS and an attorney today.');
    expect(win('NV', 'court').t.advance2?.label).toBe(PASS);
  });
});

describe('X1b TX1-F2: an Arizona or Utah court redemption end on a closed day tells one story', () => {
  // Utah: sale Jun 8, 2026 → 180 days = Sat Dec 5; Arizona: sale Jun 6 → 6 months = Sun Dec 6. Both may run to Mon Dec 7.
  const ut = (day: string) => seed({ id: 'a', state: 'UT', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-06-08', true), row('Payment deadline', '2026-06-08', true), row('Certificate of sale recorded', '2026-06-10', true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')], day);
  const az = (day: string) => seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-06-06', true), row('Payment deadline', '2026-06-06', true), row('Certificate of sale recorded', '2026-06-10', true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')], day);
  const wait = (r: ReturnType<typeof seed>) => stageTasks(r.d, 'closed', r.p, r.now).find((x) => x.key === 'redemption-wait')!.label;
  it('Utah: before, on the moved-to day, and after it', () => {
    let r = ut('2026-12-04');
    expect(wait(r)).toBe('Wait out 7 Elm St’s redemption period until Dec 5, 2026, a Saturday, or the next business day, Dec 7, 2026, if Utah Code 68-3-7(2) applies*');
    expect(dealPacketText(r.d, r.p, r.now)).toContain('Next: Redemption period ends, tomorrow: someone may still redeem until Dec 5, 2026, a Saturday, or the next business day, Dec 7, 2026, if Utah Code 68-3-7(2) applies*.');
    r = ut('2026-12-07');
    // (X1c, CLX3-4: led by what to do and when; CX3-F2: the accounting extension, URCP 69C(i)(2).)
    expect(r.t.label).toBe('Wait until after today, Dec 7, 2026, to ask whether anyone redeemed 7 Elm St: the redemption period’s last day, Dec 5, 2026, was a Saturday, so it may run to the next business day, Dec 7, 2026, today (Utah Code 68-3-7(2); whether it applies to a redemption is a legal question*). After that day, ask the sheriff’s civil office in writing whether anyone redeemed. If someone served you a written request for an accounting of rents before the period ended, the redemption period instead runs until 7 days after you serve the accounting; if you didn’t serve it within 30 days after the request, they can sue within 60 days after the request to compel one, and the period then runs until 21 days after the court’s order (URCP 69C(i)(2)). If no one redeemed, mark it handled and ask for the deed.');
    expect(r.t.wait).toBe(true);
    expect(wait(r)).toBe('Wait out 7 Elm St’s redemption period until the next business day, Dec 7, 2026, today. The period’s last day, Dec 5, 2026, was a Saturday (Utah Code 68-3-7(2)*).');
    expect(stageHint(stageOf(r.d), r.d)).toBe('The redemption period’s last day, Dec 5, 2026, was a Saturday, so it may run to Dec 7, 2026, today*: after that day, find out whether anyone redeemed, then get the deed.');
    const txt = dealPacketText(r.d, r.p, r.now);
    expect(txt).toContain('Redemption period ends (worked out from the sale day; confirm it) — may still run today: see NEXT ACTION above'); // (X1l, T11-2: the download's rows name its own heading too)
    expect(txt).toContain('Next: the redemption period may still run today, Dec 7, 2026: see NEXT ACTION above.'); // (X1k, T10-5: the download names its own heading)
    expect(txt).not.toMatch(/ended \d+ days? ago/);
    expect(azutMoveRuns(r.d)).toBe('The redemption period’s last day, Dec 5, 2026, was a Saturday, so it may still run to Dec 7, 2026, today*, and you don’t have the deed yet: after that day, confirm no one redeemed and get the deed first.');
    expect(azutRunsWords(r.d)).toBe('the redemption period’s last day, Dec 5, 2026, was a Saturday, so it may run to Dec 7, 2026, today*: after that day, confirm in writing that no one redeemed before you spend on repairs.');
    r = ut('2026-12-08');
    expect(azutRunsWords(r.d)).toBe('');
    expect(r.t.label.startsWith('The redemption period ended yesterday (Dec 7, 2026, to be safe*; its last day was Dec 5, 2026): ask the sheriff’s civil office in writing whether anyone redeemed.')).toBe(true);
    expect(r.t.wait).toBeFalsy();
    expect(dealPacketText(r.d, r.p, r.now)).toContain('Next: the redemption period ended yesterday (Dec 7, 2026, to be safe*): see NEXT ACTION above.'); // (X1k, T10-5: the download names its own heading)
  });
  it('Arizona: a Sunday end', () => {
    const r = az('2026-12-07');
    expect(r.t.label.startsWith('Wait until after today, Dec 7, 2026, to ask whether anyone redeemed 7 Elm St: the owner’s redemption period’s last day, Dec 6, 2026, was a Sunday, a holiday under Arizona law, so it may run to the next business day, Dec 7, 2026, today (A.R.S. 1-243(A), 1-301, 1-303; whether it applies to a redemption is a legal question*). After that day,')).toBe(true); // (X1k, CC10-1: A.R.S. 1-303) // (X1c, CLX3-4) // (X1p, CC15-1: the owner's period)
    expect(r.t.wait).toBe(true);
    expect(wait(az('2026-12-05'))).toBe('Wait out 7 Elm St’s redemption period until Dec 6, 2026, a Sunday (a holiday under Arizona law), or the next business day, Dec 7, 2026, if A.R.S. 1-303 applies*'); // (X1k, CC10-1) // (X1l, CC11-3: 1-303 is what moves it past a Saturday)
    expect(az('2026-12-08').t.label.startsWith('The owner’s redemption period ended yesterday (Dec 7, 2026, to be safe*; its last day was Dec 6, 2026)')).toBe(true); // (X1p, CC15-1: the owner's period)
  });
});

describe('X1b TX1-F3 and TX1-F4: a deal sold while its redemption period runs', () => {
  const K: [Deal['state'], Deal['kind'], string][] = [
    ['NV', 'court', 'a Nevada sheriff’s sale is subject to redemption for 1 year (NRS 21.200, 21.210), so someone may still redeem until Jun 1, 2027.'],
    ['NV', 'hoa', 'a Nevada HOA foreclosure sale is subject to redemption for 60 days (NRS 116.31166(3)), so someone may still redeem until Jul 31, 2026.'],
    ['NV', 'irs', 'an IRS sale is subject to redemption for 180 days (26 U.S.C. 6337(b)), so someone may still redeem until Nov 28, 2026.'],
    ['CA', 'irs', '(26 U.S.C. 6337(b))'], ['AZ', 'irs', '(26 U.S.C. 6337(b))'], ['UT', 'irs', '(26 U.S.C. 6337(b))'], ['TX', 'irs', '(26 U.S.C. 6337(b))'],
    // (X1c, TX2-F3: the owner's period, then the junior lien creditors' 5-day turns, A.R.S. 12-1282(C).)
    ['AZ', 'court', 'an Arizona sheriff’s sale is subject to redemption (A.R.S. 12-1282), so the former owner may still redeem until Dec 1, 2026, then each later lien creditor, one after another, in a 5-day turn each (A.R.S. 12-1282(C)).'], // (X1r, CL17-2: one name)
    ['UT', 'court', 'a Utah sheriff’s sale is subject to redemption for 180 days (URCP 69C(d)), so someone may still redeem until Nov 28, 2026, a Saturday, or the next business day, Nov 30, 2026, if Utah Code 68-3-7(2) applies*.'],
    ['TX', 'taxSale', '(Tax Code 34.21(a)), so the former owner may still redeem until Jun 5, 2028.'],
    ['TX', 'hoa', '(Property Code 209.011(b)), so someone may still redeem until Dec 28, 2026. Texas law bars a transfer during the redemption period to anyone but a redeeming owner (Property Code 209.011(c)).'],
  ];
  it.each(K)('%s %s: the attorney step, with the redemption’s answer', (st, kind, words) => {
    const r = seed({ id: 'a', state: st, kind, stage: 'owned' }, soldDates(st, kind), '2026-07-20', sold());
    expect(r.t.key).toBe('sold-wait');
    expect(r.t.label.startsWith('Ask your attorney what your sale of 7 Elm St on Jul 10, 2026 means for your buyer’s title*: ')).toBe(true);
    expect(r.t.label).toContain(words);
    expect(r.t.advance2?.label).toBe(SETTLE);
    expect(r.t.record?.label).toBe('I asked my attorney: mark it');
    expect(stageTasks(r.d, 'owned', r.p, r.now).some((x) => x.advance2?.label === SETTLE)).toBe(true);
    expect(stageHint('owned', r.d).startsWith('You sold it on Jul 10, 2026, before its redemption period ends: ')).toBe(true);
    // Once "I asked my attorney" is marked, the wait keeps the answer until the end.
    const a = seed({ id: 'a', state: st, kind, stage: 'owned' }, [...soldDates(st, kind), row('Asked my attorney about my buyer’s title', '2026-07-15', true, 'Me')], '2026-07-20', sold());
    expect(a.t.key).toBe('sold-wait');
    expect(a.t.label.startsWith('You sold 7 Elm St on Jul 10, 2026, and ')).toBe(true);
    expect(a.t.advance2?.label).toBe(SETTLE);
    expect(a.t.record).toBeUndefined();
  });
  it('after the end: the question, with the settle answer, in every state (Texas included)', () => {
    for (const [st, kind] of K) {
      const r = seed({ id: 'a', state: st, kind, stage: 'owned' }, soldDates(st, kind), '2028-07-20', sold());
      expect(r.t.key === 'date' || r.t.key === 'redemption-wait').toBe(true);
      expect(r.t.advance2?.label).toBe(SETTLE);
      expect(r.t.tick?.label).toBe(st === 'TX' && kind === 'hoa' ? 'No request was sent, and no one redeemed: mark it handled' : st === 'AZ' && kind === 'court' ? 'No one redeemed, and no creditor still can: mark it handled' : 'No one redeemed: mark it handled'); // (X1f, CLX5-2; X1q, CL16-4: Arizona court, the lien creditors' 5-day turns, A.R.S. 12-1282(C))
    }
    const tx = seed({ id: 'a', state: 'TX', kind: 'taxSale', stage: 'owned' }, soldDates('TX', 'taxSale'), '2028-07-20', sold());
    expect(tx.t.label.startsWith('Ask whether anyone redeemed 7 Elm St: its redemption period ended Jun 5, 2028. Ask the county tax assessor-collector')).toBe(true); // (X1g, CLX6-3)
    expect(stageHint('owned', tx.d)).toBe('You sold it on Jul 10, 2026. Its redemption period ended Jun 5, 2028: find out whether anyone redeemed (see the next step, below).');
  });
  it('a Texas condominium sale sold in its period names the 82.113(g) transfer bar', () => {
    const condo = { 'fsf.bid.analyzed-a.v1': { redemptionMonths: 3, redemptionRatePct: 6, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0 }, 'fsf.bid.analyzed-a.v1.typed.v1': ['rulePick_TX_hoa_txHoaCondo'] };
    const r = seed({ id: 'a', state: 'TX', kind: 'hoa', stage: 'owned' }, soldDates('TX', 'hoa'), '2026-07-20', { ...sold(), ...condo });
    expect(r.t.key).toBe('sold-wait');
    expect(r.t.label).toContain('(Property Code 82.113(g))');
    expect(r.t.label).toContain('Texas law bars a transfer during the redemption period to anyone but a redeeming owner (Property Code 82.113(g)).');
  });
  it('the settle press leads to the settle step', () => {
    const r = seed({ id: 'a', state: 'TX', kind: 'hoa', stage: 'closed' }, [...soldDates('TX', 'hoa'), { when: '', what: 'Redemption money collected', who: 'x', from: 'owned' } as Row], '2026-07-20', sold());
    expect(r.t.key).toBe('payoff');
    expect(r.t.label.startsWith('Settle the redemption money for 7 Elm St.')).toBe(true);
  });
  it('a sold Texas deal whose end the reader marked early gets no "You own…" wait', () => {
    const r = seed({ id: 'a', state: 'TX', kind: 'hoa', stage: 'owned' }, [...soldDates('TX', 'hoa').filter((x) => x.what !== 'Redemption period ends'), row('Redemption period ends', '', true)], '2026-07-20', sold());
    expect(stageTasks(r.d, 'owned', r.p, r.now).some((x) => /^You own /.test(x.label))).toBe(false);
  });
  it('a sale after the end, and California court and HOA deals, keep their own steps', () => {
    expect(seed({ id: 'a', state: 'NV', kind: 'hoa', stage: 'owned' }, soldDates('NV', 'hoa'), '2026-08-20', sold('2026-08-10')).t.key).toBe('date');
    expect(seed({ id: 'a', state: 'CA', kind: 'hoa', stage: 'owned' }, soldDates('CA', 'hoa'), '2026-07-20', sold()).t.key).toBe('ca-hoa-sold');
  });
});

describe('X1b TX1-F5: the "Where it stands" caution follows each state’s repayment rule', () => {
  it('Utah repays repairs only with notice recorded; Arizona and California keep theirs', () => {
    expect(moveRiskWords({ state: 'UT', kind: 'court' }, 'then')).toBe('Repairs are repaid only if you record notice of them with the county recorder (URCP 69C(e)), and a sale before then is still subject to redemption*.');
    expect(moveRiskWords({ state: 'UT', kind: 'court' }, 'deed')).toBe('Repairs are repaid only if you record notice of them with the county recorder (URCP 69C(e)), and a sale before the period ends is still subject to redemption*.');
    expect(moveRiskWords({ state: 'AZ', kind: 'court' }, 'then')).toBe('Repairs or a sale before then put that money at risk if someone redeems.*');
    expect(moveRiskWords({ state: 'CA', kind: 'hoa' }, 'then')).toBe('Remodeling or a sale before then puts that money at risk if someone redeems.*');
    expect(moveRiskWords({ state: 'NV', kind: 'court' }, 'deed')).toBe('Repairs or a sale before the deed put that money at risk if someone redeems.*');
  });
});
