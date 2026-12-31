import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { fileWords, CA_COURT_PAID_NO, CA_COURT_PAID_YES, CA_COURT_RED_YES, caCourtConflict, caCourtKeptRowNote, caCourtThreeMonthNote, dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, rentWaitNote, savePacket, type PacketData } from './dealPacket';
import areaPickerSource from '../components/AreaPicker.tsx?raw';
import { areaLabel, areaLabelParts } from './myArea';
import { DEED_AFTER_WAIT, dealNextTask, lawRedemptionEnd } from './dealStage';
import TaskActions from '../components/TaskActions';
import { BeforeYouCommit } from '../components/CalculatorPage';

// calows8: LOW batch 8 (round CA-16). CL16-5 (the header label keeps the state and "County"), C16-F1 (1 year is the
// packet's plan, not the law), C16-F2 + CL16-3 (the guide row by stage, said once), CL16-1 (the certificate may not have
// come yet), CL16-2 (the rent/commercial conflict line can be left), CL16-4 (no "(it asks then)"), T16-F1 (a kept
// "Sale proceeds" row gets its note) and T16-F2 ("once you've paid" to a reader who has paid).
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
const courtWon = (cert: Row = row('Certificate of sale recorded')): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), cert, row('Redemption period ends'), row(DEED_AFTER_WAIT)];
const DAY = '2026-12-05T19:00:00Z';
const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const YES = 'It says the sale is subject to redemption: mark it';
const RED = 'Redemption period ends';
const box = (kind: string, plan = 'flip', st = 'CA', dealId?: string) => { if (!dealId) fresh(st); return renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state: st as never, saleKind: kind, dealId })); };



const guideRed = (id: string) => dateGuide(loadDeals().find((x) => x.id === id)!).find((g) => g.what === RED)!.when ?? '';
const typeEnd = (id: string, when: string) => { const p = loadPacket(`analyzed:${id}`); savePacket(`analyzed:${id}`, { ...p, dates: p.dates.map((x) => (x.what === RED ? { ...x, when } : x)) }); };
const untick = (id: string, what: string) => { const p = loadPacket(`analyzed:${id}`); savePacket(`analyzed:${id}`, { ...p, dates: p.dates.map((x) => (x.what === what ? { ...x, resolved: false } : x)) }); };
const setWho = (id: string, what: string, who: string) => { const p = loadPacket(`analyzed:${id}`); savePacket(`analyzed:${id}`, { ...p, dates: p.dates.map((x) => (x.what === what ? { ...x, who } : x)) }); };
const PAID = 'The sale paid the debt: mark it (3 months)';
const UNPAID = 'It didn’t, or I’m not sure: use 1 year';
const unpaidWon = (): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01'), row('Certificate of sale recorded'), row(RED), row(DEED_AFTER_WAIT)];


const OPEN_PAID_RENT = 'Only if the notice of sale says the property is sold subject to the right of redemption (CCP 729.010(b)(1)): then 1 year after the sale, or 3 months if the sale’s proceeds covered the debt with interest and costs (CCP 729.030), and your certificate of sale states which (CCP 729.040). If the notice doesn’t say so, there’s no redemption period: the levying officer gives you a deed of sale once you’ve paid (CCP 701.660), and the plain deed steps follow. Answer the question in Your next action; if the sale is subject to redemption, the deal packet then asks whether the sale paid the debt.';

