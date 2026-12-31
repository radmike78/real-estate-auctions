import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { caWindowWords, caWindowWhy, dealPacketText, EMPTY_PACKET, loadPacket, nextAction, packetSections, savePacket, type PacketData } from './dealPacket';
import { caRedeemedAfterSale, dealNextTask, stageHint, stageTasks, taskHeadParts } from './dealStage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows23: LOW batch 23 (round CA-31). California court, HOA and trustee sales: every holiday a 2924m roll passes, named
// (T31-F1); the moved 45-day end's "You'll have" (CL31-4); an HOA's 90 days on a Civil Code-only holiday (C31-F1); a sold
// deal redeemed after the sale (T31-F2, CL31-2, C31-F2, CL31-3); a sold deal stays sold after an undated deed (T31-F3); the
// sale and the attorney question on the ended step (CL31-5); short California headings (CL31-1).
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
const REDEEMED = 'Someone redeemed it: collect the payoff';
const REDEEMED_SOLD = 'Someone redeemed it after I sold it: settle the money'; // (calows24, T32-F2: a sold California court or HOA deal)

afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });


const P = (s: string) => ({ ...EMPTY_PACKET, dates: [row('Sale day', s)] });


const words = (t: string) => t.trim().split(/\s+/).length;
const HOA_SOLD = (sold: string) => soldOwned('h', '2027-07-13', sold);

describe('T31-F1: every holiday a 2924m roll passes is named', () => {
  it('Thanksgiving and the court-only day after it', () => {
    expect(caWindowWords(P('2027-11-10'), 15)).toBe('when the 15-day window ends (its 15th day, Nov 25, 2027, is Thanksgiving, a state holiday, and Nov 26, 2027, is the day after Thanksgiving, a court holiday, so DeedOwl runs it to the next business day to be safe*)');
    expect(caWindowWords(P('2026-10-12'), 45)).toContain('its 45th day, Nov 26, 2026, is Thanksgiving, a state holiday, and Nov 27, 2026, is the day after Thanksgiving, a court holiday, so DeedOwl runs it');
  });
  it('a weekend, or a holiday, then a Monday holiday', () => {
    expect(caWindowWords(P('2026-01-02'), 15)).toBe('when the 15-day window ends (its 15th day, Jan 17, 2026, is a Saturday, and Jan 19, 2026, is Martin Luther King Jr. Day, a state holiday, so it runs to the next business day*)');
    expect(caWindowWhy(P('2027-01-28'), 15, 'Civ. Code 2924m')).toBe('Civ. Code 2924m; its 15th day, Feb 12, 2027, is Lincoln Day, a state holiday, and Feb 15, 2027, is Presidents’ Day, a state holiday, so it runs to the next business day*');
  });
  it('a single day keeps its words; an unmoved end has none', () => {
    expect(caWindowWords(P('2027-09-26'), 15)).toBe('when the 15-day window ends (its 15th day, Oct 11, 2027, is Columbus Day, a state holiday, so it runs to the next business day*)');
    expect(caWindowWhy(P('2027-03-17'), 15)).toBe('');
  });
});

describe('CL31-4 and CL31-1: the moved 45-day end', () => {
  it('says “once the window ends”, and the heading stops before the roll note', () => {
    const m = seed({ id: 'w3', kind: 'trustee', stage: 'contract' }, [...sale('2027-10-06'), row('An eligible bidder gave notice of intent to bid', '2027-10-07', true, 'The trustee')], '2027-10-08');
    expect(m.t.produces).toMatch(/^the trustee’s answer once the window ends\. /);
    expect(taskHeadParts(m.t.label, m.d.name, 'CA')).toEqual(['An eligible bidder gave notice for 7 Elm St, so your win isn’t final until 5 p.m. on Nov 22, 2027: until then that bidder can outbid you.', 'That’s when the 45-day window ends (Civ. Code 2924m; its 45th day, Nov 20, 2027, is a Saturday, so it runs to the next business day*).']);
    const u = seed({ id: 'w4', kind: 'trustee', stage: 'contract' }, [...sale('2027-09-26'), row('An eligible bidder gave notice of intent to bid', '2027-09-27', true, 'The trustee')], '2027-09-30');
    expect(u.t.produces).toMatch(/^the trustee’s answer once the 45 days pass\. /);
  });
});

