import { describe, expect, it, vi } from 'vitest';
import { checklistFor, loadDeals, saveDeals, type Deal } from './analyze';
import { dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, savePacket, type PacketData } from './dealPacket';
import { courtRentCredit, dealNextTask, rentWaitsForDeed, stageHint, stageTasks, taskHeadParts, txRedemptionEnd } from './dealStage';
import { saleDocsFor } from './saleDocs';

// X1c: the cross-state fixes after round XS-3, each in every state it belongs to, by that state's own law.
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
const task = (r: ReturnType<typeof seed>, key: string, stage = r.d.stage!) => stageTasks(r.d, stage, r.p, r.now).find((x) => x.key === key)!;
const court = (sale: string): Row[] => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Certificate of sale recorded', sale, true)];
const deed = (sale: string, rec: string): Row[] => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Deed recorded', rec, true)];
const redeemed = row('Redemption money collected', '', false, 'x');
const SETTLE = 'Someone redeemed it after I sold it: settle the money';
const sold = (id: string, on: string) => ({ 'deedowl.owned.v1': { [id]: { boughtOn: '2026-06-01', months: [], sold: { on, price: 300000 } } } });
// (Fix and sell's rule picks, as saved there: the numbers and the pick.)
const pick = (id: string, st: string, kind: string, rule: string, nums: Record<string, number>) => ({ [`fsf.bid.analyzed-${id}.v1`]: { minimumBid: 200000, exitValue: 300000, ...nums }, [`fsf.bid.analyzed-${id}.v1.typed.v1`]: [`rulePick_${st}_${kind}_${rule}`] });
const guideRow = (d: Deal) => dateGuide(d).find((g) => g.what === 'Redemption period ends')!;

describe('item 1, CX3-F1: Arizona court sale, the rents (A.R.S. 12-1288)', () => {
  it('payoff less the rents; wait step and Key dates: credit and the 5-day extension; the rent record starts at the sale', () => {
    let r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, [...court('2026-06-01'), redeemed], '2026-08-01');
    expect(r.t.key).toBe('payoff');
    expect(r.t.produces).toContain('with interest (A.R.S. 12-1285(A)), less the rents you received, which are credited against it (12-1288(A)): have your receipts and your record of the rents ready');
    r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, court('2026-06-01'), '2026-08-01');
    const w = task(r, 'redemption-wait').produces;
    expect(w).toContain('a record of the rents you collect (they’re yours, but credited against the redemption price, 12-1288(A))');
    expect(w).toContain('for a sworn statement of those rents, the period runs until 5 days after you give it (12-1288(B))');
    expect(guideRow(r.d).todo).toContain('credited against the redemption price (12-1288(A))');
    expect(guideRow(r.d).when).toContain('extends it to 5 days after you give the statement (12-1288(B))');
    expect(guideRow(r.d).why).toBe('A.R.S. 12-1282, 12-1285, 12-1286, 12-1288');
    expect(rentWaitsForDeed(r.d)).toBe(false);
    expect(courtRentCredit(r.d)).toBe('Rents you collect before the deed are yours, but they’re credited against the redemption price if someone redeems (A.R.S. 12-1288(A)).');
    expect(task(r, 'owned').label).toBe('Start tracking 7 Elm St’s real rent and costs');
    expect(task(r, 'owned').produces).toContain('credited against the redemption price if someone redeems (A.R.S. 12-1288(A))');
    // (The ended step: a written demand made before the end runs the period on.)
    r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, court('2026-06-01'), '2026-12-20');
    expect(r.t.label).toContain('If the owner or a creditor demanded in writing, before the period ended, a sworn statement of the rents you received, the redemption period instead runs until 5 days after you gave it (A.R.S. 12-1288(B))');
    // (Nevada and IRS sales still wait for the deed; Utah's line names its own rule.)
    expect(rentWaitsForDeed({ ...r.d, state: 'NV' })).toBe(true);
    expect(courtRentCredit({ ...r.d, state: 'UT' })).toContain('(URCP 69C(i))');
    expect(courtRentCredit({ ...r.d, state: 'NV' })).toBe('');
  });
});

