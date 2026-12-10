import { describe, expect, it } from 'vitest';
import { STATE_GUIDES } from './stateGuides';
import { TIMELINE } from './states/preForeclosure';
import { proGuideByKey } from './proGuide';
import { LESSON_CHECKS } from './lessons/checks';
import { lessonByKey } from './lessons/index';
import { COUNTY_OFFICES } from './countyOffices';
import { GUIDE_SOURCES } from '../content/guideSources';
import { saleDocsFor } from './saleDocs';

// California fixes from the fifth California review (cafix5): Civil Code 2924m as in force from January 1, 2027 (AB 1957)
// has no owner-occupant exception and covers sales under a first deed of trust (F1); Siskiyou County's office links
// moved (F2); the Los Angeles 2026A terms PDF is gone, so its figures are asterisked (F3); a sheriff's notice states a
// redemption right only when there is one (F4); the 2026 homestead figures are the statute's (F5); the bank-owned
// guide's live-in line is told from the investor's side (F6); and California's bank-owned documents drop Nevada's
// NRS 113.150(6) (TOOLS LOW).
const guide = (key: string) => JSON.stringify(STATE_GUIDES.find((g) => g.key === key));

describe('F1: Civil Code 2924m from January 1, 2027', () => {
  it('the trustee-sale guide has no owner-occupant exception and names first-lien sales', () => {
    const g = guide('caforeclosure');
    expect(g).not.toMatch(/prospective owner-occupant|unless you plan to live there|not moving in/);
    expect(g).toContain('under a first deed of trust or mortgage');
    expect(g).toContain('There is no exception for a winning bidder who will live there');
    expect(g).toContain('even if you’ll live in one unit: the law has no exception for that');
    expect(g).toContain('It is a 2-unit building, so the sale is not final yet.');
    // (Sales this month fall under the earlier text: dated.)
    expect(g).toContain('A sale held through December 31, 2026 falls under the earlier version of 2924m');
    // (calows2, CA9 CC F3: confirmed from the official 2025–2026 text, so no asterisk on it now.)
    // (calows3, C10-F2 and CL10-2: now a numbered list of the conditions, with the exclusions and the affidavit deadline.)
    expect(g).toContain('the sale is final at once if the winning bidder meets all of these (Civ 2924m(a)(1), (c)(1) and 2924h(c), as in effect through 2026):');
  });
  it('the pre-foreclosure timeline, lesson, insurance pro guide and check drop the owner-occupant exception', () => {
    const pre = TIMELINE.CA!.map((l) => l.text).join(' ');
    expect(pre).not.toMatch(/owner-occupant/);
    expect(pre).toContain('no exception for a winning bidder who will live there');
    expect(JSON.stringify(lessonByKey('forced-sales'))).not.toMatch(/owner-occupant wins/);
    expect(JSON.stringify(proGuideByKey('insurance'))).not.toMatch(/owner-occupant/);
    const checks = JSON.stringify(Object.values(LESSON_CHECKS).flat().filter((c) => /2924m/.test(c.q)));
    expect(checks).not.toMatch(/owner-occupant/);
    expect(checks).toContain('From January 1, 2027, that holds even if you’ll live in one unit');
  });
});

describe('F2: Siskiyou County office links', () => {
  it('point at the county’s current pages', () => {
    const o = COUNTY_OFFICES['CA/Siskiyou'];
    expect([o.taxSale?.url, o.treasurer?.url, o.assessor?.url, o.recorder?.url, o.sheriff?.url]).toEqual([
      'https://www.siskiyoucounty.gov/792/Tax-Sale-Auction',
      'https://www.siskiyoucounty.gov/176/Treasurer-Tax-Collector',
      'https://www.siskiyoucounty.gov/211/Assessor-Recorder',
      'https://www.siskiyoucounty.gov/268/Recorder-Division',
      'https://www.siskiyoucounty.gov/733/Civil-Division',
    ]);
  });
});

describe('F3: Los Angeles County terms', () => {
  it('cite the TTC’s auction page and asterisk the example figures', () => {
    const g = guide('catax');
    expect(g).not.toContain('2026A-Terms-and-Conditions.pdf');
    expect(g).toContain('https://ttc.lacounty.gov/schedule-of-upcoming-auctions/');
    expect(GUIDE_SOURCES.find((s) => s.id === 'guide-ca-6')?.url).toBe('https://ttc.lacounty.gov/schedule-of-upcoming-auctions/');
    for (const t of ['may not trespass.*', 'whichever is greater.*', '60 to 70 days after the sale.*', 'may cancel a sale for that.*', '(Los Angeles County example)*']) expect(g).toContain(t);
  });
});

describe('F4 and F5: the sheriff sales guide', () => {
  it('says the notice states a redemption right only when there is one (CCP 729.010(b)(1))', () => {
    const g = guide('casheriff');
    expect(g).not.toContain('has to say whether');
    expect(g).toContain('When the sale is subject to a right of redemption');
    expect(g).toContain('If it doesn’t say so, there’s no redemption period.');
  });
  it('gives the 2026 homestead floor and ceiling from CCP 704.730', () => {
    const g = guide('casheriff');
    expect(g).toContain('never less than $373,175 or more than $746,350 for 2026');
    expect(g).not.toMatch(/about \$370,000|about \$740,000/);
  });
});

describe('F6: the bank-owned guide’s live-in line', () => {
  it('is told from the investor’s side, with the 2-to-4-unit case only', () => {
    const g = guide('careo');
    expect(g).not.toContain('If you’re buying to live there, say so.');
    expect(g).toContain('as an investor, ask your agent when that period ends and offer after it');
    expect(g).toContain('If you’ll live in one unit of a duplex, triplex or fourplex as your main home');
  });
});

describe('TOOLS LOW: the bank’s addendum on the documents tab', () => {
  const addendum = (st: string) => saleDocsFor('careo', st).find((d) => d.name === 'The bank’s addendum')?.check ?? '';
  it('drops Nevada’s NRS 113.150(6) in California and keeps it in Nevada', () => {
    expect(addendum('CA')).not.toMatch(/Nevada|NRS/);
    expect(addendum('CA')).toContain('any waiver of your disclosure remedies');
    expect(saleDocsFor('reo', 'NV').find((d) => d.name === 'The bank’s addendum')?.check).toContain('in Nevada, one must be signed and notarized to count, NRS 113.150(6)');
  });
});
