// Decide (step 1): a few questions that point to the investing strategies that fit someone's money, time and
// goals, each with a checklist of what to do next. Answers and ticked items stay in this browser.
import type { StateCode } from './regions';

export type QuestionKey = 'goal' | 'cash' | 'ready' | 'borrow' | 'time' | 'hands' | 'risk' | 'market' | 'state';

export interface Question {
  key: QuestionKey;
  ask: string;
  help?: string;
  /** How the answer reads in "fits because…" lines. */
  label: string;
  /** Each answer, and how it reads after “you” in the “Fits you because…” lines. */
  options: { value: string; text: string; why?: string }[];
}

export const QUESTIONS: Question[] = [
  {
    key: 'goal',
    ask: 'What do you want most from investing?',
    label: 'your goal',
    options: [
      { value: 'income', text: 'Monthly income from rent', why: 'want monthly income from rent' },
      { value: 'growth', text: 'Build wealth over the long run', why: 'want to build wealth over the long run' },
      { value: 'quick', text: 'Profit from buying and reselling', why: 'want profit from buying and reselling' },
      { value: 'handsoff', text: 'Invest without owning or managing a building', why: 'want to invest without owning or managing a building' },
      { value: 'learn', text: 'I’m not sure yet; I want to learn first', why: 'want to learn first' },
    ],
  },
  {
    key: 'cash',
    ask: 'How much cash could you put toward a first deal?',
    help: 'Savings you could invest after setting aside an emergency fund. This cash has to cover the down payment or price, closing costs and repairs.',
    label: 'your budget',
    options: [
      { value: 'under10', text: 'Under $10,000', why: 'have under $10,000 to invest' },
      { value: '10to50', text: '$10,000 to $50,000', why: 'have $10,000 to $50,000 to invest' },
      { value: '50to150', text: '$50,000 to $150,000', why: 'have $50,000 to $150,000 to invest' },
      { value: 'over150', text: 'More than $150,000', why: 'have more than $150,000 to invest' },
    ],
  },
  {
    key: 'ready',
    ask: 'Before you invest: where do your savings and debts stand?',
    help: 'Deals go over budget. Savings for emergencies and no high-interest debt keep a surprise from becoming a crisis.',
    label: 'your savings and debts',
    options: [
      { value: 'ready', text: 'I have an emergency fund and no high-interest debt', why: 'have an emergency fund and no high-interest debt' },
      { value: 'debt', text: 'I carry credit card or other high-interest debt', why: 'carry high-interest debt' },
      { value: 'nofund', text: 'I don’t have an emergency fund yet', why: 'don’t have an emergency fund yet' },
    ],
  },
  {
    key: 'borrow',
    ask: 'How would you pay for it?',
    label: 'how you’d pay',
    options: [
      { value: 'live', text: 'A home loan on a duplex, triplex or fourplex: I’d live in one unit and rent the rest', why: 'would use a home loan and live in one unit of a duplex, triplex or fourplex' },
      { value: 'invest', text: 'A loan for an investment property I won’t live in', why: 'would use a loan for a property you won’t live in' },
      { value: 'cash', text: 'Cash only', why: 'would pay cash only' },
      { value: 'unsure', text: 'Not sure what I’d qualify for', why: 'aren’t sure what loan you’d qualify for' },
    ],
  },
  {
    key: 'time',
    ask: 'How much time can you give it?',
    label: 'your time',
    options: [
      { value: 'monthly', text: 'A few hours a month', why: 'have a few hours a month' },
      { value: 'weekly', text: 'A few hours a week', why: 'have a few hours a week' },
      { value: 'parttime', text: '10 hours a week or more', why: 'have 10 hours a week or more' },
    ],
  },
  {
    key: 'hands',
    ask: 'Repairs and tenants: how hands-on do you want to be?',
    label: 'how hands-on you are',
    options: [
      { value: 'diy', text: 'I’ll handle a lot myself', why: 'said you’d handle a lot yourself' },
      { value: 'hire', text: 'I’ll hire contractors and a property manager', why: 'said you’d hire contractors and a property manager' },
      { value: 'none', text: 'I don’t want to deal with either', why: 'said you don’t want to deal with repairs or tenants' },
    ],
  },
  {
    key: 'risk',
    ask: 'How much risk are you comfortable with?',
    help: 'Higher-risk strategies can pay more, and can lose more.',
    label: 'your comfort with risk',
    options: [
      { value: 'low', text: 'Low: I’d rather go slow and steady', why: 'want low risk' },
      { value: 'medium', text: 'Medium: some surprises are OK', why: 'are OK with some surprises' },
      { value: 'high', text: 'High: I could lose all the cash I put in, and owe more on a loan, and still be OK', why: 'can take a high risk of loss' },
    ],
  },
  {
    key: 'market',
    ask: 'Residential or commercial?',
    label: 'the market you picked',
    options: [
      { value: 'res', text: 'Residential: houses, condos, 2–4 units', why: 'picked residential' },
      { value: 'com', text: 'Commercial: apartments, retail, office, industrial', why: 'picked commercial' },
      { value: 'unsure', text: 'Not sure yet', why: 'aren’t sure yet about residential or commercial' },
    ],
  },
  {
    key: 'state',
    ask: 'Where do you want to invest?',
    label: 'your state',
    options: [
      { value: 'NV', text: 'Nevada' },
      { value: 'CA', text: 'California' },
      { value: 'AZ', text: 'Arizona' },
      { value: 'UT', text: 'Utah' },
      { value: 'TX', text: 'Texas' },
    ],
  },
];

