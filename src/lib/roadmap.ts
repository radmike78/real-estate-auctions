// The investing roadmap in My plan: the real tasks of buying, from your first goal to owning (or walking away),
// for three ways of buying. Every step says what you'll have when it's done, exactly what to do, who to talk to and
// what to say, which documents you'll need, when to stop, and how to know it's really done (evidence, not a page
// visit).
//
// Accuracy rules: steps describe the usual process in plain words, never a state's deadlines or forms as universal
// rules. State-specific details live in the sale guides the steps link to. Scripts never involve contacting a
// homeowner, an occupant or a former owner (site rule): official sellers, your own team and the county only.
import { getMyState } from './myState';
import type { StateCode } from './regions';

export type RoadmapPath = 'listing' | 'auction' | 'certificate';

export interface RoadmapStep {
  id: string;
  /** Which of the seven phases it belongs to. */
  phase: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  /** A short name for the step. */
  title: string;
  /** What to do and why, in a sentence or two. */
  text: string;
  /** What you'll have when the step is done. */
  outcome: string;
  /** The actions, in order. */
  steps: string[];
  /** Who to talk to, and words you can use. */
  say?: { to: string; script: string };
  /** Documents you'll need, get or fill out. */
  docs?: string[];
  /** When to pause or walk away instead of going on. */
  stop?: string;
  /** When to mark it done: evidence you have, not a page you opened. */
  doneWhen: string;
  /** What the link does, so a learner knows where it goes. */
  action?: string;
  href?: string;
  /** A second place the task's steps send you (the lien calculator). */
  also?: { label: string; href: string };
  /** The ways of buying it applies to; steps without it apply to all three. */
  path?: RoadmapPath[];
  /** When the step can be marked “Doesn't apply”, and why (e.g. a rental step on a flip). */
  skip?: string;
  /** States where this step doesn't exist (Nevada has one county selling lien certificates: nothing to compare). */
  notIn?: StateCode[];
  /** Annotated guides to the documents this step turns on (docGuides.ts). */
  guides?: string[];
  /** The evidence-log area this step fills in for the deal you're working on (evidence.ts). */
  evidence?: string;
}

export const ROADMAP_PHASES: Record<RoadmapStep['phase'], string> = {
  1: 'Get ready',
  2: 'Make a plan',
  3: 'Practice and line up your team',
  4: 'Find and check a deal',
  5: 'Buy it',
  6: 'Own it',
  7: 'Sell, refinance or trade',
};

export const ROADMAP_PATHS: Record<RoadmapPath, { label: string; hint: string }> = {
  listing: { label: 'Through an agent', hint: 'Listed homes, bank-owned homes and short sales: make an offer, then follow the agreed contract conditions and deadlines. Your right to inspect, cancel or recover a deposit depends on the contract and local law.' },
  auction: { label: 'At an auction', hint: 'Tax, foreclosure, HOA, sheriff and IRS sales of the property itself: you research first, then bid, usually with no inside look and no way out after you win.' },
  certificate: { label: 'Lien certificates', hint: 'You buy a lien that earns interest, not the property. Owners usually pay them off;* you own the property only if a court or the law later gives it to you. In Arizona, these are county tax liens. In Nevada, these are special improvement district (SID) liens, sold by Clark County, Washoe County and some cities.' },
};

const AGENT: RoadmapPath[] = ['listing'];
const AUCTION: RoadmapPath[] = ['auction'];
const LIEN: RoadmapPath[] = ['certificate'];
const OWNERS: RoadmapPath[] = ['listing', 'auction'];
const PROPERTY: RoadmapPath[] = ['listing', 'auction'];

export const ROADMAP_PHASE_HELP: Record<RoadmapStep['phase'], string> = {
  1: 'Set your goal and money limits.',
  2: 'Choose an area, a purchase route and a way to pay.',
  3: 'Practice the process, then line up your team and your financing.',
  4: 'Check the numbers, records and risks before committing.',
  5: 'Follow the purchase rules, payment requirements and deadlines.',
  6: 'Manage the property, or track your lien if you bought a certificate.',
  7: 'Compare your options and their costs before deciding.',
};

