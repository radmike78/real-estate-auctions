// "What you'll need" checklists for each type of sale. For types that aren't for sale yet
// (pre-foreclosures, liens on record), the list is what to prepare in case they go to sale.
// Clark County / Nevada specifics are taken from official notices and statutes; amounts and
// deadlines change, so every list tells buyers to confirm with the official notice.

import type { AcquisitionStatus, SaleType } from '../types';
import type { StateCode } from './regions';

export interface ChecklistItem {
  text: string;
  /** Shown with no state chosen, and for any state without its own entry in detailFor. */
  detail?: string;
  /** The detail for a visitor who has chosen this state (the page already names the state, so it isn't repeated). */
  detailFor?: Partial<Record<StateCode, string>>;
}

/** The detail to show for the visitor's chosen state. */
export const detailForState = (item: ChecklistItem, state: StateCode | null): string | undefined =>
  (state && item.detailFor?.[state]) || item.detail;

export interface BuyerChecklist {
  key: string;
  forSale: boolean;
  title: string;
  intro: string;
  items: ChecklistItem[];
  link?: { href: string; label: string };
  /** Official government site listing these properties (opens in a new tab). */
  official?: { href: string; label: string; note: string };
}

/** HUD's own Nevada search on HUD Home Store (the official site for HUD-owned homes). */
export const HUD_NEVADA_SEARCH = 'https://www.hudhomestore.gov/searchresult?citystate=NV';

/** HUD Home Store's search for one state. */
export const hudSearchFor = (code: string) => `https://www.hudhomestore.gov/searchresult?citystate=${code}`;

/** A checklist's official link for the visitor's state: the HUD button searches the chosen state (Nevada with none chosen). */
export const officialFor = (list: BuyerChecklist, code: string | null, stateName?: string): BuyerChecklist['official'] =>
  list.official && list.official.href === HUD_NEVADA_SEARCH && code && code !== 'NV' && stateName
    ? { ...list.official, href: hudSearchFor(code), label: `See HUD-owned homes in ${stateName} on HUD Home Store` }
    : list.official;

const CONFIRM = { text: 'Confirm the details in the official notice', detail: 'Dates, deposits and payment rules change. Check again the day before.' };