export type Answers = Partial<Record<QuestionKey, string>>;

export type StrategyKey = 'househack' | 'rental' | 'reo' | 'flip' | 'brrrr' | 'auction' | 'apartments' | 'passive' | 'practice';

export interface ChecklistItem {
  id: string;
  text: string;
  href?: string;
  /** What this step says to a reader paying cash (Decide: cash only), when the step is about a loan. */
  cashText?: string;
}

export interface Strategy {
  key: StrategyKey;
  title: string;
  what: string;
  /** Points for each answer; missing answers score 0. */
  weights: Partial<Record<Exclude<QuestionKey, 'state'>, Record<string, number>>>;
  /** The honest downside: the worst realistic outcome, the money at stake, and how long a first deal takes. */
  /** atRisk is the cash needed to start, not a loss limit; ongoing says what you keep owing and how you could lose more. */
  /** cashAtRisk: the cash needed to start for a reader paying cash, when atRisk is about a loan's down payment. */
  risk: { worst: string; atRisk: string; ongoing?: string; time: string };
  checklist: ChecklistItem[];
}

/** Paying cash (Decide: cash only): the loan parts of a result become cash ones. */
export const CASH_AT_RISK = 'Paying cash: the full price, plus closing costs, repairs and reserves. Compare that with your cash; a loan is one option to discuss with a lender.';
export const CASH_LOAN_STEP = 'Paying cash: get proof of funds (a recent statement or a bank letter) instead of a loan pre-approval.';