/** From first idea to owning the property, in order. Phases 4 to 6 depend on how you buy. */
export const ROADMAP: RoadmapStep[] = [
  // 1. Get ready
  {
    id: 'goal', phase: 1, title: 'Write your goal',
    text: 'Decide what you want from investing: monthly income, long-term growth, a small building where you live in one unit and rent the rest, or a one-time profit.',
    outcome: 'One sentence: your goal, how long you’ll hold, and how many hours a week you can give it.',
    steps: ['Answer the Decide questions about your money, time and comfort with risk.', 'Write your goal in one sentence, for example: “A rental I’ll hold 10 years, where the rent covers the costs.”', 'Write how many hours a week you can really give it.'],
    doneWhen: 'Your goal is written down in one sentence.',
    action: 'Answer the Decide questions', href: '#/decide',
  },
  {
    id: 'money', phase: 1, title: 'Work out your investable cash',
    text: 'Find the most you could put into a deal without touching your emergency fund or money promised to other goals.',
    outcome: 'One number: your investable cash, written down with how you got it.',
    steps: ['Add up savings and investments you could sell.', 'Take out an emergency fund (several months of household spending: you choose how many).', 'Take out money already promised to other goals in the next year.', 'Consider the cost of any high-interest debt and decide how much money to set aside for repayment.', 'Use the cash worksheet below to work it out.'],
    stop: 'If the plan uses money you intended to protect for emergencies or debt payments, review your budget and the risks before committing. You can keep learning and practicing while you prepare.',
    doneWhen: 'You have an investable-cash number that leaves your emergency fund untouched.',
    action: 'Open the cash worksheet', href: '#/toolkit/cash',
  },
  {
    id: 'strategy', phase: 1, title: 'Choose one strategy',
    text: 'Pick one strategy that fits your money, time and comfort with risk, and learn it first.',
    outcome: 'One strategy, and the reason it fits you.',
    steps: ['Read the strategies Decide suggests, including what could go seriously wrong with each.', 'Pick one. Write why it fits your goal and your cash.'],
    doneWhen: 'You’ve picked one strategy and written why.',
    action: 'Compare strategies', href: '#/decide',
  },
  {
    id: 'avoid', phase: 1, title: 'Learn the scam warning signs',
    text: 'Seminars, coaching programs and “deal finders” cost many beginners thousands. Know the signs before anyone pitches you.',
    outcome: 'A short list of warning signs you’ll walk away from.',
    steps: ['Read the red-flags lesson.', 'Write down two or three warning signs you’ll act on, such as pressure to pay today or to borrow to pay for a course.'],
    doneWhen: 'You can name the warning signs and what you’ll do if you see one.',
    action: 'Read the warning signs', href: '#/learn/red-flags',
  },

  // 2. Make a plan
  {
    id: 'market', phase: 2, title: 'Pick a county and how you’ll buy',
    text: 'Choose where you’ll buy, and exactly what kind of sale. A deed, a lien certificate and an offer through an agent are different purchases with different rules.',
    outcome: 'A state, a county, the kind of sale, and what you’d actually get (a deed, a certificate, or a contract to buy).',
    steps: ['Choose your state and county. Buying a listed or bank-owned home through an agent? Read “Making an offer and closing”. At an auction or a lien sale? Read your state’s sale guide for that kind of sale.', 'Choose your route at the top of this roadmap: through an agent, at an auction, or, where your state sells them, lien certificates.', 'You’ll look at real properties in Find deals later, after practice and lining up your team.'],
    doneWhen: 'You know your county, the kind of sale, and what you’d get if you buy.',
    action: 'Sale guides: every way to buy', href: '#/playbooks',
  },
  {
    id: 'market-compare', phase: 2, path: PROPERTY, title: 'Compare two areas before choosing',
    text: 'An affordable property is not enough: check whether the area supports your strategy.',
    outcome: 'Notes comparing two areas, your chosen area and the evidence behind your choice.',
    steps: ['Compare recent sold and rented properties, competing listings and time on market for the property type you want.', 'Use Census data for housing and population context, and local employment data for economic context. Area averages are not proof of rent for a particular home.', 'Check local rental rules, zoning, property taxes, insurance availability and hazards.', 'Ask a local agent and property manager to challenge your assumptions. Record sources, dates and unresolved questions in your buy-box notes.'],
    doneWhen: 'You compared two areas and recorded why one fits, with sources and open questions.',
    action: 'Research tools and market exercise', href: '#/learn/tools',
  },
  {
    id: 'buybox', phase: 2, path: PROPERTY, title: 'Write your buy box',
    text: 'Set your limits before you look, so a property can’t talk you into it.',
    outcome: 'A saved buy box: area, property type, price limit and deal breakers (a repair limit and a return target too, if you set them).',
    steps: ['Fill in the buy box below.', 'Add at least three deal breakers, things that end a deal no matter the price.', 'Print or download it.'],
    doneWhen: 'Your buy box has an area, a property type, a price limit and at least three deal breakers.',
    action: 'Fill in your buy box', href: '#/toolkit/buy-box',
  },
  // Lien certificates: you judge a county's sale and a lien's risk, not a market's rents or a property's repairs.
  {
    id: 'c-compare', phase: 2, path: LIEN, title: 'Compare two lien sales',
    text: 'Each sale (a county’s, or a city’s where cities hold their own) runs differently. Compare two before you choose where to buy.',
    outcome: 'Notes comparing two lien sales, the one you chose and why.',
    steps: ['For each sale, read the official seller’s sale page (the county or city treasurer): when the sale is, how it’s run (online or in person) and how buyers are chosen.', 'Note how many parcels are offered and what kinds (vacant land, homes, commercial).', 'Note how payment works, the deadlines and any fees.', 'Record sources, dates and open questions in your buy-box notes.'],
    doneWhen: 'You compared two sales and recorded why you chose one, with sources and open questions.',
    action: 'Your county’s lien sale page', href: '#/find-deals',
  },
  {
    id: 'c-buybox', phase: 2, path: LIEN, title: 'Write your lien limits',
    text: 'Set your limits before the sale, so a list of parcels can’t talk you into tying up more than you meant to.',
    outcome: 'Saved limits: the cash you’ll tie up in certificates, the most per certificate, the longest wait you’ll accept and the parcels you’ll skip.',
    steps: ['Choose Lien certificates as your strategy in the buy box below and enter the cash you’ll tie up.', 'Enter the most you’ll pay for one certificate in its field, and in the buy box notes write the longest you’re willing to wait to be paid.', 'In the notes too, list the parcels you’ll skip no matter what (for example, land you’d never want to own if the lien isn’t paid).'],
    doneWhen: 'Your buy box shows Lien certificates, the cash you’ll tie up and the most for one certificate, with your longest wait and the parcels you’ll skip in its notes.',
    action: 'Fill in your buy box', href: '#/toolkit/buy-box',
  },
  {
    id: 'financing', phase: 2, title: 'Know how you’ll pay',
    text: 'Compare the ways of paying for your kind of purchase: through an agent, usually a loan with a down payment; at most auctions and lien sales, cash or certified funds on a short deadline.',
    outcome: 'How you’ll pay, and the cash you need on top of any loan.',
    steps: ['Read the financing lesson.', 'Buying through an agent: ask a lender which loan fits, the down payment and the cash to close. At an auction or lien sale: read your sale guide’s payment rules (deposit, form of payment and deadline).', 'Write down where the money comes from and when it has to be there.'],
    doneWhen: 'You know how you’ll pay, and that you can meet the payment rules for your kind of purchase.',
    action: 'Compare ways to pay', href: '#/learn/financing',
  },

  // 3. Practice and line up your team
  {
    id: 'practice', phase: 3, path: AGENT, title: 'Finish a practice purchase',
    text: 'Work a full purchase with fictional paperwork before you risk money: the numbers, the documents and the decisions.',
    outcome: 'A practice deal packet: budget, deadline calendar, evidence log, your questions and your decisions.',
    steps: ['Finish practice part 1, Cedar House (the decisions), if you haven’t.', 'Work through practice part 2, Buy a rental (the paperwork).', 'Try at least three “Would you buy it?” drills.', 'Go back over any question you missed on the first try.'],
    doneWhen: 'You have a finished practice deal packet. Three drills are a useful extra.',
    action: 'Start the practice purchase', href: '#/practice/case',
  },
  {
    id: 'a-practice', phase: 3, path: AUCTION, title: 'Finish a practice auction',
    text: 'Work one auction purchase with fictional paperwork before you risk money: the notice, the title search, your maximum bid, sale day and what comes after.',
    outcome: 'Three auction drills done for your state (and a full practice sale where Practice offers one), with your written maximum bid and how you set it.',
    steps: ['In Practice, do three auction drills for your state (topic: Auctions and lien certificates), then read your state’s sale guide for the kind of sale you plan to use. Where Practice offers a full practice auction for your state, work one property to the end.', 'Write your maximum bid and the costs behind it before sale day in the practice.', 'Try at least three “Would you buy it?” drills, including one with liens that survive the sale.'],
    doneWhen: 'You’ve finished three auction drills (and a full practice auction where your state has one), with the maximum bid you’d have set written down for one of them.',
    action: 'Practice an auction', href: '#/practice',
  },
  {
    id: 'c-practice', phase: 3, path: LIEN, title: 'Practice a lien purchase',
    text: 'A lien certificate earns interest until the owner pays; you don’t get the property or any rent unless it’s never paid and you later demand a deed. Practice the parts that decide whether it pays: the price, the wait, the costs while you wait, and what happens if it’s never paid.',
    outcome: 'A practice record: the certificate price and interest rate, a holding budget, two payoff results and a never-paid plan, and when you’d bring in an attorney.',
    steps: [
      'In Nevada, work the special improvement district (SID) lien practice in Practice, from the notice to the wait for redemption.', 'In Arizona, do the tax lien drill in Practice, then read your county’s tax lien guide. Arizona sales are auctions where the lowest interest-rate bid wins.',
      'In the lien calculator, try two payoffs: paid in 6 months and paid in 2 years. For never paid, write what you’d do and what it would cost (the deal packet lists it).',
      'List the later taxes or assessments you might pay to protect your lien, and add them to your holding budget.',
      'Write the point where you’d ask an attorney about enforcing the lien, and what that would cost.',
    ],
    doneWhen: 'You have the two payoff results and your never-paid plan, a holding budget with later taxes, and a written attorney trigger.',
    action: 'Open lien practice', href: '#/practice?sale=sid',
    also: { label: 'Open the lien calculator', href: '#/analyze?plan=lien' },
  },
  {
    id: 'walk', phase: 3, title: 'Set your walk-away rules',
    text: 'Decide in advance what makes you stop, including your walk-away price (the most you’ll pay). An investment is bought on the numbers, not on how much you like it.',
    outcome: 'Your walk-away rules, written next to your buy box.',
    steps: ['Read the walk-away lesson.', 'Write how you’ll set a walk-away price for any property, and three things that end a deal.'],
    doneWhen: 'Your walk-away rules are written down.',
    action: 'Learn when to walk away', href: '#/learn/walk-away',
  },
  {
    id: 'team', phase: 3, title: 'Line up your team',
    text: 'Know who you’ll call for each part of the deal, and check their licenses before you need them.',
    outcome: 'A name and a checked license for each role your route needs.',
    steps: ['See which roles your kind of purchase needs in Your team, then write each one’s name in your team list in My plan.', 'Check each license with the state lookup.', 'Ask each one what they charge, how fast they can act, and what they won’t do.'],
    say: { to: 'Each professional', script: '“I’m planning to buy [kind of property] in [county] through [kind of sale]. Have you worked on this kind of purchase? What do you charge, how quickly can you act, and what would you need from me?”' },
    doneWhen: 'Every role your route needs has a name, a checked license where one is required, and written fees.',
    action: 'Who your route needs', href: '#/pros',
    also: { label: 'Your team list (My plan)', href: '#/toolkit/team' },
  },
  {
    id: 'lender', phase: 3, path: AGENT, title: 'Get pre-approved, or document your cash',
    guides: ['loan-estimate'],
    text: 'Sellers want to know you can pay. With a loan, that’s a pre-approval from a licensed loan officer. Paying cash, it’s proof of funds.',
    outcome: 'A lender’s letter (often called a pre-approval) that says what it checked and what’s still a condition, and a written quote (rate, down payment, closing costs and the reserves the lender wants), or, paying cash, a current proof of funds.',
    steps: ['Ask two or three lenders for a quote on the same loan, so you can compare.', 'Check each loan officer’s license on NMLS Consumer Access.', 'Ask what conditions could still stop the loan after you’re approved.', 'Paying cash instead: get a recent bank or brokerage statement, or a letter from your bank, showing the money is available. Keep it current, and show only the account that holds it.'],
    say: { to: 'Loan officer', script: '“I’m buying [a rental I won’t live in / a duplex, triplex or fourplex where I’ll live in one unit], around [$price], in [county]. What down payment, rate and reserves would you need? Can you give me a written quote and a pre-approval? What could stop the loan after I’m approved?”' },
    docs: ['Lenders usually ask for: photo ID, recent pay stubs, W-2s or tax returns, and bank statements', 'You get: a pre-approval letter, and a Loan Estimate after you apply when federal consumer rules cover the loan. For an investor, that mainly means a loan to buy a duplex where you’ll live in one unit. A loan to buy a rental you won’t live in, or a triplex or fourplex even if you’ll live in one unit, counts as a business loan, so the law doesn’t require one; ask for a written term sheet instead (the financing lesson explains which loans are covered)'],
    doneWhen: 'You have a lender’s letter (you know what it checked and what’s still a condition) and a written quote you’ve compared with at least one other, or, paying cash, a proof of funds dated within the last 30 days.',
    action: 'What to ask a lender', href: '#/pros/lender',
  },
  {
    id: 'agree', phase: 3, path: AGENT, title: 'Sign a clear agreement with your agent',
    text: 'Know exactly what your agent will do and how they’re paid before they write an offer for you.',
    outcome: 'A signed buyer agreement you understand: what the agent does, how and how much they’re paid, and how long it lasts.',
    steps: ['Ask for the buyer agreement before you tour or make an offer.', 'Read what it says about pay, who pays it, and how to end it.', 'Ask about anything you don’t understand before you sign.'],
    say: { to: 'Your agent', script: '“Before I sign, could you walk me through what you’ll do for me, how you’re paid and by whom, how long this lasts, and how either of us can end it?”' },
    docs: ['Buyer agreement (sometimes called a buyer representation or buyer broker agreement)'],
    doneWhen: 'You’ve signed an agreement and can explain its pay terms in your own words.',
    action: 'Your team: agent', href: '#/pros/agent',
  },
  {
    id: 'a-funds', phase: 3, path: [...AUCTION, ...LIEN], title: 'Have the funds the sale requires',
    text: 'Auctions and lien sales want cash or certified funds, often a deposit to register and the rest within a short deadline.',
    outcome: 'Money in the form and amount your sale requires, available by the deadline.',
    steps: ['Read the official bidder rules for the deposit, form of payment and deadline.', 'Ask your bank how long a cashier’s check or wire takes, and what it costs.', 'Keep a cushion for costs after the sale: at an auction, recording, back taxes or liens that stay, insurance and repairs; with a lien certificate, the later years’ taxes you may pay to protect it.'],
    say: { to: 'Your bank', script: '“I may need a cashier’s check or a wire for [$amount] on [date] for a county sale. How long does each take, what does it cost, and what’s your daily limit?”' },
    doneWhen: 'You can show the funds in the required form by the sale’s deadline.',
    action: 'Read your sale guide', href: '#/playbooks',
  },
  {
    id: 'paper', phase: 3, path: PROPERTY, title: 'Practice checking real properties without buying',
    text: 'Run the numbers on real properties in your buy box, with sources for every number, before you’re in a hurry.',
    outcome: 'At least three real properties analyzed, with one you’d pass on and why.',
    steps: ['Find three real properties that fit your buy box in Find deals (official sale lists, or listings from your agent if you buy through one), then run each in Analyze.', 'For each, write the rent or value and where it came from, every cost, and a bad-case version.', 'Write one reason you’d pass on at least one of them.'],
    doneWhen: 'Three analyses are saved in Analyze with sources, and one has a written reason to pass.',
    action: 'Open Analyze', href: '#/analyze',
    also: { label: 'Find properties (Find deals)', href: '#/find-deals' },
  },
  {
    id: 'c-paper', phase: 3, path: LIEN, title: 'Research real parcels on paper',
    text: 'Pick parcels from your county’s published lien list and research them as if you were going to buy them. You’re judging the lien’s risk, not a property’s rent.',
    outcome: 'Three parcels researched, with one you’d skip and why.',
    steps: [
      'Choose three parcels from the official list for your county’s next lien sale.',
      'For each, write: the parcel number, what’s on the land and its assessed value (from the assessor), the lien amount, and how that sale picks its buyers (its rules say).',
      'Note anything that makes payoff or enforcement harder: other liens, a parcel too small or odd to use, or a property in bankruptcy.',
      'Run each one in the lien calculator, and write one reason you’d skip at least one of them.',
    ],
    doneWhen: 'Three parcels are researched with sources, run in the lien calculator, and one has a written reason to skip.',
    action: 'Open the lien calculator', href: '#/analyze?plan=lien',
    also: { label: 'Your county’s lien list (Find deals)', href: '#/find-deals' },
  },

  // 4. Find and check a deal: through an agent
  {
    id: 'find', phase: 4, path: AGENT, title: 'Find a property and screen it',
    evidence: 'sale',
    text: 'Find a real listing that fits your buy box, then decide quickly whether it deserves more work.',
    outcome: 'One property that passes your buy box, and a list of facts you still need.',
    steps: ['Search listings, bank-owned homes or short sales in your area.', 'Compare it to your buy box. If it fails, move on.', 'Write what you still need: real rents or sales nearby, condition, HOA rules, insurance and taxes.', 'Enter it in Analyze to get its checklist.'],
    stop: 'If it fails your buy box, that’s the moment to pause rather than bend the box to fit the property. Whether to go on is your call, based on your situation and risk tolerance.',
    doneWhen: 'It passes your buy box, and you have your list of missing facts.',
    action: 'Find deals', href: '#/find-deals',
  },
  {
    id: 'evidence', phase: 4, path: AGENT, title: 'Check the rent and the value',
    evidence: 'income',
    text: 'Base your numbers on what similar homes actually rented and sold for, not on the listing.',
    outcome: 'A rent and a value, each backed by comparables you chose and can explain.',
    steps: ['Ask your agent for homes that leased and sold nearby in the last 6 months.', 'Keep the ones that match on size, age and condition. Leave out asking prices.', 'Write your rent and value with the comparables you used.'],
    say: { to: 'Your agent', script: '“Could you send me homes within a mile that leased and sold in the last 6 months, similar in size, age and condition to this one? Closed sales and signed leases, please, not asking prices.”' },
    doneWhen: 'Your rent and value are written with the comparables behind them.',
    action: 'Lesson: analyzing a deal', href: '#/learn/analyze',
  },
  {
    id: 'quotes', phase: 4, path: AGENT, title: 'Get the property’s real costs',
    evidence: 'insurance',
    text: 'Price the costs that sink deals: insurance, property taxes after you buy, HOA dues and rules, and repairs.',
    outcome: 'An insurance quote, the tax after you buy, the HOA’s dues and rental rules, and a loan quote for this property.',
    steps: ['Ask an insurance agent for a quote for how you’ll use it (a rental needs a landlord policy).', 'Ask the county what the property tax will be after you buy.', 'Get the HOA’s dues and rules on renting.', 'Run the numbers in Analyze with these real costs.'],
    say: { to: 'Insurance agent', script: '“I’m buying [address] as [a rental I won’t live in / a duplex, triplex or fourplex where I’ll live in one unit]. Could you quote a policy for that use? What’s not covered, what’s the deductible, and are there limits if it’s empty for a while?”' },
    docs: ['Insurance quote', 'HOA rules and dues (the full resale documents come after you’re under contract)'],
    stop: 'If it can’t be insured at a price that works, or the HOA bans your plan, many buyers walk away. Weigh it against your situation and risk tolerance.',
    doneWhen: 'Your Analyze numbers use a real insurance quote, the tax after purchase and the HOA dues.',
    action: 'Analyze a deal', href: '#/analyze',
  },

  // 4. Find and check a deal: at an auction
  {
    id: 'a-find', phase: 4, path: AUCTION, title: 'Find a sale and a property on the official list',
    evidence: 'sale',
    text: 'Work only from the official seller’s list: the county, the trustee, the sheriff or the IRS.',
    outcome: 'The official notice for one property: sale date, place or website, opening bid, deposit and payment rules.',
    steps: ['Get the list from the official seller: Find deals links the county offices and says where trustee-sale notices are recorded or published.', 'Save the notice for the property, with the date you saved it.', 'Write down the sale’s rules: registration, deposit, form of payment and deadline.'],
    say: { to: 'The county treasurer, trustee or sheriff', script: '“I’m thinking about bidding at your [date] sale. Where can I find the bidder rules, the property list and any updates? What deposit and form of payment do you need, and when is the balance due?”' },
    docs: ['The official notice of sale', 'The bidder rules or terms of sale'],
    doneWhen: 'You have the official notice and the written sale rules for one property.',
    action: 'Find official sales', href: '#/find-deals',
  },
  {
    id: 'a-research', phase: 4, path: AUCTION, title: 'Research title and condition before the sale',
    evidence: 'title',
    text: 'At most auctions you can’t go inside and can’t back out after you win, so the research happens now.',
    outcome: 'What you’d own, which liens could stay with it, whether it looks occupied, and its access and zoning.',
    steps: ['Order a title search, or pay a title company to review the records.', 'List the liens that could survive this kind of sale (your sale guide explains which).', 'Look from the street and on the county map: condition, access, and whether it looks lived in. Don’t contact the owner or anyone living there.', 'Check zoning and code violations with the city or county.'],
    say: { to: 'Title company', script: '“I’m considering bidding on [parcel number] at a [kind of sale] on [date]. Could you search the records and tell me which liens would likely survive that sale, and whether you’d insure the title afterward?”' },
    docs: ['Title search or report', 'County map, tax record and any code-violation records'],
    stop: 'If liens that stay with the property make the numbers fail, or a title company wouldn’t insure it, that’s a strong reason to pass. Your situation and risk tolerance decide it.',
    doneWhen: 'You have a title search and a written list of what stays with the property.',
    action: 'Read how the sale works', href: '#/playbooks',
  },
  {
    id: 'a-value', phase: 4, path: AUCTION, title: 'Value it from the outside',
    evidence: 'condition',
    text: 'Estimate value and repairs without seeing inside, and add a cushion for what you can’t see.',
    outcome: 'A value from sold comparables and a repair budget with a cushion for surprises.',
    steps: ['Find recent sales of similar homes in similar condition.', 'Estimate repairs from the outside, then add a cushion for the inside.', 'Ask whether an exterior-only appraisal is possible.'],
    say: { to: 'Appraiser or agent', script: '“I can’t get inside [address]. Could you estimate its value from recent sales and an exterior view? What would you assume about the inside?”' },
    doneWhen: 'You have a value with its comparables and a repair budget with a cushion.',
    action: 'About appraisers', href: '#/pros/appraiser',
  },
  {
    id: 'a-insure', phase: 4, path: AUCTION, title: 'Line up insurance before you bid',
    evidence: 'insurance',
    text: 'Some insurers won’t cover homes they can’t inspect. Find out now, and find out when the risk becomes yours under this sale.',
    outcome: 'An insurer willing to cover it, and the moment the risk becomes yours under this sale.',
    steps: ['Ask an insurance agent about covering a home bought at auction, sight unseen.', 'Ask the trustee, sheriff or county when the property becomes your risk under their sale.'],
    say: { to: 'Insurance agent', script: '“I may buy [address] at a [kind of sale] on [date] without seeing inside. Could you cover it from the day it becomes mine, vacant? What would you need from me?”' },
    stop: 'If no one will insure it, think hard before bidding: an uninsured loss is all yours.',
    doneWhen: 'You know who would insure it and from when.',
    action: 'Your team: insurance agent', href: '#/pros/insurance',
  },

  // 4. Find and check a deal: lien certificates
  {
    id: 'c-sale', phase: 4, path: LIEN, title: 'Learn your county’s lien sale',
    evidence: 'sale',
    text: 'Each county runs its own sale with its own dates, vendor and rules.',
    outcome: 'The sale date, how to register, how buyers are chosen, how you pay, and the deadlines.',
    steps: ['Read the sale guide for your state’s lien sale.', 'Read the county treasurer’s own rules page.', 'Find out how and when the county takes registration: some take it ahead of the sale, some only in person on sale day. Register ahead if yours does.'],
    say: { to: 'County treasurer', script: '“I’d like to buy at your lien sale. Where are the sale rules and the list? How do I register, what fees apply, and when and how is payment due?”' },
    docs: ['The sale’s buyer registration form', 'A W-9 if the county asks for one (for reporting interest you earn)'],
    doneWhen: 'You know the sale date, how and when to register (and you’re registered, if your county takes it ahead of the sale), and the sale rules are saved.',
    action: 'Your county’s lien sale page', href: '#/find-deals',
    also: { label: 'Read the lien guides', href: '#/playbooks' },
  },
  {
    id: 'c-research', phase: 4, path: LIEN, title: 'Research every parcel',
    evidence: 'title',
    text: 'Owners usually pay off the lien,* but go after only parcels you’d actually want to own if one isn’t.',
    outcome: 'A short list of parcels you’d be willing to own, with notes on each.',
    steps: ['Check each parcel on the county map: access, size, zoning and use.', 'Leave out slivers, drainage strips and land with no access.', 'Check for other liens and special assessments.'],
    stop: 'If you wouldn’t want to own the parcel, think hard before you buy the lien: if no one pays, you may end up with it.',
    doneWhen: 'Your list has only parcels you checked and would be willing to own.',
    action: 'Lien guides', href: '#/playbooks',
  },
  {
    id: 'c-budget', phase: 4, path: LIEN, title: 'Budget for the whole holding period',
    evidence: 'exit',
    text: 'Plan for more than the purchase: later years’ taxes you may pay, fees, and what it costs if a lien is never paid. In Arizona, that’s an attorney for a foreclosure case. In Nevada, if a lien is never paid, getting the property means serving formal notice on the owner, then asking the Treasurer for a deed.',
    outcome: 'A budget for the purchase, later taxes, fees, and a possible attorney.',
    steps: ['Total what you’ll pay at the sale, with fees.', 'Estimate later years’ taxes you may choose to pay.', 'Arizona: get an attorney’s rough cost for a foreclosure case, in case you need one. In Nevada, budget for the formal notice to the owner (an attorney or process server) and the delinquent taxes and assessments you must pay before the Treasurer issues a deed.'],
    doneWhen: 'Your budget covers the purchase, later taxes, fees and a possible attorney.',
    action: 'Lien calculator', href: '#/analyze?plan=lien',
  },

  // 5. Buy it: through an agent
  {
    id: 'offer', phase: 5, path: AGENT, title: 'Make your offer',
    guides: ['contract'], evidence: 'terms',
    text: 'Discuss an offer at or below your planned maximum with your agent. Ask which contract conditions (contingencies) could let you cancel and recover your deposit, and what notices and deadlines apply. A refund is not automatic.',
    outcome: 'An accepted contract, and every deadline in it on your calendar.',
    steps: ['Set your walk-away price from your analysis before you write the offer.', 'Ask your agent to include inspection, appraisal and loan contingencies, with deadlines you can meet.', 'Ask your agent or attorney to confirm that the required signatures and acceptance steps are complete, and when the contract becomes binding under its terms and local law.', 'Confirm the effective date and what starts each deadline, then record the dates on your calendar.'],
    say: { to: 'Your agent', script: '“I’d like to offer [$price], with inspection, appraisal and loan contingencies. What deadlines are realistic for each, and what happens to my deposit if I cancel inside them?”' },
    docs: ['Purchase contract', 'Pre-approval letter or proof of funds'],
    stop: 'Decide before you offer whether you’d go above your maximum or give up a contingency to win, and what that would put at risk (your deposit, a repair bill, a low appraisal). Your situation, finances and risk tolerance decide it; talk it through with your agent or attorney.',
    doneWhen: 'You have the completed contract, your agent or attorney has confirmed its effective date and deadline start points, and the dates are on your calendar.',
    action: 'Making an offer and closing', href: '#/learn/negotiate',
  },
  {
    id: 'deposit', phase: 5, path: AGENT, title: 'Send your purchase deposit safely (earnest money)',
    evidence: 'terms',
    text: 'Wiring fraud is common in real estate. Confirm instructions by phone before you send anything.',
    outcome: 'Your deposit received by escrow, confirmed in writing.',
    steps: ['Get the escrow company’s phone number from your agent or the company’s website, not from an email.', 'Call to confirm the instructions before you wire.', 'Get a receipt.'],
    say: { to: 'Escrow officer (by phone)', script: '“I received wiring instructions for my earnest money on [address]. Could you confirm the bank, account and amount with me now, before I send it?”' },
    docs: ['Earnest money receipt'],
    doneWhen: 'Escrow has confirmed it received your deposit.',
    action: 'Your team: title and escrow', href: '#/pros/title',
  },
  {
    id: 'inspect', phase: 5, path: AGENT, title: 'Inspect, then decide before the deadline',
    guides: ['repair-bid', 'disclosure'], evidence: 'condition',
    text: 'Hire a qualified inspector (check the license or certificate your state requires), get the report, and settle what it found before your inspection period ends.',
    outcome: 'The inspection report, repair bids for the big items, and your written answer to the seller before the deadline.',
    steps: ['Book the inspection right away. Add specialists the inspector suggests (a sewer camera, a roofer, an electrician).', 'Sort the findings: fix now, budget for later.', 'Get written bids for the big items.', 'Before the deadline, ask for a lower price or repairs, go ahead, or cancel, in writing.'],
    say: { to: 'Your agent', script: '“The inspection found [items], with bids totaling [$]. I’d like to ask for [a price reduction of $ / repairs by a licensed contractor with permits] before my inspection deadline on [date].”' },
    docs: ['Inspection report', 'Repair bids', 'Your written request, and the seller’s answer'],
    stop: 'If the repairs don’t fit your cash and the seller won’t adjust, your contract may let you cancel before the deadline. Whether to depends on your situation and risk tolerance; ask your agent.',
    doneWhen: 'You have the report and you’ve answered the seller in writing before the deadline.',
    action: 'Your team: inspector', href: '#/pros/inspector',
  },
  {
    id: 'appraise', phase: 5, path: AGENT, title: 'Check the lender’s property valuation (appraisal)',
    guides: ['appraisal'], evidence: 'terms',
    text: 'The lender orders an appraisal. If it comes in low, you can ask for a lower price, bring more cash, or cancel within your appraisal contingency.',
    outcome: 'The appraisal, and your decision before the appraisal deadline if it’s low.',
    steps: ['Ask your lender when the appraisal will be done.', 'If it’s low, work out the new down payment (the loan is based on the lower of price and appraisal).', 'Decide before the deadline: ask for a lower price, pay the difference, or cancel.'],
    say: { to: 'Your agent', script: '“The appraisal came in at [$], below our [$] price. I’d like to ask the seller to reduce the price to the appraised value before my appraisal deadline on [date].”' },
    docs: ['Appraisal report (your lender gives you a copy)'],
    doneWhen: 'The appraisal is in, and any gap is settled in writing before the deadline.',
    skip: 'You’re paying cash and chose not to get an appraisal.',
    action: 'Your team: appraiser', href: '#/pros/appraiser',
  },
  {
    id: 'title', phase: 5, path: AGENT, title: 'Review the title and HOA documents',
    guides: ['title', 'hoa-resale'], evidence: 'title',
    text: 'The title commitment lists what must be cleared before closing and what the title policy won’t cover. HOA documents have the rules and finances.',
    outcome: 'Every requirement in the title commitment has a plan to clear it, and the HOA rules fit your plan.',
    steps: ['Read the title commitment’s requirements (to clear before closing) and exceptions (not covered).', 'Ask the title officer how each unusual item will be cleared.', 'Read the HOA rules, budget and any special assessments within your review period.'],
    say: { to: 'Title officer', script: '“In the commitment for [address], how will requirement [#] be cleared before closing? Will I get a recorded release? Which exceptions should I understand before I close?”' },
    docs: ['Title commitment', 'HOA resale documents (rules, budget, reserves, dues statement)'],
    stop: 'If a lien can’t be cleared, or the HOA rules block your plan, your contract may let you cancel within its review period. Ask your agent or attorney before the deadline.',
    doneWhen: 'Each title requirement has a plan, and you’ve read the HOA documents within the review period.',
    action: 'Your team: title and escrow', href: '#/pros/title',
  },
  {
    id: 'loan-approval', phase: 5, path: AGENT, title: 'Confirm final financing and closing funds',
    text: 'Pre-approval is not a final loan approval. Send the information your lender needs for its final review (underwriting), while the property checks continue.',
    outcome: 'Written final approval, conditions resolved and verified funds available for closing.',
    steps: ['Ask your lender for its remaining conditions, rate-lock expiration and approval deadline.', 'Submit requested documents promptly and check the property meets the loan requirements.', 'Confirm final approval and the exact funds you must bring. Paying cash: confirm those funds are available by the closing deadline.'],
    docs: ['Final lender approval and condition list, or verified proof of closing funds'],
    doneWhen: 'Your lender confirms final approval and satisfied conditions, or your closing funds are verified for a cash purchase.',
    evidence: 'terms', action: 'Questions for your lender', href: '#/pros/lender',
  },
  {
    id: 'bind-insurance', phase: 5, path: AGENT, title: 'Activate the right insurance at closing',
    text: 'A quote is not active coverage. Confirm the policy covers the planned rental, vacancy or renovation use.',
    outcome: 'Written confirmation of coverage, exclusions, deductible and effective date.',
    steps: ['Confirm the property, named insured, use and coverage with the insurer.', 'Arrange the effective date with your insurer and closing team so there is no ownership coverage gap.', 'Give the lender any required proof before closing.'],
    doneWhen: 'Coverage is confirmed in writing with the effective date coordinated with closing.',
    say: { to: 'Insurance agent', script: '“I’m closing on [address] on [date] and will use it as a [rental / renovation / vacant property]. Can you confirm in writing that the policy covers that use, the deductible, the exclusions and the effective date?”' },
    evidence: 'insurance', action: 'Questions for your insurer', href: '#/pros/insurance',
  },
  {
    id: 'walkthrough', phase: 5, path: AGENT, title: 'Do a final walkthrough before closing',
    text: 'With your agent, check the condition, agreed repairs, included items and the agreed possession arrangements before you sign.',
    outcome: 'A walkthrough record and any unresolved issue raised with your closing team.',
    steps: ['Arrange the walkthrough before signing.', 'Check agreed repairs, included appliances or other items, and whether condition or occupancy changed.', 'Raise problems with your agent and closing team before signing; resolve them in writing. Do not enter without permission.'],
    stop: 'Pause with your agent or attorney if an unresolved change could alter the purchase.',
    doneWhen: 'The walkthrough is complete and any issue affecting closing has been resolved with your team.',
    evidence: 'condition', action: 'Work with your agent', href: '#/pros/agent',
  },
  {
    id: 'close', phase: 5, path: AGENT, title: 'Close',
    guides: ['settlement', 'note', 'deed'], evidence: 'terms',
    text: 'Check the final numbers, confirm wiring by phone, have insurance start at closing, and keep every document.',
    outcome: 'The deed recorded in your name, insurance in force, and a copy of every document.',
    steps: ['Confirm final loan approval, satisfied conditions, insurance activation and the completed walkthrough.', 'Compare the closing statement with your contract and loan quote, line by line, including your deposit credit.', 'Confirm the wiring instructions by phone with a number you trust.', 'Sign, and get a copy of the recorded deed.'],
    say: { to: 'Escrow officer', script: '“Could you walk me through the closing statement? I want to confirm my earnest money credit, every fee, and the exact amount I wire. I’ll call you at your office number to confirm the wiring details.”' },
    docs: ['Closing Disclosure or closing statement', 'Proof of insurance', 'Recorded deed', 'Title insurance policy'],
    doneWhen: 'The deed is recorded in your name, insurance is in force, and you have copies of everything.',
    action: 'Your team: title and escrow', href: '#/pros/title',
  },

  // 5. Buy it: at an auction
  {
    id: 'a-max', phase: 5, path: AUCTION, title: 'Set your maximum bid',
    evidence: 'exit',
    text: 'Work out the most you’ll bid with every cost counted, and write it down before the sale.',
    outcome: 'A written maximum bid (your walk-away price), with every cost behind it.',
    steps: ['Use Analyze a deal (Fix and flip) with your value, repairs, liens that stay, holding costs and selling costs.', 'Write the number down, and take it to the sale.'],
    doneWhen: 'Your maximum is written down and your funds meet the sale’s payment rules.',
    action: 'Set your maximum bid', href: '#/analyze?plan=flip',
  },
  {
    id: 'a-bid', phase: 5, path: AUCTION, title: 'Register and bid',
    evidence: 'sale',
    text: 'Register by the deadline, bid only up to your maximum, and stop.',
    outcome: 'A bid at or under your maximum, or a decision to walk away.',
    steps: ['Register and pay any deposit by the deadline.', 'Check for postponements or cancellations on the day.', 'Bid up to your maximum. If it goes higher, stop.'],
    docs: ['Bidder registration form', 'Deposit receipt', 'A W-9 if the seller asks'],
    stop: 'Set your maximum before the sale, from your own numbers, and decide ahead of time what you’ll do if bidding passes it. Your situation, finances and risk tolerance decide where that line is. Losing an auction usually costs only your research and any non-refundable fees; overpaying can cost much more.',
    doneWhen: 'You bid within your maximum, or walked away.',
    action: 'Read your sale’s bidding rules', href: '#/playbooks',
  },
  {
    id: 'a-pay', phase: 5, path: AUCTION, title: 'Pay, and get the right paperwork',
    evidence: 'sale',
    text: 'Pay the balance by the deadline and get the document this sale gives you. Some sales aren’t final right away, and some give the former owner time to redeem.',
    outcome: 'Payment made on time, and the deed or certificate this sale gives, recorded where it should be.',
    steps: ['Pay the balance in the required form by the deadline.', 'Get the receipt and the document the sale gives (a deed, or a certificate of sale).', 'Check your sale guide for any waiting or redemption period before the sale is final.', 'Make sure the deed is recorded.'],
    say: { to: 'Trustee, sheriff or county', script: '“I’m the winning bidder on [parcel]. When will I receive the deed or certificate, will you record it or should I, and is there any period before the sale is final?”' },
    docs: ['Payment receipt', 'Deed or certificate of sale', 'Recorded copy'],
    doneWhen: 'You’ve paid on time and have the recorded deed (or know when you’ll get it).',
    action: 'Read your sale guide', href: '#/playbooks',
  },
  {
    id: 'a-possess', phase: 5, path: AUCTION, title: 'Insure it and get possession lawfully',
    evidence: 'occupancy',
    text: 'Insure it from the moment it’s your risk. If anyone lives there, possession goes through the legal process, never changing locks or removing belongings yourself.',
    outcome: 'Insurance in force and lawful possession.',
    steps: ['Start insurance from the moment the risk is yours.', 'If it’s occupied, hire an attorney for the lawful process in your state. Don’t contact or pressure the occupants yourself.', 'Consider title insurance before you spend money on repairs.'],
    say: { to: 'Attorney', script: '“I bought [address] at a [kind of sale] on [date], and it appears occupied. What is the lawful process to get possession here, how long does it take, and what will it cost?”' },
    stop: 'Never change locks, cut utilities or remove belongings to force someone out.',
    doneWhen: 'Insurance is in force, and you have lawful possession.',
    action: 'How possession works', href: '#/pros/eviction',
  },

  // 5. Buy it: lien certificates
  {
    id: 'c-bid', phase: 5, path: LIEN, title: 'Get your certificates and pay',
    evidence: 'sale',
    text: 'Go after only parcels on your list, and pay in full by the county’s deadline.',
    outcome: 'Your certificates paid for and listed with the county.',
    steps: ['In Arizona, bid on your researched parcels only.', 'In Nevada, sign up only for parcels on your list: buyers are picked by a drawing or a show of hands, so be ready to pay for any you’re picked for.', 'Pay in full, in the form the county requires, by its deadline.', 'Save each certificate and receipt.'],
    docs: ['Your lien certificate (as the sale names it), or the official record of it', 'Payment receipts'],
    doneWhen: 'Each certificate is paid for and saved.',
    action: 'Lien guides', href: '#/playbooks',
  },
  {
    id: 'c-hold', phase: 5, path: LIEN, title: 'Track payoffs, interest and later taxes',
    evidence: 'exit',
    text: 'Keep a simple record of each certificate: what you paid, the interest rate, and what you’ve been paid back.',
    outcome: 'A record of every certificate, matched to the county’s payments to you.',
    steps: ['Record each certificate: parcel, amount, interest rate and date.', 'Match each payoff the county sends you to your record.', 'Decide each year whether to pay later years’ taxes on the parcels you still hold.'],
    doneWhen: 'Every certificate is recorded, and every payoff matches.',
    action: 'Lien calculator', href: '#/analyze?plan=lien',
  },
  {
    id: 'c-decide', phase: 5, path: LIEN, title: 'Decide what to do with unpaid liens',
    evidence: 'exit',
    text: 'If a lien is still unpaid when the law allows, decide with an attorney whether to act. Notices go through your attorney or a process server, never through contacting the owner yourself. Arizona: after 3 years, and before the lien expires at 10, the holder can sue to foreclose, and the court can order a sale instead of a deed. In Nevada, there’s no foreclosure lawsuit: after the redemption period ends (2 years if there was a home or other significant improvement, as the city or county decides; otherwise 120 days), the owner must be formally served with notice; 60 days later, if still unpaid, the holder can pay the delinquent taxes and ask the Treasurer for a deed. The certificate expires 3 years after the redemption period ends.',
    outcome: 'A decision, made with an attorney, for each lien still unpaid at the earliest date the law allows.',
    steps: ['Note the earliest date you may act and the last date before the lien expires.', 'Talk with an attorney about cost and timing. In Arizona, also ask whether a court-ordered sale could pay you instead of giving you the deed.', 'Decide: start the process, or keep holding.'],
    say: { to: 'Attorney', script: '“I hold the certificate on [parcel], bought [date], still unpaid. What are my options and deadlines in [state], what would it cost to get a deed, and what could stop it?”' },
    stop: 'Never contact the owner yourself about the lien or the property.',
    doneWhen: 'Each unpaid lien has a written decision and a calendar date.',
    action: 'Your team: attorney', href: '#/pros/attorney',
  },

  // 6. Own it
  {
    id: 'first-week', phase: 6, path: OWNERS, title: 'Your first week',
    text: 'Make the property safe, secure and insured, and set up clean records from day one.',
    outcome: 'Locks changed (once you lawfully have possession of a vacant property), utilities in your name, condition photos, insurance confirmed, and a separate bank account.',
    steps: ['If the property is vacant and you lawfully have possession: change or rekey the locks.', 'If a tenant stays on: don’t change their locks or touch their utilities. Get the lease and deposit records from the seller or escrow, tell the tenant in writing who you are and where to pay rent, and follow your state’s rules for entry.', 'Move the utilities you’re responsible for into your name, without any gap in service.', 'Take dated photos and video of every room.', 'Confirm your insurance is in force for how you’re using it.', 'Give the HOA, if any, your mailing address and contact details.', 'Open a separate bank account for the property.'],
    doneWhen: 'Each item that applies to your property (vacant or with a tenant) is done.',
    action: 'Lesson: after you close', href: '#/learn/after-closing',
  },
  {
    id: 'a-before-remodel', phase: 6, path: AUCTION, title: 'Before you remodel: check your rights',
    evidence: 'sale',
    text: 'Insure the property right away, and secure and maintain it as far as you lawfully can (if someone still lives there, ask your attorney what you may do), fixing what it needs to stay safe. Remodeling before any redemption period has ended, before you have lawful possession, or before a title company will insure the title (or your attorney says what’s safe) puts that money at risk.',
    outcome: 'The redemption end date on your calendar, lawful possession, and a written answer from your title company or attorney before you remodel.',
    steps: ['Write down the date any redemption period (or challenge or recovery-suit window) ends, counted the way your sale guide says. In Texas, a tax sale’s period is counted from the day the deed is filed for record.', 'Secure, insure and maintain the property, and make repairs needed for safety. Keep every receipt: some redemption rules repay certain costs.', 'Confirm you have lawful possession. If anyone lives there, follow your attorney’s process.', 'Ask your title company when it will insure the title, and your attorney what you may do before then.'],
    say: { to: 'Title company or attorney', script: '“I bought [address] at a [kind of sale] on [date]. When does the redemption period end, which of my costs would a redemption repay, and when would you insure the title so I can start remodeling?”' },
    stop: 'Remodeling or reselling before the redemption period ends and you have lawful possession puts that money at risk: a redemption undoes your purchase. Ask your attorney before you start.* After a Texas HOA sale, subdivision or condominium, you can’t sell to anyone but the owner until it ends.',
    doneWhen: 'The redemption end date is on your calendar (or your sale has none), you have lawful possession, and your title company or attorney has said remodeling can start.',
    action: 'Read your sale guide', href: '#/playbooks',
  },
  {
    id: 'repairs', phase: 6, path: OWNERS, title: 'Repairs, the right way',
    guides: ['repair-bid'], evidence: 'condition',
    text: 'Fix safety items first, with qualified contractors and permits where required. Bought at an auction? Finish “Before you remodel” first.',
    outcome: 'Written bids, permits where needed, and the work done and checked.',
    steps: ['Get at least three written bids for the same scope.', 'Check each contractor’s license where your state requires one, and their insurance. Texas has no state license for general contractors: check trade licenses (electrician, plumber, air conditioning) and your city’s registration.', 'Pull permits where required, and pay as work is done, not all up front.', 'Keep receipts and lien releases.'],
    say: { to: 'Contractor', script: '“Could you bid this scope in writing: [the work, room by room]? Please include permits, timeline and a payment schedule tied to finished work. Which licenses do you and your trades hold, and can you send proof of insurance?”' },
    docs: ['Written bids', 'Contract with a payment schedule', 'Permits and final inspections', 'Lien releases or receipts'],
    doneWhen: 'The work is done, permitted where required, and paid against receipts.',
    action: 'Your team: contractor', href: '#/pros/contractor',
  },
  {
    id: 'rent', phase: 6, path: OWNERS, title: 'Rent it lawfully (if renting)',
    guides: ['lease', 'adverse-action'], evidence: 'occupancy',
    text: 'Screen every applicant with the same written criteria, give the required disclosures, and use a lease that follows your state’s law.',
    outcome: 'Written screening criteria, a lawful lease, the required disclosures, and a tenant moved in.',
    steps: ['Write your screening criteria and apply them the same way to everyone.', 'If a report leads you to deny someone, or to ask for a cosigner, a bigger deposit or higher rent, give the adverse action notice.', 'For homes built before 1978, give the lead pamphlet and disclosure.', 'Use a lease that follows your state’s law, and follow its deposit and entry rules.'],
    docs: ['Rental application', 'Screening criteria', 'Adverse action notice (when required)', 'Lead disclosure and pamphlet (homes built before 1978)', 'Lease', 'Move-in condition checklist with photos'],
    doneWhen: 'A tenant has signed a lawful lease, with the required disclosures on file.',
    skip: 'You won’t rent it: you’re selling it after repairs, or living in it.',
    action: 'Lesson: after you close', href: '#/learn/after-closing',
  },
  {
    id: 'operate', phase: 6, path: OWNERS, title: 'Track income, costs and money set aside',
    evidence: 'income',
    text: 'Track every dollar in and out each month, and set money aside for vacancies, repairs and big replacements.',
    outcome: 'Monthly records that match your bank account, and a reserve that meets your plan.',
    steps: ['Record rent and every cost each month.', 'Move a set amount into your reserve each month, even when nothing breaks.', 'Keep receipts for your tax advisor.'],
    say: { to: 'Tax advisor', script: '“I own a rental at [address] since [date]. What records do you need from me each year, and is there anything I should set up now?”' },
    doneWhen: 'Three months are reconciled with your bank statements; every reserve deposit and withdrawal is recorded; and the reserve meets your plan, or you’ve written down how and when you’ll rebuild it after a repair or a vacancy.',
    action: 'Your team: tax advisor', href: '#/pros/cpa',
  },
  {
    id: 'review', phase: 6, path: OWNERS, title: 'Review, then decide what’s next',
    text: 'Compare what happened with your plan. Then decide whether to keep, refinance or sell, with your tax advisor and lender, and update your buy box.',
    outcome: 'A written review: plan versus actual, what you’d change, and an updated buy box.',
    steps: ['After 6 to 12 months, compare actual income and costs with your plan.', 'Talk with your tax advisor and lender before any refinance or sale.', 'Update your buy box and walk-away rules.'],
    doneWhen: 'Your review is written and your buy box is updated.',
    action: 'Update your buy box', href: '#/toolkit/buy-box',
  },
  {
    id: 'exit-refi', phase: 7, path: OWNERS, title: 'Refinance to take your cash back out (if holding)',
    text: 'If you bought with cash or a short-term loan, a refinance can return part of your money. It depends on the appraisal, the rent and the lender’s waiting period.',
    outcome: 'A refinance closed, or a written reason to wait: the appraised value, the new payment, the cash you got back and what stays in the property.',
    steps: [
      'Ask two or three lenders their waiting period before a cash-out refinance, and whether the “delayed financing” exception fits a cash purchase.',
      'Before you apply, run the numbers at a conservative value: check whether the new payment still leaves positive cash flow and your reserves. If it doesn’t, see “When to pause” below.',
      'Gather the lease, rent history, repair receipts and your closing statement. Compare the lenders’ written quotes the same day: a refinance of a rental you don’t live in is usually a business loan, so expect a term sheet rather than a Loan Estimate.',
    ],
    say: { to: 'Lender', script: '“I own a rental at [address], bought on [date] for [price], rented at [rent]. What’s your waiting period for a cash-out refinance, what loan-to-value can you do, and what will you need from me?”' },
    stop: 'If the appraisal comes in low or the new payment would turn the cash flow negative, compare waiting with refinancing anyway: what cushion you’d have left, and what a vacancy or repair would do. Your situation and risk tolerance decide it.',
    doneWhen: 'The refinance has closed, or you’ve written down why you’re waiting and when you’ll check again.',
    skip: 'A flip you’re selling, or a rental you’ll keep with its current loan.',
    action: 'Refinancing after a cash or hard-money buy', href: '#/learn/financing',
  },
  {
    id: 'exit-sell', phase: 7, path: OWNERS, title: 'Check selling costs and taxes before you sell',
    text: 'For a flip, this is the payday; for a rental, it’s a choice. Know the selling costs and the tax before you list, so the net matches your plan.',
    outcome: 'A net-sheet before listing (price, commission, title and escrow, transfer tax, loan payoff, estimated tax) and a closed sale.',
    steps: [
      'Get a broker’s opinion of value from comparable sales and ask the title company for a seller’s net sheet.',
      'Ask your tax advisor what you’ll owe: a flip is usually ordinary income; a rental held over a year gets capital gains rates, with depreciation taxed at up to 25%.',
      'In California, escrow may hold back 3⅓% of the price for state income tax.',
      'Decide the listing price and your lowest acceptable offer before the first showing.',
    ],
    say: { to: 'Tax advisor', script: '“I’m selling [address], bought [date] for [price], with [improvements] and [depreciation] taken. What will I owe, and is there anything I should do before I list?”' },
    doneWhen: 'The sale has closed, and the closing statement and tax estimate are in your records.',
    skip: 'A rental you’re keeping, or one you’re trading in a 1031 exchange.',
    action: 'Taxes from purchase to sale', href: '#/learn/taxes',
  },
  {
    id: 'exit-1031', phase: 7, path: OWNERS, title: 'Consider a 1031 exchange (investment or business property, not flips)',
    text: 'Selling a rental to buy a bigger one? A 1031 exchange puts off the tax, but only if it’s set up before the sale closes and you meet the deadlines. You have 45 days after the sale to identify the replacement in writing, and 180 days to close on it, or until your tax return for the year of the sale is due, including extensions, if that’s sooner.',
    outcome: 'A qualified intermediary in place before closing, the replacement identified in writing within 45 days, and the purchase closed within 180 days (file a tax extension if your return would be due sooner).',
    steps: [
      'Before you accept an offer, choose a qualified intermediary and sign the exchange agreement.',
      'Start looking for the replacement before you sell: 45 days goes fast.',
      'To put off all of the tax, the replacement generally has to cost at least as much as what you sold, all the cash has to be reinvested, and any debt paid off has to be replaced with new debt or added cash; anything less is taxed (called boot).* Whether that’s worth it depends on your situation; ask your tax advisor.',
    ],
    say: { to: 'Qualified intermediary', script: '“I’m selling a rental at [address], closing around [date]. I want a 1031 exchange. What do you need from me, how is my money held, and are you bonded and insured?”' },
    stop: 'If no replacement works on its own numbers, compare paying the tax now with buying a weaker property to defer it. A tax advisor can show both; what fits depends on your situation.',
    doneWhen: 'The replacement has closed within 180 days, and Form 8824 is on your list for tax time.',
    skip: 'A flip (it can’t use a 1031), or a rental you’re keeping or selling outright.',
    action: 'Trading up: the 1031 exchange', href: '#/learn/taxes',
  },
  {
    id: 'c-own', phase: 6, path: LIEN, title: 'If you end up owning the property',
    text: 'Owners usually pay off the lien.* If you ever get the deed, you’re an owner: switch to the auction route’s “Own it” steps.',
    outcome: 'A plan for ownership, or a clean record of liens paid off.',
    steps: ['If a lien ends with you getting the deed, get title insurance before spending money on the property.', 'Then follow the “Own it” steps on the auction route.'],
    doneWhen: 'Every lien is paid off and recorded, or you’ve switched to the owner steps.',
    action: 'Lien guides', href: '#/playbooks',
  },
];

