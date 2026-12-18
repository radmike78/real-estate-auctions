import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_COURT_PAID_YES, CA_COURT_RED_NO, CA_COURT_RED_YES, caAskBack, caCourtConflict, caRedemption, dealPacketText, EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask, stageHint } from './dealStage';
import TaskActions from '../components/TaskActions';
import BidCalculator from '../components/BidCalculator';
import { BeforeYouCommit } from '../components/CalculatorPage';
import { CalcRegion } from '../components/calcRegion';
import { OWNED_KEY } from './owned';

// calows13: LOW batch 13 (round CA-21). T21-F1 (a California court sale settled as no redemption never asks whether
// anyone redeemed, even with a dated, past "Redemption period ends" row kept), C21-F1 (the conflict line's ending gives
// the true reason when Fix and sell settles it), T21-F3 (the header bands end a few pixels later), T21-F2 (Analyze's
// endings are the deal packet's, true, and name the deal packet), CL21-1 (the Certificate and Owned stage lines are
// conditional while the notice-of-sale question is open) and CL21-2 (the page says where Your next action is).
// (Vitest empties CSS imports, so the stylesheet is read from disk; node's types aren't in this project's tsconfig.)
const NODE_FS = 'node:fs';
const fsMod = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (u: URL, e: string) => string };
const r9Css = fsMod.readFileSync(new URL('../styles/r9-content.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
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
const asked = (r: ReturnType<typeof seed>) => buttonsOf(r).map((x) => x.props.children);
const press = (r: ReturnType<typeof seed>, label: string) => {
  const b = buttonsOf(r).find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${asked(r).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  return read(r.d.id, r.clock);
};
const removeRow = (r: ReturnType<typeof seed>, what: string) => {
  const p = loadPacket(`analyzed:${r.d.id}`);
  expect(p.dates.filter((x) => x.what === what)).toHaveLength(1);
  savePacket(`analyzed:${r.d.id}`, { ...p, dates: p.dates.filter((x) => x.what !== what) });
  return read(r.d.id, r.clock);
};
const BID = { minimumBid: 240000, exitValue: 340000, repairs: 35000, holdingMonths: 6, monthlyCarry: 1200, sellingCostPct: 8, targetProfitPct: 15, contingencyPct: 15, titleLegal: 2500, transferTaxPer500: 0.55 };
const CALC = (id: string) => `fsf.bid.analyzed-${id}.v1`;
const numbers = (id: string, months: number, opts: { pick?: string; checked?: boolean } = {}) => ({
  [CALC(id)]: { ...BID, redemptionMonths: months, redemptionRatePct: months ? 10 : 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: opts.checked ? 1 : 0 },
  [`${CALC(id)}.typed.v1`]: ['exitValue', 'repairs', ...(opts.pick ? [`rulePick_CA_court_${opts.pick}`] : [])],
});
const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
const UNPAID = 'It didn’t, or I’m not sure: keep 1 year';
const datesLines = (r: ReturnType<typeof seed>) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;
// (T21-F1's seed: sold Nov 5, 2025, certificate recorded, "Redemption period ends" typed Dec 4, 2026 and not ticked, today Dec 5, 2026.)
const pastRows = (): Row[] => [row('Sale day', '2025-11-05', true), row('Payment deadline', '2025-11-06', true), row('Certificate of sale recorded', '2025-11-10', true), row('Redemption period ends', '2026-12-04'), row(DEED_AFTER_WAIT)];
const owned = (id: string) => ({ [OWNED_KEY]: { [id]: { boughtOn: '2025-11-06', months: [] } } });
const ASKS_REDEEMED = /whether anyone redeemed|redemption period ended|No one redeemed/i;

describe('T21-F1: settled as no redemption, nothing asks whether anyone redeemed', () => {
  for (const stage of ['owned', 'closed'] as const) for (const plan of ['rent', 'commercial', 'flip'] as const) it(`${stage}, ${plan}: “No” with a past, open “Redemption period ends” row`, () => {
    const id = `p${stage.slice(0, 2)}${plan.slice(0, 3)}`;
    let r = seed({ id, kind: 'court', stage, plan }, pastRows(), '2026-12-05', stage === 'owned' ? owned(id) : {});
    expect(r.t.key).toBe('ca-court-redemption');
    r = press(r, NO);
    expect(caRedemption(r.d)).toBe(false);
    // (The row is the reader's dated one: it's kept, with its note, and isn't a step.)
    expect(r.p.dates.some((x) => x.what === 'Redemption period ends' && x.when === '2026-12-04')).toBe(true);
    expect(JSON.stringify(r.t)).not.toMatch(ASKS_REDEEMED);
    for (const st of ['contract', 'closed', 'owned'] as const) expect(JSON.stringify(dealNextTask(r.d, r.p, r.now, st))).not.toMatch(ASKS_REDEEMED);
    const lines = datesLines(r);
    expect(lines).toContain('Dec 4, 2026: Redemption period ends — no redemption period on this sale');
    expect(lines.join('\n')).not.toMatch(ASKS_REDEEMED);
    expect(dealPacketText(r.d, r.p, r.now)).not.toMatch(ASKS_REDEEMED);
    // (What leads instead is what leads with the row blank: the owner steps.)
    const label = r.t.label;
    const blank = seed({ id, kind: 'court', stage, plan }, pastRows().map((x) => (x.what === 'Redemption period ends' ? { ...x, when: '' } : x)), '2026-12-05', stage === 'owned' ? owned(id) : {});
    expect(label).toBe(press(blank, NO).t.label);
  });
  it('“Yes” keeps asking whether anyone redeemed once the period has ended', () => {
    let r = seed({ id: 'py', kind: 'court', stage: 'owned', plan: 'rent' }, pastRows(), '2026-12-05', owned('py'));
    r = press(press(r, YES), UNPAID);
    expect(r.t.label).toMatch(/The redemption period ended 1 day ago: ask the sheriff’s civil office in writing whether anyone redeemed/);
    expect(datesLines(r).join('\n')).toMatch(/Dec 4, 2026: Redemption period ends[^\n]* — ended: ask whether anyone redeemed/);
  });
  it('other states keep their redemption step (Nevada sheriff’s sale)', () => {
    const r = seed({ id: 'pnv', kind: 'court', stage: 'closed', plan: 'rent', state: 'NV', county: 'Clark' }, [row('Sale day', '2025-11-05', true), row('Payment deadline', '2025-11-06', true), row('Certificate of sale recorded', '2025-11-10', true), row('Redemption period ends', '2026-12-04')], '2026-12-05');
    expect(r.t.label).toMatch(/whether anyone redeemed/);
  });
});

describe('C21-F1: when Fix and sell settles it, the ending says so even with a row marked handled', () => {
  it('“No redemption” confirmed, “Redemption period ends” marked handled: the steps follow the confirmed pick', () => {
    for (const plan of ['rent', 'flip'] as const) {
      const id = `c1${plan}`;
      const r = seed({ id, kind: 'court', stage: 'owned', plan }, [row('Sale day', '2026-06-01', true), row('Payment deadline', '2026-06-01', true), row('Certificate of sale recorded', '2026-06-03', true), row('Redemption period ends', '2026-12-01', true), row(DEED_AFTER_WAIT), row(CA_COURT_RED_YES, '2026-06-02', true, 'The notice of sale')], '2026-12-05', { ...numbers(id, 0, { pick: 'none', checked: true }), ...owned(id) });
      expect(caCourtConflict(r.d)).toMatch(/the dates and steps then follow the “No redemption” you confirmed in Fix and sell, so there’s nothing more to answer\.$/);
      expect(caCourtConflict(r.d)).not.toMatch(/marked handled/);
      const back = removeRow(r, CA_COURT_RED_YES);
      expect(caRedemption(back.d)).toBe(false);
    }
  });
  it('Fix and sell plan with a debt-paid row and the period marked handled: the period follows the Fix and sell rule', () => {
    const r = seed({ id: 'c2', kind: 'court', stage: 'closed', plan: 'flip' }, [row('Sale day', '2026-06-01', true), row('Payment deadline', '2026-06-01', true), row('Certificate of sale recorded', '2026-06-03', true), row('Redemption period ends', '2026-12-01', true), row(DEED_AFTER_WAIT), row(CA_COURT_RED_YES, '2026-06-02', true, 'The notice of sale'), row(CA_COURT_PAID_YES, '2026-06-02', true, 'The levying officer or my attorney')], '2026-12-05', numbers('c2', 12, { pick: 'caJudicialShort', checked: true }));
    expect(caCourtConflict(r.d)).toMatch(/the steps then count the redemption period from your rule in Fix and sell \(3 months only with “[^”]+” picked there\), so there’s nothing more to answer\.$/);
    expect(caCourtConflict(r.d, 'file')).toMatch(/from your rule in Fix and sell/);
  });
  it('with nothing in Fix and sell settling it, a row marked handled is still the reason', () => {
    const r = seed({ id: 'c3', kind: 'court', stage: 'owned', plan: 'rent' }, [row('Sale day', '2026-06-01', true), row('Payment deadline', '2026-06-01', true), row('Certificate of sale recorded', '2026-06-03', true), row('Redemption period ends', '2026-12-01', true), row(DEED_AFTER_WAIT), row(CA_COURT_RED_YES, '2026-06-02', true, 'The notice of sale')], '2026-12-05', { ...numbers('c3', 0, { pick: 'none' }), ...owned('c3') });
    expect(caCourtConflict(r.d)).toMatch(/the steps don’t ask the notice-of-sale question again while “Redemption period ends” is marked handled\.$/);
  });
});

describe('CL21-2: on the page, “comes back in Your next action, at the top of this page”; the download keeps its words', () => {
  it('rent and flip', () => {
    for (const plan of ['rent', 'flip'] as const) {
      const id = `w${plan}`;
      const r = press(seed({ id, kind: 'court', stage: 'contract', plan }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded'), row('Redemption period ends'), row(DEED_AFTER_WAIT)], '2026-12-05', numbers(id, 0, { pick: 'none' })), YES);
      expect(caCourtConflict(r.d)).toMatch(/row in the list above; the notice-of-sale question then comes back in Your next action, at the top of this page\.$/);
      expect(caCourtConflict(r.d, 'file')).toMatch(/row in the deal packet’s Key dates; the notice-of-sale question then comes back in Your next action\.$/);
      expect(dealPacketText(r.d, r.p, r.now)).not.toMatch(/at the top of this page/);
      expect(removeRow(r, CA_COURT_RED_YES).t.key).toBe('ca-court-redemption');
    }
  });
});

describe('T21-F2: Analyze’s endings are the deal packet’s, and true', () => {
  // (calows14, CL22-3: the deal-packet pointers are links now; the words are compared without them)
  const box = (plan: string, id: string) => renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state: 'CA', saleKind: 'court', dealId: id })).replace(/<\/?(a|span)\b[^>]*>/g, '');
  const calc = (id: string) => renderToStaticMarkup(createElement(CalcRegion.Provider, { value: { state: 'CA', county: 'Los Angeles' } }, createElement(BidCalculator, { headingLevel: 2, saleKind: 'court', saveAs: `analyzed-${id}` }))).replace(/<\/?(a|span)\b[^>]*>/g, '');
  const won = (extra: Row[]): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-02', true), row('Certificate of sale recorded', '2026-12-03', true), row('Redemption period ends'), row(DEED_AFTER_WAIT), ...extra];
  it('case A: “Yes” against a confirmed “No redemption”: nothing asks again, and both Analyze lines say so', () => {
    const r = seed({ id: 'aa', kind: 'court', stage: 'closed', plan: 'flip' }, won([row(CA_COURT_RED_YES, '2026-12-03', true, 'The notice of sale')]), '2026-12-05', numbers('aa', 0, { pick: 'none', checked: true }));
    const end = 'the dates and steps then follow the “No redemption” you confirmed in Fix and sell, so there’s nothing more to answer.';
    expect(calc('aa')).toContain(`if the answer in the deal packet is wrong, remove the “${CA_COURT_RED_YES}” row in the deal packet’s Key dates; ${end}`);
    expect(box('flip', 'aa')).toContain(`If that’s wrong, remove the “${CA_COURT_RED_YES}” row in the deal packet’s Key dates; ${end}`);
    expect(calc('aa') + box('flip', 'aa')).not.toMatch(/answer again|in the list above|at the top of this page/);
    expect(asked(removeRow(r, CA_COURT_RED_YES))).not.toContain(YES);
  });
  it('case B: “No” with the deed marked handled: the steps don’t ask while it is', () => {
    const r = seed({ id: 'ab', kind: 'court', stage: 'owned', plan: 'flip' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-02', true), row('Deed or certificate recorded', '2026-12-03', true), row(DEED_AFTER_WAIT, '2026-12-04', true), row(CA_COURT_RED_NO, '2026-12-03', true, 'The notice of sale')], '2026-12-05', { ...numbers('ab', 12), [OWNED_KEY]: { ab: { boughtOn: '2026-12-02', months: [] } } });
    expect(box('flip', 'ab')).toContain(`If that’s wrong, remove the “${CA_COURT_RED_NO}” row in the deal packet’s Key dates; the steps don’t ask the notice-of-sale question again while “${DEED_AFTER_WAIT}” is marked handled.`);
    const back = removeRow(r, CA_COURT_RED_NO);
    expect(asked(back)).not.toContain(YES);
    expect(back.t.key).not.toBe('ca-court-redemption');
  });
  it('controls: where the question does come back, Analyze says where (the deal packet)', () => {
    const r = seed({ id: 'ac', kind: 'court', stage: 'closed', plan: 'rent' }, won([row(CA_COURT_RED_YES, '2026-12-03', true, 'The notice of sale')]), '2026-12-05');
    expect(box('rent', 'ac')).toContain(`If that’s wrong, remove the “${CA_COURT_RED_YES}” row in the deal packet’s Key dates; the notice-of-sale question then comes back in Your next action, at the top of the deal packet.`);
    expect(removeRow(r, CA_COURT_RED_YES).t.key).toBe('ca-court-redemption');
    const n = seed({ id: 'ad', kind: 'court', stage: 'closed', plan: 'flip' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-02', true), row('Deed or certificate recorded', '2026-12-03', true), row(CA_COURT_RED_NO, '2026-12-03', true, 'The notice of sale')], '2026-12-05', numbers('ad', 12, { pick: 'caJudicialShort', checked: true }));
    expect(calc('ad')).toContain(`remove the “${CA_COURT_RED_NO}” row in the deal packet’s Key dates; the notice-of-sale question then comes back in Your next action, at the top of the deal packet.`);
    expect(removeRow(n, CA_COURT_RED_NO).t.key).toBe('ca-court-redemption');
  });
  it('a redeemed deal: nothing asks again, and the ending says why', () => {
    seed({ id: 'ae', kind: 'court', stage: 'closed', plan: 'rent' }, won([row(CA_COURT_RED_YES, '2026-12-03', true, 'The notice of sale'), row('Redemption money collected', '2026-12-04')]), '2026-12-05');
    expect(caAskBack('ae', CA_COURT_RED_YES, 'analyze')).toBe('the steps don’t ask the notice-of-sale question again while Key dates has the “Redemption money collected” row');
    expect(caCourtConflict({ id: 'ae', state: 'CA', kind: 'court' })).toBe('');
  });
});

describe('CL21-1: the Certificate and Owned stage lines are conditional while the notice-of-sale question is open', () => {
  const blank = (): Row[] => [row('Sale day', '2026-10-01', true), row('Payment deadline', '2026-10-01', true), row('Certificate of sale recorded'), row('Redemption period ends'), row(DEED_AFTER_WAIT)];
  it('Owned and Certificate of sale recorded, rent and flip; back to the certificate wording after “Yes”', () => {
    for (const plan of ['rent', 'flip'] as const) {
      const id = `h${plan}`;
      let r = seed({ id, kind: 'court', stage: 'owned', plan }, blank(), '2026-12-10', { [OWNED_KEY]: { [id]: { boughtOn: '2026-10-01', months: [] } } });
      // (calows14, CL22-2: shortened)
      expect(stageHint('owned', r.d)).toBe('Check the notice of sale first (the next step, below). If the sale is subject to redemption, remodeling or a sale before the redemption period ends puts that money at risk if someone redeems*.');
      expect(stageHint('closed', r.d)).toBe(stageHint('owned', r.d));
      expect(r.t.key).toBe('ca-court-redemption');
      r = press(r, YES);
      // (calows14, C22-F1; calows16, B15-e: on a rent plan the debt-paid question leads, so the rule, not the 1-year date)
      expect(stageHint('owned', r.d)).toBe(plan === 'rent' ? 'You hold a certificate of sale, not the deed: the redemption period runs 1 year after the sale, or 3 months if the sale paid off the judgment with interest and costs (the next step, below, asks which). Remodeling or a sale before the deed puts that money at risk if someone redeems.*' : 'You hold a certificate of sale, not the deed: the redemption period ends Oct 1, 2027. Remodeling or a sale before the deed puts that money at risk if someone redeems.*');
      expect(stageHint('closed', r.d)).toMatch(/^A certificate of sale first: /);
    }
  });
  it('Won keeps its own line; a sold deal and other states are unchanged', () => {
    const r = seed({ id: 'hw', kind: 'court', stage: 'contract', plan: 'rent' }, blank(), '2026-12-10');
    expect(stageHint('contract', r.d)).toBe('Paid. Next, check the notice of sale: it decides whether you get a deed of sale now, or a certificate of sale and a redemption period first.');
    const s = seed({ id: 'hs', kind: 'court', stage: 'owned', plan: 'flip' }, blank(), '2026-12-10', { [OWNED_KEY]: { hs: { boughtOn: '2026-10-01', months: [], sold: { on: '2026-12-01', price: 300000 } } } });
    expect(stageHint('owned', s.d)).not.toMatch(/^Check the notice of sale first/); // (calows14, T22-F3: a sold deal gets its own conditional line)
    expect(stageHint('owned', s.d)).toBe('You sold it on Dec 1, 2026: check the notice of sale now (the next step, below): if the sale was subject to redemption, someone may still redeem.'); // (calows15, CL23-1; calows16, CL24-5: the step below carries it)
    const nv = seed({ id: 'hn', kind: 'court', stage: 'owned', plan: 'rent', state: 'NV', county: 'Clark' }, blank(), '2026-12-10', { [OWNED_KEY]: { hn: { boughtOn: '2026-10-01', months: [] } } });
    expect(stageHint('owned', nv.d)).toMatch(/^You hold a certificate of sale, not the deed/);
  });
});

describe('T21-F3: the header bands end a few pixels later', () => {
  it('with Continue, the owl alone to 1324px and the small-laptop spacing to 1544px; without it, the spacing to 1364px', () => {
    expect(r9Css).toMatch(/@media \(min-width: 1151px\) and \(max-width: 1324px\) \{\s*\.site-header:has\(\.nav-cta\) \.logo > span \{ display: none; \}\s*\}/);
    expect(r9Css).toMatch(/@media \(min-width: 1151px\) and \(max-width: 1320px\) \{\s*\.site-header \.logo > span \{ display: none; \}\s*\}/);
    expect(r9Css).toMatch(/@media \(min-width: 1151px\) and \(max-width: 1364px\) \{\s*\.site-header \{ gap: 16px; \}/);
    expect(r9Css).toMatch(/@media \(min-width: 1151px\) and \(max-width: 1544px\) \{\s*\.site-header:has\(\.nav-cta\) \{ gap: 16px; \}/);
    expect(r9Css).not.toMatch(/max-width: (1359|1539)px/);
  });
});
