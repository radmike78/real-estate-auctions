import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { caCourtHoliday, caWindowEndOf, caWindowWords, dealPacketText, EMPTY_PACKET, loadPacket, nextAction, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, stageHint, stageTasks } from './dealStage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows21: LOW batch 21 (round CA-29). California court and HOA sales: each period named beside its date in the pick
// window's step (CL29-1); the sold "No" deed step's attorney check before its press (CL29-2); the pick window's last days
// beside a CCP 12a note (CL29-3); the Farmworkers Day note (C29-F1, CL29-4); what the "debt paid" pick did (C29-F2); the
// month step that stops at the sale (T29-F3, CL29-5); the buyer named after a redemption (T29-F1); a CA HOA deal sold in
// its redemption period (T29-F2); the 2924m windows and the Civil Code's holidays (C29-F3).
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
const read = (id: string, clock: string) => {
  vi.setSystemTime(new Date(clock));
  const now = new Date(clock);
  const d = loadDeals().find((x) => x.id === id)!;
  const p = loadPacket(`analyzed:${d.id}`);
  return { d, p, now, clock, t: dealNextTask(d, p, now) };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', deal.state ?? 'CA');
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  return read(d.id, clock);
};
type R = ReturnType<typeof seed>;
const buttonsOf = (r: R) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  return (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
};
const labels = (r: R) => buttonsOf(r).map((b) => b.props.children);
const press = (r: R, label: string) => {
  const b = buttonsOf(r).find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${labels(r).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  return read(r.d.id, r.clock);
};
const sale = (day: string): Row[] => [row('Sale day', day, true), row('Payment deadline', day, true)];
type Month = { month: string; rent: number; costs: number; note: string };
const owned = (id: string, boughtOn: string, sold?: { on: string; price: number }, months: Month[] = []) => ({ [OWNED_KEY]: { [id]: { boughtOn, months, ...(sold ? { sold } : {}) } } });
const soldOwned = (id: string, bought: string, on: string, months: Month[] = []) => owned(id, bought, { on, price: 300000 }, months);
const mo = (m: string): Month => ({ month: m, rent: 0, costs: 900, note: '' });
const nocert = (s: string): Row[] => [...sale(s), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const pick = (id: string) => ({ [`fsf.bid.analyzed-${id}.v1`]: { redemptionMonths: 3, redemptionRatePct: 10 }, [`fsf.bid.analyzed-${id}.v1.typed.v1`]: ['rulePick_CA_court_caJudicialPaid'] });
const YES = (on: string) => row('Notice of sale: sold subject to redemption', on, true, 'The notice of sale');
const NO = (on: string) => row('Notice of sale: no redemption (deed of sale)', on, true, 'The notice of sale');
const ASKED = (on: string) => row('Asked my attorney about my buyer’s title', on, true, 'Me');
const datesLines = (r: R) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;
const surfaces = (r: R) => [stageHint(r.d.stage ?? 'owned', r.d), r.t.label, datesLines(r).join('\n'), dealPacketText(r.d, r.p, r.now), nextAction(r.d, r.p, r.now).text].join('\n');
const PICK = 'if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick)';
const REDEEMED = 'Someone redeemed it: collect the payoff';
const REDEEMED_SOLD = 'Someone redeemed it after I sold it: settle the money'; // (calows24, T32-F2: a sold California court or HOA deal)

afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });

describe('CL29-1: the pick window names each period beside its date', () => {
  it('“Yes” answered: “(3 months)” and “(1 year)” in the text, and each button with its date', () => {
    const r = seed({ id: 'a1', kind: 'court', stage: 'owned' }, [...nocert('2026-06-01'), YES('2026-06-07'), ASKED('2026-12-10')], '2026-12-19', { ...pick('a1'), ...soldOwned('a1', '2026-06-02', '2026-11-01') });
    expect(r.t.label).toBe(`Ask the sheriff’s civil office in writing which period applies to 7 Elm St and whether anyone redeemed: the redemption period ended on Sep 1, 2026 (3 months) ${PICK}, or runs until Jun 1, 2027 (1 year) if not. Then press the answer that fits once they answer.`); // (X1c, item 20)
    expect(labels(r)).toEqual(['It was 3 months (ended Sep 1, 2026), and no one redeemed: mark it handled', 'It’s 1 year, so it runs until Jun 1, 2027: mark it', REDEEMED_SOLD]);
  });
  it('question open: the same, with “The notice doesn’t say so” last', () => {
    const r = seed({ id: 'a2', kind: 'court', stage: 'owned' }, nocert('2026-06-01'), '2026-12-19', { ...pick('a2'), ...soldOwned('a2', '2026-06-02', '2026-11-01') });
    expect(r.t.label).toContain(`If it does, the redemption period ended on Sep 1, 2026 (3 months) ${PICK}, or runs until Jun 1, 2027 (1 year) if not: ask`);
    expect(labels(r)).toEqual(['It was 3 months (ended Sep 1, 2026), and no one redeemed: mark it handled', 'It’s 1 year, so it runs until Jun 1, 2027: mark it', REDEEMED_SOLD, 'The notice doesn’t say so: mark it']);
  });
  it('the stage line keeps its shorter words', () => {
    const r = seed({ id: 'a3', kind: 'court', stage: 'owned' }, [...nocert('2026-06-01'), YES('2026-06-07'), ASKED('2026-12-10')], '2026-12-19', { ...pick('a3'), ...soldOwned('a3', '2026-06-02', '2026-11-01') });
    expect(stageHint('owned', r.d)).not.toContain('(3 months)');
  });
});

describe('CL29-2: the sold “No” deed step asks the attorney before the press', () => {
  const rows = (when: string): Row[] => [...sale('2026-10-01'), row('Deed or certificate recorded', when, false, 'Escrow Co'), NO('2026-10-07')];
  it('a date that has passed', () => {
    const r = seed({ id: 'd1', kind: 'court', stage: 'owned' }, rows('2026-12-01'), '2026-12-19', soldOwned('d1', '2026-10-02', '2026-12-01'));
    expect(r.t.label).toBe('Do you have your deed of sale for 7 Elm St? Your date for it in Key dates, Dec 1, 2026, has passed. If you don’t have the deed of sale yet, ask the levying officer (usually the sheriff) for it (CCP 701.660). Once you have it, ask your attorney whether your buyer needs anything more from you*, then mark it handled');
    expect(labels(r)).toEqual(['I have the deed of sale: mark it handled']);
    // (the press keeps the typed date and Who)
    const after = press(r, 'I have the deed of sale: mark it handled');
    expect(after.p.dates.find((x) => x.what === 'Deed or certificate recorded')).toMatchObject({ when: '2026-12-01', who: 'Escrow Co', resolved: true });
  });
  it('a date that is today', () => {
    const r = seed({ id: 'd2', kind: 'court', stage: 'owned' }, rows('2026-12-19'), '2026-12-19', soldOwned('d2', '2026-10-02', '2026-12-01'));
    expect(r.t.label).toMatch(/Dec 19, 2026, is today\. If you don’t have the deed of sale yet, ask .* Once you have it, ask your attorney whether your buyer needs anything more from you\*, then mark it handled$/);
  });
});

describe('CL29-3: the pick window’s last days beside a CCP 12a note', () => {
  it('question open, 3-month end Sat Mar 6, 2027: “fell on” and “falls on”, never “ended on”', () => {
    const r = seed({ id: 'w1', kind: 'court', stage: 'owned' }, nocert('2026-12-06'), '2027-03-08', { ...pick('w1'), ...soldOwned('w1', '2026-12-07', '2027-02-01') });
    expect(r.t.label).toContain(`If it does, the redemption period’s last day fell on Mar 6, 2027 (3 months) ${PICK}, or falls on Dec 6, 2027 (1 year) if not. If it was 3 months, it may still run today, Mar 8, 2027, since its last day was a Saturday (CCP 12a*). From Mar 9, 2027, ask the sheriff’s civil office in writing which applies and whether anyone redeemed`);
    expect(r.t.label).not.toContain('ended on');
    expect(labels(r)[0]).toBe('It was 3 months (last day Mar 6, 2027), and no one redeemed: mark it handled');
    expect(read('w1', '2027-03-09T19:00:00Z').t.label).toContain('the redemption period ended on Mar 6, 2027 (3 months)');
  });
});

