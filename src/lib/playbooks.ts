// Nevada / Clark County playbooks: how each kind of forced sale actually works, step by step.
// Facts come from the Nevada Revised Statutes and Clark County's own pages (see `sources`).
// Anything that changes each sale (dates, deposits, deadlines) says to confirm in the current notice.
// Examples are illustrative, not real properties or transactions.

import type { ProKey } from './proGuide';
import type { SaleType } from '../types';
import type { StateCode } from './regions';
import { STATE_GUIDES } from './stateGuides';
import { TEAM } from './playbookTeam';

export interface Playbook {
  key: string;
  title: string;
  short: string; // tile label
  oneLine: string;
  /** A shorter blurb for the guide's card on the hub, when oneLine runs long. Same facts, fewer words. */
  teaser?: string;
  youGet: string;
  /** "What you get" in plain words, when the legal wording needs it; the legal line then shows beneath. */
  plain?: string;
  forSale: boolean;
  glance: { label: string; value: string }[];
  /** `link`: a page on this site the step names (shown after its text). `wide`: a long step that takes two columns on a
   *  wide screen, so it isn't a narrow column with empty cards beside it (see styles/r9-content.css). */
  steps: { title: string; detail: string; link?: { label: string; href: string }; wide?: boolean }[];
  survives: { wipedOut: string[]; mayStay: string[] };
  mistakes: { mistake: string; prevent: string }[];
  example: { title: string; story: string; lesson: string };
  team: { role: string; when: string; href?: string; pro?: ProKey }[];
  sources: { label: string; url: string }[];
  lastReviewed: string;
  /** The state whose law the guide follows; the original guides are Nevada’s (Clark County). */
  state?: StateCode;
}

export const stateOf = (p: Playbook): StateCode => p.state ?? 'NV';

const REVIEWED = '2026-09-25';
const NRS = (ch: string) => `https://www.leg.state.nv.us/NRS/NRS-${ch}.html`;
const TREASURER_FAQ = 'https://www.clarkcountynv.gov/government/elected_officials/county_treasurer/faqs';
const RECORDER = 'https://recorderecomm.clarkcountynv.gov/AcclaimWeb/';
const ASSESSOR = 'https://www.clarkcountynv.gov/government/assessor/';

const T = TEAM;