describe('item 2, CX3-F2: a written request extends the period (Texas subdivision HOA 209.011(m), (n), (j); Utah URCP 69C(i)(2))', () => {
  const tx = (day: string, extra: Row[] = []) => seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, [...deed('2026-03-01', '2026-03-05'), ...extra], day);
  it('Texas subdivision: the wait names the extension, the ended step asks the reader and the affidavit, the payoff the HOA’s affidavit', () => {
    let r = tx('2026-07-01');
    expect(task(r, 'redemption-wait').produces).toContain('the end date on its calendar (if the owner or a lienholder sends a written request to redeem, by certified mail, by then, to you or the HOA*, it runs until 10 days after the HOA and you give them written notice of the amounts to pay, Property Code 209.011(m))');
    expect(guideRow(r.d).when).toContain('then until 10 days after the HOA and you give them written notice of the amounts to pay (209.011(m))');
    expect(guideRow(r.d).missed).toContain('record an affidavit saying so in the county records (209.011(n))');
    r = tx('2026-10-05');
    const e = task(r, 'redemption-wait');
    expect(e.label).toBe('Ask the HOA’s attorney or trustee in writing whether a written request to redeem 7 Elm St was sent: its redemption period ended Sep 28, 2026, to be safe*; its last day was Sep 27, 2026, and a request the owner or a lienholder sent by certified mail by then extends it (Property Code 209.011(m)). It may have gone to you or to the HOA (the law doesn’t say who receives it*). If one was sent, the period runs until 10 days after the HOA and you give the redeeming party written notice of the amounts to pay (209.011(m)). If not, ask your title company whether a deed or affidavit of redemption was recorded in the county records (Property Code 209.011(h)); if none was, record an affidavit that no one redeemed (209.011(n)) and mark “Redemption period ends” handled.'); // (X1g, CLX6-3 action first; CX6-F3 the moved end's hedge)
    expect(e.produces).toContain('(Property Code 209.011(n))');
    expect(e.headSplit).toBe(true);
    r = tx('2026-07-01', [redeemed]);
    expect(r.t.produces).toContain('Before you sign a deed back to them, get the HOA’s affidavit that the amounts owed it were paid (Property Code 209.011(j)), then sign the deed right away (209.011(e), (f)).');
  });
  it('Texas condominium: no extension or affidavit (82.113(g) has none)', () => {
    const r = seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, deed('2026-03-01', '2026-03-05'), '2026-06-10', pick('h', 'TX', 'hoa', 'txHoaCondo', { redemptionMonths: 3, redemptionRatePct: 6 }));
    const e = task(r, 'redemption-wait');
    expect(e.label).toBe('Ask whether anyone redeemed 7 Elm St: its redemption period ended Jun 1, 2026, to be safe*; its last day was May 30, 2026. Ask your title company whether a deed or affidavit of redemption was recorded in the county records (Property Code 82.113(g)). If no one redeemed, mark “Redemption period ends” handled.');
    expect(JSON.stringify(stageTasks(r.d, 'closed', r.p, r.now))).not.toMatch(/209\.011\((m|n|j)\)/);
  });
  it('Utah court: the accounting extension in the wait, Key dates, Analyze-facing guide and the ended step', () => {
    let r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, court('2026-06-08'), '2026-08-01');
    expect(task(r, 'redemption-wait').produces).toContain(/* (X1u, CL20-4: one sentence became two, every word kept) */ 'If someone serves you a written request for an accounting of those rents before the period ends, serve a sworn one: the period then runs until 7 days after you serve it. If you don’t serve it within 30 days after the request, they can sue within 60 days after the request to compel one, and the period then runs until 21 days after the court’s order (69C(i)(2))');
    expect(guideRow(r.d).todo).toContain('the period then runs until 7 days after you serve it; if you don’t serve it within 30 days after the request, they can sue within 60 days after the request to compel one, and the period then runs until 21 days after the court’s order (69C(i)(2))');
    r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, court('2026-06-01'), '2026-12-20');
    expect(r.t.label).toContain('If someone served you a written request for an accounting of rents before the period ended, the redemption period instead runs until 7 days after you serve the accounting; if you didn’t serve it within 30 days after the request, they can sue within 60 days after the request to compel one, and the period then runs until 21 days after the court’s order (URCP 69C(i)(2)).');
  });
});