describe('C29-F1 and CL29-4: the Farmworkers Day note', () => {
  it('full form: the courts’ day in the present tense, with the legal question', () => {
    const r = seed({ id: 'f1', kind: 'hoa', stage: 'closed' }, sale('2026-12-31'), '2027-04-01');
    expect(r.t.label).toMatch(/^The redemption period for 7 Elm St may still run today, Apr 1, 2027: wait until after today before you mark that no one redeemed\. Its last day, Mar 31, 2027, was Farmworkers Day \(Gov\. Code 6700\), so it may run to the next court day, Apr 1, 2027, today \(CCP 12a; the courts close for it on Apr 9, 2027, so whether it applies is a legal question\*\)\. (DeedOwl doesn’t work out [^*]*\*\. )?After that day, ask/); // (calows25, CL34-4: the hedge before what to do)
    expect(r.t.label).not.toMatch(/observed|though/);
  });
  it('short form: one parenthesis', () => {
    const r = seed({ id: 'f2', kind: 'court', stage: 'owned' }, nocert('2026-03-31'), '2027-04-01', soldOwned('f2', '2026-04-01', '2026-11-01'));
    expect(r.t.label).toContain('If it was 1 year, it may still run today, Apr 1, 2027, since its last day was Farmworkers Day (Gov. Code 6700; CCP 12a*). From Apr 2, 2027, ask');
    expect(r.t.label).not.toContain(') (CCP');
  });
  it('a Saturday end keeps its words', () => {
    const r = seed({ id: 'f3', kind: 'court', stage: 'owned' }, nocert('2026-12-06'), '2027-03-08', { ...pick('f3'), ...soldOwned('f3', '2026-12-07', '2027-02-01') });
    expect(r.t.label).toContain('since its last day was a Saturday (CCP 12a*).');
  });
});

describe('C29-F2: what the “debt paid” pick did', () => {
  const base = (): Row[] => [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)'), YES('2026-06-07')];
  it('rent and commercial: the Analyze tab’s name, and the Key dates end it set', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      const r = seed({ id: `p-${plan}`, kind: 'court', stage: 'owned', plan }, base(), '2026-12-19', { ...pick(`p-${plan}`), ...owned(`p-${plan}`, '2026-06-02') });
      expect(r.t.key).toBe('ca-court-paid');
      expect(r.t.label).toMatch(/\. You picked “debt paid” earlier, in Analyze’s “Fix and flip \(fix and sell\)” numbers; that pick set the date on the “Redemption period ends” row in your Key dates to 3 months after the sale\. Your answer here replaces it$/);
      expect(r.t.label).not.toMatch(/doesn’t use them|Buy and hold|Commercial income/);
    }
  });
});

