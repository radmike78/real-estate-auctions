import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_COURT_LOAN_IF, caCourtAsksNow, checkAdvice, dateGuide, EMPTY_PACKET, loadPacket, noDeedOf, noPriceAfter, rentWaitNote, savePacket, settledCtx, syncCaCourtNoneRows, undoCaCourtNoneConfirm, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask, stageTasks } from './dealStage';
import TaskActions from '../components/TaskActions';
import { BeforeYouCommit } from '../components/CalculatorPage';
import analyzePageSource from '../components/AnalyzePage.tsx?raw';
import { PLAYBOOKS } from './playbooks';

// (Vitest empties CSS imports, so the stylesheet is read from disk; node's types aren't in this project's tsconfig.)
const NODE_FS = 'node:fs';
const r9Css: string = ((await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (u: URL, e: string) => string }).readFileSync(new URL('../styles/r9-content.css', import.meta.url), 'utf8');

// California low-severity fixes, batch 6 (calows6): T13-F1, C13-F1 and CL13-1 to CL13-4.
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
const row = (what: string, when = '', resolved = false, who = ''): Row => ({ what, when, who, ...(resolved ? { resolved: true } : {}) });
const fresh = (state = 'CA') => {
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', state);
};
const read = (id: string, clock: string) => {
  const now = new Date(clock);
  const d = loadDeals().find((x) => x.id === id)!;
  const p = loadPacket(`analyzed:${d.id}`);
  return { d, p, now, clock, t: dealNextTask(d, p, now), rows: p.dates.map((x) => x.what) };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  fresh(deal.state ?? 'CA');
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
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
const numbers = (id: string, months: number, opts: { pick?: string; checked?: boolean } = {}) => ({
  [CALC(id)]: { ...BID, redemptionMonths: months, redemptionRatePct: months ? 10 : 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: opts.checked ? 1 : 0 },
  [`${CALC(id)}.typed.v1`]: ['exitValue', 'repairs', ...(opts.pick ? [`rulePick_CA_court_${opts.pick}`] : [])],
});
const confirm = (id: string, on: boolean) => {
  localStorage.setItem(CALC(id), JSON.stringify({ ...JSON.parse(localStorage.getItem(CALC(id))!), redemptionChecked: on ? 1 : 0 }));
  return syncCaCourtNoneRows({ id, state: 'CA', kind: 'court' });
};
const courtWon = (cert: Row = row('Certificate of sale recorded')): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), cert, row('Redemption period ends'), row(DEED_AFTER_WAIT)];
const DAY = '2026-12-05T19:00:00Z';
const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
const RED = 'Redemption period ends';
const box = (kind: string, plan = 'flip', st = 'CA', dealId?: string) => { if (!dealId) fresh(st); return renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state: st as never, saleKind: kind, dealId })); };


const guideRed = (id: string) => dateGuide(loadDeals().find((x) => x.id === id)!).find((g) => g.what === RED)!.when;
const FS_NONE = 'pick “No redemption” in Fix and sell';
const FS_PAID = 'pick “debt paid” in Fix and sell';
// (calows7, C15-F1 and CL15-3: the certificate of sale states the period; the packet's follow-up is named, not "answer it in the deal packet".)
const TYPE_IT_OPEN = 'and your certificate of sale states which (CCP 729.040). If the notice doesn’t say so'; // (calows8, CL16-3: under “Only if”)
const TYPE_IT = 'Your certificate of sale states which redemption period applies (CCP 729.040): if it says 3 months, answer “The sale paid the debt” when the deal packet asks, in Your next action.';

