import { beforeEach, describe, expect, it } from 'vitest';
import type { Deal } from './analyze';
import { teamRolesFor, cleanPacket, savedNumbers, dealPacketText, EMPTY_PACKET, flipBudget, flipBudgetLine, loadPacket, nextAction, nextDate, packetSections, savePacket, suggestedDates, dateGuide } from './dealPacket';
import { saveLog, cleanLog } from './evidence';
import { stageTasks } from './dealStage';
import { dealNumbers } from './propertyPacket';
import { cashNeededAtBid, maxSafeBid, offerInputs, profitAtBid, redemptionOutcome, sanitizeInputs, BLANK_INPUTS } from './bidCalc';

// Numbers a test stores for a deal's calculator count as typed by the reader (as they would be in the app), unless the
// test stores its own typed list.
class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) {
    this.m.set(k, v);
    if (/^fsf\.(calc\.(rent|commercial)\.|bid\.analyzed-)[A-Za-z0-9_-]+\.v1$/.test(k) && !this.m.has(`${k}.typed.v1`)) {
      try { this.m.set(`${k}.typed.v1`, JSON.stringify(Object.keys(JSON.parse(v) as object))); } catch { /* not JSON */ }
    }
  }
  removeItem(k: string) { this.m.delete(k); }
}

const deal: Deal = { id: 'd1', name: '12 Test St', state: 'TX', county: 'Travis', kind: 'listing', plan: 'rent', notes: '', done: [], updatedAt: '2026-10-06T00:00:00Z' };
const now = new Date(2026, 9, 6, 12); // Local calendar day, matching deadline calculations in any test timezone.

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
});

