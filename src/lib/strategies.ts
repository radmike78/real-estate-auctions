// Strategy pages (#/learn/strategies/<key>): each way of making money with real estate, built from the Decide
// strategies (what it is, the honest risk, the first steps) plus how the money is made and where to learn, practice
// and run the numbers on this site.
import { STRATEGIES, type Strategy, type StrategyKey } from './decide';

export interface StrategyGuide {
  key: Exclude<StrategyKey, 'practice'>;
  /** Short name for links and the URL. */
  slug: string;
  /** How the money is actually made, in order of how much it usually counts. */
  makesMoney: string[];
  /** The short answer for the strategy's card: "Makes money from: ...". */
  earns: string;
  /** What usually goes wrong for a first deal of this kind. */
  watchFor: string[];
  calc?: { label: string; href: string };
  practice: { label: string; href: string }[];
  lessons: string[];
  team: string[];
}

export const STRATEGY_GUIDES: StrategyGuide[] = [
  {
    key: 'househack',
    slug: 'house-hack',
    earns: 'the other units’ rent, which pays part of your mortgage',
    makesMoney: [
      'The other units’ rent pays part of your mortgage, so you live for less than you would renting or owning a single home.',
      'Each payment pays down the loan, and the property can gain value over time.',
      'Later you can move out and keep it as a full rental, then buy your next duplex, triplex or fourplex the same way if a lender approves you again.',
    ],
    watchFor: [
      'Loans for a property you live in (FHA, VA, or a conventional loan for your main home) require you to live there; FHA expects you to move in within 60 days and stay at least a year.',
      'Lenders count only part of the other units’ rent, and an FHA loan on 3–4 units must pass a self-sufficiency test on the rents.',
      'You live next to your tenants: screening, rules and repairs are personal.',
    ],
    calc: { label: 'Run it in Buy and hold', href: '#/analyze?plan=rent' },
    practice: [{ label: 'Practice: is a rental worth it at this price?', href: '#/practice/drills/rental-265' }],
    lessons: ['financing', 'analyze', 'after-closing', 'taxes'],
    team: ['lender', 'agent', 'inspector'],
  },
  {
    key: 'rental',
    slug: 'buy-and-hold',
    earns: 'monthly rent left after every cost, loan paydown and long-term growth',
    makesMoney: [
      'Monthly cash flow: the rent left after the loan, taxes, insurance, repairs, vacancy and savings for big replacements.',
      'Loan paydown: the tenant’s rent pays your loan balance down every month.',
      'Appreciation over years, which you can’t count on in any one year.',
      'Tax: depreciation lowers the tax on the rent; it comes back when you sell.',
    ],
    watchFor: [
      'The listing’s rent and the seller’s tax bill are rarely yours: check leased comparables and your own tax bill.',
      'Known replacements (roof, water heater, HVAC) belong in the numbers before you offer.',
      'A thin cushion: lenders often want several months of payments in savings after closing; how much more you keep depends on your situation and risk tolerance.',
    ],
    calc: { label: 'Run it in Buy and hold', href: '#/analyze?plan=rent' },
    practice: [{ label: 'Buy a rental, start to finish', href: '#/practice/case' }, { label: 'Practice: is a rental worth it at this price?', href: '#/practice/drills/rental-265' }],
    lessons: ['analyze', 'walk-away', 'financing', 'after-closing', 'taxes'],
    team: ['agent', 'lender', 'inspector', 'insurance', 'property_manager'],
  },
  {
    key: 'reo',
    slug: 'bank-owned',
    earns: 'buying below what similar homes sell for, then renting it out or fixing and reselling it',
    makesMoney: [
      'Bank-owned is a way to buy, not a way to earn. The money comes from what you do next: rent it or fix and sell it.',
      'Banks and agencies sell as-is, and many homes need repairs, so the price can be lower than for similar homes. Whether it’s a good deal depends on your price after repairs, holding and closing costs, not on who owns it.',
    ],
    watchFor: [
      'As-is means no seller repairs: use the inspection period and walk away if the numbers break.',
      'Bank addenda override parts of the standard contract: read deadlines, per-day penalties and who pays what.',
      'Some government sales give owner-occupants the first chance; investors can bid once that period ends, so note the date it ends.',
    ],
    calc: { label: 'Run it in Fix and flip or Buy and hold', href: '#/analyze?plan=flip' },
    practice: [{ label: 'Practice: a bank-owned home', href: '#/practice/drills/bank-owned' }, { label: 'Practice purchase: bank-owned house', href: '#/practice/reo-house' }],
    lessons: ['forced-sales', 'analyze', 'negotiate'],
    team: ['agent', 'inspector', 'title', 'lender'],
  },
  {
    key: 'flip',
    slug: 'fix-and-flip',
    earns: 'the sale price, minus the purchase, repairs and every holding and selling cost',
    makesMoney: [
      'The sale price minus everything: the purchase, repairs, loan and holding costs while you work, and the commission and closing costs when you sell.',
      'Profit comes from buying low enough and finishing on budget and on time, not from the market rising.',
    ],
    watchFor: [
      'Repairs and time run over: add a contingency and price each extra month of holding costs.',
      'The profit is usually taxed as ordinary income, and can owe self-employment tax; it can’t use a 1031 exchange.',
      'Have a fallback: can you rent it if it doesn’t sell at your price?',
    ],
    calc: { label: 'Run it in Fix and flip', href: '#/analyze?plan=flip' },
    practice: [{ label: 'Practice: is there really a profit?', href: '#/practice/drills/flip-numbers' }],
    lessons: ['analyze', 'walk-away', 'financing', 'taxes'],
    team: ['agent', 'contractor', 'private_lender', 'inspector', 'cpa'],
  },
  {
    key: 'brrrr',
    slug: 'brrrr',
    earns: 'rent left after every cost, plus a refinance that returns some of your cash (as a new loan) for the next property',
    makesMoney: [
      'It earns like a rental: rent left after every cost, the loan being paid down, and any value your repairs add.',
      'The refinance doesn’t earn anything. It lets you borrow against the higher value to get some of your cash back for the next property, but that cash is a new, bigger loan you repay, with its own fees. The appraisal, the lender’s approval and the new rate aren’t certain.',
    ],
    watchFor: [
      'The refinance depends on the appraisal and the lender’s waiting period (often 6 to 12 months). A low appraisal leaves more cash in.',
      'Check whether the new, bigger loan still leaves positive cash flow at the new rate; whether a thin or negative margin is acceptable depends on your situation, finances and risk tolerance.',
      'Short-term money (hard money, credit) gets expensive if the refinance is late.',
    ],
    calc: { label: 'Run it in Buy and hold (with the refinance)', href: '#/analyze?plan=rent' },
    practice: [{ label: 'Practice: a BRRRR where the appraisal comes in low', href: '#/practice/drills/brrrr-appraisal' }],
    lessons: ['analyze', 'financing', 'after-closing', 'taxes'],
    team: ['private_lender', 'lender', 'contractor', 'appraiser', 'property_manager'],
  },
  {
    key: 'auction',
    slug: 'auctions',
    earns: 'buying below market value, then reselling or renting once title is clear',
    makesMoney: [
      'Buying below market value when the price leaves enough room for the extra risk: cash on the day, no inspection inside, and title or occupancy problems.',
      'Then reselling or renting once title is insurable and any redemption period has ended.',
    ],
    watchFor: [
      'Each kind of sale differs: what survives the sale, redemption periods, and how you pay. Your state’s sale guides give the details.',
      'You usually can’t see inside, and occupants must be removed through the courts.',
      'Title companies may not insure right away: after some tax sales, not without a quiet title case; after some trustee sales, not until a challenge window passes.* Ask a title company before you bid, and include any quiet title cost they expect in your maximum.',
    ],
    calc: { label: 'Run it in Fix and flip (maximum bid)', href: '#/analyze?plan=flip' },
    practice: [{ label: 'Practice: a foreclosure auction (Nevada)', href: '#/practice/drills/trustee-sale-nv' }, { label: 'Sale guides for your state', href: '#/playbooks' }],
    lessons: ['forced-sales', 'walk-away', 'tools', 'taxes'],
    team: ['attorney', 'title', 'eviction', 'insurance'],
  },
  {
    key: 'apartments',
    slug: 'apartments-and-commercial',
    earns: 'net operating income from many tenants, which also sets the building’s value',
    makesMoney: [
      'Net operating income: rent from many tenants after operating costs.',
      'Value follows the income (value = NOI ÷ cap rate), so raising rents or cutting costs raises the value: $10,000 more NOI at a 7% cap rate is about $143,000 of value.',
      'Loan paydown and long-term appreciation, often shared with partners.',
    ],
    watchFor: [
      'Verify the rent roll, the last 12 months of income and costs, and tenant estoppels; sellers’ “pro forma” numbers are guesses.',
      'Commercial loans size on the income, often end in a balloon, and can carry personal-guarantee carve-outs.',
      'A Phase I environmental review before you’re committed, for most commercial property.',
    ],
    calc: { label: 'Run it in Commercial income', href: '#/analyze?plan=commercial' },
    practice: [{ label: 'Practice: a 12-unit apartment building', href: '#/practice/drills/apartments-12' }, { label: 'Practice: a small retail building', href: '#/practice/drills/retail-strip' }],
    lessons: ['markets', 'types', 'analyze', 'financing'],
    team: ['agent', 'lender', 'attorney', 'environmental', 'cpa'],
  },
  {
    key: 'passive',
    slug: 'reits-and-funds',
    earns: 'dividends from rental income, and changes in the share price',
    makesMoney: [
      'Dividends from the company’s or fund’s rental income, and changes in the share price.',
      'No property to manage, and you can usually start with little money.',
    ],
    watchFor: [
      'Prices of traded REITs rise and fall with the stock market.',
      'Non-traded REITs and private funds can be hard to sell and carry high fees; read the offering documents.',
      'REIT dividends are usually taxed as ordinary income, though most qualify for a 20% deduction (Section 199A).',
    ],
    practice: [],
    lessons: ['who', 'red-flags'],
    team: ['cpa'],
  },
];

export const strategyBySlug = (slug: string) => STRATEGY_GUIDES.find((g) => g.slug === slug);
export const strategyOf = (g: StrategyGuide): Strategy => STRATEGIES.find((s) => s.key === g.key)!;
export const strategyHref = (key: StrategyKey) => {
  const g = STRATEGY_GUIDES.find((x) => x.key === key);
  return g ? `#/learn/strategies/${g.slug}` : '#/decide';
};
