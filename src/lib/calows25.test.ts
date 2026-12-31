import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { caAskBack, cleanPacket, EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, redeemedRowEdit, redeemedWhoShown, REDEEMED_ROW, setDealStage, stageHint, stageTasks, taskHeadParts } from './dealStage';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { BeforeYouCommit } from '../components/CalculatorPage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows25: LOW batch 25 (round CA-34). The redemption row keeps its identity only on itself (T34-F1); sold-then-redeemed
// notes (T34-F2); Analyze's pointers (T33-F2, CL34-5); the HOA Friday holiday's Saturday (C34-F1); extension days that say
// one thing everywhere (CL34-1, CL34-2, CL34-3); the hedge (CL34-4); the settled row's Who (CL34-6).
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
const sale = (day: string): Row[] => [row('Sale day', day, true), row('Payment deadline', day, true)];
type Month = { month: string; rent: number; costs: number; note: string };
const owned = (id: string, boughtOn: string, sold?: { on: string; price: number }, months: Month[] = []) => ({ [OWNED_KEY]: { [id]: { boughtOn, months, ...(sold ? { sold } : {}) } } });
const soldOwned = (id: string, bought: string, on: string, months: Month[] = []) => owned(id, bought, { on, price: 300000 }, months);
const nocert = (s: string): Row[] => [...sale(s), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const YES = (on: string) => row('Notice of sale: sold subject to redemption', on, true, 'The notice of sale');
const datesLines = (r: R) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;


const HEDGE = 'DeedOwl doesn’t work out Lunar New Year, Diwali, the two Eids or days the Governor or President appoints: if the end, or the day it would move to, falls on one, it may move later, so confirm it with whoever ran the sale*.';
const add = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const hoa = (id: string, end: string, day: string, soldOn?: string) => soldOn
  ? seed({ id, kind: 'hoa', stage: 'owned' }, sale(add(end, -90)), day, soldOwned(id, add(end, -90), soldOn))
  : seed({ id, kind: 'hoa', stage: 'closed' }, [...sale(add(end, -90)), row('Certificate of sale recorded', add(end, -87), true)], day);
const waitOf = (r: R) => stageTasks(r.d, r.d.stage!, r.p, r.now).find((t) => t.key === 'redemption-wait')!.label;
const classes = (r: R) => buttonsOf(r).map((b) => `${b.props.children} [${(b.props as unknown as { className: string }).className}]`);
const LEVY = 'The levying officer (usually the sheriff), who holds the redemption money';
const soldCourt = (id: string, extra: Row[] = []) => seed({ id, kind: 'court', stage: 'closed' }, [...nocert('2025-06-01'), YES('2025-06-07'), ...extra], '2026-12-19', soldOwned(id, '2025-06-02', '2026-06-01'));
/** One keystroke's edit, as the Key dates textarea makes it: the row as stored, then the typed text. */
const type = (d: Deal, y: Row, typed: string) => redeemedRowEdit(d, y, typed);

afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });

describe('T34-F1: only the redemption row itself maps “Redemption money settled” back', () => {
  it('the redemption row keeps its record through a delete-and-retype, select-all retype, paste, case and leading spaces', () => {
    const r = soldCourt('k1', [row(REDEEMED_ROW, '', false, LEVY)]);
    const y0 = r.p.dates.find((x) => x.what === REDEEMED_ROW)!;
    // (Backspace: the row is renamed, but keeps its identity.)
    const y1 = type(r.d, y0, 'Redemption money settle');
    expect(y1).toMatchObject({ what: 'Redemption money settle', redeem: true });
    expect(type(r.d, y1, 'Redemption money settled').what).toBe(REDEEMED_ROW);
    // (Select all, then type character by character.)
    let y = type(r.d, y0, 'R');
    for (const c of 'edemption money settled') y = type(r.d, y, y.what + c);
    expect(y.what).toBe(REDEEMED_ROW);
    expect(type(r.d, y0, 'Redemption money settled by cashier’s check').what).toBe('Redemption money collected by cashier’s check');
    expect(type(r.d, y0, 'REDEMPTION MONEY SETTLED').what).toBe(REDEEMED_ROW);
    expect(type(r.d, y0, '   Redemption money settled').what).toBe('   Redemption money collected');
    // (Renamed to something else and back.)
    expect(type(r.d, type(r.d, y0, 'Check from the sheriff'), 'Redemption money settled').what).toBe(REDEEMED_ROW);
  });
  it('another row renamed to the shown words stays as typed, so the deal isn’t turned into a redeemed one', () => {
    const r = soldCourt('k2');
    for (const name of ['Redemption period ends', 'Deed delivered (if no one redeemed)', 'Sale day', 'Payment deadline']) {
      const y0 = r.p.dates.find((x) => x.what === name)!;
      let y = type(r.d, y0, 'R');
      for (const c of 'edemption money settled') y = type(r.d, y, y.what + c);
      expect(y.what).toBe('Redemption money settled');
      expect(y.redeem).toBeUndefined();
      expect(type(r.d, y0, 'Redemption money settled').what).toBe('Redemption money settled');
    }
    const own = { ...row(REDEEMED_ROW), own: true };
    expect(type(r.d, own, 'Redemption money settled').what).toBe('Redemption money settled');
    const u = seed({ id: 'k3', kind: 'court', stage: 'closed' }, [...nocert('2025-06-01'), YES('2025-06-07'), row(REDEEMED_ROW)], '2026-12-19');
    expect(type(u.d, u.p.dates.find((x) => x.what === REDEEMED_ROW)!, 'Redemption money collecte')).toEqual({ ...row(REDEEMED_ROW), what: 'Redemption money collecte' });
  });
  it('the marker is kept on saved rows (old rows without it still work), never on the reader’s own', () => {
    const p = cleanPacket({ dates: [{ what: 'Redemption money settle', when: '', who: '', redeem: true }, { what: 'Mine', when: '', who: '', own: true, redeem: true }, { what: REDEEMED_ROW, when: '', who: '' }] });
    expect(p.dates[0].redeem).toBe(true);
    expect(p.dates[1].redeem).toBeUndefined();
    expect(p.dates[2].redeem).toBeUndefined();
  });
});

