import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_COURT_RED_NO, CA_COURT_RED_YES, calendarReady, calendarRows, dateRowComplete, dealPacketText, EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask, forCalendar, stageHint } from './dealStage';
import TaskActions from '../components/TaskActions';
import BidCalculator from '../components/BidCalculator';
import { BeforeYouCommit } from '../components/CalculatorPage';
import { CalcRegion } from '../components/calcRegion';
import { OWNED_KEY } from './owned';

// calows14: LOW batch 14 (round CA-22). T22-F1 (no "check redemption" at Deed recorded on California sales with no
// redemption), T22-F2 (an ended redemption period stays conditional while the notice-of-sale question is open), T22-F3
// (a sold court deal with the question unanswered gets a conditional line), C22-F1 (remodeling, not repairs, is the money
// at risk on California court and HOA sales, CCP 729.060(b)(2)), CL22-2 (the open-question stage line is short), CL22-1
// (a kept row that no longer applies doesn't hold the deadline review) and CL22-3 (Analyze links to the deal packet).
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
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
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
const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
const datesLines = (r: ReturnType<typeof seed>) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;
const owned = (id: string, boughtOn: string, sold?: { on: string; price: number }) => ({ [OWNED_KEY]: { [id]: { boughtOn, months: [], ...(sold ? { sold } : {}) } } });
const OPEN = 'Check the notice of sale first (the next step, below). If the sale is subject to redemption, remodeling or a sale before the redemption period ends puts that money at risk if someone redeems*.';
const NO_LINE = 'The deed is yours: check possession and title before you remodel.';

describe('T22-F1: Deed recorded on California sales with no redemption', () => {
  it('trustee and tax sales, and a court sale answered “No”, don’t send the reader to check redemption', () => {
    for (const kind of ['trustee', 'taxSale'] as const) for (const plan of ['flip', 'rent'] as const) {
      const r = seed({ id: `t${kind}${plan}`, kind, stage: 'closed', plan }, [row('Sale day', '2026-06-01', true), row('Payment deadline', '2026-06-02', true)], '2026-12-05');
      // (X1e, TX4-F2: a California trustee sale's line carries the federal 120-day note; a tax sale's doesn't)
      expect(stageHint('closed', r.d)).toBe(kind === 'trustee' ? `${NO_LINE} If the sale wiped out a junior federal tax lien, the United States could redeem until Sep 29, 2026 (120 days after the sale, 26 U.S.C. 7425(d)), and that time has passed.` : NO_LINE);
    }
    let r = seed({ id: 'tc', kind: 'court', stage: 'closed', plan: 'flip' }, [row('Sale day', '2026-06-01', true), row('Payment deadline', '2026-06-02', true), row('Certificate of sale recorded', '2026-06-10', true), row('Redemption period ends', '2026-12-04')], '2026-12-05');
    r = press(r, NO);
    expect(stageHint('closed', r.d)).toBe(NO_LINE);
  });
  it('a sale with a redemption period keeps its own lines; other states keep theirs', () => {
    const y = seed({ id: 'ty', kind: 'court', stage: 'closed', plan: 'flip' }, [row('Sale day', '2026-06-01', true), row('Payment deadline', '2026-06-02', true), row(CA_COURT_RED_YES, '2026-06-03', true, 'The notice of sale')], '2026-12-05');
    expect(stageHint('closed', y.d)).toMatch(/^A certificate of sale first: /);
    const h = seed({ id: 'th', kind: 'hoa', stage: 'closed', plan: 'flip' }, [row('Sale day', '2026-06-01', true), row(DEED_AFTER_WAIT, '2026-09-05', true)], '2026-12-05');
    expect(stageHint('closed', h.d)).toMatch(/^You have the recorded deed/);
    for (const [state, county] of [['AZ', 'Maricopa'], ['UT', 'Salt Lake'], ['TX', 'Harris']] as const) {
      const o = seed({ id: `t${state}`, kind: 'trustee', stage: 'closed', plan: 'rent', state, county }, [row('Sale day', '2026-06-01', true)], '2026-12-05');
      // (xs1, E5: no owner redemption after these trustee sales either, under the "No redemption" rule they start with.)
      // (X1c, CX3-F6: the United States' 120-day right after a junior federal tax lien was wiped out, 26 U.S.C. 7425(d).)
      expect(stageHint('closed', o.d)).toBe('The deed is yours: check possession and title before you remodel. If the sale wiped out a junior federal tax lien, the United States could redeem until Sep 29, 2026 (120 days after the sale, 26 U.S.C. 7425(d)), and that time has passed.');
    }
  });
});