export const STRATEGIES: Strategy[] = [
  {
    key: 'househack',
    title: 'Live in one unit, rent the others',
    what: 'Buy a 2–4 unit building (a duplex, triplex or fourplex), live in one unit and rent out the rest. Because you live there, you can use loans with smaller down payments, and the rent helps pay the mortgage.',
    weights: {
      goal: { income: 2, growth: 2, quick: 0, handsoff: -1, learn: 2 },
      cash: { under10: -2, '10to50': 3, '50to150': 2, over150: 1 },
      ready: { ready: 0, debt: -3, nofund: -3 },
      borrow: { live: 4, invest: -3, cash: -2, unsure: 1 },
      time: { monthly: -2, weekly: 2, parttime: 2 },
      hands: { diy: 2, hire: 1, none: -2 },
      risk: { low: 1, medium: 2, high: 1 },
      market: { res: 1, com: -2, unsure: 0 },
    },
    risk: {
      worst: 'A unit sits empty or a tenant stops paying, and you still owe the whole mortgage on the building you live in.',
      atRisk: 'Your down payment, closing costs and the reserves your lender requires.',
      ongoing: 'You owe every loan payment, tax and insurance bill even when a unit is empty or repairs run over. If you can’t pay, you can lose the property and the equity in it, so you can lose more than the cash you start with.',
      time: 'Months: pre-approval, a search, then a closing like any purchase with a loan.',
    },
    checklist: [
      { id: 'hh-lesson', text: 'Read the traditional financing lesson: FHA and VA loans when you live in one unit of a 2–4 unit building.', href: '#/learn/financing' },
      { id: 'hh-lender', text: 'Talk to a licensed loan officer about pre-approval for a 2–4 unit building where you’ll live in one unit.', href: '#/pros/lender', cashText: 'Paying cash: get proof of funds (a recent statement or a bank letter); a loan officer can still show you what a loan that requires you to live there would change.' },
      { id: 'hh-reserves', text: 'Save for closing costs and reserves. An FHA loan on 3–4 units needs three months of payments left in savings after closing, and the rents must pass FHA’s self-sufficiency test.' },
      { id: 'hh-rules', text: 'Learn your state’s landlord-tenant rules and any city, county or HOA rules.' },
      { id: 'hh-agent', text: 'Find a buyer’s agent who knows small multi-unit homes.', href: '#/pros/agent' },
      { id: 'hh-numbers', text: 'Run the numbers with the rent from the other units, including vacancy and repairs.', href: '#/analyze?plan=rent' },
      { id: 'hh-landlord', text: 'Get ready to be a landlord: screening, leases and repairs.', href: '#/learn/reading' },
    ],
  },
  {
    key: 'rental',
    title: 'Buy and hold a rental',
    what: 'Buy a house, condo or small multi-unit home to rent out long term: monthly income and growth over time.',
    weights: {
      goal: { income: 3, growth: 2, quick: 0, handsoff: 0, learn: 1 },
      cash: { under10: -2, '10to50': 1, '50to150': 3, over150: 2 },
      ready: { ready: 0, debt: -4, nofund: -4 },
      borrow: { live: 1, invest: 3, cash: 1, unsure: 1 },
      time: { monthly: -1, weekly: 2, parttime: 2 },
      hands: { diy: 2, hire: 2, none: -1 },
      risk: { low: 1, medium: 2, high: 1 },
      market: { res: 1, com: -1, unsure: 0 },
    },
    risk: {
      worst: 'Vacancy, a tenant who stops paying or a big repair leaves you paying the mortgage yourself. Evictions take a court case.',
      atRisk: 'The down payment: at least 15% (one unit) to 25% (two to four units) on Fannie Mae investment loans,* plus closing costs and reserves.',
      ongoing: 'You owe every loan payment, tax and insurance bill even when a unit is empty or repairs run over. If you can’t pay, you can lose the property and the equity in it, so you can lose more than the cash you start with.',
      time: 'Months: pre-approval, a search and a closing, then finding a tenant.',
    },
    checklist: [
      { id: 'rt-lessons', text: 'Read the lessons on analyzing a deal and traditional financing.', href: '#/learn/analyze' },
      { id: 'rt-market', text: 'Pick an area: check rents from homes like these that actually rented nearby, taxes and flood risk. HUD’s Fair Market Rent is only a rough area benchmark.', href: '#/learn/tools' },
      { id: 'rt-loan', text: 'Get pre-approved for an investment property loan; lenders often want six months of payments in reserve.', href: '#/pros/lender', cashText: CASH_LOAN_STEP },
      { id: 'rt-manage', text: 'Decide whether you’ll manage it yourself or hire a property manager, and get quotes.', href: '#/pros/property_manager' },
      { id: 'rt-numbers', text: 'Run the numbers with vacancy, repairs and management, and know your cash flow.', href: '#/analyze?plan=rent' },
      { id: 'rt-insure', text: 'Get landlord insurance quotes before you make an offer.', href: '#/pros/insurance' },
      { id: 'rt-tenants', text: 'Plan tenant screening and use a written lease that follows your state’s law.' },
    ],
  },
  {
    key: 'reo',
    title: 'Bank-owned and government homes',
    what: 'Buy homes a lender or agency already owns (a bank, Fannie Mae, Freddie Mac or HUD), most often after a foreclosure and sometimes after the owner signed the home over (a deed in lieu). They’re usually sold through a listing agent, with time to inspect. Bank-owned is a way to buy, not a promise of a bargain.',
    weights: {
      goal: { income: 1, growth: 2, quick: 2, handsoff: -1, learn: 1 },
      cash: { under10: -1, '10to50': 2, '50to150': 3, over150: 2 },
      ready: { ready: 0, debt: -3, nofund: -3 },
      borrow: { live: 2, invest: 2, cash: 1, unsure: 1 },
      time: { monthly: -1, weekly: 2, parttime: 2 },
      hands: { diy: 1, hire: 1, none: -1 },
      risk: { low: 2, medium: 2, high: 1 },
      market: { res: 1, com: -1, unsure: 0 },
    },
    risk: {
      worst: 'Repairs cost far more than you planned. These homes are sold as-is, and the seller won’t fix what an inspection finds.',
      atRisk: 'Your down payment or the cash price, the earnest money deposit, and the repairs.',
      ongoing: 'You owe every loan payment, tax and insurance bill even when a unit is empty or repairs run over. If you can’t pay, you can lose the property and the equity in it, so you can lose more than the cash you start with.',
      time: 'Weeks to months, often competing with other buyers’ offers.',
    },
    checklist: [
      { id: 'reo-page', text: 'Read how bank-owned and government homes are sold.', href: '#/bank-owned' },
      { id: 'reo-funds', text: 'Get pre-approved or gather proof of funds before you look.', href: '#/pros/lender' },
      { id: 'reo-agent', text: 'Work with an agent; HUD homes need a HUD-registered broker to bid.', href: '#/pros/agent' },
      { id: 'reo-asis', text: 'Expect as-is sales: the seller usually won’t repair, so inspect within the contract’s inspection period (check the bank’s contract for the deadline).', href: '#/pros/inspector' },
      { id: 'reo-numbers', text: 'Offer from your own numbers, including repairs.', href: '#/analyze' },
      { id: 'reo-title', text: 'Order a title search before closing.', href: '#/pros/title' },
    ],
  },
  {
    key: 'flip',
    title: 'Fix and flip',
    what: 'Buy a home that needs work, renovate it and sell it. Profit depends on the purchase price, repair costs and timing.',
    weights: {
      goal: { income: -1, growth: 0, quick: 4, handsoff: -3, learn: -1 },
      cash: { under10: -3, '10to50': 0, '50to150': 2, over150: 3 },
      ready: { ready: 0, debt: -5, nofund: -5 },
      borrow: { live: -1, invest: 1, cash: 2, unsure: 0 },
      time: { monthly: -3, weekly: 0, parttime: 3 },
      hands: { diy: 3, hire: 1, none: -3 },
      risk: { low: -3, medium: 1, high: 3 },
      market: { res: 1, com: -2, unsure: 0 },
    },
    risk: {
      worst: 'Repairs run over, the market slows, and you sell for less than you put in while paying loan interest every month.',
      atRisk: 'The purchase cash or down payment, the whole repair budget, and months of holding costs.',
      ongoing: 'You owe every loan payment, tax and insurance bill until it sells, even if repairs or the sale run late. If you can’t pay, you can lose the property and the cash you put in.',
      time: 'Months to find a deal, then months of work before you can sell.',
    },
    checklist: [
      { id: 'fl-lessons', text: 'Read the lessons on analyzing a deal and tools of the trade.', href: '#/learn/analyze' },
      { id: 'fl-arv', text: 'Estimate the after-repair value from sold homes already in finished condition; use the 70% rule only as a first screen.' },
      { id: 'fl-rehab', text: 'Learn to estimate repairs, and add a cushion for what you can’t see.', href: '#/learn/reading' },
      { id: 'fl-team', text: 'Line up a qualified contractor (licensed where required), a qualified inspector and an agent before you buy.', href: '#/pros/contractor' },
      { id: 'fl-money', text: 'Arrange financing before you offer, and compare every term of a hard-money loan.', href: '#/learn/financing', cashText: 'Paying cash: get proof of funds before you offer; a loan is one option to discuss with a lender.' },
      { id: 'fl-costs', text: 'Budget buying, holding and selling costs, not just the repairs.', href: '#/analyze?plan=flip' },
      { id: 'fl-permits', text: 'Check permit rules with the city or county building department.' },
      { id: 'fl-practice', text: 'Practice a purchase from start to finish first.', href: '#/practice' },
    ],
  },
  {
    key: 'brrrr',
    title: 'Buy, fix, rent and refinance (BRRRR)',
    what: 'Buy a home that needs work, renovate it, rent it out, then refinance against the higher value to get some of your cash back for the next one.',
    weights: {
      goal: { income: 2, growth: 3, quick: 1, handsoff: -3, learn: -1 },
      cash: { under10: -3, '10to50': -1, '50to150': 3, over150: 2 },
      ready: { ready: 0, debt: -5, nofund: -5 },
      borrow: { live: -1, invest: 2, cash: 2, unsure: -1 },
      time: { monthly: -3, weekly: 1, parttime: 3 },
      hands: { diy: 2, hire: 2, none: -3 },
      risk: { low: -3, medium: 1, high: 3 },
      market: { res: 2, com: -1, unsure: 0 },
    },
    risk: {
      worst: 'Repairs run over or the appraisal comes in low, so the refinance returns less of your cash and it stays stuck in the property.',
      atRisk: 'The purchase price and the whole repair budget until you refinance. Fannie Mae generally needs you on title for 6 months before a cash-out refinance. If you’re paying off a loan you used to buy, such as a hard-money loan, that loan must be at least 12 months old. If you paid all cash, you may refinance sooner, but the new loan can only give back what you paid for the property plus closing costs, not your repair money. Plan to have cash tied up for a year or more.',
      ongoing: 'You owe every loan payment, tax and insurance bill even when a unit is empty or repairs run over. If you can’t pay, you can lose the property and the equity in it, so you can lose more than the cash you start with.',
      time: 'Months to buy and renovate, then months more before you can refinance.',
    },
    checklist: [
      { id: 'br-lessons', text: 'Read “Refinancing after a cash or hard-money purchase” in the financing lesson, then the lesson on analyzing a deal.', href: '#/learn/financing' },
      { id: 'br-refi', text: 'Before you buy, ask a lender what they’ll lend on a cash-out refinance, how long you must own it first, and what they need from the appraisal.', href: '#/pros/lender' },
      { id: 'br-arv', text: 'Estimate the value after repairs from sold homes already in finished condition, and plan for an appraisal that comes in lower.' },
      { id: 'br-rehab', text: 'Get a written bid from a qualified contractor (licensed where required) and add a cushion for what you can’t see.', href: '#/pros/contractor' },
      { id: 'br-rent', text: 'Run the rent calculator at the refinanced loan amount and check whether the rental still pays for itself; whether a thin margin is acceptable depends on your situation and risk tolerance.', href: '#/analyze?plan=rent' },
      { id: 'br-reserves', text: 'Keep cash in reserve in case the refinance takes longer or returns less than planned.' },
      { id: 'br-practice', text: 'Practice a purchase first.', href: '#/practice' },
    ],
  },
  {
    key: 'auction',
    title: 'Tax and foreclosure auctions',
    what: 'Buy at county tax sales, trustee (foreclosure) auctions, or sheriff, HOA or IRS sales. Prices can be lower, but you usually pay cash, buy as-is and do all the research yourself.',
    weights: {
      goal: { income: 0, growth: 1, quick: 3, handsoff: -3, learn: -1 },
      cash: { under10: -3, '10to50': -1, '50to150': 2, over150: 3 },
      ready: { ready: 0, debt: -5, nofund: -5 },
      borrow: { live: -2, invest: -1, cash: 4, unsure: -1 },
      time: { monthly: -3, weekly: 0, parttime: 3 },
      hands: { diy: 2, hire: 1, none: -3 },
      risk: { low: -4, medium: 0, high: 3 },
      market: { res: 1, com: 0, unsure: 0 },
    },
    risk: {
      worst: 'You pay cash for a property with liens that survive, damage you couldn’t see, or occupants, and there’s usually no refund.',
      atRisk: 'The full price, often due at the sale or soon after, plus any deposit. Your sale guide gives the exact deadline, and missing it can cost the deposit.',
      time: 'Learning a county’s process takes several sales. Some sales are held every month; some tax sales happen only once a year.',
    },
    checklist: [
      { id: 'au-lesson', text: 'Read the lesson on buying at forced sales in your state.', href: '#/learn/forced-sales' },
      { id: 'au-county', text: 'Find your county’s official sale pages: dates, deposit, payment deadline and what the deed promises.', href: '#/find-deals' },
      { id: 'au-cash', text: 'Have the money ready: most auctions want cash or cashier’s checks at the sale or soon after. Your sale guide gives the exact deadline.' },
      { id: 'au-research', text: 'Research every property: title, liens that survive, occupants and any bankruptcy.', href: '#/learn/tools' },
      { id: 'au-max', text: 'Set your maximum bid before the sale, so you know when the price stops fitting your numbers.', href: '#/analyze?plan=flip' },
      { id: 'au-redeem', text: 'Plan for any redemption period and for occupants, who have legal rights.' },
      { id: 'au-practice', text: 'Practice a purchase first.', href: '#/practice' },
      { id: 'au-seller', text: 'Buy only from the official seller. Don’t contact the owner or anyone living there; send every question to the seller named on the notice.' },
    ],
  },
  {
    key: 'apartments',
    title: 'Apartments and commercial property',
    what: 'Buy property that’s valued by the income it brings in: apartment buildings, retail, office or industrial, on your own or with partners.',
    weights: {
      goal: { income: 3, growth: 2, quick: 0, handsoff: 1, learn: -1 },
      cash: { under10: -4, '10to50': -2, '50to150': 0, over150: 3 },
      ready: { ready: 0, debt: -4, nofund: -4 },
      borrow: { live: -1, invest: 2, cash: 1, unsure: -1 },
      time: { monthly: -1, weekly: 1, parttime: 2 },
      hands: { diy: 0, hire: 2, none: 0 },
      risk: { low: -1, medium: 1, high: 2 },
      market: { res: -2, com: 5, unsure: 0 },
    },
    risk: {
      worst: 'The income doesn’t cover the loan payment. Commercial loans can come with balloon payments and personal guarantees.',
      atRisk: 'A larger down payment than on a home loan, plus reserves and the cost of inspections and reports.',
      ongoing: 'Every loan payment, tax bill and repair, even when units are empty. A personal guarantee can make you owe more than the property is worth, and a balloon payment can force a sale or refinance at a bad time.',
      time: 'Months: commercial due diligence and loans take longer than for a house.',
    },
    checklist: [
      { id: 'ap-lessons', text: 'Read the lessons on residential vs. commercial and traditional financing.', href: '#/learn/markets' },
      { id: 'ap-noi', text: 'Learn to read rent rolls and operating statements: NOI, cap rate and debt coverage.', href: '#/learn/analyze' },
      { id: 'ap-lender', text: 'Talk with commercial lenders about down payment, DSCR, balloon terms and recourse.', href: '#/pros/lender', cashText: 'Paying cash: get proof of funds; if you’d consider a loan later, ask commercial lenders about terms and recourse.' },
      { id: 'ap-team', text: 'Build a team: commercial broker, real estate attorney, CPA and property manager.', href: '#/pros' },
      { id: 'ap-partners', text: 'If you’ll raise money from others, learn the securities rules first.', href: '#/learn/creative' },
      { id: 'ap-calc', text: 'Run the numbers in the commercial income calculator.', href: '#/analyze?plan=commercial' },
    ],
  },
  {
    key: 'passive',
    title: 'Hands-off: REITs and real estate funds',
    what: 'Own shares of companies or funds that own real estate, without buying or managing a building yourself.',
    weights: {
      goal: { income: 2, growth: 2, quick: -2, handsoff: 5, learn: 1 },
      cash: { under10: 2, '10to50': 2, '50to150': 1, over150: 1 },
      ready: { ready: 0, debt: -2, nofund: -2 },
      borrow: { live: 0, invest: 0, cash: 1, unsure: 1 },
      time: { monthly: 3, weekly: 1, parttime: 0 },
      hands: { diy: -1, hire: 0, none: 4 },
      risk: { low: 2, medium: 1, high: 0 },
      market: { res: 0, com: 1, unsure: 1 },
    },
    risk: {
      worst: 'Share prices fall, and non-traded REITs and private funds can be hard to sell for years.',
      atRisk: 'Only what you choose to invest; you can start small. You can lose much of it if prices fall.',
      time: 'Days, with listed REIT shares bought through a brokerage account.',
    },
    checklist: [
      { id: 'ps-lesson', text: 'Read the lesson on who invests where, including how REITs work.', href: '#/learn/who' },
      { id: 'ps-reit', text: 'Know the difference. Listed REIT shares can be sold any market day, but their prices can drop sharply. Non-traded REITs are hard to sell, and their upfront fees can reach about 9–10%.' },
      { id: 'ps-private', text: 'Private deals are often limited to accredited investors. Check the sponsor and read every document.', href: '#/learn/creative' },
      { id: 'ps-advisor', text: 'Talk with a licensed financial advisor about how it fits your plan.' },
      { id: 'ps-later', text: 'Keep learning: you can move to owning property directly later.', href: '#/learn' },
    ],
  },
  {
    key: 'practice',
    title: 'Learn first: practice and paper deals',
    what: 'Build knowledge, savings and credit before you buy: take the lessons, practice purchases and analyze real listings on paper.',
    weights: {
      goal: { income: 0, growth: 0, quick: 0, handsoff: 0, learn: 4 },
      cash: { under10: 4, '10to50': 1, '50to150': 0, over150: 0 },
      ready: { ready: 0, debt: 6, nofund: 6 },
      borrow: { live: 0, invest: 0, cash: 0, unsure: 2 },
      time: { monthly: 1, weekly: 2, parttime: 1 },
      hands: { diy: 1, hire: 1, none: 0 },
      risk: { low: 3, medium: 1, high: 0 },
      market: { res: 0, com: 0, unsure: 2 },
    },
    risk: {
      worst: 'Nothing but your time.',
      atRisk: 'None.',
      time: 'You can start learning today; a first deal comes later.',
    },
    checklist: [
      { id: 'pr-lessons', text: 'Take the two Start-here lessons, then the lessons for your strategy.', href: '#/learn' },
      { id: 'pr-practice', text: 'Finish the practice purchase (parts 1 and 2). Optional: three auction drills, which use your state’s rules.', href: '#/practice' },
      { id: 'pr-team', text: 'Learn who’s on a deal team and when you need each one.', href: '#/pros' },
      { id: 'pr-credit', text: 'Talk with a loan officer about what you’d qualify for and how to improve it.', href: '#/pros/lender' },
      { id: 'pr-paper', text: 'After the practice purchase, analyze three real listings on paper.', href: '#/analyze' },
      { id: 'pr-again', text: 'Come back to Decide when your savings or goals change.' },
    ],
  },
];

