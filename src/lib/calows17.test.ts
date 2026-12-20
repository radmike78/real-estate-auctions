import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { dealPacketText, EMPTY_PACKET, loadPacket, nextAction, packetSections, savePacket, type PacketData } from './dealPacket';
import { beforeDeed, caCourtMoveCaution, dealNextTask, stageHint } from './dealStage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows17: LOW batch 17 (round CA-25). California court sales after the notice-of-sale answer: nothing says a period
// ended while it may still run (C25-F1), a sold deal keeps a sold step after its answer (T25-F1, CL25-3), the sold step
// asks its one question first (CL25-6, CL25-1, C25-F2, C25-F3, CL25-4), and Key dates agrees (CL25-7, CL25-2, CL25-5).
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
const YES = (on: string, who = 'The notice of sale') => row('Notice of sale: sold subject to redemption', on, true, who);
const NO_LABEL = 'The notice doesn’t say so: mark it'; // (calows18, C26-F2 and CL26-4: a sold deal's own label)
const surfaces = (r: ReturnType<typeof seed>) => [stageHint(r.d.stage ?? 'owned', r.d), r.t.label, datesLines(r).join('\n'), dealPacketText(r.d, r.p, r.now), nextAction(r.d, r.p, r.now).text].join('\n');

describe('C25-F1: a “debt paid” pick on a rent or commercial plan, the debt-paid question open', () => {
  it('between the 3-month and 1-year ends: nothing says the period ended', () => {
    for (const [plan, stage] of [['rent', 'owned'], ['commercial', 'closed']] as const) {
      const id = `p${plan}`;
      const r = seed({ id, kind: 'court', stage, plan }, [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), YES('2026-06-07')], '2026-12-10', { ...pick(id), ...(stage === 'owned' ? owned(id, '2026-06-02') : {}) });
      expect(r.t.key).toBe('ca-court-paid');
      expect(stageHint(stage, r.d)).toContain('ended on Sep 1, 2026 if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or runs until Jun 1, 2027 if not (the next step, below, asks which)'); // (calows18, CL26-5: the 3-month half in the past tense)
      expect(datesLines(r)).toContain('Sep 1, 2026: Redemption period ends if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick); if not, Jun 1, 2027 — see Your next action'); // (calows18, CL26-5)
      expect(datesLines(r)).toContain('Next: whether the sale paid off the judgment (see Your next action): if it did, the redemption period ended on Sep 1, 2026; if not, it runs until Jun 1, 2027.');
      expect(caCourtMoveCaution(r.d, beforeDeed(r.d))).toBe('If the sale paid off the judgment with interest and costs, the redemption period ended on Sep 1, 2026; if not, it runs until Jun 1, 2027 (Your next action asks which). Remodeling or a sale before it ends puts that money at risk if someone redeems.*');
      const all = surfaces(r);
      expect(all).not.toMatch(/has ended|ended \d+ days ago|— ended|— passed|period ended on Sep 1, 2026(?!;| if the sale paid off)/); // (calows18: every “ended on” is conditional)
      expect(dealPacketText(r.d, r.p, r.now)).toContain('Next: whether the sale paid off the judgment');
    }
  });
  it('once the 1-year end has passed: ended, whichever it was', () => {
    const r = seed({ id: 'py', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-06', true), YES('2025-06-07')], '2026-12-10', { ...pick('py'), ...owned('py', '2025-06-02') });
    expect(stageHint('owned', r.d)).toBe('The redemption period has ended, whether it was 1 year or 3 months (the next step, below, asks which): find out whether anyone redeemed, then get the deed.');
    // (without a pick: as before)
    const n = seed({ id: 'pn', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), YES('2026-06-07')], '2026-12-10', owned('pn', '2026-06-02'));
    expect(datesLines(n)).toContain('Jun 1, 2027: Redemption period ends (worked out from the sale day; confirm it) — open');
  });
});

