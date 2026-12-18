import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_COURT_LOAN_IF, CA_COURT_RED_YES, caCourtKeptRowNote, caCourtUnconfirmed, caRedemption, EMPTY_PACKET, loadPacket, savePacket, syncCaCourtNoneRows, undoCaCourtNoneConfirm, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask, stageTasks } from './dealStage';
import { PLAYBOOKS, playbookByKey } from './playbooks';
import TaskActions from '../components/TaskActions';
import { BeforeYouCommit } from '../components/CalculatorPage';
import calculatorPageSource from '../components/CalculatorPage.tsx?raw';
import bidCalculatorSource from '../components/BidCalculator.tsx?raw';
import holdCalculatorsSource from '../components/HoldCalculators.tsx?raw';
import playbookPageSource from '../components/PlaybookPage.tsx?raw';

// (Vitest empties CSS imports, so the stylesheet is read from disk; node's types aren't in this project's tsconfig.)
const NODE_FS = 'node:fs';
const r9Css: string = ((await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (u: URL, e: string) => string }).readFileSync(new URL('../styles/r9-content.css', import.meta.url), 'utf8');

// California low-severity fixes, batch 5 (calows5): T12-F1, C12-F1 and CL12-1 to CL12-5.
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

describe('T12-F1: a confirmed “No redemption” on a rent or commercial plan can be undone where the reader is', () => {
  it('rent and commercial show an Undo of their own; flip still points to the Undo above it', () => {
    seed({ id: 't1', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('t1', 0, { pick: 'none' }));
    confirm('t1', true);
    for (const plan of ['rent', 'commercial']) {
      const t = box('court', plan, 'CA', 't1');
      expect(t).toContain('If that’s wrong, <button type="button" class="linkish">undo the confirmation</button>; the deal packet then asks what the notice of sale says.');
      expect(t).not.toContain('in Fix and sell.');
    }
    expect(box('court', 'flip', 'CA', 't1')).toContain('If that’s wrong, press “Undo”, under the redemption rule above.'); // (calows6, CL13-3)
    expect(calculatorPageSource).toContain('undoCaCourtNoneConfirm(dealId)');
  });
  it('the Undo takes back only the confirmation, restores the rows and reopens the notice-of-sale question', () => {
    seed({ id: 't2', kind: 'court', stage: 'contract', plan: 'rent' }, [...courtWon().slice(0, 3), row(RED, '', false, 'me'), row(DEED_AFTER_WAIT)], '2026-12-05', numbers('t2', 0, { pick: 'none' }));
    confirm('t2', true);
    expect(read('t2', DAY).rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', RED]);
    expect(caRedemption({ state: 'CA', kind: 'court', id: 't2' })).toBe(false);
    expect(undoCaCourtNoneConfirm('t2')).toBe(true);
    const saved = JSON.parse(localStorage.getItem(CALC('t2'))!);
    expect(saved.redemptionChecked).toBe(0);
    expect(saved.redemptionMonths).toBe(0);
    expect(saved.exitValue).toBe(340000);
    expect(JSON.parse(localStorage.getItem(`${CALC('t2')}.typed.v1`)!)).toContain('rulePick_CA_court_none');
    const r = read('t2', DAY);
    expect(r.rows).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded', RED, DEED_AFTER_WAIT]);
    expect(r.p.dates.find((x) => x.what === RED)!.who).toBe('me');
    expect(caCourtUnconfirmed(r.d)).toBe(true);
    expect(stageTasks(r.d, 'contract', r.p, r.now).some((t) => t.key === 'ca-court-redemption')).toBe(true);
    expect(box('court', 'rent', 'CA', 't2')).toContain('<strong>Whether the notice of sale says the sale is subject to redemption</strong>');
    // (A second press, or one on a deal not confirmed that way: nothing.)
    expect(undoCaCourtNoneConfirm('t2')).toBe(false);
  });
  it('no Undo for a packet answer, Nevada, or a deal never confirmed', () => {
    press(seed({ id: 't3', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('t3', 12)), NO);
    expect(undoCaCourtNoneConfirm('t3')).toBe(false);
    expect(box('court', 'rent', 'CA', 't3')).not.toContain('undo the confirmation');
    seed({ id: 't4', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05', numbers('t4', 0, { pick: 'none', checked: true }));
    expect(undoCaCourtNoneConfirm('t4')).toBe(false);
    expect(JSON.parse(localStorage.getItem(CALC('t4'))!).redemptionChecked).toBe(1);
    expect(box('court', 'rent', 'NV', 't4')).not.toContain('undo the confirmation');
    seed({ id: 't5', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('t5', 12));
    expect(undoCaCourtNoneConfirm('t5')).toBe(false);
    expect(undoCaCourtNoneConfirm(undefined)).toBe(false);
  });
});

describe('CL12-5: the packet “Yes” line says how to change it', () => {
  it('names the answer row exactly as the packet shows it', () => {
    press(seed({ id: 'y1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('y1', 12)), YES);
    expect(read('y1', DAY).rows).toContain(CA_COURT_RED_YES);
    const t = box('court', 'flip', 'CA', 'y1').replace(/<\/?(a|span)\b[^>]*>/g, ''); // (calows14, CL22-3: compared without the links)
    expect(t).toContain('You get a certificate of sale first (CCP 729.040). If that’s wrong, remove the “Notice of sale: sold subject to redemption” row in the deal packet’s Key dates; the notice-of-sale question then comes back in Your next action, at the top of the deal packet.</li>'); // (calows13, T21-F2)
    expect(box('court', 'rent', 'CA', 'y1')).toContain('remove the “Notice of sale: sold subject to redemption” row');
  });
});

describe('C12-F1: the 2026 step is titled from the investor’s side', () => {
  it('the step and the Key facts pointer use the new title', () => {
    const g = playbookByKey('caforeclosure')!;
    const title = 'Sales held through December 31, 2026: the live-in buyer exception';
    expect(g.steps.map((s) => s.title)).toContain(title);
    expect(g.glance.find((x) => x.label === '1 to 4 units: sales through December 31, 2026')!.value).toContain(`see “${title}” in Step by step.`);
    expect(JSON.stringify(g)).not.toContain('buyers who will live there');
  });
});

describe('CL12-1: the long California trustee-sale steps take two columns on a wide screen', () => {
  it('only caforeclosure’s two long steps are wide, and they fill whole rows of a 4-card grid', () => {
    const wide = PLAYBOOKS.flatMap((p) => p.steps.map((s, i) => (s.wide ? `${p.key}:${i + 1}` : ''))).filter(Boolean);
    expect(wide).toEqual(['caforeclosure:7', 'caforeclosure:8']);
    const g = playbookByKey('caforeclosure')!;
    // (12 columns: a card spans 3, a wide card 6; every row adds up to 12, with no empty slot.)
    let col = 0;
    for (const s of g.steps) { col += s.wide ? 6 : 3; if (col > 12) throw new Error('a card would wrap mid-row'); if (col === 12) col = 0; }
    expect(col).toBe(0);
    expect(playbookPageSource).toContain("className={s.wide ? 'step-wide' : undefined}");
    expect(r9Css).toContain('.steps-rich.steps-rich:has(> li.step-wide) { grid-template-columns: repeat(12, minmax(0, 1fr)); }');
    expect(r9Css).toMatch(/@media \(min-width: 1301px\) \{\s*\.steps-rich\.steps-rich:has\(> li\.step-wide\)/);
    expect(r9Css).not.toMatch(/max-width:\s*\d+px\s*;[^}]*step-wide/);
  });
});

describe('CL12-2 and CL12-3: the kept-row note', () => {
  it('a dated deed row points to the deed of sale’s recording row', () => {
    const rows = [...courtWon().slice(0, 3), row(RED), row(DEED_AFTER_WAIT, '2026-12-04')];
    const n = press(seed({ id: 'k1', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('k1', 12)), NO);
    expect(n.rows).toContain('Deed or certificate recorded');
    expect(caCourtKeptRowNote(n.d, n.p.dates.find((x) => x.what === DEED_AFTER_WAIT)!)).toBe('There’s no redemption period on this sale, so you get a deed of sale once you pay (CCP 701.660); its recording is tracked in the “Deed or certificate recorded” row. This row is kept because you entered a date for it: move the date to the “Deed or certificate recorded” row and remove this one, or mark this row handled once the deed of sale is recorded.');
  });
  it('the deed row’s other reasons, and with no recording row to point to', () => {
    const rows = [...courtWon().slice(0, 3), row(RED), row(DEED_AFTER_WAIT, '', false, 'my attorney')];
    const n = press(seed({ id: 'k2', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('k2', 12)), NO);
    const deed = n.p.dates.find((x) => x.what === DEED_AFTER_WAIT)!;
    expect(caCourtKeptRowNote(n.d, deed)).toBe('There’s no redemption period on this sale, so you get a deed of sale once you pay (CCP 701.660); its recording is tracked in the “Deed or certificate recorded” row. This row is kept because you filled in who handles it (“my attorney”); remove it if you no longer need it.');
    expect(caCourtKeptRowNote(n.d, { ...deed, when: '2026-12-04', resolved: true })).toContain('This row is kept because you marked it handled; remove it if you no longer need it.');
    // (No “Deed or certificate recorded” row: no pointer to it.)
    const bare = [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row(DEED_AFTER_WAIT, '2026-12-04')];
    const b = press(seed({ id: 'k3', kind: 'court', stage: 'contract' }, bare, '2026-12-05', numbers('k3', 12)), NO);
    const note = caCourtKeptRowNote(b.d, b.p.dates.find((x) => x.what === DEED_AFTER_WAIT)!);
    expect(note).toBe('There’s no redemption period on this sale, so you get a deed of sale once you pay (CCP 701.660). This row is kept because you entered a date for it: mark it handled once the deed of sale is recorded, or remove it if you no longer need it.');
  });
  it('“Redemption period ends”: “you filled in who handles it”, on both no-redemption paths; other reasons unchanged', () => {
    const rows = [...courtWon().slice(0, 3), row(RED, '', false, ' me '), row(DEED_AFTER_WAIT)];
    const n = press(seed({ id: 'k4', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('k4', 12)), NO);
    const red = n.p.dates.find((x) => x.what === RED)!;
    expect(caCourtKeptRowNote(n.d, red)).toBe('There’s no redemption period on this sale, so this row no longer applies to it. It’s kept because you filled in who handles it (“me”); remove it if you no longer need it.');
    expect(caCourtKeptRowNote(n.d, { ...red, who: '', when: '2027-12-01' })).toBe('There’s no redemption period on this sale, so this row no longer applies to it. It’s kept because you entered a date for it; remove it if you no longer need it.');
    expect(caCourtKeptRowNote(n.d, { ...red, who: '', resolved: true })).toContain('It’s kept because you marked it handled;');
    seed({ id: 'k5', kind: 'court', stage: 'contract' }, [...courtWon().slice(0, 3), row(RED, '', false, 'Sheriff'), row(DEED_AFTER_WAIT)], '2026-12-05', numbers('k5', 0, { pick: 'none' }));
    confirm('k5', true);
    const c = read('k5', DAY);
    expect(caCourtKeptRowNote(c.d, c.p.dates.find((x) => x.what === RED)!)).toContain('It’s kept because you filled in who handles it (“Sheriff”)');
  });
  it('no note while open, after “Yes”, on CA HOA or in Nevada', () => {
    const rows = [...courtWon().slice(0, 3), row(RED, '', false, 'me'), row(DEED_AFTER_WAIT, '2027-01-04')];
    const open = seed({ id: 'k6', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('k6', 12));
    const deed = open.p.dates.find((x) => x.what === DEED_AFTER_WAIT)!;
    expect(caCourtKeptRowNote(open.d, deed)).toBe('');
    expect(caCourtKeptRowNote({ id: 'k6', state: 'CA', kind: 'hoa' }, deed)).toBe('');
    expect(caCourtKeptRowNote({ id: 'k6', state: 'NV', kind: 'court' }, deed)).toBe('');
    const y = press(open, YES);
    expect(caCourtKeptRowNote(y.d, y.p.dates.find((x) => x.what === DEED_AFTER_WAIT)!)).toBe('');
  });
});

describe('CL12-4: the loan hint follows the notice-of-sale question', () => {
  it('while the question is open, the hint names both outcomes; once settled, it follows the answer', () => {
    expect(CA_COURT_LOAN_IF).toBe('If the notice of sale says the sale is subject to redemption (CCP 729.010), you get a certificate of sale first and the deed of sale only after the redemption period, if no one redeems (CCP 729.040, 729.080); if it doesn’t, the levying officer gives you a deed of sale once you’ve paid (CCP 701.660). Lenders usually won’t lend until you have the deed*, so any loan is a refinance after that. Ask yours about its waiting period.');
    expect(bidCalculatorSource).toContain("ownDeal && beforeDeed(ownDeal) ? caCourtUnconfirmed(ownDeal) ? CA_COURT_LOAN_IF : 'You’ve won a certificate of sale, not the deed.");
    expect(holdCalculatorsSource).toContain("sealed === 'cert' ? certIf ? CA_COURT_LOAN_IF : 'You’ve won a certificate of sale, not the deed.");
    expect(holdCalculatorsSource.match(/caCourtUnconfirmed\(od\)/g)!.length).toBe(2);
    const open = seed({ id: 'l1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('l1', 12));
    expect(caCourtUnconfirmed(open.d)).toBe(true);
    const y = press(open, YES);
    expect(caCourtUnconfirmed(y.d)).toBe(false);
    expect(caRedemption(y.d)).toBe(true);
    const n = press(seed({ id: 'l2', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('l2', 12)), NO);
    expect(caCourtUnconfirmed(n.d)).toBe(false);
    expect(caRedemption(n.d)).toBe(false);
    // (Nevada court and CA HOA always get a certificate: never the conditional line.)
    expect(caCourtUnconfirmed({ state: 'NV', kind: 'court', id: 'l1' })).toBe(false);
    expect(caCourtUnconfirmed({ state: 'CA', kind: 'hoa', id: 'l1' })).toBe(false);
  });
});
