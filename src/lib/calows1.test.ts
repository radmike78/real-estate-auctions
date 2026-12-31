import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { checklistFor, loadDeals, saveDeals, type Deal } from './analyze';
import { CA_INTENT_ROW, CA_BID_ROW, caCourtAnswer, caRedemption, dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, missingUsualDates, packetSections, savePacket, syncCaCourtNoneRows, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask, stageHint, stageLabel, stageTasks } from './dealStage';
import { findDealsConfig, guidesConfig, practiceConfig, searchConfig } from './narrow';
import { playbookByKey } from './playbooks';
import { lessonByKey } from './lessons';
import { drillById } from '../practice/drills';
import TaskActions from '../components/TaskActions';
import BidCalculator from '../components/BidCalculator';
import { CalcRegion } from '../components/calcRegion';
import { BeforeYouCommit } from '../components/CalculatorPage';
import { oneState } from '../components/LessonPage';
import LivePage from '../components/LivePage';
import { SECTIONS as BUSINESS_SECTIONS } from '../components/BusinessAssetsPage';

// California low-severity fixes, batch 1 (calows1): a confirmed "No redemption" tidies a court sale's rows (CA5 T F1), the
// trustee drill's dated first-lien line (CA8 T F1), the trustee guide's 15/45-day lead (CA8 CC F1), the notice-of-sale
// wording (CA8 CC F2), and the clarity items CL8-1 to CL8-10 (CL8-3 skipped: see calows1/DONE.md).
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
const numbers = (id: string, months: number, opts: { pick?: string; checked?: boolean } = {}, state = 'CA', kind = 'court') => ({
  [CALC(id)]: { ...BID, redemptionMonths: months, redemptionRatePct: months ? 10 : 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: opts.checked ? 1 : 0 },
  [`${CALC(id)}.typed.v1`]: ['exitValue', 'repairs', ...(opts.pick ? [`rulePick_${state}_${kind}_${opts.pick}`] : [])],
});
/** Fix and sell's "I've checked the records" ticked or taken back, as the calculator saves it, then the sync it runs. */
const confirm = (id: string, on: boolean) => {
  localStorage.setItem(CALC(id), JSON.stringify({ ...JSON.parse(localStorage.getItem(CALC(id))!), redemptionChecked: on ? 1 : 0 }));
  return syncCaCourtNoneRows({ id, state: 'CA', kind: 'court' });
};
const courtWon = (): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded'), row('Redemption period ends'), row(DEED_AFTER_WAIT)];
const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
const calc = (id: string, kind = 'court') => renderToStaticMarkup(createElement(CalcRegion.Provider, { value: { state: 'CA', county: 'Los Angeles' } }, createElement(BidCalculator, { headingLevel: 2, saleKind: kind, saveAs: `analyzed-${id}` })));