export interface Match {
  strategy: Strategy;
  score: number;
  /** Answers that point toward this strategy, as phrases that follow “you”. */
  fits: string[];
  /** Answers that point away from it. */
  cautions: string[];
  /** Answers that count a little against it (below 0, above the cautions' -2). */
  weak?: string[];
  /** Your goal is one this strategy serves best (goal weight 3 or more). */
  goalFit?: boolean;
}

/** The answer as it reads after “you”: “have under $10,000 to invest”. */
function answerText(q: Question, v: string) {
  const o = q.options.find((x) => x.value === v);
  if (o?.why) return o.why;
  const t = o?.text ?? v;
  return `chose ${q.label}: ${/^I[’ ]/.test(t) ? t : t[0].toLowerCase() + t.slice(1)}`;
}

/** Reasons joined as one phrase: “a, b and c”. */
/** The risk lines for a reader paying cash (Decide: cash only), where the usual ones are about a loan. */
const CASH_RISK: Partial<Record<StrategyKey, Partial<Strategy['risk']>>> = {
  househack: {
    atRisk: 'Paying cash: the full price, plus closing costs and reserves. Living in one unit lets you use a loan that requires you to live there (such as FHA, VA, or a conventional loan for your main home), often with less cash down, so compare that with a lender before you decide.',
    time: 'Months: a search, then a closing.',
  },
  rental: {
    atRisk: CASH_AT_RISK,
    worst: 'Vacancy, a tenant who stops paying or a big repair leaves you paying the costs yourself. Evictions take a court case.',
    time: 'Months: a search and a closing, then finding a tenant.',
  },
  flip: { worst: 'Repairs run over, the market slows, and you sell for less than you put in while paying taxes, insurance and utilities every month.' },
  apartments: {
    atRisk: 'Paying cash: the full price, plus reserves and the cost of inspections and reports. A loan is one option to discuss with a commercial lender.',
    worst: 'The income doesn’t cover the taxes, insurance and repairs, and units sit empty longer than you planned.',
    time: 'Months: commercial due diligence takes longer than for a house.',
  },
};

