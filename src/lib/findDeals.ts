import { fmtDate } from './status';
// Find Deals: where to look for properties, by state and county. Official sources first; other sites (listing
// portals and auction marketplaces) only in their own, clearly labeled list (CLAUDE.md).
import { REO_SOURCES, reoWhatFor } from './reoSources';
import type { StateCode } from './regions';
import type { CountyOffices } from './countyOffices';

export interface DealSource {
  name: string;
  url: string; // an outside https link, or an internal #/ page
  what: string;
  /** National sellers only: federal agencies, Fannie Mae and Freddie Mac, or banks (shown as separate groups). */
  group?: 'government' | 'gse' | 'bank';
}

/** Official sellers that cover every state we serve: federal agencies, Fannie Mae and Freddie Mac, and banks. */
export const NATIONAL_OFFICIAL: DealSource[] = REO_SOURCES.map((s) => ({
  name: s.name,
  url: s.name === 'HUD Home Store' ? 'https://www.hudhomestore.gov/' : s.url,
  what: s.what,
  group: s.group,
}));

/** The national sellers, worded for the visitor's state (the Clark County page's search tips don't apply elsewhere). */
export const nationalOfficialFor = (stateName: string): DealSource[] =>
  NATIONAL_OFFICIAL.map((s) => ({
    ...s,
    what: reoWhatFor(s.what, stateName),
  }));

/** The kinds of official sellers to look for in any county. */
export const WHERE_TO_LOOK: { title: string; what: string }[] = [
  { title: 'Tax sales', what: 'The county treasurer or tax collector sells properties (or tax liens) with unpaid property taxes. Look for the county’s tax sale or auction page.' },
  { title: 'Trustee sales (foreclosure auctions)', what: 'Lenders’ trustees sell homes at public auction after a notice of sale is recorded with the county recorder and published.' },
  { title: 'Sheriff and court sales', what: 'The sheriff or constable sells property to pay court judgments, including court-ordered foreclosures.' },
  { title: 'Bank-owned and government homes', what: 'Homes a lender or government agency already owns, most often after a foreclosure, sold usually through a listing agent.' },
];

/** What we've already built for a county, on this site. Other counties show the general guide until researched. */
export const COUNTY_PAGES: Record<string, DealSource[]> = {
  'NV/Clark': [
    { name: 'Live tax sales', url: '#/live', what: 'Upcoming county tax sales we’ve checked against the official lists, where a county posts one, and IRS sales.' },
    { name: 'Trustee and HOA foreclosure auctions', url: '#/pre-foreclosures/where-notices', what: 'Where their notices of sale are recorded, posted and published, and how to follow a home to its auction.' },
    { name: 'Bank-owned & government homes', url: '#/bank-owned', what: 'Where Clark County bank-owned and government homes are listed, and how each one sells.' },
    { name: 'Short sales', url: '#/short-sales', what: 'How short sales work in Nevada and how to find them through an agent.' },
    { name: 'Business assets & closures', url: '#/business-assets', what: 'Court, receiver and government sales of business property and equipment.' },
    { name: 'Pre-foreclosures (not for sale)', url: '#/pre-foreclosures', what: 'How a foreclosure moves from the first notice to the auction, and where the notices are filed.' },
    { name: 'Sale guides', url: '#/playbooks', what: 'Rules for tax, trustee, HOA, sheriff and IRS sales in your selected state, step by step.' },
  ],
};
/** Statewide pages for a Nevada county with no county-specific list yet. */
export const NV_STATEWIDE_PAGES: DealSource[] = [
  { name: 'Sale guides', url: '#/playbooks', what: 'Nevada’s tax sales, SID lien certificates, trustee, HOA, sheriff and IRS sales, bank-owned homes, short sales and commercial property, step by step (with Clark County details; check your county’s own rules).' },
  { name: 'Bank-owned & government homes', url: '#/bank-owned', what: 'Where Nevada bank-owned and government homes are listed, and how each one sells.' },
  { name: 'Short sales', url: '#/short-sales', what: 'How short sales work in Nevada and how to find them through an agent.' },
];

/** California's own guides on this site, for any California county (no county has a live sale list here yet). */
export const CA_STATEWIDE_PAGES: DealSource[] = [
  { name: 'Sale guides', url: '#/playbooks?state=CA', what: 'California’s tax sales, trustee (foreclosure), HOA, sheriff and IRS sales, bank-owned homes, short sales and commercial property, step by step (check your county’s own rules).' },
  { name: 'Bank-owned & government homes', url: '#/bank-owned', what: 'Where bank-owned and government homes are listed, and how each one sells.' },
  { name: 'Short sales', url: '#/playbooks/cashort', what: 'How short sales work in California and how to find them through an agent.' },
];

export const countyKey = (state: StateCode, county: string) => `${state}/${county}`;