describe('the deal packet', () => {
  it('cleans stored packets so bad data can’t break the page', () => {
    expect(cleanPacket(null)).toEqual(EMPTY_PACKET);
    const p = cleanPacket({ fit: 'maybe', dates: [{ when: 'soon', what: 'x'.repeat(500) }], earnest: -5, qa: 'nope' });
    expect(p.fit).toBe('');
    expect(p.dates[0].when).toBe('');
    expect(p.dates[0].what.length).toBe(200);
    expect(p.earnest).toBe(0);
    expect(p.qa).toEqual([]);
  });

  it('suggests the dates each kind of sale needs, in the state’s words', () => {
    expect(suggestedDates({ kind: 'listing', state: 'TX' }).join(' ')).toMatch(/Option period ends/);
    expect(suggestedDates({ kind: 'listing', state: 'NV' }).join(' ')).toMatch(/Inspection period ends/);
    expect(suggestedDates({ kind: 'taxSale', state: 'TX' })).toContain('Redemption period ends');
    expect(suggestedDates({ kind: 'court', state: 'TX' })).not.toContain('Redemption period ends');
    // Owners can't redeem after a tax sale in Nevada, California, Utah or Arizona.
    for (const state of ['NV', 'CA', 'UT', 'AZ'] as const) expect(suggestedDates({ kind: 'taxSale', state })).not.toContain('Redemption period ends');
    expect(suggestedDates({ kind: 'short', state: 'TX' }).join(' ')).toMatch(/approval/i);
  });

  it('lists the Texas contract deadlines from the TREC forms, with short sales counted from the Amended Effective Date', () => {
    const find = (kind: Deal['kind'], re: RegExp) => dateGuide({ kind, state: 'TX' }).find((g) => re.test(g.what));
    for (const kind of ['listing', 'reo', 'short'] as const) {
      // Seller's Disclosure Notice (20-19, 7B(2)), HOA subdivision information (36-11, A) and title objections (20-19, 6D).
      expect(find(kind, /Seller’s Disclosure Notice due \(only if box 7B\(2\) is checked\)/)?.why).toMatch(/7B/);
      expect(find(kind, /HOA subdivision information due \(only with the HOA addendum\)/)?.when).toMatch(/3 days after you receive it/);
      expect(find(kind, /^Title objections due$/)?.missed).toMatch(/Schedule C/);
      expect(find(kind, /^Buyer Approval deadline \(only if paragraph 2A’s “subject to Buyer Approval” box is checked\)$/)).toBeTruthy();
      expect(find(kind, /^Property Approval deadline \(only with the financing addendum\)$/)).toBeTruthy();
    }
    // A lender reselling a home it took back is exempt from the disclosure notice (Property Code 5.008(e)(4)).
    expect(find('reo', /Seller’s Disclosure Notice/)?.when).toMatch(/5\.008\(e\)\(4\)/);
    // Short sale: the option period starts at signing and its end is unsettled; performance counts from the Amended Effective Date.
    expect(find('short', /Option period ends/)?.when).toMatch(/Starts when you both sign.*Amended Effective Date\*/);
    for (const re of [/Water Disclosure/, /Buyer Approval/, /Seller’s Disclosure Notice/, /HOA subdivision/]) {
      expect(find('short', re)?.when).toMatch(/after the Amended Effective Date \(the day the seller tells you of the lender’s approval, 45-2, D\)/);
      expect(find('listing', re)?.when).toMatch(/after the effective date/);
      expect(find('listing', re)?.when).not.toMatch(/Amended/);
    }
    expect(find('listing', /Option period ends/)?.when).toMatch(/after the effective date/);
    // Earnest money and option fee stay due from signing under the short sale addendum (45-2, C).
    expect(find('short', /Earnest money due/)?.when).toMatch(/Within 3 days after the effective date/);
    expect(find('short', /Option fee due/)).toBeTruthy();
    // Other states keep the plain list.
    expect(suggestedDates({ kind: 'short', state: 'NV' })).not.toContain('Title objections due');
  });

  it('marks every part missing on a new deal and points to one next action', () => {
    const secs = packetSections(deal, EMPTY_PACKET, now);
    expect(secs.map((s) => s.key)).toEqual(['plan', 'property', 'dates', 'cash', 'numbers', 'evidence', 'pros', 'decision']);
    expect(secs.every((s) => s.status === 'missing')).toBe(true);
    expect(nextAction(deal, EMPTY_PACKET, now).text).toMatch(/Run the rental numbers/);
  });

  it('puts a deadline within a week ahead of everything else', () => {
    const p = { ...EMPTY_PACKET, dates: [{ when: '2026-10-09', what: 'Option period ends (5 p.m.)', who: 'Me and my agent' }, { when: '2026-10-01', what: 'Offer accepted', who: '', resolved: true }] };
    expect(nextDate(p, now)?.days).toBe(3);
    // (Under contract: before an offer is accepted, the contract's dates aren't reminders.)
    expect(nextAction({ ...deal, stage: 'contract' }, p, now).text).toBe('In 3 days: Option period ends (5 p.m.) for 12 Test St (who: Me and my agent).');
    expect(nextAction({ ...deal, stage: 'offer' }, p, now).text).not.toMatch(/Option period ends/);
    const secs = packetSections(deal, p, now);
    expect(secs.find((s) => s.key === 'dates')?.status).toBe('started');
  });

  it('follows the evidence log and professionals’ answers', () => {
    const log = cleanLog({ rows: { title: { open: 'Does the 2023 roofing lien survive?', owner: 'Title company, Friday' } } });
    saveLog('analyzed:d1', log);
    // (Round 149 clarity: the step says what closes it, the area's tick.)
    const closes = nextAction(deal, EMPTY_PACKET, now).text;
    expect(closes).toMatch(/^Get an answer to: Does the 2023 roofing lien survive\? \(Title company, Friday\)\. Write the answer under “[^”]+” in the evidence log, then tick that area to close the question\.$/);
    // A trailing space adds no stray full stop; a question of spaces only isn't a question.
    saveLog('analyzed:d1', cleanLog({ rows: { title: { open: 'Is there a senior lien? ' } } }));
    expect(nextAction(deal, EMPTY_PACKET, now).text).toMatch(/^Get an answer to: Is there a senior lien\? Write the answer under “/);
    saveLog('analyzed:d1', cleanLog({ rows: { title: { open: '   ' } } }));
    expect(nextAction(deal, EMPTY_PACKET, now).text).not.toMatch(/^Get an answer to/);
    // (Round 150 tools: nor does the packet's evidence part list it as open.)
    { const ev = packetSections(deal, EMPTY_PACKET, now).find((s) => s.key === 'evidence')!; expect(ev.status).toBe('missing'); expect(ev.lines.join('|')).not.toMatch(/Open \(/); }
    // Ticking the area closes it.
    saveLog('analyzed:d1', cleanLog({ rows: { title: { open: 'Does the 2023 roofing lien survive?', owner: 'Title company, Friday', done: true } } }));
    expect(nextAction(deal, EMPTY_PACKET, now).text).not.toMatch(/^Get an answer to/);
    saveLog('analyzed:d1', log);
    const p = { ...EMPTY_PACKET, qa: [{ role: 'title', q: 'Will you insure it?', a: '', on: '' }] };
    expect(packetSections(deal, p, now).find((s) => s.key === 'pros')?.status).toBe('started');
  });

  it('saves per deal and prints every part', () => {
    savePacket('analyzed:d1', { ...EMPTY_PACKET, fit: 'more', fitWhy: 'rent unproven', earnest: 3000 });
    const p = loadPacket('analyzed:d1');
    expect(p.fit).toBe('more');
    const text = dealPacketText(deal, p, now);
    expect(text).toMatch(/^DEAL PACKET: 12 Test St/);
    expect(text).toMatch(/NEXT ACTION:/);
    expect(text).toMatch(/Need more evidence, because rent unproven/);
    expect(text).toMatch(/\$3,000 earnest money/);
  });

  it('shows only the numbers of the strategy the deal is saved with, never another calculator’s leftovers', () => {
    // A Fix and sell result left over from before the deal switched to Keep and rent, plus the current rental.
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ exitValue: 250000, repairs: 20000 }));
    localStorage.setItem('fsf.calc.rent.d1-offer.v1', JSON.stringify({ value: 300000, atPrice: 300000, monthlyRent: 2200 }));
    const rentDeal = { ...deal, plan: 'rent' as const };
    const text = packetSections(rentDeal, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n');
    expect(text).toMatch(/Strategy: Buy and hold/);
    expect(text).toMatch(/Your offer \(your actual price\): \$300,000 → monthly cash flow/);
    expect(text).not.toMatch(/Walk-away price|\$250,000 resale/);
    const flip = packetSections({ ...deal, plan: 'flip' }, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n');
    expect(flip).toMatch(/Strategy: Fix and flip/);
    expect(flip).toMatch(/What-if: walk-away price .*\$250,000 resale value/);
    expect(flip).not.toMatch(/Monthly cash flow/);
    expect(dealNumbers({ ...deal, plan: 'flip' })).toBeNull();
    expect(dealNumbers(rentDeal)?.price).toBe(300000);
  });

  it('shows a downside for Fix and sell and Commercial, and counts the numbers done only with one', () => {
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ exitValue: 250000, repairs: 20000 }));
    const flip = packetSections({ ...deal, plan: 'flip' }, EMPTY_PACKET, now).find((s) => s.key === 'numbers')!;
    const flipText = flip.lines.join('\n');
    expect(flipText).toMatch(/If resale value 10% lower: (walk-away price \$[\d,]+|no price works)/);
    expect(flipText).toMatch(/If repairs 25% higher:/);
    expect(flipText).toMatch(/If it takes 3 months longer:/);
    expect(flipText).toMatch(/If all three at once:/);
    expect(flip.status).toBe('done');
    localStorage.setItem('fsf.calc.commercial.d1-offer.v1', JSON.stringify({ monthlyRent: 10000 }));
    const com = packetSections({ ...deal, plan: 'commercial' }, EMPTY_PACKET, now).find((s) => s.key === 'numbers')!;
    expect(com.lines.join('\n')).toMatch(/If rent 10% lower: (highest price \$[\d,]+|no price works)/);
    expect(com.status).toBe('done');
    // Income too low for any price to meet the return: a result, not "No numbers yet".
    localStorage.setItem('fsf.calc.commercial.d1-offer.v1', JSON.stringify({ monthlyRent: 500, repairs: 400000 }));
    const none = packetSections({ ...deal, plan: 'commercial' }, EMPTY_PACKET, now);
    const noneText = none.find((s) => s.key === 'numbers')!.lines.join('\n');
    expect(noneText).toMatch(/No price meets our example 9% return on cost with the income and costs you entered/);
    expect(noneText).not.toMatch(/No numbers yet/);
    expect(none.find((s) => s.key === 'cash')!.lines.join('\n')).toMatch(/No price meets our example 9% return on cost/);
  });

  it('after a win where only the cash is short, shows the deal’s own most, never a tiny cash-capped figure', () => {
    const won: Deal = { ...deal, state: 'NV', county: 'Clark', kind: 'trustee', plan: 'flip', stage: 'contract' };
    const inputs = { minimumBid: 200000, exitValue: 400000, repairs: 30000, cashAvailable: 100000 };
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ ...inputs, proposedPrice: 250000 }));
    localStorage.setItem('fsf.bid.analyzed-d1.v1.typed.v1', JSON.stringify(['minimumBid', 'exitValue', 'repairs', 'cashAvailable', 'proposedPrice']));
    const all = packetSections(won, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n');
    // The same figure Fix and flip shows after a win: the deal's own most, leaving the cash aside (well above a cash cap of
    // about $70,000), with the shortfall at your price said with the cash.
    const most = maxSafeBid(sanitizeInputs({ ...inputs, cashAvailable: 0 }, BLANK_INPUTS)).maxBid;
    const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
    expect(most).toBeGreaterThan(250000);
    expect(all).toContain(`the most this plan could have paid (${money(most)}, not your price)`);
    expect(all).toMatch(/this needs is \$[\d,]+ more than the cash you’re putting in/);
    expect(all).toMatch(/If resale value 10% lower: profit \$[\d,]+ at \$250,000; (the most this plan could have paid, \$[\d,]+|no price works)/);
    expect(all).not.toMatch(/the cash you entered|set by what your cash covers/);
    // No winning bid entered yet: ask for it, with no pre-sale "doesn't fit as entered".
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify(inputs));
    localStorage.setItem('fsf.bid.analyzed-d1.v1.typed.v1', JSON.stringify(['minimumBid', 'exitValue', 'repairs', 'cashAvailable']));
    const open = packetSections(won, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n');
    expect(open).toMatch(/What-if, at the opening bid of \$200,000 \(not your price\): about \$[\d,]+ of cash/);
    expect(open).not.toMatch(/this needs is|Estimated cash you’ll put in, at the opening bid/);
    expect(open).toMatch(/Enter your winning bid in Analyze, under Fix and flip, to check the cash at it\./);
    expect(open).not.toMatch(/Paid: the opening bid|the lowest you could pay/);
    expect(open).toMatch(/The opening bid \(a what-if, not your price\)/);
    expect(open).not.toMatch(/doesn’t fit as entered|you’d put in is|fits your cash/);
    expect(open.match(/Enter your winning bid in Analyze, under Fix and flip,/g)?.length).toBe(1);
    // Cash below even the costs, no price at all: the downside cases still show the deal's own most, and it asks for the bid.
    const tiny = { exitValue: 400000, repairs: 40000, cashAvailable: 5000 };
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify(tiny));
    localStorage.setItem('fsf.bid.analyzed-d1.v1.typed.v1', JSON.stringify(Object.keys(tiny)));
    const blocked = packetSections(won, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n');
    expect(blocked).toMatch(/Your cash doesn’t cover the repairs and costs in Fix and flip: .* Enter your winning bid in Analyze, under Fix and flip, to check the cash at it\./);
    expect(blocked).toMatch(/If it takes 3 months longer: the most this plan could have paid, \$[\d,]+/);
    expect(blocked).not.toMatch(/leaving your cash aside, the deal itself allows/);
  });

  it('a Nevada tax sale’s Key dates drop the worked-out SID payoff once the Treasurer’s deed is ticked as recorded', () => {
    const tax: Deal = { ...deal, state: 'NV', county: 'Clark', kind: 'taxSale', plan: 'flip', stage: 'owned' };
    const later = new Date('2026-11-14T18:00:00Z');
    const sale = { when: '2026-10-01', what: 'Sale day', who: 'Treasurer', resolved: true };
    const keyDates = (dates: typeof sale[]) => packetSections(tax, { ...EMPTY_PACKET, dates }, later).map((x) => x.lines.join('\n')).join('\n');
    expect(keyDates([sale])).toMatch(/SID certificate payoff deadline, if/);
    const deeded = keyDates([sale, { when: '2026-10-20', what: 'Treasurer’s deed recorded', who: 'Treasurer', resolved: true }]);
    expect(deeded).not.toMatch(/SID certificate payoff deadline, if|whether an SID affidavit was filed/);
    expect(keyDates([sale, { when: '2026-12-10', what: 'Treasurer’s deed recorded', who: 'Treasurer', resolved: true }])).toMatch(/SID certificate payoff deadline, if/);
  });

  it('names the redemption wait a flip’s price is built on, with what a redemption returns, and its end date', async () => {
    // A Texas court (execution) sale has no owner redemption: a typed wait is your what-if, with no date.
    const court: Deal = { ...deal, state: 'TX', kind: 'court', plan: 'flip' };
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 6, redemptionRatePct: 0 }));
    const whatIf = packetSections(court, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n');
    expect(whatIf).toMatch(/Built on a 6-month wait you typed as a what-if\. This kind of sale doesn’t usually carry a right of redemption\.\*/);
    expect(whatIf).not.toMatch(/If the owner redeems/);
    expect(dateGuide({ ...court }).map((g) => g.what)).not.toContain('Redemption period ends');
    // Nevada's is confirmed by statute: said plainly, with the statute.
    expect(packetSections({ ...court, state: 'NV', kind: 'trustee' }, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n')).toMatch(/Nevada trustee sales are made “without equity or right of redemption” \(NRS 107\.080\(5\)\)/);
    // A Nevada trustee sale's dates include the 30-day challenge window (NRS 107.080(5)-(7)), and no bidder registration
    // deadline (each trustee sets its terms).
    const nvDates = dateGuide({ kind: 'trustee', state: 'NV' });
    expect(nvDates.find((g) => g.what === 'Challenge window ends')?.why).toBe('NRS 107.080(5)-(7)');
    expect(nvDates.map((g) => g.what)).not.toContain('Bidder registration deadline');
    // A Texas trustee sale's dates include the 15-day rescission window (Property Code 51.016).
    const rescind = dateGuide({ kind: 'trustee', state: 'TX' }).find((g) => g.what === 'Rescission window ends');
    expect(rescind?.why).toBe('Property Code 51.016');
    // Your own wait under every period the law sets for this sale: said once, with the shortest one in the menu.
    const { shortestRedemptionMonths } = await import('./dealPacket');
    const txTax: Deal = { ...deal, state: 'TX', kind: 'taxSale', plan: 'flip' };
    const shortest = shortestRedemptionMonths(txTax);
    expect(shortest).toBeGreaterThan(1);
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 1, redemptionRatePct: 0 }));
    expect(packetSections(txTax, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n')).toContain('shorter than any redemption period the law sets for this sale (the shortest is 180 days, about 6 months):*');
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 6, redemptionRatePct: 0 }));
    // Compared as shown: 5.96 months reads as 6, not shorter than a 6-month period.
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: shortest - 0.04, redemptionRatePct: 0 }));
    expect(packetSections(txTax, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n')).not.toContain('shorter than any redemption period');
    // Where the law may set no period (the menu offers "No redemption": a California or Arizona court sale, an IRS sale),
    // no such note; nor "Redemption period ends" on a sale that starts from no redemption (an Arizona HOA sale) or with
    // "No redemption" in use.
    for (const k of [{ state: 'CA', kind: 'court' }, { state: 'AZ', kind: 'court' }, { state: 'NV', kind: 'irs' }] as const) expect(shortestRedemptionMonths(k)).toBe(0);
    expect(shortestRedemptionMonths({ state: 'NV', kind: 'court' })).toBeGreaterThan(0);
    // In the rule's own words, with months where it's days or years; a period already in months as it is.
    const { shortestRedemptionWords } = await import('./dealPacket');
    expect(shortestRedemptionWords({ state: 'NV', kind: 'hoa' })).toBe('60 days (about 2 months)');
    expect(shortestRedemptionWords({ state: 'NV', kind: 'court' }, true)).toBe('1 year, about 12 months');
    expect(shortestRedemptionWords({ state: 'TX', kind: 'hoa' })).toBe('90 days (about 3 months)');
    expect(shortestRedemptionWords({ state: 'CA', kind: 'court' })).toBe('');
    // When the owner's period starts: Utah's sheriff's sale from the sale (URCP 69C), a Texas tax sale from the deed.
    localStorage.removeItem('fsf.bid.analyzed-d1.v1');
    expect(dateGuide({ ...deal, state: 'UT', kind: 'court' }).find((g) => g.what === 'Redemption period ends')).toMatchObject({ when: '180 days after the sale (a Saturday, Sunday or legal holiday end may move to the next business day, Utah Code 68-3-7(2); whether that applies to a redemption is a legal question*), or later after a written request for an accounting of rents (69C(i)(2)).', why: 'Utah Rule of Civil Procedure 69C(d), (e), (h), (i)' }); // (xs1, E1)
    expect(dateGuide({ ...deal, state: 'TX', kind: 'taxSale' }).find((g) => g.what === 'Redemption period ends')?.when).toMatch(/counted from the day your deed is recorded/);
    expect(dateGuide({ ...deal, state: 'CA', kind: 'trustee' }).map((g) => g.what)).toEqual(expect.arrayContaining(['Intent-to-bid window ends', 'Eligible bid deadline (45 days)']));
    // A Nevada SID lien: when you may act, and when the certificate expires (NRS 271.595).
    const nvLien = dateGuide({ ...deal, state: 'NV', kind: 'lien' });
    expect(nvLien.find((g) => g.what === 'Certificate expires')).toMatchObject({ when: expect.stringMatching(/^3 years after the redemption period ends/), why: 'NRS 271.595(6) and (7)' });
    expect(nvLien.find((g) => g.what === 'Earliest you may act (unpaid lien)')?.when).toMatch(/2 years after the certificate of sale if there was a home or other significant permanent improvement on the property, as the county or city decides, otherwise 120 days/);
    expect(dateGuide({ ...deal, state: 'AZ', kind: 'lien' }).map((g) => g.what)).not.toContain('Certificate expires');
    // Nevada HOA and sheriff's sales: a certificate of sale first, and when the redemption period ends (NRS 116.31166, 21.210).
    localStorage.removeItem('fsf.bid.analyzed-d1.v1');
    const nvHoa = dateGuide({ ...deal, state: 'NV', kind: 'hoa' });
    expect(nvHoa.map((g) => g.what)).toContain('Certificate of sale recorded');
    expect(nvHoa.find((g) => g.what === 'Redemption period ends')).toMatchObject({ when: '60 days after the sale.', why: 'NRS 116.31166(2) and (3)' });
    expect(dateGuide({ ...deal, state: 'NV', kind: 'court' }).find((g) => g.what === 'Redemption period ends')).toMatchObject({ when: '1 year after the sale.', why: 'NRS 21.200 and 21.210' });
    // Nevada: the trustee's deed (NRS 107.080(10)-(12)), a tax sale's 2-year window (361.600), an offer's own deadlines.
    expect(dateGuide({ ...deal, state: 'NV', kind: 'trustee' }).find((g) => g.what === 'Deed recorded')?.why).toBe('NRS 107.080(10) to (12)');
    expect(dateGuide({ ...deal, state: 'NV', kind: 'taxSale' }).find((g) => g.what === 'Recovery-suit window ends')).toMatchObject({ when: '2 years after the Treasurer’s deed is delivered to you.', why: 'NRS 361.600' });
    expect(dateGuide({ ...deal, state: 'NV', kind: 'listing' }).map((g) => g.what)).toEqual(expect.arrayContaining(['Seller’s disclosure form due', 'Defect cancellation deadline (if a defect is disclosed)', 'HOA resale package: cancel by (if in an HOA)', 'Closing']));
    // A Nevada short sale gets Nevada's offer deadlines too; the HOA one says it's for homes in an HOA; who records a certificate.
    expect(dateGuide({ ...deal, state: 'NV', kind: 'short' }).map((g) => g.what)).toEqual(expect.arrayContaining(['Seller’s disclosure form due', 'HOA resale package: cancel by (if in an HOA)']));
    expect(dateGuide({ ...deal, state: 'NV', kind: 'court' }).find((g) => g.what === 'Certificate of sale recorded')).toMatchObject({ who: 'The sheriff', why: 'NRS 21.190' });
    const { stageLabel, stageHint } = await import('./dealStage');
    expect(stageLabel('closed', { kind: 'hoa', state: 'NV' })).toBe('Certificate of sale recorded');
    expect(stageHint('closed', { kind: 'court', state: 'NV' })).toMatch(/1 year after the sale/);
    expect(stageLabel('closed', { kind: 'hoa', state: 'TX' })).toBe('Deed recorded');
    // The deed after the wait, for a Nevada HOA or sheriff's sale and an IRS sale; an IRS sale's own rows.
    expect(dateGuide({ ...deal, state: 'NV', kind: 'hoa' }).find((g) => g.what === 'Deed delivered (if no one redeemed)')?.why).toBe('NRS 116.31166(5) and (7)');
    const irs = dateGuide({ ...deal, state: 'NV', kind: 'irs' });
    expect(irs.map((g) => g.what)).toEqual(expect.arrayContaining(['Certificate of sale received', 'Redemption period ends', 'Deed delivered (if no one redeemed)']));
    expect(irs.find((g) => g.what === 'Redemption period ends')?.why).toBe('26 U.S.C. 6337(b)(1) and (2)');
    // No rent you can count on before the deed: said for a Nevada sheriff's or HOA sale and an IRS sale.
    const { rentWaitNote } = await import('./dealPacket');
    expect(rentWaitNote('NV', 'court')).toMatch(/1 year.*NRS 21\.200, 21\.210, 21\.240/);
    expect(rentWaitNote('NV', 'hoa')).toMatch(/60 days/);
    expect(rentWaitNote('TX', 'irs')).toMatch(/180 days/);
    expect(rentWaitNote('NV', 'trustee')).toBeNull();
    // A Nevada bank-owned home: the foreclosure exemption and the lender's defect notice (NRS 113.130(2)(a), (4)); an HOA sale's registration is "if required".
    expect(dateGuide({ ...deal, state: 'NV', kind: 'reo' }).find((g) => g.what === 'Seller’s disclosure form due')?.why).toBe('NRS 113.130(2)(a) and (4), 113.150(1)');
    expect(dateGuide({ ...deal, state: 'NV', kind: 'hoa' }).find((g) => g.what === 'Bidder registration (if required)')?.who).toBe('You, with the HOA’s foreclosure agent');
    // An auction's dates follow the official notice (a contract only on an offer).
    const { dealPacketText } = await import('./dealPacket');
    expect(dealPacketText({ ...deal, state: 'CA', kind: 'trustee' }, EMPTY_PACKET, now)).toContain('What the less familiar dates mean (the official notice wins):');
    localStorage.removeItem('fsf.bid.analyzed-d1.v1');
    expect(dateGuide({ ...deal, state: 'AZ', kind: 'hoa' }).map((g) => g.what)).not.toContain('Redemption period ends');
    expect(dateGuide({ ...deal, state: 'TX', kind: 'hoa' }).map((g) => g.what)).toContain('Redemption period ends');
    expect(dateGuide({ ...deal, state: 'CA', kind: 'court', plan: 'flip' }).map((g) => g.what)).toContain('Redemption period ends');
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 0, redemptionRatePct: 0 }));
    // An untouched stored 0 isn't "No redemption" chosen: Fix and sell starts from the sale's rule, and so do the dates.
    localStorage.setItem('fsf.bid.analyzed-d1.v1.typed.v1', JSON.stringify(['exitValue']));
    expect(dateGuide({ ...deal, state: 'CA', kind: 'court', plan: 'flip' }).map((g) => g.what)).toContain('Redemption period ends');
    // Picked "No redemption" but not confirmed: it doesn't settle the notice-of-sale question (cafix4 F1), so the date stays.
    localStorage.setItem('fsf.bid.analyzed-d1.v1.typed.v1', JSON.stringify(['exitValue', 'rulePick_CA_court_none']));
    expect(dateGuide({ ...deal, state: 'CA', kind: 'court', plan: 'flip' }).map((g) => g.what)).toContain('Redemption period ends');
    // Picked and confirmed ("I've checked the records"): no such date.
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 0, redemptionRatePct: 0, redemptionChecked: 1 }));
    expect(dateGuide({ ...deal, state: 'CA', kind: 'court', plan: 'flip' }).map((g) => g.what)).not.toContain('Redemption period ends');
    localStorage.removeItem('fsf.bid.analyzed-d1.v1.typed.v1');
    // A typed 0 on a sale the law gives a period (a Nevada sheriff's sale, 1 year): said, without "0-month".
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 0, redemptionRatePct: 0 }));
    localStorage.setItem('fsf.bid.analyzed-d1.v1.typed.v1', JSON.stringify(['exitValue', 'redemptionMonths']));
    const nvCourt = packetSections({ ...deal, state: 'NV', kind: 'court', plan: 'flip' }, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n');
    expect(nvCourt).toContain('Built on no redemption wait. That’s shorter than any redemption period the law sets for this sale (the shortest is 1 year, about 12 months)');
    expect(nvCourt).not.toMatch(/0-month/);
    localStorage.removeItem('fsf.bid.analyzed-d1.v1.typed.v1');
    // A wait that shows as 0 is no wait: no "0-month" lines.
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 0.04, redemptionRatePct: 0 }));
    expect(packetSections({ ...deal, state: 'TX', kind: 'taxSale', plan: 'flip' }, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n')).not.toMatch(/0-month/);
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 2, redemptionRatePct: 0 }));
    expect(dateGuide({ ...deal, state: 'AZ', kind: 'hoa', plan: 'flip' }).map((g) => g.what)).not.toContain('Redemption period ends');
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 6, redemptionRatePct: 0 }));
    // A Texas trustee (mortgage) foreclosure has no redemption either, though its menu offers the property tax loan rules.
    const txTrustee: Deal = { ...deal, state: 'TX', kind: 'trustee', plan: 'flip' };
    expect(packetSections(txTrustee, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n')).toMatch(/wait you typed as a what-if/);
    expect(dateGuide({ ...txTrustee }).map((g) => g.what)).not.toContain('Redemption period ends');
    // With the walk-away price below the opening bid, the what-if note still shows.
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 240000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 6, redemptionRatePct: 0 }));
    expect(packetSections(txTrustee, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n')).toMatch(/wait you typed as a what-if/);
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 6, redemptionRatePct: 0 }));
    // A Texas tax sale: the owner can redeem (a 25% premium in the first year, Tax Code 34.21).
    const flip: Deal = { ...deal, state: 'TX', kind: 'taxSale', plan: 'flip' };
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 6, redemptionRatePct: 0 }));
    const text = packetSections(flip, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n');
    expect(text).toMatch(/Built on a 6-month redemption wait\. If the owner redeems at its end, you’d get back about \$[\d,]+\* on a \$[\d,]+ bid(?: \(your walk-away price\))?, having spent about \$[\d,]+: about \$[\d,]+ (short|ahead)/);
    expect(dateGuide({ ...flip }).map((g) => g.what)).toContain('Redemption period ends');
    // With no bid typed, at the walk-away price (as Fix and sell shows it), not the opening bid; with interest.
    const inputs = { minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 6, redemptionRatePct: 12 };
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify(inputs));
    const walk = maxSafeBid(sanitizeInputs(inputs, BLANK_INPUTS)).maxBid;
    const o = redemptionOutcome(sanitizeInputs(inputs, BLANK_INPUTS), walk)!;
    const t2 = packetSections(flip, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n');
    const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
    expect(t2).toContain('on a ' + usd(walk) + ' bid');
    expect(t2).toContain('about ' + usd(Math.abs(o.net)) + ' ' + (o.net < 0 ? 'short' : 'ahead'));
    // A California trustee sale has no owner redemption: a typed wait there is a what-if, with no date.
    expect(dateGuide({ ...flip, state: 'CA', kind: 'trustee' }).map((g) => g.what)).not.toContain('Redemption period ends');
    // The United States' right after a sale that wiped out a junior federal lien (its 4 months at 6%): named as such.
    const nv: Deal = { ...deal, state: 'NV', kind: 'trustee', plan: 'flip' };
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 4, redemptionRatePct: 6 }));
    expect(packetSections(nv, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n')).toMatch(/If the United States redeems at its end/);
    // A walk-away price below the opening bid: no bid there can be placed, so the wait is named with no payout.
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 240000, exitValue: 250000, repairs: 20000, holdingMonths: 6, monthlyCarry: 1100, redemptionMonths: 6, redemptionRatePct: 12 }));
    expect(packetSections(flip, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n')).toMatch(/Built on a 6-month redemption wait: the owner can redeem until it ends\./);
    // No wait: neither.
    localStorage.removeItem('fsf.bid.analyzed-d1.v1.typed.v1');
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 100000, exitValue: 250000, repairs: 20000 }));
    expect(packetSections(flip, EMPTY_PACKET, now).map((x) => x.lines.join('\n')).join('\n')).not.toMatch(/redemption wait/);
    expect(dateGuide({ ...court }).map((g) => g.what)).not.toContain('Redemption period ends');
  });

  it('counts loan interest and points in a financed flip’s budget, at your saved price', () => {
    const flip: Deal = { ...deal, kind: 'trustee', plan: 'flip' };
    const inputs = { minimumBid: 150000, exitValue: 300000, repairs: 40000, contingencyPct: 10, holdingMonths: 6, monthlyCarry: 500, financedPct: 70, interestRatePct: 11, pointsPct: 2 };
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify(inputs));
    const b = flipBudget(flip)!;
    // 70% of the $150,000 opening bid plus $44,000 repairs = $135,800 loan; 11% for 6 months plus 2 points.
    expect(b.price).toBe(150000);
    expect(b.financing).toBeCloseTo(135800 * (0.11 * 0.5 + 0.02), 0);
    expect(b.total).toBeCloseTo(44000 + 3000 + b.financing, 0);
    // Your own bid replaces the opening bid.
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ ...inputs, proposedPrice: 200000 }));
    expect(flipBudget(flip)!.price).toBe(200000);
    expect(flipBudget(flip)!.financing).toBeCloseTo((200000 + 44000) * 0.7 * 0.075, 0);
  });

  it('words a commercial walk-away price by what sets it: return, cash or the lender’s coverage', () => {
    const auction: Deal = { ...deal, kind: 'trustee', plan: 'commercial' };
    const numbers = () => packetSections(auction, EMPTY_PACKET, now).find((s) => s.key === 'numbers')!.lines.join('\n');
    // Cash binds before the 9% target does.
    localStorage.setItem('fsf.calc.commercial.d1.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 9, cashAvailable: 300000 }));
    let t = numbers();
    expect(t).toMatch(/Walk-away price, set by the cash you can bring: \$[\d,]+ \(return on cost at that price: [\d.]+%\)/);
    expect(t).not.toMatch(/Highest price for a 9% return/);
    expect(t).toMatch(/If rent 10% lower: still \$[\d,]+, set by the cash you can bring/);
    // No target, but cash caps the price: never "a 0% return".
    localStorage.setItem('fsf.calc.commercial.d1.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 0, cashAvailable: 300000 }));
    t = numbers();
    expect(t).not.toMatch(/0% return on cost:/);
    expect(t).toMatch(/set by the cash you can bring/);
    // A purchase loan with no target: the lender’s minimum coverage sets it.
    const offer: Deal = { ...deal, plan: 'commercial' };
    localStorage.setItem('fsf.calc.commercial.d1-offer.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 0, loanPct: 70, value: 900000 }));
    t = packetSections(offer, EMPTY_PACKET, now).find((s) => s.key === 'numbers')!.lines.join('\n');
    expect(t).toMatch(/Walk-away price, set by (your|our example) minimum income coverage \(DSCR\): \$[\d,]+/);
    expect(t).toMatch(/If rent 10% lower: walk-away price, set by (your|our example) minimum income coverage/);
    // The target return sets it: the usual wording.
    localStorage.setItem('fsf.calc.commercial.d1.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 9 }));
    expect(numbers()).toMatch(/Highest price for a 9% return on cost: \$[\d,]+/);
  });

  it('compares a commercial deal’s cash with My plan’s, and a typed 0 means no limit', () => {
    const auction: Deal = { ...deal, kind: 'trustee', plan: 'commercial' };
    const cash = () => packetSections(auction, EMPTY_PACKET, now).find((s) => s.key === 'cash')!.lines.join('\n');
    localStorage.setItem('deedowl.cash.v1', JSON.stringify({ savings: 100000 }));
    localStorage.setItem('fsf.calc.commercial.d1.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 9, atPrice: 500000 }));
    expect(cash()).toMatch(/At your actual price of \$500,000, the \$[\d,]+ you’d put in is \$[\d,]+ more than your investable cash: the deal doesn’t fit as entered\./);
    expect(savedNumbers(auction).commercial!.atNeed).toBeGreaterThan(500000);
    // A 0 typed in Commercial income is no limit: no comparison with My plan.
    localStorage.setItem('fsf.calc.commercial.d1.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 9, atPrice: 500000, cashAvailable: 0 }));
    localStorage.setItem('fsf.calc.commercial.d1.v1.typed.v1', JSON.stringify(['monthlyRent', 'targetCapPct', 'atPrice', 'cashAvailable']));
    expect(savedNumbers(auction).commercial!.cashTyped).toBe(true);
    expect(cash()).not.toMatch(/investable cash/);
    localStorage.removeItem('deedowl.cash.v1');
  });

  it('flags a commercial price over $1 billion as a likely typo, not a missing target', () => {
    const offer: Deal = { ...deal, plan: 'commercial' };
    localStorage.setItem('fsf.calc.commercial.d1-offer.v1', JSON.stringify({ monthlyRent: 1e9, targetCapPct: 9 }));
    const s = packetSections(offer, EMPTY_PACKET, now);
    for (const k of ['cash', 'numbers']) {
      const t = s.find((x) => x.key === k)!.lines.join('\n');
      expect(t).toMatch(/The price is over \$1 billion with the rent and costs you entered in Commercial income: check them for a typo\./);
      expect(t).not.toMatch(/No target return entered/);
    }
    localStorage.setItem('fsf.calc.commercial.d1-offer.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 0 }));
    expect(packetSections(offer, EMPTY_PACKET, now).find((x) => x.key === 'numbers')!.lines.join('\n')).toMatch(/No target return entered/);
  });

  it('gives a flip its repair and holding budget from Fix and sell, for the owned tracker', () => {
    const flip: Deal = { ...deal, kind: 'trustee', plan: 'flip' };
    expect(flipBudget(flip)).toBeNull();
    localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ exitValue: 250000, repairs: 20000, contingencyPct: 15, holdingMonths: 4, monthlyCarry: 500 }));
    expect(flipBudget(flip)).toEqual({ repairs: 23000, monthly: 500, months: 4, holding: 2000, financing: 0, price: 0, source: null, total: 25000 });
    expect(flipBudget({ ...flip, plan: 'rent' })).toBeNull();
    const closed = (b: boolean) => stageTasks(flip, 'closed', EMPTY_PACKET, now).find((t) => t.key === 'owned')!.produces.includes(b ? 'against the budget in your Fix and flip numbers' : 'compare yourself');
    expect(closed(true)).toBe(true);
    localStorage.removeItem('fsf.bid.analyzed-d1.v1');
    expect(closed(false)).toBe(true);
  });

  it('asks for a target return when Commercial income has none, instead of saying no price works', () => {
    localStorage.setItem('fsf.calc.commercial.d1.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 0 }));
    const auction: Deal = { ...deal, kind: 'trustee', plan: 'commercial' };
    const secs = packetSections(auction, EMPTY_PACKET, now);
    const cash = secs.find((s) => s.key === 'cash')!;
    const nums = secs.find((s) => s.key === 'numbers')!;
    const all = [...cash.lines, ...nums.lines].join('\n');
    expect(all).toMatch(/No target return entered in Commercial income: enter the cap rate you require to get a walk-away price\./);
    expect(all).not.toMatch(/No price meets|0% return on cost|Rent 10% lower|rent 10% lower|Infinity|NaN/);
    // Nothing to count yet: the numbers aren't saved and the deal still asks you to run the calculator.
    expect(nums.status).toBe('missing');
    expect(cash.status).toBe('missing');
    expect(cash.fix?.href).toBe('#/analyze');
    expect(stageTasks(auction, 'researching', EMPTY_PACKET, now).find((t) => t.key === 'numbers')?.done).toBe(false);
  });

  describe('Fix and sell: your own price first, the walk-away price as a what-if', () => {
    // The reviewer's case: a regular listing in Harris County, Texas.
    const harris: Deal = { ...deal, county: 'Harris', plan: 'flip' };
    const base = { minimumBid: 200000, exitValue: 300000, repairs: 20000, contingencyPct: 15, transferTaxPer500: 0, titleLegal: 0, possession: 0, holdingMonths: 0, monthlyCarry: 0, financedPct: 0, sellingCostPct: 8, targetProfitPct: 15 };
    const save = (v: object) => localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify(v));
    const section = (key: string) => packetSections(harris, EMPTY_PACKET, now).find((s) => s.key === key)!.lines.join('\n');

    it('shows the profit and cash at the asking price, and labels the walk-away figures as a separate what-if', () => {
      save(base);
      const cash = section('cash');
      const nums = section('numbers');
      expect(nums).toMatch(/The asking price \(used until you enter your own offer\): \$200,000 → estimated profit \$53,000 \(your target \$45,000\)/);
      expect(nums).toMatch(/What-if: walk-away price \$208,000, the most you could pay/);
      expect(cash).toMatch(/Estimated cash you’ll put in, at the asking price of \$200,000, under these assumptions \(through repairs and holding until it sells\): \$223,000/);
      expect(cash).toMatch(/What-if, at your walk-away price of \$208,000 \(the most you could pay, not your price\): estimated cash you’d put in \$231,000/);
      // Your price comes first in both parts.
      expect(cash.indexOf('$223,000')).toBeLessThan(cash.indexOf('$231,000'));
      expect(nums.indexOf('$53,000')).toBeLessThan(nums.indexOf('$208,000'));
      // The download says the same.
      const text = dealPacketText(harris, EMPTY_PACKET, now);
      expect(text).toContain('at the asking price of $200,000, under these assumptions (through repairs and holding until it sells): $223,000');
      expect(cash).not.toMatch(/draws/);
      expect(text).toContain('$200,000 → estimated profit $53,000');
      expect(text).toContain('walk-away price of $208,000 (the most you could pay, not your price): estimated cash you’d put in $231,000');
    });

    it('warns about repair draws once, when a loan pays part of the deal', () => {
      save({ ...base, financedPct: 80 });
      const cash = section('cash');
      expect(cash.match(/through draws after work is done/g)).toHaveLength(1);
    });

    it('moves the profit and cash with your own offer, while the walk-away price stays', () => {
      save({ ...base, proposedPrice: 190000 });
      const nums = section('numbers');
      const cash = section('cash');
      expect(nums).toMatch(/Your offer \(your actual price\): \$190,000 → estimated profit \$63,000/);
      expect(nums).toMatch(/walk-away price \$208,000/);
      expect(cash).toMatch(/at your offer of \$190,000, under these assumptions \(through repairs and holding until it sells\): \$213,000/);
      expect(cash).toMatch(/walk-away price of \$208,000 .*\$231,000/);
      expect(dealPacketText(harris, EMPTY_PACKET, now)).toContain('$190,000 → estimated profit $63,000');
    });

    it('shows each downside case at your own price, next to its walk-away price', () => {
      save(base);
      const nums = section('numbers');
      // Resale 10% lower: $270,000 − $200,000 − $23,000 repairs − $21,600 selling = $25,400.
      expect(nums).toMatch(/If resale value 10% lower: profit \$25,400 at \$200,000; below the asking price \(walk-away price \$184,900\)/);
      // Repairs 25% higher: $28,750 with the cushion, so $300,000 − $200,000 − $28,750 − $24,000 = $47,250.
      expect(nums).toMatch(/If repairs 25% higher: profit \$47,250 at \$200,000; walk-away price \$202,250/);
      expect(nums).toMatch(/If all three at once: profit \$[\d,]+ at \$200,000; below the asking price \(walk-away price \$179,150\)/);
    });

    it('counts financing and holding costs at your own price', () => {
      const v = { ...base, holdingMonths: 6, monthlyCarry: 1000, financedPct: 80, interestRatePct: 10, pointsPct: 2, proposedPrice: 195000 };
      save(v);
      const i = offerInputs(sanitizeInputs(v, BLANK_INPUTS));
      // A listed home: the loan pays 80% of the price at closing; you bring the rest, then repairs, holding and loan costs.
      const loan = (195000 + 23000) * 0.8;
      const loanCost = loan * (0.1 * 0.5 + 0.02);
      const profit = 300000 - 195000 - 23000 - 6000 - loanCost - 24000;
      expect(profitAtBid(i, 195000)).toBeCloseTo(profit, 2);
      const cashAt = cashNeededAtBid(i, 195000);
      expect(cashAt).toBeCloseTo(195000 + 23000 + 6000 + loanCost - loan, 2);
      const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
      expect(section('numbers')).toContain(`$195,000 → estimated profit ${money(profit)}`);
      expect(section('cash')).toContain(`at your offer of $195,000, under these assumptions (through repairs and holding until it sells): ${money(cashAt)}`);
      // Changing only your price leaves the walk-away price where it was.
      const walk = section('numbers').match(/walk-away price (\$[\d,]+), the most/)![1];
      save({ ...v, proposedPrice: 180000 });
      expect(section('numbers')).toContain(`walk-away price ${walk}, the most`);
      expect(section('numbers')).toContain(`$180,000 → estimated profit ${money(profitAtBid(i, 180000))}`);
      expect(section('cash')).toContain(`${money(cashNeededAtBid(i, 180000))}`);
    });

    it('at an auction, shows sale-day cash at the opening bid, not the walk-away price', () => {
      const auction: Deal = { ...harris, kind: 'trustee' };
      save({ ...base, minimumBid: 150000 });
      const cash = packetSections(auction, EMPTY_PACKET, now).find((s) => s.key === 'cash')!.lines.join('\n');
      expect(cash).toMatch(/On sale day, at the opening bid of \$150,000: \$150,000/);
      expect(cash).toMatch(/What-if, at your walk-away price of \$208,000 .*: \$208,000 on sale day/);
    });

    it('names the price when it compares the cash with your investable cash', () => {
      const cash = (savings: number) => {
        localStorage.setItem('deedowl.cash.v1', JSON.stringify({ savings }));
        return section('cash');
      };
      save({ ...base, proposedPrice: 190000 });
      // $213,000 at your offer, against $136,000 of investable cash.
      let c = cash(136000);
      expect(c).toMatch(/At your offer of \$190,000, the \$[\d,]+ you’d put in is \$77,000 more than your investable cash: the deal doesn’t fit as entered\./);
      // It comes after the what-if at the walk-away price, so it has to say which price it means.
      expect(c.indexOf('What-if')).toBeLessThan(c.indexOf('At your offer of $190,000, the '));
      c = cash(250000);
      expect(c).toMatch(/At your offer of \$190,000, that leaves \$37,000 unallocated from your investable cash/);
      save(base);
      expect(cash(200000)).toMatch(/At the asking price of \$200,000, the \$223,000 you’d put in is \$23,000 more than your investable cash/);
      // With a loan, the draw note comes last before it; the price is still named.
      save({ ...base, financedPct: 80, proposedPrice: 190000 });
      expect(cash(1000)).toMatch(/through draws after work is done[^\n]*\nAt your offer of \$190,000, the /);
    });
  });

  it('says a TREC 49-1 waiver (box 1, or box 2 at or above its amount) takes away a low appraisal as a Property Approval reason', () => {
    for (const kind of ['listing', 'reo', 'short'] as const) {
      const g = dateGuide({ kind, state: 'TX' }).find((x) => /^Property Approval deadline/.test(x.what))!;
      expect(g.todo).toMatch(/appraisal, insurability or required repairs/);
      expect(g.todo).toMatch(/appraisal addendum \(TREC 49-1\) has box 1 checked, or box 2 and the appraisal is at or above the amount written there, a low appraisal alone isn’t a reason you can use, and if the lender then lends less because of the appraisal, you make up the difference in cash at closing \(49-1\)\./);
      expect(g.why).toMatch(/TREC 49-1, boxes 1 and 2/);
    }
  });

  it('words the commercial cash limit as the calculator does: “put in” for a listed property, “bring” at an auction', () => {
    const offer: Deal = { ...deal, plan: 'commercial' };
    localStorage.setItem('fsf.calc.commercial.d1-offer.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 9, cashAvailable: 300000, loanPct: 0 }));
    const t = packetSections(offer, EMPTY_PACKET, now).find((s) => s.key === 'numbers')!.lines.join('\n');
    expect(t).toMatch(/Walk-away price, set by the cash you can put in: \$[\d,]+/);
    expect(t).toMatch(/If rent 10% lower: still \$[\d,]+, set by the cash you can put in/);
    expect(t).not.toMatch(/cash you can bring/);
  });

  describe('the flip budget line for the owned tracker names the price its loan cost is figured at', () => {
    const flip: Deal = { ...deal, kind: 'trustee', plan: 'flip' };
    const base = { exitValue: 300000, repairs: 40000, contingencyPct: 10, holdingMonths: 6, monthlyCarry: 500, financedPct: 70, interestRatePct: 11, pointsPct: 2 };
    const save = (v: object) => localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify(v));

    it('with no price saved, says the loan cost covers the repairs only', () => {
      save(base);
      const b = flipBudget(flip)!;
      expect(b.price).toBe(0);
      expect(b.source).toBeNull();
      expect(b.financing).toBeGreaterThan(0);
      const line = flipBudgetLine(flip)!;
      expect(line).toMatch(/loan interest and points on the repairs only \(about \$[\d,]+\); enter your price in Fix and flip to include the purchase loan/);
      expect(line).not.toMatch(/ at (a|the|your) \$/);
    });

    it('names the opening bid, the asking price or your own price', () => {
      save({ ...base, minimumBid: 150000 });
      expect(flipBudgetLine(flip)).toMatch(/loan interest and points about \$[\d,]+ at the \$150,000 opening bid: \$[\d,]+ in all\./);
      expect(flipBudgetLine({ ...flip, kind: 'listing' })).toMatch(/at the \$150,000 asking price:/);
      save({ ...base, minimumBid: 150000, proposedPrice: 140000 });
      expect(flipBudgetLine(flip)).toMatch(/at your \$140,000 bid:/);
      expect(flipBudgetLine({ ...flip, kind: 'listing' })).toMatch(/at your \$140,000 offer:/);
      expect(flipBudgetLine(flip)).not.toMatch(/a \$140,000 price|NaN|undefined/);
    });

    it('leaves out the loan cost when there is no loan', () => {
      save({ exitValue: 250000, repairs: 20000, contingencyPct: 15, holdingMonths: 4, monthlyCarry: 500 });
      expect(flipBudgetLine(flip)).toBe('Your budget: repairs with contingency $23,000, holding $500 a month for 4 months (about $2,000): $25,000 in all.');
    });
  });
});

describe('Texas HOA and appraisal dates', () => {
  it('warns that box 2 deems the Subdivision Information received on the paragraph A date', () => {
    const g = dateGuide({ kind: 'listing', state: 'TX' }).find((x) => /^HOA subdivision information/.test(x.what))!;
    expect(g.when).toMatch(/Under box 2 you count as having received it on the day written in paragraph A/);
    expect(g.when).toMatch(/updated resale certificate.*within 10 days after you pay/);
  });
  it('gives a short sale the appraisal addendum deadline, counted from the Amended Effective Date', () => {
    const g = dateGuide({ kind: 'short', state: 'TX' }).find((x) => /^Appraisal addendum deadline/.test(x.what))!;
    expect(g.when).toMatch(/Amended Effective Date/);
    expect(g.why).toMatch(/TREC 49-1, box 3; TREC 45-2, paragraph D/);
  });
});


it('exports the commercial actual offer separately from the walk-away price', () => {
  localStorage.setItem('fsf.calc.commercial.d1-offer.v1', JSON.stringify({ atPrice: 100000, monthlyRent: 2000, loanPct: 0, targetCapPct: 8 }));
  const sections = packetSections({ ...deal, plan: 'commercial' });
  const numbers = sections.find((s) => s.key === 'numbers')!.lines.join(' ');
  const cash = sections.find((s) => s.key === 'cash')!.lines.join(' ');
  expect(numbers).toMatch(/Your offer \(your actual price\): \$100,000/);
  expect(numbers).toMatch(/before income tax/);
  expect(cash).toMatch(/At your actual price of \$100,000/);
});

it('keeps unresolved overdue deadlines urgent until explicitly handled', () => {
  const now = new Date('2026-10-09T12:00:00');
  const p = cleanPacket({ dates: [{ when: '2026-10-08', what: 'Deposit due', who: 'Buyer' }, { when: '2026-10-10', what: 'Inspection', who: 'Inspector' }] });
  expect(nextDate(p, now)?.what).toBe('Deposit due');
  expect(nextDate(p, now)?.days).toBe(-1);
  p.dates[0].resolved = true;
  const restored = cleanPacket(p);
  expect(restored.dates[0].resolved).toBe(true);
  expect(nextDate(restored, now)?.what).toBe('Inspection');
  restored.dates[1].resolved = true;
  expect(nextDate(restored, now)).toBeNull();
});

it('separates rental acquisition, repair spending, reserves and confirmed deposit credits', () => {
  localStorage.setItem('fsf.calc.rent.d1-offer.v1', JSON.stringify({ atPrice: 300000, value: 350000, monthlyRent: 2400, loanPct: 75, loanCostPct: 2, transferTaxPer500: 2.55, titleLegal: 2500, repairs: 5000, contingencyPct: 15, possession: 0, reserveCash: 15000 }));
  const p = { ...EMPTY_PACKET, earnest: 5000, optionFee: 200, depositCredit: 5000 };
  const lines = packetSections(deal, p, now).find((x) => x.key === 'cash')!.lines.join('\n');
  expect(lines).toContain('before deposit credits: $83,530');
  expect(lines).toContain('$78,530 remaining acquisition cash');
  expect(lines).toContain('Repair spending as work is done: $5,750');
  expect(lines).toContain('Total modeled acquisition, repairs and possession cash: $89,280');
  expect(lines).toContain('Retained property reserves: $15,000');
  expect(lines).not.toContain('At closing, all in');
  const bad = packetSections(deal, { ...p, depositCredit: 90000 }, now).find((x) => x.key === 'cash')!.lines.join('\n');
  expect(bad).toContain('No remainder is calculated');
  savePacket('analyzed:d1', p);
  expect(loadPacket('analyzed:d1').depositCredit).toBe(5000);
  expect(loadPacket('analyzed:d1').optionFee).toBe(200);
  expect(dealPacketText(deal, p, now)).toContain('$78,530 remaining acquisition cash');
});

it('reports no numbers while only the calculator’s examples are in place (the price clicked, the rent not typed)', () => {
  localStorage.setItem('fsf.calc.rent.d1-offer.v1.typed.v1', JSON.stringify(['atPrice']));
  localStorage.setItem('fsf.calc.rent.d1-offer.v1', JSON.stringify({ atPrice: 300000, value: 350000, monthlyRent: 2400 }));
  expect(savedNumbers(deal).rent).toBeNull();
  localStorage.setItem('fsf.calc.rent.d1-offer.v1.typed.v1', JSON.stringify(['atPrice', 'monthlyRent']));
  expect(savedNumbers(deal).rent).not.toBeNull();
});

it('counts a fix-and-sell walk-away price only once the repairs are entered too', () => {
  const flip: Deal = { ...deal, id: 'f1', kind: 'trustee', plan: 'flip', state: 'NV', county: 'Clark' };
  localStorage.setItem('fsf.bid.analyzed-f1.v1.typed.v1', JSON.stringify(['exitValue']));
  localStorage.setItem('fsf.bid.analyzed-f1.v1', JSON.stringify({ exitValue: 400000, repairs: 0, titleLegal: 0, possession: 0, monthlyCarry: 0 }));
  expect(savedNumbers(flip).bid).toBeNull();
  localStorage.setItem('fsf.bid.analyzed-f1.v1.typed.v1', JSON.stringify(['exitValue', 'repairs']));
  const b = savedNumbers(flip).bid;
  expect(b).not.toBeNull();
  // Title, possession and holding were never entered: the packet says the numbers don't count them.
  expect(b!.unentered.length).toBeGreaterThan(0);
  expect(dealPacketText(flip, EMPTY_PACKET, new Date('2026-10-06T00:00:00Z'))).toContain('Still $0 because not entered');
});

it('reads a lien certificate’s numbers from the lien calculator once the price is typed', () => {
  const lien: Deal = { ...deal, id: 'l1', kind: 'lien', plan: 'lien', state: 'NV', county: 'Clark' };
  localStorage.setItem('fsf.calc.lien.l1.v1', JSON.stringify({ price: 1500, fees: 0, ratePctMonth: 1, monthsToRedeem: 8, payoutDelayMonths: 1.5 }));
  expect(savedNumbers(lien).lien).toBeNull();
  localStorage.setItem('fsf.calc.lien.l1.v1.typed.v1', JSON.stringify(['price']));
  const text = dealPacketText(lien, EMPTY_PACKET, new Date('2026-10-06T00:00:00Z'));
  expect(text).toContain('Certificate price $1,500');
  expect(text).toContain('Downside, if it’s never paid off');
  // The longer wait stops at Nevada's 2-year redemption period, and comes after the downside.
  expect(text).toContain('If it takes longer, to 24 months: your $1,500 is tied up 16 months more');
  expect(text.indexOf('Downside')).toBeLessThan(text.indexOf('If it takes longer'));
  expect(text).not.toContain('No numbers yet');
  // Clark's payment deadline (Treasurer's FAQ), and Arizona's 15-day limit (A.R.S. 42-18116).
  expect(text).toContain('due by 10:00 a.m. Nevada time the business day after the sale (Clark County Treasurer');
  const az: Deal = { ...lien, id: 'l2', state: 'AZ', county: 'Maricopa' };
  localStorage.setItem('fsf.calc.lien.l2-az.v1', JSON.stringify({ price: 1500, fees: 10, ratePctMonth: 0.5, monthsToRedeem: 8, payoutDelayMonths: 1.5 }));
  localStorage.setItem('fsf.calc.lien.l2-az.v1.typed.v1', JSON.stringify(['price']));
  expect(dealPacketText(az, EMPTY_PACKET, new Date('2026-10-06T00:00:00Z'))).toContain('no later than 15 days after the sale closes (A.R.S. 42-18116)');
});

it('says the repairs are what’s missing when only a flip’s resale value is typed', () => {
  const flip: Deal = { ...deal, id: 'f2', kind: 'trustee', plan: 'flip', state: 'NV', county: 'Clark' };
  localStorage.setItem('fsf.bid.analyzed-f2.v1.typed.v1', JSON.stringify(['exitValue']));
  localStorage.setItem('fsf.bid.analyzed-f2.v1', JSON.stringify({ exitValue: 400000, repairs: 0 }));
  const text = dealPacketText(flip, EMPTY_PACKET, new Date('2026-10-06T00:00:00Z'));
  expect(text).toContain('Enter the repairs in');
  expect(text).not.toContain('No numbers yet');
});

it('words a live-in buyer’s rental numbers as the monthly cost of living in their unit, after the other units’ rent', () => {
  localStorage.setItem('deedowl.decide.v1', JSON.stringify({ answers: { borrow: 'live' } }));
  localStorage.setItem('fsf.calc.rent.d1-offer.v1', JSON.stringify({ atPrice: 380000, value: 380000, monthlyRent: 1400, loanPct: 96.5 }));
  const nums = packetSections(deal, EMPTY_PACKET, now).find((x) => x.key === 'numbers')!.lines.join('\n');
  expect(nums).toMatch(/Your offer \(your actual price\): \$380,000 → living in your unit costs you about \$[\d,]+ a month after the other units’ rent/);
  expect(nums).not.toMatch(/your home|a room/);
  expect(nums).not.toMatch(/a year on your cash/);
  localStorage.removeItem('deedowl.decide.v1');
});

it('says no bid at the opening bid fits, instead of a what-if below it', () => {
  const auction: Deal = { ...deal, kind: 'trustee', plan: 'flip' };
  localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 200000, exitValue: 300000, repairs: 20000, contingencyPct: 15, transferTaxPer500: 0, titleLegal: 0, possession: 0, holdingMonths: 0, monthlyCarry: 0, financedPct: 0, sellingCostPct: 8, targetProfitPct: 15, cashAvailable: 156000 }));
  const s = packetSections(auction, EMPTY_PACKET, now);
  const cash = s.find((x) => x.key === 'cash')!.lines.join('\n');
  expect(cash).toMatch(/No bid at or above the opening bid of \$200,000 fits your cash as entered: the most that would is \$[\d,]+, below it\./);
  expect(cash).not.toMatch(/What-if, at your walk-away price/);
  const nums = s.find((x) => x.key === 'numbers')!.lines.join('\n');
  expect(nums).not.toMatch(/If [^:]+: walk-away price \$/);
});