describe('item 3, CLX3-1 and TX2-F4: an Arizona lien passed unpaid after the win', () => {
  const lien = (dates: Row[], day: string) => seed({ id: 'l', state: 'AZ', kind: 'lien', plan: 'lien', stage: 'passed', passedFrom: 'won' }, dates, day);
  it('undated and dated: what may be owed and whom to ask, never “a good result”', () => {
    let r = lien([row('Sale day', '2026-11-16', true)], '2026-12-10');
    expect(stageHint('passed', r.d)).toBe('You passed after winning, and the payment isn’t marked paid. Ask the county treasurer what happens now: it may resell the lien, sue for the amount bid, or bar you from buying tax liens in any Arizona county for up to a year (A.R.S. 42-18116(B)). Find your next lien sale when you’re ready.');
    expect(r.t.label).toBe('The payment for 7 Elm St isn’t marked paid. Ask the county treasurer what happens now: it may resell the lien, sue for the amount bid, or bar you from buying tax liens in any Arizona county for up to a year (A.R.S. 42-18116(B)). Then find your next lien sale');
    r = lien([row('Sale day', '2026-06-02', true), row('Payment deadline', '2026-06-03')], '2026-06-10');
    expect(stageHint('passed', r.d)).toMatch(/^You didn’t pay by the deadline \(Jun 3, 2026\)\. Ask the county treasurer what happens now: .*\(A\.R\.S\. 42-18116\(B\)\)\. Find your next lien sale when you’re ready\.$/);
    // (Paid, or passed before winning: unchanged.)
    r = seed({ id: 'l', state: 'AZ', kind: 'lien', plan: 'lien', stage: 'passed' }, [row('Sale day', '2026-11-16', true)], '2026-12-10');
    expect(stageHint('passed', r.d)).toBe('You walked away. A good result when the evidence says no.');
  });
});

describe('item 4, CLX3-2: an Arizona or Utah saved “Redemption period ends” row on the law’s end tells the same story', () => {
  const ut = (day: string) => seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, [...court('2026-06-08'), row('Redemption period ends', '2026-12-05', false, 'The sheriff')], day);
  it('Utah: may still run through Dec 7 (wait, answers secondary), then “ended … to be safe*”', () => {
    let r = ut('2026-12-06');
    expect(r.t.label.startsWith('Wait until after Dec 7, 2026, to ask whether anyone redeemed 7 Elm St: the redemption period’s last day, Dec 5, 2026, was a Saturday, so it may run to the next business day, Dec 7, 2026 (Utah Code 68-3-7(2); whether it applies to a redemption is a legal question*). After that day, ask the sheriff’s civil office in writing whether anyone redeemed.')).toBe(true);
    expect(r.t.wait).toBe(true);
    expect(r.t.label).not.toMatch(/ended \d+ days? ago/);
    expect(stageHint('closed', r.d)).toContain('so it may run to Dec 7, 2026*');
    expect(dealPacketText(r.d, r.p, r.now)).toContain('Next: the redemption period may still run to Dec 7, 2026: see NEXT ACTION above.'); // (X1k, T10-5: the download names its own heading)
    r = ut('2026-12-07');
    expect(r.t.label.startsWith('Wait until after today, Dec 7, 2026, to ask whether anyone redeemed 7 Elm St:')).toBe(true);
    r = ut('2026-12-08');
    expect(r.t.label.startsWith('The redemption period ended yesterday (Dec 7, 2026, to be safe*; its last day was Dec 5, 2026): ask the sheriff’s civil office in writing whether anyone redeemed.')).toBe(true);
    expect(r.t.wait).toBeFalsy();
  });
  it('Arizona: a Sunday last day, saved', () => {
    const r = seed({ id: 'z', state: 'AZ', kind: 'court', stage: 'closed' }, [...court('2026-06-06'), row('Redemption period ends', '2026-12-06', false, 'The sheriff')], '2026-12-07');
    expect(r.t.label.startsWith('Wait until after today, Dec 7, 2026, to ask whether anyone redeemed 7 Elm St: the owner’s redemption period’s last day, Dec 6, 2026, was a Sunday, a holiday under Arizona law')).toBe(true); // (X1p, CC15-1: the owner's period)
    expect(r.t.wait).toBe(true);
  });
  it('a saved row with a later date keeps the plain step', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, [...court('2026-06-08'), row('Redemption period ends', '2026-12-09', false, 'The sheriff')], '2026-12-11');
    expect(r.t.label.startsWith('The redemption period ended 2 days ago: ask the sheriff’s civil office in writing whether anyone redeemed.')).toBe(true);
  });
});

