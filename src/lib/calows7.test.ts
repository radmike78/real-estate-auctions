import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_COURT_PAID_NO, CA_COURT_PAID_YES, CA_COURT_RED_NO, CA_COURT_RED_YES, caCourtConflict, caCourtPaidAnswer, caCourtThreeMonthNote, dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, rentWaitNote, savePacket, type PacketData } from './dealPacket';
import areaPickerSource from '../components/AreaPicker.tsx?raw';
import { DEED_AFTER_WAIT, dealNextTask, lawRedemptionEnd, stageTasks } from './dealStage';
import TaskActions from '../components/TaskActions';
import { BeforeYouCommit } from '../components/CalculatorPage';

// calows7: LOW batch 7 (round CA-15). CL15-2 (the header's area button), T15-F1 ("No" drops the follow-up's answer rows),
// T15-F2, C15-F1 and CL15-3 (the 3-month/1-year wording names the certificate of sale), CL15-1 (no Fix and sell pointer
// on rent or commercial), CL15-4 (the answered period, stated) and CL15-5 ("once you've paid").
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
const UNPAID = 'It didn’t, or I’m not sure: keep 1 year';
const proceeds = (r: { rows: string[] }) => r.rows.filter((x) => x.startsWith('Sale proceeds'));
const unpaidWon = (): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01'), row('Certificate of sale recorded'), row(RED), row(DEED_AFTER_WAIT)];

describe('CL15-2: the header never scrolls sideways with a long city name', () => {
  // (The CSS rule itself is checked in scripts/layout.test.ts, which reads the stylesheet.)
  it('a cut name gets its full name as a tooltip, and the label always has it', () => {
    const tsx = areaPickerSource;
    expect(tsx).toContain('title={cut || (short && !!parts.short) || (!!area && (code || codeShown)) ? label : undefined}'); // (calows11, CL19-1: also while just the state's two letters show) // (calows8, CL16-5: also while shortened)
    expect(tsx).toContain('setCut(el.scrollWidth > el.clientWidth + 1);');
    expect(tsx).toContain('aria-label={area ? `Your area: ${areaLabel(area)}. Change` : \'Choose your area\'}');
  });
});