it('says “an 8%” return on cost', () => {
  const auction: Deal = { ...deal, kind: 'trustee', plan: 'commercial' };
  localStorage.setItem('fsf.calc.commercial.d1.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 8 }));
  const t = packetSections(auction, EMPTY_PACKET, now).find((s) => s.key === 'numbers')!.lines.join('\n');
  expect(t).toMatch(/Highest price for an 8% return on cost/);
});

it('compares an offer flip with My plan even if cash was typed while it was an auction', () => {
  localStorage.setItem('deedowl.cash.v1', JSON.stringify({ savings: 50000 }));
  const flip: Deal = { ...deal, county: 'Clark', state: 'NV', plan: 'flip' };
  localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 200000, exitValue: 300000, repairs: 20000, contingencyPct: 15, cashAvailable: 300000 }));
  localStorage.setItem('fsf.bid.analyzed-d1.v1.typed.v1', JSON.stringify(['minimumBid', 'exitValue', 'repairs', 'contingencyPct', 'cashAvailable']));
  const n = savedNumbers(flip).bid!;
  expect(n.cashTyped).toBe(false);
  expect(n.cashLimit).toBe(0);
  const cash = packetSections(flip, EMPTY_PACKET, now).find((s) => s.key === 'cash')!.lines.join('\n');
  expect(cash).toMatch(/more than your investable cash: the deal doesn’t fit as entered/);
  localStorage.removeItem('deedowl.cash.v1');
});

