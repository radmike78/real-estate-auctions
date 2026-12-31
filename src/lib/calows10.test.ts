import { type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { fileWords, CA_COURT_PAID_NO, CA_COURT_PAID_YES, CA_COURT_RED_NO, CA_COURT_RED_YES, caCourtConflict, dealPacketText, EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask } from './dealStage';
import TaskActions from '../components/TaskActions';
import { sourceById } from '../content/sources';
import { afterClosing } from './lessons/after-closing';

// calows10: LOW batch 10 (round CA-18). T18-F1/T18-F2 (the header logo word and link spacing bands), CL18-1 (the
// rent/commercial conflict line says where the row to remove is, with its own download wording) and C18-F1 (the
// Form 593 link is FTB's year-neutral real estate withholding page).
// (Vitest empties CSS imports, so the stylesheets are read from disk; node's types aren't in this project's tsconfig.)
const NODE_FS = 'node:fs';
const fsMod = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (u: URL, e: string) => string };
const r9Css = fsMod.readFileSync(new URL('../styles/r9-content.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const mainCss = fsMod.readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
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
// (What the page's Remove button on a row does: the row goes from the packet.)
const removeRow = (r: ReturnType<typeof seed>, what: string) => {
  const p = loadPacket(`analyzed:${r.d.id}`);
  expect(p.dates.filter((x) => x.what === what)).toHaveLength(1);
  savePacket(`analyzed:${r.d.id}`, { ...p, dates: p.dates.filter((x) => x.what !== what) });
  return read(r.d.id, r.clock);
};
const BID = { minimumBid: 240000, exitValue: 340000, repairs: 35000, holdingMonths: 6, monthlyCarry: 1200, sellingCostPct: 8, targetProfitPct: 15, contingencyPct: 15, titleLegal: 2500, transferTaxPer500: 0.55 };
const CALC = (id: string) => `fsf.bid.analyzed-${id}.v1`;
const numbers = (id: string, months: number, opts: { pick?: string } = {}) => ({
  [CALC(id)]: { ...BID, redemptionMonths: months, redemptionRatePct: months ? 10 : 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: 0 },
  [`${CALC(id)}.typed.v1`]: ['exitValue', 'repairs', ...(opts.pick ? [`rulePick_CA_court_${opts.pick}`] : [])],
});
const courtWon = (): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded'), row('Redemption period ends'), row(DEED_AFTER_WAIT)];
const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
const PAID = 'The sale paid the debt: mark it (3 months)';
const UNPAID = 'It didn’t, or I’m not sure: use 1 year';
const NUMS = { rent: 'your Keep and rent numbers', commercial: 'your commercial numbers' } as const;
// (calows11: the line names the question that comes back.)
const Q = (what: string) => (what === CA_COURT_PAID_YES || what === CA_COURT_PAID_NO ? 'question on whether the sale paid the debt' : 'notice-of-sale question');
const PAGE = (plan: 'rent' | 'commercial', what: string) => `These dates and steps follow your answer here, and ${NUMS[plan]} don’t use that pick, so you can leave it. If your answer is wrong, use Remove on the “${what}” row in the list above; the ${Q(what)} then comes back in Your next action, at the top of this page.`;
const FILE = (plan: 'rent' | 'commercial', what: string) => `These dates and steps follow your answer in the deal packet, and ${NUMS[plan]} don’t use that pick, so you can leave it. If your answer is wrong, remove the “${what}” row in the deal packet’s Key dates; the ${Q(what)} then comes back in Your next action.`;
const datesLines = (r: ReturnType<typeof seed>) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;

describe('CL18-1: the rent/commercial conflict line says where the row is, and the download has its own wording', () => {
  it('all four answers × rent and commercial: the page line, the download line, and the question coming back once the row is removed', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      const cases: { id: string; months: number; pick: string; presses: string[]; what: string; asks: string[] }[] = [
        { id: 'b1', months: 0, pick: 'none', presses: [YES], what: CA_COURT_RED_YES, asks: [YES, NO] },
        { id: 'b2', months: 3, pick: 'caJudicialPaid', presses: [NO], what: CA_COURT_RED_NO, asks: [YES, NO] },
        { id: 'b3', months: 3, pick: 'caJudicialPaid', presses: [YES, UNPAID], what: CA_COURT_PAID_NO, asks: [PAID, UNPAID] },
        { id: 'b4', months: 12, pick: 'caJudicialShort', presses: [YES, PAID], what: CA_COURT_PAID_YES, asks: [PAID, UNPAID] },
      ];
      for (const c of cases) {
        let r = seed({ id: c.id, kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers(c.id, c.months, { pick: c.pick }));
        for (const b of c.presses) r = press(r, b);
        const page = caCourtConflict(r.d);
        const file = caCourtConflict(r.d, 'file');
        expect(page.startsWith('Your answer here and your earlier Fix and sell pick disagree: ')).toBe(true);
        expect(page.endsWith(PAGE(plan, c.what))).toBe(true);
        expect(file.startsWith('Your answer in the deal packet and your earlier Fix and sell pick disagree: ')).toBe(true);
        expect(file.endsWith(FILE(plan, c.what))).toBe(true);
        // (The same facts, only the pointers differ.)
        expect(file.replace(FILE(plan, c.what), '').replace('Your answer in the deal packet', 'Your answer here')).toBe(page.replace(PAGE(plan, c.what), ''));
        expect(file).not.toMatch(/\bhere\b|Remove|list above/);
        // (The page shows its own wording in Key dates; the download shows the file's, and never the page's.)
        expect(datesLines(r)).toContain(page);
        const dl = dealPacketText(r.d, r.p, r.now);
        expect(dl).toContain(fileWords(file)); // (X1l, T11-2: the download's own pointer, NEXT ACTION above)
        expect(dl).not.toContain(page);
        // (The row the line names is in the list of rows above it, with its Remove button on the page.)
        expect(r.p.dates.some((x) => x.what === c.what)).toBe(true);
        // (Removing it: the line goes, and Your next action asks the question again.)
        r = removeRow(r, c.what);
        expect(caCourtConflict(r.d)).toBe('');
        const asked = buttonsOf(r).map((x) => x.props.children);
        for (const a of c.asks) expect(asked).toContain(a);
      }
    }
  });
  it('flip keeps one line for the page and the download; other states have none', () => {
    const f = press(seed({ id: 'b5', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('b5', 0, { pick: 'none' })), YES);
    // (calows11, T19-F2: the download names the row and the packet's part; the page keeps its wording.)
    // (calows12, T20-F1: the page names the row and what follows too.)
    expect(caCourtConflict(f.d)).toMatch(/^Fix and sell disagrees with your answer: .* or, if the answer is wrong, use Remove on the “Notice of sale: sold subject to redemption” row in the list above; the notice-of-sale question then comes back in Your next action, at the top of this page\.$/);
    expect(caCourtConflict(f.d, 'file')).toBe(caCourtConflict(f.d).replace(`use Remove on the “${CA_COURT_RED_YES}” row in the list above`, `remove the “${CA_COURT_RED_YES}” row in the deal packet’s Key dates`).replace(', at the top of this page', ''));
    expect(dealPacketText(f.d, f.p, f.now)).toContain(fileWords(caCourtConflict(f.d, 'file'))); // (X1l, T11-2: the download's own pointer, NEXT ACTION above)
    for (const st of ['NV', 'AZ', 'UT', 'TX'] as const) {
      const o = seed({ id: `b6${st.toLowerCase()}`, kind: 'court', stage: 'contract', plan: 'rent', state: st, county: 'Clark' }, courtWon(), '2026-12-05', numbers(`b6${st.toLowerCase()}`, 12));
      expect(caCourtConflict(o.d)).toBe('');
      expect(caCourtConflict(o.d, 'file')).toBe('');
    }
  });
});

describe('T18-F1, T18-F2 and the 1280 edge: the header bands', () => {
  it('shows just the owl up to 1150px on every page (was 1010px)', () => {
    expect(mainCss).toContain('@media (min-width: 901px) and (max-width: 1150px) { .site-header .logo > span { display: none; } }');
    expect(mainCss).not.toContain('(min-width: 901px) and (max-width: 1010px) { .site-header .logo > span');
  });
  it('with Continue: the owl alone up to 1320px and the small-laptop link spacing up to 1539px', () => {
    expect(r9Css).toMatch(/@media \(min-width: 1151px\) and \(max-width: 1324px\) \{\s*\.site-header:has\(\.nav-cta\) \.logo > span \{ display: none; \}\s*\}/);
    const band = r9Css.match(/@media \(min-width: 1151px\) and \(max-width: 1544px\) \{([^@]*?)\n\}/)?.[1] ?? '';
    expect(band).toContain('.site-header:has(.nav-cta) { gap: 16px; }');
    for (const rule of band.split('}').map((s) => s.trim()).filter(Boolean)) expect(rule.startsWith('.site-header:has(.nav-cta)')).toBe(true);
    expect(band).not.toMatch(/font-size|max-width/);
    expect(r9Css).not.toMatch(/max-width: 1279px|max-width: 1439px/);
  });
});

describe('C18-F1: the Form 593 link is FTB’s year-neutral real estate withholding page', () => {
  const URL_593 = 'https://www.ftb.ca.gov/pay/withholding/real-estate-withholding.html';
  it('in the sources list and the after-closing lesson, with no year in the title', () => {
    const s = sourceById('learn-b2-ftb-593i')!;
    expect(s.url).toBe(URL_593);
    expect(s.title).toBe('California FTB: real estate withholding and Form 593');
    expect(s.title).not.toMatch(/20\d\d/);
    expect(s.checked).toBe('2026-12-17');
    const link = afterClosing.sources.find((x) => x.url === URL_593)!;
    expect(link.label).toBe('California FTB: real estate withholding and Form 593');
    // (Still shown only for California: the label names the state.)
    expect(link.label).toContain('California');
    expect(JSON.stringify(afterClosing)).not.toContain('2025-593');
    // (The lesson's facts are unchanged: 3⅓% on sales over $100,000.)
    expect(JSON.stringify(afterClosing)).toContain('3⅓% of the sales price for the state when the price is over $100,000');
  });
});