describe('T34-F2: the packet’s note on a deal redeemed after the reader sold it', () => {
  it('names the attorney’s questions, then the record once settled; unsold deals keep theirs', () => {
    const r = soldCourt('n1', [row(REDEEMED_ROW, '', false, LEVY)]);
    const lines = (x: R) => packetSections(x.d, x.p, x.now).filter((s) => s.key === 'cash' || s.key === 'numbers').flatMap((s) => s.lines);
    expect(lines(r)).toContain('This property was redeemed after you sold it: whether the redemption money is yours or your buyer’s, and what you owe your buyer, are your attorney’s questions*. Your purchase numbers stay in Analyze as a record.');
    expect(lines(r).join(' ')).not.toContain('you’re repaid');
    const s = soldCourt('n2', [row(REDEEMED_ROW, '2026-12-10', true, LEVY)]);
    expect(lines(s)).toContain('This property was redeemed after you sold it, and the redemption money is settled. Your purchase numbers stay in Analyze as a record.');
    const u = seed({ id: 'n3', kind: 'court', stage: 'closed' }, [...nocert('2025-06-01'), YES('2025-06-07'), row(REDEEMED_ROW)], '2026-12-19');
    expect(lines(u)).toContain('This property was redeemed: you’re repaid your price plus what the law adds, and you don’t get the property. Your purchase numbers stay in Analyze as a record.');
  });
});

describe('T33-F2 and CL34-5: Analyze points to what the packet shows', () => {
  it('at Passed set by hand, the settle line names the Key dates row, not Your next action', () => {
    const r = soldCourt('a1', [row(REDEEMED_ROW, '', false, LEVY)]);
    expect(datesLines(r)).toContain('Next: settle the redemption money (see Your next action).');
    const html = () => renderToStaticMarkup(createElement(BeforeYouCommit, { plan: 'rent', state: 'CA', saleKind: 'court', dealId: 'a1' }));
    expect(html()).toContain('settle the redemption money as your attorney advises (see Your next action in its deal packet).');
    setDealStage('a1', 'passed');
    expect(html()).toContain('settle the redemption money as your attorney advises, then mark “Redemption money settled” handled in <a href="#/deals/packet/a1/dates">the deal packet’s Key dates</a>.'); // (xs1, T35-F1: a link)
    expect(datesLines(read('a1', r.clock))).toContain('Next: settle the redemption money, then mark “Redemption money settled” handled here.');
    const u = seed({ id: 'a2', kind: 'court', stage: 'passed' }, [...nocert('2025-06-01'), YES('2025-06-07'), row(REDEEMED_ROW)], '2026-12-19');
    expect(u.t.key).not.toBe('payoff');
    expect(renderToStaticMarkup(createElement(BeforeYouCommit, { plan: 'rent', state: 'CA', saleKind: 'court', dealId: 'a2' }))).toContain('collect the redemption money, then mark “Redemption money collected” handled in <a href="#/deals/packet/a2/dates">the deal packet’s Key dates</a>.');
  });
  it('a sold court deal: removing an answer row says what really follows', () => {
    const PAID_NO = row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2025-06-08', true, 'Me');
    seed({ id: 'b1', kind: 'court', stage: 'owned' }, [...nocert('2025-06-01'), YES('2025-06-07'), PAID_NO], '2026-12-19', soldOwned('b1', '2025-06-02', '2026-11-01'));
    expect(caAskBack('b1', 'Notice of sale: sold subject to redemption', 'analyze')).toBe('the notice-of-sale question then comes back in Your next action, at the top of the deal packet');
    expect(caAskBack('b1', PAID_NO.what, 'analyze')).toBe('the steps then count the longer period, 1 year, and don’t ask the question again on a property you sold');
    expect(caAskBack('b1', PAID_NO.what, 'analyze')).not.toContain('once you’ve won and paid');
  });
});