it('keeps the commercial minimum coverage for My deals', () => {
  localStorage.setItem('fsf.calc.commercial.d1-offer.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 6, atPrice: 900000, loanPct: 80, ratePct: 6.5, years: 25, minDscr: 1.25 }));
  const c = savedNumbers({ ...deal, plan: 'commercial' }).commercial!;
  expect(c.minDscr).toBe(1.25);
  expect(c.at!.loanOk).toBe(false);
});

it('says no realistic bid fits when the cash leaves almost nothing for a commercial price', () => {
  const auction: Deal = { ...deal, kind: 'trustee', plan: 'commercial' };
  localStorage.setItem('fsf.calc.commercial.d1.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 9, cashAvailable: 80000, value: 1000000 }));
  const c = savedNumbers(auction).commercial!;
  expect(c.limitedBy).toBe('cash');
  expect(c.maxBid).toBeLessThan(100000);
  const t = packetSections(auction, EMPTY_PACKET, now).find((s) => s.key === 'numbers')!.lines.join('\n');
  expect(t).toMatch(/far below what the deal itself supports, so no realistic bid fits this cash/);
});

it('says the cash entered, not the income, blocks a commercial deal', () => {
  const auction: Deal = { ...deal, kind: 'trustee', plan: 'commercial' };
  localStorage.setItem('fsf.calc.commercial.d1.v1', JSON.stringify({ monthlyRent: 10000, targetCapPct: 9, cashAvailable: 60000 }));
  const s = packetSections(auction, EMPTY_PACKET, now);
  const all = s.map((x) => x.lines.join('\n')).join('\n');
  expect(all).toMatch(/No realistic bid fits the cash you entered/);
  expect(all).not.toMatch(/No price meets our example 9% return on cost/);
});

it('gives a commercial offer commercial contract dates, not the Texas home form’s', () => {
  const g = dateGuide({ kind: 'listing', state: 'TX', plan: 'commercial' }).map((x) => x.what).join('; ');
  expect(g).toMatch(/Feasibility \(due-diligence\) period ends/);
  expect(g).not.toMatch(/7B\(2\)|7I\(2\)|HOA subdivision/);
  expect(dateGuide({ kind: 'listing', state: 'TX', plan: 'rent' }).map((x) => x.what).join('; ')).toMatch(/7B\(2\)/);
});

it('calls an untouched profit target our example', () => {
  localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 200000, exitValue: 300000, repairs: 20000 }));
  localStorage.setItem('fsf.bid.analyzed-d1.v1.typed.v1', JSON.stringify(['minimumBid', 'exitValue', 'repairs']));
  const nums = packetSections({ ...deal, plan: 'flip' }, EMPTY_PACKET, now).find((s) => s.key === 'numbers')!.lines.join('\n');
  expect(nums).toMatch(/our example target \$/);
});

