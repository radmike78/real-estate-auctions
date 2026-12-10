import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_COURT_RED_YES, caCourtAnswer, caCourtConflict, caCourtNoneUnconfirmed, caCourtUnconfirmed, caRedemption, dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, missingUsualDates, packetSections, rentWaitNote, savePacket, type PacketData } from './dealPacket';
import { certificateFirst, dealNextTask } from './dealStage';
import TaskActions from '../components/TaskActions';
import BidCalculator from '../components/BidCalculator';
import SearchPage from '../components/SearchPage';
import { CalcRegion } from '../components/calcRegion';

// California fixes from the fourth California review (cafix4): an unconfirmed "No redemption" pick in Fix and sell no
// longer settles the notice-of-sale question on a court sale (F1); a "No" answer keeps "Redemption period ends" out of
// the usual dates even with a wait kept in Fix and sell (F2); the California practice search's sale tiles all open
// California's guides (F3); and after a redemption the packet no longer names a Fix and sell disagreement (F4).
vi.mock('./pressGuard', () => ({ pressGuard: () => () => true }));
// (The map needs a browser; the search page's list is what's checked.)
vi.mock('../components/MapView', () => ({ default: () => null }));
// (The live feed needs a browser: the search gets the practice listings, as a development build has them.)
vi.mock('../data/live', async (orig) => ({ ...(await orig<typeof import('../data/live')>()), useProperties: () => ({ properties: PRACTICE, loading: false, known: () => false }) }));
const PRACTICE = (await import('../data')).PROPERTIES;

class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  get length() { return this.m.size; }
}
type Row = PacketData['dates'][number];
const row = (what: string, when = '', resolved = false): Row => ({ what, when, who: '', ...(resolved ? { resolved: true } : {}) });

const read = (id: string, clock: string) => {
  const now = new Date(clock);
  const d = loadDeals().find((x) => x.id === id)!;
  const p = loadPacket(`analyzed:${d.id}`);
  const t = dealNextTask(d, p, now);
  const lines = packetSections(d, p, now).find((x) => x.key === 'dates')!.lines;
  return { d, p, now, clock, t, words: t.text ?? t.label, lines, next: lines.find((x) => /^Next:/.test(x)) ?? '', dl: dealPacketText(d, p, now) };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', deal.state ?? 'CA');
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  return read(d.id, clock);
};
/** Presses one of a step's buttons as the packet page does (the real TaskActions handler), then reads the deal again. */
const press = (r: ReturnType<typeof seed>, label: string, day = r.clock.slice(0, 10)) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  const buttons = (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
  const b = buttons.find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${buttons.map((x) => x.props.children).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  return read(r.d.id, clock);
};
/** Edits the packet's rows as the Key dates editor does (a tick taken off, a row removed), then reads the deal again. */
const editRows = (r: ReturnType<typeof seed>, f: (rows: Row[]) => Row[], day = r.clock.slice(0, 10)) => {
  const p = loadPacket(`analyzed:${r.d.id}`);
  savePacket(`analyzed:${r.d.id}`, { ...p, dates: f(p.dates) });
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  return read(r.d.id, clock);
};
const BID = { minimumBid: 240000, exitValue: 340000, repairs: 35000, holdingMonths: 6, monthlyCarry: 1200, sellingCostPct: 8, targetProfitPct: 15, contingencyPct: 15, titleLegal: 2500, transferTaxPer500: 0.55 };
/** Fix and sell numbers saved for a deal, with the redemption rule's numbers, and an optional rule pick. */
const numbers = (id: string, months: number, opts: { pick?: string; checked?: boolean; typed?: string[] } = {}) => ({
  [`fsf.bid.analyzed-${id}.v1`]: { ...BID, redemptionMonths: months, redemptionRatePct: months ? 10 : 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: opts.checked ? 1 : 0 },
  [`fsf.bid.analyzed-${id}.v1.typed.v1`]: [...(opts.typed ?? ['exitValue', 'repairs']), ...(opts.pick ? [`rulePick_CA_court_${opts.pick}`] : [])],
});
const stored = (id: string) => JSON.parse(localStorage.getItem(`fsf.bid.analyzed-${id}.v1`) ?? 'null') as { redemptionMonths: number; redemptionChecked: number } | null;
const calc = (id: string, state = 'CA', county = 'Los Angeles') => renderToStaticMarkup(createElement(CalcRegion.Provider, { value: { state: state as 'CA', county } }, createElement(BidCalculator, { headingLevel: 2, saleKind: 'court', saveAs: `analyzed-${id}` })));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { sessionStorage: MemStorage }).sessionStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
});
afterEach(() => { vi.useRealTimers(); });