export const CHECKLISTS: Record<string, BuyerChecklist> = {
  all: {
    key: 'all',
    forSale: true,
    title: 'What you need to buy at a forced sale',
    intro: 'The basics for any auction or distressed sale. Choose a type of sale to see its exact requirements.',
    items: [
      { text: 'Proof of funds or financing lined up', detail: 'Most auctions want certified funds at the sale or soon after (the official notice gives the exact deadline); financed purchases need pre-approval.' },
      { text: 'Government-issued photo ID' },
      { text: 'A title search on the property', detail: 'Find out which liens survive the sale before you bid.' },
      { text: 'A repair budget', detail: "You often can't inspect the inside first." },
      { text: 'A plan if the home is occupied' },
      CONFIRM,
    ],
  },
  sid: {
    key: 'sid',
    forSale: true,
    title: 'Buying a special improvement district (SID) lien certificate',
    intro: 'When special improvement district (SID) assessments go unpaid, the Clark County Treasurer sells the lien. You buy a certificate that earns 1% a month, not the property (NRS 271).',
    items: [
      { text: 'Register in person on sale day', detail: 'About an hour before the sale, with government photo ID. The certificate is issued in the name on your ID. There is no deposit or registration fee at present. You must be 18 or older, arrive on time, and register yourself.' },
      { text: 'Funds for the next business day', detail: "Winners are drawn at random. Pay by 10:00 a.m. the next business day (Nevada time; the Treasurer’s office is open Monday to Thursday, so after a Thursday sale that may be the next Monday*) in cash, cashier's check or money order, or the certificate goes to an alternate." },
      { text: 'A W-9 for the Treasurer', detail: 'Interest over $10 is reported on a 1099-INT.' },
      { text: 'Patience for the redemption period', detail: '2 years if there was a home or other significant improvement, as the county or city decides, otherwise 120 days; plan on 2 years until the Treasurer confirms. Most owners redeem.*' },
      { text: 'A calendar reminder for the deadline', detail: 'If the owner never redeems, have your attorney or a process server give the notice the law requires (NRS 271.595(3)). Don’t contact the owner yourself. Then pay any delinquent taxes and assessments and request a deed. The certificate expires 3 years after the redemption period ends.' },
      CONFIRM,
    ],
  },
  tax: {
    key: 'tax',
    forSale: true,
    title: 'Buying at a Clark County tax sale',
    intro: 'The Treasurer auctions properties with 3+ years of unpaid property taxes, in person at the Government Center. If you win, you get a quitclaim deed to the property.',
    items: [
      { text: 'Registration form and $5,000 deposit, about a week before', detail: "Certified funds to the Treasurer by the registration deadline in the auction notice (in recent auctions, about a week before). Capped at 280 bidders. No registration on auction day. The deposit is credited if you win and refunded a few weeks after the sale if you don't (the Treasurer has said 2–3 weeks in its FAQ and 4–5 weeks in past auction notices)." },
      { text: 'The exact name you want on the deed', detail: 'The deed is issued to the bidder name on your Trustee Auction Registration Form (Clark County’s name for its tax-sale bidder registration; it isn’t a foreclosure trustee’s sale), which must be an individual’s name, not a company, LLC or trust. To hold it in an entity, record a separate deed after the sale; ask an attorney first.' },
      { text: 'Your bidder card on auction day', detail: 'Check in early with photo ID and a copy of your registration form or confirmation email to get your bidder card; cell phones, cameras and laptops aren’t allowed in the auction room (Clark County’s May 2025 auction notice; check the current one). Only the registered bidder may bid, by showing their bidder card. Arrive early; the auction notice has the start time and the day’s rules.' },
      { text: 'Certified funds for the full price by the time the notice sets (1:00 p.m. in the Treasurer’s notices)', detail: "Cash, cashier's check, wire or money order (the May 2026 notice; confirm accepted forms in the current notice, and confirm wire instructions by phone, at a number you looked up yourself). Parcels re-auctioned at 2:00 p.m. must be paid by 4:30 p.m. If you win several parcels, you must pay for all of them or lose the deposit and be banned from future auctions." },
      { text: 'Research each parcel you want', detail: 'Match the parcel number on the Assessor map and look from the street. Don’t go onto the property; it’s private until the new deed is recorded. Parcels can be paid off (lined out) until close of business 3 business days before the sale.' },
      { text: 'Ask about a special improvement district (SID) affidavit before you bid', detail: 'A city, town or county can give the Treasurer an affidavit, by 3 business days before the sale, that a parcel has an unpaid special improvement district (SID) certificate. If you win that parcel, the SID amount must be paid within 20 days of the sale or the sale is void, and the Treasurer can’t issue your deed until it’s paid and the city, town or county files its affidavit that you paid (NRS 361.595(6)). Ask the Treasurer whether the parcels you plan to bid on have one, and count that amount in your budget.' },
      { text: 'A title search, and a plan for title insurance', detail: 'Not all liens are wiped out. A federal tax lien can survive if the IRS wasn’t given 25 days’ notice, though notice is not needed for a lien filed 30 days or less before the sale. Even when the IRS was notified, it can buy the property back within 120 days. For 2 years after the Treasurer’s deed is delivered, anyone claiming the land (usually the former owner) can sue to recover it, and you may not be able to get title insurance during that time (NRS 361.600).' },
      { text: 'Budget beyond the bid', detail: 'Recording fees, surviving liens, repairs, possibly quiet title (often quoted around $1,500–$5,000+ if uncontested*; get an attorney’s quote), and legal help if someone lives there. The county does not help with occupants.' },
      CONFIRM,
    ],
    link: { href: '#/live', label: 'Check upcoming county tax sales and where each county posts its list' },
  },
  foreclosure: {
    key: 'foreclosure',
    forSale: true,
    title: 'Buying at a foreclosure auction',
    intro: 'Trustee sales and court-ordered sales after a mortgage default.',
    items: [
      { text: "Cashier's checks for your full bid", detail: 'Trustees (or, at a court-ordered sale, the sheriff or commissioner) usually require certified funds at the sale. Bring several checks to match different bid amounts.',
        detailFor: {
          AZ: 'Arizona trustees require a $10,000 deposit, in a form the trustee accepts, before you can bid. Pay the rest by 5 p.m. the next business day (A.R.S. 33-810, 33-811). Have the full amount ready by then.',
          UT: 'The notice of sale says whether the winning bidder must make a deposit and how much, and you pay the price the way the trustee directs (Utah Code 57-1-27, 57-1-28). Call the trustee’s office to ask what funds it accepts and by when.',
        } },
      { text: 'Government-issued photo ID' },
      { text: 'Cash or a hard-money or bridge loan arranged in advance', detail: "Regular mortgages can't fund a foreclosure auction." },
      { text: 'A title search', detail: 'Unpaid property taxes usually survive the sale. Check for IRS and other senior liens, and ask your title company which liens survive where you buy.',
        detailFor: { NV: 'In Nevada, property taxes and the HOA super-priority lien survive (NRS 116.3116). Check for IRS and other senior liens.' } },
      { text: 'Confirmation the sale is still on', detail: 'Call the trustee (or, for a court-ordered sale, the sheriff or commissioner) the day before. Postponements and cancellations are common.' },
      { text: 'An as-is repair budget and an occupancy plan', detail: 'You won’t get to see inside. Bona fide tenants get at least 90 days’ written notice under federal law (Protecting Tenants at Foreclosure Act), and a lease can run to its end unless the buyer will live there. Your state adds its own notice and deposit rules: see your sale guide and ask your attorney. Budget for an eviction attorney.',
        detailFor: {
          NV: 'You won’t get to see inside. Bona fide tenants get at least 90 days’ written notice under federal law (Protecting Tenants at Foreclosure Act), and a lease can run to its end unless the buyer will live there. For homes with up to 4 units, Nevada also requires a notice of the change of ownership. Tenants keep their lease rights for a notice period: at least 60 days for a month-to-month tenant (NRS 40.255(2)). The federal 90 days is longer, so plan on it.* You take over the landlord’s duties, including responsibility for the security deposits tenants already paid, so find out the amounts and budget for them (NRS 118A.244). Former owners get a 3-day notice (NRS 40.255). Budget for an eviction attorney.',
          TX: 'You won’t get to see inside. Bona fide tenants get at least 90 days’ written notice under federal law (Protecting Tenants at Foreclosure Act), and a lease can run to its end unless the buyer will live there. In Texas, if a tenant who pays on time was there before the sale and you won’t continue the lease, you must give at least 30 days’ written notice to vacate (Property Code 24.005(b)); the federal 90 days can still apply. Budget for an eviction attorney.',
        } },
      { text: 'For court-ordered sales: time for redemption', detail: 'After some court-ordered sales the owner can buy the property back (redeem) for a set time, so your money may be tied up. See your state’s sale guide for the period.',
        detailFor: { NV: 'In Nevada, the former owner, or a creditor with a later judgment or mortgage lien, can buy the property back (redeem) for 1 year after a court-ordered sale, so your money may be tied up (NRS 21.200, 21.210).' } },
    ],
  },
  reo: {
    key: 'reo',
    forSale: true,
    title: 'Buying a bank-owned (REO) home',
    intro: 'The lender owns the home and sells it through its listing broker or at an auction it chooses.',
    items: [
      { text: 'Mortgage pre-approval or proof of funds' },
      { text: 'A buyer’s agent', detail: 'REO sales go through listing brokers.' },
      { text: 'Earnest money deposit', detail: "Held in escrow. The amount is set in the lender's offer terms." },
      { text: "The lender's addendum, read carefully", detail: 'It usually overrides parts of the standard contract.' },
      { text: 'A home inspection within your contingency period' },
      { text: 'Title insurance and escrow for closing' },
      { text: 'For lender-run auctions: registration and buyer’s premium', detail: 'Read the auction terms before you bid, and confirm on the recorded deed that the lender is the owner.' },
      { text: 'For HUD homes: a HUD-registered broker', detail: 'You can’t bid on a HUD home yourself. Owner-occupants, HUD-approved nonprofits and government agencies get the first bidding period (15 days for most homes, 5 for uninsured ones). Investors can bid after that.' },
    ],
    official: {
      href: HUD_NEVADA_SEARCH,
      label: 'See HUD-owned homes in Nevada on HUD Home Store',
      note: 'HUD’s official listings. We link to them rather than copying them, so you always see HUD’s current list.',
    },
  },
  business: {
    key: 'business',
    forSale: true,
    title: 'Buying business assets or a whole business',
    intro: 'Equipment, inventory, vehicles or a whole business sold by a court trustee, receiver, the sheriff or a tax agency.',
    items: [
      { text: 'The sale notice and any court order', detail: 'They say exactly what is sold, the deadline, the deposit, and whether it’s free of liens.' },
      {
        text: 'A lien search on the equipment',
        detail: 'Lenders record UCC financing statements (public notices of a lender’s claim on equipment or inventory) with the state (in Nevada, the Secretary of State). Search the state where the company is organized. A sheriff or tax sale may not clear them.',
        detailFor: {
          NV: 'Lenders record UCC financing statements (public notices of a lender’s claim on equipment or inventory) with the Nevada Secretary of State for a Nevada company, and fixture filings (for equipment attached to the building) with the county recorder, where mortgages are recorded (NRS 104.9501). For an out-of-state company, search that state too (NRS 104.9307). A sheriff or tax sale may not clear them.',
          CA: 'Lenders record UCC financing statements (public notices of a lender’s claim on equipment or inventory) with the Secretary of State for a California company. For an out-of-state company, search the state where it is organized. A sheriff or tax sale may not clear them.',
          AZ: 'Most liens on equipment and inventory are filed with the Secretary of State; liens on fixtures may be at the county recorder (A.R.S. 47-9501). For an out-of-state company, search that state too. A sheriff or tax sale may not clear them.',
          UT: 'Lenders file UCC financing statements (public notices of a lender’s claim on equipment or inventory) with the Division of Corporations and Commercial Code, and fixture filings with the county recorder (Utah Code 70A-9a-501). For an out-of-state company, search that state too. A sheriff or tax sale may not clear them.',
          TX: 'Lenders file UCC financing statements (public notices of a lender’s claim on equipment or inventory) with the Secretary of State, and fixture filings with the county (Business and Commerce Code 9.501). For an out-of-state company, search that state too. A sheriff or tax sale may not clear them.',
        },
      },
      {
        text: 'A state tax clearance when you buy all or part of a business or its stock of goods',
        detail: 'Outside normal sales, hold back enough of the price until the seller shows the state tax agency’s clearance. Otherwise you can owe their unpaid taxes. In Nevada, the receipt comes from the Department of Taxation, and the liability is up to what you paid (NRS 360.525). The rules in California, Arizona, Utah and Texas are under Buying assets vs. a whole business.',
        detailFor: {
          NV: 'Outside the seller’s normal sales, hold back enough of the price until the seller gives you a receipt or certificate from the Department of Taxation. Otherwise you can owe their unpaid state taxes, up to what you paid (NRS 360.525).',
          CA: 'Hold back enough of the price to cover the seller’s unpaid sales and use tax until the seller shows a receipt from the California Department of Tax and Fee Administration (CDTFA) or a certificate saying nothing is due (R&T Code 6811). Otherwise you can be personally liable for those taxes, up to the purchase price (R&T Code 6812). Ask early: CDTFA can take up to 60 days. More under Buying assets vs. a whole business.',
          AZ: 'Hold back enough of the price to cover the seller’s unpaid state taxes, such as transaction privilege (sales) tax, until the seller shows a receipt or a no-tax-due certificate from the Department of Revenue. Otherwise you can be personally liable for those taxes, interest and penalties (A.R.S. 42-1110). More under Buying assets vs. a whole business.',
          UT: 'Hold back enough of the price until the seller shows a receipt from the State Tax Commission, or a certificate that no taxes are due. Otherwise you can be personally liable for sales taxes the seller collected but didn’t pay, with no cap at what you paid (Utah Code 59-12-112). More under Buying assets vs. a whole business.',
          TX: 'Hold back enough of the price to pay the seller’s state taxes until the seller gives you a receipt from the Comptroller or a certificate saying nothing is due. Otherwise you can owe those taxes, up to the purchase price (Tax Code 111.020). Seller and buyer request the certificate together on Form 86-114, before closing. More under Buying assets vs. a whole business.',
        },
      },
      { text: 'An inspection, and a plan for removal', detail: 'Items are sold as-is. Budget for rigging, transport and storage, and meet the pickup deadline.' },
      { text: 'Certified funds, and a deposit if required' },
      { text: 'Your own licenses and permits', detail: 'Many business, liquor, health and contractor licenses don’t simply pass with the assets. You may need a new license, a transfer approval or a change-of-ownership filing. Confirm with each agency that issued one.' },
      { text: 'Leases, customer data and titles', detail: 'The building lease needs the landlord’s consent. Customer data may carry privacy limits. Vehicles need titles.' },
      { text: 'An attorney and a CPA for a whole business', detail: 'Buying assets and buying the company are very different for debts, taxes and liability.' },
    ],
  },
  commercial: {
    key: 'commercial',
    forSale: true,
    title: 'Extra checks for commercial property',
    intro: 'On top of the checklist for the type of sale: what’s different about stores, offices, industrial buildings, apartments with 5+ units and commercial land.',
    items: [
      { text: 'Rent roll and copies of the leases', detail: 'From the receiver or listing broker. At an auction you usually can’t get them, so value it as if empty.' },
      { text: 'Your own value', detail: 'Rental property: net operating income ÷ cap rate; ask a commercial broker for current cap rates for this property type. Land or an owner-user building: recent sales of similar commercial property.' },
      { text: 'An environmental screen, and a Phase I before you’re committed', detail: 'Check EPA and state records and past uses (gas station, dry cleaner, auto repair). If you can’t get a Phase I in time, count the cleanup risk in whether to buy at all. A Phase I done within one year before you take title (with the site visit, interviews and record searches updated within 180 days), plus qualifying for the protection and meeting ongoing duties after you buy, can protect you from federal cleanup liability (40 CFR 312.20).' },
      { text: 'A title search that lists recorded leases and easements', detail: 'Know which leases, easements and agreements survive the sale.' },
      { text: 'Zoning, open code cases and permits', detail: 'Confirm your planned use is allowed with the city or county.' },
      { text: 'Your money: certified funds for an auction, or proof of funds or a lender’s term sheet for a negotiated sale', detail: 'Auctions usually want full payment (cash or certified funds) at the sale or soon after; a commercial lender can refinance after. SBA 504 and 7(a) loans are only for a business that will use the building, not rental investment.' },
      { text: 'Commercial insurance from the day you own it', detail: 'Vacant commercial buildings need a specific policy.' },
      { text: 'Estoppel certificates from tenants after you buy', detail: 'Each tenant confirms their rent, deposit, term and any claims, in writing. Most leases require tenants to sign one.' },
    ],
  },
  hoa: {
    key: 'hoa',
    forSale: true,
    title: 'Buying at an HOA foreclosure',
    intro: 'A homeowners association (HOA) sells a home to collect unpaid assessments. These are Nevada’s rules (NRS 116); other states’ HOA sales are in their sale guides.',
    items: [
      { text: "Cashier's checks for your full bid", detail: 'Confirm the amount and payee with the HOA’s foreclosure agent.' },
      { text: 'Government-issued photo ID' },
      { text: 'Proof the first deed of trust is wiped out, or budget for it', detail: 'If the lender paid the HOA’s super-priority amount at least 5 days before the sale, the first deed of trust (the main home loan) survives (NRS 116.31166). It also survives in two other cases: if Fannie Mae or Freddie Mac owned the loan while under federal conservatorship (unless the FHFA consented), or if the lender offered to pay and the HOA refused, when a court would find the offer valid (Bank of America v. SFR, 2018).* Check the Recorder for a recorded payment or satisfaction, but no recorded payment doesn’t prove the loan is gone: get a title professional’s opinion.' },
      { text: 'A 60-day redemption period after the sale', detail: 'The former owner, or a lender whose loan ranked below the HOA lien, can redeem within 60 days. They pay your price plus 1% a month, plus the taxes, assessments, payments on liens from before the sale and needed upkeep you paid. That includes reasonable spending needed to maintain and repair the unit to the HOA’s standards, but not upgrades, so renovating before the redemption period ends puts that money at risk if someone redeems. Whether to start sooner depends on your situation, finances and risk tolerance.' },
      { text: 'Cash, or hard-money financing arranged in advance' },
      { text: 'Budget for surviving liens, repairs and possession' },
      CONFIRM,
    ],
  },
  sheriff: {
    key: 'sheriff',
    forSale: true,
    title: 'Buying at a sheriff or IRS sale',
    intro: 'The sheriff sells property to pay a court judgment, and the IRS sells property to collect unpaid federal taxes.',
    items: [
      { text: 'Certified funds', detail: 'Each sale notice (the sheriff’s or the IRS’s) sets the deposit and how to pay. Read it for each sale.' },
      { text: 'Government-issued photo ID' },
      { text: 'Time for redemption', detail: 'Sheriff sales: depends on the state (Nevada 1 year; Arizona 6 months; Utah 180 days; California none to 1 year; Texas generally none, except after tax sales, property tax loan foreclosures and HOA foreclosures*). In most of these states, where there’s a redemption period you get a certificate first and the deed later. Texas is different: after a tax sale you get the deed at once, and the redemption clock runs from the day it’s recorded (Tax Code 34.01, 34.21). IRS sales: the owner can redeem for 180 days, and you get the deed after that.',
        detailFor: {
          NV: 'In Nevada, the former owner, or a creditor whose lien came after the one sold on, can redeem for 1 year after a sheriff’s sale (NRS 21.200, 21.210). You get a certificate of sale first and the deed after the year ends. IRS sales: the owner, or anyone with an interest or lien, can redeem for 180 days (26 U.S.C. 6337(b)); you get a certificate of sale first and the deed after that.',
          CA: 'In California, most execution sales have no redemption. After a court foreclosure that allows a deficiency judgment, the owner can redeem for 3 months if the sale paid the debt in full, or 1 year if it didn’t (Code of Civil Procedure 729.010, 729.030). IRS sales: the owner can redeem for 180 days (26 U.S.C. 6337); you get a certificate of sale first and the deed after that.',
          AZ: 'In Arizona, the owner can redeem for 6 months after a sheriff’s sale, or 30 days if the property was abandoned (A.R.S. 12-1282). You get a certificate of sale first and the deed after that. IRS sales: the owner can redeem for 180 days (26 U.S.C. 6337); you get a certificate of sale first and the deed after that.',
          UT: 'In Utah, the owner can redeem for 180 days after a sheriff’s sale (URCP 69C). You get a certificate of sale first and the deed after that. IRS sales: the owner can redeem for 180 days (26 U.S.C. 6337); you get a certificate of sale first and the deed after that.',
          TX: 'In Texas, a sheriff’s or constable’s execution sale and a mortgage trustee sale have no redemption period.* The officer’s deed gives you what the debtor owned, at once (Civil Practice and Remedies Code 34.045). After a tax sale, a trustee sale that forecloses a property tax loan, or an HOA foreclosure, you get the deed at once, but the owner can still buy it back for a set time (Tax Code 34.21, 32.06(k-1); Property Code 209.011, 82.113). IRS sales: the owner can redeem for 180 days (26 U.S.C. 6337); you get a certificate of sale first and the deed after that.',
        },
      },
      { text: 'A title search', detail: "You receive only the debtor's or taxpayer's interest. Senior liens stay." },
      { text: 'Cash or hard-money financing arranged in advance' },
      CONFIRM,
    ],
  },
  short: {
    key: 'short',
    forSale: true,
    title: 'Buying a short sale',
    intro: 'The owner chooses to sell for less than the loan balance, and the lender has to approve.',
    items: [
      { text: 'Mortgage pre-approval or proof of funds' },
      { text: 'A buyer’s agent with short-sale experience' },
      { text: 'Earnest money deposit, held in escrow' },
      { text: 'Patience for lender approval', detail: 'Often weeks to months. The lender may counter or say no.' },
      { text: 'A home inspection within your contingency period' },
      { text: 'Everything paid through escrow', detail: 'A fee paid outside escrow is hidden from the lender and can void the approval or be mortgage fraud.* Keep every payment on the closing statement.' },
    ],
    link: { href: '#/pros/agent', label: 'How to find a short-sale agent' },
  },
  pre: {
    key: 'pre',
    forSale: false,
    title: 'Not for sale yet: how to get ready',
    intro: 'The owner is behind on payments, but nothing is for sale. Prepare now in case it goes to auction or is listed.',
    items: [
      {
        text: 'Do not contact the homeowner',
        detail: 'Every state we cover regulates deals with owners in foreclosure. In Nevada, buyers who use fraud or deceit on owners in foreclosure face criminal penalties, and the owner may be able to have the sale undone (NRS 645F).* Our rule is simple: no contact.',
        detailFor: {
          NV: 'Buyers who use fraud or deceit on owners in foreclosure face criminal penalties, and the owner may be able to have the sale undone (NRS 645F).* Our rule is simple: no contact.',
          CA: 'An investor buying a 1 to 4 unit home from an owner who lives there, after a notice of default is recorded, must follow the Home Equity Sales Contract Act, and breaking it can bring fines and jail time (Civil Code 1695.3, 1695.8). Our rule is simple: no contact.',
          AZ: 'A foreclosure consultant can’t take payment before the work is done or take the owner’s deed, and one who commits fraud or deceit against a homeowner commits a crime (A.R.S. 44-1378.02, 44-1378.06). Our rule is simple: no contact.',
          UT: 'Anyone paid to offer an owner a deal involving the home’s title that they say will stop a foreclosure is doing “foreclosure rescue,” which needs a real estate license and a written agreement (Utah Code 61-2f-102, 61-2f-401). Our rule is simple: no contact.',
          TX: 'Once a notice of sale is filed, or a court foreclosure is started, on a 1 to 4 unit home the owner lives in, anyone paid to help the owner stop the sale counts as a foreclosure consultant, and a violation is a crime (Business and Commerce Code 21.001, 21.151). Our rule is simple: no contact.',
        },
      },
      {
        text: 'Track the property',
        detail: 'Watch the official notices. In Nevada, a notice of sale can come 3 months after the notice of default is recorded (90 days for an HOA), and the auction is about 3+ weeks after that. Other states’ timelines are in the guide below.',
        detailFor: {
          NV: 'Watch the official notices. A notice of sale can come 3 months after the notice of default is recorded (90 days for an HOA), and the auction is about 3+ weeks after that (NRS 107.080, 116.31162). The full timeline is in the guide linked below.',
          CA: 'Watch the official notices. At least 3 months must pass after the notice of default is recorded before a notice of sale (Civil Code 2924), and the notice of sale is recorded, posted and published at least 20 days before the auction (Civil Code 2924f). The full timeline is in the guide linked below.',
          AZ: 'Watch the official notices. The trustee records a notice of sale with the county recorder, and the sale can’t be held until the 91st day after that (A.R.S. 33-807, 33-808). The full timeline is in the guide linked below.',
          UT: 'Watch the official notices. Notice of sale can come 3 months after the notice of default is recorded (Utah Code 57-1-24), and it is posted at least 20 days before the auction (Utah Code 57-1-25). The full timeline is in the guide linked below.',
          TX: 'Watch the official notices. The notice of default isn’t recorded, so buyers don’t see it. The notice of sale is posted at the courthouse, filed with the county clerk and posted on the county’s website at least 21 days before the auction, which is held on the first Tuesday of the month (Property Code 51.002). The full timeline is in the guide linked below.',
        },
      },
      { text: 'Line up your money now', detail: "Cash, or a hard-money or bridge loan for an auction. A pre-approval for a short-sale or bank-owned purchase." },
      { text: "Know how you'll pay at the sale: certified funds and photo ID", detail: "Trustee sales usually want certified funds (cashier's checks) for the full bid; ask the trustee what form and when." },
      { text: 'Order a title search once a notice of sale is out', detailFor: { TX: 'Order it once the notice of sale is posted at the courthouse and filed with the county clerk (Property Code 51.002).' } },
      { text: 'Have an agent ready', detail: 'If the owner lists it as a short sale, or the lender takes it back as REO, it sells through agents.' },
    ],
    link: { href: '#/pre-foreclosures', label: 'Open the pre-foreclosure tracker' },
  },
  liens: {
    key: 'liens',
    forSale: false,
    title: 'Not for sale: what liens mean for you',
    intro: 'A lien secures a debt. It does not put the property up for sale.',
    items: [
      { text: 'Watch for an enforcement notice', detail: 'Only a notice of sale, levy or tax-sale listing means a sale is coming.' },
      { text: 'Learn which liens would survive a sale', detail: 'Taxes and some HOA and federal liens can stay with the property.' },
      { text: 'Expect liens to be paid off at closing', detail: 'If the owner ever sells normally, liens are paid from the sale.' },
      { text: 'Get your financing ready in case it goes to sale' },
      { text: 'Respect the owner’s privacy', detail: "Don't use lien records to pressure an owner to sell." },
    ],
  },
};