describe('CL16-5: the header label keeps the state and “County”', () => {
  it('splits the label into a name that may be cut and a rest that always shows', () => {
    const areas = [{ state: 'CA', city: 'Los Angeles', county: 'Los Angeles' }, { state: 'CA', county: 'San Bernardino' }, { state: 'NV', county: 'Carson City' }, { state: 'TX', county: 'Harris' }, { state: 'UT' }, { state: 'AZ', city: 'Village of Oak Creek (Big Park)', county: 'Yavapai' }] as const;
    for (const a of areas) { const p = areaLabelParts(a as never); expect(p.name + p.rest).toBe(areaLabel(a as never)); }
    expect(areaLabelParts({ state: 'CA', city: 'Los Angeles', county: 'Los Angeles' } as never)).toEqual({ name: 'Los Angeles', rest: ', CA' });
    expect(areaLabelParts({ state: 'CA', county: 'San Bernardino' } as never)).toEqual({ name: 'San Bernardino', rest: ' County, CA', short: { name: 'San Bernardino', rest: ' Co., CA', when: 'tight' } });
    expect(areaLabelParts({ state: 'NV', county: 'Carson City' } as never)).toEqual({ name: 'Carson City', rest: ', NV' });
    expect(areaLabelParts({ state: 'CA' } as never)).toEqual({ name: 'California', rest: '', short: { name: '', rest: 'CA', when: 'cut' } });
  });
  it('keeps the tooltip while cut or shortened, and the full aria-label', () => {
    const tsx = areaPickerSource;
    expect(tsx).toContain('title={cut || (short && !!parts.short) || (!!area && (code || codeShown)) ? label : undefined}'); // (calows11, CL19-1: also while just the state's two letters show)
    expect(tsx).toContain('setCut(el.scrollWidth > el.clientWidth + 1);'); // (calows9, T17-F1: the short form is worked out from the room)
    expect(tsx).toContain('aria-label={area ? `Your area: ${areaLabel(area)}. Change` : \'Choose your area\'}');
    // (The short form follows the room the header leaves the label (calows9, T17-F1), so the label can't flip back and forth.)
    expect(tsx).toContain('const hdr = el.closest(\'header\');');
  });
});