describe('C34-F1 and CL34-2: a mix of rules names the safe date first; the Saturday is hedged', () => {
  it('Fri Apr 24, 2026: wait step, Next line, ended note and sold step', () => {
    const w = hoa('f1', '2026-04-24', '2026-04-23');
    expect(waitOf(w)).toBe(`Wait out 7 Elm St’s redemption period until Apr 24, 2026, Genocide Remembrance Day, a state holiday, or to be safe until Apr 27, 2026*. Civ. Code 10 moves a holiday end to the next business day, and it’s unclear whether that’s Saturday, Apr 25, 2026 (Civ. Code 9 makes Saturday a business day, but Gov. Code 6702 closes public offices on Saturday afternoons), so DeedOwl counts to Monday, Apr 27, 2026*. ${HEDGE}`);
    expect(taskHeadParts(waitOf(w), w.d.name, 'CA')[0]).toBe('Wait out 7 Elm St’s redemption period until Apr 24, 2026, Genocide Remembrance Day, a state holiday, or to be safe until Apr 27, 2026*.');
    expect(datesLines(w)).toContain('Next: Redemption period ends, tomorrow: someone may still redeem until Apr 24, 2026, Genocide Remembrance Day, a state holiday, or to be safe until Apr 27, 2026*.');
    const e = read('f1', '2026-04-27T19:00:00Z');
    expect(e.t.label).toContain('Its last day, Apr 24, 2026, was Genocide Remembrance Day, a state holiday, and Civ. Code 10 moves a holiday end to the next business day, and it’s unclear whether that’s Saturday, Apr 25, 2026 (Civ. Code 9 makes Saturday a business day, but Gov. Code 6702 closes public offices on Saturday afternoons), so DeedOwl counts to Monday, Apr 27, 2026, to be safe*.'); // (xs1, CL35-2)
    expect(e.t.label).not.toMatch(/counts to the next business day/); // (xs1, CL35-2: the rule itself names the next business day; Monday is named by its date)
    const s = hoa('f2', '2026-04-24', '2026-04-25', '2026-04-04');
    expect(s.t.label).toContain('so someone may still redeem until Apr 27, 2026, to be safe*. The period’s last day, Apr 24, 2026, was Genocide Remembrance Day, a state holiday, and Civ. Code 10 moves a holiday end to the next business day, and it’s unclear whether that’s Saturday, Apr 25, 2026');
    expect(stageHint('owned', s.d)).toBe('You sold it on Apr 4, 2026, while the redemption period may still run: someone may still redeem until Apr 27, 2026, to be safe*. See the next step, below.');
  });
  it('Sat Oct 9 + Columbus Day: the heading ends on the safe date, not “or later”', () => {
    const w = hoa('m1', '2027-10-09', '2027-10-08');
    const [head, rest] = taskHeadParts(waitOf(w), w.d.name, 'CA');
    expect(head).toBe('Wait out 7 Elm St’s redemption period until Oct 9, 2027, a Saturday, or to be safe until Oct 12, 2027*.');
    expect(rest).toBe(`CCP 12a would run it to Oct 11, 2027, Columbus Day, a state holiday, so DeedOwl counts to the next business day*. ${HEDGE}`);
    expect(waitOf(w)).not.toContain('or later');
    const s = hoa('m2', '2027-10-09', '2027-10-08', '2027-08-01');
    expect(stageHint('owned', s.d)).toBe('You sold it on Aug 1, 2027, while the redemption period may still run: someone may still redeem until Oct 9, 2027, a Saturday, or to be safe until Oct 12, 2027*. See the next step, below.');
    expect((stageHint('owned', s.d).match(/: /g) ?? []).length).toBe(1);
  });
});