describe('item 5, CLX3-3: Analyze’s court-sale checklist line, certificate first', () => {
  const line = (state: Deal['state']) => checklistFor({ id: 'c', state, county: COUNTY[state], kind: 'court', plan: 'flip' } as Deal).flatMap((g) => g.items).find((x) => x.id === 'court-redeem')!.text;
  it('AZ, UT and CA get their own certificate-first words; NV and TX unchanged; no “You own it subject to that right”', () => {
    expect(line('AZ')).toBe('Arizona: after a judicial foreclosure sale you get a certificate of sale, not the deed. The owner can redeem for 6 months, or 30 days if the judgment found it both abandoned and not used mainly for farming or grazing. Then junior lienholders can redeem in turn, 5 days each (A.R.S. 12-1282), and the sheriff gives the deed only after every period (12-1286). Rents you collect meanwhile are yours, credited against the redemption price (12-1288). Repairs aren’t repaid*, so remodeling before then puts that money at risk.');
    expect(line('UT')).toBe('Utah: after a sheriff’s sale you get a certificate of sale, not the deed (URCP 69B(i)). The owner, or a creditor with a junior lien, can redeem for 180 days (URCP 69C(b), (d)), and you’re entitled to the deed after that (69C(h)). Repairs and upkeep are repaid, plus 6%, only if you record notice of them with the county recorder (69C(e)); rents you collect meanwhile are credited against the redemption price (69C(i)).');
    expect(line('CA')).toContain('If it is, you get a certificate of sale, not the deed, until the period ends (CCP 729.040).');
    for (const st of ['AZ', 'UT', 'CA', 'NV', 'TX'] as const) expect(line(st)).not.toContain('You own it subject to that right');
    expect(line('NV')).toMatch(/^Nevada: after a sheriff’s execution sale you get a certificate of sale, not the deed\./);
  });
});