it('keeps calling the 15% our example when only a lower minimum was typed', () => {
  localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 200000, exitValue: 400000, repairs: 20000, targetProfitMin: 30000 }));
  localStorage.setItem('fsf.bid.analyzed-d1.v1.typed.v1', JSON.stringify(['minimumBid', 'exitValue', 'repairs', 'targetProfitMin']));
  expect(savedNumbers({ ...deal, plan: 'flip' }).bid!.targetTyped).toBe(false);
  localStorage.setItem('fsf.bid.analyzed-d1.v1', JSON.stringify({ minimumBid: 200000, exitValue: 400000, repairs: 20000, targetProfitMin: 90000 }));
  expect(savedNumbers({ ...deal, plan: 'flip' }).bid!.targetTyped).toBe(true);
});

it('lists the Utah REPC deadlines for a Utah offer, and the commercial team for a commercial offer', () => {
  const ut = dateGuide({ kind: 'listing', state: 'UT', plan: 'rent' }).map((x) => x.what).join('; ');
  expect(ut).toMatch(/Seller Disclosure Deadline; Due Diligence Deadline; Financing & Appraisal Deadline; Settlement Deadline/);
  expect(ut).not.toMatch(/Inspection period ends/);
  const roles = teamRolesFor({ ...deal, state: 'CA', plan: 'commercial' });
  expect(roles).not.toContain('inspector');
  expect(roles).toContain('environmental');
});