/** A result as it applies to these answers: a reader paying cash gets the cash version of loan wording. */
export function asAnswered(s: Strategy, a: Answers): Strategy {
  if (a.borrow !== 'cash') return s;
  const ongoing = s.risk.ongoing
    ?.replace('You owe every loan payment, tax and insurance bill', 'You owe every tax, insurance and repair bill')
    .replace('Every loan payment, tax bill and repair', 'Every tax bill and repair')
    .replace(' A personal guarantee can make you owe more than the property is worth, and a balloon payment can force a sale or refinance at a bad time.', '');
  return {
    ...s,
    risk: { ...s.risk, ...(ongoing ? { ongoing } : {}), ...CASH_RISK[s.key] },
    checklist: s.checklist.map((c) => (c.cashText ? { ...c, text: c.cashText } : c)),
  };
}

export const joinReasons = (r: string[]) => (r.length < 2 ? r.join('') : `${r.slice(0, -1).join(', ')} and ${r[r.length - 1]}`);

/**
 * Without savings, with high-interest debt, or with under $10,000 to invest, the honest answer is "not yet": no purchase
 * strategy fits (an auction wants the full price in cash; a flip or rental needs a down payment, closing costs and
 * reserves), so learning first always ranks on top.
 */
export const notYetWhy = (answers: Answers): 'debt' | 'nofund' | 'under10' | null => (answers.ready === 'debt' ? 'debt' : answers.ready === 'nofund' ? 'nofund' : answers.cash === 'under10' ? 'under10' : null);
const notYet = (answers: Answers, m: { strategy: Strategy }) => (m.strategy.key === 'practice' && notYetWhy(answers) ? 1 : 0);

