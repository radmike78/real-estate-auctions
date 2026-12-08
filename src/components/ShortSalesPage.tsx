import Disclaimer from './Disclaimer';
import BuyerChecklistBox from './BuyerChecklistBox';
import { CHECKLISTS } from '../lib/buyerChecklists';
import DrillDown, { type DrillSection } from './DrillDown';
import PageHero from './PageHero';
import { IconCheckList, IconFlag, IconGavel, IconLayers, IconSteps, IconStop } from './Icons';
import SaleDocsPanel from './SaleDocsPanel';
import ByState, { hasLines } from './ByState';
import StatePicker from './StatePicker';
import { getMyState, nameYourState, useMyState } from '../lib/myState';
import { stateByCode } from '../lib/regions';
import { DEFICIENCY, DISCLOSURES, NOTES, OWNERS } from '../lib/states/shortSales';
import AdSpot from './AdSpot';

/** Sale documents for the visitor's state; Nevada until they pick one. */
/** State notes beyond the rules above, under their own heading. A chosen state with none shows nothing, not a filler line. */
function OtherNotes() {
  const [mine] = useMyState();
  if (mine && !hasLines(NOTES, mine)) return null;
  return (
    <>
      <h3 className="topic-head">Other things to know</h3>
      <ByState lines={NOTES} optional />
    </>
  );
}

function MySaleDocs() {
  const [mine] = useMyState();
  return <SaleDocsPanel guideKey="short" state={mine ?? 'NV'} />;
}

const STEPS: [string, string][] = [
  ['Get pre-approved or show proof of funds', 'The lender reviewing a short sale wants to know you can close. Send a pre-approval letter or bank statement in with your offer.'],
  ['Many buyers hire a buyer’s agent who has closed short sales', 'Short sales are listed on the MLS (the database agents use), marked “Short Sale” or “Subject to lender approval.” An experienced agent can find them, including new listings, and knows how each lender works.'],
  ['Make an offer “subject to lender approval”', 'The seller accepts first. Then the listing agent sends your offer, the seller’s hardship documents and a net sheet to the lender or lenders. Your earnest money is usually held in escrow.'],
  ['Wait for the lender’s decision', 'Approval often takes weeks to a few months, and longer when there is a second mortgage, mortgage insurance or an HOA balance. The lender may approve, reject or counter at a higher price.'],
  ['Get the approval letter, then finish due diligence', 'Read the approval terms: price, closing deadline, and who pays which costs. Complete your inspection and appraisal within your contract periods.'],
  ['Close through escrow', 'You receive a regular deed through escrow, usually with title insurance, just like a standard purchase. Approval letters have hard deadlines, so be ready to close on time.'],
];

const RISKS: [string, string][] = [
  ['It can take a long time', 'Many buyers wait months. Rates, your finances or your lease situation can change while you wait.'],
  ['The lender can say no, or ask for more', 'The seller’s acceptance isn’t final. The lender can reject the sale or counter above your offer.'],
  ['More than one lender may need to agree', 'A second mortgage or HOA lien holder can block or delay the sale, or demand payment to release its lien.'],
  ['Foreclosure can happen first', 'If the owner is in foreclosure, the trustee sale may go ahead before approval arrives. Ask whether a sale date has been postponed for the short sale.'],
  ['Usually sold as-is', 'Sellers rarely make repairs or give credits. Budget for repairs and get a full inspection.'],
  ['“Approved” prices aren’t always bargains', 'Lenders approve prices close to market value, based on their own appraisal or a broker’s price opinion.'],
  ['Watch for fraud', 'A side fee paid to a seller, agent or "negotiator" outside escrow doesn’t appear on the closing statement the lender approved, so the lender doesn’t know about it; it can void the approval or be mortgage fraud.* Be wary of anyone asking you to wire money.'],
  ['Occupied homes', 'Confirm the home will be vacant at closing, and whether any tenant has rights under a lease.'],
];