describe('C16-F1: “not sure” is the packet’s plan, not the law', () => {
  it('rent note and “Check these now that you won it”', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      press(press(seed({ id: 'm2', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('m2', 12)), YES), UNPAID);
      expect(rentWaitNote('CA', 'court', 'm2')).toBe('After a California court sale subject to redemption, the deed of sale comes only after the redemption period ends (CCP 729.080). The deal packet plans for the longer period, 1 year, because you marked there that you haven’t confirmed the sale paid the debt with interest and costs (it’s 3 months if it did, CCP 729.030). Until the period ends you’re entitled to the rents or the value of their use, but they come off what you’re repaid if someone redeems (CCP 729.060, 729.090).');
      const b = box('court', plan, 'CA', 'm2');
      expect(b).toContain('and that you haven’t confirmed the sale paid the debt with interest and costs, so the deal packet plans for the longer period, 1 year (it’s 3 months if it did; CCP 729.010, 729.030). You get a certificate of sale first (CCP 729.040).');
      expect(`${b} ${rentWaitNote('CA', 'court', 'm2')}`).not.toMatch(/can redeem for 1 year, because|so the former owner can redeem for 1 year \(/);
      // (The “paid” twin is unchanged.)
      press(press(seed({ id: 'm1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('m1', 12)), YES), PAID);
      expect(rentWaitNote('CA', 'court', 'm1')).toMatch(/^After a California court sale subject to redemption the former owner can redeem for 3 months, because you marked in the deal packet/);
    }
  });
});

describe('C16-F2, CL16-3 and T16-F2: the open “Redemption period ends” guide row', () => {
  it('by stage, with the no-redemption case once and the certificate only under “Only if”', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      seed({ id: 'g1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('g1', 12));
      expect(guideRed('g1')).toBe(OPEN_PAID_RENT);
      seed({ id: 'g2', kind: 'court', stage: 'contract', plan }, unpaidWon(), '2026-12-05', numbers('g2', 12));
      expect(guideRed('g2')).toBe('Only if the notice of sale says the property is sold subject to the right of redemption (CCP 729.010(b)(1)): then 1 year after the sale, or 3 months if the sale’s proceeds covered the debt with interest and costs (CCP 729.030), and the certificate of sale you get once you’ve paid states which (CCP 729.040). If the notice doesn’t say so, there’s no redemption period: the levying officer gives you a deed of sale once you pay (CCP 701.660), and the plain deed steps follow. The deal packet asks what the notice of sale says once you’ve paid, then whether the sale paid the debt.');
      seed({ id: 'g3', kind: 'court', stage: 'researching', plan }, [row('Sale day', '2026-12-01'), row(RED)], '2026-12-05', numbers('g3', 12));
      expect(guideRed('g3')).toContain('and the certificate of sale you get once you’ve won and paid states which (CCP 729.040). If the notice doesn’t say so, there’s no redemption period: the levying officer gives you a deed of sale once you pay (CCP 701.660), and the plain deed steps follow. The deal packet asks what the notice of sale says once you’ve won and paid, then whether the sale paid the debt.');
      seed({ id: 'g4', kind: 'court', stage: 'closed', plan }, courtWon(row('Certificate of sale recorded', '2026-12-03', true)), '2026-12-05', numbers('g4', 12));
      expect(guideRed('g4')).toBe(OPEN_PAID_RENT);
      for (const id of ['g1', 'g2', 'g3', 'g4']) {
        seed({ id, kind: 'court', stage: id === 'g3' ? 'researching' : id === 'g4' ? 'closed' : 'contract', plan }, id === 'g3' ? [row('Sale day', '2026-12-01'), row(RED)] : id === 'g2' ? unpaidWon() : courtWon(), '2026-12-05', numbers(id, 12));
        expect(guideRed(id).match(/If the notice doesn’t say so/g)).toHaveLength(1);
        expect(guideRed(id)).not.toMatch(/\. (The|Your) certificate of sale|\(it asks then\)/);
      }
    }
  });
  it('flip keeps its Fix and sell pointers, by stage', () => {
    seed({ id: 'f1', kind: 'court', stage: 'researching', plan: 'flip' }, [row('Sale day', '2026-12-01'), row(RED)], '2026-12-05', numbers('f1', 12));
    expect(guideRed('f1')).toBe('Only if the notice of sale says the property is sold subject to the right of redemption (CCP 729.010(b)(1)): then 1 year after the sale, or 3 months if the sale’s proceeds covered the debt with interest and costs (CCP 729.030), and the certificate of sale you get once you’ve won and paid states which (CCP 729.040); if it says 3 months, pick “debt paid” in Fix and sell. If the notice doesn’t say so, there’s no redemption period: the levying officer gives you a deed of sale once you pay (CCP 701.660), and the plain deed steps follow. The deal packet asks what the notice of sale says once you’ve won and paid, in Your next action; or pick “No redemption” in Fix and sell and confirm it there with “I’ve checked the records”.');
    seed({ id: 'f2', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('f2', 12));
    expect(guideRed('f2')).toContain('once you’ve paid (CCP 701.660), and the plain deed steps follow. Answer the question in Your next action, or pick “No redemption” in Fix and sell and confirm it there with “I’ve checked the records”.');
  });
});

describe('CL16-1: the follow-up question doesn’t assume the certificate has come', () => {
  it('names who gives it, and who to ask before it comes; one asterisk', () => {
    const r = press(seed({ id: 'q1', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('q1', 12)), YES);
    expect(r.t.key).toBe('ca-court-paid');
    expect(r.t.label).toBe('Find out whether 7 Elm St’s sale paid off the judgment it was held to collect: if the sale’s proceeds covered that debt with interest and costs, the redemption period is 3 months after the sale; if not, 1 year (CCP 729.030). The certificate of sale the levying officer gives you after payment states which period applies (CCP 729.040); if you don’t have it yet, the levying officer (usually the sheriff) or your attorney can tell you*');
    expect(r.t.label.match(/\*/g)).toHaveLength(1);
  });
});

describe('CL16-2: the rent/commercial conflict line says the old pick can be left', () => {
  it('both conflict lines; flip unchanged', () => {
    // (calows9, CL17-2: the line now names the plan's numbers and the exact answer row.)
    const LEAVE_OF = (plan: 'rent' | 'commercial', row: string) => `These dates and steps follow your answer here, and ${plan === 'rent' ? 'your Keep and rent numbers' : 'your commercial numbers'} don’t use that pick, so you can leave it. If your answer is wrong, use Remove on the “${row}” row in the list above; the ${row === CA_COURT_PAID_YES || row === CA_COURT_PAID_NO ? 'question on whether the sale paid the debt' : 'notice-of-sale question'} then comes back in Your next action, at the top of this page.`;
    // (calows10, CL18-1: the download has its own wording, with no “here” and no Remove button.)
    const FILE_OF = (plan: 'rent' | 'commercial', row: string) => `These dates and steps follow your answer in the deal packet, and ${plan === 'rent' ? 'your Keep and rent numbers' : 'your commercial numbers'} don’t use that pick, so you can leave it. If your answer is wrong, remove the “${row}” row in the deal packet’s Key dates; the ${row === CA_COURT_PAID_YES || row === CA_COURT_PAID_NO ? 'question on whether the sale paid the debt' : 'notice-of-sale question'} then comes back in Your next action.`;
    for (const plan of ['rent', 'commercial'] as const) {
      let LEAVE = LEAVE_OF(plan, 'Notice of sale: sold subject to redemption');
      let r = press(seed({ id: 'k1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('k1', 0, { pick: 'none' })), YES);
      expect(caCourtConflict(r.d)).toBe(`Your answer here and your earlier Fix and sell pick disagree: you marked that the notice of sale says the sale is subject to redemption (CCP 729.010), but you picked “No redemption” earlier, in Fix and sell. ${LEAVE}`);
      expect(dealPacketText(r.d, r.p, r.now)).toContain(fileWords(FILE_OF(plan, 'Notice of sale: sold subject to redemption'))); // (X1l, T11-2: the download's own pointer, NEXT ACTION above)
      LEAVE = LEAVE_OF(plan, 'Sale proceeds: not confirmed to cover the debt (1-year redemption)');
      r = press(press(seed({ id: 'k4', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('k4', 3, { pick: 'caJudicialPaid' })), YES), UNPAID);
      expect(caCourtConflict(r.d)).toMatch(new RegExp(`^Your answer here and your earlier Fix and sell pick disagree: you marked that you haven’t confirmed .* earlier, in Fix and sell\\. ${LEAVE.replace(/[.()]/g, '\\$&')}$`));
    }
    const f = press(seed({ id: 'k3', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('k3', 0, { pick: 'none' })), YES);
    expect(caCourtConflict(f.d)).toBe('Fix and sell disagrees with your answer: you marked that the notice of sale says the sale is subject to redemption (CCP 729.010), but its numbers (Analyze) use “No redemption”, the rule you picked there. These dates and steps follow the notice of sale; pick the redemption rule that applies in Fix and sell so the numbers agree, or, if the answer is wrong, use Remove on the “Notice of sale: sold subject to redemption” row in the list above; the notice-of-sale question then comes back in Your next action, at the top of this page.'); // (calows12, T20-F1)
  });
});

describe('CL16-4 and T16-F2: no “(it asks then)”, and “once you’ve paid” once paid', () => {
  const note = (id: string) => { const q = read(id, DAY); return caCourtThreeMonthNote(q.d, q.p, '2027-03-01', lawRedemptionEnd(q.d, q.p)); };
  it('the typed-date note and the Analyze rent note', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      seed({ id: 'n1', kind: 'court', stage: 'researching', plan }, [row('Sale day', '2026-12-01'), row(RED)], '2026-12-05', numbers('n1', 12));
      typeEnd('n1', '2027-03-01');
      expect(note('n1')).toContain('The deal packet asks what the notice of sale says once you’ve won and paid, then whether the sale paid the debt. If the date here is a mistake, change it.');
      expect(rentWaitNote('CA', 'court', 'n1')).toMatch(/If the notice doesn’t say so, the levying officer gives you a deed of sale once you pay \(CCP 701\.660\): the deal packet asks about the notice of sale once you’ve won and paid\.$/);
      expect(`${note('n1')} ${rentWaitNote('CA', 'court', 'n1')}`).not.toContain('(it asks then)');
      seed({ id: 'n2', kind: 'court', stage: 'contract', plan }, unpaidWon(), '2026-12-05', numbers('n2', 12));
      typeEnd('n2', '2027-03-01');
      expect(note('n2')).toContain('The deal packet asks what the notice of sale says once you’ve paid, then whether the sale paid the debt.');
      expect(rentWaitNote('CA', 'court', 'n2')).toMatch(/once you pay \(CCP 701\.660\): the deal packet asks about the notice of sale once you’ve paid\.$/);
      expect(`${note('n2')} ${rentWaitNote('CA', 'court', 'n2')}`).not.toContain('(it asks then)');
      seed({ id: 'n3', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('n3', 12));
      expect(rentWaitNote('CA', 'court', 'n3')).toMatch(/once you’ve paid \(CCP 701\.660\): answer the notice-of-sale question in the deal packet\.$/);
      seed({ id: 'n4', kind: 'court', stage: 'owned', plan }, courtWon(row('Certificate of sale recorded', '2026-12-03', true)), '2026-12-05', numbers('n4', 12));
      expect(rentWaitNote('CA', 'court', 'n4') ?? '').not.toContain('once you pay');
    }
  });
  it('the “No owner buy-back” line', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      press(seed({ id: 'o1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('o1', 12)), NO);
      expect(box('court', plan, 'CA', 'o1')).toContain('so the levying officer gives you a deed of sale once you’ve paid (CCP 701.660).');
      // (Not yet paid: a “No redemption” confirmed in Fix and sell before the win.)
      seed({ id: 'o2', kind: 'court', stage: 'researching', plan }, [row('Sale day', '2026-12-01')], '2026-12-05', numbers('o2', 0, { pick: 'none', checked: true }));
      expect(box('court', plan, 'CA', 'o2')).toContain('so the levying officer gives you a deed of sale once you pay (CCP 701.660).');
    }
  });
});

describe('T16-F1: a kept “Sale proceeds” row after “No” gets its note', () => {
  it('a Who the reader typed; not their own rows; not before “No”; not Nevada', () => {
    for (const [first, rowName] of [[PAID, CA_COURT_PAID_YES], [UNPAID, CA_COURT_PAID_NO]] as const) {
      const r0 = press(press(seed({ id: 't1', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('t1', 12)), YES), first);
      setWho('t1', rowName, 'Sheriff Dept clerk');
      const kept0 = loadPacket('analyzed:t1').dates.find((x) => x.what === rowName)!;
      expect(caCourtKeptRowNote(r0.d, kept0)).toBe('');
      untick('t1', CA_COURT_RED_YES);
      const r = press(read('t1', DAY), NO);
      const kept = r.p.dates.find((x) => x.what === rowName)!;
      expect(caCourtKeptRowNote(r.d, kept)).toBe('There’s no redemption period on this sale, so this row no longer applies to it. It’s kept because you filled in who handles it (“Sheriff Dept clerk”); remove it if you no longer need it.');
      expect(caCourtKeptRowNote(r.d, { ...kept, own: true })).toBe('');
      // (A row the site wrote, with its own Who: no “you filled in”.)
      expect(caCourtKeptRowNote(r.d, { ...kept, who: rowName === CA_COURT_PAID_YES ? 'The levying officer or my attorney' : 'Me' })).toBe('There’s no redemption period on this sale, so this row no longer applies to it. Remove it if you no longer need it.');
    }
    const n = seed({ id: 't2', kind: 'court', stage: 'contract', plan: 'rent', state: 'NV', county: 'Clark' }, [...courtWon(), row(CA_COURT_PAID_YES, '2026-12-04', true, 'Sheriff Dept clerk')], '2026-12-05', numbers('t2', 12));
    expect(caCourtKeptRowNote(n.d, n.p.dates.find((x) => x.what === CA_COURT_PAID_YES)!)).toBe('');
  });
});