/** How far behind a goal-fitting strategy may score and still rank first (only one none of your answers rules out),
 *  against another with a stated reason. */
const GOAL_MARGIN = 3;
const goalBonus = (m: { goalFit: boolean; cautions: string[] }) => (m.goalFit && m.cautions.length === 0 ? GOAL_MARGIN + 0.5 + REASON_EDGE : 0);
/** A purchase strategy with a stated reason to fit you edges ahead of a close one with none (so the top card says why). */
const REASON_EDGE = 1.5;
const reasonBonus = (m: { strategy: { key: string }; fits: string[] }) => (m.strategy.key !== 'practice' && m.fits.length > 0 ? REASON_EDGE : 0);

/** Strategies ranked for these answers, best first. */
export function rank(answers: Answers): Match[] {
  const list = STRATEGIES.map((s) => {
    let score = 0;
    const fits: string[] = [];
    const cautions: string[] = [];
    const weak: string[] = [];
    let goalFit = false;
    for (const q of QUESTIONS) {
      if (q.key === 'state') continue;
      const v = answers[q.key];
      const w = v ? (s.weights[q.key]?.[v] ?? 0) : 0;
      score += w;
      if (v && w >= 3) fits.push(answerText(q, v));
      if (v && w <= -2) cautions.push(answerText(q, v));
      else if (v && w < 0) weak.push(answerText(q, v));
      if (q.key === 'goal' && w >= 3) goalFit = true;
    }
    // (A house hack needs a home loan: paying cash only, the budget isn't a reason it fits.)
    if (s.key === 'househack' && answers.borrow === 'cash' && answers.cash) { const q = QUESTIONS.find((x) => x.key === 'cash'); if (q) { const t = answerText(q, answers.cash); const k = fits.indexOf(t); if (k >= 0) fits.splice(k, 1); } }
    // (Rent income while living in the property is the house hack's own goal.)
    if (s.key === 'househack' && answers.goal === 'income' && answers.borrow === 'live') goalFit = true;
    return { strategy: s, score, fits, cautions, weak, goalFit };
  // (A strategy that fits the reader's goal ranks ahead of one that doesn't, unless the other scores clearly higher.)
  });
  // (When a purchase strategy none of your answers hold back exists, the held-back ones rank after it.)
  const cleanExists = list.some((m) => m.strategy.key !== 'practice' && m.cautions.length === 0);
  const heldBack = (m: Match) => (m.strategy.key !== 'practice' && cleanExists && m.cautions.length > 0 ? 1 : 0);
  return list.sort((a, b) => notYet(answers, b) - notYet(answers, a) || heldBack(a) - heldBack(b) || (b.score + Math.max(goalBonus(b), reasonBonus(b))) - (a.score + Math.max(goalBonus(a), reasonBonus(a))) || b.score - a.score);
}