describe('T13-F1: a rent or commercial plan isn’t pointed to Fix and sell', () => {
  it('rent wait note: the packet question, said for when it asks; flip keeps the Fix and sell pointer', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      seed({ id: 'r1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('r1', 12));
      const n = rentWaitNote('CA', 'court', 'r1')!;
      expect(n).not.toContain('Fix and sell');
      expect(n).toContain('(CCP 701.660): answer the notice-of-sale question in the deal packet.');
      expect(caCourtAsksNow('r1')).toBe(true);
      seed({ id: 'r2', kind: 'court', stage: 'researching', plan }, [], '2026-12-05', numbers('r2', 12));
      expect(caCourtAsksNow('r2')).toBe(false);
      expect(rentWaitNote('CA', 'court', 'r2')).toContain('the deal packet asks about the notice of sale once you’ve won and paid.'); // (calows8, CL16-4)
    }
    seed({ id: 'r3', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('r3', 12));
    expect(rentWaitNote('CA', 'court', 'r3')).toContain(': answer in the deal packet, or pick “No redemption” in Fix and sell and confirm it there with “I’ve checked the records”.');
    // (Nevada: the same note as before.)
    seed({ id: 'r4', kind: 'court', stage: 'contract', plan: 'rent', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05', numbers('r4', 12));
    expect(rentWaitNote('NV', 'court', 'r4')).toMatch(/^After a Nevada sheriff’s sale/);
  });
  // (cafix14, T14-F1: a typed date alone isn't accepted as the 3-month end, so the row now points to the packet's
  //  follow-up question on whether the sale paid the debt, instead of to typing the date.)
  it('the “Redemption period ends” guide row: the packet’s question on the debt; flip keeps “debt paid”', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      seed({ id: 'g1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('g1', 12));
      const w = guideRed('g1');
      expect(w).toContain(TYPE_IT_OPEN);
      expect(w).not.toContain(FS_PAID);
      expect(w).not.toContain(FS_NONE);
      expect(w).toContain('and the plain deed steps follow. Answer the question in Your next action; if the sale is subject to redemption, the deal packet then asks whether the sale paid the debt.'); // (calows7, CL15-3; calows8, CL16-3)
      // (Answered "Yes": still no pointer to Fix and sell.)
      press(read('g1', DAY), YES);
      expect(guideRed('g1')).toBe(`1 year after the sale, or 3 months if the sale’s proceeds covered the debt with interest and costs (CCP 729.030). ${TYPE_IT}`);
    }
    seed({ id: 'g2', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('g2', 12));
    expect(guideRed('g2')).toContain(`your certificate of sale states which (CCP 729.040); if it says 3 months, ${FS_PAID}.`); // (calows7, C15-F1; calows8, CL16-3)
    expect(guideRed('g2')).toContain(`Answer the question in Your next action, or ${FS_NONE} and confirm it there with “I’ve checked the records”.`); // (calows8, CL16-3)
    // ("Debt paid" already picked there: still said as what the reader did.)
    seed({ id: 'g3', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('g3', 3, { pick: 'caJudicialPaid' }));
    expect(guideRed('g3')).toContain('3 months after the sale (you picked “debt paid” in Fix and sell)');
  });
  it('the packet’s unconfirmed line names what the reader did, on a rent or commercial plan', () => {
    seed({ id: 'p1', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('p1', 0, { pick: 'none' }));
    const t = stageTasks(read('p1', DAY).d, 'contract', read('p1', DAY).p, new Date(DAY)).find((x) => x.key === 'ca-court-redemption')!;
    expect(t.produces).toContain('You picked “No redemption” earlier, in Fix and sell, without confirming it, so until you answer here, these steps allow for a redemption period');
    expect(t.produces).not.toContain('Your Fix and sell numbers');
    seed({ id: 'p2', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('p2', 0, { pick: 'none' }));
    const f = stageTasks(read('p2', DAY).d, 'contract', read('p2', DAY).p, new Date(DAY)).find((x) => x.key === 'ca-court-redemption')!;
    expect(f.produces).toContain('Your Fix and sell numbers use “No redemption”, which you haven’t confirmed');
  });
});

describe('C13-F1 and CL13-1: the certificate cites CCP 729.040, and each outcome goes with its answer', () => {
  it('the loan hint', () => {
    expect(CA_COURT_LOAN_IF).toMatch(/^If the notice of sale says the sale is subject to redemption \(CCP 729\.010\), you get a certificate of sale first/);
    expect(CA_COURT_LOAN_IF).toContain('(CCP 729.040, 729.080); if it doesn’t, the levying officer gives you a deed of sale once you’ve paid (CCP 701.660).');
    expect(CA_COURT_LOAN_IF).toContain('Lenders usually won’t lend until you have the deed*, so any loan is a refinance after that.');
    expect(CA_COURT_LOAN_IF).not.toContain('once you pay');
  });
  it('Before you commit: the open question and the “Yes” answer', () => {
    seed({ id: 'c1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('c1', 12));
    expect(box('court', 'flip', 'CA', 'c1')).toContain('or 3 months if the sale paid the debt with interest and costs (CCP 729.030), and you get a certificate of sale first (CCP 729.040); if it doesn’t, the levying officer gives you a deed of sale once you’ve paid (CCP 701.660).'); // (calows7, CL15-5: won and paid)
    press(read('c1', DAY), YES);
    expect(box('court', 'flip', 'CA', 'c1')).toContain('(CCP 729.010, 729.030). You get a certificate of sale first (CCP 729.040). If that’s wrong');
  });
});

describe('CL13-2: “What’s next” is conditional while the notice-of-sale question is open', () => {
  it('follows the answer; Nevada and IRS keep the plain line', () => {
    seed({ id: 'w1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('w1', 12));
    const d = read('w1', DAY).d;
    expect(noDeedOf(d)).toBe('if');
    expect(checkAdvice('them', noDeedOf(d))).toContain('Until any redemption period ends (the notice of sale says whether there is one) and the deed is yours, ask your attorney');
    expect(settledCtx(d).noDeed).toBe('if');
    expect(noPriceAfter('paid', settledCtx(d))).toContain('Until any redemption period ends (the notice of sale says whether there is one)');
    expect(analyzePageSource).toContain("checkAdvice('them', noDeedOf(sd))");
    press(read('w1', DAY), YES);
    expect(noDeedOf(read('w1', DAY).d)).toBe(true);
    expect(checkAdvice('them', true)).toContain('Until the redemption period ends and the deed is yours');
    press(seed({ id: 'w2', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('w2', 12)), NO);
    expect(noDeedOf(read('w2', DAY).d)).toBe(false);
    seed({ id: 'w3', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05', numbers('w3', 12));
    expect(noDeedOf(read('w3', DAY).d)).toBe(true);
    seed({ id: 'w4', kind: 'irs', stage: 'contract' }, courtWon(), '2026-12-05');
    expect(noDeedOf(read('w4', DAY).d)).toBe(true);
    expect(checkAdvice('them')).toBe(checkAdvice('them', false));
  });
});

describe('CL13-3: the undo line says when the packet asks, and uses “If that’s wrong”', () => {
  const UNDO = 'If that’s wrong, <button type="button" class="linkish">undo the confirmation</button>; ';
  it('before a win, won but unpaid, and won and paid', () => {
    seed({ id: 'u1', kind: 'court', stage: 'researching', plan: 'rent' }, [], '2026-12-05', numbers('u1', 0, { pick: 'none', checked: true }));
    expect(box('court', 'rent', 'CA', 'u1')).toContain(`${UNDO}it’s then on this list as a question to check before you bid, and the deal packet asks what the notice of sale says once you’ve won and paid.`);
    seed({ id: 'u2', kind: 'court', stage: 'contract', plan: 'commercial' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-08')], '2026-12-05', numbers('u2', 0, { pick: 'none', checked: true }));
    expect(box('court', 'commercial', 'CA', 'u2')).toContain(`${UNDO}it’s then on this list as a question, and the deal packet asks what the notice of sale says once you’ve paid.`);
    seed({ id: 'u3', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('u3', 0, { pick: 'none' }));
    confirm('u3', true);
    expect(box('court', 'rent', 'CA', 'u3')).toContain(`${UNDO}the deal packet then asks what the notice of sale says.`);
    expect(box('court', 'rent', 'CA', 'u3')).not.toContain('If that changes');
    // (What it says is true: after the press, a paid win's packet asks.)
    expect(undoCaCourtNoneConfirm('u3')).toBe(true);
    const r = read('u3', DAY);
    expect(stageTasks(r.d, 'contract', r.p, r.now).some((t) => t.key === 'ca-court-redemption')).toBe(true);
    seed({ id: 'u4', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('u4', 0, { pick: 'none', checked: true }));
    expect(box('court', 'flip', 'CA', 'u4')).toContain('If that’s wrong, press “Undo”, under the redemption rule above.');
  });
});

describe('CL13-4: the wide steps on the three-column band (CA only)', () => {
  it('a 6-column grid from 861 to 1300px, only for a list with a wide step; no max-width', () => {
    const m = r9Css.match(/@media \(min-width: 861px\) and \(max-width: 1300px\) \{\s*\.steps-rich\.steps-rich:has\(> li\.step-wide\)[^@]*\}/);
    expect(m).not.toBeNull();
    const block = m![0];
    expect(block).toContain('.steps-rich.steps-rich:has(> li.step-wide) { grid-template-columns: repeat(6, minmax(0, 1fr)); }');
    expect(block).toContain('.steps-rich.steps-rich:has(> li.step-wide) > li { grid-column: span 2; }');
    expect(block).toContain('.steps-rich.steps-rich:has(> li.step-wide) > li.step-wide ~ li:not(.step-wide) { grid-column: span 3; }');
    expect(block).not.toMatch(/max-width:\s*\d+px\s*;/);
    // (Every rule in it is scoped to a list with a wide step.)
    for (const sel of block.split('{').slice(1, -1).map((x) => x.split('}').pop()!.trim()).filter(Boolean)) expect(sel).toContain(':has(> li.step-wide)');
    // (Only California's trustee-sale guide has wide steps: 7 and 8 of 10, so the rows fill: 2+2+2 | 2+2+2 | 3+3 | 3+3.)
    const wide = PLAYBOOKS.filter((g) => g.steps.some((s) => (s as { wide?: boolean }).wide));
    expect(wide.map((g) => g.key)).toEqual(['caforeclosure']);
    const st = wide[0].steps as { wide?: boolean }[];
    const spans = st.map((s, i) => (s.wide || st.slice(0, i).some((x) => x.wide) ? 3 : 2));
    expect(spans).toEqual([2, 2, 2, 2, 2, 2, 3, 3, 3, 3]);
  });
});