describe('items 6, 7, 14: sold during the period', () => {
  it('item 6, TX2-F2: California court and HOA sold steps get the settle answer', () => {
    const h = seed({ id: 'h', state: 'CA', kind: 'hoa', stage: 'owned', plan: 'flip' }, court('2026-06-01'), '2026-07-20', sold('h', '2026-07-10'));
    expect(h.t.key).toBe('ca-hoa-sold');
    expect(h.t.advance2?.label).toBe(SETTLE);
    const c = seed({ id: 'c', state: 'CA', kind: 'court', stage: 'owned', plan: 'flip' }, [...court('2026-06-01'), row('Notice of sale: sold subject to redemption', '2026-06-03', true, 'The notice of sale')], '2026-07-20', sold('c', '2026-07-10'));
    expect(c.t.key).toBe('ca-court-sold-yes');
    expect(c.t.advance2?.label).toBe(SETTLE);
    const q = seed({ id: 'q', state: 'CA', kind: 'court', stage: 'owned', plan: 'flip' }, [row('Sale day', '2026-06-01', true), row('Payment deadline', '2026-06-01', true)], '2026-07-20', sold('q', '2026-07-10'));
    expect(q.t.key).toBe('ca-court-sold');
    expect(q.t.advance2?.label).toBe(SETTLE);
  });
  it('item 7, TX2-F3: Arizona names the owner’s end and the junior creditors’ turns', () => {
    const r = seed({ id: 'z', state: 'AZ', kind: 'court', stage: 'owned', plan: 'flip' }, court('2026-06-01'), '2026-07-20', sold('z', '2026-07-10'));
    expect(r.t.label).toContain('so the former owner may still redeem until Dec 1, 2026, then each later lien creditor, one after another, in a 5-day turn each (A.R.S. 12-1282(C)).'); // (X1r, CL17-2: one name)
    expect(stageHint('owned', r.d)).toBe('You sold it on Jul 10, 2026, before its redemption period ends: the former owner may still redeem until Dec 1, 2026, then each later lien creditor, one after another, in a 5-day turn each (A.R.S. 12-1282(C)). See the next step, below.'); // (X1r, CL17-2: one name)
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned', plan: 'flip' }, court('2026-06-01'), '2026-07-20', sold('u', '2026-07-10'));
    expect(u.t.label).not.toContain('junior lien creditor in turn');
  });
  it('item 14, CLX3-4: the new long steps split at their first “: ” in every state; older headings stay', () => {
    for (const st of ['NV', 'AZ', 'UT', 'TX'] as const) {
      const kind = st === 'TX' ? 'taxSale' : 'court';
      const r = seed({ id: 's', state: st, kind, stage: 'owned', plan: 'flip' }, st === 'TX' ? deed('2026-03-01', '2026-03-05') : court('2026-06-01'), '2026-07-20', sold('s', '2026-07-10'));
      expect(r.t.key, st).toBe('sold-wait');
      expect(r.t.headSplit, st).toBe(true);
      expect(taskHeadParts(r.t.label, r.d.name, st, r.t.headSplit)[0], st).toBe('Ask your attorney what your sale of 7 Elm St on Jul 10, 2026 means for your buyer’s title*');
    }
    const irs = seed({ id: 'i', state: 'UT', kind: 'irs', stage: 'owned', plan: 'flip' }, [row('Sale day', '2026-06-01', true), row('Payment deadline', '2026-06-01', true), row('Certificate of sale received', '2026-06-01', true)], '2026-07-20', sold('i', '2026-07-10'));
    expect(irs.t.headSplit).toBe(true);
    // (A closed-day step: the action first.)
    const c = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, court('2026-06-08'), '2026-12-06');
    expect(taskHeadParts(c.t.label, c.d.name, 'UT', c.t.headSplit)[0]).toBe('Wait until after Dec 7, 2026, to ask whether anyone redeemed 7 Elm St');
    // (A Texas ended step.)
    const t = seed({ id: 't', state: 'TX', kind: 'taxSale', stage: 'closed' }, deed('2024-03-01', '2024-03-05'), '2026-07-01');
    const e = task(t, 'redemption-wait');
    expect(taskHeadParts(e.label, t.d.name, 'TX', e.headSplit)[0]).toBe('Ask whether anyone redeemed 7 Elm St: its redemption period ended Mar 5, 2026.'); // (X1g, CLX6-3: action first, short enough to stay whole)
    // (Without the flag a long heading keeps its old split: Nevada's older steps are unchanged.)
    expect(taskHeadParts(e.label, t.d.name, 'TX')[0]).toBe('Ask whether anyone redeemed 7 Elm St: its redemption period ended Mar 5, 2026.');
  });
});

describe('item 8, TX3-F1: the Texas HOA Documents tab names the condo transfer bar', () => {
  it('82.113(g) in the condominium sentence', () => {
    const doc = saleDocsFor('txhoa', 'TX').find((x) => x.name === 'The foreclosure deed, and the redemption deadline')!;
    expect(doc.check).toContain('Condominium: the owner can redeem until 90 days after the sale and repays your bid plus 6% a year, and you can’t sell to anyone else until then either (82.113(g)).');
  });
});