/** A state-specific note for a strategy, when the rules differ. */
export function stateNote(key: StrategyKey, state?: string, county?: string | null): string | null {
  const st = state as StateCode | undefined;
  // Our Nevada sale guides are written for Clark County; SID lien sales are held by other counties and cities too
  // (Washoe County, for one), each under its own rules.
  if (st === 'NV' && county && county !== 'Clark' && key === 'auction') return 'Our step-by-step tax sale guide is written for Clark County (its treasurer, deposit and deadlines); trustee sales follow state law everywhere in Nevada. In your county, check the treasurer and sheriff for their own sale rules, deposits and deadlines. Counties and cities with special improvement districts may also sell special improvement district (SID) lien certificates: you earn interest until the owner pays; if it’s never paid, you can ask for a deed after the redemption period and a formal notice, which takes more steps and costs. To follow that path, choose Lien certificates under “How you’ll buy” in My plan.';
  if (st === 'NV' && county && county !== 'Clark' && key === 'passive') return 'Another way to invest without owning a building: some Nevada counties and cities sell special improvement district (SID) lien certificates (NRS 271). Our step-by-step guide is written for Clark County; other sales, such as Washoe County’s, set their own rules. You earn interest until the owner pays; it can take years, and if it’s never paid, getting the property takes more steps and costs. Choose Lien certificates under “How you’ll buy” in My plan.';
  if (key === 'auction' && st === 'AZ') return 'Arizona counties sell tax liens, not the property: you earn interest until the owner pays, and can seek a deed only after three years. Or, if you or the owner ask and the property is likely to sell for more than $2,500 above what’s owed, the court must order an auction instead, and you’re paid in cash (A.R.S. 42-18204). Separately, the county board of supervisors auctions land the state already took by tax deed (A.R.S. 42-18301 to 42-18303). Competition often bids the rate far below the 16% cap, so expect modest interest, not a property.* Trustee auctions sell the property itself.';
  if (key === 'auction' && st === 'CA') return 'California trustee-sale winning bids on homes of one to four units aren’t final right away: eligible bidders have 15 days after the sale to say they’ll bid, and up to 45 days to make that bid (Civil Code 2924m).';
  if (key === 'auction' && st === 'NV') return 'Our step-by-step guides cover each kind of sale in Nevada, with Clark County’s details for tax sales and SID lien certificates. ' + (county === 'Clark' ? 'Clark County also sells' : 'Clark and Washoe counties, and some cities, also sell') + ' special improvement district (SID) lien certificates: you earn interest until the owner pays; if it’s never paid, you can ask for a deed after the redemption period and a formal notice, which takes more steps and costs. To follow that path, choose Lien certificates under “How you’ll buy” in My plan.';
  if (key === 'passive' && st === 'NV') return 'Another way to invest without owning a building: ' + (county === 'Clark' ? 'Clark County sells' : 'Clark and Washoe counties, and some cities, sell') + ' special improvement district (SID) lien certificates. You earn interest until the owner pays; it can take years, and if it’s never paid, getting the property takes more steps and costs. Choose Lien certificates under “How you’ll buy” in My plan to follow that path.';
  if (key === 'passive' && st === 'AZ') return 'Another way to invest without owning a building: Arizona counties sell tax lien certificates. You earn interest until the owner pays; it can take years, or need a court case if it’s never paid. Choose Lien certificates under “How you’ll buy” in My plan to follow that path.';
  if (key === 'auction' && st === 'UT') return 'Utah counties hold their tax sale each May or June, four years after the taxes went delinquent.';
  if (key === 'auction' && st === 'TX') return 'Texas counties don’t sell tax liens. A sheriff or constable sells the property itself, usually on the first Tuesday of the month. The owner can still buy it back (redeem it) by paying your price and costs plus a premium. For a residence homestead, land designated for agricultural use or a mineral interest, the owner has 2 years: a 25% premium in the first year, 50% in the second. For other property, the owner has 180 days and a premium of up to 25% (Tax Code 34.21). Trustee auctions after a mortgage foreclosure have no owner buy-back right*; a property tax loan foreclosure does (Tax Code 32.06(k), (k-1)).';
  if (key === 'rental' && st === 'TX') return 'A rental gets no homestead exemption, so its property tax bill is often much higher than an owner-occupant’s. Check the full tax rate for the address before you run the numbers.';
  if ((key === 'househack' || key === 'rental') && st === 'CA') return 'California limits most rent increases in a 12-month period to 5% plus inflation or 10%, whichever is lower. There are exemptions, so check the rules for your property.';
  return null;
}

export const DECIDE_KEY = 'deedowl.decide.v1';