const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
/** A California court win, paid, with the certificate-first rows "Start with the usual dates" gives. */
const courtWon = (cert = ''): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded', cert, !!cert), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const won = (id: string, extra: Record<string, unknown> = numbers(id, 12), stage: Deal['stage'] = 'contract', cert = '') => seed({ id, kind: 'court', stage }, courtWon(cert), stage === 'closed' ? '2026-12-20' : '2026-12-05', extra);

describe('F1: an unconfirmed “No redemption” pick doesn’t answer the notice-of-sale question', () => {
  it('picked but not confirmed: the packet still asks, with conditional wording, and no deed-of-sale steps', () => {
    const r = won('f1', numbers('f1', 0, { pick: 'none' }));
    expect(caCourtNoneUnconfirmed('f1')).toBe(true);
    expect(caRedemption(r.d)).toBe(true);
    expect(caCourtUnconfirmed(r.d)).toBe(true);
    expect(certificateFirst(r.d)).toBe(true);
    expect(r.t.key).toBe('ca-court-redemption');
    expect(r.t.produces).toContain('Your Fix and sell numbers use “No redemption”, which you haven’t confirmed, so until you answer, these steps allow for a redemption period');
    // (Both answers are offered.)
    expect(r.t.tick?.label).toBe(NO);
    expect(r.t.record?.label).toBe(YES);
    // (No deed-of-sale guide and no "insure, you own it" lead; the redemption entry stays conditional.)
    expect(dateGuide(r.d).some((x) => x.why === 'CCP 701.660, 701.680')).toBe(false);
    const ends = dateGuide(r.d).find((x) => x.what === 'Redemption period ends')!;
    expect(ends.when).toMatch(/^Only if the notice of sale says/);
    expect(ends.when).toContain('pick “No redemption” in Fix and sell and confirm it there with “I’ve checked the records”');
    expect(ends.todo).toContain('remodeling before it ends puts that money at risk');
    expect(rentWaitNote('CA', 'court', 'f1')).toContain('answer in the deal packet, or pick “No redemption” in Fix and sell and confirm it there with “I’ve checked the records”.');
    // (Analyze agrees: not confirmed.)
    expect(calc('f1')).toContain('Redemption rule not confirmed.');
  });

  it('the same on later days and at the closed stage: the question stays first, never a remodel step', () => {
    for (const [stage, day] of [['contract', '2026-12-20'], ['contract', '2027-12-02'], ['closed', '2026-12-20']] as const) {
      const r = seed({ id: `f2${stage}${day}`, kind: 'court', stage }, courtWon(stage === 'closed' ? '2026-12-03' : ''), day, numbers(`f2${stage}${day}`, 0, { pick: 'none' }));
      expect(r.t.key).toBe('ca-court-redemption');
      expect(r.words).not.toMatch(/remodel/i);
    }
  });

  it('a typed 0-month wait, not confirmed: the same', () => {
    const r = won('f3', numbers('f3', 0, { pick: 'custom' }));
    expect(caRedemption(r.d)).toBe(true);
    expect(r.t.key).toBe('ca-court-redemption');
  });

  it('confirmed (“I’ve checked the records”): the deed-of-sale steps, as before', () => {
    const r = won('f4', numbers('f4', 0, { pick: 'none', checked: true }));
    expect(caCourtNoneUnconfirmed('f4')).toBe(false);
    expect(caRedemption(r.d)).toBe(false);
    expect(r.t.key).not.toBe('ca-court-redemption');
    expect(dateGuide(r.d).find((x) => x.what === 'Deed or certificate recorded')?.why).toBe('CCP 701.660, 701.680');
    expect(rentWaitNote('CA', 'court', 'f4')).toBeNull();
  });

  it('answering after the unconfirmed pick: “No” agrees (the pick is kept), “Yes” names the disagreement on both pages', () => {
    const no = press(won('f5', numbers('f5', 0, { pick: 'none' })), NO);
    expect(caCourtAnswer('f5')).toBe('no');
    expect(caRedemption(no.d)).toBe(false);
    expect(caCourtConflict(no.d)).toBe('');
    expect(calc('f5')).toContain('Redemption rule from your deal packet');
    expect(stored('f5')!.redemptionMonths).toBe(0);
    const yes = press(won('f6', numbers('f6', 0, { pick: 'none' })), YES);
    expect(caCourtAnswer('f6')).toBe('yes');
    expect(caRedemption(yes.d)).toBe(true);
    // (The reader's pick is kept, and the disagreement named, as cafix3 designed.)
    expect(stored('f6')!.redemptionMonths).toBe(0);
    expect(caCourtConflict(yes.d)).toMatch(/use “No redemption”, the rule you picked there\./);
    expect(yes.lines.some((x) => /^Fix and sell disagrees/.test(x))).toBe(true);
    expect(calc('f6')).toContain('Your deal packet and these numbers disagree.');
  });

  it('other picks and states: unchanged', () => {
    const y = won('f7', numbers('f7', 12, { pick: 'caJudicialShort' }));
    expect(caCourtNoneUnconfirmed('f7')).toBe(false);
    expect(y.t.key).toBe('ca-court-redemption');
    expect(y.t.produces).not.toContain('which you haven’t confirmed');
    const nv = seed({ id: 'f8', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05', numbers('f8', 0, { pick: 'none' }));
    expect(caRedemption(nv.d)).toBe(false);
    expect(certificateFirst(nv.d)).toBe(true);
  });
});

describe('F2: after “No”, a wait kept in Fix and sell doesn’t bring back “Redemption period ends”', () => {
  for (const [name, opts, months] of [['debt paid picked', { pick: 'caJudicialPaid' }, 3], ['1 year picked', { pick: 'caJudicialShort' }, 12], ['1 year confirmed', { checked: true }, 12]] as const) {
    it(name, () => {
      const id = `g${months}${'pick' in opts ? opts.pick : 'c'}`;
      const r = press(won(id, numbers(id, months, opts)), NO);
      expect(caCourtConflict(r.d)).toMatch(/^Fix and sell disagrees/);
      expect(dateGuide(r.d).map((x) => x.what)).not.toContain('Redemption period ends');
      expect(missingUsualDates(r.d, r.p)).not.toContain('Redemption period ends');
      expect(r.lines.join(' ')).not.toMatch(/Usual dates for this sale not in this packet: .*Redemption period ends/);
      expect(r.dl).not.toMatch(/Add the usual dates that are missing \(\d\)/);
    });
  }

  it('without an answer, or with “Yes”, the wait still puts it on the calendar', () => {
    const r = won('g9', numbers('g9', 3, { pick: 'caJudicialPaid' }));
    expect(dateGuide(r.d).map((x) => x.what)).toContain('Redemption period ends');
    const y = press(won('g10', numbers('g10', 3, { pick: 'caJudicialPaid' })), YES);
    expect(dateGuide(y.d).map((x) => x.what)).toContain('Redemption period ends');
  });
});

describe('F3: the California practice search’s sale tiles open California’s guides', () => {
  it('California: Tax sales, Bank-owned and Short sales open catax, careo and cashort', () => {
    localStorage.setItem('deedowl.state.v1', 'CA');
    const html = renderToStaticMarkup(createElement(SearchPage, {}));
    expect(html).toContain('open its guide under Every type of sale below');
    for (const k of ['catax', 'careo', 'cashort', 'caforeclosure', 'cahoa', 'casheriff', 'cairs', 'cacommercial']) expect(html).toContain(`href="#/playbooks/${k}"`);
    expect(html).not.toContain('href="#/live"');
    expect(html).not.toContain('href="#/bank-owned"');
    expect(html).not.toContain('href="#/short-sales"');
  });

  it('Nevada: unchanged (the practice listings, no owl)', () => {
    localStorage.setItem('deedowl.state.v1', 'NV');
    const html = renderToStaticMarkup(createElement(SearchPage, {}));
    expect(html).toContain('filters-wrap');
    expect(html).not.toContain('#/playbooks/catax');
  });
});

describe('F4: after a redemption, no Fix and sell disagreement is named', () => {
  it('“Yes”, then “No redemption” picked, then redeemed: the conflict line goes from Key dates and the download', () => {
    const r = seed({ id: 'h1', kind: 'court', stage: 'contract' }, [...courtWon(), row(CA_COURT_RED_YES, '2026-12-05', true)], '2026-12-05', numbers('h1', 0, { pick: 'none' }));
    expect(caCourtConflict(r.d)).toMatch(/^Fix and sell disagrees/);
    const red = editRows(r, (rows) => [...rows, row('Redemption money collected', '2026-12-05')]);
    expect(caCourtConflict(red.d)).toBe('');
    expect(red.lines.join(' ')).not.toMatch(/Fix and sell disagrees/);
    expect(red.dl).not.toMatch(/Fix and sell disagrees/);
  });

  it('a “No” answer with a disagreeing pick, not redeemed: still named', () => {
    const r = press(won('h2', numbers('h2', 3, { pick: 'caJudicialPaid' })), NO);
    expect(caCourtConflict(r.d)).toMatch(/^Fix and sell disagrees/);
  });
});