/** Checklist for a property, from its sale type or status. */
export function checklistForProperty(saleType: SaleType | null, status: AcquisitionStatus, where?: { state?: string | null; county?: string | null }): BuyerChecklist {
  if (status === 'PRE_FORECLOSURE_NOT_YET_PURCHASABLE') return CHECKLISTS.pre;
  if (status === 'NOT_FOR_SALE_LIEN_ONLY') return CHECKLISTS.liens;
  // The tax-sale and SID lists follow Clark County's Treasurer, and the HOA list Nevada law. A property elsewhere
  // gets the general list, which points to its own state's sale guide. With no place given, the lists apply as written.
  const nv = !where || where.state === 'NV';
  const clark = nv && (!where || !where.county || /^clark\b/i.test(where.county));
  switch (saleType) {
    case 'TAX_DEED':
      return clark ? CHECKLISTS.tax : CHECKLISTS.all;
    case 'TAX_LIEN_CERTIFICATE':
      return clark ? CHECKLISTS.sid : CHECKLISTS.all;
    case 'TRUSTEE_SALE':
    case 'JUDICIAL_FORECLOSURE':
      return CHECKLISTS.foreclosure;
    case 'HOA_FORECLOSURE':
      return nv ? CHECKLISTS.hoa : CHECKLISTS.all;
    case 'SHERIFF_EXECUTION':
    case 'FEDERAL_TAX_SEIZURE':
      return CHECKLISTS.sheriff;
    case 'REO':
      return CHECKLISTS.reo;
    default:
      return CHECKLISTS.all;
  }
}

