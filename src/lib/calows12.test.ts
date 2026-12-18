import { type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_COURT_PAID_NO, CA_COURT_RED_NO, CA_COURT_RED_YES, caCourtConflict, caRedemption, dealPacketText, EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask } from './dealStage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows12: LOW batch 12 (round CA-20). CL20-1 (with Continue, the compact header and the area button's code/short rules
// run to 1150px, and a county's " Co." form shows whenever " County" would cut the name, so the label never shows fewer
// letters as the window widens), T20-F2 (without Continue at 901–930px, the state's two letters instead of a 2–4 letter
// stub), T20-F1 (the Fix and sell conflict line on the page names the row and what follows), T20-F3 (at Owned before the
// deed, Your next action asks the open court question first, as at the certificate stage, so "comes back in Your next
// action" holds; the line checks it with the row read as removed) and CL20-2 (every ending says what follows).
// (Vitest empties CSS imports, so the stylesheets are read from disk; node's types aren't in this project's tsconfig.)
const NODE_FS = 'node:fs';
const fsMod = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (u: URL, e: string) => string };
const r9Css = fsMod.readFileSync(new URL('../styles/r9-content.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const areaSrc = fsMod.readFileSync(new URL('../components/AreaPicker.tsx', import.meta.url), 'utf8');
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
const numbers = (id: string, months: number, opts: { pick?: string; checked?: boolean } = {}) => ({
  [CALC(id)]: { ...BID, redemptionMonths: months, redemptionRatePct: months ? 10 : 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: opts.checked ? 1 : 0 },
  [`${CALC(id)}.typed.v1`]: ['exitValue', 'repairs', ...(opts.pick ? [`rulePick_CA_court_${opts.pick}`] : [])],
});
const courtWon = (): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded'), row('Redemption period ends'), row(DEED_AFTER_WAIT)];
const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
const datesLines = (r: ReturnType<typeof seed>) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;

const setStage = (r: ReturnType<typeof seed>, stage: Deal['stage']) => { saveDeals(loadDeals().map((x) => (x.id === r.d.id ? { ...x, stage } : x))); return read(r.d.id, r.clock); };

const NONE_END = 'the dates and steps then follow the “No redemption” you confirmed in Fix and sell, so there’s nothing more to answer.';
const asked = (r: ReturnType<typeof seed>) => buttonsOf(r).map((x) => x.props.children);

describe('CL20-1: with Continue, the compact header runs to 1150px and a county shows the form with more of its name', () => {
  const blocks = (lo: number, hi: number) => [...r9Css.matchAll(new RegExp(`@media \\(min-width: ${lo}px\\) and \\(max-width: ${hi}px\\) \\{([^@]*?)\\n\\}`, 'g'))].map((m) => m[1]).join('\n');
  it('compact links, the two-letter rule and --area-more from 901px to 1150px (not 1010px); the header’s ≤1100px gaps to 1150px', () => {
    const band = blocks(901, 1150);
    expect(band).toContain('.site-header:has(.nav-cta) .site-nav > a, .site-header:has(.nav-cta) .more summary { padding-inline: 5px; font-size: 0.86rem; }');
    expect(band).toContain('.site-header:has(.nav-cta) .area-btn { --area-more: 1; }');
    expect(band).toContain('.site-header:has(.nav-cta) .area-btn { --area-code: 1; }');
    expect(band).toContain('.site-header:has(.nav-cta) .area-btn:has(.area-code) { width: auto; padding: 6px 10px; }');
    expect(r9Css).not.toMatch(/\(min-width: 901px\) and \(max-width: 1010px\)/);
    const wide = blocks(1101, 1150);
    expect(wide).toContain('.site-header:has(.nav-cta) { gap: 12px; padding-inline: 16px; }');
    expect(wide).toContain('.site-header:has(.nav-cta) .site-nav { gap: 0; }');
    expect(band + wide).not.toMatch(/max-width|height/);
    // (The bands above stay as they were: the owl-only logo and spacing from 1151px.)
    expect(r9Css).toMatch(/@media \(min-width: 1151px\) and \(max-width: 1544px\) \{\s*\.site-header:has\(\.nav-cta\) \{ gap: 16px; \}/);
  });
  it('AreaButton shows " Co." whenever " County" would cut the name where --area-more is set, and keeps the 3em rule elsewhere', () => {
    expect(areaSrc).toContain("const moreFirst = (): boolean => !!btn && getComputedStyle(btn).getPropertyValue('--area-more').trim() === '1';");
    expect(areaSrc).toContain("const sh = !!when && (when === 'cut' || moreFirst() ? nameW > left + 1 : nameW > left + 1 && left < 3 * em);");
    // (The room is still measured from parts that don't depend on the label, so the choice can't flip back and forth.)
    expect(areaSrc).toContain('const own = codeAllowed()');
  });
});

describe('T20-F2: without Continue at 901–930px, the state’s two letters instead of a 2–3 letter stub', () => {
  it('allows the two letters there for every header, measured by the same 3em test, without changing the button’s padding', () => {
    const band = r9Css.match(/@media \(min-width: 901px\) and \(max-width: 930px\) \{([^@]*?)\n\}/)?.[1] ?? '';
    expect(band).toContain('.site-header .area-btn { --area-code: 1; }');
    expect(band).toContain('.site-header .area-btn.as-code .area-long { display: none; }');
    expect(band).toContain('.site-header .area-btn.as-code .area-code { display: inline; }');
    expect(band).not.toMatch(/padding|width|font-size|--area-more/);
    expect(areaSrc).toContain('setCode(Number.isFinite(sLeft) && Number.isFinite(sName) && sName > sLeft + 1 && sLeft < 3 * em);');
    expect(areaSrc).toContain('title={cut || (short && !!parts.short) || (!!area && (code || codeShown)) ? label : undefined}');
  });
});

describe('T20-F1: the Fix and sell conflict line on the page names the row and what follows', () => {
  it('“Yes” against an unconfirmed “No redemption”: Remove on the named row brings the question back, as the line says', () => {
    const f = press(seed({ id: 'm1', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('m1', 0, { pick: 'none' })), YES);
    const page = caCourtConflict(f.d), file = caCourtConflict(f.d, 'file');
    expect(page).toMatch(/^Fix and sell disagrees with your answer: .*, or, if the answer is wrong, use Remove on the “Notice of sale: sold subject to redemption” row in the list above; the notice-of-sale question then comes back in Your next action, at the top of this page\.$/);
    expect(page).not.toMatch(/answer again|remove its row here/);
    expect(file).toBe(page.replace(`use Remove on the “${CA_COURT_RED_YES}” row in the list above`, `remove the “${CA_COURT_RED_YES}” row in the deal packet’s Key dates`).replace(', at the top of this page', ''));
    expect(datesLines(f)).toContain(page);
    const back = removeRow(f, CA_COURT_RED_YES);
    expect(back.t.key).toBe('ca-court-redemption');
    expect(asked(back)).toEqual(expect.arrayContaining([YES, NO]));
  });
  it('“No redemption” confirmed: page and download say the steps follow it, and nothing asks after Remove (now or once paid)', () => {
    let r = seed({ id: 'm2', kind: 'court', stage: 'contract', plan: 'flip' }, [...courtWon(), row(CA_COURT_RED_YES, '2026-12-02', true, 'The notice of sale')], '2026-12-05', numbers('m2', 0, { pick: 'none', checked: true }));
    expect(caCourtConflict(r.d)).toMatch(new RegExp(`or, if the answer is wrong, use Remove on the “Notice of sale: sold subject to redemption” row in the list above; ${NONE_END.replace(/[.()+]/g, '\\$&')}$`));
    expect(caCourtConflict(r.d, 'file')).toMatch(new RegExp(`remove the “Notice of sale: sold subject to redemption” row in the deal packet’s Key dates; ${NONE_END.replace(/[.()+]/g, '\\$&')}$`));
    expect(dealPacketText(r.d, r.p, r.now)).toContain(caCourtConflict(r.d, 'file'));
    r = removeRow(r, CA_COURT_RED_YES);
    expect(caRedemption(r.d)).toBe(false);
    expect(asked(r)).not.toContain(YES);
    expect(r.t.key).not.toBe('ca-court-redemption');
  });
});

describe('CL20-2: every ending says what follows', () => {
  for (const plan of ['rent', 'commercial'] as const) it(`${plan}: “No redemption” confirmed in Fix and sell`, () => {
    const r = seed({ id: `n1${plan}`, kind: 'court', stage: 'closed', plan }, [...courtWon(), row(CA_COURT_RED_YES, '2026-12-02', true, 'The notice of sale')], '2026-12-05', numbers(`n1${plan}`, 0, { pick: 'none', checked: true }));
    expect(caCourtConflict(r.d)).toMatch(new RegExp(`use Remove on the “Notice of sale: sold subject to redemption” row in the list above; ${NONE_END.replace(/[.()+]/g, '\\$&')}$`));
    expect(caCourtConflict(r.d, 'file')).toMatch(new RegExp(`row in the deal packet’s Key dates; ${NONE_END.replace(/[.()+]/g, '\\$&')}$`));
    const back = removeRow(r, CA_COURT_RED_YES);
    expect(asked(back)).not.toContain(YES);
    expect(caRedemption(back.d)).toBe(false);
  });
  it('the deed marked handled: the steps don’t ask again while it is', () => {
    let r = press(seed({ id: 'n2', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('n2', 0, { pick: 'none' })), YES);
    r = setStage(r, 'closed');
    const p = loadPacket(`analyzed:${r.d.id}`);
    savePacket(`analyzed:${r.d.id}`, { ...p, dates: p.dates.map((x) => (x.what === DEED_AFTER_WAIT ? { ...x, when: '2026-12-04', resolved: true } : x)) });
    r = read(r.d.id, r.clock);
    expect(caCourtConflict(r.d)).toMatch(/row in the list above; the steps don’t ask the notice-of-sale question again while “Deed delivered \(if no one redeemed\)” is marked handled\.$/);
    r = removeRow(r, CA_COURT_RED_YES);
    expect(asked(r)).not.toContain(YES);
  });
});

describe('T20-F3: at Owned with a past, open “Redemption period ends”, the question really comes back in Your next action', () => {
  for (const [plan, ans] of [['rent', 'yes'], ['commercial', 'no'], ['flip', 'no']] as const) it(`${plan}, answer ${ans}`, () => {
    const id = `o${plan}${ans}`;
    const answer = ans === 'yes' ? CA_COURT_RED_YES : CA_COURT_RED_NO;
    const dates = [row('Sale day', '2025-11-05', true), row('Payment deadline', '2025-11-06', true), row(ans === 'yes' ? 'Certificate of sale recorded' : 'Deed or certificate recorded', '2025-11-10', true), row('Redemption period ends', '2026-12-04'), row(DEED_AFTER_WAIT), row(answer, '2025-11-08', true, 'The notice of sale')];
    const nums = ans === 'yes' ? numbers(id, 0, { pick: 'none' }) : numbers(id, 12, { pick: 'caJudicialShort', checked: true });
    let r = seed({ id, kind: 'court', stage: 'owned', plan }, dates, '2026-12-05', { ...nums, [OWNED_KEY]: { [id]: { boughtOn: '2025-11-06', months: [] } } });
    const before = JSON.stringify(loadPacket(`analyzed:${id}`));
    expect(caCourtConflict(r.d)).toMatch(new RegExp(`“${answer.replace(/[()]/g, '\\$&')}” row in the list above; the notice-of-sale question then comes back in Your next action, at the top of this page\\.$`));
    expect(caCourtConflict(r.d, 'file')).toMatch(/; the notice-of-sale question then comes back in Your next action\.$/);
    // (Working out the ending reads the packet as if the row were removed; nothing is written.)
    expect(JSON.stringify(loadPacket(`analyzed:${id}`))).toBe(before);
    expect(loadPacket(`analyzed:${id}`).dates.some((x) => x.what === answer)).toBe(true);
    r = removeRow(r, answer);
    expect(r.t.key).toBe('ca-court-redemption');
    expect(asked(r)).toEqual(expect.arrayContaining([YES, NO]));
  });
  it('with no conflict, the redemption-period step still leads once the question is answered', () => {
    const id = 'oq';
    const dates = [row('Sale day', '2025-11-05', true), row('Payment deadline', '2025-11-06', true), row('Certificate of sale recorded', '2025-11-10', true), row('Redemption period ends', '2026-12-04'), row(DEED_AFTER_WAIT), row(CA_COURT_RED_YES, '2025-11-08', true, 'The notice of sale'), row(CA_COURT_PAID_NO, '2025-11-09', true, 'Me')];
    const r = seed({ id, kind: 'court', stage: 'owned', plan: 'rent' }, dates, '2026-12-05', { ...numbers(id, 12, { pick: 'caJudicialShort' }), [OWNED_KEY]: { [id]: { boughtOn: '2025-11-06', months: [] } } });
    expect(caCourtConflict(r.d)).toBe('');
    expect(r.t.label).toMatch(/redemption period ended/i);
  });
  it('other states’ next action is unchanged at Owned (no California court question there)', () => {
    for (const st of ['NV', 'AZ', 'UT', 'TX'] as const) {
      const r = seed({ id: `x${st}`, kind: 'court', stage: 'owned', plan: 'rent', state: st, county: 'Clark' }, [row('Sale day', '2025-11-05', true), row('Payment deadline', '2025-11-06', true), row('Redemption period ends', '2026-12-04')], '2026-12-05', { [OWNED_KEY]: { [`x${st}`]: { boughtOn: '2025-11-06', months: [] } } });
      expect(r.t.key).not.toMatch(/^ca-court/);
      expect(caCourtConflict(r.d)).toBe('');
    }
  });
});