describe('T15-F1: “No” on the notice of sale drops the follow-up’s answer rows', () => {
  for (const plan of ['rent', 'commercial'] as const) for (const first of [PAID, UNPAID]) it(`${plan}, after “${first}”`, () => {
    let r = press(press(seed({ id: 'a1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('a1', 12)), YES), first);
    expect(proceeds(r)).toEqual([first === PAID ? CA_COURT_PAID_YES : CA_COURT_PAID_NO]);
    // (The reader takes the "Yes" back by un-ticking it: the question returns; they answer "No".)
    untick('a1', CA_COURT_RED_YES);
    r = read('a1', DAY);
    expect(r.t.key).toBe('ca-court-redemption');
    r = press(r, NO);
    expect(proceeds(r)).toEqual([]);
    expect(r.rows).toContain(CA_COURT_RED_NO);
    expect(r.rows).not.toContain(CA_COURT_RED_YES);
    expect(dealPacketText(r.d, r.p, r.now)).not.toContain('Sale proceeds');
    // (Answering "Yes" again asks the follow-up afresh instead of bringing back the old answer.)
    untick('a1', CA_COURT_RED_NO);
    r = press(read('a1', DAY), YES);
    expect(caCourtPaidAnswer('a1')).toBe('');
    expect(r.t.key).toBe('ca-court-paid');
  });
  it('a row the reader made theirs (their own Who, or added by them) stays', () => {
    let r = press(press(seed({ id: 'b1', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('b1', 12)), YES), PAID);
    setWho('b1', CA_COURT_PAID_YES, 'Deputy Ruiz, by phone');
    untick('b1', CA_COURT_RED_YES);
    r = press(read('b1', DAY), NO);
    expect(proceeds(r)).toEqual([CA_COURT_PAID_YES]);
    const own = { ...row(CA_COURT_PAID_NO, '2026-12-04', true, 'Me'), own: true };
    r = seed({ id: 'b2', kind: 'court', stage: 'contract', plan: 'rent' }, [...courtWon(), own], '2026-12-05', numbers('b2', 12));
    r = press(r, NO);
    expect(proceeds(r)).toEqual([CA_COURT_PAID_NO]);
  });
  it('the “No” button is the only one that carries it; flip and Nevada are unchanged', () => {
    const r = seed({ id: 'c1', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('c1', 12));
    expect(r.t.tick?.dropsAnswers?.map((x) => x.row)).toEqual([CA_COURT_PAID_YES, CA_COURT_PAID_NO]);
    expect(r.t.record).not.toHaveProperty('dropsAnswers');
    const n = seed({ id: 'c2', kind: 'court', stage: 'contract', plan: 'rent', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05', numbers('c2', 12));
    for (const s of ['contract', 'closed', 'owned'] as const) expect(stageTasks(n.d, s, n.p, n.now).some((t) => !!t.tick?.dropsAnswers)).toBe(false);
  });
});

describe('T15-F2, C15-F1 and CL15-3: the 3-month/1-year wording', () => {
  const note = (id: string) => { const q = read(id, DAY); return caCourtThreeMonthNote(q.d, q.p, '2027-03-01', lawRedemptionEnd(q.d, q.p)); };
  it('the typed-date note follows when the packet asks', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      seed({ id: 'n1', kind: 'court', stage: 'researching', plan }, [row('Sale day', '2026-12-01'), row(RED)], '2026-12-05', numbers('n1', 12));
      typeEnd('n1', '2027-03-01');
      expect(note('n1')).toBe('These steps count the redemption period to Dec 1, 2027, 1 year after the Sale day, so this date is earlier. It’s 3 months only if the sale’s proceeds covered the debt with interest and costs (CCP 729.030). The deal packet asks what the notice of sale says once you’ve won and paid, then whether the sale paid the debt. If the date here is a mistake, change it.'); // (calows8, CL16-4)
      seed({ id: 'n2', kind: 'court', stage: 'contract', plan }, unpaidWon(), '2026-12-05', numbers('n2', 12));
      typeEnd('n2', '2027-03-01');
      expect(note('n2')).toContain('The deal packet asks what the notice of sale says once you’ve paid, then whether the sale paid the debt.'); // (calows8, CL16-4)
      seed({ id: 'n3', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('n3', 12));
      typeEnd('n3', '2027-03-01');
      expect(note('n3')).toContain('Answer the notice-of-sale question in Your next action first; if the sale is subject to redemption, the deal packet then asks whether the sale paid the debt.');
      // (After "Yes", and after "It didn't, or I'm not sure": the certificate of sale.)
      let r = press(read('n3', DAY), YES);
      expect(note('n3')).toContain('Your certificate of sale states which redemption period applies (CCP 729.040): if it says 3 months, answer “The sale paid the debt” when the deal packet asks (in Your next action), and the 3-month end applies.');
      r = press(r, UNPAID);
      expect(note('n3')).toContain(`You marked that you haven’t confirmed that (the “${CA_COURT_PAID_NO}” row). If your certificate of sale says 3 months (it states which redemption period applies, CCP 729.040), remove that row and answer again.`);
      expect(r.t.key).not.toBe('ca-court-paid');
    }
    // (Flip: the certificate, then “debt paid” in Fix and sell; before payment, said for when it comes.)
    seed({ id: 'n4', kind: 'court', stage: 'contract', plan: 'flip' }, unpaidWon(), '2026-12-05', numbers('n4', 12));
    typeEnd('n4', '2027-03-01');
    expect(note('n4')).toContain('The certificate of sale you get once you’ve paid states which redemption period applies (CCP 729.040): if it says 3 months, pick “debt paid” in Fix and sell, and the 3-month end applies.');
  });
  it('no “if the notice or your attorney confirms”, no “the end these steps count”, no “answer it in the deal packet”', () => {
    for (const plan of ['flip', 'rent', 'commercial'] as const) for (const stage of ['researching', 'contract', 'closed'] as const) {
      const r = seed({ id: 'w1', kind: 'court', stage, plan }, stage === 'researching' ? [row('Sale day', '2026-12-01'), row(RED)] : courtWon(), '2026-12-05', numbers('w1', 12));
      const texts = () => { typeEnd('w1', '2027-03-01'); return [guideRed('w1'), note('w1'), dealPacketText(read('w1', DAY).d, read('w1', DAY).p, r.now), ...stageTasks(read('w1', DAY).d, stage, read('w1', DAY).p, r.now).map((t) => `${t.label} ${t.produces}`)].join(' | '); };
      let all = texts();
      if (stage !== 'researching') { const q = press(read('w1', DAY), YES); all += texts(); if (plan !== 'flip') { press(q, UNPAID); all += texts(); } }
      expect(all).not.toMatch(/notice or your attorney confirms|the end these steps count|answer it in the deal packet|that it isn’t confirmed the sale/);
    }
  });
  it('the guide row: the certificate of sale, and its own sentences', () => {
    seed({ id: 'g1', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('g1', 12));
    expect(guideRed('g1')).toBe('Only if the notice of sale says the property is sold subject to the right of redemption (CCP 729.010(b)(1)): then 1 year after the sale, or 3 months if the sale’s proceeds covered the debt with interest and costs (CCP 729.030), and your certificate of sale states which (CCP 729.040). If the notice doesn’t say so, there’s no redemption period: the levying officer gives you a deed of sale once you’ve paid (CCP 701.660), and the plain deed steps follow. Answer the question in Your next action; if the sale is subject to redemption, the deal packet then asks whether the sale paid the debt.'); // (calows8, C16-F2, CL16-3, T16-F2)
    seed({ id: 'g2', kind: 'court', stage: 'researching', plan: 'flip' }, [row('Sale day', '2026-12-01'), row(RED)], '2026-12-05', numbers('g2', 12));
    expect(guideRed('g2')).toContain('(CCP 729.030), and the certificate of sale you get once you’ve won and paid states which (CCP 729.040); if it says 3 months, pick “debt paid” in Fix and sell. If the notice doesn’t say so,'); // (calows8, CL16-3)
    expect(guideRed('g2')).toContain('The deal packet asks what the notice of sale says once you’ve won and paid, in Your next action; or pick “No redemption” in Fix and sell and confirm it there with “I’ve checked the records”.'); // (calows8, C16-F2)
  });
  it('the follow-up question names the debt and the certificate; the asterisk stays only on who else can tell you', () => {
    const r = press(seed({ id: 'q1', kind: 'court', stage: 'contract', plan: 'rent' }, courtWon(), '2026-12-05', numbers('q1', 12)), YES);
    expect(r.t.key).toBe('ca-court-paid');
    expect(r.t.label).toBe('Find out whether 7 Elm St’s sale paid off the judgment it was held to collect: if the sale’s proceeds covered that debt with interest and costs, the redemption period is 3 months after the sale; if not, 1 year (CCP 729.030). The certificate of sale the levying officer gives you after payment states which period applies (CCP 729.040); if you don’t have it yet, the levying officer (usually the sheriff) or your attorney can tell you*'); // (calows8, CL16-1)
    expect(r.t.label.match(/\*/g)).toHaveLength(1);
  });
});

describe('CL15-1: the notice-answer conflict line on rent or commercial points nowhere it can’t go', () => {
  it('“Yes” against an unconfirmed “No redemption” pick; “No” against a redemption pick; flip unchanged', () => {
    const NUMS = { rent: 'your Keep and rent numbers', commercial: 'your commercial numbers' } as const;
    for (const plan of ['rent', 'commercial'] as const) {
      const r = press(seed({ id: 'k1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('k1', 0, { pick: 'none' })), YES);
      expect(caCourtConflict(r.d)).toBe(`Your answer here and your earlier Fix and sell pick disagree: you marked that the notice of sale says the sale is subject to redemption (CCP 729.010), but you picked “No redemption” earlier, in Fix and sell. These dates and steps follow your answer here, and ${NUMS[plan]} don’t use that pick, so you can leave it. If your answer is wrong, use Remove on the “Notice of sale: sold subject to redemption” row in the list above; the notice-of-sale question then comes back in Your next action, at the top of this page.`); // (calows8, CL16-2; calows9, CL17-2; calows10, CL18-1)
      const n = press(seed({ id: 'k2', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('k2', 3, { pick: 'caJudicialPaid' })), NO);
      expect(caCourtConflict(n.d)).toMatch(/^Your answer here and your earlier Fix and sell pick disagree: you marked that the notice of sale doesn’t say the sale is subject to redemption.*but you picked “Judicial foreclosure, debt paid: 3 months, \+10% a year” earlier, in Fix and sell\. These dates and steps follow your answer here, and (your Keep and rent numbers|your commercial numbers) don’t use that pick, so you can leave it\. If your answer is wrong, use Remove on the “Notice of sale: no redemption \(deed of sale\)” row in the list above; the notice-of-sale question then comes back in Your next action, at the top of this page\.$/); // (calows8, CL16-2; calows9, CL17-2)
      expect(dealPacketText(n.d, n.p, n.now)).not.toContain('in Fix and sell so the numbers agree');
    }
    const f = press(seed({ id: 'k3', kind: 'court', stage: 'contract', plan: 'flip' }, courtWon(), '2026-12-05', numbers('k3', 0, { pick: 'none' })), YES);
    expect(caCourtConflict(f.d)).toBe('Fix and sell disagrees with your answer: you marked that the notice of sale says the sale is subject to redemption (CCP 729.010), but its numbers (Analyze) use “No redemption”, the rule you picked there. These dates and steps follow the notice of sale; pick the redemption rule that applies in Fix and sell so the numbers agree, or, if the answer is wrong, use Remove on the “Notice of sale: sold subject to redemption” row in the list above; the notice-of-sale question then comes back in Your next action, at the top of this page.'); // (calows12, T20-F1)
  });
});

describe('CL15-4: once the follow-up is answered, Analyze states that period', () => {
  it('rent note and “Check these now that you won it”', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      let r = press(seed({ id: 'm1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('m1', 12)), YES);
      expect(rentWaitNote('CA', 'court', 'm1')).toContain('can redeem for 1 year, or 3 months if the sale paid the debt');
      expect(box('court', plan, 'CA', 'm1')).toContain('so the former owner can redeem for 1 year, or 3 months if the sale paid the debt with interest and costs (CCP 729.010, 729.030).');
      r = press(r, PAID);
      const w = rentWaitNote('CA', 'court', 'm1')!;
      expect(w).toBe('After a California court sale subject to redemption the former owner can redeem for 3 months, because you marked in the deal packet that the sale paid the debt with interest and costs (CCP 729.030), and the deed of sale comes only after that (CCP 729.080). Until then you’re entitled to the rents or the value of their use, but they come off what you’re repaid if someone redeems (CCP 729.060, 729.090).');
      expect(w).not.toMatch(/\) \(/);
      const b = box('court', plan, 'CA', 'm1').replace(/<\/?(a|span)\b[^>]*>/g, ''); // (calows14, CL22-3: compared without the links)
      expect(b).toContain('you marked in the deal packet that the notice of sale says the sale is subject to redemption, and that the sale paid the debt with interest and costs, so the former owner can redeem for 3 months (CCP 729.010, 729.030). You get a certificate of sale first (CCP 729.040). If the notice-of-sale answer is wrong, remove the “Notice of sale: sold subject to redemption” row in the deal packet’s Key dates; the notice-of-sale question then comes back in Your next action, at the top of the deal packet. If the answer on whether the sale paid the debt is wrong, remove the “Sale proceeds: covered the debt (3-month redemption)” row there; '); // (calows13, T21-F2)
      expect(b).not.toContain('1 year, or 3 months');
      r = press(press(seed({ id: 'm2', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('m2', 12)), YES), UNPAID);
      expect(rentWaitNote('CA', 'court', 'm2')).toContain('The deal packet plans for the longer period, 1 year, because you marked there that you haven’t confirmed the sale paid the debt with interest and costs (it’s 3 months if it did, CCP 729.030).'); // (calows8, C16-F1)
      expect(box('court', plan, 'CA', 'm2')).toContain('and that you haven’t confirmed the sale paid the debt with interest and costs, so the deal packet plans for the longer period, 1 year (it’s 3 months if it did; CCP 729.010, 729.030).'); // (calows8, C16-F1)
    }
    // (Nevada's note is unchanged.)
    seed({ id: 'm3', kind: 'court', stage: 'contract', plan: 'rent', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05', numbers('m3', 12));
    expect(rentWaitNote('NV', 'court', 'm3')).toMatch(/^After a Nevada sheriff’s sale the owner, or a creditor/);
  });
});

describe('CL15-5: “once you’ve paid” to a reader who has paid', () => {
  it('the notice-of-sale question and the checklist line', () => {
    for (const plan of ['flip', 'rent'] as const) {
      const r = seed({ id: 'p1', kind: 'court', stage: 'contract', plan }, courtWon(), '2026-12-05', numbers('p1', 12));
      expect(r.t.key).toBe('ca-court-redemption');
      expect(r.t.label).toContain('the levying officer gives you a deed of sale once you’ve paid, and the sale is final (CCP 701.660, 701.680)*');
      expect(box('court', plan, 'CA', 'p1')).toContain('gives you a deed of sale once you’ve paid (CCP 701.660).</li>');
      // (At the certificate stage too.)
      const c = seed({ id: 'p2', kind: 'court', stage: 'closed', plan }, courtWon(row('Certificate of sale recorded', '2026-12-03', true)), '2026-12-05', numbers('p2', 12));
      expect(stageTasks(c.d, 'closed', c.p, c.now).find((t) => t.key === 'ca-court-redemption')!.label).toContain('once you’ve paid, and the sale is final');
      // (Before the win, and won but unpaid: “once you pay”.)
      seed({ id: 'p3', kind: 'court', stage: 'researching', plan }, [row('Sale day', '2026-12-01')], '2026-12-05', numbers('p3', 12));
      expect(box('court', plan, 'CA', 'p3')).toContain('gives you a deed of sale once you pay (CCP 701.660).</li>');
      seed({ id: 'p4', kind: 'court', stage: 'contract', plan }, unpaidWon(), '2026-12-05', numbers('p4', 12));
      expect(box('court', plan, 'CA', 'p4')).toContain('gives you a deed of sale once you pay (CCP 701.660).</li>');
    }
  });
});