/** Listing portals and auction marketplaces: useful, but not the official seller. Shown only under "Other sites". */
export const OTHER_SITES: { group: string; sites: DealSource[] }[] = [
  {
    group: 'Home listing sites',
    sites: [
      { name: 'Zillow', url: 'https://www.zillow.com/', what: 'Homes for sale, including foreclosure and bank-owned listings when available.' },
      { name: 'Realtor.com', url: 'https://www.realtor.com/', what: 'Homes listed by agents on the local MLS.' },
      { name: 'Redfin', url: 'https://www.redfin.com/', what: 'Homes listed for sale, with sold prices to compare.' },
    ],
  },
  {
    group: 'Online auction companies',
    sites: [
      { name: 'Auction.com', url: 'https://www.auction.com/', what: 'Foreclosure and bank-owned auctions run by a private company.' },
      { name: 'Xome', url: 'https://www.xome.com/', what: 'Bank-owned and foreclosure auctions run by a private company.' },
      { name: 'Hubzu', url: 'https://www.hubzu.com/', what: 'Online auctions of bank-owned homes.' },
      { name: 'Bid4Assets', url: 'https://www.bid4assets.com/', what: 'Online auctions; some counties hold their official tax sales here, so start from the county’s own page.' },
    ],
  },
  {
    group: 'Commercial property',
    sites: [
      { name: 'LoopNet', url: 'https://www.loopnet.com/', what: 'Commercial property for sale and lease.' },
      { name: 'Crexi', url: 'https://www.crexi.com/', what: 'Commercial property listings and auctions.' },
    ],
  },
];

/** How forced sales work in each state, in one line each (from the forced-sales lesson). */
export const STATE_SALES: Record<StateCode, string[]> = {
  NV: [
    'Tax sales: about a year after taxes go unpaid, the county issues a certificate (a county record, not something you can buy), and the owner has 2 years (1 if abandoned) to pay. If they don’t, the Treasurer takes a deed and holds the property in trust for the state and county, then auctions it with a quitclaim deed (a deed with no promise about title). In all, about 3 years of unpaid taxes (2 if abandoned).',
    'Foreclosures: trustee auctions at least 3 months after the notice of default, with 20 days’ posted notice. The owner can’t redeem afterward, but if the sale wiped out a junior federal tax lien, the United States can redeem within 120 days (26 USC 7425). For 30 days after the trustee’s deed is recorded (90 days after the sale for anyone who wasn’t properly notified), a lawsuit can still void the sale (NRS 107.080(5), (6)), so ask your title company or attorney before you spend on repairs.',
    'HOA, sheriff and IRS sales: you get a certificate of sale first, and for a set time the former owner, and some lenders or creditors with liens on the property, can buy it back: 60 days after an HOA sale, 1 year after a sheriff’s sale, 180 days after an IRS seizure sale. Each sale guide says who can redeem and how.',
    'Lien certificates: not an auction of the property. Counties and cities with special improvement districts (Clark and Washoe counties and some cities) sell their SID lien certificates under NRS 271. You buy the lien, not the property; the owner can redeem for 2 years if there was a home or other significant improvement, as the county or city decides, otherwise 120 days; plan on 2 years until the Treasurer confirms.',
  ],
  CA: [
    'Tax sales: the tax collector sells tax-defaulted property after 5 years (3 for nonresidential commercial), usually online.',
    'Foreclosures: trustee auctions at least 3 months after the notice of default; on 1–4 unit homes, eligible bidders have 15 days after the sale to say they’ll bid, and up to 45 days to make that bid (Civil Code 2924m). The owner can’t redeem afterward. If the sale wiped out a junior federal tax lien, the United States can still redeem within 120 days (26 USC 7425).',
    'HOA sales: an HOA can foreclose only once unpaid assessments reach $1,800 or are more than 12 months late (Civil Code 5720). After a nonjudicial HOA sale the former owner can redeem for 90 days (Civil Code 5715(b)), and the trustee’s deed comes only after that (CCP 729.080).',
    'Sheriff’s (court) sales: after a judicial foreclosure whose judgment allows a deficiency, the sale is subject to redemption, and the notice of sale says so. The former owner can redeem for 3 months if the sale paid the debt with interest and costs, otherwise 1 year (CCP 729.010, 729.030). You get a certificate of sale first and the deed after (CCP 729.040, 729.080).',
    'IRS sales: after an IRS seizure sale, the owner, or anyone with an interest in the property or a lien on it, can redeem for 180 days by paying your price plus 20% a year (26 U.S.C. 6337(b)). You get a certificate of sale first and the deed after (6338).',
  ],
  AZ: [
    'Tax sales: the county treasurer sells tax liens, not property, each February; bidders bid the interest rate down from 16%. Separately, the county board of supervisors auctions land the state already took by tax deed (A.R.S. 42-18301 to 42-18303).',
    'Foreclosures: trustee auctions no sooner than the 91st day after the notice of sale; the winner pays by 5 p.m. the next business day, and the owner can’t redeem afterward (A.R.S. 33-811). One exception: if the sale wiped out a junior federal tax lien, the United States can redeem within 120 days (or the state period if longer); if the IRS wasn’t properly notified, its lien stays (26 USC 7425).',
  ],
  UT: [
    'Tax sales: the county auditor sells property in May or June, four years after the taxes went delinquent.',
    'Foreclosures: trustee auctions at least 3 months after the notice of default; bids can’t be withdrawn, and the owner can’t redeem afterward. If the sale wiped out a junior federal tax lien, the United States can still redeem within 120 days (26 USC 7425).',
  ],
  TX: [
    'Tax sales: after a court judgment, a sheriff or constable auctions the property on the first Tuesday of the month; the owner can redeem for 180 days, or 2 years for a homestead, land designated for agricultural use or a mineral interest.',
    'Foreclosures: trustee auctions on the first Tuesday of the month, between 10 a.m. and 4 p.m., with at least 21 days’ notice; after a mortgage foreclosure the owner has no right to redeem. After a property tax loan foreclosure they do (Tax Code 32.06(k)). If the sale wiped out a junior federal tax lien, the United States can still redeem within 120 days; a lien the sale didn’t wipe out stays on title.',
  ],
};

