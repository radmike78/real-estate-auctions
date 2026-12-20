import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { dealPacketText, EMPTY_PACKET, loadPacket, nextAction, packetSections, savePacket, type PacketData } from './dealPacket';
import { beforeDeed, CA_COURT_END_WORDS, caCourtMoveCaution, dealNextTask, stageHint } from './dealStage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows16: LOW batch 16 (round CA-24). The California court-sale redemption wording, finished: the rule in full (C24-F1,
// CL24-4), the "debt paid" pick named where it was made (T24-F3), a marked certificate of sale settles the notice question
// (C24-F2, T24-F2), a sold deal always has a real step (CL24-1, CL24-2, CL24-5, B15-a, B15-b), the Won-paid order (CL24-3),
// row notes that don't state the worked-out end as fact (T24-F1, B15-c, CL24-6), and the stage lines after an answer
// (B15-d, B15-e).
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
const buttonsOf = (r: ReturnType<typeof seed>) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  return (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
};
const press = (r: ReturnType<typeof seed>, label: string) => {
  const b = buttonsOf(r).find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${buttonsOf(r).map((x) => x.props.children).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  return read(r.d.id, r.clock);
};
const sale = (day: string): Row[] => [row('Sale day', day, true), row('Payment deadline', day, true)];
const owned = (id: string, boughtOn: string, sold?: { on: string; price: number }) => ({ [OWNED_KEY]: { [id]: { boughtOn, months: [], ...(sold ? { sold } : {}) } } });
const datesLines = (r: ReturnType<typeof seed>) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;
const WORDS = '1 year after the sale, or 3 months if the sale paid off the judgment with interest and costs';
const CERT = 'You marked the certificate of sale recorded, so the sale was subject to redemption (CCP 729.040)';
const nocert = (s: string): Row[] => [...sale(s), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const cert = (s: string, c: string): Row[] => [...sale(s), row('Certificate of sale recorded', c, true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const soldOwned = (id: string, bought: string, on: string) => owned(id, bought, { on, price: 300000 });
const pick = (id: string) => ({ [`fsf.bid.analyzed-${id}.v1`]: { redemptionMonths: 3, redemptionRatePct: 10 }, [`fsf.bid.analyzed-${id}.v1.typed.v1`]: ['rulePick_CA_court_caJudicialPaid'] });
const labels = (r: ReturnType<typeof seed>) => buttonsOf(r).map((b) => b.props.children);
const NO_LABEL = 'The notice doesn’t say so: mark it'; // (calows18, C26-F2 and CL26-4: a sold deal's own label)

describe('C24-F1 and CL24-4: the rule in full', () => {
  it('whose debt, with interest and costs, in the words, the caution and the question', () => {
    expect(CA_COURT_END_WORDS).toBe(WORDS);
    const r = seed({ id: 'w1', kind: 'court', stage: 'closed' }, [...sale('2026-10-01')], '2026-12-05');
    expect(caCourtMoveCaution(r.d, beforeDeed(r.d))).toContain(`the redemption period runs ${WORDS}, and remodeling`);
    expect(r.t.key).toBe('ca-court-redemption');
    expect(r.t.label).toContain('(for 1 year, or 3 months if the sale paid off the judgment with interest and costs)');
    expect(r.t.label).not.toMatch(/paid the debt\)/);
  });
});

describe('T24-F3: a “debt paid” pick named where it was made', () => {
  it('rent and commercial: earlier, in Fix and sell; flip: as before', () => {
    for (const plan of ['rent', 'commercial', 'flip'] as const) {
      const r = seed({ id: `p${plan}`, kind: 'court', stage: 'owned', plan }, nocert('2026-10-01'), '2026-12-10', { ...soldOwned(`p${plan}`, '2026-10-02', '2026-12-01'), ...pick(`p${plan}`) });
      const words = plan === 'flip' ? '3 months after the sale, since you picked “debt paid”' : '3 months after the sale, since you picked “debt paid” earlier, in Fix and sell';
      expect(caCourtMoveCaution(r.d, beforeDeed(r.d))).toBe(`Check the notice of sale first. If it says the sale is subject to redemption, the redemption period runs ${words}, and remodeling or a sale before it ends puts that money at risk if someone redeems.*`);
      expect(r.t.label).toContain(`someone may still redeem until the period ends (${words}):`);
    }
  });
});

describe('C24-F2 and T24-F2: a marked certificate of sale settles the question; without one, the no-redemption answer has its own button', () => {
  it('sold, ended, certificate marked: no “doesn’t say so” branch, and the line points at the step', () => {
    for (const plan of ['rent', 'flip'] as const) {
      const r = seed({ id: `c${plan}`, kind: 'court', stage: 'owned', plan }, cert('2025-06-01', '2025-06-06'), '2026-12-10', soldOwned(`c${plan}`, '2025-06-02', '2026-11-20'));
      expect(r.t.label).toBe(`Ask the sheriff’s civil office in writing whether anyone redeemed 7 Elm St. ${CERT}, and the redemption period has ended (${WORDS}; your certificate of sale states which, CCP 729.040(c)(3)). Once they answer, press “No one redeemed” or “Someone redeemed it”.`); // (calows24, CL32-6)
      expect(labels(r)).toEqual(['No one redeemed: mark it handled', 'Someone redeemed it after I sold it: settle the money']);
      expect(stageHint('owned', r.d)).toBe('You sold it on Nov 20, 2026: your certificate of sale means the sale was subject to redemption (CCP 729.040), and the period has ended. See the next step, below.');
      expect(dealPacketText(r.d, r.p, r.now)).not.toMatch(/doesn’t say so|deed of sale \(CCP 701\.660\)/);
    }
    // (Typed end, and a deed date typed: the same.)
    const t = seed({ id: 'ct', kind: 'court', stage: 'owned', plan: 'flip' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-06', true), row('Redemption period ends', '2026-06-01')], '2026-12-10', soldOwned('ct', '2025-06-02', '2026-11-20'));
    expect(t.t.label).toMatch(/^Ask the sheriff’s civil office in writing whether anyone redeemed 7 Elm St\. You marked the certificate of sale recorded, so the sale was subject to redemption \(CCP 729\.040\), and the redemption period ended 192 days ago \(Jun 1, 2026\)\. Once they answer, /); // (calows24, CL32-6)
    const dd = seed({ id: 'cd', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-06', true), row('Deed delivered (if no one redeemed)', '2026-07-01')], '2026-12-10', soldOwned('cd', '2025-06-02', '2026-11-20'));
    expect(dd.t.label).toBe(`Ask the sheriff’s civil office in writing whether anyone redeemed 7 Elm St. ${CERT}, and the redemption period for 7 Elm St is over. Once they answer, press “No one redeemed” or “Someone redeemed it”.`); // (calows19, T27-F3)
  });
  it('sold, ended, no certificate: “The notice doesn’t say so” records the answer, and nothing writes the worked-out end', () => {
    const r = seed({ id: 'n1', kind: 'court', stage: 'owned' }, nocert('2025-06-01'), '2026-12-10', soldOwned('n1', '2025-06-02', '2026-11-20'));
    expect(r.t.label).toMatch(/ If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it \(CCP 701\.660\)\.$/); // (calows17, C25-F2)
    expect(labels(r)).toEqual(['No one redeemed: mark it handled', 'Someone redeemed it after I sold it: settle the money', NO_LABEL] /* (calows18, CL26-1) */);
    const none = press(r, NO_LABEL);
    expect(none.p.dates.map((x) => [x.what, x.when, !!x.resolved, x.who])).toEqual([['Sale day', '2025-06-01', true, ''], ['Payment deadline', '2025-06-01', true, ''], ['Deed or certificate recorded', '', false, ''], ['Notice of sale: no redemption (deed of sale)', '2026-12-10', true, 'The notice of sale']]);
    expect(stageHint('owned', none.d)).toBe('You sold it on Nov 20, 2026, and the sale had no redemption period: get your deed of sale if you don’t have it. See the next step, below.'); // (calows17, CL25-3)
    expect(datesLines(none).join('\n')).not.toMatch(/Redemption period/);
    // (No one redeemed: ticked, its date left to the reader.)
    const no = press(seed({ id: 'n2', kind: 'court', stage: 'owned' }, nocert('2025-06-01'), '2026-12-10', soldOwned('n2', '2025-06-02', '2026-11-20')), 'No one redeemed: mark it handled');
    expect(no.p.dates.find((x) => x.what === 'Redemption period ends')).toEqual({ what: 'Redemption period ends', when: '', who: 'The sheriff’s civil office', resolved: true });
    // (A typed end keeps the reader's own date.)
    const ty = seed({ id: 'n3', kind: 'court', stage: 'owned', plan: 'flip' }, [...sale('2025-06-01'), row('Certificate of sale recorded'), row('Redemption period ends', '2026-06-01')], '2026-12-10', soldOwned('n3', '2025-06-02', '2026-11-20'));
    expect(labels(ty)).toContain(NO_LABEL);
    expect(press(ty, 'No one redeemed: mark it handled').p.dates.find((x) => x.what === 'Redemption period ends')).toMatchObject({ when: '2026-06-01', resolved: true });
    const tyNone = press(seed({ id: 'n4', kind: 'court', stage: 'owned', plan: 'flip' }, [...sale('2025-06-01'), row('Certificate of sale recorded'), row('Redemption period ends', '2026-06-01')], '2026-12-10', soldOwned('n4', '2025-06-02', '2026-11-20')), NO_LABEL);
    expect(tyNone.p.dates.find((x) => x.what === 'Redemption period ends')).toMatchObject({ when: '2026-06-01' }); // (the reader's typed row stays)
  });
});

describe('CL24-1, CL24-2, CL24-5, B15-a and B15-b: sold before the end with the question open: the notice leads', () => {
  it('no certificate: a conditional step with both answers, everywhere Your next action shows', () => {
    for (const plan of ['rent', 'commercial', 'flip'] as const) {
      const r = seed({ id: `a${plan}`, kind: 'court', stage: 'owned', plan }, nocert('2026-10-01'), '2026-12-10', soldOwned(`a${plan}`, '2026-10-02', '2026-12-01'));
      const step = `Check the notice of sale for 7 Elm St: does it say the sale was subject to redemption? If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it (CCP 701.660). If it does, someone may still redeem until the period ends (${WORDS}): ask your attorney what that means for your buyer’s title*.`; // (calows17, CL25-6)
      expect(r.t.key).toBe('ca-court-sold');
      expect(r.t.label).toBe(step);
      expect(labels(r)).toEqual([NO_LABEL, 'It says the sale was subject to redemption: mark it', /* (X1c, TX2-F2) */ 'Someone redeemed it after I sold it: settle the money']);
      expect(nextAction(r.d, r.p, r.now).text).toContain('Check the notice of sale for 7 Elm St');
      expect(dealPacketText(r.d, r.p, r.now)).toContain(step);
      expect(stageHint('owned', r.d)).toBe('You sold it on Dec 1, 2026: check the notice of sale now (the next step, below): if the sale was subject to redemption, someone may still redeem.');
      expect(`${stageHint('owned', r.d)} ${r.t.label}`).not.toMatch(/Oct 1, 2027|Record last month|Find your next property/);
      const no = press(r, NO_LABEL);
      expect(no.p.dates.some((x) => x.what === 'Notice of sale: no redemption (deed of sale)' && x.resolved)).toBe(true);
      expect(no.p.dates.some((x) => x.what === 'Redemption period ends')).toBe(false);
    }
    const y = press(seed({ id: 'ay', kind: 'court', stage: 'owned', plan: 'flip' }, nocert('2026-10-01'), '2026-12-10', soldOwned('ay', '2026-10-02', '2026-12-01')), 'It says the sale was subject to redemption: mark it');
    expect(y.p.dates.some((x) => x.what === 'Notice of sale: sold subject to redemption' && x.resolved)).toBe(true);
  });
  it('the date compared for the reader: within a year; before a typed end; with a certificate', () => {
    const y = seed({ id: 'b1', kind: 'court', stage: 'owned', plan: 'flip' }, nocert('2026-06-01'), '2026-12-10', soldOwned('b1', '2026-06-02', '2026-11-01'));
    expect(y.t.label).not.toMatch(/within a year|you sold it on/); // (calows17, CL25-1: no comparison while the period may still run)
    const t = seed({ id: 'b2', kind: 'court', stage: 'owned' }, [...sale('2026-01-05'), row('Certificate of sale recorded'), row('Redemption period ends', '2027-03-01')], '2026-12-10', soldOwned('b2', '2026-01-06', '2026-11-01'));
    expect(t.t.label).toMatch(/ If it does, someone may still redeem until the period ends \(Mar 1, 2027\):/);
    const c = seed({ id: 'b3', kind: 'court', stage: 'owned' }, cert('2026-10-01', '2026-10-06'), '2026-12-10', soldOwned('b3', '2026-10-02', '2026-12-01'));
    expect(c.t.label).toBe(`Ask your attorney what your sale of 7 Elm St on Dec 1, 2026 means for your buyer’s title*. ${CERT}: someone may still redeem until the period ends (${WORDS}; your certificate of sale states which, CCP 729.040(c)(3)).`);
    expect(labels(c)).toEqual(['Mark the sale subject to redemption', /* (X1c, TX2-F2) */ 'Someone redeemed it after I sold it: settle the money']);
    expect(press(c, 'Mark the sale subject to redemption').p.dates.find((x) => x.what === 'Notice of sale: sold subject to redemption')).toMatchObject({ resolved: true, who: 'The certificate of sale' });
    // (Ended, sold within the year: the step says it.)
    const e = seed({ id: 'b4', kind: 'court', stage: 'owned' }, nocert('2025-06-01'), '2026-12-10', soldOwned('b4', '2025-06-02', '2026-03-01'));
    expect(e.t.label).toMatch(/ You sold it on Mar 1, 2026, within a year of the sheriff’s sale: if the period was 1 year, you sold before it ended, so ask your attorney what that means for your buyer’s title\*\. If it doesn’t, /); // (calows17, CL25-6: with the outcome it belongs to)
    const e3 = seed({ id: 'b5', kind: 'court', stage: 'owned' }, nocert('2025-06-01'), '2026-12-10', soldOwned('b5', '2025-06-02', '2025-07-01'));
    expect(e3.t.label).toMatch(/ You sold it on Jul 1, 2025, within 3 months of the sheriff’s sale, before the period ended: ask your attorney what that means for your buyer’s title\*\. If it doesn’t, /);
  });
  it('no Sale day, or a typed end earlier than the law’s: conditional, and no default date', () => {
    const n = seed({ id: 'c1', kind: 'court', stage: 'owned' }, [row('Payment deadline', '2026-10-01', true), row('Certificate of sale recorded')], '2026-12-10', soldOwned('c1', '2026-10-02', '2026-12-01'));
    expect(n.t.key).toBe('ca-court-sold');
    expect(n.t.label).toMatch(/ Enter the Sale day in Key dates \(.*\): the period is counted from it\.$/);
    expect(n.t.label).not.toMatch(/Someone can redeem until it ends/);
    const e = seed({ id: 'c2', kind: 'court', stage: 'owned' }, [...sale('2026-10-01'), row('Certificate of sale recorded'), row('Redemption period ends', '2026-12-05')], '2026-12-10', soldOwned('c2', '2026-10-02', '2026-12-01'));
    expect(e.t.key).toBe('ca-court-sold');
    expect(e.t.label).not.toMatch(/under the law for this sale|Oct 1, 2027/);
  });
});

describe('CL24-3: Won and paid, the end passed', () => {
  it('the certificate if you don’t have it, whether anyone redeemed, then the move', () => {
    const r = seed({ id: 'd1', kind: 'court', stage: 'contract' }, [...sale('2025-06-01')], '2026-12-10');
    expect(stageHint('contract', r.d)).toBe('Paid. Check the notice of sale first (the next step, below). If the sale is subject to redemption, the redemption period has ended (see Key dates): get your certificate of sale from the levying officer if you don’t have it, find out whether anyone redeemed, then move it to the next stage.');
    expect(r.t.key).toBe('ca-court-redemption');
  });
});

describe('T24-F1, B15-c and CL24-6: row notes', () => {
  it('a typed end’s note gives the law’s end as its rule; the worked-out row says “ended” once', () => {
    const o = seed({ id: 'e1', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-05', true), row('Redemption period ends', '2026-09-01')], '2026-12-10', owned('e1', '2026-06-02'));
    expect(datesLines(o)).toContain(`Sep 1, 2026: Redemption period ends (the date you entered; if the notice of sale says the sale is subject to redemption, the law’s end is ${WORDS}, CCP 729.030) — open: your date has passed, but the law’s end may be later`); // (calows17, CL25-2)
    const l = seed({ id: 'e2', kind: 'court', stage: 'closed' }, [...sale('2025-10-01'), row('Certificate of sale recorded', '2025-10-05', true), row('Redemption period ends', '2026-12-31')], '2026-12-10');
    expect(datesLines(l).join('\n')).not.toMatch(/later than the law’s end of Oct 1, 2026/);
    const s = seed({ id: 'e3', kind: 'court', stage: 'owned' }, nocert('2025-06-01'), '2026-12-10', soldOwned('e3', '2025-06-02', '2026-11-20'));
    expect(datesLines(s)).toContain('Jun 1, 2026: Redemption period ends (worked out from the sale day, if the notice of sale says the sale is subject to redemption; confirm it) — ended');
    const t = seed({ id: 'e4', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Redemption period ends', '2026-06-01')], '2026-12-10', soldOwned('e4', '2025-06-02', '2026-11-20'));
    expect(datesLines(t)).toContain('Jun 1, 2026: Redemption period ends — ended, if the notice of sale says the sale is subject to redemption');
    const dd = seed({ id: 'e5', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded'), row('Deed delivered (if no one redeemed)', '2026-02-01')], '2026-12-10', soldOwned('e5', '2025-06-02', '2026-11-20'));
    expect(dd.t.label).toContain(' Your deed is dated Feb 1, 2026, 8 months after the sheriff’s sale: if the period was 1 year, that’s before it ended, so ask your attorney what that means for your buyer’s title*. If it doesn’t,'); // (calows17, CL25-5)
    expect(dd.t.label).not.toMatch(/Jun 1, 2026/);
  });
});

describe('B15-d and B15-e: the lines after an answer', () => {
  it('sold, no one redeemed: no owner tasks', () => {
    const r = press(seed({ id: 'f1', kind: 'court', stage: 'owned' }, cert('2025-06-01', '2025-06-06'), '2026-12-10', soldOwned('f1', '2025-06-02', '2026-11-20')), 'No one redeemed: mark it handled');
    expect(stageHint('owned', r.d)).toBe('No one redeemed: get the deed from the levying officer (usually the sheriff) and record it, then ask your attorney whether your buyer needs anything more from you*.');
    const u = seed({ id: 'f2', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-06', true), row('Redemption period ends', '2026-06-01', true)], '2026-12-10', owned('f2', '2025-06-02'));
    expect(stageHint('owned', u.d)).toMatch(/the owner tasks start here once you have it\.$/);
  });
  it('unsold rent or commercial after “Yes”, the debt-paid question open: the rule, and it leads', () => {
    const YESROW = row('Notice of sale: sold subject to redemption', '2026-10-07', true, 'The notice of sale');
    for (const plan of ['rent', 'commercial'] as const) {
      const o = seed({ id: `g${plan}`, kind: 'court', stage: 'owned', plan }, [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), YESROW], '2026-12-10', owned(`g${plan}`, '2026-06-02'));
      expect(o.t.key).toBe('ca-court-paid');
      expect(stageHint('owned', o.d)).toBe(`You hold a certificate of sale, not the deed: the redemption period runs ${WORDS} (the next step, below, asks which). Remodeling or a sale before the deed puts that money at risk if someone redeems.*`);
      const c = seed({ id: `h${plan}`, kind: 'court', stage: 'closed', plan }, [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), YESROW], '2026-12-10');
      expect(c.t.key).toBe('ca-court-paid');
      expect(stageHint('closed', c.d)).toBe(`A certificate of sale first: insure and maintain it. The redemption period runs ${WORDS} (the next step, below, asks which); remodeling before it ends and you have the deed puts that money at risk if someone redeems*.`);
      const p = seed({ id: `i${plan}`, kind: 'court', stage: 'owned', plan }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-06', true), YESROW], '2026-12-10', owned(`i${plan}`, '2025-06-02'));
      expect(p.t.key).toBe('ca-court-paid');
      expect(stageHint('owned', p.d)).toBe('The redemption period has ended, whether it was 1 year or 3 months (the next step, below, asks which): find out whether anyone redeemed, then get the deed.');
    }
    // (Flip: Fix and sell's pick sets it, as before.)
    const f = seed({ id: 'gf', kind: 'court', stage: 'owned', plan: 'flip' }, [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), YESROW], '2026-12-10', owned('gf', '2026-06-02'));
    expect(stageHint('owned', f.d)).toBe('You hold a certificate of sale, not the deed: the redemption period ends Jun 1, 2027. Remodeling or a sale before the deed puts that money at risk if someone redeems.*');
  });
});

describe('Nevada: unchanged', () => {
  it('a sold court deal and its lines', () => {
    const nv = seed({ id: 'nv1', kind: 'court', stage: 'owned', state: 'NV', county: 'Clark' }, cert('2025-06-01', '2025-06-06'), '2026-12-10', soldOwned('nv1', '2025-06-02', '2026-11-20'));
    expect(nv.t.label).toMatch(/^The redemption period ended \d+ days ago/);
    // (xs1, E7: a deal the reader sold settles the redemption money, as in California.)
    expect(labels(nv)).toEqual(['No one redeemed: mark it handled', 'Someone redeemed it after I sold it: settle the money']);
    const t = press(nv, 'No one redeemed: mark it handled');
    expect(t.p.dates.find((x) => x.what === 'Redemption period ends')).toMatchObject({ when: '2026-06-01', resolved: true });
    expect(stageHint('owned', t.d)).toMatch(/the owner tasks start here once you have it\.$/);
  });
});
