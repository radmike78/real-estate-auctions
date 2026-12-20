import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import bidCalculatorSource from '../components/BidCalculator.tsx?raw';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_BID_ROW, CA_INTENT_ROW, CA_OUTBID_ROW, caRedemption, dateGuide, dealPacketText, EMPTY_PACKET, insertMissingUsual, loadPacket, missingUsualDates, packetSections, savePacket, syncCaCourtNoneRows, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask, stageLabel, stageTasks } from './dealStage';
import { playbookByKey } from './playbooks';
import { lessonByKey } from './lessons';
import TaskActions from '../components/TaskActions';
import BidCalculator from '../components/BidCalculator';
import { CalcRegion } from '../components/calcRegion';
import { BeforeYouCommit } from '../components/CalculatorPage';
import { forState, splitLead } from '../components/LessonPage';
import DealPacketPage from '../components/DealPacketPage';

// California low-severity fixes, batch 2 (calows2): CA9 TOOLS F1/F2, CA9 CONTENT F1–F4 and CA9 CLARITY CL9-1 to CL9-8.
vi.mock('./pressGuard', () => ({ pressGuard: () => () => true }));
vi.mock('../data/live', async (orig) => ({ ...(await orig<typeof import('../data/live')>()), useLiveFeed: () => ({ result: { ok: false, reason: 'MISSING' } }), useProperties: () => ({ properties: [], loading: false, known: () => false }) }));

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
const fresh = (state = 'CA') => {
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', state);
};
const read = (id: string, clock: string) => {
  const now = new Date(clock);
  const d = loadDeals().find((x) => x.id === id)!;
  const p = loadPacket(`analyzed:${d.id}`);
  const t = dealNextTask(d, p, now);
  const lines = packetSections(d, p, now).find((x) => x.key === 'dates')!.lines;
  return { d, p, now, clock, t, lines, dl: dealPacketText(d, p, now), rows: p.dates.map((x) => x.what) };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}, viaSave = true) => {
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  fresh(deal.state ?? 'CA');
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  // (viaSave false: the rows as an older version stored them, with no sync since.)
  if (viaSave) savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  else localStorage.setItem('deedowl.dealPacket.v1', JSON.stringify({ [`analyzed:${d.id}`]: { ...EMPTY_PACKET, dates } }));
  return read(d.id, clock);
};
const press = (r: ReturnType<typeof seed>, label: string) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  const buttons = (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
  const b = buttons.find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${buttons.map((x) => x.props.children).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  return read(r.d.id, r.clock);
};
const BID = { minimumBid: 240000, exitValue: 340000, repairs: 35000, holdingMonths: 6, monthlyCarry: 1200, sellingCostPct: 8, targetProfitPct: 15, contingencyPct: 15, titleLegal: 2500, transferTaxPer500: 0.55 };
const CALC = (id: string) => `fsf.bid.analyzed-${id}.v1`;
const numbers = (id: string, months: number, opts: { pick?: string; checked?: boolean } = {}, state = 'CA', kind = 'court') => ({
  [CALC(id)]: { ...BID, redemptionMonths: months, redemptionRatePct: months ? 10 : 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: opts.checked ? 1 : 0 },
  [`${CALC(id)}.typed.v1`]: ['exitValue', 'repairs', ...(opts.pick ? [`rulePick_${state}_${kind}_${opts.pick}`] : [])],
});
const confirm = (id: string, on: boolean) => {
  localStorage.setItem(CALC(id), JSON.stringify({ ...JSON.parse(localStorage.getItem(CALC(id))!), redemptionChecked: on ? 1 : 0 }));
  return syncCaCourtNoneRows({ id, state: 'CA', kind: 'court' });
};
const courtWon = (): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded'), row('Redemption period ends'), row(DEED_AFTER_WAIT)];
const stored = (id: string) => (JSON.parse(localStorage.getItem('deedowl.dealPacket.v1') ?? '{}') as Record<string, PacketData>)[`analyzed:${id}`]?.dates ?? [];
const openPacket = (id: string) => renderToStaticMarkup(createElement(DealPacketPage, { dealId: id }));

describe('CA9 T F1: an older confirmed “No redemption” packet tidies when the deal packet opens', () => {
  it('CA court: the stale certificate and blank redemption rows become the deed row on open', () => {
    seed({ id: 'e1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('e1', 0, { pick: 'none', checked: true }), false);
    expect(stored('e1').map((x) => x.what)).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded', 'Redemption period ends', DEED_AFTER_WAIT]);
    const html = openPacket('e1');
    expect(stored('e1').map((x) => x.what)).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded']);
    expect(html).not.toContain('Later: add the date for Certificate of sale recorded');
    const r = read('e1', '2026-12-05T19:00:00Z');
    expect(r.dl).not.toMatch(/Certificate of sale recorded|Deed delivered \(if no one redeemed\)/);
    expect(stageLabel('contract', r.d)).toBe('Won: paid, recording next');
  });
  it('a dated or ticked row is never touched on open', () => {
    const rows = [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded', '2026-12-04'), row('Redemption period ends', '2027-12-01'), row(DEED_AFTER_WAIT, '', true)];
    seed({ id: 'e2', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('e2', 0, { pick: 'none', checked: true }), false);
    openPacket('e2');
    expect(stored('e2')).toEqual(rows);
  });
  it('not confirmed, an answer row, or another state or kind: the rows stay as stored', () => {
    seed({ id: 'e3', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('e3', 0, { pick: 'none' }), false);
    openPacket('e3');
    expect(stored('e3')).toEqual(courtWon());
    const ans = [...courtWon(), { ...row('Notice of sale: sold subject to redemption', '2026-12-03', true), who: 'The notice of sale' }];
    seed({ id: 'e4', kind: 'court', stage: 'contract' }, ans, '2026-12-05', numbers('e4', 0, { pick: 'none', checked: true }), false);
    openPacket('e4');
    expect(stored('e4')).toEqual(ans);
    for (const [st, county] of [['NV', 'Clark'], ['AZ', 'Maricopa'], ['UT', 'Salt Lake'], ['TX', 'Harris']]) {
      seed({ id: 'e5', kind: 'court', stage: 'contract', state: st as Deal['state'], county }, courtWon(), '2026-12-05', numbers('e5', 0, { pick: 'none', checked: true }, st), false);
      openPacket('e5');
      expect(stored('e5')).toEqual(courtWon());
    }
    seed({ id: 'e6', kind: 'hoa', stage: 'contract' }, courtWon(), '2026-12-05', numbers('e6', 0, { pick: 'none', checked: true }, 'CA', 'hoa'), false);
    openPacket('e6');
    expect(stored('e6')).toEqual(courtWon());
  });
});

describe('CA9 T F2: confirming None leaves a dated or ticked certificate row as it is', () => {
  const dated = (): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded', '2026-12-04'), row('Redemption period ends'), row(DEED_AFTER_WAIT)];
  it('confirm: the dated certificate keeps its name and date; the blank redemption rows go', () => {
    seed({ id: 'f1', kind: 'court', stage: 'contract' }, dated(), '2026-12-05', numbers('f1', 0, { pick: 'none' }));
    expect(confirm('f1', true)).toBe(true);
    const r = read('f1', '2026-12-05T19:00:00Z');
    expect(r.p.dates).toEqual([row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded', '2026-12-04')]);
    expect(caRedemption(r.d)).toBe(false);
    expect(missingUsualDates(r.d, r.p)).toEqual([]);
  });
  it('Undo: nothing to restore; “Add the usual dates” puts the redemption rows after the certificate row', () => {
    seed({ id: 'f2', kind: 'court', stage: 'contract' }, dated(), '2026-12-05', numbers('f2', 0, { pick: 'none' }));
    confirm('f2', true);
    expect(confirm('f2', false)).toBe(false);
    const r = read('f2', '2026-12-05T19:00:00Z');
    expect(r.rows).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded']);
    const miss = missingUsualDates(r.d, r.p);
    expect(miss).toEqual(['Redemption period ends', DEED_AFTER_WAIT]);
    expect(insertMissingUsual(r.d, r.p.dates, miss).dates.map((x) => x.what)).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded', 'Redemption period ends', DEED_AFTER_WAIT]);
  });
  it('a ticked certificate row stays too; a blank one is still renamed', () => {
    const ticked = dated().map((x) => (x.what === 'Certificate of sale recorded' ? { ...x, resolved: true } : x));
    seed({ id: 'f3', kind: 'court', stage: 'contract' }, ticked, '2026-12-05', numbers('f3', 0, { pick: 'none' }));
    confirm('f3', true);
    expect(read('f3', '2026-12-05T19:00:00Z').p.dates.find((x) => x.what === 'Certificate of sale recorded')).toEqual({ ...row('Certificate of sale recorded', '2026-12-04'), resolved: true });
    seed({ id: 'f4', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('f4', 0, { pick: 'none' }));
    confirm('f4', true);
    expect(read('f4', '2026-12-05T19:00:00Z').rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded']);
  });
  it('a recording row an earlier version renamed (dated): the usual rows still go after it', () => {
    const r = seed({ id: 'f5', kind: 'court', stage: 'contract' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Deed or certificate recorded', '2026-12-04')], '2026-12-05', numbers('f5', 12));
    const miss = missingUsualDates(r.d, r.p);
    expect(miss).toEqual(['Redemption period ends', DEED_AFTER_WAIT]);
    expect(insertMissingUsual(r.d, r.p.dates, miss).dates.map((x) => x.what)).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', 'Redemption period ends', DEED_AFTER_WAIT]);
  });
  it('other states: the insertion is the plain timeline it was', () => {
    const r = seed({ id: 'f6', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Deed or certificate recorded', '2026-12-04')], '2026-12-05');
    const miss = missingUsualDates(r.d, r.p);
    const out = insertMissingUsual(r.d, r.p.dates, miss);
    // (Nevada has no recording-row alias: "Certificate of sale recorded" goes after Payment deadline, as before.)
    expect(out.dates.slice(0, 3).map((x) => x.what)).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded']);
  });
});

describe('CA9 CC F1: the 30-day losing-bid return applies to sales from January 1, 2027', () => {
  const trustee = (sale: string): Row[] => [row('Sale day', sale, true), row('Payment deadline', sale, true), row(CA_INTENT_ROW), row(CA_BID_ROW), row('Deed recorded')];
  it('the 45-day row is dated both ways', () => {
    const g = dateGuide({ state: 'CA', kind: 'trustee' }).find((x) => x.what === CA_BID_ROW)!;
    expect(g.todo).toBe('Plan for the chance that a higher eligible bid replaces yours. If it does, for a sale from January 1, 2027 the trustee must return your bid within 30 days after the sale is final (Civil Code 2924m(e)). For an earlier sale, the law in force when it was held set no deadline for returning it, and whether that 30-day rule also covers such a sale once it becomes final on or after January 1, 2027 is unclear*: ask the trustee in writing when you’ll get it back.'); // (calows3, C10-F1)
    expect(g.why).toBe('Civil Code 2924m(b)(3), (e) for a sale from January 1, 2027; 2924m(c)(4) for an earlier sale; in effect until January 1, 2031');
  });
  it('the 45-day step and the outbid task follow the Sale day', () => {
    const old = press(seed({ id: 'g1', kind: 'trustee', stage: 'contract' }, trustee('2026-12-01'), '2026-12-10'), 'The trustee says an eligible bidder gave notice: mark it');
    // (calows3, C10-F1: the 2026 wording now says the 2027 rule's reach is unclear, asterisked.)
    expect(old.t.produces).toContain('If you’re outbid on a sale held before January 1, 2027, the law in force then set no deadline for returning your bid, and whether the 30-day rule that took effect that day (Civil Code 2924m(e)) covers a sale that becomes final on or after it is unclear*: ask the trustee in writing when you’ll get it back');
    expect(old.t.produces).not.toContain('within 30 days');
    const oldOut = press(old, 'An eligible bidder outbid me: mark it passed');
    // (calows4, CL11-4: the 2026 deadline note moved out of “You’ll have” into the task’s lead, with the sale’s own date.)
    expect(oldOut.t.label).toContain('ask the trustee in writing when you’ll get it. Your sale was held on Dec 1, 2026, before January 1, 2027, and the law in force then set no deadline for returning a losing bid. A 30-day deadline took effect on January 1, 2027 (Civil Code 2924m(e)), but whether it covers a sale held before then that becomes final on or after that date is unclear*.');
    expect(oldOut.t.produces).toBe('your bid back from the trustee; keep its letter or receipt with the records, and ask an attorney if it doesn’t arrive');
    const nw = press(seed({ id: 'g2', kind: 'trustee', stage: 'contract' }, trustee('2027-01-08'), '2027-01-12'), 'The trustee says an eligible bidder gave notice: mark it');
    expect(nw.t.produces).toContain('If you’re outbid, the trustee returns your bid within 30 days after the sale is final');
    const nwOut = press(nw, 'An eligible bidder outbid me: mark it passed');
    expect(nwOut.t.produces).toBe('your bid back from the trustee, which must return a losing bid within 30 days after the sale is final (Civil Code 2924m(e)); keep its letter or receipt with the records, and ask an attorney if it doesn’t arrive');
  });
  it('outbid with no Sale day: both versions, dated', () => {
    const r = seed({ id: 'g3', kind: 'trustee', stage: 'passed' }, [row('Sale day'), { ...row(CA_OUTBID_ROW, '2026-12-20'), who: 'The trustee' }], '2026-12-22');
    const t = stageTasks(r.d, 'passed', r.p, r.now).find((x) => x.key === 'bid-back')!;
    // (calows4, CL11-4: the 2026 deadline note moved out of “You’ll have” into the task’s lead, with the sale’s own date.)
    expect(t.label).toContain('For a sale from January 1, 2027, the trustee must return a losing bid within 30 days after the sale is final (Civil Code 2924m(e)). For an earlier sale, the law in force then set no deadline, and whether that 30-day rule covers it once the sale becomes final on or after January 1, 2027 is unclear*.');
    expect(t.produces).toBe('your bid back from the trustee; keep its letter or receipt with the records, and ask an attorney if it doesn’t arrive');
  });
});

describe('CA9 CC F2, F3 and CL9-6: 2924m cites for both versions, the 2026 owner-occupant rule, and the step named', () => {
  const g = JSON.stringify(playbookByKey('caforeclosure'));
  // (calows3, CL10-1: the glance row is now three rows by sale date; joined here in order.)
  const glance = playbookByKey('caforeclosure')!.glance.filter((x) => /1 to 4 unit/.test(x.label)).map((x) => x.value).join(' ');
  // (calows4, CL11-1: the 2026 owner-occupant conditions are now their own step, right after this one; joined here in order.)
  const step = ['For 1 to 4 unit homes, wait for finality', 'Sales held through December 31, 2026: the live-in buyer exception'].map((t) => playbookByKey('caforeclosure')!.steps.find((s) => s.title === t)!.detail).join(' ');
  it('glance row: 2026 owner-occupants listed, no 2027-only cite on the general rule, the step named, no asterisk', () => {
    expect(glance).toContain('People who will live in the home are eligible bidders too');
    expect(glance).toContain('until the sale is final (Civ 2924m).');
    expect(glance).not.toContain('2924m(b)');
    // (calows4, CL11-1: the row now points to the 2026 step of its own.)
    expect(glance).toMatch(/see “Sales held through December 31, 2026: the live-in buyer exception” in Step by step\.$/);
    expect(g).toContain('"title":"For 1 to 4 unit homes, wait for finality"');
  });
  it('step: general cite, the bidder’s own affidavit by 5 p.m. the next business day, confirmed (no asterisk there)', () => {
    expect(step).toMatch(/^For a 1 to 4 unit home, the sale is not final for at least 15 days \(Civ 2924m\)\./);
    // (calows3, CL10-2: the same conditions as a numbered list; the 5 p.m. deadline is its own sentence.)
    expect(step).toContain('(6) they give the trustee their own affidavit or declaration saying so. Deadline for the affidavit: at the sale, or to the trustee by 5 p.m. on the next business day. That exception is for a buyer who will occupy the home');
    expect(step).not.toContain('signed the trustee’s affidavit');
    expect(step).not.toMatch(/final at once\.\*/);
    // (Which version and whether the exception applies to the reader stays a judgment call: asterisked.)
    expect(step).toContain('ask the trustee in writing which version applies to your sale and whether the exception does.*');
  });
  it('the Intent-to-bid row cites both versions', () => {
    const r = dateGuide({ state: 'CA', kind: 'trustee' }).find((x) => x.what === CA_INTENT_ROW)!;
    expect(r.missed).toBe('If none gives notice or bids in time, the sale is final and your win stands (Civil Code 2924m(b)(1) for a sale from January 1, 2027; 2924m(c)(2) for an earlier sale).');
    expect(r.why).toBe('Civil Code 2924m(b), (f) for a sale from January 1, 2027; 2924m(c), (f) for an earlier sale; in effect until January 1, 2031');
  });
  it('Nevada and Texas trustee rows: unchanged', () => {
    expect(JSON.stringify(dateGuide({ state: 'NV', kind: 'trustee' }))).not.toContain('2924m');
    expect(JSON.stringify(dateGuide({ state: 'TX', kind: 'trustee' }))).not.toContain('2924m');
  });
});

describe('CA9 CC F4, CL9-1 and CL9-2: Before you commit for California trustee and tax deals', () => {
  const box = (kind: string, plan = 'flip', st = 'CA') => { fresh(st); return renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state: st as never, saleKind: kind })); };
  it('trustee: the last sentence follows the plan', () => {
    expect(box('trustee')).toContain('Add those weeks (about half a month to 1½ months) to Months to fix and sell, not to Redemption wait.');
    // (calows3, CL10-7: Commercial now names Months to lease it up and says a larger building isn't covered.)
    for (const plan of ['rent', 'commercial']) {
      const t = box('trustee', plan);
      expect(t).toContain(plan === 'rent' ? 'Keep that cash free for up to 45 days, and expect rent to start later.' : 'add those weeks to Months to lease it up and keep that cash free for up to 45 days');
      expect(t).not.toContain('Months to fix and sell');
    }
  });
  it('tax: credit sale glossed, and the R&T 3725 challenge window and 3731 rescission named', () => {
    const t = box('taxSale');
    expect(t).toContain('No owner buy-back after a California tax sale, once the full price is paid:');
    expect(t).toContain('The right comes back only if the parcel doesn’t sell, or if the tax collector let the buyer pay later (a credit sale) and the buyer doesn’t finish paying on time.');
    expect(t).toContain('a petition to the county board of supervisors within 1 year after the tax deed is signed, then a lawsuit within 1 year after the board decides not to undo the sale (R&amp;T 3725)');
    expect(t).toContain('(R&amp;T 3731)');
    expect(t).not.toContain('you pay in full');
  });
  it('other states: unchanged', () => {
    expect(box('trustee', 'rent', 'NV')).toContain('No owner buy-back after a Nevada trustee’s sale');
    expect(box('taxSale', 'flip', 'NV')).toContain('No owner buy-back after the Treasurer’s sale,');
    expect(box('trustee', 'flip', 'AZ')).toContain('(A.R.S. 33-811(E))'); // (xs1, E8)
  });
});

describe('CL9-3: the California Redemption wait help is worded for the kind of sale', () => {
  const help = (id: string, kind: Deal['kind'], st = 'CA', county = 'Los Angeles') => {
    seed({ id, kind, stage: 'offer', state: st as Deal['state'], county }, [], '2026-11-20', numbers(id, kind === 'irs' ? 6 : 12, {}, st, kind));
    localStorage.setItem('fsf.bid.mode.v1', 'detailed');
    return renderToStaticMarkup(createElement(CalcRegion.Provider, { value: { state: st as never, county } }, createElement(BidCalculator, { headingLevel: 2, saleKind: kind, saveAs: `analyzed-${id}` })));
  };
  it('court keeps CCP 729.060; HOA says it likely follows it, asterisked; IRS repays only price plus 20%', () => {
    expect(help('h1', 'court')).toContain('(a California court-sale redemption repays taxes and reasonable amounts for fire insurance, upkeep and repairs, CCP 729.060)');
    const hoa = help('h2', 'hoa');
    expect(hoa).toContain('(a California HOA-sale redemption likely follows the court-sale rule*: taxes and reasonable amounts for fire insurance, upkeep and repairs, CCP 729.035, 729.060)');
    expect(hoa).not.toContain('a California court-sale redemption repays');
    const irs = help('h3', 'irs');
    expect(irs).toContain('(an IRS redemption doesn’t: it repays only your price plus 20% a year, 26 U.S.C. 6337(b))');
    expect(irs).not.toContain('a California court-sale redemption repays');
  });
  it('Nevada: its IRS sale now names the federal rule (xs1, E9)', () => {
    expect(help('h4', 'irs', 'NV', 'Clark')).toContain('(an IRS redemption doesn’t: it repays only your price plus 20% a year, 26 U.S.C. 6337(b))');
    expect(help('h4', 'court', 'NV', 'Clark')).toContain('(Nevada’s HOA rule does; its sheriff-sale rule doesn’t)');
  });
});

describe('CL9-4: confirming in Analyze tells the page to read the deal again (CA court only)', () => {
  const src = bidCalculatorSource;
  it('the sync effect dispatches the confirm event once the confirmation changes, only for a California court sale', () => {
    const effect = src.slice(src.indexOf('const checkedWas = useRef'), src.indexOf('const markTyped'));
    expect(effect).toContain('if (!caCourtSale) return;');
    expect(effect).toContain('window.dispatchEvent(new CustomEvent(CONFIRMED_EVENT))');
    expect(effect.indexOf('syncCaCourtNoneRows')).toBeLessThan(effect.indexOf('dispatchEvent'));
  });
  it('re-read after the confirm, the next step is recording, not the notice question', () => {
    seed({ id: 'i1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('i1', 0, { pick: 'none' }));
    expect(read('i1', '2026-12-05T19:00:00Z').t.key).toBe('ca-court-redemption');
    confirm('i1', true);
    const r = read('i1', '2026-12-05T19:00:00Z');
    expect(r.t.key).not.toBe('ca-court-redemption');
    expect(stageLabel('contract', r.d)).toBe('Won: paid, recording next');
  });
});

describe('CL9-5: while the court question is open, Key dates names the certificate or the deed', () => {
  it('open question: “the certificate of sale or deed of sale”; answered “Yes”: the certificate', () => {
    const r = seed({ id: 'j1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('j1', 12));
    expect(r.t.key).toBe('ca-court-redemption');
    expect(r.lines.join(' ')).toContain('Later: add the date for the certificate of sale or deed of sale once it’s recorded.');
    expect(r.lines.join(' ')).not.toContain('Later: add the date for Certificate of sale recorded');
    const yes = press(r, 'It says the sale is subject to redemption: mark it');
    expect(yes.lines.join(' ')).toContain('Later: add the date for Certificate of sale recorded');
  });
  it('Nevada court: unchanged', () => {
    const nv = seed({ id: 'j2', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05');
    expect(nv.lines.join(' ')).not.toContain('the certificate of sale or deed of sale');
  });
});

describe('CL9-7: the California court line in the forced-sales lesson names its sale type', () => {
  const items = (lessonByKey('forced-sales')!.sections.find((s) => s.heading.startsWith('Sales that can be undone'))!.blocks.find((b) => typeof b === 'object' && 'list' in b) as { list: string[] }).list;
  it('with California chosen it reads “Court (sheriff’s) sales: only when…”, bold label', () => {
    const ca = (forState({ list: items }, 'CA') as { list: string[] }).list;
    const court = ca.find((x) => x.includes('allows a deficiency'))!;
    expect(court).toMatch(/^Court \(sheriff’s\) sales: only when the judgment allows a deficiency/);
    expect(splitLead(court)[0]).toBe('Court (sheriff’s) sales');
    expect(ca.some((x) => x.startsWith('HOA foreclosures: after a nonjudicial HOA sale'))).toBe(true);
  });
  it('other states don’t show it', () => {
    for (const st of ['NV', 'AZ', 'UT', 'TX'] as const) expect(JSON.stringify(forState({ list: items }, st))).not.toContain('allows a deficiency');
  });
});

describe('CL9-8: HomeSteps First Look and 2-to-4-unit homes (California REO guide)', () => {
  it('names all three exclusions, says the definition isn’t given (asterisked), and where to check', () => {
    const t = JSON.stringify(playbookByKey('careo'));
    expect(t).toContain('First Look doesn’t cover multi-family homes, vacant land or homes with known extreme environmental conditions, so investors can offer on those as soon as they’re listed.');
    expect(t).toContain('Freddie Mac’s First Look page doesn’t say whether a 2-to-4-unit home counts as multi-family*: the MLS listing shows whether a home is in First Look, and your agent can ask the HomeSteps listing agent.');
  });
});