describe('T25-F1 and CL25-3: a sold deal after its answer keeps a sold step', () => {
  it('“It says the sale was subject to redemption”: the attorney step until the end passes', () => {
    for (const plan of ['rent', 'commercial', 'flip'] as const) {
      const r = seed({ id: `y${plan}`, kind: 'court', stage: 'owned', plan }, nocert('2026-10-01'), '2026-12-10', soldOwned(`y${plan}`, '2026-10-02', '2026-12-01'));
      const y = press(r, 'It says the sale was subject to redemption: mark it');
      expect(y.t.key).toBe('ca-court-sold-yes');
      // (calows18, CL26-2 and CL26-3: the dates Key dates shows, what comes next, and a way to finish)
      expect(y.t.label).toBe('Ask your attorney what your sale of 7 Elm St on Dec 1, 2026 means for your buyer’s title*: the sale was subject to redemption, so someone may still redeem until Oct 1, 2027, or only until Jan 1, 2027 if the sale paid off the judgment with interest and costs. Once the period ends, Your next action asks whether anyone redeemed.');
      expect(stageHint('owned', y.d)).toBe('You sold it on Dec 1, 2026, and the sale was subject to redemption: someone may still redeem until the period ends. See the next step, below.');
      expect(surfaces(y)).not.toMatch(/You hold a certificate|Record .* rent|Find your next property|Renting or holding/);
      expect(nextAction(y.d, y.p, y.now).text).toContain('Ask your attorney what your sale of 7 Elm St');
    }
    // (with a certificate marked: “Mark the sale subject to redemption”, and the certificate states the period)
    const c = press(seed({ id: 'yc', kind: 'court', stage: 'owned', plan: 'commercial' }, cert('2026-10-01', '2026-10-06'), '2026-12-10', soldOwned('yc', '2026-10-02', '2026-12-01')), 'Mark the sale subject to redemption');
    expect(c.t.label).toContain('or only until Jan 1, 2027 if the sale paid off the judgment with interest and costs. Your certificate of sale states which (CCP 729.040(c)(3)).');
    // (a typed end in use is given as its date)
    const t = seed({ id: 'yt', kind: 'court', stage: 'owned' }, [...sale('2026-01-05'), row('Redemption period ends', '2027-03-01'), YES('2026-01-06')], '2026-12-10', soldOwned('yt', '2026-01-06', '2026-11-01'));
    expect(t.t.label).toContain('someone may still redeem until Mar 1, 2027, the date you entered (later than the law’s end of Jan 5, 2027).');
    // (after the end: the redemption steps, as before)
    const e = seed({ id: 'ye', kind: 'court', stage: 'owned' }, [...nocert('2025-06-01'), YES('2025-06-07')], '2026-12-10', soldOwned('ye', '2025-06-02', '2026-11-20'));
    expect(e.t.label).toMatch(/^The redemption period ended 192 days ago \(Jun 1, 2026\): ask the sheriff’s civil office/);
  });
  it('“It doesn’t say so”: the deed of sale step, until it’s marked in hand; no reader rows lost', () => {
    const r = seed({ id: 'n1', kind: 'court', stage: 'owned', plan: 'flip' }, nocert('2026-10-01'), '2026-12-10', soldOwned('n1', '2026-10-02', '2026-12-01'));
    const no = press(r, NO_LABEL);
    expect(no.t.key).toBe('ca-court-sold-no');
    expect(no.t.label).toBe('Get your deed of sale for 7 Elm St from the levying officer (usually the sheriff) if you don’t have it (CCP 701.660). Then ask your attorney whether your buyer needs anything more from you*');
    expect(labels(no)).toEqual(['I have the deed of sale: mark it handled']);
    expect(stageHint('owned', no.d)).toBe('You sold it on Dec 1, 2026, and the sale had no redemption period: get your deed of sale if you don’t have it. See the next step, below.');
    expect(surfaces(no)).not.toMatch(/Find your next property|Renting or holding/);
    const done = press(no, 'I have the deed of sale: mark it handled');
    expect(done.p.dates.find((x) => x.what === 'Deed or certificate recorded')).toMatchObject({ when: '', resolved: true });
    expect(done.p.dates).toHaveLength(no.p.dates.length);
    expect(done.t.key).not.toBe('ca-court-sold-no');
    // (ended, the sold redemption step's own answer: the same)
    const e = press(seed({ id: 'n2', kind: 'court', stage: 'owned' }, nocert('2025-06-01'), '2026-12-10', soldOwned('n2', '2025-06-02', '2026-11-20')), NO_LABEL);
    expect(e.t.key).toBe('ca-court-sold-no');
    // (a deed of sale already marked: nothing to ask)
    const h = seed({ id: 'n3', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Deed or certificate recorded', '2025-06-05', true), row('Notice of sale: no redemption (deed of sale)', '2025-06-06', true, 'The notice of sale')], '2026-12-10', soldOwned('n3', '2025-06-02', '2026-11-20'));
    expect(h.t.key).not.toBe('ca-court-sold-no');
  });
  it('“No one redeemed”: the deed step, as the line says', () => {
    const r = press(seed({ id: 'd1', kind: 'court', stage: 'owned' }, cert('2025-06-01', '2025-06-06'), '2026-12-10', soldOwned('d1', '2025-06-02', '2026-11-20')), 'No one redeemed: mark it handled');
    expect(r.t.key).toBe('ca-court-sold-deed');
    expect(labels(r)).toEqual(['I have the deed, and it’s recorded: mark it handled']);
    expect(stageHint('owned', r.d)).toMatch(/^No one redeemed: get the deed from the levying officer/);
  });
});

describe('CL25-6, CL25-1, C25-F2, C25-F3 and CL25-4: the sold step', () => {
  it('the question first, each outcome in its button’s order, no comparison while the period runs', () => {
    const r = seed({ id: 's1', kind: 'court', stage: 'owned' }, nocert('2026-06-01'), '2026-12-10', soldOwned('s1', '2026-06-02', '2026-11-01'));
    expect(r.t.label).toBe(`Check the notice of sale for 7 Elm St: does it say the sale was subject to redemption? If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it (CCP 701.660). If it does, someone may still redeem until the period ends (${WORDS}): ask your attorney what that means for your buyer’s title*.`);
    expect(labels(r)).toEqual([NO_LABEL, 'It says the sale was subject to redemption: mark it', /* (X1c, TX2-F2) */ 'Someone redeemed it after I sold it: settle the money']);
    const c = seed({ id: 's2', kind: 'court', stage: 'owned' }, cert('2026-10-01', '2026-10-06'), '2026-12-10', soldOwned('s2', '2026-10-02', '2026-12-01'));
    expect(c.t.label).toBe(`Ask your attorney what your sale of 7 Elm St on Dec 1, 2026 means for your buyer’s title*. ${CERT}: someone may still redeem until the period ends (${WORDS}; your certificate of sale states which, CCP 729.040(c)(3)).`);
  });
  it('ended: the question first; the sold-date sentence names the sheriff’s sale and sits with its outcome; the line doesn’t promise who redeemed', () => {
    const r = seed({ id: 's3', kind: 'court', stage: 'owned' }, nocert('2025-06-01'), '2026-12-10', soldOwned('s3', '2025-06-02', '2026-03-01'));
    expect(r.t.label).toBe(`Check the notice of sale for 7 Elm St: does it say the sale was subject to redemption? If it does, the redemption period has ended (${WORDS}): ask the sheriff’s civil office in writing whether anyone redeemed, then press “No one redeemed” or “Someone redeemed it” once they answer. You sold it on Mar 1, 2026, within a year of the sheriff’s sale: if the period was 1 year, you sold before it ended, so ask your attorney what that means for your buyer’s title*. If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it (CCP 701.660).`);
    expect(stageHint('owned', r.d)).toBe('You sold it on Mar 1, 2026: check the notice of sale now (the next step, below) to see whether the sale was subject to redemption.');
  });
});

describe('CL25-7, CL25-2 and CL25-5: Key dates agrees', () => {
  it('a certificate marked on a sold deal: the row says the certificate states the period', () => {
    const r = seed({ id: 'k1', kind: 'court', stage: 'owned' }, cert('2025-10-01', '2025-10-06'), '2026-12-10', soldOwned('k1', '2025-10-02', '2026-02-15'));
    expect(datesLines(r)).toContain('Oct 1, 2026: Redemption period ends (worked out from the sale day; your certificate of sale states the period: confirm it) — ended');
    expect(`${datesLines(r).join('\n')}\n${dealPacketText(r.d, r.p, r.now)}`).not.toMatch(/if the notice of sale says the sale is subject to redemption/);
    // (unsold, where the question still asks both answers: unchanged)
    const u = seed({ id: 'k2', kind: 'court', stage: 'owned' }, cert('2026-10-01', '2026-10-06'), '2026-12-10', owned('k2', '2026-10-02'));
    expect(datesLines(u).join('\n')).toMatch(/if the notice of sale says the sale is subject to redemption; confirm it\)/);
  });
  it('a typed end earlier than the law’s: the row and the Next line say which end the count uses', () => {
    const r = seed({ id: 'k3', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-05', true), row('Redemption period ends', '2026-09-01')], '2026-12-10', owned('k3', '2026-06-02'));
    expect(datesLines(r)).toContain(`Sep 1, 2026: Redemption period ends (the date you entered; if the notice of sale says the sale is subject to redemption, the law’s end is ${WORDS}, CCP 729.030) — open: your date has passed, but the law’s end may be later`);
    expect(datesLines(r)).toContain('Next: Redemption period ends, in 173 days (if the notice of sale says the sale is subject to redemption; counted to 1 year after the sale, not to the date you entered)');
    expect(dealPacketText(r.d, r.p, r.now)).toContain('counted to 1 year after the sale, not to the date you entered');
  });
  it('the deed date against the sheriff’s sale, in plain words', () => {
    const r = seed({ id: 'k4', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded'), row('Deed delivered (if no one redeemed)', '2026-02-01')], '2026-12-10', soldOwned('k4', '2025-06-02', '2026-11-20'));
    expect(r.t.label).toContain(' Your deed is dated Feb 1, 2026, 8 months after the sheriff’s sale: if the period was 1 year, that’s before it ended, so ask your attorney what that means for your buyer’s title*.');
    expect(r.t.label).not.toMatch(/\([^)]*\(/);
    const e = seed({ id: 'k5', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded'), row('Deed delivered (if no one redeemed)', '2025-08-01')], '2026-12-10', soldOwned('k5', '2025-06-02', '2026-11-20'));
    expect(e.t.label).toContain(' Your deed is dated Aug 1, 2025, 2 months after the sheriff’s sale, before the period ended: ask your attorney what that means for your buyer’s title*.');
  });
});