describe('items 9, 10, 11, 15: Texas tax sales', () => {
  it('item 15 + 9: a short wait with the 34.21(i) list; the payoff formula and 34.21(h) in the payoff and Key dates', () => {
    // (Deed recorded Mar 3, 2026: the 2 years end on a Friday, so no closed-day sentence.)
    let r = seed({ id: 't', state: 'TX', kind: 'taxSale', stage: 'closed' }, deed('2026-03-01', '2026-03-03'), '2026-07-01');
    const w = task(r, 'redemption-wait').produces;
    expect(w).toContain('receipts for the taxes, insurance and upkeep you pay (a redemption repays those, and only the repairs a code, an ordinance or an existing lease requires, Tax Code 34.21(g)). If the former owner asks in writing for your costs, list them within 10 days: only listed costs are repaid (34.21(i)). Remodeling puts that money at risk.');
    expect(w).not.toContain('34.21(h)');
    expect(w.split(/\s+/).length).toBeLessThan(82); // (79 words with its citations, from 140; X1j, CLX9-3: 81 with “in its deal packet” for “here”)
    expect(guideRow(r.d).todo).toContain('The former owner has no right to use it or collect its rent meanwhile (34.21(h)).');
    expect(guideRow(r.d).todo).toContain('only costs on it are repaid (34.21(i))');
    r = seed({ id: 't', state: 'TX', kind: 'taxSale', stage: 'closed' }, [...deed('2026-03-01', '2026-03-05'), redeemed], '2026-07-01');
    expect(r.t.produces).toContain('if the former owner asked in writing for a list of your costs, only the costs on the list you sent count (34.21(i))');
  });
  it('item 10: Tax Code 1.06 for a tax sale, with Dec 24 and 26; an HOA keeps Gov. Code 311.014', () => {
    const r = seed({ id: 't', state: 'TX', kind: 'taxSale', stage: 'closed' }, deed('2026-06-20', '2026-06-27'), '2026-12-10', pick('t', 'TX', 'taxSale', 'txTaxOther', { redemptionMonths: 6, redemptionRatePct: 25, redemptionFlat: 1 }));
    expect(txRedemptionEnd(r.d, r.p)).toEqual({ end: '2026-12-28', last: '2026-12-24', base: '2026-06-27' });
    const w = task(r, 'redemption-wait');
    expect(w.label).toBe('You own 7 Elm St, but the former owner can redeem it until Dec 28, 2026 (180 days after your deed was recorded, moved past a closed day*)');
    // (X1e, TX4-F1: Dec 24 is a state holiday, not a legal one, Gov. Code 662.003(b)(7), 662.021)
    expect(w.produces).toContain('Its last day, Dec 24, 2026, is a Texas state holiday (Gov. Code 662.003(b)(7)), though not a legal holiday (662.021). Texas tax law makes an act due on a Saturday, Sunday or legal state or national holiday on time on the next regular business day (Tax Code 1.06); whether that reaches a state holiday is unclear, so DeedOwl counts to the next business day, Dec 28, 2026, to be safe*. Whether that covers a redemption is a legal question*');
    const h = seed({ id: 'h', state: 'TX', kind: 'hoa', stage: 'closed' }, deed('2026-03-01', '2026-03-05'), '2026-07-01');
    expect(task(h, 'redemption-wait').produces).toContain('(Gov. Code 311.014(b))');
  });
  it('item 11: the 2-year sale named as 34.21(a) names it', () => {
    const r = seed({ id: 's', state: 'TX', kind: 'taxSale', stage: 'owned', plan: 'flip' }, deed('2026-03-01', '2026-03-05'), '2026-07-20', sold('s', '2026-07-10'));
    expect(r.t.label).toContain('a Texas tax sale of the owner’s homestead, land designated for agricultural use or a mineral interest is subject to redemption for 2 years after your deed was recorded (Tax Code 34.21(a))');
    expect(r.t.label).not.toContain('farm property');
  });
});