describe('CL34-1 and CL34-3: the extension days say to wait everywhere', () => {
  it('the step has no filled main answer; the Next line and the row say it may still run; from the day after, “ended”', () => {
    const r = hoa('x1', '2027-10-11', '2027-10-12');
    expect(r.t.wait).toBe(true);
    expect(classes(r)).toEqual(['No one redeemed: mark it handled [btn btn-secondary]', 'Someone redeemed it: collect the payoff [btn btn-secondary]']);
    expect(datesLines(r)).toContain('Next: the redemption period may still run today, Oct 12, 2027: see Your next action.');
    expect(datesLines(r).find((l) => l.startsWith('Oct 11, 2027: Redemption period ends'))).toMatch(/ — may still run today: see Your next action$/);
    const a = read('x1', '2027-10-13T19:00:00Z');
    expect(a.t.wait).toBeUndefined();
    expect(classes(a)[0]).toBe('No one redeemed: mark it handled [btn]');
    expect(datesLines(a)).toContain('Next: the redemption period ended yesterday (Oct 12, 2027, to be safe*): see Your next action.' /* (xs1, CL35-1) */);
    expect(datesLines(a).find((l) => l.startsWith('Oct 11, 2027: Redemption period ends'))).toMatch(/ — ended yesterday \(Oct 12, 2027, to be safe\*\): see Your next action$/); // (xs1, CL35-1)
    const b = hoa('x2', '2027-10-09', '2027-10-10');
    expect(datesLines(b)).toContain('Next: the redemption period may still run to Oct 12, 2027: see Your next action.');
    // (A Saturday end, CCP 12a: the same on its next court day.)
    expect(hoa('x3', '2027-03-06', '2027-03-08').t.wait).toBe(true);
    // (Sold during the period: the row says so too.)
    const s = hoa('x4', '2027-10-09', '2027-10-12', '2027-09-19');
    expect(datesLines(s).find((l) => l.startsWith('Oct 9, 2027: Redemption period ends'))).toMatch(/ — may still run today: see Your next action$/);
  });
  it('the sold court certificate step’s CCP 12a day: no filled main answer', () => {
    const r = seed({ id: 'c1', kind: 'court', stage: 'owned' }, [...sale('2025-03-07'), row('Certificate of sale recorded', '2025-03-12', true), row('Redemption period ends')], '2026-03-09', soldOwned('c1', '2025-03-07', '2026-02-15'));
    expect(r.t.label).toMatch(/^From Mar 10, 2026, ask the sheriff’s civil office/);
    expect(r.t.wait).toBe(true);
    expect(classes(r).every((c) => c.endsWith('[btn btn-secondary]'))).toBe(true);
    expect(read('c1', '2026-03-10T19:00:00Z').t.wait).toBeUndefined();
  });
});

describe('CL34-4: the hedge, conditional, before what to mark', () => {
  it('no “also”; on the ended step it comes before “If no one did, mark it handled”', () => {
    const w = hoa('h1', '2027-09-16', '2027-09-01');
    expect(waitOf(w)).toBe(`Wait out 7 Elm St’s redemption period (ends Sep 16, 2027, 90 days after the sale). ${HEDGE}`);
    expect(waitOf(w)).not.toMatch(/\balso\b/);
    const e = read('h1', '2027-09-17T19:00:00Z');
    expect(e.t.label).toBe(`The redemption period ended 1 day ago (Sep 16, 2027): ask the HOA’s foreclosure agent in writing whether anyone redeemed. ${HEDGE} If no one redeemed, mark it handled and ask for the deed.`); // (xs1, CL35-7)
    const x = hoa('h2', '2027-10-11', '2027-10-12');
    expect(x.t.label.indexOf('Lunar New Year')).toBeLessThan(x.t.label.indexOf('After today'));
  });
});

describe('CL34-6: the settled row’s Who', () => {
  it('the site’s Who shows without “who holds” or a parenthesis inside the row’s; a typed Who and unsold deals as stored', () => {
    const s = soldCourt('w1', [row(REDEEMED_ROW, '2026-12-10', true, LEVY)]);
    expect(datesLines(s)).toContain('Dec 10, 2026: Redemption money settled (The levying officer, usually the sheriff) — handled');
    expect(redeemedWhoShown(s.d, { what: REDEEMED_ROW, who: 'Sheriff, check 1042' })).toBe('Sheriff, check 1042');
    const u = seed({ id: 'w2', kind: 'court', stage: 'closed' }, [...nocert('2025-06-01'), YES('2025-06-07'), row(REDEEMED_ROW, '', false, `${LEVY} for you`)], '2026-12-19');
    expect(redeemedWhoShown(u.d, u.p.dates.find((x) => x.what === REDEEMED_ROW)!)).toBe(`${LEVY} for you`);
  });
});