/** The steps for one way of buying. */
/** The roadmap for a route, without the steps that don't exist in your state (`notIn`). */
/** A shared step worded for one route (same id, so progress carries): a lien's price is the amount owed, so its walk-away
 * rules are limits, not a walk-away price. */
const ROUTE_WORDING: Record<string, Partial<Record<RoadmapPath, Partial<RoadmapStep>>>> = {
  walk: {
    certificate: {
      text: 'Decide in advance what makes you skip a parcel or stop buying. A certificate’s price is the amount owed, so your limits are what you’ll tie up, how long you’ll wait, and which parcels you won’t take.',
      outcome: 'Your skip-and-stop rules, written next to your lien limits.',
      steps: ['Read the walk-away lesson.', 'Write the most you’ll tie up in one certificate, the longest you’ll wait to be paid, and three kinds of parcel you won’t take at any price.'],
      doneWhen: 'Your skip-and-stop rules are written down.',
    },
  },
};

export const roadmapFor = (path: RoadmapPath, state: StateCode | null = getMyState()) => ROADMAP.filter((s) => (!s.path || s.path.includes(path)) && !(state && s.notIn?.includes(state))).map((s) => (ROUTE_WORDING[s.id]?.[path] ? { ...s, ...ROUTE_WORDING[s.id]![path] } : s))
  // After an auction there's no seller or escrow to hand over the lease: ask the tenant for it (never the former owner).
  .map((s) => (s.id === 'first-week' && path === 'auction' ? { ...s, steps: s.steps.map((x) => x.replace('Get the lease and deposit records from the seller or escrow,', 'Ask the tenant for a copy of their lease and any deposit receipt, ask your attorney what carries over to you,')) } : s))
  // Nevada: what a buyer tells a tenant who stays, by kind of purchase (NRS 118A.349 after a voluntary sale; NRS 40.255 and
  // the federal Protecting Tenants at Foreclosure Act after a foreclosure).
  .map((s) => (s.id === 'first-week' && state === 'NV' ? { ...s, steps: s.steps.map((x) => x.replace('tell the tenant in writing who you are and where to pay rent, and follow your state’s rules for entry.', `tell the tenant in writing who you are and where to pay rent, and follow Nevada’s rules for entry. ${path === 'auction' ? 'After a trustee’s sale or judicial foreclosure of a home with up to 4 units, your note can be Nevada’s notice of the change of ownership if it also says the lease continues through the notice period and that not paying rent or breaking the lease can lead to eviction. A month-to-month tenant keeps the lease’s rights for at least 60 days after getting it (NRS 40.255(2)-(4)). Federal law gives bona fide (genuine) tenants at least 90 days’ notice and generally lets a lease run to its end unless you’ll live there, so plan on that.* After an HOA, sheriff’s, IRS or tax sale, ask an attorney what notice applies.*' : 'After a voluntary sale (a listed sale, and likely a bank-owned or short sale*), Nevada requires a notice to each tenant within 30 days. Your note can be that notice if it also says the lease continues unless you and the tenant agree to change or end it, the deposit you hold, and that not paying rent or breaking the lease can lead to eviction (NRS 118A.349).'}`)) } : s))
  // Holding a Nevada SID certificate: later taxes are repaid only after written notice to the treasurer (NRS 271.595(1)).
  .map((s) => (s.id === 'c-hold' && state === 'NV' ? { ...s, steps: s.steps.map((x) => x.replace('Decide each year whether to pay later years’ taxes on the parcels you still hold.', 'Decide each year whether to pay later taxes or assessments on the parcels you still hold. If you pay them, give the Treasurer (the city or county that sold the certificate) written notice of what you paid and keep its receipt: without that notice, the owner can redeem without repaying them (NRS 271.595(1)).')) } : s))
  // Before you remodel: Texas's own sentences only in Texas; Nevada's redemption periods and windows by kind of sale.
  .map((s) => (s.id !== 'a-before-remodel' || state === 'TX' ? s : state === 'NV' ? { ...s,
    text: 'Insure the property right away, and secure and maintain it as far as you lawfully can (if someone still lives there, ask your attorney what you may do), fixing what it needs to stay safe. If it’s a vacant home you bought at a foreclosure sale, Nevada requires you to keep up the outside (yard, standing water, trespassers) or face fines after a city or county notice (NRS 40.464); ask your attorney whether this applies to your kind of sale.* Before you remodel, three things: your sale’s waiting time is over (an HOA, sheriff or IRS sale: its redemption period; a trustee or tax sale: your title company or attorney’s answer on its challenge or recovery-suit window), you have lawful possession, and a title company will insure the title.',
    outcome: 'The end of any redemption period or window on your calendar, lawful possession, and a written answer from your title company or attorney before you remodel.',
    steps: s.steps.map((x) => x.replace(/ In Texas, a tax sale’s period is counted from the day the deed is filed for record\./, '').replace('counted the way your sale guide says', 'as your Nevada sale guide says: 60 days after an HOA sale, 1 year after a sheriff’s sale, 180 days after an IRS sale; after a trustee’s sale, the challenge window; after a tax sale, the 2-year recovery-suit window; and if the sale wiped out a federal tax lien, the United States can redeem for 120 days, or the state period if longer (26 U.S.C. 7425(d))')),
    say: { to: 'Title company or attorney', script: '“I bought [address] at a [kind of sale] on [date]. When does any redemption period or challenge window end, which of my costs would a redemption repay, and when would you insure the title so I can start remodeling?”' },
    stop: 'Remodeling or reselling before any redemption period ends (a redemption undoes your purchase), before your title company or attorney answers on the challenge or recovery-suit window, or before you have lawful possession puts that money at risk. Your situation and risk tolerance decide when to start; ask your attorney.*',
    doneWhen: 'The end of any redemption period or window is on your calendar, you have lawful possession, and your title company or attorney has said remodeling can start.',
  } : { ...s, steps: s.steps.map((x) => x.replace(/ In Texas, a tax sale’s period is counted from the day the deed is filed for record\./, '')), stop: s.stop?.replace(/ After a Texas HOA sale[^.]*\./, '') }))
  // California's escrow withholding line only for California (or before a state is chosen, when each line names its state).
  .map((s) => (s.id === 'exit-sell' && state && state !== 'CA' ? { ...s, steps: s.steps.filter((x) => !/^In California\b/.test(x)) } : s))
  // Arizona's lien practice is its own tax lien drill (the practice runs follow Nevada).
  .map((s) => (s.id === 'c-practice' && state === 'AZ' ? { ...s, action: 'Open the Arizona tax lien drill', href: '#/practice/drills/tax-lien-az', steps: s.steps.filter((x) => !/^In Nevada\b/.test(x)) } : s.id === 'c-practice' && state === 'NV' ? { ...s, steps: s.steps.filter((x) => !/^In Arizona\b/.test(x)) } : s));

/** The roadmap for buying through an agent (the default). */
export const FIRST_DEAL: RoadmapStep[] = roadmapFor('listing');

/** Where a step stands. "Done" is kept in the done list; the others here. */
export type StepStatus = 'doing' | 'waiting' | 'stopped' | 'na';
export const STEP_STATUS_LABEL: Record<StepStatus | 'done' | 'todo', string> = {
  todo: 'Not started',
  doing: 'Working on it',
  waiting: 'Waiting on someone',
  stopped: 'Stopped: I walked away',
  na: 'Doesn’t apply to me',
  done: 'Done',
};