describe('CA5 T F1: a confirmed “No redemption” leaves the rows as a “No” answer does, and Undo restores them', () => {
  it('confirming tidies the rows; Key dates and the download name the deed, not the certificate', () => {
    const r0 = seed({ id: 'a1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('a1', 0, { pick: 'none' }));
    // (Not confirmed: the rows and the question stay.)
    expect(r0.rows).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded', 'Redemption period ends', DEED_AFTER_WAIT]);
    expect(r0.t.key).toBe('ca-court-redemption');
    expect(confirm('a1', true)).toBe(true);
    const r = read('a1', r0.clock);
    expect(caRedemption(r.d)).toBe(false);
    expect(r.rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded']);
    expect(r.lines.join(' ')).not.toMatch(/Certificate of sale recorded|Redemption period ends|Deed delivered/);
    expect(r.dl).not.toMatch(/Certificate of sale recorded|Deed delivered \(if no one redeemed\)/);
    expect(r.lines.some((x) => x.includes('Later: add the date for Deed or certificate recorded'))).toBe(true);
    expect(missingUsualDates(r.d, r.p)).toEqual([]);
    expect(stageLabel('contract', r.d)).toBe('Won: paid, recording next');
  });

  it('Undo (the confirmation taken back) restores the certificate row and the blank redemption rows, and the question returns', () => {
    seed({ id: 'a2', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('a2', 0, { pick: 'none' }));
    confirm('a2', true);
    expect(confirm('a2', false)).toBe(true);
    const r = read('a2', '2026-12-05T19:00:00Z');
    expect(r.rows).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded', 'Redemption period ends', DEED_AFTER_WAIT]);
    expect(r.t.key).toBe('ca-court-redemption');
    // (Running it again changes nothing.)
    expect(syncCaCourtNoneRows(r.d)).toBe(false);
  });

  it('a dated or handled redemption row is the reader’s and stays; the reader’s own rows stay', () => {
    const rows = [...courtWon().slice(0, 3), row('Redemption period ends', '2027-12-01'), row(DEED_AFTER_WAIT), { ...row('Call the roofer', '2026-12-09'), own: true }];
    seed({ id: 'a3', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('a3', 0, { pick: 'none' }));
    confirm('a3', true);
    expect(read('a3', '2026-12-05T19:00:00Z').rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', 'Redemption period ends', 'Call the roofer']);
  });

  it('confirmed, taken back, then answered “Yes”: the redemption rows are there; a packet with an answer row is left as its answer left it', () => {
    seed({ id: 'a4', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('a4', 0, { pick: 'none' }));
    confirm('a4', true);
    confirm('a4', false);
    const yes = press(read('a4', '2026-12-05T19:00:00Z'), YES);
    expect(caCourtAnswer('a4')).toBe('yes');
    expect(yes.rows).toEqual(expect.arrayContaining(['Certificate of sale recorded', 'Redemption period ends', DEED_AFTER_WAIT]));
    expect(yes.rows).not.toContain('Deed or certificate recorded');
    seed({ id: 'a5', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('a5', 0, { pick: 'none' }));
    const no = press(read('a5', '2026-12-05T19:00:00Z'), NO);
    const after = ['Sale day', 'Payment deadline', 'Deed or certificate recorded', 'Notice of sale: no redemption (deed of sale)'];
    confirm('a5', true);
    expect(read('a5', no.clock).rows).toEqual(after);
    confirm('a5', false);
    expect(read('a5', no.clock).rows).toEqual(after);
    // (The "No" taken back, un-ticked: its row stays, and the rows stay as the answer left them.)
    const p = loadPacket('analyzed:a5');
    savePacket('analyzed:a5', { ...p, dates: p.dates.map((x) => (x.what.startsWith('Notice of sale') ? { ...x, resolved: false } : x)) });
    expect(caCourtAnswer('a5')).toBe('');
    expect(read('a5', no.clock).rows).toEqual(after);
  });

  it('a deed already marked recorded is not renamed back on Undo', () => {
    seed({ id: 'a8', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('a8', 0, { pick: 'none' }));
    confirm('a8', true);
    const p = loadPacket('analyzed:a8');
    savePacket('analyzed:a8', { ...p, dates: p.dates.map((x) => (x.what === 'Deed or certificate recorded' ? { ...x, when: '2026-12-04', resolved: true } : x)) });
    expect(confirm('a8', false)).toBe(false);
    expect(read('a8', '2026-12-05T19:00:00Z').rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded']);
  });

  it('confirmed before the rows exist: the usual dates start as deed rows, and Undo restores the certificate rows', () => {
    seed({ id: 'a6', kind: 'court', stage: 'offer' }, [], '2026-11-20', numbers('a6', 0, { pick: 'none', checked: true }));
    expect(syncCaCourtNoneRows({ id: 'a6', state: 'CA', kind: 'court' })).toBe(false);
    const d = loadDeals()[0];
    savePacket('analyzed:a6', { ...EMPTY_PACKET, dates: dateGuide(d).map((g) => row(g.what)) });
    expect(loadPacket('analyzed:a6').dates.map((x) => x.what)).toContain('Deed or certificate recorded');
    confirm('a6', false);
    expect(loadPacket('analyzed:a6').dates.map((x) => x.what)).toEqual(expect.arrayContaining(['Certificate of sale recorded', 'Redemption period ends', DEED_AFTER_WAIT]));
  });

  it('only California court sales: Nevada and other kinds are untouched', () => {
    const nv = seed({ id: 'a7', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05', numbers('a7', 0, { pick: 'none', checked: true }, 'NV'));
    expect(syncCaCourtNoneRows(nv.d)).toBe(false);
    expect(read('a7', nv.clock).rows).toEqual(courtWon().map((x) => x.what));
    expect(syncCaCourtNoneRows({ id: 'a7', state: 'CA', kind: 'hoa' })).toBe(false);
  });
});

describe('CA8 T F1: the trustee drill dates the first-lien rule', () => {
  it('the facts give a 2027 sale under the first deed of trust, and the feedback says “from January 1, 2027”', () => {
    const d = drillById('trustee-sale-ca')!;
    expect(d.facts).toEqual(expect.arrayContaining([{ label: 'Sale', value: 'Trustee’s sale, California, held in February 2027' }, { label: 'Loan foreclosed', value: 'The first deed of trust' }]));
    const m = d.missions[0] as { options: { label: string; why: string }[] };
    expect(m.options.find((o) => o.label.startsWith('Immediately'))!.why).toMatch(/^Not for a sale from January 1, 2027 of a home of 1 to 4 units sold under a first deed of trust, like this one:/);
  });
});

describe('CA8 CC F1 and CL8-10: the trustee guide leads with the 15/45-day rule, then 2027, then the dated 2026 note', () => {
  const g = playbookByKey('caforeclosure')!;
  // (calows3, CL10-1: the glance row is now split by sale date into three rows; this joins them in order.)
  const glance = g.glance.filter((x) => /1 to 4 unit/.test(x.label)).map((x) => x.value).join(' ');
  // (calows4, CL11-1: the 2026 owner-occupant conditions are now their own step, right after this one; joined here in order.)
  const step = ['For 1 to 4 unit homes, wait for finality', 'Sales held through December 31, 2026: the live-in buyer exception'].map((t) => playbookByKey('caforeclosure')!.steps.find((s) => s.title === t)!.detail).join(' ');
  it('glance row', () => {
    expect(glance).toMatch(/^The sale is not final right away for a 1 to 4 unit home: eligible bidders \(eligible tenants/);
    expect(glance.indexOf('15 days')).toBeLessThan(glance.indexOf('first deed of trust'));
    // (calows2: the bidder list now names 2026 owner-occupants too; the dated 2026 note still comes last.)
    expect(glance.indexOf('first deed of trust')).toBeLessThan(glance.indexOf('The earlier version of the law applies'));
  });
  it('step: the general rule, the 2027 scope, then the 2026 note for a buyer who will occupy the home, asterisked', () => {
    expect(step.indexOf('45 days')).toBeLessThan(step.indexOf('From January 1, 2027'));
    // (calows2, CA9 CC F3: the 2026 rule is now confirmed from the official 2025–2026 text, so that asterisk went.)
    // (calows3, CL10-2: the conditions are now a numbered list, ending with the affidavit deadline.)
    expect(step).toContain('Deadline for the affidavit: at the sale, or to the trustee by 5 p.m. on the next business day. That exception is for a buyer who will occupy the home: if you’re buying to rent or resell, plan on the 15 to 45 days.');
    expect(step).toContain('ask the trustee in writing which version applies to your sale and whether the exception does.*');
    expect(step).not.toContain('For a sale from January 1, 2027 of a 1 to 4 unit home');
  });
});

describe('CA8 CC F2 and CL8-5: what the notice of sale says, and the California HOA redemption in the lesson', () => {
  const RULE = 'the notice of sale then says the sale is subject to redemption; if it doesn’t say so, there’s no redemption period';
  it('Analyze’s court checklist', () => {
    const t = JSON.stringify(checklistFor({ state: 'CA', county: 'Los Angeles', kind: 'court', plan: 'flip' }));
    expect(t).toContain(RULE);
    expect(t).not.toContain('says whether');
  });
  it('the forced-sales lesson: the court line, and the 90-day HOA line, shown in California', () => {
    const l = JSON.stringify(lessonByKey('forced-sales'));
    expect(l).toContain(RULE);
    expect(l).not.toContain('says whether the sale is subject to redemption');
    expect(l).toContain('California HOA foreclosures: after a nonjudicial HOA sale, the former owner can buy it back within 90 days. You get the trustee’s deed only after that (Civil Code 5715(b); CCP 729.035, 729.080).');
  });
});

describe('CL8-1: a California court win stays conditional until the notice question is answered', () => {
  it('paid, not answered: “check the notice”, in the label, the line and the pay step', () => {
    const r = seed({ id: 'b1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('b1', 12));
    expect(stageLabel('contract', r.d)).toBe('Won: paid, check the notice');
    expect(stageHint('contract', r.d)).toBe('Paid. Next, check the notice of sale: it decides whether you get a deed of sale now, or a certificate of sale and a redemption period first.');
    const unpaid = seed({ id: 'b2', kind: 'court', stage: 'contract' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-08'), row('Certificate of sale recorded'), row('Redemption period ends'), row(DEED_AFTER_WAIT)], '2026-12-05', numbers('b2', 12));
    expect(JSON.stringify(stageTasks(unpaid.d, 'contract', unpaid.p, unpaid.now))).toContain('the certificate of sale or deed of sale you’re owed');
  });
  it('after either answer, the answer’s own words', () => {
    expect(stageLabel('contract', press(seed({ id: 'b3', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('b3', 12)), YES).d)).toBe('Won: paid, certificate next');
    expect(stageLabel('contract', press(seed({ id: 'b4', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('b4', 12)), NO).d)).toBe('Won: paid, recording next');
  });
  it('Nevada court and California HOA: unchanged', () => {
    const nv = seed({ id: 'b5', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05');
    expect(stageLabel('contract', nv.d)).toBe('Won: paid, certificate next');
    const hoa = seed({ id: 'b6', kind: 'hoa', stage: 'contract' }, courtWon(), '2026-12-05');
    expect(stageLabel('contract', hoa.d)).toBe('Won: paid, certificate next');
  });
});

describe('CL8-2: the Redemption wait help gives a California example in California', () => {
  it('CA court: CCP 729.060, no Nevada rules', () => {
    seed({ id: 'c1', kind: 'court', stage: 'offer' }, [], '2026-11-20', numbers('c1', 12));
    localStorage.setItem('fsf.bid.mode.v1', 'detailed');
    const h = calc('c1');
    expect(h).toContain('a California court-sale redemption repays taxes and reasonable amounts for fire insurance, upkeep and repairs, CCP 729.060');
    expect(h).not.toContain('Nevada’s HOA rule does');
  });
});

describe('CL8-4: the 2924m row and step words', () => {
  const trustee = (): Row[] => [row('Sale day', '2027-01-08', true), row('Payment deadline', '2027-01-08', true), row(CA_INTENT_ROW), row(CA_BID_ROW), row('Deed recorded')];
  it('the row: no nested parenthesis, no unnamed exception', () => {
    const g = dateGuide({ state: 'CA', kind: 'trustee' }).find((x) => x.what === CA_INTENT_ROW)!;
    expect(g.when).toMatch(/^For a home of 1–4 units\. From January 1, 2027, only one sold under a first deed of trust or mortgage\. Ends at 5 p\.m\. on the 15th day after the sale/);
    // (calows2, CA9 CC F2: both versions' subdivisions.)
    expect(g.missed).toBe('If none gives notice or bids in time, the sale is final and your win stands (Civil Code 2924m(b)(1) for a sale from January 1, 2027; 2924m(c)(2) for an earlier sale).');
  });
  it('during the window the stage waits; after it, it asks the trustee; once handled, recording is next', () => {
    const r = seed({ id: 'd1', kind: 'trustee', stage: 'contract' }, trustee(), '2027-01-12');
    expect(stageLabel('contract', r.d)).toBe('Won: paid, waiting out the 15-day window');
    const after = seed({ id: 'd2', kind: 'trustee', stage: 'contract' }, trustee(), '2027-01-27');
    expect(stageLabel('contract', after.d)).toBe('Won: paid, ask the trustee whether it’s final');
    expect(after.t.produces).toBe('the trustee’s written answer, kept with its records. With no eligible bid or notice, mark it handled, and the deed steps come next');
    expect((after.t.produces.match(/If none did/g) ?? []).length).toBe(0);
    const done = press(after, 'No eligible bidder gave notice in time: mark it handled');
    expect(stageLabel('contract', done.d)).toBe('Won: paid, recording next');
  });
  it('Nevada trustee: unchanged', () => {
    const nv = seed({ id: 'd3', kind: 'trustee', stage: 'contract', state: 'NV', county: 'Clark' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Deed recorded')], '2026-12-05');
    expect(stageLabel('contract', nv.d)).toBe('Won: paid, recording next');
  });
});

describe('CL8-6: no lien certificates in California views', () => {
  const hint = (c: ReturnType<typeof findDealsConfig>) => c.questions.find((q) => q.key === 'buy')!.options.find((o) => o.value === 'auction')!.hint;
  it('the narrow-down questions', () => {
    for (const c of [findDealsConfig('CA'), searchConfig('CA'), guidesConfig('CA'), practiceConfig(true, 'CA')]) expect(hint(c)).toBe('Tax, foreclosure, sheriff, HOA and IRS sales');
    for (const c of [findDealsConfig('NV'), findDealsConfig(), searchConfig('AZ'), guidesConfig(null), practiceConfig(true, 'TX')]) expect(hint(c)).toBe('Tax, foreclosure, sheriff, HOA and IRS sales, and lien certificates where a county sells them');
  });
  it('the forced-sales lesson', () => {
    const t = 'Our step-by-step guides walk you through each kind of sale in your state, from the notice to the deed (or, for lien certificates, to being repaid).';
    expect(oneState(t, 'CA')).not.toContain('lien certificates');
    expect(oneState(t, 'NV')).toContain('(or, for lien certificates, to being repaid)');
    expect(oneState(t, 'AZ')).toContain('(or, for lien certificates, to being repaid)');
  });
});

describe('CL8-7: Live tax sales in California points to the California tax guide, not an empty search', () => {
  const page = (st: string) => { fresh(st); Object.assign(globalThis, { window: Object.assign(globalThis.window ?? {}, { location: { hash: '#/live', pathname: '/', search: '' } }) }); return renderToStaticMarkup(createElement(LivePage)); };
  it('CA: the guide tile; NV keeps the sample listings', () => {
    const ca = page('CA');
    expect(ca).toContain('href="#/playbooks/catax"');
    expect(ca).toContain('California tax sale guide');
    expect(ca).not.toContain('Sample tax-sale listings');
    const nv = page('NV');
    expect(nv).toContain('Sample tax-sale listings');
    expect(nv).not.toContain('California tax sale guide');
  });
});

describe('CL8-8: three phrases rewritten plainly', () => {
  it('HomeSteps and the IRS transfer tax (California guides)', () => {
    // (calows2, CL9-8: the third exclusion named, and the 2-to-4-unit question.)
    expect(JSON.stringify(playbookByKey('careo'))).toContain('First Look doesn’t cover multi-family homes, vacant land or homes with known extreme environmental conditions, so investors can offer on those as soon as they’re listed.');
    expect(JSON.stringify(playbookByKey('careo'))).not.toContain('left out');
    expect(JSON.stringify(playbookByKey('cairs'))).toContain('The government exemption covers deeds to a government agency, not deeds from one (R&T 11922), so expect transfer tax on your IRS deed*; confirm the amount with the county recorder.');
  });
  it('business assets: California names its assignment process; other states keep the shared line', () => {
    const where = (st: string) => { fresh(st); return renderToStaticMarkup(createElement('div', null, BUSINESS_SECTIONS.find((s) => s.key === 'where')!.content())); };
    expect(where('CA')).toContain('In California a business can also make an assignment for the benefit of creditors, a private process, not a court sale (see the list below).');
    expect(where('CA')).not.toContain('its line covers that too');
    expect(where('AZ')).toContain('its line covers that too');
  });
});

describe('CL8-9: Analyze’s “Before you commit” names the real wait for California trustee and tax deals', () => {
  const box = (kind: string) => { fresh('CA'); return renderToStaticMarkup(createElement(BeforeYouCommit, { plan: 'flip', state: 'CA', saleKind: kind })); };
  it('trustee: the 2924m wait; tax: R&T 3707; neither asks about a redemption right', () => {
    const t = box('trustee');
    expect(t).toContain('the 2924m wait:');
    // (calows2, CL9-1: worded for the plan.)
    expect(t).toContain('Add those weeks (about half a month to 1½ months) to Months to fix and sell, not to Redemption wait.');
    expect(t).not.toContain('Any right to buy it back');
    const x = box('taxSale');
    expect(x).toContain('R&amp;T 3707');
    expect(x).not.toContain('Any right to buy it back');
    // (calows3, CL10-5: a California court sale now asks the notice-of-sale question instead of the generic line.)
    expect(box('court')).toContain('Whether the notice of sale says the sale is subject to redemption</strong> (CCP 729.010)');
  });
  it('other states: unchanged', () => {
    fresh('AZ');
    // (xs1, E8: Arizona's own rule, A.R.S. 33-811(E).)
    expect(renderToStaticMarkup(createElement(BeforeYouCommit, { plan: 'flip', state: 'AZ', saleKind: 'trustee' }))).toContain('No owner buy-back after an Arizona trustee’s sale:</strong> the trustee’s deed conveys the title “absolute without right of redemption” (A.R.S. 33-811(E)).');
  });
});