describe('T22-F2: an ended redemption period while the notice-of-sale question is open', () => {
  const rows = (end?: string): Row[] => [row('Sale day', '2025-06-01', true), row('Payment deadline', '2025-06-02', true), row('Certificate of sale recorded', '2025-06-10', true), ...(end ? [row('Redemption period ends', end)] : [])];
  it('Key dates and the download put the question first, conditionally, worked-out and typed dates alike', () => {
    for (const [stage, end, ex] of [['owned', undefined, ' — if the sale is subject to redemption, this period has ended: answer the notice-of-sale question in Your next action first'], ['closed', '2026-12-04', ''], ['contract', '2026-06-01', '']] as const) {
      const r = seed({ id: `e${stage}`, kind: 'court', stage, plan: 'rent' }, rows(end), '2026-12-05', stage === 'owned' ? owned(`e${stage}`, '2025-06-02') : {});
      expect(r.t.key).toBe('ca-court-redemption');
      const lines = datesLines(r);
      const file = dealPacketText(r.d, r.p, r.now);
      for (const t of [lines.join('\n'), file]) {
        expect(t).not.toMatch(/ended: ask whether anyone redeemed|^Next: the redemption period ended/m);
        expect(t).toMatch(/Redemption period ends[^\n]* — if the sale is subject to redemption, this period has ended: answer the notice-of-sale question in (?:Your next action|its deal packet on DeedOwl) first/); // (X1l, T11-2: the download says NEXT ACTION above) // (X1m, CL12-4: an answer, in its deal packet on DeedOwl)
        expect(t).toMatch(/^Next: the notice-of-sale question \(see (?:Your next action|NEXT ACTION above)\); if the sale is subject to redemption, the redemption period ended \d+ days? ago \((Jun 1|Dec 4), 2026\)\.$/m);
      }
      if (ex) expect(lines.join('\n')).toContain(ex);
    }
  });
  it('after “Yes”, the period ended: ask whether anyone redeemed, as before', () => {
    let r = seed({ id: 'ey', kind: 'court', stage: 'closed', plan: 'flip' }, rows('2026-12-04'), '2026-12-05');
    r = press(r, YES);
    expect(datesLines(r).join('\n')).toMatch(/Dec 4, 2026: Redemption period ends[^\n]* — ended: ask whether anyone redeemed/);
  });
});

