// The key facts the guides teach (numbers, deadlines, rules), each tied to the official sources that support it
// and the date it was last checked against them.
//
// `where` lists exact text on the site that states the fact. If someone edits that text, the test in
// src/content/content.test.ts fails until the fact is checked again against its sources and this entry is updated
// (new text, new `checked` date). That way no number changes without being re-verified.

export interface Fact {
  id: string;
  /** The fact in plain words. */
  claim: string;
  /** Ids from src/content/sources.ts. */
  sources: string[];
  /** When the fact was last checked against those sources (YYYY-MM-DD). */
  checked: string;
  /** Where the site states it: file (from the repo root) and a piece of text that must appear in it. */
  where: { file: string; text: string }[];
  /** Official sources disagree, or something to watch. */
  note?: string;
}

const PB = 'src/lib/playbooks.ts';
const CL = 'src/lib/buyerChecklists.ts';

export const FACTS: Fact[] = [
  // ---------------- Clark County tax sale (tax deed) ----------------
  {
    id: 'tax-deposit',
    claim: 'Registering for the Treasurer’s auction takes a $5,000 deposit in certified funds, credited if you win.',
    sources: ['treasurer-faq', 'treasurer-notice-2025-05'],
    checked: '2026-09-27',
    where: [{ file: PB, text: '$5,000 per bidder in certified funds' }],
  },
  {
    id: 'tax-deposit-refund',
    claim: 'Unsuccessful bidders’ deposits are refunded a few weeks after the sale.',
    sources: ['treasurer-faq', 'treasurer-notice-2025-05'],
    checked: '2026-09-27',
    where: [{ file: CL, text: '2–3 weeks in its FAQ and 4–5 weeks in past auction notices' }],
    note: 'Sources disagree: the FAQ says 2–3 weeks, the May 2025 notice says about 4–5 weeks. The site gives both.',
  },
  {
    id: 'tax-bidder-cap',
    claim: 'Registration is capped at 280 bidders.',
    sources: ['treasurer-notice-2025-05'],
    checked: '2026-09-27',
    where: [{ file: PB, text: 'Capped at 280 bidders' }],
  },
  {
    id: 'tax-payment-deadline',
    claim: 'Winning bids are paid in full the same day by 1:00 p.m.; parcels re-auctioned at 2:00 p.m. are paid by 4:30 p.m.',
    sources: ['treasurer-faq', 'treasurer-notice-2025-05'],
    checked: '2026-11-19',
    where: [{ file: PB, text: '1:00 p.m. in the Treasurer\'s notices (4:30 p.m. for parcels re-auctioned at 2:00 p.m.)' }],
  },
  {
    id: 'tax-deed-name',
    claim: 'The deed goes to the bidder name on the registration form, which must be an individual, not a company, LLC or trust.',
    sources: ['treasurer-notice-2025-05'],
    checked: '2026-11-11',
    where: [
      { file: PB, text: 'registration form requires an individual’s name, not a company, LLC or trust' },
      { file: CL, text: 'which must be an individual’s name, not a company, LLC or trust' },
      { file: 'src/practice/scenarios.ts', text: 'which must be an individual’s name' },
    ],
  },
  {
    id: 'tax-payoff-deadline',
    claim: 'The owner and others NRS 361.585 lists (such as a lender, a judgment creditor or the person the property was assessed to) can pay the taxes, penalties, interest and costs until close of business on the third business day before the sale.',
    sources: ['nrs-361', 'treasurer-faq'],
    checked: '2026-11-11',
    where: [{ file: PB, text: 'can pay the taxes, penalties, interest and costs until close of business on the third business day before the sale' }],
  },
  {
    id: 'tax-sid-certificate',
    claim: 'If a city, town or county sold an SID lien certificate on the parcel and tells the Treasurer in time, the buyer must pay it within 20 days or the tax sale is void, and the Treasurer may keep up to 10% of the purchase amount for administrative costs.',
    sources: ['nrs-361'],
    checked: '2026-09-27',
    where: [{ file: PB, text: 'the tax sale is void and the Treasurer may keep up to 10% of what you paid for administrative costs (NRS 361.595)' }],
  },
  {
    id: 'tax-challenge-window',
    claim: 'Former owners have 2 years after the Treasurer’s deed is delivered to sue to recover the land.',
    sources: ['nrs-361'],
    checked: '2026-09-27',
    where: [{ file: PB, text: 'for 2 years after the Treasurer’s deed is delivered' }],
  },
  {
    id: 'irs-7425',
    claim: 'When a sale wipes out (discharges) a junior federal tax lien, the U.S. can still redeem within 120 days of the sale, or the state redemption period if longer (26 USC 7425(d); 28 USC 2410(c); IRM 5.17.2.8.2.3). A sale that does not discharge the lien leaves it on the property.',
    sources: ['usc-26-7425'],
    checked: '2026-10-07',
    where: [
      { file: PB, text: 'within 120 days (26 U.S.C. 7425)' },
      { file: PB, text: 'If the sale wiped out a junior federal tax lien, the U.S. can buy it back for 120 days' },
      { file: 'src/lib/stateGuides.ts', text: 'the U.S. can buy it back within 120 days (26 U.S.C. 7425(d))' },
    ],
  },
  {
    id: 'hud-exclusive-period',
    claim: 'For HUD REO listed on or after May 30, 2025, owner-occupants, government entities and HUD-approved nonprofits get a 15-day exclusive listing period (5 days for uninsured homes).',
    sources: ['hud-ml-2025-13'],
    checked: '2026-10-04',
    where: [
      { file: PB, text: 'get the first 15 days (5 days for homes marked “uninsured”) (HUD Mortgagee Letter 2025-13)' },
      { file: 'src/lib/stateGuides.ts', text: 'get the first 15 days (5 days for homes marked “uninsured”)' },
    ],
  },

  // ---------------- SID lien certificates ----------------
  {
    id: 'sid-schedule-2027',
    claim: 'Clark County plans sales on January 28, March 25, July 29 and September 23, 2027. Henderson plans a sale on April 27, 2027.',
    sources: ['amg-sid-notice'],
    checked: '2026-12-21',
    where: [{ file: PB, text: 'Clark County plans sales on January 28, March 25, July 29 and September 23, 2027. Henderson plans a sale on April 27, 2027.' }],
  },
  {
    id: 'sid-interest',
    claim: 'SID lien certificates earn 1% a month simple interest on the original amount paid (NRS 271.610); NRS 271.595 caps the redemption interest at 1% a month.',
    sources: ['nrs-271', 'treasurer-faq'],
    checked: '2026-10-04',
    where: [
      { file: PB, text: '1% a month simple interest on the certificate pric' },
      { file: PB, text: '(NRS 271.610; NRS 271.595 caps the redemption interest at 1% a month)' },
    ],
  },
  {
    id: 'sid-redemption',
    claim: 'The owner has 120 days to redeem, or 2 years if there is a home or significant improvements.',
    sources: ['nrs-271'],
    checked: '2026-09-27',
    where: [{ file: PB, text: 'the wait can be 2 years instead of 120 days' }],
  },
  {
    id: 'sid-expiry',
    claim: 'A certificate expires 3 years after the redemption period ends if the holder never asks for a deed.',
    sources: ['nrs-271'],
    checked: '2026-09-27',
    where: [{ file: PB, text: 'the certificate expires 3 years after the redemption period ends' }],
  },

  // ---------------- Trustee sales (NRS 107) ----------------
  {
    id: 'trustee-timeline',
    claim: 'At least 3 months pass after the notice of default before a notice of sale.',
    sources: ['nrs-107'],
    checked: '2026-09-27',
    where: [{ file: PB, text: 'Notice of default, then at least 3 months, then a notice of sale' }],
  },
  {
    id: 'trustee-notice',
    claim: 'The notice of sale is posted for 20 days and published once a week for 3 weeks.',
    sources: ['nrs-107'],
    checked: '2026-09-27',
    where: [{ file: PB, text: 'Posted for 20 days and published once a week for 3 weeks' }],
  },
  {
    id: 'trustee-mediation',
    claim: 'Owner-occupants can petition for foreclosure mediation within 30 days after the notice of default is served.',
    sources: ['nrs-107', 'courts-mediation'],
    checked: '2026-09-27',
    where: [{ file: PB, text: 'foreclosure mediation within 30 days after the notice of default is served' }],
  },
  {
    id: 'trustee-challenge',
    claim: 'If the trustee didn’t substantially follow the law, a lawsuit filed within 30 days after the trustee’s deed is recorded (with a lis pendens recorded within 5 days of filing) can void the sale; without proper notice, 90 days from the sale.',
    sources: ['nrs-107'],
    checked: '2026-09-27',
    where: [
      { file: PB, text: 'filed within 30 days after the trustee’s deed is recorded' },
      { file: PB, text: 'has 90 days from the sale date (NRS 107.080)' },
    ],
  },
  {
    id: 'possession-notices',
    claim: 'Former owners get a 3-day notice; tenants generally at least 60 days; bona fide tenants at least 90 days under federal law.',
    sources: ['nrs-040', 'usc-12-5220'],
    checked: '2026-09-27',
    where: [
      { file: PB, text: 'Former owners get a 3-day notice (NRS 40.255)' },
      { file: PB, text: 'Bona fide tenants get at least 90 days’ written notice under federal law' },
    ],
  },

  // ---------------- HOA foreclosure (NRS 116) ----------------
  {
    id: 'hoa-super-priority',
    claim: 'Up to 9 months of regular HOA dues, plus exterior upkeep, nuisance-abatement or water- or sewage-leak charges the HOA incurred on the unit and capped collection costs, rank ahead of the first mortgage (NRS 116.3116(3), (5)).',
    sources: ['nrs-116'],
    checked: '2026-11-12',
    where: [{ file: PB, text: 'Up to 9 months of regular dues, plus any exterior upkeep, nuisance-abatement or water- or sewage-leak charges' }],
  },
  {
    id: 'hoa-redemption',
    claim: 'After an HOA sale the owner has 60 days to redeem at the price plus 1% a month, plus taxes and assessments paid.',
    sources: ['nrs-116'],
    checked: '2026-09-27',
    where: [
      { file: PB, text: 'subject to a 60-day redemption period' },
      { file: PB, text: '60 days after the sale. The redeemer pays your price plus 1% a' },
    ],
  },
  {
    id: 'hoa-lender-payment',
    claim: 'If the lender pays the super-priority amount at least 5 days before the sale, the buyer takes subject to the first mortgage (NRS 116.31166(1)); the payment must be recorded at least 2 days before the sale for the sale to go ahead (NRS 116.31164(2)).',
    sources: ['nrs-116'],
    checked: '2026-11-11',
    where: [{ file: PB, text: 'must then be recorded at least 2 days before the sale (NRS 116.31164(2))' }],
  },

  // ---------------- Sheriff / execution sales (NRS 21) ----------------
  {
    id: 'sheriff-schedule-2027',
    claim: 'Clark County schedules real-property sheriff sales on Wednesdays only in 2027. The 2026 schedule allowed Tuesday through Thursday.',
    sources: ['sheriff-sales'],
    checked: '2026-12-21',
    where: [{ file: PB, text: 'Clark County schedules real-property sheriff sales on Wednesdays only in 2027. The 2026 schedule allowed Tuesday through Thursday.' }, { file: PB, text: 'North entrance steps of the Regional Justice Center, 200 Lewis Ave., Las Vegas, NV 89101' }],
  },
  {
    id: 'sheriff-redemption',
    claim: 'After an execution sale the debtor can redeem for 1 year at the price plus 1% a month; rents collected are subtracted.',
    sources: ['nrs-021'],
    checked: '2026-11-12',
    where: [
      { file: PB, text: 'subtracted from the payoff (NRS 21.250)' },
      { file: PB, text: 'other creditors can redeem from that creditor within 60 days' },
    ],
  },
  {
    id: 'sheriff-homestead',
    claim: 'A recorded homestead protects up to $605,000 of equity from a judgment creditor’s execution, but not from a mortgage or deed of trust the owner signed, taxes or mechanic’s liens; if sold for excess equity, no bid under $605,000 can be accepted.',
    sources: ['nrs-021', 'nrs-115'],
    checked: '2026-09-28',
    where: [{ file: PB, text: 'up to $605,000 of equity is protected from a judgment creditor’s execution' }],
  },

  // ---------------- IRS seizure sales ----------------
  {
    id: 'irs-redemption',
    claim: 'After an IRS seizure sale the owner can redeem for 180 days at the price plus 20% a year, compounded daily.',
    sources: ['irs-auctions'],
    checked: '2026-09-27',
    where: [
      { file: PB, text: 'pay your price plus 20% a year, compounded daily' },
      { file: PB, text: 'A certificate of sale; a deed after 180 days' },
    ],
  },

  // ---------------- Bank-owned / government-owned ----------------
  {
    id: 'fannie-first-look',
    claim: 'Fannie Mae and Freddie Mac give owner-occupants a First Look period before investors can offer (30 days for both since September 2021); Freddie Mac leaves multi-family homes and vacant land out of it; the listing shows the current period.',
    sources: ['homepath', 'homesteps'],
    checked: '2026-12-10',
    where: [{ file: PB, text: 'Owner-occupants, public entities and some nonprofits get a 30-day “First Look” period on Fannie Mae and Freddie Mac homes before investors can offer (since September 2021). Freddie Mac leaves multi-family homes and vacant land out of its First Look. The listing shows the days left' }],
  },
];
