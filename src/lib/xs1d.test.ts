import { describe, expect, it, vi } from 'vitest';
import { checklistFor, loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_LAND_ROW, CA_TDS_REO_ROW, CA_TDS_ROW, calendarRows, dateGuide, EMPTY_PACKET, loadPacket, savePacket, suggestedDates, windowEnded, type PacketData } from './dealPacket';
import { dealNextTask } from './dealStage';
import { DOC_GUIDES } from './docGuides';
import { STATE_GUIDES } from './stateGuides';

// X1d: the seller's disclosure on offers (CA, TX, AZ) and the Arizona and Utah HOA foreclosure guidance, by each state's law.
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
const COUNTY: Record<string, string> = { NV: 'Clark', CA: 'Los Angeles', AZ: 'Maricopa', UT: 'Salt Lake', TX: 'Harris' };
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string) => {
  const clock = `${day}T19:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', deal.state);
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  const now = new Date(clock); const dd = loadDeals()[0]; const p = loadPacket(`analyzed:${d.id}`);
  return { d: dd, p, now, t: dealNextTask(dd, p, now) };
};
const offerDates = (tail: Row[]): Row[] => [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), ...tail, row('Closing', '2027-01-30', false, 'Escrow')];
const ids = (d: Pick<Deal, 'state' | 'kind' | 'plan'>) => checklistFor({ county: COUNTY[d.state], ...d }).flatMap((g) => g.items);
const item = (d: Pick<Deal, 'state' | 'kind' | 'plan'>, id: string) => ids(d).find((x) => x.id === id);
const OFFERS = ['listing', 'reo', 'short'] as const;

describe('item 1: Nevada’s seller’s disclosure row and its NRS 113.150 note stay in Nevada', () => {
  it('the ended window and its record answer: Nevada only', () => {
    expect(windowEnded('Seller’s disclosure form due', 2, 'listing', 'NV')!.then).toContain('NRS 113.150(1)');
    for (const st of ['CA', 'AZ', 'UT', 'TX']) expect(windowEnded('Seller’s disclosure form due', 2, 'listing', st)).toBeNull();
    const nv = seed({ id: 'n', state: 'NV', kind: 'listing', stage: 'contract' }, offerDates([row('Seller’s disclosure form due', '2026-12-15', false, 'Seller')]), '2026-12-18');
    expect(nv.t.record?.row.what).toBe('Seller’s disclosure form didn’t arrive (ask your agent about cancelling before closing, NRS 113.150)*');
    const ca = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, offerDates([row('Seller’s disclosure form due', '2026-12-15', false, 'Seller')]), '2026-12-18');
    expect(JSON.stringify(ca.t)).not.toContain('NRS');
  });
  it('Nevada’s offer dates are unchanged', () => {
    for (const kind of OFFERS) expect(suggestedDates({ state: 'NV', kind })).not.toContain(CA_TDS_ROW);
    expect(suggestedDates({ state: 'NV', kind: 'listing' })).toEqual(['Offer accepted (Day 0)', 'Earnest money due', 'Inspection period ends', 'Seller’s disclosure form due', 'Defect cancellation deadline (if a defect is disclosed)', 'HOA resale package: cancel by (if in an HOA)', 'Appraisal deadline', 'Loan approval deadline', 'Closing']);
  });
});

describe('item 2: California’s Transfer Disclosure Statement (Civil Code 1102, 1102.2, 1102.3, 1102.13)', () => {
  it('listing and short sale: its own row after the inspection row, with the 3- or 5-day cancel right', () => {
    expect(suggestedDates({ state: 'CA', kind: 'listing' })).toEqual(['Offer accepted (Day 0)', 'Earnest money due', 'Inspection period ends', CA_TDS_ROW, 'Appraisal deadline', 'Loan approval deadline', 'Closing']);
    expect(suggestedDates({ state: 'CA', kind: 'short' })).toEqual(['Contract signed', 'Earnest money due', 'Lienholder approval deadline (from the short sale addendum)', 'Approval notice received (dates count from here)', 'Inspection period ends', CA_TDS_ROW, 'Loan approval deadline', 'Closing']);
    const g = dateGuide({ state: 'CA', kind: 'listing' }).find((x) => x.what === CA_TDS_ROW)!;
    expect(g.when).toContain('within 3 days after it’s handed to you, or 5 days after it’s mailed, or after it’s sent electronically if you and the seller agreed to handle the sale electronically (Civil Code 1102.3(c))');
    expect(g.missed).toContain('liable for your actual damages (Civil Code 1102.13)');
    expect(JSON.stringify(dateGuide({ state: 'CA', kind: 'listing' }))).not.toContain('NRS');
  });
  it('REO: often exempt (1102.2(c), (j)); Fannie Mae and Freddie Mac asterisked; the row may stay undated', () => {
    const g = dateGuide({ state: 'CA', kind: 'reo' }).find((x) => x.what === CA_TDS_REO_ROW)!;
    expect(g.when).toContain('(Civil Code 1102.2(c), (j))');
    expect(g.when).toContain('Whether a Fannie Mae or Freddie Mac resale is exempt is a legal question.*');
    const p = { ...EMPTY_PACKET, dates: [row(CA_TDS_REO_ROW)] };
    expect(calendarRows(p, 'contract').every((x) => !x.when)).toBe(true);
  });
  it('commercial plan: no TDS row; the checklist explains the 1-to-4-unit rule', () => {
    for (const kind of OFFERS) expect(suggestedDates({ state: 'CA', kind, plan: 'commercial' } as Deal)).not.toContain(CA_TDS_ROW);
    expect(item({ state: 'CA', kind: 'listing', plan: 'commercial' }, 'ca-commercial-tds')!.text).toContain('A building of 5 or more units isn’t covered');
    expect(item({ state: 'CA', kind: 'listing', plan: 'flip' }, 'ca-commercial-tds')).toBeUndefined();
  });
  it('its WINDOWS entry: California only; the cancel right worked out from the day received (X1e, CLX4-1, TX4-F3)', () => {
    expect(windowEnded(CA_TDS_ROW, 2, 'listing', 'NV')).toBeNull();
    const e = windowEnded(CA_TDS_REO_ROW, 1, 'reo', 'CA')!;
    expect(e.text).toBe('you recorded the Transfer Disclosure Statement as received 1 day ago');
    const r = seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'contract' }, offerDates([row('Inspection period ends', '2026-12-12', true), row(CA_TDS_ROW, '2026-12-15', false, 'Seller')]), '2026-12-18');
    expect(r.t.label).toContain('Decide whether to cancel 7 Elm St over its Transfer Disclosure Statement by Dec 18, 2026 if handed to you, or 5 days after mailing or electronic delivery. You recorded it as received on Dec 15, 2026. If it came after you signed your offer, you can cancel by written notice to the seller or the seller’s agent (Civil Code 1102.3(c)). The days count from when it’s delivered with the seller’s sections completed (and the seller’s agent’s, if the seller has one). Handed to you: 3 days, until Dec 18, 2026. Sent electronically'); // (X1k, CC10-5, CC10-7, CL10-10: how many days, the clock from completed delivery, shorter sentences) // (X1f, CLX5-3, CX5-F1; X1g, CX6-F1, CLX6-4)
    expect(r.t.tick?.label).toBe('Going ahead: mark it handled');
    expect(r.t.record?.label).toBe('It hasn’t come: note it, then ask my agent');
  });
  it('the Analyze checklist: ca-tds, ca-short-tds, ca-reo-disclosure', () => {
    expect(item({ state: 'CA', kind: 'listing', plan: 'flip' }, 'ca-tds')!.text).toContain('It can’t be waived, even in an as-is sale (Civil Code 1102(c), 1102.1(a)).');
    expect(item({ state: 'CA', kind: 'short', plan: 'rent' }, 'ca-short-tds')!.text).toContain('a short sale by the owner isn’t exempt');
    expect(item({ state: 'CA', kind: 'reo', plan: 'rent' }, 'ca-reo-disclosure')!.text).toContain('(Civil Code 1102.2(c), (j)); whether a Fannie Mae or Freddie Mac resale is exempt is a legal question.*');
    for (const st of ['NV', 'AZ', 'UT', 'TX'] as const) for (const kind of OFFERS) expect(ids({ state: st, kind, plan: 'rent' }).some((x) => x.id.startsWith('ca-'))).toBe(false);
  });
});

describe('item 3: Texas Seller’s Disclosure Notice (Property Code 5.008)', () => {
  it('the government exemption (5.008(e)(9)) on the date row', () => {
    for (const kind of OFFERS) expect(dateGuide({ state: 'TX', kind }).find((x) => x.what.startsWith('Seller’s Disclosure Notice'))!.when).toContain('and neither does a government agency such as HUD (5.008(e)(9))');
  });
  it('short sale and REO checklist items', () => {
    expect(item({ state: 'TX', kind: 'short', plan: 'flip' }, 'tx-short-disclosure')!.text).toContain('within 7 days after you receive it (5.008(f))');
    expect(item({ state: 'TX', kind: 'reo', plan: 'flip' }, 'tx-reo-disclosure')!.text).toContain('(Property Code 5.008(e)(4), (9))');
    expect(item({ state: 'TX', kind: 'reo', plan: 'commercial' }, 'tx-reo-disclosure')).toBeUndefined();
  });
});

describe('item 4: Arizona, no general disclosure row; the land affidavit (A.R.S. 33-422)', () => {
  it('a conditional affidavit row on every offer, undated allowed, no Nevada or general disclosure row', () => {
    for (const kind of OFFERS) {
      const names = suggestedDates({ state: 'AZ', kind });
      expect(names).toContain(AZ_LAND_ROW);
      expect(names.some((n) => /^Seller’s disclosure/i.test(n))).toBe(false);
    }
    const g = dateGuide({ state: 'AZ', kind: 'listing' }).find((x) => x.what === AZ_LAND_ROW)!;
    expect(g.when).toContain('Ask your agent whether yours qualifies.*');
    expect(g.missed).toContain('within 5 days after it’s given to you (A.R.S. 33-422(D))');
    expect(calendarRows({ ...EMPTY_PACKET, dates: [row(AZ_LAND_ROW)] }, 'contract').length).toBe(1);
  });
  it('az-disclosure and the documents guide: no general form*', () => {
    expect(item({ state: 'AZ', kind: 'listing', plan: 'flip' }, 'az-disclosure')!.text).toContain('No Arizona law requires a general seller’s disclosure form for a home resale; the form many Arizona purchase contracts call for is a contract term, so check your contract for its deadline.*');
    expect(DOC_GUIDES.find((g) => g.key === 'disclosure')!.from).toContain('In Arizona, no state law requires a general seller’s disclosure form for a home resale;* a seller must disclose known soil remediation (A.R.S. 33-434.01)');
  });
});

describe('item 5: Arizona and Utah HOA foreclosures in Analyze a deal', () => {
  const guide = (k: string) => STATE_GUIDES.find((g) => g.key === k)!;
  it('azhoa: the at-a-glance row and the sale type in the bid step', () => {
    const g = guide('azhoa');
    expect(g.glance.find((x) => x.label === 'In Analyze a deal')!.value).toContain('Pick “Sheriff’s or court sale”');
    expect(g.steps.find((s) => s.title === 'Set your maximum bid')!.detail).toContain('(Fix and flip, sale type “Sheriff’s or court sale”)');
  });
  it('uthoa: the at-a-glance row and both sale types in the bid step', () => {
    const g = guide('uthoa');
    expect(g.glance.find((x) => x.label === 'In Analyze a deal')!.value).toContain('pick “Trustee sale (foreclosure auction)”: no right of redemption');
    expect(g.steps.find((s) => s.title === 'Set your maximum bid')!.detail).toContain('whichever the notice shows');
  });
  it('the court and trustee checklists link the guides', () => {
    expect(item({ state: 'AZ', kind: 'court', plan: 'flip' }, 'az-hoa-court')!.href).toBe('#/playbooks/azhoa');
    expect(item({ state: 'UT', kind: 'court', plan: 'flip' }, 'ut-hoa-court')!.href).toBe('#/playbooks/uthoa');
    expect(item({ state: 'UT', kind: 'trustee', plan: 'flip' }, 'ut-hoa-trustee')!.href).toBe('#/playbooks/uthoa');
    expect(item({ state: 'AZ', kind: 'trustee', plan: 'flip' }, 'az-hoa-court')).toBeUndefined();
  });
});