describe('T22-F3 and CL22-2: the stage line while the question is open', () => {
  const rows = (sale: string, end = ''): Row[] => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Certificate of sale recorded', sale, true), row('Redemption period ends', end)];
  it('unsold: short, the same at Certificate of sale recorded and Owned, and the question leads with the 1 year / 3 months detail', () => {
    for (const plan of ['rent', 'flip', 'commercial'] as const) {
      const r = seed({ id: `o${plan}`, kind: 'court', stage: 'owned', plan }, rows('2026-10-01'), '2026-12-10', owned(`o${plan}`, '2026-10-01'));
      expect(stageHint('owned', r.d)).toBe(OPEN);
      expect(stageHint('closed', r.d)).toBe(OPEN);
      expect(r.t.key).toBe('ca-court-redemption');
      expect(r.t.label).toContain('(for 1 year, or 3 months if the sale paid off the judgment with interest and costs)'); // (calows16, C24-F1 and CL24-4)
    }
  });
  it('sold: conditional, with the period’s end, or that it ended', () => {
    const s = seed({ id: 'os', kind: 'court', stage: 'owned', plan: 'flip' }, rows('2026-06-01', '2026-12-04'), '2026-12-05', owned('os', '2026-06-02', { on: '2026-11-20', price: 300000 }));
    // (calows15, CL23-1 and C23-F1: the sale already made, a step, and no planning-default date: the typed Dec 4 isn't the end the steps use)
    // (calows16, C24-F2 and CL24-5: the certificate of sale is marked, and the step below carries the rest)
    const line = 'You sold it on Nov 20, 2026: your certificate of sale means the sale was subject to redemption (CCP 729.040). See the next step, below.';
    expect(stageHint('owned', s.d)).toBe(line);
    expect(stageHint('closed', s.d)).toBe(line);
    const old = seed({ id: 'oo', kind: 'court', stage: 'owned', plan: 'flip' }, rows('2025-06-01'), '2026-12-05', owned('oo', '2025-06-02', { on: '2026-11-20', price: 300000 }));
    expect(stageHint('owned', old.d)).toBe('You sold it on Nov 20, 2026: your certificate of sale means the sale was subject to redemption (CCP 729.040), and the period has ended. See the next step, below.');
  });
});

describe('C22-F1: remodeling or a sale is the money at risk on California court and HOA sales', () => {
  it('court answered “Yes” and HOA at Owned; Nevada keeps “Repairs”', () => {
    const y = seed({ id: 'cy', kind: 'court', stage: 'owned', plan: 'rent' }, [row('Sale day', '2026-10-01', true), row('Payment deadline', '2026-10-02', true), row(CA_COURT_RED_YES, '2026-10-07', true, 'The notice of sale')], '2026-12-05', owned('cy', '2026-10-02'));
    // (calows16, B15-e: on a rent plan the debt-paid question leads: the rule, not the 1-year date)
    expect(stageHint('owned', y.d)).toBe('You hold a certificate of sale, not the deed: the redemption period runs 1 year after the sale, or 3 months if the sale paid off the judgment with interest and costs (the next step, below, asks which). Remodeling or a sale before the deed puts that money at risk if someone redeems.*');
    const h = seed({ id: 'ch', kind: 'hoa', stage: 'owned', plan: 'rent' }, [row('Sale day', '2026-10-01', true), row('Payment deadline', '2026-10-02', true)], '2026-12-05', owned('ch', '2026-10-02'));
    expect(stageHint('owned', h.d)).toBe('You hold a certificate of sale, not the deed: the redemption period ends Dec 30, 2026. Remodeling or a sale before the deed puts that money at risk if someone redeems.*');
    const nv = seed({ id: 'cn', kind: 'hoa', stage: 'owned', plan: 'rent', state: 'NV', county: 'Clark' }, [row('Sale day', '2026-11-01', true), row('Payment deadline', '2026-11-02', true)], '2026-12-05', owned('cn', '2026-11-02'));
    expect(stageHint('owned', nv.d)).toMatch(/Repairs or a sale before the deed put that money at risk if someone redeems\.\*$/);
  });
});