export const SECTIONS: DrillSection[] = [
  {
    key: 'compare',
    title: 'Short sale vs. auction vs. bank-owned',
    icon: <IconLayers />,
    summary: 'Who sells, how you buy, inspections, financing and title, side by side',
    content: () => (
      <div className="table-wrap">
        <table>
          <thead><tr><th /><th>Short sale</th><th>Foreclosure / tax auction</th><th>Bank-owned (REO)</th></tr></thead>
          <tbody>
            <tr><td>Who sells</td><td>The owner, with lender approval</td><td>Trustee, sheriff or County Treasurer</td><td>The lender</td></tr>
            <tr><td>How you buy</td><td>Offer through an agent</td><td>Bid at auction, often cash only</td><td>Offer through the lender’s broker or its auction</td></tr>
            <tr><td>Inspection</td><td>Usually allowed</td><td>Usually no interior access</td><td>Usually allowed</td></tr>
            <tr><td>Financing</td><td>Allowed</td><td>Rarely; certified funds due quickly</td><td>Allowed</td></tr>
            <tr><td>Title</td><td>Normal deed; liens released at closing</td><td>No warranty; some liens may survive</td><td>Usually a deed with limited promises from the lender</td></tr>
            <tr><td>Timeline</td><td>Weeks to months for approval</td><td>Fixed auction date</td><td>Similar to a normal sale</td></tr>
          </tbody>
        </table>
      </div>
    ),
  },
  {
    key: 'how-to-buy',
    title: 'How to buy a short sale',
    icon: <IconSteps />,
    summary: `${STEPS.length} steps, from pre-approval to closing`,
    content: () => (
      <ol className="steps-rich">
        {STEPS.map(([t, d]) => <li key={t}><strong>{t}</strong><span>{d}</span></li>)}
      </ol>
    ),
  },
  {
    key: 'checklist',
    title: "What you’ll need",
    icon: <IconCheckList />,
    summary: `${CHECKLISTS.short.items.length} items to tick off before you make an offer`,
    bare: true,
    content: () => (
      <>
        <BuyerChecklistBox list={CHECKLISTS.short} />
        <h3 className="section-title">Documents and what to say</h3>
        <MySaleDocs />
      </>
    ),
  },
  {
    key: 'risks',
    title: 'Risks to watch out for',
    icon: <IconFlag />,
    tone: 'wait',
    summary: `${RISKS.length} things that can go wrong, from long waits to fraud`,
    content: () => (
      <ul className="risk-list">
        {RISKS.map(([t, d]) => <li key={t}><strong>{t}.</strong> {d}</li>)}
      </ul>
    ),
  },
  {
    key: 'state-rules',
    title: 'Rules in your state',
    icon: <IconGavel />,
    summary: 'Whether the seller could still owe the lender, what the seller must disclose, and other state notes',
    content: () => (
      <>
        <h3 className="topic-head">Could the seller still owe the lender?</h3>
        <p>When the lender takes less than the full payoff, the unpaid rest is called a deficiency. Whether the lender can still collect it depends on the state.</p>
        <ByState lines={DEFICIENCY} missing="We don’t have verified rules on this for this state yet. Sellers should ask a local attorney." />
        <h3 className="topic-head">Disclosures and contracts</h3>
        <ByState lines={DISCLOSURES} missing="We don’t have verified disclosure rules for this state yet. Ask your agent." />
        <OtherNotes />
      </>
    ),
  },
  {
    key: 'owners',
    title: "Don’t contact homeowners",
    icon: <IconStop />,
    tone: 'stop',
    summary: 'Finding short sales through listings and agents, not by approaching owners',
    content: () => (
      <>
        <p>
          Don’t go looking for short sales by contacting homeowners who are behind on payments. If an owner decides to sell, a licensed
          agent usually lists the home on the MLS; ask your agent. To follow a property’s foreclosure status without contacting anyone,
          use the <a href="#/pre-foreclosures">pre-foreclosure tracker</a>: it says where the notices are filed.
        </p>
        <h3 className="topic-head">{nameYourState('The law in your state', getMyState())}</h3>
        <ByState lines={OWNERS} />
      </>
    ),
  },
];

export default function ShortSalesPage({ section }: { section?: string }) {
  const open = SECTIONS.some((x) => x.key === section);
  const [state] = useMyState();
  const stateName = state ? stateByCode(state)?.name : null;
  return (
    <main className="page prose">
      <PageHero
        compact={open}
        eyebrow={<span className="eyebrow">Voluntary sales · {stateName ?? 'NV, CA, AZ, UT, TX'}</span>}
        title={open ? <a className="title-link" href="#/short-sales">Short sales</a> : <>Short <span className="grad">sales</span></>}
        sub={
          open ? undefined : (
            <>
              A homeowner sells for less than they owe, and the lender agrees to take less than the full payoff. It’s a voluntary sale, not an
              auction: the owner lists with a licensed agent, and the lender must approve your offer.
            </>
          )
        }
      />
      {!open && (
        <div className="notice" role="note">
          <strong>How to find short sales:</strong> no government list exists. They’re listed on the MLS, the database agents use, marked
          “Short Sale.” Many buyers work with a licensed buyer’s agent who knows short sales. <a href="#/pros/agent">How to find a short-sale agent&nbsp;→</a>
        </div>
      )}

      {!open && <p className="page-starter">{stateName
        ? `How short sales work, how to buy one step by step, the risks, and the rules in ${stateName}.`
        : 'How short sales work, how to buy one step by step, the risks, and the rules in Nevada, California, Arizona, Utah and Texas. Pick your state to see only its rules.'}</p>}
      <StatePicker label="Where is the home?" />

      <DrillDown sections={SECTIONS.map((x) => ({ ...x, title: nameYourState(x.title, state) }))} active={section} baseHref="#/short-sales" label="Short sale guide" />

      <p className="muted small ss-general">General information only, not legal, tax or financial advice. If you’re the seller, ask a tax professional and an attorney whether you could still owe the lender afterward (a deficiency) and what the tax consequences are.</p>
      <Disclaimer kind="sales" compact />
      <AdSpot spot="shortsales" />
    </main>
  );
}