describe('C31-F1: an HOA’s 90 days on a Civil Code-only holiday', () => {
  it('Columbus Day: the sold step runs through the next business day, named and hedged', () => {
    const a = seed({ id: 'h', kind: 'hoa', stage: 'owned' }, sale('2027-07-13'), '2027-09-05', HOA_SOLD('2027-09-01'));
    expect(a.t.key).toBe('ca-hoa-sold');
    expect(a.t.label).toContain('so someone may still redeem until Oct 11, 2027, Columbus Day, a state holiday, or until the next business day, Oct 12, 2027, if Civ. Code 10 applies*.' /* (calows24, C32-F1) */);
    const b = read('h', '2027-10-12T19:00:00Z');
    expect(b.t.key).toBe('ca-hoa-sold');
    expect(b.t.label).toContain('until the next business day, Oct 12, 2027, today. The period’s last day, Oct 11, 2027, was Columbus Day, a state holiday (Civ. Code 10*).'); // (calows25, CL34-2)
    expect(stageHint('owned', b.d)).toContain('someone may still redeem until the next business day, Oct 12, 2027, today');
  });
  it('a Saturday with Columbus Day after it names both', () => {
    const a = seed({ id: 'h', kind: 'hoa', stage: 'owned' }, sale('2027-07-11'), '2027-10-08', soldOwned('h', '2027-07-11', '2027-08-01'));
    expect(a.t.label).toContain('until Oct 9, 2027, a Saturday, or to be safe until Oct 12, 2027*. CCP 12a would run it to Oct 11, 2027, Columbus Day, a state holiday, so DeedOwl counts to the next business day*.' /* (calows24, C32-F1; calows25, CL34-2: the safe date first) */);
  });
  it('the ended step (not sold) doesn’t call it over without the hedge on that day', () => {
    const a = seed({ id: 'h', kind: 'hoa', stage: 'owned' }, sale('2027-07-13'), '2027-10-12', owned('h', '2027-07-13'));
    expect(a.t.label).toBe('The redemption period for 7 Elm St may still run today, Oct 12, 2027: wait until after today before you mark that no one redeemed. Its last day, Oct 11, 2027, was Columbus Day, a state holiday, so it may run to the next business day (Civ. Code 10; whether it applies is a legal question*). DeedOwl doesn’t work out Lunar New Year, Diwali, the two Eids or days the Governor or President appoints: if the end, or the day it would move to, falls on one, it may move later, so confirm it with whoever ran the sale*. After today, ask the HOA’s foreclosure agent in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.' /* (calows24, CL32-1, C32-F1, C32-F2; calows25, CL34-4) */);
    expect(read('h', '2027-10-13T19:00:00Z').t.label).toMatch(/^The redemption period ended yesterday \(Oct 12, 2027, to be safe\*; its last day was Oct 11, 2027\): / /* (xs1, CL35-1) */);
    const g = seed({ id: 'g', kind: 'hoa', stage: 'owned' }, sale('2026-01-24'), '2026-04-27', owned('g', '2026-01-24'));
    expect(g.t.label).toMatch(/^The redemption period for 7 Elm St may still run today, Apr 27, 2026: wait until after today before you mark that no one redeemed\. Its last day, Apr 24, 2026, was Genocide Remembrance Day, a state holiday, and Civ\. Code 10 moves a holiday end to the next business day, and it’s unclear whether that’s Saturday, Apr 25, 2026 \(Civ\. Code 9 makes Saturday a business day, but Gov\. Code 6702 closes public offices on Saturday afternoons\), so DeedOwl counts to Monday, Apr 27, 2026, to be safe\*\. /); // (xs1, CL35-2) // (calows24, CL32-1, C32-F1: a Friday, so only a mix of rules reaches Monday; calows25, C34-F1: the Saturday hedged, Monday not called the next business day)
  });
  it('a sale on the next business day counts as inside', () => {
    const a = seed({ id: 'h', kind: 'hoa', stage: 'owned' }, sale('2027-07-13'), '2027-10-12', HOA_SOLD('2027-10-12'));
    expect(a.t.key).toBe('ca-hoa-sold');
  });
  it('a court period stays on CCP 12a: Columbus Day isn’t a court holiday', () => {
    const c = seed({ id: 'c', kind: 'court', stage: 'owned' }, [...sale('2026-10-11'), row('Certificate of sale recorded', '2026-10-15', true), YES('2026-10-16'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2026-10-17', true, 'Me'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')], '2027-10-12', owned('c', '2026-10-11'));
    expect(c.t.label).toMatch(/^The redemption period ended 1 day ago \(Oct 11, 2027\): /);
    expect(c.t.label).not.toMatch(/Civ\. Code 10/);
  });
});