describe('CL22-1: a kept row that no longer applies doesn’t hold the deadline review', () => {
  const rows = (): Row[] => [row('Sale day', '2026-10-01', true), row('Payment deadline', '2026-10-02', true), row('Certificate of sale recorded', '2026-10-06', true), row('Redemption period ends', '2027-10-01'), row(DEED_AFTER_WAIT)];
  it('after “No”, the review can be ticked without a Who on it; before, and on “Yes”, it can’t', () => {
    for (const stage of ['closed', 'owned'] as const) {
      let r = seed({ id: `k${stage}`, kind: 'court', stage, plan: 'rent' }, rows(), '2026-12-10', stage === 'owned' ? owned(`k${stage}`, '2026-10-02') : {});
      const blank = (x: typeof r) => calendarRows(forCalendar(x.d, x.p, stage), stage).filter((y) => !dateRowComplete(y)).map((y) => y.what);
      expect(blank(r)).toContain('Redemption period ends');
      r = press(r, NO);
      expect(r.p.dates.some((x) => x.what === 'Redemption period ends' && x.when === '2027-10-01')).toBe(true);
      expect(blank(r)).toEqual([]);
      expect(calendarReady(forCalendar(r.d, r.p, stage), stage)).toBe(true);
      // (the row itself is kept, with its note: nothing the reader entered is dropped)
      expect(loadPacket(`analyzed:${r.d.id}`).dates.find((x) => x.what === 'Redemption period ends')).toEqual({ what: 'Redemption period ends', when: '2027-10-01', who: '' });
      const y = press(seed({ id: `ky${stage}`, kind: 'court', stage, plan: 'rent' }, rows(), '2026-12-10', stage === 'owned' ? owned(`ky${stage}`, '2026-10-02') : {}), YES);
      expect(calendarReady(forCalendar(y.d, y.p, stage), stage)).toBe(false);
    }
  });
  it('Nevada keeps asking for the Who', () => {
    const r = seed({ id: 'kn', kind: 'court', stage: 'closed', plan: 'rent', state: 'NV', county: 'Clark' }, rows(), '2026-12-10');
    expect(calendarRows(forCalendar(r.d, r.p, 'closed'), 'closed').filter((y) => !dateRowComplete(y)).map((y) => y.what)).toContain('Redemption period ends');
  });
});

describe('CL22-3: Analyze links its deal-packet pointers', () => {
  const box = (plan: string, id: string) => renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state: 'CA', saleKind: 'court', dealId: id }));
  const calc = (id: string) => renderToStaticMarkup(createElement(CalcRegion.Provider, { value: { state: 'CA', county: 'Los Angeles' } }, createElement(BidCalculator, { headingLevel: 2, saleKind: 'court', saveAs: `analyzed-${id}` })));
  const won = (extra: Row[]): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-02', true), row('Certificate of sale recorded', '2026-12-03', true), row('Redemption period ends'), row(DEED_AFTER_WAIT), ...extra];
  it('Before you commit: Key dates and the top of the deal packet', () => {
    seed({ id: 'la', kind: 'court', stage: 'closed', plan: 'rent' }, won([row(CA_COURT_RED_YES, '2026-12-03', true, 'The notice of sale')]), '2026-12-05');
    expect(box('rent', 'la')).toContain(`If that’s wrong, remove the “${CA_COURT_RED_YES}” row in <a href="#/deals/packet/la/dates">the deal packet’s Key dates</a>; the notice-of-sale question then comes back in Your next action, <span>at the top of <a href="#/deals/packet/la">the deal packet</a></span>.`);
  });
  it('the conflict box', () => {
    seed({ id: 'lb', kind: 'court', stage: 'closed', plan: 'flip' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-02', true), row('Deed or certificate recorded', '2026-12-03', true), row(CA_COURT_RED_NO, '2026-12-03', true, 'The notice of sale')], '2026-12-05', {
      'fsf.bid.analyzed-lb.v1': { minimumBid: 240000, exitValue: 340000, repairs: 35000, holdingMonths: 6, monthlyCarry: 1200, sellingCostPct: 8, targetProfitPct: 15, contingencyPct: 15, titleLegal: 2500, transferTaxPer500: 0.55, redemptionMonths: 12, redemptionRatePct: 10, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: 1 },
      'fsf.bid.analyzed-lb.v1.typed.v1': ['exitValue', 'repairs'],
    });
    const h = calc('lb');
    expect(h).toContain(`row in <a href="#/deals/packet/lb/dates">the deal packet’s Key dates</a>; `);
    expect(h).toContain('<span>at the top of <a href="#/deals/packet/lb">the deal packet</a></span>.');
  });
});
