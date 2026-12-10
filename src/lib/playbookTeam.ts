import type { ProKey } from './proGuide';

export interface TeamEntry { role: string; when: string; href?: string; pro?: ProKey }

/** The professionals a guide can list, and when each one comes in. */
export const TEAM = {
  agent: { role: 'Real estate agent', when: 'Finding and pricing the property, and selling or renting it after', href: '#/pros/agent', pro: 'agent' },
  lender: { role: 'Hard-money or private lender', when: 'Before the sale: most auctions want full payment at the sale or soon after, so any loan for the purchase (such as a hard-money or bridge loan) has to be arranged before it; borrowing against your own home puts that home at risk. A loan on the property itself usually comes after, once a lender will accept the title: often not until any redemption or challenge period is over, or a title company will insure it*', href: '#/pros/private_lender', pro: 'private_lender' },
  mortgage: { role: 'Loan officer or mortgage company', when: 'Pre-approval before you make an offer', href: '#/pros/lender', pro: 'lender' },
  title: { role: 'Title and escrow company', when: 'A title search before you bid, and title insurance when available', href: '#/pros/title', pro: 'title' },
  attorney: { role: 'Real estate attorney', when: 'Reviewing surviving liens, sale validity and quiet title', href: '#/pros/attorney', pro: 'attorney' },
  eviction: { role: 'Eviction help', when: 'An eviction attorney or process server, once your deed is recorded, if anyone lives there (in Nevada, title under the sale must be perfected first: generally, once your deed is recorded and any redemption period has ended, NRS 40.255)*', href: '#/pros/eviction', pro: 'eviction' },
  /** The same entry without Nevada's NRS 40.255 note, for the Arizona, Utah and Texas guides. */
  evictionOther: { role: 'Eviction help', when: 'An eviction attorney or process server, once your deed is recorded, if anyone lives there (ask your attorney what your state requires before you start*)', href: '#/pros/eviction', pro: 'eviction' },
  /** California trustee's sale (a former owner: CCP 1161a(b)(3); tenants: CCP 1161b). */
  evictionCaTrustee: { role: 'Eviction help', when: 'An eviction attorney or process server, if anyone lives there, once the trustee’s deed is recorded and the sale is final (for a home of 1–4 units, after the eligible bidders’ windows, Civil Code 2924m). In California a former owner can be removed after a 3-day written notice to quit once title under the sale is “duly perfected” (CCP 1161a); a tenant in a rental home generally gets 90 days’ written notice, and a lease may run to its end (CCP 1161b). Local just-cause rules can add more*', href: '#/pros/eviction', pro: 'eviction' },
  /** California HOA or sheriff's sale: the deed only after any redemption period (CCP 729.080(a)); rents meanwhile (729.090). */
  evictionCaRedeem: { role: 'Eviction help', when: 'An eviction attorney or process server, if anyone lives there, once your deed is recorded and any redemption period has ended: the deed comes only after it (CCP 729.080(a)), and until then you’re entitled to the rents or the value of the property’s use, which you must account for if someone redeems (CCP 729.090). Then a former owner can be removed after a 3-day written notice to quit once title is “duly perfected” (CCP 1161a); a tenant in a rental home generally gets 90 days’ written notice after a foreclosure, and a lease may run to its end (CCP 1161b). Ask your attorney which applies to your sale*', href: '#/pros/eviction', pro: 'eviction' },
  /** California IRS sale: the IRS deed only after the 180-day redemption period (26 U.S.C. 6337(b), 6338). */
  evictionCaIrs: { role: 'Eviction help', when: 'An eviction attorney or process server, if anyone lives there, once the IRS deed is recorded: after an IRS sale with a redemption period it comes only once the 180 days are over (26 U.S.C. 6337(b), 6338). In California, removing someone after a sale generally starts with a written notice to quit once title is “duly perfected” (CCP 1161a); ask your attorney which notice applies*', href: '#/pros/eviction', pro: 'eviction' },
  insurance: { role: 'Insurance agent', when: 'Coverage starting the day the property is your risk (often the day you pay); ask about a vacant or occupied property', href: '#/pros/insurance', pro: 'insurance' },
  evictionAfterDeed: { role: 'Eviction help', when: 'An eviction attorney, once you have the deed if anyone still lives there (until then, ask your attorney what you may do*)', href: '#/pros/eviction', pro: 'eviction' },
  insuranceCert: { role: 'Insurance agent', when: 'Coverage from the day you get the certificate of sale (ask about insuring a home you don’t own yet, vacant or occupied*)', href: '#/pros/insurance', pro: 'insurance' },
  contractor: { role: 'Contractor and home inspector', when: 'An exterior look before the sale; a full scope once you have the keys (check the contractor’s license where your state requires one)', href: '#/pros/contractor', pro: 'contractor' },
  /** The same entry for a commercial building (no "home" in the name). */
  commercialContractor: { role: 'Contractor and building inspector', when: 'An exterior look before the sale; a full scope once you have the keys (check the contractor’s license where your state requires one)', href: '#/pros/contractor', pro: 'contractor' },
  /** For an offer on a listed home (bank-owned, short sale): you inspect during the contract, not after. */
  offerInspector: { role: 'Home inspector and contractors', when: 'Inspection and written repair bids before your inspection deadline, with the access the seller allows; ask the listing agent to turn on utilities for it', href: '#/pros/inspector', pro: 'inspector' },
  /** For an offer on a listed home: title and insurance come during escrow, not before a bid. */
  offerTitle: { role: 'Title and escrow company', when: 'A preliminary title report or title commitment during escrow, and an owner’s title policy at closing', href: '#/pros/title', pro: 'title' },
  offerAttorney: { role: 'Real estate attorney', when: 'Reviewing the short-sale contract and the lender’s approval letter, and which liens and judgments are released at closing', href: '#/pros/attorney', pro: 'attorney' },
  offerInsurance: { role: 'Insurance agent', when: 'A quote early in escrow, and coverage in force by closing (vacant-property coverage if no one will live there yet)', href: '#/pros/insurance', pro: 'insurance' },
  /** Lien certificates: you buy a lien, not the property (no insurance, repairs or rent). */
  lienTitle: { role: 'Title and escrow company', when: 'A title report on a parcel before you sign up for it; title insurance matters only if you later take the property', href: '#/pros/title', pro: 'title' },
  lienAttorney: { role: 'Real estate attorney', when: 'Before you act on a lien that isn’t paid: the notices, deadlines and cost of getting the property, which your state’s law sets', href: '#/pros/attorney', pro: 'attorney' },
  lienCpa: { role: 'CPA or tax advisor', when: 'Before you buy: how the interest a certificate earns is taxed, and what to keep for records', href: '#/pros/cpa', pro: 'cpa' },
  cpa: { role: 'CPA or tax advisor', when: 'Before you buy: flips and rentals are taxed differently', href: '#/pros/cpa', pro: 'cpa' },
  commercialBroker: { role: 'Commercial real estate broker', when: 'Current rents and cap rates for this property type, and leasing it up after', href: '#/pros/agent', pro: 'agent' },
  environmental: { role: 'Environmental consultant', when: 'A Phase I environmental site assessment completed (or updated) within one year before you take title (site visit, interviews, record and lien searches within 180 days)', href: '#/pros/environmental', pro: 'environmental' },
  commercialLender: { role: 'Commercial or bridge lender', when: 'Before the sale: most auctions want full payment at the sale or soon after (the official notice gives the exact deadline), so the long-term loan comes after', href: '#/pros/private_lender', pro: 'private_lender' },
  propertyManager: { role: 'Commercial property manager', when: 'From day one if there are tenants: rent collection, estoppels, repairs', href: '#/pros/property_manager', pro: 'property_manager' },
} satisfies Record<string, TeamEntry>;

