import { type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { fileWords, CA_COURT_PAID_NO, CA_COURT_PAID_YES, CA_COURT_RED_NO, CA_COURT_RED_YES, caCourtConflict, dealPacketText, EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask } from './dealStage';
import TaskActions from '../components/TaskActions';
import { sourceById } from '../content/sources';
import { afterClosing } from './lessons/after-closing';
import { showFor } from './myState';
import { OWNED_KEY } from './owned';

// calows11: LOW batch 11 (round CA-19). T19-F1 (the header without Continue keeps long counties in full past 1150px),
// CL19-1 (with Continue at 901–1010px the area button reads the name where it fits, and its tooltip whenever just the
// state's two letters show), T19-F2 (the flip conflict line's download wording), C19-F1 (no conflict line on a deal that's
// over; a stage-aware ending that names the question), CL19-2 (Form 593 from California's Franchise Tax Board, with the
// FTB page in the section's links for California) and CL19-3 (lesson source lists in columns on wide screens).
// (Vitest empties CSS imports, so the stylesheets are read from disk; node's types aren't in this project's tsconfig.)
const NODE_FS = 'node:fs';
const fsMod = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (u: URL, e: string) => string };
const r9Css = fsMod.readFileSync(new URL('../styles/r9-content.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const mainCss = fsMod.readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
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
const numbers = (id: string, months: number, opts: { pick?: string } = {}) => ({
  [CALC(id)]: { ...BID, redemptionMonths: months, redemptionRatePct: months ? 10 : 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: 0 },
  [`${CALC(id)}.typed.v1`]: ['exitValue', 'repairs', ...(opts.pick ? [`rulePick_CA_court_${opts.pick}`] : [])],
});
const courtWon = (): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded'), row('Redemption period ends'), row(DEED_AFTER_WAIT)];
const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
const PAID = 'The sale paid the debt: mark it (3 months)';
const UNPAID = 'It didn’t, or I’m not sure: use 1 year';
// (calows11: the line names the question that comes back.)
const Q = (what: string) => (what === CA_COURT_PAID_YES || what === CA_COURT_PAID_NO ? 'question on whether the sale paid the debt' : 'notice-of-sale question');
const datesLines = (r: ReturnType<typeof seed>) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;

const PAGE_END = (what: string) => `If your answer is wrong, use Remove on the “${what}” row in the list above; the ${Q(what)} then comes back in Your next action, at the top of this page.`;
const FILE_END = (what: string) => `If your answer is wrong, remove the “${what}” row in the deal packet’s Key dates; the ${Q(what)} then comes back in Your next action.`;
const setStage = (r: ReturnType<typeof seed>, stage: Deal['stage']) => { saveDeals(loadDeals().map((x) => (x.id === r.d.id ? { ...x, stage } : x))); return read(r.d.id, r.clock); };
const sell = (r: ReturnType<typeof seed>) => { localStorage.setItem(OWNED_KEY, JSON.stringify({ [r.d.id]: { boughtOn: '2026-12-01', months: [], sold: { on: '2026-12-05', price: 400000 } } })); return read(r.d.id, r.clock); };
const CONFLICT = /Fix and sell disagrees with your answer|Fix and sell pick disagree/;

describe('T19-F1: without Continue, the header keeps a long county in full past 1150px', () => {
  it('the owl alone up to 1320px and the small-laptop link spacing up to 1359px on every header; Continue keeps its own bands', () => {
    expect(r9Css).toMatch(/@media \(min-width: 1151px\) and \(max-width: 1320px\) \{\s*\.site-header \.logo > span \{ display: none; \}\s*\}/);
    const band = r9Css.match(/@media \(min-width: 1151px\) and \(max-width: 1364px\) \{([^@]*?)\n\}/)?.[1] ?? '';
    expect(band).toContain('.site-header { gap: 16px; }');
    expect(band).toContain('.site-header .site-nav { gap: 2px; }');
    expect(band).toContain('.site-header .site-nav > a, .site-header .more summary { padding-inline: 6px; }');
    // (Same text size, so the header keeps its height; no width cap.)
    expect(band).not.toMatch(/font-size|max-width|height/);
    expect(r9Css).toMatch(/@media \(min-width: 1151px\) and \(max-width: 1544px\) \{\s*\.site-header:has\(\.nav-cta\) \{ gap: 16px; \}/);
    expect(mainCss).toContain('@media (min-width: 901px) and (max-width: 1150px) { .site-header .logo > span { display: none; } }');
  });
});

describe('CL19-1: with Continue at 901–1010px the area button reads the name where it fits', () => {
  // (calows12, CL20-1: the band now runs to 1150px.)
  const band = [...r9Css.matchAll(/@media \(min-width: 901px\) and \(max-width: 1150px\) \{([^@]*?)\n\}/g)].map((m) => m[1]).join('\n');
  it('the two letters show only when the button measures that the name has no room (as-code), not for the whole band', () => {
    expect(band).toContain('.site-header:has(.nav-cta) .area-btn { --area-code: 1; }');
    expect(band).toContain('.site-header:has(.nav-cta) .area-btn.as-code .area-long { display: none; }');
    expect(band).toContain('.site-header:has(.nav-cta) .area-btn.as-code .area-code { display: inline; }');
    expect(band).not.toContain('.site-header:has(.nav-cta) .area-btn .area-long { display: none; }');
    // (The button keeps the smaller padding either way, so the header never scrolls sideways.)
    expect(band).toContain('.site-header:has(.nav-cta) .area-btn:has(.area-code) { width: auto; padding: 6px 10px; }');
  });
  it('uses the same long/short logic, measured from a room that is the same whichever form shows, and gives a tooltip whenever the two letters show', () => {
    expect(areaSrc).toContain("const codeAllowed = (): boolean => !!btn && getComputedStyle(btn).getPropertyValue('--area-code').trim() === '1';");
    expect(areaSrc).toContain("const sh = !!when && (when === 'cut' || moreFirst() ? nameW > left + 1 : nameW > left + 1 && left < 3 * em);");
    expect(areaSrc).toContain('setCode(Number.isFinite(sLeft) && Number.isFinite(sName) && sName > sLeft + 1 && sLeft < 3 * em);');
    expect(areaSrc).toContain("setCodeShown(!!codeEl && getComputedStyle(codeEl).display !== 'none');");
    expect(areaSrc).toContain("className={code && area ? 'area-btn as-code' : 'area-btn'}");
    expect(areaSrc).toContain('title={cut || (short && !!parts.short) || (!!area && (code || codeShown)) ? label : undefined}');
    expect(areaSrc).toContain('aria-label={area ? `Your area: ${areaLabel(area)}. Change` : \'Choose your area\'}');
    // (The tooltip follows the two letters even where the button keeps its size, e.g. on a phone.)
    expect(areaSrc).toContain('if (codeSpan) ro.observe(codeSpan);');
    // (No latch: nothing sets the two letters except the measurement.)
    expect(areaSrc.match(/setCode\(true\)/g)).toBeNull();
  });
});

describe('T19-F2: the Fix and sell conflict line in the download names the row and the deal packet’s Key dates', () => {
  it('“Yes” against a “No redemption” pick: page as before, download names the row', () => {
    const f = press(seed({ id: 'e1', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('e1', 0, { pick: 'none' })), YES);
    const page = caCourtConflict(f.d), file = caCourtConflict(f.d, 'file');
    // (calows12, T20-F1: the page names the row and what follows, as the download does.)
    expect(page).toMatch(/^Fix and sell disagrees with your answer: .* or, if the answer is wrong, use Remove on the “Notice of sale: sold subject to redemption” row in the list above; the notice-of-sale question then comes back in Your next action, at the top of this page\.$/);
    expect(file).toBe(page.replace(`use Remove on the “${CA_COURT_RED_YES}” row in the list above`, `remove the “${CA_COURT_RED_YES}” row in the deal packet’s Key dates`).replace(', at the top of this page', ''));
    expect(file).not.toMatch(/\bhere\b|Remove|list above/);
    const dl = dealPacketText(f.d, f.p, f.now);
    expect(dl).toContain(fileWords(file)); // (X1l, T11-2: the download's own pointer, NEXT ACTION above)
    expect(dl).not.toContain(page);
    expect(datesLines(f)).toContain(page);
    // (True: removing that row brings the question back in Your next action.)
    const back = removeRow(f, CA_COURT_RED_YES);
    expect(caCourtConflict(back.d)).toBe('');
    expect(buttonsOf(back).map((x) => x.props.children)).toEqual(expect.arrayContaining([YES, NO]));
  });
  it('“No” against a redemption pick, and the follow-up branch (a rent deal moved to Fix and sell)', () => {
    const f = press(seed({ id: 'e2', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('e2', 12, { pick: 'caJudicialShort' })), NO);
    expect(caCourtConflict(f.d, 'file')).toMatch(new RegExp(`or, if the answer is wrong, remove the “${CA_COURT_RED_NO.replace(/[()]/g, '\\$&')}” row in the deal packet’s Key dates; the notice-of-sale question then comes back in Your next action\\.$`));
    expect(caCourtConflict(f.d, 'file')).not.toMatch(/\bhere\b/);
    let r = seed({ id: 'e3', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('e3', 12, { pick: 'caJudicialShort' }));
    r = press(press(r, YES), PAID);
    saveDeals(loadDeals().map((x) => ({ ...x, plan: 'flip' as const })));
    r = read(r.d.id, r.clock);
    const page = caCourtConflict(r.d), file = caCourtConflict(r.d, 'file');
    // (calows12, T20-F1 and CL20-2: on Fix and sell the follow-up isn't asked again, so page and download say what follows instead.)
    expect(page).toMatch(new RegExp(`^Fix and sell disagrees with your answer: you marked that the sale’s proceeds covered the debt.* These dates and steps follow your answer here; .* or, if the answer is wrong, use Remove on the “${CA_COURT_PAID_YES.replace(/[()]/g, '\\$&')}” row in the list above; the steps then count the redemption period from your rule in Fix and sell \\(3 months only with “Judicial foreclosure, debt paid: 3 months, \\+10% a year” picked there\\), so there’s nothing more to answer\\.$`));
    expect(file).toMatch(new RegExp(`These dates and steps follow your answer in the deal packet; .* or, if the answer is wrong, remove the “${CA_COURT_PAID_YES.replace(/[()]/g, '\\$&')}” row in the deal packet’s Key dates; the steps then count the redemption period from your rule in Fix and sell \\(3 months only with “Judicial foreclosure, debt paid: 3 months, \\+10% a year” picked there\\), so there’s nothing more to answer\\.$`));
    expect(file).not.toMatch(/\bhere\b|comes back/);
  });
});

describe('C19-F1: no conflict line on a deal that’s over; an ending that is true at the deal’s stage', () => {
  for (const plan of ['rent', 'commercial', 'flip'] as const) it(`${plan}: passed or sold, the line goes from the page and the download`, () => {
    let r = press(seed({ id: `f${plan}`, kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers(`f${plan}`, 0, { pick: 'none' })), YES);
    expect(caCourtConflict(r.d)).not.toBe('');
    r = setStage(r, 'passed');
    expect(caCourtConflict(r.d)).toBe('');
    expect(caCourtConflict(r.d, 'file')).toBe('');
    expect(datesLines(r).some((l) => CONFLICT.test(l))).toBe(false);
    expect(dealPacketText(r.d, r.p, r.now)).not.toMatch(CONFLICT);
    // (The answer row stays, as a record.)
    expect(r.p.dates.some((x) => x.what === CA_COURT_RED_YES)).toBe(true);
    r = sell(setStage(r, 'owned'));
    expect(caCourtConflict(r.d)).toBe('');
    expect(dealPacketText(r.d, r.p, r.now)).not.toMatch(CONFLICT);
    // (Owned and not sold: the line is back, and so is the question once its row is removed.)
    localStorage.removeItem(OWNED_KEY);
    r = read(r.d.id, r.clock);
    expect(caCourtConflict(r.d)).not.toBe('');
  });
  it('rent: each answer row names its own question at Won, Certificate of sale recorded and Owned, and it comes back there', () => {
    const cases = [
      { id: 'g1', months: 0, pick: 'none', presses: [YES], what: CA_COURT_RED_YES, asks: [YES, NO] },
      { id: 'g2', months: 3, pick: 'caJudicialPaid', presses: [YES, UNPAID], what: CA_COURT_PAID_NO, asks: [PAID, UNPAID] },
    ];
    for (const stage of ['contract', 'closed', 'owned'] as const) for (const c of cases) {
      let r = seed({ id: c.id, kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers(c.id, c.months, { pick: c.pick }));
      for (const b of c.presses) r = press(r, b);
      r = setStage(r, stage);
      expect(caCourtConflict(r.d).endsWith(PAGE_END(c.what))).toBe(true);
      expect(caCourtConflict(r.d, 'file').endsWith(FILE_END(c.what))).toBe(true);
      r = removeRow(r, c.what);
      expect(buttonsOf(r).map((x) => x.props.children)).toEqual(expect.arrayContaining(c.asks));
    }
  });
  it('before the win is paid, the line says the deal packet asks again then; once the period or deed is marked handled, it promises nothing', () => {
    let r = press(seed({ id: 'h1', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('h1', 0, { pick: 'none' })), YES);
    r = setStage(r, 'researching');
    expect(caCourtConflict(r.d)).toMatch(/use Remove on the “Notice of sale: sold subject to redemption” row in the list above; the deal packet asks the notice-of-sale question again once you’ve won and paid\.$/);
    expect(caCourtConflict(r.d, 'file')).toMatch(/remove the “Notice of sale: sold subject to redemption” row in the deal packet’s Key dates; the deal packet asks the notice-of-sale question again once you’ve won and paid\.$/);
    r = setStage(r, 'closed');
    const p = loadPacket(`analyzed:${r.d.id}`);
    savePacket(`analyzed:${r.d.id}`, { ...p, dates: p.dates.map((x) => (x.what === 'Redemption period ends' ? { ...x, when: '2026-12-04', resolved: true } : x)) });
    r = read(r.d.id, r.clock);
    // (calows12, CL20-2: the line says why nothing asks.)
    expect(caCourtConflict(r.d)).toMatch(/use Remove on the “Notice of sale: sold subject to redemption” row in the list above; the steps don’t ask the notice-of-sale question again while “Redemption period ends” is marked handled\.$/);
    expect(caCourtConflict(r.d)).not.toMatch(/comes back|asks/);
    // (True: with the period marked handled, removing the answer doesn't bring the question back.)
    r = removeRow(r, CA_COURT_RED_YES);
    expect(buttonsOf(r).map((x) => x.props.children)).not.toContain(YES);
  });
  it('other states: no line', () => {
    for (const st of ['NV', 'AZ', 'UT', 'TX'] as const) {
      const o = seed({ id: `k${st}`, kind: 'court', stage: 'passed', plan: 'rent', state: st, county: 'Clark' }, courtWon(), '2026-12-05', numbers(`k${st}`, 12));
      expect(caCourtConflict(o.d)).toBe('');
      expect(caCourtConflict(o.d, 'file')).toBe('');
    }
  });
});

describe('CL19-2: Form 593 from California’s Franchise Tax Board, with the FTB page in the section’s links', () => {
  const URL_593 = 'https://www.ftb.ca.gov/pay/withholding/real-estate-withholding.html';
  const sell = afterClosing.sections.find((x) => x.heading === 'When you sell')!;
  it('says who the FTB is; the facts are unchanged', () => {
    const para = sell.blocks.find((b): b is string => typeof b === 'string' && b.startsWith('In California, escrow'))!;
    expect(para).toContain('You can claim an exemption on Form 593 from California’s Franchise Tax Board (FTB), for example if you sell at a loss or zero gain, if it was your main home, or in a qualifying 1031 exchange.');
    expect(para).toContain('3⅓% of the sales price for the state when the price is over $100,000');
    expect(para).toContain('$20,000 held back');
    expect(JSON.stringify(afterClosing)).not.toContain('FTB Form 593');
  });
  it('the links box has the FTB page, for California readers only, the same page as the sources list', () => {
    const links = sell.blocks.flatMap((b) => (typeof b === 'object' && 'links' in b ? b.links : []));
    const ftb = links.find((x) => x.url === URL_593)!;
    expect(ftb.label).toBe('California FTB: real estate withholding and Form 593');
    expect(sourceById('learn-b2-ftb-593i')!.url).toBe(URL_593);
    expect(afterClosing.sources.some((x) => x.url === URL_593)).toBe(true);
    expect(showFor('CA', ftb.label)).toBe(true);
    for (const st of ['NV', 'AZ', 'UT', 'TX'] as const) expect(showFor(st, ftb.label)).toBe(false);
    expect(links.filter((x) => showFor('NV', x.label)).map((x) => x.label)).toEqual(['1031 exchange basics', 'CPAs and tax advisors']);
  });
});

describe('CL19-3: lesson source lists in columns on wide screens', () => {
  it('the same columns rule as the lesson link lists; one column where two won’t fit', () => {
    expect(mainCss).toContain('.lesson-sources .source-links { display: block; columns: 2 520px; column-gap: 40px; }');
    expect(mainCss).toContain('.lesson-sources .source-links > li { break-inside: avoid; margin-bottom: 8px; }');
    expect(mainCss).toContain('.lesson-links.link-columns { columns: 2 520px; column-gap: 40px; }');
    expect(mainCss).not.toMatch(/\.source-links[^{]*\{[^}]*max-width/);
  });
});