const NEVADA: Playbook[] = [
  {
    key: 'tax',
    title: 'Nevada tax sales',
    short: 'Tax sales',
    teaser: 'Homes and land about three years behind on property taxes (two if the county found it abandoned), auctioned by the county Treasurer. How the auction is held depends on the county: in person in Clark County, by sealed bid in Eureka County, online in several rural counties; check your county’s page.',
    oneLine: 'Homes and land about three years behind on property taxes (two if the county found it abandoned), auctioned by the county Treasurer. How the auction is held depends on the county: in person in Clark County, by sealed bid in Eureka County, online in several rural counties; check your county’s page. How it adds up: about a year after taxes go unpaid, the county issues a certificate (a county record, not something you can buy). The owner then has 2 years (1 if the county finds it abandoned) to pay; if they don’t, the Treasurer takes a deed in trust (holding the property in trust for the state and county; not a home loan’s deed of trust) and can auction it.',
    youGet: 'The property, by quitclaim deed from the Treasurer, with no warranty of title.',
    plain: 'The house itself, but the county makes no promise that the title is clear.',
    forSale: true,
    glance: [
      { label: 'Run by', value: 'Clark County Treasurer (holds the property in trust for the state and county)' },
      { label: 'How often', value: 'Usually in the spring; there may also be a second auction in the fall. Dates are posted on the Treasurer’s website. There is no mailing list.' },
      { label: 'Where', value: 'In person, Commission Chambers, 500 S. Grand Central Pkwy (confirm in the notice)' },
      { label: 'Register', value: 'Opens about 3–4 weeks before and closes about a week before. Capped at 280 bidders. No registration on the day.' },
      { label: 'Deposit', value: '$5,000 per bidder in certified funds; credited if you win' },
      { label: 'Payment', value: "Pay the full price the same day by the time the notice sets: 1:00 p.m. in the Treasurer's notices (4:30 p.m. for parcels re-auctioned at 2:00 p.m.). Pay in certified funds: a cashier's check, a wire or a money order. Cash is accepted too. (Sources: the Treasurer's auction notice, such as the May 2026 one, for the hours; its FAQ for the payment forms.) If you plan to wire, confirm the instructions with the Treasurer's office by phone first. No financing." },
      { label: 'Deed', value: 'A quitclaim deed to the name on your Trustee Auction Registration Form (Clark County’s name for its bidder registration form; it isn’t a foreclosure trustee’s sale). Once any SID payoff is settled, it’s recorded (Clark County: within about 30 days) and mailed to you. To change the name later, you record your own new deed' },
      { label: 'After the sale', value: 'The former owner can’t buy it back (if the sale wiped out a federal tax lien, the United States can redeem within 120 days, 26 U.S.C. 7425(d)). But for 2 years after the Treasurer’s deed is delivered, the former owner, or anyone else claiming the land, can sue to recover it (NRS 361.600). County FAQs say title companies may not insure during that time; a quiet title action, or (Douglas County’s FAQ says) the former owner claiming the excess proceeds, can shorten it. The excess-proceeds claim is between the former owner (or a lienholder) and the county Treasurer, not the buyer (NRS 361.610): don’t contact the former owner about it.' },
    ],
    steps: [
      { title: 'Get the list and the notice', detail: 'The Treasurer publishes the parcel list and the auction information notice before each sale. The owner and others the law lists (such as a lender, a judgment creditor or the person the property was assessed to) can pay the taxes, penalties, interest and costs until close of business on the third business day before the sale. Parcels that get paid are crossed off the list (called lined out) (NRS 361.585).' },
      { title: 'Narrow the list', detail: 'Match every parcel number on the Assessor map. Throw out strips, common areas, landlocked lots and anything you can’t use or sell.' },
      { title: 'Research each finalist', detail: 'Search the Recorder for liens (IRS, city, sewer, special assessments). Check zoning with the city or county. Look for occupants from the street. If someone holds an unpaid special improvement district (SID) lien certificate on the parcel, the city or county can file a sworn statement (an affidavit) with the Treasurer until the close of business 3 business days before the sale. Ask the Treasurer after that cutoff, before you bid, whether one was filed: if one was and you win, you must pay what’s owed within 20 days after the sale or the sale is void (NRS 361.595(6)). Don’t go onto the property: it’s privately owned until the new deed is recorded, and Clark County warns you may be trespassing. The county makes no promises about the condition or the liens.' },
      { title: 'Set a maximum bid for each', detail: 'Count every cost: a quiet title action (a court case that confirms you own the property free of old claims), liens that may stay, repairs, holding costs and possession. For an uncontested quiet title, attorneys often quote about $1,500–$5,000 or more; a contested one costs far more.* Get a quote. Use Analyze a deal (Fix and flip) to find your walk-away price.' },
      { title: 'Register and pay the deposit', detail: 'In Clark County, register online or at the Treasurer’s office by the deadline, with the $5,000 certified-funds deposit (other counties set their own). The deed will be issued to exactly the name on your form, so decide that first.' },
      { title: 'Auction day', detail: 'In Clark County, only the registered bidder can bid, by showing their bidder card. Parcels are offered one at a time in the published order. The auctioneer reads the parcel number and minimum bid. Arrive early. The notice has the day’s rules.' },
      { title: 'Pay by the deadline', detail: 'In Clark County, pay by 1:00 p.m.: pay in full for every parcel you win. If you don’t, you lose the deposit and are banned from future sales. Unsold or unpaid parcels may be re-auctioned at 2:00 p.m.' },
      { title: 'After you pay', detail: 'If you didn’t check before you bid, ask the Treasurer now whether a city, town or county filed a special improvement district (SID) affidavit for the parcel (a sworn statement that an SID lien certificate is unpaid; the filing cutoff is 3 business days before the sale). If one was, pay that city, town or county within 20 days after the sale, or the sale is void and the Treasurer may keep up to 10% of what you paid (NRS 361.595(6)). Ask your insurer whether you can bind coverage from the day you pay. Once any SID payoff is settled, the Treasurer records your quitclaim deed (Clark County: within about 30 days; ask your Treasurer) and mails it to you; once it’s recorded, secure the property. If anyone lives there, plan possession with an attorney (Clark County says it won’t help). Ask a title company when they can insure. Many need a quiet title action first.' },
    ],
    survives: {
      wipedOut: ['The delinquent property taxes and costs paid by your bid', 'Most private liens and mortgages (confirm with a title professional)'],
      mayStay: ['Federal tax liens. A lien survives if the IRS wasn’t notified at least 25 days before the sale. No notice is needed for a lien filed 30 days or less before the sale. Even when notified, the IRS can buy the property back within 120 days (26 U.S.C. 7425)', 'Some government and special assessment liens. If a city, town or county sold an SID lien certificate on the parcel, it can give the Treasurer an affidavit by 3 business days before the sale. Then you must pay that certificate within 20 days. If you don’t, the tax sale is void and the Treasurer may keep up to 10% of what you paid for administrative costs (NRS 361.595)', 'Easements, covenants and HOA restrictions', 'A 2-year window, after the deed is delivered, for anyone claiming the land to sue to recover it (NRS 361.600)'],
    },
    mistakes: [
      { mistake: 'Bidding on a parcel you never looked up', prevent: 'Match the parcel number on the Assessor map, not just the address.' },
      { mistake: 'Planning to resell right away', prevent: 'Budget for the wait. A title company may not insure until the 2-year window to sue after the deed has passed (NRS 361.600), unless a quiet title action is won or (Douglas County’s FAQ says) the former owner claims the excess proceeds. The excess-proceeds claim is between the former owner (or a lienholder) and the county Treasurer, not the buyer (NRS 361.610): don’t contact the former owner about it. Ask a title company before you plan a resale.' },
      { mistake: 'Registering in the wrong name', prevent: 'The deed goes to exactly the bidder name on your registration form. Clark County’s registration form requires an individual’s name, not a company, LLC or trust (check your own county’s form). To hold it in an entity, record your own deed to it after you receive the Treasurer’s deed. Ask an attorney first.' },
      { mistake: 'Hoping to buy an unsold parcel later', prevent: 'The county doesn’t sell parcels over the counter. Unsold parcels may come back at a future auction.' },
      { mistake: 'Missing the SID payoff', prevent: 'If a city, town or county filed a special improvement district (SID) affidavit for the parcel, you must pay what’s owed within 20 days after the sale, or the sale is void (NRS 361.595(6)). Ask the Treasurer after the filing cutoff (3 business days before the sale), before you bid.' },
      { mistake: 'Winning several parcels without the cash for all of them', prevent: 'Bring certified funds for everything you might win. One unpaid parcel costs the deposit and a ban.' },
    ],
    example: {
      title: 'The $3,400 lot that wasn’t a lot',
      story: 'A vacant parcel had a minimum bid of $3,400. Its assessed land value was ten times higher. On the Assessor map, it was a 12-foot strip between two houses with no street access.',
      lesson: 'Cheap parcels are often unusable. Walking away cost nothing. Buying it would have meant paying taxes on land no one can use.',
    },
    team: [T.title, T.attorney, T.lender, T.insurance, T.eviction, T.contractor, T.agent, T.cpa],
    sources: [
      { label: 'Clark County Treasurer: tax auction FAQs', url: TREASURER_FAQ },
      { label: 'Treasurer: auction list and terms (May 2026 sale)', url: 'https://treasurer.clarkcountynv.gov/auction/Auction/AuctionList' },
      { label: 'Treasurer: auction notice and registration form (May 2025, an older record)', url: 'https://treasurer.co.clark.nv.us/pdf/May%202025%20Trustee%20Auction%20Info.pdf' },
      { label: 'Clark County Treasurer: auction list', url: 'https://treasurer.clarkcountynv.gov/auction' },
      { label: 'Treasurer: past auction results', url: 'https://www.clarkcountynv.gov/government/elected_officials/county_treasurer/real-property-tax-auction-information' },
      { label: 'NRS 361 (property tax, tax sales)', url: NRS('361') },
      { label: 'Clark County Assessor', url: ASSESSOR },
      { label: 'Clark County Recorder: search records', url: RECORDER },
    ],
    lastReviewed: REVIEWED,
  },
  {
    key: 'sid',
    title: 'Nevada SID lien certificates',
    short: 'SID lien certificates',
    oneLine: 'The county or city treasurer sells the lien for unpaid special improvement district (SID) assessments. You buy a debt that earns interest, not the property.',
    youGet: 'A certificate of sale: the right to be repaid plus 1% a month. You can ask for a deed only if the owner never redeems, and the certificate expires if you wait too long.',
    plain: 'Not the house. You get the right to be repaid what you paid plus 1% a month. You can ask for the deed only if the owner never pays. That right runs out if you wait too long.',
    forSale: true,
    glance: [
      { label: 'Run by', value: 'Clark County Treasurer (special improvement districts)' },
      { label: 'Law', value: 'NRS 271' },
      { label: 'How winners are chosen', value: 'A random drawing among registered buyers, with first and second alternates. Not highest bid.' },
      { label: 'When', value: 'Usually 4 times a year (late January, March, July and September). Clark County generally holds sales at 11:00 a.m. at the Government Center. Check the individual notice for the time and location.' },
      { label: '2027 SID sales', value: 'Clark County plans sales on January 28, March 25, July 29 and September 23, 2027. Henderson plans a sale on April 27, 2027.' },
      { label: 'Register', value: 'Registration opens about 30–60 minutes before the sale. Finish registering in person before the sale starts. Bring government photo ID showing your current mailing address. The certificate is issued in that name. One registration per person. No deposit or registration fee at present. You must be 18 or older. Late arrivals can’t take part.' },
      { label: 'Payment', value: "By 10:00 a.m. the next business day (Nevada time; the Treasurer’s office is open Monday to Thursday, so after a Thursday sale that may be the next Monday*), in cash, cashier's check or money order" },
      { label: 'Interest', value: '1% a month simple interest on the certificate price, paid when the owner redeems (NRS 271.610; NRS 271.595 caps the redemption interest at 1% a month). Confirm the rate in the sale notice' },
      { label: 'Redemption', value: '2 years if there was a home or other significant improvement on the land when the sale was held, as the county or city decides; otherwise 120 days (NRS 271.595(1); Clark County Treasurer FAQ). In Clark County, the burden of proof is on the certificate buyer to show the period isn’t 2 years (Clark County Treasurer FAQ), so plan on 2 years unless you can show otherwise' },
      { label: 'Deed', value: 'After the redemption period, the law requires formal notice to the owner: personal service and posting on the property, or, if the owner is out of state or can’t be found after a diligent records search, publication and mailing (NRS 271.595). Have your attorney or a process server handle it; don’t contact the owner yourself. The owner then has 60 more days to redeem. Before a deed is issued, the District Attorney reviews the notice, and you must pay any delinquent taxes and assessments. If you never ask for a deed, the certificate expires 3 years after redemption ends (NRS 271.595).' },
      { label: 'Taxes', value: 'You file a W-9; interest over $10 is reported on a 1099-INT' },
    ],
    steps: [
      { title: 'Check the sale list', detail: 'Within 60 days after an installment goes delinquent, the County Commission tells the Treasurer to give notice of sale. Sales are usually held 4 times a year (late January, March, July and September). The list is posted about 3 weeks before. The cities hold their own SID sales too. Assessment Management Group posts the notices and lists for the county and the cities. Each city sets its own sale procedures, so read that sale’s notice.' },
      { title: 'Research the parcels', detail: 'The Assessor has parcel details but not liens, so search the Recorder too. Know what the land is in case you end up owning it.' },
      { title: 'Register in person', detail: 'Bring government photo ID with your current mailing address and fill out the buyer registration form. You must be present. Friends and family can’t register for you, and late arrivals can’t take part.' },
      { title: 'Drawing and payment', detail: "A random number generator picks the winner and two alternates for each parcel. Pay by 10:00 a.m. the next business day (Nevada time; the Treasurer’s office is open Monday to Thursday, so after a Thursday sale that may be the next Monday*) in cash, cashier's check or money order. Otherwise, the certificate goes to the first alternate, who must pay by 2:00 p.m. that same day, then the second, by 5:00 p.m. (the Treasurer can set other times for either alternate). If nobody pays for a certificate, it’s sold first come, first served at the Treasurer’s window from 8:00 a.m. the business day after that payment day. After noon, what’s left goes to the County. The County may sell them over the counter later for the price plus 1% a month." },
      { title: 'Wait for redemption', detail: 'The wait is 2 years if there was a home or other significant improvement on the land at the sale, as the county or city decides, otherwise 120 days (NRS 271.595); plan on 2 years until the Treasurer confirms. Most owners pay.* You get back the price plus 1% a month, usually 30–60 days after they redeem. If later taxes go unpaid, you may pay them and add them to the certificate. To do that, give the Treasurer written notice and your receipts.' },
      { title: 'If there is no redemption', detail: 'After the period ends, the owner must be formally served with notice that a deed will be requested. Certified mail isn’t enough: have your attorney or a process server handle the service, the posting on the property and, if the owner can’t be found, publication (the Treasurer suggests a process server). Don’t contact the owner yourself. If they still don’t redeem within 60 days, pay any delinquent taxes and assessments and request the deed. Don’t wait: the certificate expires 3 years after the redemption period ends.' },
    ],
    survives: {
      wipedOut: ['While you hold the certificate: nothing. You hold a lien that ranks with general taxes', 'If you take a deed: most other liens (NRS 271.600). But taxes, assessments, some government liens and FDIC liens may remain. The county warns not all liens are satisfied'],
      mayStay: ['Mortgages and other liens, until a deed is issued', 'Property taxes and other assessments', 'Liens held by the FDIC for failed banks. The FDIC says a certificate does not extinguish them'],
    },
    mistakes: [
      { mistake: 'Expecting to get the property', prevent: 'Treat it as an investment in a debt. Most certificates are redeemed.*' },
      { mistake: 'Treating the land as yours', prevent: 'A certificate is only a lien. You have no right to enter, mow, cut trees or use the property.' },
      { mistake: 'Ignoring what’s on the land', prevent: 'If there’s a home or other significant improvement, the wait can be 2 years instead of 120 days: budget for the longer one.' },
      { mistake: 'Forgetting the notice for later taxes', prevent: 'If you choose to pay later taxes or assessments on the parcel, give the Treasurer written notice of what you paid: without it, the owner can redeem without repaying them (NRS 271.595(1)).' },
    ],
    example: {
      title: 'Reading the interest correctly',
      story: 'A $2,000 certificate redeemed after 8 months pays $160 in interest (1% a month, simple). The money arrives about 30–60 days after the owner pays.',
      lesson: 'It’s a slow, modest return. It depends on patience and paperwork. It is not a shortcut to owning homes.',
    },
    team: [T.lienTitle, T.lienAttorney, T.lienCpa],
    sources: [
      { label: 'Clark County Treasurer FAQs (special assessment, or SID, certificates)', url: TREASURER_FAQ },
      { label: 'Notice of sale, published by Assessment Management Group for Clark County and the cities', url: 'https://www.amgnv.com/notice-of-sale.asp' },
      { label: 'NRS 271 (local improvements, certificates of sale)', url: NRS('271') },
      { label: 'Clark County Recorder: search records', url: RECORDER },
    ],
    lastReviewed: REVIEWED,
  },
  {
    key: 'foreclosure',
    title: 'Nevada trustee sales (foreclosure auctions)',
    short: 'Trustee sales (foreclosure auctions)',
    oneLine: 'Most Nevada home loans are foreclosed out of court (non-judicial): after the owner defaults, a trustee sells the property at auction.',
    youGet: 'The owner’s interest by trustee’s deed, subject to anything senior to the loan being foreclosed.',
    plain: 'The house as the owner held it. Debts recorded ahead of the loan being foreclosed stay with it.',
    forSale: true,
    glance: [
      { label: 'Law', value: 'NRS 107 (deeds of trust)' },
      { label: 'Timeline', value: 'Notice of default, then at least 3 months, then a notice of sale, then the auction. These are legal minimums; many foreclosures take longer or never reach a sale' },
      { label: 'Notice of sale', value: 'Posted for 20 days and published once a week for 3 weeks' },
      { label: 'Mediation', value: 'Owner-occupants can petition the court for foreclosure mediation within 30 days after the notice of default is served. A sale of an owner-occupied home needs a recorded mediation certificate' },
      { label: 'Payment', value: "Usually cashier's checks for the full bid at the sale.* Each trustee sets its terms" },
      { label: 'Redemption', value: 'None for the owner. If the sale wiped out a junior federal tax lien, the U.S. can still redeem within 120 days (26 U.S.C. § 7425)' },
      { label: 'Challenges', value: 'If the trustee didn’t substantially follow the law, a lawsuit filed within 30 days after the trustee’s deed is recorded, with a lis pendens (a recorded notice that a lawsuit affects the property) recorded within 5 days, can void the sale. Someone who didn’t get proper notice has 90 days from the sale date (NRS 107.080)' },
      { label: 'Postponements', value: 'Common. Confirm with the trustee the day before' },
      { label: 'Where listed', value: 'Recorded notices of sale (County Recorder), the trustee named in the notice, and legal newspapers' },
    ],
    steps: [
      { title: 'Follow the notices', detail: 'Track the notice of default and notice of sale. The pre-foreclosure tracker explains each stage and says where the notices are filed. The notice of sale gives the date, place and trustee.', link: { label: 'Pre-foreclosure tracker', href: '#/pre-foreclosures' } },
      { title: 'Identify which loan is foreclosing', detail: 'If it’s a second mortgage or another junior lien, the first mortgage stays with the house, and it becomes your problem. Get a title search.' },
      { title: 'Check for senior debts', detail: 'Property taxes, HOA dues (the super-priority part: up to 9 months of dues, plus some upkeep charges and capped costs), IRS liens and city liens may survive.' },
      { title: 'Look at the property', detail: 'From the outside only. Assume it may be occupied and need major repairs. There is no seller disclosure form at a trustee sale. But the trustee and the lender must tell you in writing about defects they know of, at the latest when the property is transferred to you or when you ask. So ask (NRS 113.130).' },
      { title: 'Set your maximum bid', detail: 'Include surviving debts, repairs, eviction and holding costs. Use Analyze a deal (Fix and flip) to find your walk-away price.' },
      { title: 'Confirm the sale is on', detail: 'Call the trustee the day before. Sales are often postponed or cancelled when owners reinstate, sell or file bankruptcy.' },
      { title: 'Bid with certified funds', detail: "Bring cashier's checks in amounts that let you pay exactly your bid. Follow the trustee's terms." },
      { title: 'After you win', detail: 'Get the trustee’s deed recorded: if the trustee gives you the deed, record it within 10 days, then post a copy on the property within 5 days after recording (NRS 107.080(10), (11)); your title company or attorney can arrange it. Insure the property. If the home is vacant, Nevada requires the buyer at a foreclosure sale to keep up the outside (overgrown yard, standing water, trespassers, any public nuisance); after a city or county notice you have 14 days to start fixing it and 30 days to finish, or face up to $1,000 a day (NRS 40.464). Hold off on remodeling: for 30 days after the trustee’s deed is recorded (90 days after the sale for anyone who didn’t get proper notice), a lawsuit can still void the sale (NRS 107.080(5), (6)), so ask your attorney or title company before you spend on repairs during that time. Keeping it secure and tidy is not the same as remodeling. If anyone lives there, have an attorney give the notices Nevada requires (NRS 40.255) and handle possession.' },
    ],
    survives: {
      wipedOut: ['The loan being foreclosed', 'In most cases, liens recorded after it (junior liens)'],
      mayStay: ['Any loan recorded before the one being foreclosed', 'Property taxes', 'The HOA’s super-priority lien (up to 9 months of dues, plus some upkeep charges and capped costs)', 'IRS liens recorded before the loan being foreclosed. Also junior IRS liens, if the IRS didn’t get 25 days’ notice (unless the lien was filed 30 days or less before the sale). Even when wiped out, the U.S. can buy the property back within 120 days', 'Some city liens'],
    },
    mistakes: [
      { mistake: 'Not knowing which loan is being foreclosed', prevent: 'Confirm which lien is foreclosing. At a second mortgage’s sale, the first deed of trust survives, so you’d take the home with that loan on it: budget for it.' },
      { mistake: 'Driving to a sale that was postponed', prevent: 'Call the trustee the day before. Postponements are announced by the trustee, not on DeedOwl.' },
      { mistake: 'Forgetting occupants', prevent: 'Bona fide tenants get at least 90 days’ written notice under federal law (Protecting Tenants at Foreclosure Act). A lease can run to its end unless the buyer will live there. For homes with up to 4 units, Nevada also requires a notice of the change of ownership. Tenants keep their lease rights for a notice period: at least 60 days for a month-to-month tenant (NRS 40.255(2)). The federal 90 days is longer, so plan on it.* You take on the landlord’s duties, including their existing security deposits (NRS 118A.244). Former owners get a 3-day notice (NRS 40.255).' },
    ],
    example: {
      title: 'The $40,000 opening bid',
      story: 'A $420,000 house had a $40,000 opening bid. A title search showed the sale was for a second mortgage. The $310,000 first mortgage would stay with the house.',
      lesson: 'The real price was about $350,000 plus repairs. That was more than the house was worth after fixing it. The buyer walked away and saved a six-figure mistake.',
    },
    team: [T.title, T.attorney, T.lender, T.insurance, T.eviction, T.contractor, T.agent, T.cpa],
    sources: [
      { label: 'NRS 107 (deeds of trust, trustee sales)', url: NRS('107') },
      { label: 'NRS 40 (possession after foreclosure, NRS 40.255)', url: NRS('040') },
      { label: 'NRS 113 (NRS 113.130: trustee’s notice of known defects)', url: NRS('113') },
      { label: 'Protecting Tenants at Foreclosure Act (made permanent in 2018; see the note to 12 U.S.C. 5220)', url: 'https://www.law.cornell.edu/uscode/text/12/5220' },
      { label: 'Foreclosure mediation (Eighth Judicial District Court)', url: 'https://www.clarkcountycourts.us/departments/adr/foreclosure-mediation/' },
      { label: 'Clark County Recorder: search records', url: RECORDER },
    ],
    lastReviewed: REVIEWED,
  },
  {
    key: 'hoa',
    title: 'Nevada HOA foreclosures',
    short: 'HOA foreclosures',
    oneLine: 'A homeowners association (HOA) sells a home to collect unpaid dues (NRS 116).',
    youGet: 'The owner’s title, subject to a 60-day redemption period, and possibly subject to the first mortgage.',
    plain: 'A certificate of sale first, and the house by deed only if no one buys it back: for 60 days the former owner, or a lender whose loan ranked below the HOA’s lien, can redeem (NRS 116.31166(3)). The first mortgage may stay with it.',
    forSale: true,
    glance: [
      { label: 'Law', value: 'NRS 116 (common-interest communities)' },
      { label: 'Super-priority', value: 'Up to 9 months of regular dues, plus any exterior upkeep, nuisance-abatement or water- or sewage-leak charges the HOA incurred on the unit and capped collection costs, rank ahead of the first mortgage (NRS 116.3116(3), (5))' },
      { label: 'Who can’t bid', value: 'Board members, the community manager, the HOA’s collection agency, any party’s attorney in the foreclosure, anyone else involved in it, their relatives (up to the third degree, such as a niece, uncle or great-grandparent), and whoever conducts the sale or a company they have an interest in (NRS 116.31164(7)). If you have any tie to the HOA, ask an attorney before you bid' },
      { label: 'Lender payoff', value: 'The first deed of trust (the main home loan) survives if the lender paid the super-priority amount (the part of the HOA’s lien that ranks ahead of the first mortgage: up to 9 months of dues, plus some upkeep charges and capped costs) at least 5 days before the sale (NRS 116.31166(1)). If the lender paid, the sale may go ahead only once a record of the payment is recorded at least 2 days before the sale (NRS 116.31164(2)), and you’d buy the home with that loan still on it. It can also survive if the lender offered to pay that amount and the HOA refused, if a court would find the offer valid (Bank of America v. SFR, 2018)*' },
      { label: 'Fannie Mae / Freddie Mac loans', value: 'If one of them owned the loan while under federal conservatorship, the mortgage generally survives an HOA sale unless the Federal Housing Finance Agency (FHFA, which oversees Fannie Mae and Freddie Mac) consented. This federal rule is called the Foreclosure Bar (12 U.S.C. 4617(j)(3))*' },
      { label: 'Redemption', value: '60 days after the sale. The redeemer pays your price plus 1% a month, plus taxes, assessments, payments on liens from before the sale (such as a surviving first mortgage) and upkeep you paid' },
      { label: 'What you get first', value: 'A certificate of sale; a deed without warranty after the redemption period (NRS 116.31166). If the sale wiped out a junior federal tax lien, the U.S. can buy it back for 120 days, longer than the 60 days for the owner or a junior lender (26 U.S.C. 7425); a lien the sale didn’t wipe out stays on the home. Ask a title company before bidding whether it will insure without a quiet title lawsuit' },
      { label: 'Payment', value: 'Certified funds, usually at the sale*: Nevada HOA sales go to the highest cash bidder (NRS 116.31164(6)(b)). Confirm the terms with the HOA’s foreclosure agent' },
    ],
    steps: [
      { title: 'Find the sale notice', detail: 'Notices for HOA sales are given and recorded the same way as for trustee sales. Confirm the date with the HOA’s foreclosure agent.' },
      { title: 'Check whether the lender paid', detail: 'A lender can keep its loan by paying the HOA’s super-priority amount at least 5 days before the sale; a record of that payment must then be recorded at least 2 days before the sale (NRS 116.31164(2)). Search the Recorder for it, and listen for the auctioneer’s announcement. If it’s there, you’d take the home with the first mortgage still on it. Also ask your title company or attorney whether Fannie Mae or Freddie Mac owned the loan. If so, it generally survives while they are under federal conservatorship, unless the FHFA consented (12 U.S.C. 4617(j)(3)).*' },
      { title: 'Get a professional opinion', detail: 'After the SFR Investments decision (2014), Nevada HOA sales ended up in court again and again. Have a title professional or attorney review the sale before you bid.' },
      { title: 'Set your maximum bid', detail: 'If the first mortgage may survive, add it to your costs. Use Analyze a deal (Fix and flip) to find your walk-away price.' },
      { title: 'Bid and pay', detail: 'Bring certified funds, following the foreclosure agent’s terms. You get a certificate of sale, which is recorded (NRS 116.31166(2)).' },
      { title: 'Wait out the 60 days', detail: 'The former owner can redeem during this time. So can a lender whose loan ranked below the HOA lien. They pay your price plus 1% a month. They also repay taxes, assessments and payments on liens from before the sale (such as a surviving first mortgage) that you paid, and reasonable spending needed to maintain and repair the unit to the HOA’s standards (NRS 116.31166). Upgrades and renovations aren’t repaid, so many buyers wait until the period ends.' },
      { title: 'Get the deed', detail: 'If no one redeems within 60 days, whoever conducted the sale gives you a deed without warranty (NRS 116.31166(7)). Record it and get title insurance. If anyone lives there, plan possession with an attorney.' },
    ],
    survives: {
      wipedOut: ['The HOA lien being foreclosed', 'The first mortgage, only if all of these are true: the lender didn’t pay the super-priority amount (or make an offer a court would find valid*), the loan wasn’t owned by Fannie Mae or Freddie Mac under federal conservatorship (or the FHFA consented), and the sale was proper*'],
      mayStay: ['The first mortgage, if the lender paid the super-priority amount at least 5 days before the sale, or offered it and was refused, if a court would find the offer valid (Bank of America v. SFR, 2018)*. Also if Fannie Mae or Freddie Mac owned the loan, while they are under federal conservatorship, unless the FHFA consented (the federal Foreclosure Bar, 12 U.S.C. 4617(j)(3))*', 'Property taxes', 'Federal tax liens. Even when wiped out, the U.S. can buy the home back within 120 days, longer than the 60 days for the owner or a junior lender (26 U.S.C. 7425)', 'The 60-day redemption right'],
    },
    mistakes: [
      { mistake: 'Assuming every HOA sale wipes out the mortgage', prevent: 'Check the Recorder for the lender’s payment before bidding. No recorded payment doesn’t prove the mortgage is gone. An offer to pay that the HOA refused, or Fannie Mae or Freddie Mac owning the loan while under federal conservatorship (unless the FHFA consented), can keep it.* Have an attorney check.' },
      { mistake: 'Renovating right away', prevent: 'Spending needed to maintain and repair the unit to the HOA’s standards is repaid if someone redeems. Upgrades before the 60-day redemption period ends put that money at risk.' },
    ],
    example: {
      title: 'The $9,000 condo',
      story: 'A condo worth about $260,000 went to an HOA sale with a $9,000 opening bid. The Recorder showed the lender had paid the HOA’s super-priority amount ten days before the sale.',
      lesson: 'The $190,000 first mortgage would survive. That made the real cost about $199,000, plus unpaid dues and repairs. Not a bargain at that price, so the buyer walked away.',
    },
    team: [T.attorney, T.title, T.lender, T.insuranceCert, T.evictionAfterDeed, T.contractor, T.agent],
    sources: [
      { label: 'NRS 116 (NRS 116.3116 priority, 116.31166 redemption)', url: NRS('116') },
      { label: '26 U.S.C. 7425: federal tax liens and the 120-day redemption (Cornell LII)', url: 'https://www.law.cornell.edu/uscode/text/26/7425' },
      { label: 'Clark County Recorder: search records', url: RECORDER },
    ],
    lastReviewed: REVIEWED,
  },
  {
    key: 'sheriff',
    title: 'Nevada sheriff sales',
    short: 'Sheriff sales',
    oneLine: 'Property sold to pay a court judgment, including judicial foreclosures.',
    youGet: 'The debtor’s interest, subject to a 1-year redemption right, and to anything senior to the judgment or mortgage being enforced.',
    plain: 'A certificate of sale first, and the house as the owner held it by deed only if no one buys it back: the owner, or a creditor whose judgment or mortgage lien came after the lien the sale is held on, can redeem for 1 year (NRS 21.200, 21.210). Liens recorded ahead of that lien stay with it, and a federal tax lien can too.*',
    forSale: true,
    glance: [
      { label: 'Law', value: 'NRS 21 (execution sales)' },
      { label: 'When', value: 'Clark County schedules real-property sheriff sales on Wednesdays only in 2027. The 2026 schedule allowed Tuesday through Thursday. Dates and start times vary by case.' },
      { label: 'Where', value: 'North entrance steps of the Regional Justice Center, 200 Lewis Ave., Las Vegas, NV 89101' },
      { label: 'Redemption', value: '1 year after the sale. The debtor, or a creditor with a later judgment or mortgage lien, can redeem. They pay your price plus 1% a month, plus taxes, assessments and payments on earlier liens you made, with interest (NRS 21.200–21.210). If someone redeems, you’re repaid and out. If a creditor redeemed, other creditors can redeem from that creditor within 60 days; if the debtor redeems, the sale ends (NRS 21.220). If no one redeems, you get the sheriff’s deed after the year' },
      { label: 'What you get first', value: 'A certificate of sale; a deed after the redemption period' },
      { label: 'Payment', value: 'Certified funds, as the sale notice says' },
    ],
    steps: [
      { title: 'Find the sale', detail: 'Check the Sheriff Civil Section’s listings and confirm the date, time and current status in the individual case notice before you go.' },
      { title: 'Research the title', detail: 'You get only what the debtor owned. Mortgages and liens ranked ahead of the judgment or mortgage being enforced stay.' },
      { title: 'Check for a homestead', detail: 'Does the debtor live there and have a recorded declaration of homestead? Then up to $605,000 of equity is protected from a judgment creditor’s execution (NRS 21.090, NRS 115). It doesn’t protect against a mortgage or deed of trust the owner signed, taxes, mechanic’s liens or an HOA’s lien (NRS 115.010). If the home is sold because equity is over the limit, no bid under $605,000 can be accepted (NRS 115.050). Check the Recorder, and have an attorney review the sale.' },
      { title: 'Plan for a year of waiting', detail: 'The debtor, or a creditor with a later judgment or mortgage lien, can redeem for a year. If no one redeems, you get the sheriff’s deed after the year; if someone does, you’re repaid and the property goes to them. Your money is tied up for that year. If someone redeems, taxes and payments on earlier liens are repaid with interest. Repairs aren’t, so improving the property before then puts that money at risk if someone redeems.' },
      { title: 'Set your maximum bid', detail: 'Include a year or more of holding costs. Use Analyze a deal (Fix and flip) to find your walk-away price.' },
      { title: 'Bid and pay', detail: 'Pay in certified funds as the notice says. You get a certificate of sale; the sheriff records a copy (NRS 21.190).' },
      { title: 'After the year', detail: 'If no one redeems, the sheriff gives you a deed (NRS 21.220(4)). Until then whoever lives there may generally keep using the property as before (NRS 21.240)*: plan possession after the deed, with an attorney.' },
    ],
    survives: {
      wipedOut: ['The judgment lien being enforced', 'Junior liens, in most cases'],
      mayStay: ['Mortgages and liens senior to the judgment', 'Property taxes', 'Federal tax liens: a sheriff’s sale can leave a federal tax lien on the property. For example, after a court foreclosure where the United States wasn’t made a party, a federal tax lien filed before the case began stays (26 U.S.C. 7425(a); 28 U.S.C. 2410(c)).* Ask your title company to check for one.', 'The 1-year redemption right'],
    },
    mistakes: [{ mistake: 'Treating it like a quick flip', prevent: 'Expect to wait out the 1-year redemption period before you can count on keeping or reselling it.' }],
    example: {
      title: 'A year of waiting',
      story: 'A buyer paid $120,000 at a sheriff’s sale and started repairs. Eleven months later the debtor redeemed. The debtor repaid the price plus 1% a month, but not the repair spending.',
      lesson: 'The interest covered the wait, not the repairs. Any rent you collected, or were entitled to collect, during the year is also subtracted from the payoff (NRS 21.250). Repairs aren’t repaid if someone redeems, so many buyers hold off on improvements until the redemption period ends.',
    },
    team: [T.attorney, T.title, T.lender, T.insuranceCert, T.evictionAfterDeed, T.contractor, T.agent],
    sources: [
      { label: 'NRS 21 (execution sales; NRS 21.210 redemption)', url: NRS('021') },
      { label: 'NRS 115 (homestead exemption)', url: NRS('115') },
      { label: 'Clark County Sheriff’s sales', url: 'https://www.clarkcountynv.gov/government/departments/sheriff_civil/sheriff_s_sales/' },
    ],
    lastReviewed: REVIEWED,
  },
  {
    key: 'irs',
    title: 'Nevada IRS sales',
    short: 'IRS sales',
    oneLine: 'The IRS seizes and sells property to collect unpaid federal taxes, by public auction or sealed bid.',
    youGet: 'The taxpayer’s interest by quitclaim-type deed, after a 180-day redemption period (seizure sales; court-ordered sales differ).',
    plain: 'The owner’s interest in the house, once the 180 days for the owner (or anyone with an interest or lien) to buy it back are over. Court-ordered IRS sales work differently.',
    forSale: true,
    glance: [
      { label: 'Where listed', value: 'irsauctions.gov' },
      { label: 'Redemption', value: '180 days. The owner, or anyone with an interest or lien, can redeem. They pay your price plus 20% a year, compounded daily (26 U.S.C. 6337(b), 6622)' },
      { label: 'Deposit', value: 'Set in each sale notice. Sealed bids usually need a deposit with the bid' },
      { label: 'Payment', value: 'In full when your bid is accepted, or, if the notice allows deferred payment, a first payment then and the rest by the date the notice sets, no more than 1 month after the sale (26 U.S.C. 6335(e)(2)(D); 26 CFR 301.6335-1(c))' },
      { label: 'What you get first', value: 'A certificate of sale; a deed after 180 days' },
      { label: 'Court-ordered sales', value: 'No 180-day redemption. The court must confirm the sale, and your deed comes under its order. Read the order of sale' },
    ],
    steps: [
      { title: 'Watch irsauctions.gov', detail: 'Sales are few and scattered. Read each notice of sale for the minimum bid, deposit and payment deadline. It also says whether bids are taken at public auction or by sealed bid.' },
      { title: 'Ask for the list of known liens', detail: 'The IRS will give bidders Form 2434-B, which lists the liens and interests it found. It doesn’t promise the list is complete, so check it yourself (IRM 5.10.5.7).' },
      { title: 'Research the title', detail: 'You get only the taxpayer’s interest, as is, where is, with no warranty (IRM 5.10.5.7). Mortgages and other liens ahead of the federal tax lien stay. Order a title report before you bid.' },
      { title: 'Look from the street only', detail: 'You usually can’t go inside. Assume repairs are needed. Don’t contact or approach the owner or occupants. Send every question to the IRS contact on the notice.' },
      { title: 'Bid and pay on time', detail: 'Pay in the forms the notice allows. If you agreed to pay the rest later (deferred payment) and don’t pay it, the IRS can sue you for it with 6% interest, or cancel the sale and keep what you paid (26 U.S.C. 6335(e)(3)).' },
      { title: 'Record the certificate of sale', detail: 'You get a certificate of sale when you pay in full (26 U.S.C. 6338(a)). The IRS notes that recording it can stop the taxpayer from selling the property to someone else (IRM 5.10.5.17.5). Ask a title company or attorney about recording it with the county recorder.' },
      { title: 'Plan for 180 days', detail: 'The property can be bought back (redeemed) for 180 days. Whoever redeems pays you your price plus interest at 20% a year, compounded daily (26 U.S.C. 6337(b), 6622). If it’s vacant you may enter only as needed to prevent damage. If it’s occupied, the IRS and its lawyers decide whether a court order is needed (IRM 5.10.5.19). Remodeling before the 180 days end puts that money at risk: a redemption repays your price plus interest, not improvements.' },
      { title: 'Get the deed, then possession', detail: 'If no one redeems, turn in the certificate of sale and the IRS gives you a deed (26 U.S.C. 6338(b)). Record it with the county recorder. If anyone still lives there, use an eviction attorney and the court process. Never remove people or belongings yourself.' },
    ],
    survives: { wipedOut: ['The federal tax lien being enforced', 'Liens and interests junior to the federal tax lien'], mayStay: ['Mortgages and liens senior to the IRS', 'Property taxes', 'The 180-day redemption right'] },
    mistakes: [{ mistake: 'Assuming a clean title', prevent: 'Get a title search. You inherit senior liens.' }],
    example: {
      title: 'Counting the waiting period',
      story: 'A buyer planned a 4-month flip on an IRS sale property. Then the buyer learned the owner could redeem for 180 days. Any money spent on repairs was at risk.',
      lesson: 'Build the redemption period into holding costs from the start.',
    },
    team: [T.title, T.attorney, T.lender, T.insuranceCert, T.evictionAfterDeed, T.contractor, T.agent],
    sources: [{ label: 'IRS auctions', url: 'https://www.irsauctions.gov/' }, { label: '26 U.S.C. 6335 (sale of seized property)', url: 'https://www.law.cornell.edu/uscode/text/26/6335' }, { label: '26 U.S.C. 6337 (redemption of property)', url: 'https://www.law.cornell.edu/uscode/text/26/6337' }, { label: '26 CFR 301.6335-1 (sale of seized property)', url: 'https://www.law.cornell.edu/cfr/text/26/301.6335-1' }],
    lastReviewed: REVIEWED,
  },
  {
    key: 'reo',
    title: 'Nevada bank-owned (REO) homes',
    short: 'Bank-owned (REO)',
    oneLine: 'Property a lender or agency owns, most often after a foreclosure auction and sometimes after the owner signed it over (a deed in lieu). It sells through its broker or an auction it chooses.',
    youGet: 'The property, bought with a normal purchase contract (usually with the lender’s addendum). You get a deed with limited promises from the lender, and title insurance.',
    forSale: true,
    glance: [
      { label: 'How it’s sold', value: 'Listed by the lender’s broker, or at an auction the lender chooses' },
      { label: 'Financing', value: 'Allowed; get pre-approved first' },
      { label: 'Inspection', value: 'Usually allowed within your contingency period. Bank-owned doesn’t mean good condition, empty or clear title. Inspect, ask whether it will be delivered vacant, and read the title report' },
      { label: 'Disclosures', value: 'Nevada’s exemption from the seller disclosure form covers the trustee’s foreclosure sale itself (NRS 107, 113.130); a bank’s later resale generally isn’t exempt, though some banks say it is.* Ask for the form in your offer, but expect the bank to know little about the home. Your inspection is your main protection' },
      { label: 'Title', value: 'Normal title insurance and escrow' },
      { label: 'HUD homes', value: 'Bid through a HUD-registered broker. For homes listed since May 30, 2025, owner-occupants, government entities and HUD-approved nonprofits get the first 15 days (5 days for homes marked “uninsured”) (HUD Mortgagee Letter 2025-13). Investors can bid after that' },
      { label: 'Fannie Mae & Freddie Mac', value: 'Owner-occupants, public entities and some nonprofits get a 30-day “First Look” period on Fannie Mae and Freddie Mac homes before investors can offer (since September 2021). Freddie Mac leaves multi-family homes and vacant land out of its First Look. The listing shows the days left' },
      { label: 'Lender-run auctions', value: 'Check the buyer’s premium and whether the lender must approve the winning bid. Make sure the lender is the owner of record' },
    ],
    steps: [
      { title: 'Get pre-approved', detail: 'Get a pre-approval letter from a lender, or for a cash offer, a recent bank statement as proof of funds. Bank sellers usually want one with every offer.' },
      { title: 'Choose a buyer’s agent', detail: 'REO and HUD sales go through listing brokers. HUD requires a HUD-registered broker. Your agent will usually ask you to sign a written buyer agreement first: read how they’re paid, by whom, and how to end it.' },
      { title: 'Offer and read the addendum', detail: 'The bank’s addendum usually overrides parts of the standard contract. Before you sign, look for: “as-is” terms, who pays which closing costs, the deadlines for your deposit and closing, and any per-day fee if you close late.' },
      { title: 'Inspect within your contingency period', detail: 'Homes are usually sold as-is, so the inspection is how you learn the condition. A bank never lived there and may know little. Ask your agent to have the utilities turned on for the inspection, and add specialists the inspector suggests.' },
      { title: 'Appraise and check the title', detail: 'If you’re borrowing, the lender orders an appraisal. Read the title commitment: its requirements must be cleared before closing, and its exceptions aren’t covered. Ask the title officer how each requirement will be cleared.' },
      { title: 'Ask whether it will be vacant', detail: 'Ask the listing agent whether the home will be delivered vacant at closing. If someone may still live there, talk with an attorney about the lawful process before you commit.' },
      { title: 'Send money safely', detail: 'Wire your deposit and closing funds only after confirming the instructions by phone with escrow, using a number you looked up yourself, not one from an email.' },
      { title: 'Close through escrow', detail: 'Check the closing statement against your contract before you sign, including your deposit credit. Get title insurance and a copy of the recorded deed, like a normal purchase.' },
    ],
    survives: { wipedOut: ['Most liens are cleared by the lender before or at closing (confirm on the title report)'], mayStay: ['Anything listed as an exception on the title report'] },
    mistakes: [{ mistake: 'Skipping the addendum', prevent: 'Read every page. It can shift costs and deadlines to you.' }],
    example: {
      title: 'The addendum’s fine print',
      story: 'A buyer’s offer on a bank-owned home was accepted. But the addendum made the buyer pay a per-day penalty if closing ran late.',
      lesson: 'Line up your loan and inspection early, and read the addendum before signing.',
    },
    team: [T.agent, T.mortgage, T.offerTitle, T.offerInspector, T.offerInsurance],
    sources: [
      { label: 'HUD Home Store', url: 'https://www.hudhomestore.gov/' },
      { label: 'Fannie Mae HomePath', url: 'https://homepath.fanniemae.com/property-finder' },
      { label: 'Freddie Mac HomeSteps', url: 'https://www.homesteps.com/' },
      { label: 'VA-acquired homes', url: 'https://www.benefits.va.gov/homeloans/realtors_property_mgmt.asp' },
      { label: 'HUD Mortgagee Letter 2025-13: 15-day exclusive listing period', url: 'https://hud.gov/sites/dfiles/OCHCO/documents/2025-13hsgml.pdf' },
      { label: 'NRS 113 (seller disclosures; NRS 113.130 exemptions)', url: NRS('113') },
      { label: 'Every direct bank and government source for Clark County', url: '#/bank-owned' },
    ],
    lastReviewed: REVIEWED,
  },
  {
    key: 'commercial',
    title: 'Nevada commercial property',
    short: 'Commercial property',
    oneLine: 'Stores, offices, industrial buildings, apartments with 5+ units and commercial land. They are sold at tax, trustee, court and bank sales.',
    youGet: 'The same deed as a home bought the same way, but without the protections that apply to homes of 1–4 units, and often with tenants, leases and environmental history.',
    forSale: true,
    glance: [
      { label: 'How it’s sold', value: 'The same channels as homes: Treasurer tax sales, trustee sales, court and sheriff sales, court-appointed receivers, and bank or government sellers' },
      { label: 'Value', value: 'Rental property: by income (net operating income ÷ cap rate; the cap rate is the yearly net income buyers in that market expect, as a percent of the price). Land, and buildings a business will use itself: by recent sales of similar commercial property. Not by comparing it with homes' },
      { label: 'Environmental', value: 'A Phase I environmental site assessment (ASTM E1527-21) can protect you from federal cleanup liability. To get that protection, have it completed (or updated) within one year before you take title, with key parts done or updated within 180 days. You also need to qualify for the protection and meet ongoing duties after you buy' },
      { label: 'Tenants', value: 'A lease can be wiped out unless there’s a non-disturbance agreement. That applies to a lease that comes after the loan being foreclosed, or one the tenant agreed to put behind it (subordination). If the lease is wiped out, you can remove the tenant, but the tenant can also leave. The federal tenant protection law (PTFA) covers residential tenants, including in apartment buildings. It does not cover stores, offices or other commercial tenants' },
      { label: 'Financing', value: 'Auctions usually want full payment (cash or certified funds) at the sale or soon after; your sale guide gives the exact deadline. Afterwards: commercial, bridge or hard-money loans. SBA 504 and 7(a) loans are for a business that will use the building, not rental investment' },
      { label: 'Zoning', value: 'Confirm with the city or county planning department that the use is allowed. Check open code cases and permits too' },
      { label: 'No owner-occupant programs', value: 'No owner-occupant first look. HUD Home Store, HomePath and HomeSteps sell homes with 1–4 units only. HUD sells some large apartment buildings through separate multifamily foreclosure sales' },
    ],
    steps: [
      { title: 'Pin down what you’re buying', detail: 'Use the Assessor record for land use, building size, year built and sales. Use the parcel map to find the parcel and spot questions. The title company confirms legal access from recorded easements, and a survey confirms boundaries.' },
      { title: 'Get the rent roll and leases, if you can', detail: 'A receiver or listing broker can usually provide them. At an auction you often can’t. Until you can confirm the leases, count the rent as zero, but don’t assume the building is legally empty or that you can move in right away.' },
      { title: 'Value it the right way', detail: 'For a rental building, divide net operating income (rent after vacancy and operating costs) by the cap rate (the yearly net income buyers in that market expect, as a percent of the price: $50,000 a year at a 7% cap rate is about $714,000). Ask a local commercial broker or appraiser for current cap rates for this type of property. For land or an owner-user building (one the buyer’s own business will occupy): recent sales of similar commercial property.' },
      { title: 'Order a title search', detail: 'Commercial parcels often carry easements, reciprocal easement agreements, CC&Rs, mechanic’s liens and recorded leases. Know which survive the sale.' },
      { title: 'Screen for contamination', detail: 'Check EPA and state records for the address, and ask what the property was used for. Gas stations, dry cleaners and auto shops are high risk. Order a Phase I assessment before you’re committed: during the contract’s feasibility period in a negotiated purchase, or before you bid at an auction. Without it you can lose the federal protection from cleanup costs, so if you can’t get one in time, count that risk in whether to buy at all.' },
      { title: 'Check zoning, code and permits', detail: 'Make sure your planned use is allowed and there are no open code cases or expired permits.' },
      { title: 'Line up your money', detail: 'Certified funds for the sale. A commercial or bridge lender can refinance after, but that’s a plan, not a promise: the building must appraise and lease up first.' },
      { title: 'Take over well', detail: 'Insure it from the day it’s your risk, for how it’s actually used and occupied, and secure the building. Tell tenants in writing where to pay rent. Ask each tenant to sign an estoppel certificate confirming their lease (most leases require it).' },
    ],
    survives: {
      wipedOut: [
        'Liens recorded after the lien being foreclosed (trustee and court sales)',
        'Leases signed after that lien, or subordinated to it, unless the lender agreed to keep them (non-disturbance agreement). A tenant whose lease is wiped out can also leave. Confirm with an attorney',
      ],
      mayStay: [
        'Property taxes and special assessments (SIDs)',
        'Liens recorded before the lien being foreclosed',
        'Environmental cleanup liability: it follows the owner, not the lien',
        'Easements, reciprocal easement agreements and CC&Rs',
        'Leases that have priority or a non-disturbance agreement',
      ],
    },
    mistakes: [
      { mistake: 'Valuing it like a house', prevent: 'Use income and cap rate. A vacant building is worth its value once leased, minus the cost of getting there. That cost includes lost rent, leasing commissions (the broker’s fee for finding a tenant) and tenant improvements (the build-out a landlord pays for a new tenant).' },
      { mistake: 'Skipping the environmental check', prevent: 'Past uses can mean cleanup costs bigger than the price. Check EPA and state records, and ask about past tenants.' },
      { mistake: 'Assuming the tenants will keep paying', prevent: 'Get estoppel certificates, and budget for vacancy, leasing commissions and tenant improvements.' },
      { mistake: 'Forgetting accessibility rules', prevent: 'In an existing building open to the public, barriers must be removed where that’s easy and affordable. Renovations must meet the ADA standards. As the landlord, you share responsibility with your tenants (28 CFR 36.201(b)). Spell out who does what in each lease. Budget for parking, entrance and restroom fixes.' },
    ],
    example: {
      title: 'The bargain strip center',
      story: 'A buyer won a small retail building at a tax sale for a fraction of its value. One former tenant was a dry cleaner. Soil tests found solvent contamination that cost more than the purchase price to clean up.',
      lesson: 'Check past uses and environmental records before bidding, and get a Phase I assessment when you can.',
    },
    team: [T.commercialBroker, T.title, T.attorney, T.environmental, T.commercialLender, T.insurance, T.commercialContractor, T.propertyManager, T.cpa],
    sources: [
      { label: 'NRS Chapter 107: deeds of trust and trustee sales', url: NRS('107') },
      { label: 'NRS Chapter 361: property tax and tax sales', url: NRS('361') },
      { label: 'EPA: All Appropriate Inquiries (Phase I environmental site assessments)', url: 'https://www.epa.gov/brownfields/brownfields-all-appropriate-inquiries' },
      { label: 'EPA Envirofacts: environmental records by address', url: 'https://enviro.epa.gov/' },
      { label: 'Nevada Division of Environmental Protection: cleanup sites', url: 'https://ndep.nv.gov/environmental-cleanup' },
      { label: 'Clark County Comprehensive Planning (zoning)', url: 'https://www.clarkcountynv.gov/government/departments/comprehensive_planning_department/' },
      { label: 'SBA 504 loans', url: 'https://www.sba.gov/loans/504-loans/' },
      { label: 'ADA.gov: businesses open to the public', url: 'https://www.ada.gov/topics/title-iii/' },
      { label: 'Clark County Assessor', url: ASSESSOR },
    ],
    lastReviewed: REVIEWED,
  },
  {
    key: 'short',
    title: 'Nevada short sales',
    short: 'Short sales',
    oneLine: 'The owner sells for less than they owe, with the lender’s approval.',
    youGet: 'The property by a normal sale through escrow, once the lender approves.',
    forSale: true,
    glance: [
      { label: 'How it’s sold', value: 'Listed by the owner’s agent, marked "short sale" or "subject to lender approval"' },
      { label: 'Timeline', value: 'Lender approval often takes weeks to months' },
      { label: 'Financing', value: 'Allowed' },
      { label: 'Inspection', value: 'Usually allowed' },
      { label: 'Risk', value: 'The lender can say no or counter, and the foreclosure can happen first. One lender’s approval doesn’t clear other liens: every lienholder has to agree, and the title report must show it' },
      { label: 'Investors and homes in foreclosure', value: 'If a notice of default is recorded on a home with 1–4 units, Nevada’s foreclosure-purchaser law covers investors who buy from the owner. A foreclosure purchaser who uses fraud or deceit on the owner commits a crime (NRS 645F.430), and the owner may be able to cancel the deal within 2 years after the deed is recorded (NRS 645F.440).* Have an attorney review the contract, and make offers only through the listing agent.' },
    ],
    steps: [
      { title: 'Get pre-approved', detail: 'The seller’s lender wants proof you can close: a pre-approval letter, or proof of funds for a cash offer.' },
      { title: 'An agent with short-sale experience can help', detail: 'They know how each lender works and how to keep the file moving. Have your agent ask the listing agent: has the seller’s package gone to every lender with a lien, how many liens are there, and how long has the file been open?' },
      { title: 'Offer subject to lender approval', detail: 'The seller accepts first, usually with a short-sale addendum, and then the listing agent sends the package to the lender, or to every lender if there’s more than one loan. The signed agreement may already be binding, with performance subject to lender approval. Confirm each required approval and the contract’s deadlines before closing.' },
      { title: 'Wait, and keep your options open', detail: 'Approval can take weeks or months. Ask whether a foreclosure sale date is scheduled and whether it’s postponed for the short sale. You can usually keep looking at other homes while you wait.' },
      { title: 'Read the approval letter', detail: 'When a lender approves, read its letter closely: the price it accepts, the closing deadline, and which costs it will and won’t pay. If the terms change your numbers, talk with your agent before you go on.' },
      { title: 'Inspect', detail: 'Use your inspection period. Many short sales are sold as-is, and the seller may not be able to pay for repairs.' },
      { title: 'Close through escrow', detail: 'Close by the approval letter’s deadline. Every payment goes through escrow and shows on the closing statement. A fee paid outside escrow doesn’t appear on the closing statement the lender approved, so the lender doesn’t know about it; it can void the approval or be mortgage fraud.*' },
    ],
    survives: { wipedOut: ['Liens released by the lenders who approve the sale'], mayStay: ['Any lien whose holder doesn’t agree. The sale can’t close until they do'] },
    mistakes: [{ mistake: 'Paying a “negotiator” outside escrow', prevent: 'All payments go through escrow and are disclosed to the lender.' }],
    example: {
      title: 'Two lenders, one sale',
      story: 'The first lender approved after 10 weeks. But the second-mortgage holder wanted more money to release its lien. That added another month.',
      lesson: 'Ask up front how many liens there are, and expect each to negotiate.',
    },
    team: [T.agent, T.mortgage, T.offerTitle, T.offerInspector, T.offerAttorney, T.offerInsurance],
    sources: [
      { label: 'Our short-sale guide', url: '#/short-sales' },
      { label: 'NRS 645F (foreclosure purchasers, NRS 645F.300–645F.450)', url: NRS('645F') },
    ],
    lastReviewed: REVIEWED,
  },
];

/** Every guide: Nevada’s (Clark County), then California, Arizona, Utah and Texas. */
export const PLAYBOOKS: Playbook[] = [...NEVADA, ...STATE_GUIDES];

/** The guides for one state, or all of them. */
export const guidesFor = (st: StateCode | null) => (st ? PLAYBOOKS.filter((p) => stateOf(p) === st) : PLAYBOOKS);

export const playbookByKey = (k: string) => PLAYBOOKS.find((p) => p.key === k) ?? null;

/** Playbook for a property's sale type. */
export function playbookForSale(t: SaleType | null | undefined): Playbook | null {
  switch (t) {
    case 'TAX_DEED':
      return playbookByKey('tax');
    case 'TAX_LIEN_CERTIFICATE':
      return playbookByKey('sid');
    case 'TRUSTEE_SALE':
      return playbookByKey('foreclosure');
    case 'JUDICIAL_FORECLOSURE':
    case 'SHERIFF_EXECUTION':
      return playbookByKey('sheriff');
    case 'HOA_FORECLOSURE':
      return playbookByKey('hoa');
    case 'FEDERAL_TAX_SEIZURE':
      return playbookByKey('irs');
    case 'REO':
      return playbookByKey('reo');
    default:
      return null;
  }
}