it('counts a buy box with only a cash limit or a strategy as started, and prints what it has', () => {
  localStorage.setItem('deedowl.buybox.v1', JSON.stringify({ state: 'NV', strategy: 'Fix and flip', types: [] }));
  const s = packetSections(deal, EMPTY_PACKET, now).find((x) => x.key === 'plan')!;
  expect(s.lines.join('\n')).toMatch(/Buy box: fix and flip/);
  expect(s.status).toBe('started');
  // A flip has no rental cash-flow target (the buy box hides that field), so a leftover one isn't printed.
  localStorage.setItem('deedowl.buybox.v1', JSON.stringify({ state: 'NV', strategy: 'Fix and flip', types: [], minCashFlow: 200 }));
  expect(packetSections(deal, EMPTY_PACKET, now).find((x) => x.key === 'plan')!.lines.join('\n')).not.toMatch(/a month/);
  localStorage.setItem('deedowl.buybox.v1', JSON.stringify({ state: 'NV', strategy: 'Buy and hold a rental', types: [], minCashFlow: 200 }));
  expect(packetSections(deal, EMPTY_PACKET, now).find((x) => x.key === 'plan')!.lines.join('\n')).toMatch(/at least \$200 a month/);
  localStorage.removeItem('deedowl.buybox.v1');
});