describe('T29-F3 and CL29-5: the month step stops at the sale', () => {
  const court = (deed: string): Row[] => [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), YES('2026-06-07'), row('Sale proceeds: covered the debt (3-month redemption)', '2026-06-08', true, 'The levying officer or my attorney'), row('Redemption period ends', '', true, 'The sheriff’s civil office'), row('Deed delivered (if no one redeemed)', deed, true, 'The sheriff’s civil office')];
  const month = (r: R) => stageTasks(r.d, 'owned', r.p, r.now).find((x) => x.key === 'month');
  it('court, sold before the deed: no month after the sale, and none once each month up to it is recorded', () => {
    const r = seed({ id: 'm1', kind: 'court', stage: 'owned' }, court('2026-12-19'), '2027-01-20', soldOwned('m1', '2026-06-02', '2026-10-15', ['2026-07', '2026-08', '2026-09'].map(mo)));
    expect(month(r)!.label).toBe('Record Oct 2026’s costs for 7 Elm St, up to its sale (Oct 15, 2026): months before the deed are holding time, not missed rent, so record what you paid (with any rent a tenant paid you)');
    expect(month(r)!.produces).toBe('its holding costs up to the sale, in its deal packet');
    const all = seed({ id: 'm2', kind: 'court', stage: 'owned' }, court('2026-12-19'), '2027-01-20', soldOwned('m2', '2026-06-02', '2026-10-15', ['2026-07', '2026-08', '2026-09', '2026-10'].map(mo)));
    expect(month(all)).toBeUndefined();
    expect(surfaces(all)).not.toMatch(/Nov 2026’s|Record last month|start its record at the deed/);
  });
  it('sold on the deed day: the sale’s words', () => {
    const r = seed({ id: 'm3', kind: 'court', stage: 'owned' }, court('2026-12-19'), '2027-01-20', soldOwned('m3', '2026-06-02', '2026-12-19'));
    expect(month(r)!.label).toBe('Record Jul 2026’s costs for 7 Elm St, then each month’s costs up to its sale (Dec 19, 2026): months before the deed are holding time, not missed rent, so record what you paid (with any rent a tenant paid you)');
  });
  it('a CA HOA deal sold before its deed: the same', () => {
    const rows: Row[] = [...sale('2026-06-01'), row('Redemption period ends', '', true, 'The trustee'), row('Deed delivered (if no one redeemed)', '2026-12-19', true, 'The trustee')];
    const r = seed({ id: 'm4', kind: 'hoa', stage: 'owned' }, rows, '2027-01-20', soldOwned('m4', '2026-06-02', '2026-08-15'));
    expect(month(r)!.label).toBe('Record Jul 2026’s costs for 7 Elm St, then each month’s costs up to its sale (Aug 15, 2026): months before the deed are holding time, not missed rent, so record what you paid (with any rent a tenant paid you)');
    expect(surfaces(r)).not.toMatch(/start its record at the deed|change “Bought on”/);
  });
  it('unsold, and sold after the deed, keep the old words', () => {
    const u = seed({ id: 'm5', kind: 'court', stage: 'owned' }, court('2026-12-19'), '2027-01-20', owned('m5', '2026-06-02'));
    expect(month(u)!.label).toBe('Record Jul 2026’s costs for 7 Elm St, or start its record at the deed (Dec 19, 2026)');
    const a = seed({ id: 'm6', kind: 'court', stage: 'owned' }, court('2026-12-19'), '2027-01-20', soldOwned('m6', '2026-06-02', '2027-01-05'));
    expect(month(a)!.label).toBe('Record Jul 2026’s costs for 7 Elm St, or start its record at the deed (Dec 19, 2026)');
  });
});

