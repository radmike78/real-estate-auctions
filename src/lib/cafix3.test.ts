import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_COURT_RED_NO, CA_COURT_RED_YES, CA_FOLLOWS, caCourtAnswer, caCourtConflict, caRedemption, caCourtUnconfirmed, dateGuide, dealPacketText, EMPTY_PACKET, followCaCourtAnswer, loadPacket, missingUsualDates, packetSections, rentWaitNote, renameMerged, savePacket, type PacketData } from './dealPacket';
import { readConfirmed } from './calcConfirmation';
import { certificateFirst, dealNextTask, stageTasks } from './dealStage';
import TaskActions from '../components/TaskActions';
import BidCalculator from '../components/BidCalculator';
import SearchPage from '../components/SearchPage';
import { CalcRegion } from '../components/calcRegion';

// California fixes from the third California review (cafix3): Fix and sell follows the deal packet's notice-of-sale
// answer on a court sale, or names a pick that disagrees (F1); un-ticking the answer takes it back and the answer rows
// are never a date task (F2); taking an answer back leaves one recording row (F3); a court sale with no redemption
// explains its deed of sale (F4); and the practice search with California chosen shows the owl at the top (F5).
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
const SHORT = 'Judicial foreclosure, debt not paid: 1 year, +10% a year';
const PAID = 'Judicial foreclosure, debt paid: 3 months, +10% a year';
/** A California court win, paid, with the certificate-first rows "Start with the usual dates" gives. */
const courtWon = (cert = ''): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded', cert, !!cert), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const won = (id: string, extra: Record<string, unknown> = numbers(id, 12), stage: Deal['stage'] = 'contract', cert = '') => seed({ id, kind: 'court', stage }, courtWon(cert), stage === 'closed' ? '2026-12-20' : '2026-12-05', extra);