it('shows return on cost rounded down, so a price just under the target never reads as meeting it', async () => {
  const { capText } = await import('./holdCalc');
  expect(capText(0.08996)).toBe('8.9');
  expect(capText(0.09)).toBe('9.0');
  expect(capText(0.0861)).toBe('8.6');
  // A two-decimal target gets two decimals, so a met 7.25% target never reads 7.2%.
  expect(capText(0.072977, 7.25)).toBe('7.29');
  expect(capText(0.0725, 7.25)).toBe('7.25');
  expect(capText(0.07126, 7.125)).toBe('7.126');
});

describe('the cash worksheet down payment', () => {
  it('counts only a down payment you changed, never our 25% example or 100% down', async () => {
    const { worksheetDownPct, profileStart } = await import('./myPlan');
    localStorage.setItem('deedowl.cash.estimates.v1', JSON.stringify({ downPct: 25, closingPct: 3, reserveMonths: 6, ratePct: 7, taxInsPct: 1.2 }));
    expect(worksheetDownPct()).toBeNull();
    localStorage.setItem('deedowl.cash.estimates.v1', JSON.stringify({ downPct: 3.25 }));
    expect(worksheetDownPct()).toBe(3.25);
    expect(profileStart({ loan: 'yes', manager: null, investable: 0 }, true).loanPct).toBe(96.75);
    localStorage.setItem('deedowl.cash.estimates.v1', JSON.stringify({ downPct: 100 }));
    expect(worksheetDownPct()).toBeNull();
    localStorage.removeItem('deedowl.cash.estimates.v1');
  });
});