/** Checklist matching the search page's filters (one sale type or status family), else the general one. */
export function checklistForFilters(saleTypes: SaleType[], statuses: AcquisitionStatus[]): BuyerChecklist {
  if (statuses.length === 1 && statuses[0] === 'NOT_FOR_SALE_LIEN_ONLY') return CHECKLISTS.liens;
  if (statuses.length === 1 && statuses[0] === 'PRE_FORECLOSURE_NOT_YET_PURCHASABLE') return CHECKLISTS.pre;
  if (statuses.length === 1 && statuses[0] === 'BROKER_OFFER') return CHECKLISTS.reo;
  const keys = new Set(saleTypes.map((t) => checklistForProperty(t, 'IN_PERSON_AUCTION').key));
  return keys.size === 1 ? CHECKLISTS[[...keys][0]] : CHECKLISTS.all;
}

// Some sale-type checklist items are about homes only: HOA super-priority liens (NRS 116 covers
// residential communities), the federal 90-day tenant notice (PTFA covers residential tenants, including
// apartment buildings, but not stores, offices or other commercial tenants), and HUD's
// owner-occupant rules. On a commercial property page, show commercial wording instead.
const COMMERCIAL_WORDING: Record<string, Partial<ChecklistItem> | null> = {
  'A title search': { detail: 'Property taxes, special assessments and liens recorded before the one being foreclosed can survive. Check for IRS and other senior liens, and recorded leases.' },
  'An as-is repair budget and an occupancy plan': {
    text: 'An as-is repair budget and a plan for tenants',
    detail: 'No interior inspection. The federal 90-day tenant notice protects residential tenants, including in apartment buildings, but not commercial tenants. A commercial lease signed after the foreclosed loan, or subordinated to it, can be wiped out unless there’s a non-disturbance agreement, and then the tenant can also leave. Have an attorney review each lease and how to take possession.',
  },
  'A plan if the home is occupied': { text: 'A plan for any tenants or occupants' },
  'For HUD homes: a HUD-registered broker': null, // HUD sells homes only
  'Proof the first deed of trust is wiped out, or budget for it': { detail: 'Whether the first deed of trust survives depends on the association’s documents, any lender payment and federal rules: check the Recorder and get a title professional’s opinion.*' },
  'Mortgage pre-approval or proof of funds': { text: 'A commercial lender’s term sheet or proof of funds' },
  'A buyer’s agent': { text: 'A commercial broker', detail: 'Bank-owned commercial property is sold through listing brokers.' },
  'A home inspection within your contingency period': { text: 'A property inspection within your due-diligence period' },
};