describe('F1: Fix and sell follows the deal packet’s notice-of-sale answer on a California court sale', () => {
  it('before an answer: the calculator still says the rule isn’t confirmed and starts with the 1-year rule', () => {
    won('a0');
    const html = calc('a0');
    expect(html).toContain('Redemption rule not confirmed.');
    expect(html).toContain(SHORT);
    expect(html).not.toContain('from your deal packet');
  });

  it('“No”: the numbers drop the redemption wait, and the calculator says the rule came from the deal packet', () => {
    const r = press(won('a1'), NO);
    expect(caCourtAnswer('a1')).toBe('no');
    expect(stored('a1')).toMatchObject({ redemptionMonths: 0, redemptionChecked: 0 });
    expect(readConfirmed('fsf.bid.analyzed-a1.v1').has(CA_FOLLOWS)).toBe(true);
    const html = calc('a1');
    expect(html).not.toContain('Redemption rule not confirmed.');
    expect(html).not.toContain('isn’t confirmed yet');
    expect(html).toContain('Redemption rule from your deal packet: you marked that the notice of sale doesn’t say the sale is subject to redemption, or that you got a deed of sale (CCP 701.660). These numbers use No redemption.');
    // (Opening the calculator keeps it: no fresh 1-year start over the answer.)
    expect(stored('a1')!.redemptionMonths).toBe(0);
    // (The checklist and the rent note agree.)
    expect(rentWaitNote('CA', 'court', 'a1')).toBeNull();
    expect(certificateFirst(r.d)).toBe(false);
    expect(caCourtConflict(r.d)).toBe('');
    expect(r.lines.join(' ')).not.toMatch(/Fix and sell disagrees/);
  });

  it('“No” with no numbers saved yet: the calculator starts with No redemption', () => {
    const r = press(won('a2', {}), NO);
    expect(stored('a2')).toBeNull();
    const html = calc('a2');
    expect(html).toContain('These numbers use No redemption.');
    expect(stored('a2')?.redemptionMonths ?? 0).toBe(0);
    expect(r.t.key).not.toBe('ca-court-redemption');
  });

  it('“Yes”: a “No redemption” left from a fresh start becomes the 1-year rule; “debt paid” stays selectable', () => {
    const r = press(won('a3', numbers('a3', 0)), YES);
    expect(caCourtAnswer('a3')).toBe('yes');
    expect(stored('a3')!.redemptionMonths).toBe(12);
    const html = calc('a3');
    expect(html).toContain(`Redemption rule from your deal packet: you marked that the notice of sale says the sale is subject to redemption (CCP 729.010). These numbers use ${SHORT}. If the sale’s proceeds covered the debt with interest and costs, the period is 3 months: pick “debt paid” under Holding and financing (Detailed).`);
    expect(html).not.toContain('Redemption rule not confirmed.');
    expect(rentWaitNote('CA', 'court', 'a3')).toMatch(/^After a California court sale subject to redemption/);
    expect(certificateFirst(r.d)).toBe(true);
  });

  it('“Yes” with “debt paid” picked: no disagreement, the 3-month numbers stay', () => {
    press(won('a4', numbers('a4', 3, { pick: 'caJudicialPaid' })), YES);
    expect(stored('a4')!.redemptionMonths).toBe(3);
    const html = calc('a4');
    expect(html).toContain(`These numbers use ${PAID}.`);
    expect(html).not.toContain('pick “debt paid”');
    expect(html).not.toContain('disagree');
  });

  it('taking the answer back returns the numbers it changed to the 1-year start, and “not confirmed” again', () => {
    const r = press(won('a5'), NO);
    const back = editRows(r, (rows) => rows.filter((x) => x.what !== CA_COURT_RED_NO));
    expect(caCourtAnswer('a5')).toBe('');
    expect(stored('a5')!.redemptionMonths).toBe(12);
    expect(readConfirmed('fsf.bid.analyzed-a5.v1').has(CA_FOLLOWS)).toBe(false);
    expect(back.t.key).toBe('ca-court-redemption');
    expect(calc('a5')).toContain('Redemption rule not confirmed.');
  });

  it('a pick that disagrees with “Yes”: the reader’s pick is kept, and both pages say so plainly', () => {
    // (Answered “Yes” first, then “No redemption” picked in Fix and sell.)
    const r = seed({ id: 'a6', kind: 'court', stage: 'contract' }, [...courtWon(), row(CA_COURT_RED_YES, '2026-12-05', true)], '2026-12-05', numbers('a6', 0, { pick: 'none', checked: true }));
    expect(stored('a6')!.redemptionMonths).toBe(0);
    const line = 'Fix and sell disagrees with your answer: you marked that the notice of sale says the sale is subject to redemption (CCP 729.010), but its numbers (Analyze) use “No redemption”, the rule you picked there. These dates and steps follow the notice of sale; pick the redemption rule that applies in Fix and sell so the numbers agree, or, if the answer is wrong, use Remove on the “Notice of sale: sold subject to redemption” row in the list above; the dates and steps then follow the “No redemption” you confirmed in Fix and sell, so there’s nothing more to answer.';
    expect(r.lines).toContain(line);
    // (calows11, T19-F2: the download names the row and the deal packet’s Key dates instead of “here”.)
    expect(r.dl).toContain(line.replace(`use Remove on the “${CA_COURT_RED_YES}” row in the list above`, `remove the “${CA_COURT_RED_YES}” row in the deal packet’s Key dates`)); // (no question comes back: “No redemption” is confirmed in Fix and sell, so with no answer the sale has none; calows12, CL20-2: the line says so)
    const html = calc('a6');
    expect(html).toContain('<strong>Your deal packet and these numbers disagree.</strong> In the deal packet you marked that the notice of sale says the sale is subject to redemption (CCP 729.010), but these numbers use No redemption, the rule picked here. The deal’s steps and Key dates follow the notice of sale.');
    expect(html).toContain(`Use “${SHORT}”`);
    expect(html).not.toContain('Redemption rule not confirmed.');
    expect(html).not.toContain('Redemption rule confirmed by you');
    // (The packet runs the period, as the answer says.)
    expect(caRedemption(r.d)).toBe(true);
    expect(rentWaitNote('CA', 'court', 'a6')).toMatch(/^After a California court sale subject to redemption/);
  });

  it('a pick that disagrees with “No”: named on both pages, with “No redemption” offered', () => {
    const r = press(won('a7', numbers('a7', 3, { pick: 'caJudicialPaid' })), NO);
    expect(stored('a7')!.redemptionMonths).toBe(3);
    expect(caCourtConflict(r.d)).toMatch(/^Fix and sell disagrees with your answer: you marked that the notice of sale doesn’t say the sale is subject to redemption, or that you got a deed of sale \(CCP 701\.660\), but its numbers \(Analyze\) use “Judicial foreclosure, debt paid: 3 months, \+10% a year”, the rule you picked there\. .*pick “No redemption” in Fix and sell/);
    const html = calc('a7');
    expect(html).toContain('Your deal packet and these numbers disagree.');
    expect(html).toContain('Use “No redemption”');
  });

  it('a rule the reader confirmed (no pick) is theirs too: kept, and the disagreement named', () => {
    const r = press(won('a10', numbers('a10', 12, { checked: true })), NO);
    expect(stored('a10')!.redemptionMonths).toBe(12);
    expect(caCourtConflict(r.d)).toMatch(/use “Judicial foreclosure, debt not paid: 1 year, \+10% a year”, the rule you confirmed there\./);
    const html = calc('a10');
    expect(html).toContain('the rule confirmed here.');
    expect(html).toContain('Use “No redemption”');
  });

  it('touches nothing for a Nevada sheriff’s sale or a California HOA sale', () => {
    const nv = seed({ id: 'a8', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05', numbers('a8', 12));
    expect(followCaCourtAnswer(nv.d)).toBe(false);
    expect(caCourtConflict(nv.d)).toBe('');
    const hoa = seed({ id: 'a9', kind: 'hoa', stage: 'contract' }, courtWon(), '2026-12-05', numbers('a9', 0));
    expect(followCaCourtAnswer(hoa.d)).toBe(false);
    expect(stored('a9')!.redemptionMonths).toBe(0);
  });
});

describe('F2: un-ticking the answer takes it back; the answer rows are never a date task', () => {
  for (const [ans, label, name] of [['no', NO, CA_COURT_RED_NO], ['yes', YES, CA_COURT_RED_YES]] as const) {
    it(`un-ticking “${name}”: the question returns, with no “Today: Notice of sale…” and no overdue row`, () => {
      const r = press(won(`b-${ans}`), label);
      expect(caCourtAnswer(r.d.id)).toBe(ans);
      const un = editRows(r, (rows) => rows.map((x) => (x.what === name ? { ...x, resolved: undefined } : x)));
      expect(caCourtAnswer(r.d.id)).toBe('');
      expect(caCourtUnconfirmed(un.d)).toBe(true);
      expect(un.t.key).toBe('ca-court-redemption');
      expect(un.next).not.toMatch(/Notice of sale/);
      for (const day of ['2026-12-05', '2026-12-06', '2027-01-10']) {
        const later = read(r.d.id, `${day}T19:00:00Z`);
        for (const s of ['contract', 'closed', 'owned'] as const) {
          const t = dealNextTask(later.d, later.p, later.now, s);
          expect(t.label).not.toMatch(/Notice of sale: /);
          expect(stageTasks(later.d, s, later.p, later.now).map((x) => x.label).join(' | ')).not.toMatch(/Notice of sale: (no redemption|sold subject)/);
        }
        expect(later.next).not.toMatch(/Notice of sale/);
        expect(later.dl).not.toMatch(/(Today|overdue)[^\n]*Notice of sale/);
      }
    });
  }

  it('answering again after un-ticking reuses the row: one answer row, ticked', () => {
    const r = press(won('b1'), NO);
    const un = editRows(r, (rows) => rows.map((x) => (x.what === CA_COURT_RED_NO ? { ...x, resolved: undefined } : x)));
    const again = press(un, NO);
    expect(again.p.dates.filter((x) => x.what === CA_COURT_RED_NO)).toEqual([expect.objectContaining({ resolved: true, when: '2026-12-05' })]);
    expect(caCourtAnswer('b1')).toBe('no');
  });

  it('answering the other way after un-ticking: the old answer row goes', () => {
    const r = press(won('b2'), NO);
    const un = editRows(r, (rows) => rows.map((x) => (x.what === CA_COURT_RED_NO ? { ...x, resolved: undefined } : x)));
    const yes = press(un, YES);
    expect(yes.p.dates.some((x) => x.what === CA_COURT_RED_NO)).toBe(false);
    expect(yes.p.dates.filter((x) => x.what === CA_COURT_RED_YES)).toEqual([expect.objectContaining({ resolved: true })]);
    expect(caCourtAnswer('b2')).toBe('yes');
  });
});

describe('F3: taking an answer back leaves one recording row', () => {
  const recRows = (p: PacketData) => p.dates.filter((x) => /^(Certificate of sale recorded|Deed or certificate recorded)/.test(x.what)).map((x) => [x.what, x.when, !!x.resolved]);

  it('renameMerged keeps one row of the new name: a handled one, else a dated one, with its date and tick', () => {
    expect(renameMerged([row('Certificate of sale recorded'), row('Deed or certificate recorded', '2026-12-04', true)], 'Certificate of sale recorded', 'Deed or certificate recorded')).toEqual([row('Deed or certificate recorded', '2026-12-04', true)]);
    expect(renameMerged([row('Certificate of sale recorded', '2026-12-04'), row('Deed or certificate recorded')], 'Certificate of sale recorded', 'Deed or certificate recorded')).toEqual([row('Deed or certificate recorded', '2026-12-04')]);
    // (The reader's own row stays as it is.)
    const mine = { ...row('Certificate of sale recorded', '2026-12-09'), own: true };
    expect(renameMerged([row('Sale day'), mine, row('Certificate of sale recorded')], 'Certificate of sale recorded', 'Deed or certificate recorded')).toEqual([row('Sale day'), mine, row('Deed or certificate recorded')]);
    expect(renameMerged([row('Sale day')], 'a', 'b')).toEqual([row('Sale day')]);
  });

  it('“No”, the answer removed, the usual dates added back: the renamed row counts, so nothing duplicates it', () => {
    const r = press(won('c1', numbers('c1', 12), 'closed', '2026-12-04'), NO);
    expect(recRows(r.p)).toEqual([['Deed or certificate recorded', '2026-12-04', true]]);
    const back = editRows(r, (rows) => rows.filter((x) => x.what !== CA_COURT_RED_NO));
    const missing = missingUsualDates(back.d, back.p);
    expect(missing).toEqual(['Redemption period ends', 'Deed delivered (if no one redeemed)']);
    expect(back.lines.join(' ')).not.toMatch(/not in this packet: Certificate of sale recorded/);
    const added = editRows(back, (rows) => [...rows, ...missing.map((w) => row(w))]);
    expect(recRows(added.p)).toEqual([['Deed or certificate recorded', '2026-12-04', true]]);
    // (“No” again: still one row, its date and tick kept.)
    const no2 = press(added, NO);
    expect(recRows(no2.p)).toEqual([['Deed or certificate recorded', '2026-12-04', true]]);
    expect(no2.p.dates.some((x) => /^Redemption period ends|^Deed delivered/.test(x.what))).toBe(false);
  });

  it('“Yes” after a “No” was taken back: the row is the certificate’s again, its date and tick kept', () => {
    const r = press(won('c2', numbers('c2', 12), 'closed', '2026-12-04'), NO);
    const back = editRows(r, (rows) => [...rows.filter((x) => x.what !== CA_COURT_RED_NO), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')]);
    const yes = press(back, YES);
    expect(recRows(yes.p)).toEqual([['Certificate of sale recorded', '2026-12-04', true]]);
    expect(certificateFirst(yes.d)).toBe(true);
  });

  it('a plain “Yes” with the certificate row: nothing renamed', () => {
    const yes = press(won('c3'), YES);
    expect(recRows(yes.p)).toEqual([['Certificate of sale recorded', '', false]]);
  });
});

describe('F4: a California court sale with no redemption explains its deed of sale', () => {
  const deed = (d: Deal) => dateGuide(d).find((x) => x.what === 'Deed or certificate recorded');

  it('after “No”: the recording row has a guide entry citing CCP 701.660 and 701.680', () => {
    const r = press(won('d1'), NO);
    const g = deed(r.d)!;
    expect(g.when).toBe('After you pay the amount due (including any documentary transfer tax): with no redemption period, the levying officer (usually the sheriff) executes and delivers a deed of sale to you and records a duplicate with the county recorder. Ask the sheriff’s civil office when it will be delivered and recorded*.');
    expect(g.who).toBe('The levying officer (usually the sheriff)');
    expect(g.todo).toContain('Such a sale is absolute: it can’t be set aside for any reason, except that when the judgment creditor was the buyer, the former owner can sue within 90 days after the sale to set it aside (CCP 701.680)*.');
    expect(g.why).toBe('CCP 701.660, 701.680');
    // (So the guide isn't empty, and the download carries it.)
    expect(dateGuide(r.d).filter((x) => x.when).map((x) => x.what)).toEqual(['Deed or certificate recorded']);
    expect(r.dl).toContain('Deed or certificate recorded: After you pay the amount due');
  });

  it('with “No redemption” picked in Fix and sell, the same', () => {
    const r = won('d2', numbers('d2', 0, { pick: 'none', checked: true }));
    expect(deed(r.d)?.why).toBe('CCP 701.660, 701.680');
  });

  it('subject to redemption, or another state or kind of sale: unchanged', () => {
    expect(deed(press(won('d3'), YES).d)).toBeUndefined();
    expect(deed(won('d4').d)).toBeUndefined();
    const nv = seed({ id: 'd5', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05');
    expect(dateGuide(nv.d).some((x) => x.why === 'CCP 701.660, 701.680')).toBe(false);
    const tax = seed({ id: 'd6', kind: 'taxSale', stage: 'contract' }, [], '2026-12-05');
    expect(deed(tax.d)!.why).toBe('R&T 3708');
  });
});

describe('F5: with California chosen, the practice search shows the owl at the top', () => {
  it('California: no “remove some filters”, the owl says there are no listings for California yet, with Find deals and California’s guides', () => {
    localStorage.setItem('deedowl.state.v1', 'CA');
    const html = renderToStaticMarkup(createElement(SearchPage, {}));
    expect(html).not.toContain('remove some filters');
    expect(html).not.toContain('0 properties');
    expect(html).toContain('owl-empty');
    expect(html).toContain('No listings for California yet');
    expect(html).toContain('cover Clark County, Nevada only, so there are none for California');
    expect(html).toContain('href="#/find-deals"');
    expect(html).toContain('href="#/playbooks/caforeclosure"');
    // (The owl comes before anything else on the page but the title.)
    expect(html.indexOf('owl-empty')).toBeLessThan(html.indexOf('Every type of sale'));
    expect(html).not.toContain('filters-wrap');
  });

  it('Nevada keeps the practice listings and filters', () => {
    localStorage.setItem('deedowl.state.v1', 'NV');
    const html = renderToStaticMarkup(createElement(SearchPage, {}));
    expect(html).toContain('filters-wrap');
    expect(html).not.toContain('No listings for');
  });
});