it('gives Washoe County’s published tax sale deposit and payment terms', () => {
  const washoe: Deal = { ...deal, id: 'w1', kind: 'taxSale', plan: 'flip', state: 'NV', county: 'Washoe' };
  const text = dealPacketText(washoe, EMPTY_PACKET, new Date('2026-10-06T00:00:00Z'));
  expect(text).toContain('a $500 pre-bid deposit in certified funds when you register');
  expect(text).toContain('the balance by 5:00 p.m. Nevada time the day after the sale');
  const clark: Deal = { ...washoe, id: 'w2', county: 'Clark' };
  expect(dealPacketText(clark, EMPTY_PACKET, new Date('2026-10-06T00:00:00Z'))).not.toContain('pre-bid deposit');
});

describe('a passed offer’s earnest money line', () => {
  const base = { id: 'dpe', name: '1 Test St', state: 'NV', county: 'Washoe', kind: 'listing', plan: 'rent', stage: 'passed', notes: '', done: [], updatedAt: '2026-10-06T00:00:00Z' } as unknown as Deal;
  const cashOf = (p: typeof EMPTY_PACKET) => packetSections(base, p, new Date('2026-11-01T12:00:00')).find((s) => s.key === 'cash')!.lines.join(' | ');
  it('names a deposit that was never marked sent', () => {
    expect(cashOf({ ...EMPTY_PACKET, earnest: 5000 })).toMatch(/\$5,000 planned, not marked sent/);
  });
  it('asks escrow to return a deposit that was sent', () => {
    expect(cashOf({ ...EMPTY_PACKET, earnest: 5000, dates: [{ when: '2026-10-01', what: 'Earnest money due', who: 'Me', resolved: true }] })).toMatch(/ask escrow to return it\*/);
  });
  it('says a returned deposit came back', () => {
    const line = cashOf({ ...EMPTY_PACKET, earnest: 5000, dates: [{ when: '2026-10-01', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-10-20', what: 'Earnest money returned', who: 'Escrow', resolved: true }] });
    expect(line).toMatch(/returned by escrow on Oct 20, 2026/);
    expect(line).not.toMatch(/ask escrow/);
  });
});

describe('round 38 verifier: Eureka County sealed-bid tax sale', () => {
  it('starts its usual dates with the sealed bid due the day before, without bidder registration', async () => {
    const { dateGuide } = await import('./dealPacket');
    const rows = dateGuide({ kind: 'taxSale', state: 'NV', county: 'Eureka' }).map((g) => g.what);
    expect(rows[0]).toBe('Sealed bid and full payment due');
    expect(rows).not.toContain('Bidder registration deadline');
    expect(dateGuide({ kind: 'taxSale', state: 'NV', county: 'Clark' }).map((g) => g.what)).toContain('Bidder registration deadline');
  });
});