/** The offices Find Deals lists for a county, in order. */
export const OFFICE_LABELS = [
  { key: 'taxSale', name: 'Tax sale', what: 'The county’s tax sale page: dates, rules, deposits and how to bid.' },
  { key: 'treasurer', name: 'Treasurer / tax collector', what: 'Tax bills, unpaid taxes and sale notices.' },
  { key: 'assessor', name: 'Assessor', what: 'Parcel numbers, owners of record, values and parcel maps.' },
  { key: 'recorder', name: 'Recorder', what: 'Deeds, loans, liens and foreclosure notices on record.' },
  { key: 'sheriff', name: 'Sheriff’s civil unit', what: 'Sheriff’s sales of property to pay court judgments.' },
] as const;

/** Texas names its offices differently: the tax assessor-collector, the appraisal district, the county clerk. */
const OFFICE_LABELS_TX = [
  { key: 'taxSale', name: 'Tax sale', what: 'Where the county lists its tax sales (held by the sheriff or a constable): dates, rules and how to register.' },
  { key: 'treasurer', name: 'Tax assessor-collector', what: 'Tax bills, unpaid taxes and the statement you need before you bid.' },
  { key: 'assessor', name: 'Appraisal district', what: 'Parcel (account) numbers, owners of record, values and maps.' },
  { key: 'recorder', name: 'County clerk', what: 'Deeds, loans, liens and foreclosure notices on record.' },
  { key: 'sheriff', name: 'Sheriff or constable', what: 'Sheriff’s and constables’ sales of property to pay taxes or court judgments.' },
] as const;

/** The office labels for a state. */
export const officeLabelsFor = (state: StateCode) => state === 'TX' ? OFFICE_LABELS_TX : state === 'AZ'
  ? OFFICE_LABELS.map((o) => o.key === 'sheriff' ? { ...o, name: 'Sheriff or constable' } : o)
  : OFFICE_LABELS;

/** An office only some counties have: special improvement district (SID) lien certificate sales (NRS 271). */
const SPECIAL_ASSESSMENT = { key: 'specialAssessment', name: 'Special improvement district (SID) lien sale', what: 'You buy a lien certificate, not the property: sale dates, payment and the owner’s time to redeem.' } as const;

/** Keep every office's purpose visible when a county uses one shared page. */
export const countyOfficeCards = (state: StateCode, offices?: CountyOffices): DealSource[] => {
  const cards = new Map<string, DealSource>();
  for (const label of [...officeLabelsFor(state).slice(0, 1), ...(offices?.specialAssessment ? [SPECIAL_ASSESSMENT] : []), ...officeLabelsFor(state).slice(1)]) {
    const office = offices?.[label.key];
    if (!office) continue;
    // (A California county with no tax-sale page of its own: the link is where it announces its sales, not a sale page.)
    const noPage = state === 'CA' && label.key === 'taxSale' && !office.contactOnly && /^No tax-sale page/i.test(office.note ?? '');
    const description = noPage
      ? 'Where the county announces its tax sales. Ask the office for dates, rules, deposits and how to bid.'
      : office.contactOnly
      ? 'Official office contact or directory. Ask the office about these services and where current records or sale information are published.'
      : label.key === 'sheriff'
        ? 'Civil services and judgment enforcement. Confirm any current property sales, notices and bidding rules with the office.'
        : label.what;
    const name = `${label.name}${office.contactOnly ? ' — contact / directory' : ''}`;
    const what = `${description}${office.note ? ` ${office.note}` : ''} ${office.checked ? `Reviewed ${fmtDate(office.checked)}.${/Confirm /.test(description) ? '' : ' Confirm current details with the office.'}` : 'No verification date recorded. Confirm this link and current details with the county before relying on it.'}`;
    const previous = cards.get(office.url);
    if (previous) {
      previous.name += ` / ${name}`;
      if (!previous.what.includes(what)) previous.what += ` ${label.name}: ${what}`;
    } else cards.set(office.url, { name, url: office.url, what });
  }
  return [...cards.values()];
};