describe('items 12, 13, 16', () => {
  it('item 12, CX3-F6: the United States’ 120-day right on no-redemption sales (AZ/UT/TX trustee, UT tax); California trustee sales too (X1e, TX4-F2)', () => {
    const none = { redemptionChecked: 1 };
    for (const st of ['AZ', 'UT', 'TX'] as const) {
      const r = seed({ id: 'n', state: st, kind: 'trustee', stage: 'closed', plan: 'flip' }, deed('2026-06-01', '2026-06-10'), '2026-07-20', pick('n', st, 'trustee', 'none', none));
      expect(stageHint('closed', r.d), st).toBe('The deed is yours: check possession and title before you remodel. If the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026 (120 days after the sale, 26 U.S.C. 7425(d)): ask your title company.');
      expect(task(r, 'before-remodel').produces, st).toContain('; if the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026, 120 days after the sale, 26 U.S.C. 7425(d))');
    }
    const u = seed({ id: 'n', state: 'UT', kind: 'taxSale', stage: 'closed', plan: 'flip' }, deed('2026-06-01', '2026-06-10'), '2026-07-20');
    expect(task(u, 'before-remodel').produces).toBe('a written answer on lawful possession and when title insurance is available (no owner buy-back after a Utah tax sale: the owner can redeem only before it, Utah Code 59-2-1346(1); if the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026, 120 days after the sale, 26 U.S.C. 7425(d))');
    const c = seed({ id: 'n', state: 'CA', kind: 'trustee', stage: 'closed', plan: 'flip' }, deed('2026-06-01', '2026-06-10'), '2026-07-20');
    expect(stageHint('closed', c.d)).toBe('The deed is yours: check possession and title before you remodel. If the sale wiped out a junior federal tax lien, the United States can still redeem until Sep 29, 2026 (120 days after the sale, 26 U.S.C. 7425(d)): ask your title company.');
  });
  it('item 13, CX3-F7: the confirmed 51.016(a) coverage has no asterisk', () => {
    const r = seed({ id: 'r', state: 'TX', kind: 'trustee', stage: 'closed', plan: 'flip' }, deed('2026-06-01', '2026-06-03'), '2026-06-05');
    expect(stageHint('closed', r.d)).toBe('The deed is yours, but the lender or trustee can rescind the sale until Jun 16, 2026, if it’s a home of 1 to 4 units, a condo or a co-op unit (Property Code 51.016): hold off on repairs and new contracts until then.');
    expect(task(r, 'window').produces).toContain('repairs and new contracts held until it ends, if it’s a home of 1 to 4 units, a condo or a co-op unit: until then');
  });
  it('item 16, CLX3-6: the Utah court stage line names the recorded notice; Arizona keeps its line', () => {
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, court('2026-06-08'), '2026-07-01');
    expect(stageHint('closed', u.d)).toBe('A certificate of sale first: insure and maintain it, and record notice with the county recorder of what you pay for taxes, insurance, upkeep and repairs, or a redemption won’t repay it (URCP 69C(e)). Remodeling before the redemption period (180 days after the sale) ends and you have the deed puts that money at risk if someone redeems*.');
    const a = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, court('2026-06-08'), '2026-07-01');
    expect(stageHint('closed', a.d)).toBe('A certificate of sale first: insure and maintain it; remodeling before every redemption period ends (the owner’s 6 months after the sale, then each later lien creditor’s 5-day turn, A.R.S. 12-1282(C)) and you have the deed puts that money at risk if someone redeems*.'); // (X1q, CL16-5)
  });
});