describe('T29-F1: a sold deal that was redeemed names the buyer', () => {
  it('pick window: “Someone redeemed it” → the payoff step and stage line', () => {
    const r = seed({ id: 'r1', kind: 'court', stage: 'owned' }, nocert('2026-06-01'), '2026-12-19', { ...pick('r1'), ...soldOwned('r1', '2026-06-02', '2026-11-01') });
    const after = press(r, REDEEMED_SOLD);
    expect(after.t.label).toMatch(/^Settle the redemption money for 7 Elm St\. Someone redeemed it after you sold it on Nov 1, 2026, which ends your buyer’s ownership: ask your attorney now whether the redemption money is yours or your buyer’s, and what you owe your buyer\*$/); // (calows22, C30-F2, CL30-3)
    expect(stageHint(after.d.stage!, after.d)).toBe('It was redeemed after you sold it on Nov 1, 2026: no deed will come, and that ends your buyer’s ownership*. Ask your attorney now whose the redemption money is and what you owe your buyer, then settle it with a receipt and mark it finished.');
  });
  it('plain ended step: the same; unsold keeps the old words', () => {
    const r = seed({ id: 'r2', kind: 'court', stage: 'owned' }, [...nocert('2025-06-01'), YES('2025-06-07')], '2026-12-10', soldOwned('r2', '2025-06-02', '2026-11-20'));
    const after = press(r, REDEEMED_SOLD);
    expect(after.t.label).toContain('Someone redeemed it after you sold it on Nov 20, 2026, which ends your buyer’s ownership: ask your attorney now whether the redemption money is yours or your buyer’s, and what you owe your buyer*');
    const u = seed({ id: 'r3', kind: 'court', stage: 'closed' }, [...nocert('2025-06-01'), YES('2025-06-07'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2025-06-08', true, 'Me')], '2026-12-10');
    const ua = press(u, REDEEMED);
    expect(ua.t.label).toBe('Collect the redemption money for 7 Elm St');
    expect(stageHint(ua.d.stage!, ua.d)).toBe('It was redeemed: no deed will come. Collect your price plus what the law adds, with a receipt, then mark it finished.');
  });
});

describe('T29-F2: a CA HOA deal sold during its 90-day redemption period', () => {
  const rows = (): Row[] => sale('2026-11-01');
  it('the buyer’s title step and a sold stage line, then the ended step after the end', () => {
    const r = seed({ id: 'h1', kind: 'hoa', stage: 'owned' }, rows(), '2026-12-19', soldOwned('h1', '2026-11-02', '2026-12-01'));
    expect(r.t.key).toBe('ca-hoa-sold');
    expect(r.t.label).toBe('Ask your attorney what your sale of 7 Elm St on Dec 1, 2026 means for your buyer’s title*: an HOA foreclosure sale is subject to redemption (Civ. Code 5715(b)), so someone may still redeem until Jan 30, 2027, a Saturday, or until the next court day, Feb 1, 2027, if CCP 12a applies*. Once the period ends, Your next action asks whether anyone redeemed.'); // (calows22, T30-F2: Jan 30, 2027 is a Saturday)
    expect(labels(r)).toEqual(['I asked my attorney: mark it', /* (X1c, TX2-F2) */ 'Someone redeemed it after I sold it: settle the money']);
    expect(stageHint('owned', r.d)).toBe('You sold it on Dec 1, 2026, while the redemption period may still run: someone may still redeem until Jan 30, 2027, a Saturday, or until the next court day, Feb 1, 2027, if CCP 12a applies*. See the next step, below.');
    expect(surfaces(r)).not.toMatch(/a sale before the deed puts|first full month ends/);
    const a = press(r, 'I asked my attorney: mark it');
    expect(a.p.dates.filter((x) => x.what === 'Asked my attorney about my buyer’s title')).toEqual([{ what: 'Asked my attorney about my buyer’s title', when: '2026-12-19', who: 'Me', resolved: true }]);
    expect(a.t.key).not.toBe('ca-hoa-sold');
    expect(stageHint('owned', a.d)).toBe('You sold it on Dec 1, 2026, while the redemption period may still run: someone may still redeem until Jan 30, 2027, a Saturday, or until the next court day, Feb 1, 2027, if CCP 12a applies*. Once it ends, Your next action asks whether anyone redeemed.');
    const ended = read('h1', '2027-02-02T19:00:00Z');
    expect(ended.t.label).toMatch(/^The redemption period ended yesterday \(Feb 1, 2027, to be safe\*; its last day was Jan 30, 2027\)/ /* (xs1, CL35-1) */);
    expect(labels(ended)).toContain(REDEEMED_SOLD);
  });
  it('an HOA deal sold after the period, and an unsold one, are unchanged', () => {
    const u = seed({ id: 'h2', kind: 'hoa', stage: 'owned' }, rows(), '2026-12-19', owned('h2', '2026-11-02'));
    expect(u.t.key).not.toBe('ca-hoa-sold');
    expect(stageHint('owned', u.d)).toBe('You hold a certificate of sale, not the deed: the redemption period ends Jan 30, 2027. Remodeling or a sale before the deed puts that money at risk if someone redeems.*');
  });
});

describe('C29-F3: the 2924m windows skip the Civil Code’s holidays too', () => {
  const p = (s: string) => ({ ...EMPTY_PACKET, dates: [row('Sale day', s)] });
  it('Columbus Day, Admission Day and Genocide Remembrance Day', () => {
    expect(caWindowEndOf(p('2027-09-26'), 15)).toEqual({ end: '2027-10-12', raw: '2027-10-11' });
    expect(caWindowEndOf(p('2027-08-25'), 15)).toEqual({ end: '2027-09-10', raw: '2027-09-09' });
    expect(caWindowEndOf(p('2028-04-09'), 15)).toEqual({ end: '2028-04-25', raw: '2028-04-24' });
    expect(caWindowWords(p('2027-09-26'), 15)).toBe('when the 15-day window ends (its 15th day, Oct 11, 2027, is Columbus Day, a state holiday, so it runs to the next business day*)');
    // (Admission Day on a Sunday: the Monday after too, Gov. Code 6701(a))
    expect(caWindowEndOf(p('2029-08-26'), 15)).toEqual({ end: '2029-09-11', raw: '2029-09-10' });
  });
  it('the court-day logic is unchanged', () => {
    expect(['2027-10-11', '2027-09-09', '2028-04-24'].map(caCourtHoliday)).toEqual([false, false, false]);
    expect(caWindowEndOf(p('2027-03-16'), 15)).toEqual({ end: '2027-04-01', raw: '2027-03-31' });
    expect(caWindowWords(p('2027-03-17'), 15)).toBe('15 days after the sale');
  });
});