// Vacant land has no building, occupants to plan for, home inspection or tenants, and land is rarely
// bought with a mortgage. On a land parcel, show land wording instead.
const LAND_SITE_CHECK: Partial<ChecklistItem> = {
  text: 'A site check and a clean-up budget',
  detail: 'Drive by the lot: look for dumping, stored items or anyone camping there, and confirm legal access. Confirm zoning and what it costs to connect water, sewer and power.',
};
const LAND_DUE_DILIGENCE: Partial<ChecklistItem> = { text: 'Land due diligence within your contingency period', detail: 'Zoning, legal access, a survey, soils, and what it costs to connect water, sewer and power.' };
const LAND_FUNDS: Partial<ChecklistItem> = { text: 'Proof of funds', detail: 'Land loans are harder to get than home loans. Plan on cash, or a land or construction lender lined up in advance.' };
const LAND_WORDING: Record<string, Partial<ChecklistItem> | null> = {
  'An as-is repair budget and an occupancy plan': LAND_SITE_CHECK,
  'An as-is repair budget and a plan for tenants': LAND_SITE_CHECK,
  'A home inspection within your contingency period': LAND_DUE_DILIGENCE,
  'A property inspection within your due-diligence period': LAND_DUE_DILIGENCE,
  'Mortgage pre-approval or proof of funds': LAND_FUNDS,
  'A commercial lender’s term sheet or proof of funds': LAND_FUNDS,
  'For HUD homes: a HUD-registered broker': null, // HUD sells homes only
  'Rent roll and copies of the leases': null,
  'Estoppel certificates from tenants after you buy': null,
  'Commercial insurance from the day you own it': { text: 'Liability insurance from the day you own it' },
  'Your money: certified funds for an auction, or proof of funds or a lender’s term sheet for a negotiated sale': { detail: 'Auctions usually want full payment (cash or certified funds) at the sale or soon after. Land loans are harder to get; plan on cash, or a construction lender if you’ll build.' },
};

function reword(list: BuyerChecklist, wording: Record<string, Partial<ChecklistItem> | null>, suffix: string): BuyerChecklist {
  const items = list.items.flatMap((item) => {
    if (!(item.text in wording)) return [item];
    const change = wording[item.text];
    if (!change) return [];
    // New wording replaces the state versions too, unless it brings its own.
    return [change.detail !== undefined && change.detailFor === undefined ? { ...item, ...change, detailFor: undefined } : { ...item, ...change }];
  });
  return {
    ...list,
    key: `${list.key}-${suffix}`, // ticks are kept separately from the residential version
    title: list.title.replace(/\bhome\b/, 'property'),
    intro: list.intro.replace('owns the home', 'owns the property'),
    items,
    official: list.key === 'reo' ? undefined : list.official, // HUD Home Store link is for homes
  };
}

/** The same checklist with building, occupant and mortgage items reworded (or dropped) for vacant land. */
export function forLand(list: BuyerChecklist): BuyerChecklist {
  return reword(list, LAND_WORDING, 'land');
}

/** The same checklist with home-only items reworded (or dropped) for a commercial property. */
export function forCommercial(list: BuyerChecklist): BuyerChecklist {
  return reword(list, COMMERCIAL_WORDING, 'commercial');
}
