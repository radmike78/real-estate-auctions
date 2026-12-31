import { type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { fileWords, CA_COURT_PAID_NO, CA_COURT_PAID_YES, CA_COURT_RED_NO, CA_COURT_RED_YES, caCourtConflict, dealPacketText, EMPTY_PACKET, loadPacket, savePacket, type PacketData } from './dealPacket';
import areaPickerSource from '../components/AreaPicker.tsx?raw';
import { DEED_AFTER_WAIT, dealNextTask } from './dealStage';
import TaskActions from '../components/TaskActions';

// calows9: LOW batch 9 (round CA-17). CL17-1 (with "Continue" in the header, the area label gets the room before the
// menu links), T17-F1 (the county short form no longer depends on the page you came from) and CL17-2 (the rent/commercial
// conflict line names the plan's numbers and the exact answer row to remove).
// (Vitest empties CSS imports, so the stylesheet is read from disk; node's types aren't in this project's tsconfig.)
const NODE_FS = 'node:fs';
const r9Css: string = ((await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (u: URL, e: string) => string }).readFileSync(new URL('../styles/r9-content.css', import.meta.url), 'utf8');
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
const leave = (plan: 'rent' | 'commercial', what: string) => `These dates and steps follow your answer here, and ${NUMS[plan]} don’t use that pick, so you can leave it. If your answer is wrong, use Remove on the “${what}” row in the list above; the ${what === CA_COURT_PAID_YES || what === CA_COURT_PAID_NO ? 'question on whether the sale paid the debt' : 'notice-of-sale question'} then comes back in Your next action, at the top of this page.`; // (calows10, CL18-1)
const leaveFile = (plan: 'rent' | 'commercial', what: string) => `These dates and steps follow your answer in the deal packet, and ${NUMS[plan]} don’t use that pick, so you can leave it. If your answer is wrong, remove the “${what}” row in the deal packet’s Key dates; the ${what === CA_COURT_PAID_YES || what === CA_COURT_PAID_NO ? 'question on whether the sale paid the debt' : 'notice-of-sale question'} then comes back in Your next action.`;

describe('CL17-2: the rent/commercial conflict line names the plan’s numbers and the exact row', () => {
  it('names the answer row that disagrees, for each of the four answers', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      // The notice answer "Yes" against an unconfirmed "No redemption" pick: the notice row.
      let r = press(seed({ id: 'a1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('a1', 0, { pick: 'none' })), YES);
      expect(caCourtConflict(r.d)).toBe(`Your answer here and your earlier Fix and sell pick disagree: you marked that the notice of sale says the sale is subject to redemption (CCP 729.010), but you picked “No redemption” earlier, in Fix and sell. ${leave(plan, CA_COURT_RED_YES)}`);
      expect(r.p.dates.some((x) => x.what === CA_COURT_RED_YES)).toBe(true);
      expect(dealPacketText(r.d, r.p, r.now)).toContain(fileWords(leaveFile(plan, CA_COURT_RED_YES))); // (X1l, T11-2: the download's own pointer, NEXT ACTION above)
      // "No" against a "debt paid" pick: the "no redemption" notice row.
      r = press(seed({ id: 'a2', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('a2', 3, { pick: 'caJudicialPaid' })), NO);
      expect(caCourtConflict(r.d).endsWith(leave(plan, CA_COURT_RED_NO))).toBe(true);
      expect(r.p.dates.some((x) => x.what === CA_COURT_RED_NO)).toBe(true);
      // The follow-up "not sure" against a "debt paid" pick: the "Sale proceeds" row, not the notice row.
      r = press(press(seed({ id: 'a3', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('a3', 3, { pick: 'caJudicialPaid' })), YES), UNPAID);
      expect(caCourtConflict(r.d)).toMatch(/^Your answer here and your earlier Fix and sell pick disagree: you marked that you haven’t confirmed the sale’s proceeds covered the debt/);
      expect(caCourtConflict(r.d).endsWith(leave(plan, CA_COURT_PAID_NO))).toBe(true);
      expect(r.p.dates.some((x) => x.what === CA_COURT_PAID_NO)).toBe(true);
      expect(dealPacketText(r.d, r.p, r.now)).toContain(fileWords(leaveFile(plan, CA_COURT_PAID_NO))); // (X1l, T11-2: the download's own pointer, NEXT ACTION above)
      // The follow-up "debt paid" against a 1-year pick: the other "Sale proceeds" row.
      r = press(press(seed({ id: 'a4', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('a4', 12, { pick: 'caJudicialShort' })), YES), PAID);
      expect(caCourtConflict(r.d)).toMatch(/^Your answer here and your earlier Fix and sell pick disagree: you marked that the sale’s proceeds covered the debt/);
      expect(caCourtConflict(r.d).endsWith(leave(plan, CA_COURT_PAID_YES))).toBe(true);
      expect(r.p.dates.some((x) => x.what === CA_COURT_PAID_YES)).toBe(true);
      expect(caCourtConflict(r.d)).not.toContain('this plan’s numbers');
      expect(caCourtConflict(r.d)).not.toContain('remove its row');
    }
  });
  it('flip keeps its own line; Nevada has none', () => {
    const f = press(seed({ id: 'a5', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('a5', 0, { pick: 'none' })), YES);
    expect(caCourtConflict(f.d)).toBe('Fix and sell disagrees with your answer: you marked that the notice of sale says the sale is subject to redemption (CCP 729.010), but its numbers (Analyze) use “No redemption”, the rule you picked there. These dates and steps follow the notice of sale; pick the redemption rule that applies in Fix and sell so the numbers agree, or, if the answer is wrong, use Remove on the “Notice of sale: sold subject to redemption” row in the list above; the notice-of-sale question then comes back in Your next action, at the top of this page.'); // (calows12, T20-F1)
    const nv = seed({ id: 'a6', kind: 'court', stage: 'contract', plan: 'rent', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05', numbers('a6', 12));
    expect(caCourtConflict(nv.d)).toBe('');
  });
});

describe('CL17-1: with Continue in the header, the area label gets the room first', () => {
  const css = r9Css.replace(/\/\*[\s\S]*?\*\//g, '');
  it('shows just the owl up to 1320px (calows10) and keeps the small-laptop link spacing up to 1539px, only with Continue', () => {
    expect(css).toMatch(/@media \(min-width: 1151px\) and \(max-width: 1324px\) \{\s*\.site-header:has\(\.nav-cta\) \.logo > span \{ display: none; \}\s*\}/);
    const band = css.match(/@media \(min-width: 1151px\) and \(max-width: 1544px\) \{([^@]*?)\n\}/)?.[1] ?? '';
    expect(band).toContain('.site-header:has(.nav-cta) { gap: 16px; }');
    expect(band).toContain('.site-header:has(.nav-cta) .site-nav { gap: 2px; }');
    expect(band).toContain('.site-header:has(.nav-cta) .site-nav > a, .site-header:has(.nav-cta) .more summary { padding-inline: 6px; }');
    // (Every rule in the band is for a header with Continue, and none changes the text size, so the header keeps its
    //  height and the pages without Continue keep their header as it was.)
    for (const rule of band.split('}').map((s) => s.trim()).filter(Boolean)) expect(rule.startsWith('.site-header:has(.nav-cta)')).toBe(true);
    expect(band).not.toMatch(/font-size|max-width/);
    // (It comes after the 1240px and 1320px link rules, so it wins over them.)
    expect(css.indexOf('(min-width: 1151px) and (max-width: 1544px)')).toBeGreaterThan(css.indexOf('(min-width: 901px) and (max-width: 1240px)'));
    expect(css.indexOf('(min-width: 1151px) and (max-width: 1544px)')).toBeGreaterThan(css.indexOf('(min-width: 901px) and (max-width: 1320px)'));
  });
});

describe('T17-F1: the county short form follows the room the header leaves the label, not the page you came from', () => {
  it('works it out from the header and its other parts on every check, with no latch', () => {
    const src = areaPickerSource;
    // (The room: the header's width less its other parts, its gaps and the button's padding and pin.)
    expect(src).toContain('if (k !== btn) w -= k.getBoundingClientRect().width;');
    expect(src).toContain("w -= margin(k, 'left', ks.marginLeft) + margin(k, 'right', ks.marginRight);");
    expect(src).toContain(': btn.getBoundingClientRect().width - box.getBoundingClientRect().width;'); // (calows11: worked out from padding, border and pin where the two letters may show)
    // (The full form's widths are measured from the text, not from what's on screen, so the decision doesn't depend on it.)
    expect(src).toContain('const nameW = textW(fullName, cs);');
    expect(src).toContain('const restW = textW(fullRest, cs);');
    expect(src).toContain("const sh = !!when && (when === 'cut' || moreFirst() ? nameW > left + 1 : nameW > left + 1 && left < 3 * em);"); // (calows11; calows12, CL20-1)
    // (Checked again when the label, the header or any of its parts changes size, a part comes or goes, or fonts load.)
    expect(src).toContain('const watch = () => { if (hdr) for (const a of [hdr, ...hdr.children]) ro.observe(a); };');
    expect(src).toContain('mo?.observe(hdr, { childList: true });');
    expect(src).toContain('document.fonts?.ready.then(check)');
    // (No latch: nothing sets the short form on except the check above, and nothing waits for a reset.)
    expect(src.match(/setShort\(true\)/g)).toBeNull();
    expect(src).not.toContain('requestAnimationFrame(check)');
    expect(src).toContain('title={cut || (short && !!parts.short) || (!!area && (code || codeShown)) ? label : undefined}'); // (calows11)
    expect(src).toContain("aria-label={area ? `Your area: ${areaLabel(area)}. Change` : 'Choose your area'}");
  });
});
