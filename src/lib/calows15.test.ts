import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { fileWords, dealPacketText, EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { beforeDeed, caCourtMoveCaution, dealNextTask, stageHint } from './dealStage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows15: LOW batch 15 (round CA-23). On a California court sale whose notice-of-sale question is unanswered, nothing
// states the redemption period (or its end date) as fact: T23-F1 (the Won-paid stage line), CL23-2 (the open-question
// line once the end has passed), T23-F2, CL23-1 and C23-F1 (a sold deal: the stage line, Your next action and Key dates
// agree, and the 1-year planning default isn't given as the end), T23-F3 (the "Move it to Owned" caution).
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
const YES = 'It says the sale is subject to redemption: mark it';
const sale = (day: string): Row[] => [row('Sale day', day, true), row('Payment deadline', day, true)];
const owned = (id: string, boughtOn: string, sold?: { on: string; price: number }) => ({ [OWNED_KEY]: { [id]: { boughtOn, months: [], ...(sold ? { sold } : {}) } } });
const datesLines = (r: ReturnType<typeof seed>) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;
const WORDS = '1 year after the sale, or 3 months if the sale paid off the judgment with interest and costs'; // (calows16, C24-F1 and CL24-4)

describe('T23-F1: Won and paid, the question open, the end passed', () => {
  it('the stage line is conditional and points at the question; after “Yes” it says the period is over', () => {
    let r = seed({ id: 'w1', kind: 'court', stage: 'contract' }, [...sale('2025-06-01'), row('Redemption period ends', '2026-06-01')], '2026-12-10');
    // (calows16, CL24-3: the certificate if you don't have it, then whether anyone redeemed, then the move)
    expect(stageHint('contract', r.d)).toBe('Paid. Check the notice of sale first (the next step, below). If the sale is subject to redemption, the redemption period has ended (see Key dates): get your certificate of sale from the levying officer if you don’t have it, find out whether anyone redeemed, then move it to the next stage.');
    expect(r.t.key).toBe('ca-court-redemption');
    r = press(r, YES);
    expect(stageHint('contract', r.d)).toBe('Paid, and the redemption period is over: move it to the next stage once you have the certificate of sale (see the next task).');
    const c = seed({ id: 'w2', kind: 'court', stage: 'contract', plan: 'commercial' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-10', true)], '2026-12-10');
    expect(stageHint('contract', c.d)).toBe('Paid. Check the notice of sale first (the next step, below). If the sale is subject to redemption, the redemption period has ended (see Key dates): find out whether anyone redeemed, then move it to the next stage.');
  });
  it('Nevada keeps its line', () => {
    const nv = seed({ id: 'w3', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, [...sale('2025-06-01')], '2026-12-10');
    expect(stageHint('contract', nv.d)).toBe('Paid, and the redemption period is over: move it to the next stage once you have the certificate of sale (see the next task).');
  });
});

describe('CL23-2: the open-question line once the end has passed', () => {
  const PAST = 'Check the notice of sale first (the next step, below). If the sale is subject to redemption, the redemption period has ended (see Key dates): find out whether anyone redeemed before you remodel or sell*.';
  const AHEAD = 'Check the notice of sale first (the next step, below). If the sale is subject to redemption, remodeling or a sale before the redemption period ends puts that money at risk if someone redeems*.';
  it('worked out (Owned) or typed (Certificate recorded): past says it has ended, as Key dates does', () => {
    const o = seed({ id: 'c1', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-06', true)], '2026-12-10', owned('c1', '2025-06-02'));
    expect(stageHint('owned', o.d)).toBe(PAST);
    expect(o.t.key).toBe('ca-court-redemption');
    expect(datesLines(o).join('\n')).toMatch(/this period has ended: answer the notice-of-sale question in Your next action first/);
    const c = seed({ id: 'c2', kind: 'court', stage: 'closed', plan: 'flip' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-06', true), row('Redemption period ends', '2026-06-01')], '2026-12-10');
    expect(stageHint('closed', c.d)).toBe(PAST);
    expect(c.t.key).toBe('ca-court-redemption');
  });
  it('ahead, or a typed end earlier than the law’s: the line is unchanged', () => {
    const f = seed({ id: 'c3', kind: 'court', stage: 'closed' }, [...sale('2026-10-01'), row('Certificate of sale recorded', '2026-10-06', true)], '2026-12-10');
    expect(stageHint('closed', f.d)).toBe(AHEAD);
    const e = seed({ id: 'c4', kind: 'court', stage: 'closed' }, [...sale('2026-10-01'), row('Certificate of sale recorded', '2026-10-06', true), row('Redemption period ends', '2026-12-05')], '2026-12-10');
    expect(stageHint('closed', e.d)).toBe(AHEAD);
  });
});

describe('T23-F2, CL23-1 and C23-F1: a sold court deal with the question never answered', () => {
  it('ended, blank row: the line, Your next action, Key dates and the download agree, with no planning-default date', () => {
    // (calows16: no certificate of sale marked (calows16.test.ts has the certificate's texts); CL24-5: the line points at the step)
    const r = seed({ id: 's1', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')], '2026-12-10', owned('s1', '2025-06-02', { on: '2026-11-20', price: 300000 }));
    const line = 'You sold it on Nov 20, 2026: check the notice of sale now (the next step, below) to see whether the sale was subject to redemption.' /* (calows17, CL25-4) */;
    expect(stageHint('owned', r.d)).toBe(line);
    // (calows17, CL25-6: the question first, then each outcome)
    const step = `Check the notice of sale for 7 Elm St: does it say the sale was subject to redemption? If it does, the redemption period has ended (${WORDS}): ask the sheriff’s civil office in writing whether anyone redeemed, then press “No one redeemed” or “Someone redeemed it” once they answer. If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it (CCP 701.660).`;
    expect(r.t.label).toBe(step);
    expect(r.t.text).toBe(step);
    expect(buttonsOf(r).map((b) => b.props.children)).toEqual(['No one redeemed: mark it handled', 'Someone redeemed it after I sold it: settle the money', 'The notice doesn’t say so: mark it']); // (calows16, T24-F2; calows18, C26-F2 and CL26-1: the notice's own label, last, with its outcome)
    expect(datesLines(r).find((l) => /Redemption period ends/.test(l))).toMatch(/if the notice of sale says the sale is subject to redemption; confirm it\) — ended$/); // (calows16, CL24-6)
    const dl = dealPacketText(r.d, r.p, r.now);
    expect(dl).toContain(fileWords(step)); // (X1l, T11-2: the download's own pointer, NEXT ACTION above)
    expect(dl).not.toMatch(/The redemption period ended \d+ days ago/);
    // (No one redeemed: the row is ticked, without the worked-out date (calows16, T24-F2), and the question no longer shapes the line.)
    const t = press(r, 'No one redeemed: mark it handled');
    expect(t.p.dates.find((x) => x.what === 'Redemption period ends')).toMatchObject({ when: '', resolved: true });
    expect(t.p.dates).toHaveLength(r.p.dates.length);
    expect(stageHint('owned', t.d)).toMatch(/^No one redeemed: get the deed/);
  });
  it('ended, typed: its date is shown; sold before it ended: the attorney step', () => {
    const r = seed({ id: 's2', kind: 'court', stage: 'owned', plan: 'flip' }, [...sale('2025-06-01'), row('Certificate of sale recorded'), row('Redemption period ends', '2026-06-01')], '2026-12-10', owned('s2', '2025-06-02', { on: '2026-11-20', price: 300000 }));
    expect(stageHint('owned', r.d)).toBe('You sold it on Nov 20, 2026: check the notice of sale now (the next step, below) to see whether the sale was subject to redemption.' /* (calows17, CL25-4) */);
    expect(r.t.label).toMatch(/^Check the notice of sale for 7 Elm St: does it say the sale was subject to redemption\? If it does, the redemption period ended 192 days ago \(Jun 1, 2026\): ask the sheriff’s civil office in writing whether anyone redeemed, then press “No one redeemed” or “Someone redeemed it” once they answer\. If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it \(CCP 701\.660\)\.$/);
    expect(datesLines(r).find((l) => /Redemption period ends/.test(l))).toBe('Jun 1, 2026: Redemption period ends — ended, if the notice of sale says the sale is subject to redemption');
    const b = seed({ id: 's3', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-10', true)], '2026-12-10', owned('s3', '2025-06-02', { on: '2026-03-01', price: 300000 }));
    // (calows16, CL24-2: the step compares the dates for the reader)
    expect(stageHint('owned', b.d)).toBe('You sold it on Mar 1, 2026: your certificate of sale means the sale was subject to redemption (CCP 729.040), and the period has ended. See the next step, below.');
    expect(b.t.label).toMatch(/ You sold it on Mar 1, 2026, within a year of the sheriff’s sale: if the period was 1 year, you sold before it ended, so ask your attorney what that means for your buyer’s title\*\.$/);
  });
  it('ahead: a step for the sale already made; a date only if typed', () => {
    const r = seed({ id: 's4', kind: 'court', stage: 'owned' }, [...sale('2026-10-01'), row('Certificate of sale recorded')], '2026-12-10', owned('s4', '2026-10-02', { on: '2026-12-01', price: 300000 }));
    // (calows16, CL24-1 and CL24-5: the notice of sale leads Your next action, and the line points at it)
    expect(stageHint('owned', r.d)).toBe('You sold it on Dec 1, 2026: check the notice of sale now (the next step, below): if the sale was subject to redemption, someone may still redeem.');
    expect(r.t.label).toBe(`Check the notice of sale for 7 Elm St: does it say the sale was subject to redemption? If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it (CCP 701.660). If it does, someone may still redeem until the period ends (${WORDS}): ask your attorney what that means for your buyer’s title*.`); // (calows17, CL25-6, CL25-1, C25-F2)
    expect(`${stageHint('owned', r.d)} ${r.t.label}`).not.toMatch(/Oct 1, 2027/);
    const t = seed({ id: 's5', kind: 'court', stage: 'owned' }, [...sale('2026-01-05'), row('Certificate of sale recorded', '2026-01-10', true), row('Redemption period ends', '2027-03-01')], '2026-12-10', owned('s5', '2026-01-06', { on: '2026-11-01', price: 300000 }));
    expect(t.t.label).toMatch(/^Ask your attorney what your sale of 7 Elm St on Nov 1, 2026 means for your buyer’s title\*\. .*: someone may still redeem until the period ends \(Mar 1, 2027\)\.$/); // (calows16: the certificate of sale is marked; a typed end is given as its date)
  });
  it('a “debt paid” pick in Fix and sell: 3 months, said so', () => {
    const fs = (id: string) => ({ [`fsf.bid.analyzed-${id}.v1`]: { redemptionMonths: 3, redemptionRatePct: 10 }, [`fsf.bid.analyzed-${id}.v1.typed.v1`]: ['rulePick_CA_court_caJudicialPaid'] });
    const r = seed({ id: 's8', kind: 'court', stage: 'owned', plan: 'flip' }, [...sale('2026-08-01'), row('Certificate of sale recorded', '2026-08-06', true)], '2026-12-10', { ...owned('s8', '2026-08-02', { on: '2026-12-01', price: 300000 }), ...fs('s8') });
    expect(r.t.label).toMatch(/^Ask the sheriff’s civil office in writing whether anyone redeemed 7 Elm St\. You marked the certificate of sale recorded, so the sale was subject to redemption \(CCP 729\.040\), and the redemption period has ended \(3 months after the sale, since you picked “debt paid”; your certificate of sale states the period, CCP 729\.040\(c\)\(3\)\)\. Once they answer, /); // (calows16, C24-F2; calows17, C25-F3; calows24, CL32-6: the question first)
    expect(r.t.label).not.toMatch(/attorney/); // (sold after the 3 months: no attorney step)
  });
  it('answered “Yes”, and Nevada: unchanged', () => {
    const y = seed({ id: 's6', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-10', true), row('Notice of sale: sold subject to redemption', '2026-10-07', true, 'The notice of sale')], '2026-12-10', owned('s6', '2025-06-02', { on: '2026-11-20', price: 300000 }));
    expect(y.t.label).toBe('The redemption period ended 192 days ago (Jun 1, 2026): ask the sheriff’s civil office in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.');
    const nv = seed({ id: 's7', kind: 'court', stage: 'owned', state: 'NV', county: 'Clark' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-10', true)], '2026-12-10', owned('s7', '2025-06-02', { on: '2026-11-20', price: 300000 }));
    expect(nv.t.label).toMatch(/^The redemption period ended \d+ days ago/);
    expect(datesLines(nv).join('\n')).not.toMatch(/if the notice of sale/);
  });
});

describe('T23-F3: the “Move it to Owned” caution while the question is open', () => {
  it('conditional; the date only if typed; other kinds, answers and states get none', () => {
    const r = seed({ id: 'm1', kind: 'court', stage: 'closed' }, [...sale('2026-10-01')], '2026-12-05');
    expect(caCourtMoveCaution(r.d, beforeDeed(r.d))).toBe(`Check the notice of sale first (Your next action). If it says the sale is subject to redemption, the redemption period runs ${WORDS}, and remodeling or a sale before it ends puts that money at risk if someone redeems.*`);
    const t = seed({ id: 'm2', kind: 'court', stage: 'closed' }, [...sale('2026-10-01'), row('Redemption period ends', '2027-10-01')], '2026-12-05');
    expect(caCourtMoveCaution(t.d, beforeDeed(t.d))).toMatch(/the redemption period runs until Oct 1, 2027, and remodeling/);
    const u = seed({ id: 'm3', kind: 'court', stage: 'closed' }, [row('Payment deadline', '2026-10-01', true)], '2026-12-05');
    expect(caCourtMoveCaution(u.d, beforeDeed(u.d))).toBe('Check the notice of sale first (Your next action). If it says the sale is subject to redemption, someone may still redeem: remodeling or a sale before you have the deed puts that money at risk if someone redeems.*');
    const p = seed({ id: 'm4', kind: 'court', stage: 'closed' }, [...sale('2025-06-01')], '2026-12-05');
    expect(caCourtMoveCaution(p.d, beforeDeed(p.d))).toBe('Check the notice of sale first (Your next action). If it says the sale is subject to redemption, the redemption period has ended (see Key dates): confirm no one redeemed and get the deed first.');
    const y = seed({ id: 'm5', kind: 'court', stage: 'closed' }, [...sale('2026-10-01'), row('Notice of sale: sold subject to redemption', '2026-10-07', true, 'The notice of sale')], '2026-12-05');
    expect(caCourtMoveCaution(y.d, beforeDeed(y.d))).toBe('');
    for (const [kind, state, county] of [['hoa', 'CA', 'Los Angeles'], ['irs', 'CA', 'Los Angeles'], ['court', 'NV', 'Clark'], ['hoa', 'NV', 'Clark']] as const) {
      const o = seed({ id: `m${kind}${state}`, kind, state, county, stage: 'closed' }, [...sale('2026-10-01')], '2026-12-05');
      expect(caCourtMoveCaution(o.d, beforeDeed(o.d))).toBe('');
    }
  });
});