describe('T31-F2, CL31-2, C31-F2 and CL31-3: redeemed after the reader sold', () => {
  it('“You’ll have” is short, promises no payoff to the reader, and the money is settled as the attorney advises', () => {
    const r = seed({ id: 'r1', kind: 'court', stage: 'owned' }, nocert('2026-06-01'), '2026-12-19', { ...pick('r1'), ...soldOwned('r1', '2026-06-02', '2026-11-01') });
    const a = press(r, REDEEMED_SOLD);
    expect(a.t.produces).toBe('the redemption money settled as your attorney advises, with a receipt. The person who redeemed deposits it with the levying officer (usually the sheriff), who pays it to the purchaser at the sheriff’s sale (you, on its records), and a certificate of redemption is recorded (CCP 729.060, 729.080(b)). Ask the sheriff’s civil office when it will be paid. Then mark it finished');
    expect(words(a.t.produces)).toBeLessThan(65); // (calows24, CL32-3: the purchaser named, 62 words)
    expect(a.t.produces).not.toMatch(/payoff|you paid|you received|receipts ready/);
    expect(caRedeemedAfterSale(a.d)).toBe(true);
    const h = seed({ id: 'r2', kind: 'hoa', stage: 'owned' }, sale('2026-11-01'), '2027-02-02', soldOwned('r2', '2026-11-02', '2026-12-01'));
    const ha = press(h, REDEEMED_SOLD);
    expect(ha.t.produces).toContain('deposits it with the trustee who ran the sale*, who pays it to the purchaser at the trustee’s sale (you, on its records*), and a certificate of redemption is recorded (CCP 729.060, 729.080(b), which CCP 729.035 applies to an HOA sale*)');
  });
  it('unsold and Nevada deals keep their payoff words', () => {
    const u = seed({ id: 'r3', kind: 'court', stage: 'closed' }, [...nocert('2025-06-01'), YES('2025-06-07'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2025-06-08', true, 'Me')], '2026-12-10');
    const ua = press(u, REDEEMED);
    expect(ua.t.produces).toMatch(/^the payoff \(your price, plus /);
    expect(caRedeemedAfterSale(ua.d)).toBe(false);
    const n = seed({ id: 'n1', kind: 'hoa', state: 'NV', county: 'Clark', stage: 'owned' }, sale('2026-11-01'), '2026-12-02', soldOwned('n1', '2026-11-02', '2026-11-20'));
    expect(caRedeemedAfterSale(n.d)).toBe(false);
  });
});

describe('T31-F3: a sold-before-deed deal stays sold after the undated deed press', () => {
  it('no month after the sale, and the closing step stays done; no date is written', () => {
    const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10'].map(mo);
    const r = seed({ id: 's1', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), YES('2026-06-07'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2026-06-08', true, 'Me'), row('Redemption period ends', '2027-06-01', true, 'The levying officer (usually the sheriff)'), row('Deed delivered (if no one redeemed)'), ASKED('2026-10-20')], '2027-06-03', soldOwned('s1', '2026-06-01', '2026-10-15', months));
    expect(r.t.key).toBe('ca-court-sold-deed');
    const a = press(r, 'I have the deed, and it’s recorded: mark it handled');
    const deed = a.p.dates.find((x) => x.what === 'Deed delivered (if no one redeemed)')!;
    expect(deed.resolved).toBe(true);
    expect(deed.when).toBe('');
    const all = stageTasks(a.d, 'owned', a.p, a.now);
    expect(all.find((x) => x.key === 'sold-close')?.done).toBe(true);
    expect(all.some((x) => x.key === 'month' || x.key === 'review')).toBe(false);
    expect(a.t.label).not.toMatch(/Nov 2026|rent and costs/);
  });
});

describe('CL31-5: the ended step keeps the sale and the attorney question', () => {
  it('HOA sold inside the 90 days, “I asked my attorney” never pressed', () => {
    const r = seed({ id: 'e1', kind: 'hoa', stage: 'owned' }, sale('2026-12-06'), '2027-03-20', soldOwned('e1', '2026-12-06', '2027-01-10'));
    expect(r.t.label).toBe('The redemption period ended 12 days ago (Mar 8, 2027, to be safe*; its last day was Mar 6, 2027): ask the HOA’s foreclosure agent in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed. You sold it on Jan 10, 2027, before the period ended: ask your attorney what it means for your buyer’s title*.');
    expect(stageHint('owned', r.d)).toBe('The redemption period ended on Mar 6, 2027: find out whether anyone redeemed, then get the deed. You sold it on Jan 10, 2027, before the period ended: ask your attorney what it means for your buyer’s title*.');
    const asked = seed({ id: 'e2', kind: 'hoa', stage: 'owned' }, [...sale('2026-12-06'), ASKED('2027-03-01')], '2027-03-20', soldOwned('e2', '2026-12-06', '2027-01-10'));
    expect(asked.t.label).not.toMatch(/You sold it/);
    expect(stageHint('owned', asked.d)).not.toMatch(/You sold it/);
    const after = seed({ id: 'e3', kind: 'hoa', stage: 'owned' }, sale('2026-12-06'), '2027-03-20', soldOwned('e3', '2026-12-06', '2027-03-10'));
    expect(after.t.label).not.toMatch(/You sold it/);
  });
  it('a court deal answered 1 year, sold inside it', () => {
    const r = seed({ id: 'e4', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-05', true), YES('2025-06-06'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2025-06-07', true, 'Me'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')], '2026-12-19', soldOwned('e4', '2025-06-01', '2026-01-15'));
    expect(r.t.label).toMatch(/ You sold it on Jan 15, 2026, before the period ended: ask your attorney what it means for your buyer’s title\*\.$/);
    expect(surfaces(r)).toContain('You sold it on Jan 15, 2026, before the period ended');
  });
});

describe('CL31-1: California headings', () => {
  it('a long first sentence splits at its first “: ” outside a citation or quotation', () => {
    const r = seed({ id: 't1', kind: 'trustee', stage: 'contract' }, sale('2027-11-10'), '2027-11-12');
    const [head, rest] = taskHeadParts(r.t.label, r.d.name, 'CA');
    expect(head).toBe('If 7 Elm St is a home of 1–4 units sold under a first deed of trust or mortgage, your win isn’t final yet');
    expect(rest).toMatch(/^Eligible bidders, such as eligible tenants and certain nonprofits, can send the trustee a bid .* to be safe\*\)\.$/);
    expect(words(head)).toBeLessThanOrEqual(30);
    const l = 'Press “Do this: then that” for Pine St and also some more words that go on and on and on until the heading is long enough to pass thirty words (Civ. Code 1: a rule): then the rest';
    expect(taskHeadParts(l, 'Pine St', 'CA')[0]).toBe('Press “Do this: then that” for Pine St and also some more words that go on and on and on until the heading is long enough to pass thirty words (Civ. Code 1: a rule)');
  });
  it('the deed-of-sale step stops at its first sentence', () => {
    const d = seed({ id: 'd2', kind: 'court', stage: 'owned' }, [...sale('2026-06-01'), NO('2026-06-07'), row('Deed or certificate recorded')], '2026-12-19', soldOwned('d2', '2026-06-02', '2026-12-01'));
    expect(taskHeadParts(d.t.label, d.d.name, 'CA')).toEqual(['Get your deed of sale for 7 Elm St from the levying officer (usually the sheriff) if you don’t have it (CCP 701.660).', 'Then ask your attorney whether your buyer needs anything more from you*.']);
  });
  it('other states keep their split', () => {
    const l = 'If 9 Oak St is a home of many units sold under a first deed of trust, your win isn’t final yet: bidders can send the trustee a bid or a notice until 5 p.m. on a day far away, after the sale ends. Then wait';
    expect(taskHeadParts(l, '9 Oak St', 'NV')).toEqual(taskHeadParts(l, '9 Oak St'));
    expect(taskHeadParts(l, '9 Oak St', 'NV')[0]).toMatch(/after the sale ends\.$/);
    expect(taskHeadParts(l, '9 Oak St', 'CA')[0]).toBe('If 9 Oak St is a home of many units sold under a first deed of trust, your win isn’t final yet');
  });
});