describe('California items the owner decided (17-21)', () => {
  const yes = row('Notice of sale: sold subject to redemption', '2026-06-03', true, 'The notice of sale');
  it('item 17: the unsold HOA "Someone redeemed it" button names the day the wait step names', () => {
    const r = seed({ id: 'h', state: 'CA', kind: 'hoa', stage: 'closed' }, court('2027-07-11'), '2027-09-01');
    expect(r.t.advance2?.label).toBe('Someone redeemed it: collect the payoff (the redemption period runs until Oct 9, 2027, a Saturday, or to be safe until Oct 12, 2027*)');
    expect(task(r, 'redemption-wait').label).toContain('until Oct 9, 2027, a Saturday, or to be safe until Oct 12, 2027*');
    const c = seed({ id: 'h', state: 'CA', kind: 'hoa', stage: 'closed' }, court('2027-07-13'), '2027-09-01');
    expect(c.t.advance2?.label).toBe('Someone redeemed it: collect the payoff (the redemption period runs until Oct 11, 2027, Columbus Day, a state holiday, or the next business day, Oct 12, 2027, if Civ. Code 10 applies*)');
    const w = seed({ id: 'h', state: 'CA', kind: 'hoa', stage: 'closed' }, court('2027-07-12'), '2027-09-01'); // (90th day Sun Oct 10 → CCP 12a and Columbus Day)
    expect(w.t.advance2?.label).not.toMatch(/runs until Oct 10, 2027\)$/);
  });
  it('items 18 and 19: the CCP 12a day, action first, buttons secondary; Key dates and the download say it may still run', () => {
    const notPaid = row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2026-12-10', true, 'Me');
    const r = seed({ id: 'c', state: 'CA', kind: 'court', stage: 'closed' }, [...court('2026-12-05'), { ...yes, when: '2026-12-07' }, notPaid], '2027-12-06');
    expect(r.t.label).toBe('The redemption period for 7 Elm St may still run today, Dec 6, 2027: wait until after today before you mark that no one redeemed. Its last day, Dec 5, 2027, was a Sunday, so it may run to the next court day, Dec 6, 2027, today (CCP 12a; whether it applies is a legal question*). After that day, ask the sheriff’s civil office in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.');
    expect(r.t.wait).toBe(true);
    expect(taskHeadParts(r.t.label, r.d.name, 'CA')[0].split(/\s+/).length).toBeLessThanOrEqual(30);
    const txt = dealPacketText(r.d, r.p, r.now);
    expect(txt).toContain('Next: the redemption period may still run today, Dec 6, 2027: see NEXT ACTION above.'); // (X1k, T10-5: the download names its own heading)
    expect(txt).toMatch(/Dec 5, 2027: Redemption period ends[^\n]*— may still run today: see NEXT ACTION above/); // (X1l, T11-2)
    expect(txt).not.toMatch(/Redemption period ends[^\n]*— ended/);
    const after = seed({ id: 'c', state: 'CA', kind: 'court', stage: 'closed' }, [...court('2026-12-05'), { ...yes, when: '2026-12-07' }, notPaid], '2027-12-07');
    expect(after.t.label.startsWith('The redemption period ended 2 days ago (Dec 5, 2027)')).toBe(true);
    expect(dealPacketText(after.d, after.p, after.now)).toContain('Next: the redemption period ended 2 days ago (Dec 5, 2027): see NEXT ACTION above.'); // (X1k, T10-5: the download names its own heading)
  });
  it('item 20: the "debt paid" ended forms lead with the action (heading at most 30 words)', () => {
    const pick = { 'fsf.bid.analyzed-p.v1': { minimumBid: 200000, exitValue: 300000, redemptionMonths: 3, redemptionRatePct: 10 }, 'fsf.bid.analyzed-p.v1.typed.v1': ['minimumBid', 'exitValue', 'rulePick_CA_court_caJudicialPaid'], ...sold('p', '2027-02-01') };
    const r = seed({ id: 'p', state: 'CA', kind: 'court', stage: 'owned' }, [...court('2026-12-07'), yes], '2027-12-20', pick);
    expect(r.t.label.startsWith('Ask the sheriff’s civil office in writing whether anyone redeemed 7 Elm St: the redemption period has ended, on Mar 7, 2027 if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or on Dec 7, 2027 if not. If no one did, mark it handled and ask for the deed.')).toBe(true);
    expect(taskHeadParts(r.t.label, r.d.name, 'CA')[0]).toBe('Ask the sheriff’s civil office in writing whether anyone redeemed 7 Elm St');
  });
  it('item 21: the Analyze rent note on a sold California court or HOA deal; unsold keeps its words', async () => {
    const { rentWaitNote } = await import('./dealPacket');
    const s = seed({ id: 'h', state: 'CA', kind: 'hoa', stage: 'owned', plan: 'flip' }, court('2027-07-11'), '2027-08-20', sold('h', '2027-08-01'));
    expect(rentWaitNote('CA', 'hoa', s.d.id)).toContain('Until then you’re entitled to the rents or the value of their use, but you sold it, so how those rents count if someone redeems (CCP 729.060, 729.090), and whether the redemption money is yours or your buyer’s, are questions for your attorney*.');
    const u = seed({ id: 'h', state: 'CA', kind: 'hoa', stage: 'closed' }, court('2027-07-11'), '2027-08-20');
    expect(rentWaitNote('CA', 'hoa', u.d.id)).toContain('but they come off what you’re repaid if someone redeems (CCP 729.060, 729.090)*.');
  });
});
