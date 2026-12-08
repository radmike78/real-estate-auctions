import DrillDown, { type DrillSection } from './DrillDown';
import LegalDraftNotice from './LegalDraftNotice';
import PageHero from './PageHero';
import { IconBadge, IconClock, IconDatabase, IconFile, IconHelp, IconHome, IconLayers, IconLock, IconShield, IconStop } from './Icons';
import { PRIVACY_EFFECTIVE, SITE_INFO } from '../lib/siteInfo';
import { fmtDate } from '../lib/status';

// Written to match what the code actually does (server/db.ts, server/app.ts, server/metrics.ts,
// server/accounts.ts, src/lib/track.ts, src/lib/books.ts, the page security policy in vite.config.ts, the
// browser-storage keys and the map). Update it whenever those change.
// Nevada NRS 603A.340 items: categories of information and of third parties (collect, share),
// review/changes (choices), how changes are announced (changes), cross-site tracking (tracking),
// effective date (hero). NRS 603A.345: designated request address (choices).

const S = SITE_INFO;
const mail = (addr: string) => (/^\[/.test(addr) ? <strong>{addr}</strong> : <a href={`mailto:${addr}`}>{addr}</a>);

export const SECTIONS: DrillSection[] = [
  {
    key: 'summary',
    title: 'The short version',
    icon: <IconShield />,
    tone: 'go',
    summary: 'Accounts are optional, and we never sell your information',
    content: () => (
      <ul>
        <li>You can use the whole site without an account or sign-up.</li>
        <li>Guest work stays in your browser. If you choose an account, supported property work, deal numbers and learning progress are sent to us when you save.</li>
        <li>We collect personal information only when you choose to contact a professional, sign up for email alerts, create an optional learner account, or apply to advertise.</li>
        <li>We don't sell personal information, we don't show ad-network ads, and we set no tracking cookies. We set a cookie only when you sign in.</li>
        <li>Our own server counts visits, page views and clicks on advertiser profiles, as daily totals. It doesn't follow you across other websites or build a profile of you. “Information we collect” explains how.</li>
        <li>Two outside services can see that your browser loaded a page: Cloudflare, our network provider, which may count page views for us without cookies; and Amazon, which serves the book covers wherever we recommend books. Book links are Amazon Associates links, and we earn from qualifying purchases. “Cookies, tracking and other websites” has the details.</li>
      </ul>
    ),
  },
  {
    key: 'collect',
    title: 'Information we collect',
    icon: <IconDatabase />,
    summary: 'Only what you type into a form, plus anonymous visit counts',
    content: () => (
      <>
        <h3>When you contact a professional</h3>
        <p>Your name, email address, phone number (optional), what you're interested in, and your message. You tick a box before anything is sent.</p>
        <h3>When you sign up for email alerts</h3>
        <p>
          Your email address, what you asked to hear about (general updates, the properties you track and the searches you save), and when
          you signed up and confirmed. Nothing is sent until you confirm the address from the link we email you. There's no account or password:
          every email has a link to change or stop your alerts.
        </p>
        <h3>When you apply to advertise</h3>
        <p>
          Your name, company, license or registration number, service areas, services, languages, headline, business phone, email, website and
          short bio. We also keep the result of your license check, your email confirmation, your listing status, and your billing status (paid-through
          date and the customer and subscription IDs from our payment processor). We never see or store card numbers.
        </p>
        <p>
          If you add a profile photo, we keep a resized copy with its hidden data (such as location) removed. We never keep the original file.
          It appears on your profile only after we approve it, and you can remove it at any time.
        </p>
        <h3>Optional learner accounts</h3><p>When account saving is available and you choose it, we store your verified email, optional first name, and supported property work and learning progress. Profile and work data are encrypted in the database. Our email provider receives your email and one-time sign-in message. We do not accept learner uploads or imports, and account saves exclude notes, contacts, written practice answers, personal cash worksheets, credit information and banking details. Account work stays separate from guest work; signed-in work is held in memory during the visit and cleared from the page on sign-out. You can download your work and delete your account on the account page.</p>
        <h3>When you visit</h3>
        <ul>
          <li>
            <strong>Advertiser statistics.</strong> When a professional's listing or profile is viewed or their contact buttons are clicked, we
            add one to a daily count for that professional. To count unique visitors, we briefly keep a one-way code made from your network address
            and a random value that changes every day. The code can't be turned back into your address, is never linked across days, and is deleted
            after 2 days. We don't store your IP address with these counts.
          </li>
          <li>
            <strong>Site statistics.</strong> The same way, we count daily visits, which sections of the site are viewed (for example "property
            pages" or "calculator", never the address you looked at or what you searched for), and how often tools are used or official sources
            are opened. These are anonymous daily totals. We use them to improve the site and to give listed professionals totals for their own listing.
          </li>
          <li>
            <strong>Cloudflare Web Analytics.</strong> Our network provider, Cloudflare, may also count page views for us with a small script
            on each page. It reports totals such as which pages were viewed, the site a visit came from, and the kind of browser and country.
            Cloudflare says this service uses no cookies, saves nothing in your browser, and doesn't follow visitors across websites.
          </li>
          <li>
            <strong>Security.</strong> To block abuse, our server keeps network addresses in memory for a short time to limit how many requests
            each one can make. Our server software doesn't write visitor logs. If someone tries to sign in to an administrator account, we keep the network address used, to protect against break-ins. Local development can write test messages to a private log. The public server refuses to send messages when its email provider is not configured, and learner accounts require a real provider. Our hosting provider and our network provider (Cloudflare) may keep standard network logs for security.
          </li>
        </ul>
        <h3>Public records about properties</h3>
        <p>
          Property information comes from government sources such as the County Treasurer, Recorder and Assessor, not from you. For homes that
          aren't for sale yet (pre-foreclosures), we don't show owner names or contact details.
        </p>
      </>
    ),
  },
  {
    key: 'use',
    title: 'How we use it',
    icon: <IconLayers />,
    summary: 'To deliver your message, run advertiser listings, and keep the site secure',
    content: () => (
      <ul>
        <li>To send your message to the one professional you chose, and to send you a receipt.</li>
        <li>To review, verify and publish advertiser listings, bill advertisers, and send them sign-in links, account notices and monthly reports.</li>
        <li>To show advertisers how their listing is doing, as totals only. They never see who viewed them.</li>
        <li>To see which parts of the site are used, as anonymous daily totals.</li>
        <li>To send learner sign-in links and store supported work when an account holder chooses to save.</li>
        <li>To protect the site, prevent fraud and spam, and meet legal obligations.</li>
      </ul>
    ),
  },
  {
    key: 'share',
    title: 'Who we share it with',
    icon: <IconBadge />,
    summary: 'The professional you contact, and the services that run the site. Never sold',
    content: () => (
      <>
        <ul>
          <li><strong>The professional you contact</strong>: your name, email, phone and message, and only to that one professional.</li>
          <li><strong>We never sell your alerts email address or share it with advertisers.</strong> Only our email delivery provider handles it, to send the email you asked for.</li>
          <li>
            <strong>Service providers</strong> that run the site for us: web hosting; our network and security provider (Cloudflare), which
            carries traffic to the site, may count page views for us (Cloudflare Web Analytics) and may hold an encrypted off-site copy of our database; email delivery (Resend or Postmark); and our
            payment processor (Stripe) for advertisers. Stripe receives the advertiser's name and email to set up billing. Providers may use the information only to provide
            their service to us.
          </li>
          <li><strong>The public</strong>: an approved advertiser's profile (business contact details, license number, services, bio and approved photo) is shown on the site.</li>
          <li><strong>Legal and safety</strong>: when the law requires it, or to protect people or the site from fraud or harm.</li>
          <li><strong>A business transfer</strong>: if the site is sold or merged, the new owner would be bound by this policy.</li>
        </ul>
        <p>
          <strong>We don't sell personal information</strong>, and we don't share the information you give us with advertising networks or data
          brokers. Amazon receives nothing you typed on our site: where we recommend books, it sees only what any website sees when your
          browser loads an image or follows a link (see “Cookies, tracking and other websites”).
        </p>
      </>
    ),
  },
  {
    key: 'tracking',
    title: 'Cookies, tracking and other websites',
    icon: <IconLock />,
    summary: 'Cookies only when you sign in. Amazon serves the book covers where we recommend books',
    content: () => (
      <>
        <h3>Cookies</h3>
        <p>We set a cookie only when you sign in. Each one keeps you signed in and can't be read by page scripts. Visitors who don't sign in get no cookies from us.</p>
        <ul>
          <li><strong>Advertisers and administrators</strong> (<code>fsf_pro</code>, <code>fsf_admin</code>): expires within 8 hours.</li>
          <li>
            <strong>Optional learner accounts</strong> (<code>deedowl_account</code>): lasts up to 30 days, and ends after 7 days without
            activity or when you sign out. While you wait for the sign-in email, a second cookie (<code>deedowl_verify</code>) lasts up to 15
            minutes, so the link works only in the browser that asked for it.
          </li>
        </ul>
        <h3>Information saved in your browser</h3>
        <p>
          To make the tools work without an account, some things are saved only in your own browser: your saved deals and notes, your bid
          calculator numbers, due-diligence and checklist ticks, your pre-foreclosure watchlist, whether you've seen the welcome notice, and the
          version of the professionals directory you last saw (so an older, altered copy can be detected). Guest work is not sent to us; supported work is sent only when you choose an account save. Clearing your
          browser data deletes them.
        </p>
        <h3>Tracking across websites</h3>
        <p>
          We don't show ad-network ads, and the visit counts described above are made by our own server, as daily totals. Cloudflare Web
          Analytics, where we use it, counts page views on this site only; Cloudflare says it uses no cookies and doesn't follow visitors
          across websites.
        </p>
        <p>
          One exception: where we recommend books (the <strong>Recommended reading</strong> page, and “Recommended books for this lesson”
          inside a lesson), your browser loads the book covers straight from Amazon's servers, including Amazon's Associates image server.
          There, Amazon receives your network address and our site's address (not which page you were on), and may read or set its own cookies,
          as it does on other websites that show Amazon content. That could let Amazon connect the visit with your activity elsewhere. Nothing
          else on the site loads from Amazon, and no other third party can collect information about your activity over time and across
          websites through our site.
        </p>
        <h3>Other services you may reach from our pages</h3>
        <ul>
          <li>The property map loads map images from OpenStreetMap's servers, which receive your network address and the map area you view.</li>
          <li>
            When you look up an attorney or a bank on the license lookup, our server sends the name or number you typed to the State Bar of
            Nevada or the FDIC and shows you their answer. They see our server's request, not your network address. We keep the results in
            memory for up to 6 hours so repeat searches don't ask again, and don't save them.
          </li>
          <li>
            Book links go to Amazon and are Amazon Associates links: they carry our Associates ID, so Amazon
            knows the visit came from us, and we earn from qualifying purchases. What you do on Amazon is under Amazon's privacy notice.
          </li>
          <li>Advertisers who pay online do so on Stripe's checkout pages, under Stripe's privacy policy.</li>
          <li>Links to other websites (county, state and federal sites, Google Maps and Street View, a professional's own site) take you to sites with their own privacy policies.</li>
        </ul>
      </>
    ),
  },
  {
    key: 'retention',
    title: 'How long we keep it',
    icon: <IconClock />,
    summary: 'Messages about 13 months; visitor codes 2 days; sign-ins 8 hours (learner accounts up to 30 days)',
    content: () => (
      <ul>
        <li><strong>Messages to professionals</strong>: deleted from our system after about 13 months. The professional keeps their own copy.</li>
        <li><strong>Email alerts</strong>: kept until you unsubscribe, which deletes your address and everything you signed up for. Sign-ups that are never confirmed are deleted after 2 days.</li>
        <li><strong>Daily visitor codes</strong>: 2 days. <strong>Daily counts</strong> (no personal information): kept for advertiser reports.</li>
        <li><strong>Learner accounts and saved work</strong>: kept until you delete your account. Unused email sign-in links expire after 15 minutes and are removed by housekeeping. Deleting the account revokes its sessions and deletes its active saved work; backup copies expire under the configured backup policy.</li>
        <li><strong>Sign-in sessions</strong>: for advertisers and administrators, end after 1 hour without activity, and 8 hours at most. For learner accounts, end after 7 days without activity, and 30 days at most.</li>
        <li>
          <strong>Advertiser applications and records</strong> (including applications that weren't approved): kept for legal, tax, accounting and
          fraud-prevention purposes, such as spotting repeat applications, until you ask us to delete them where the law allows.
        </li>
        <li><strong>Backups</strong>: daily backups keep deleted information until they expire (7 daily copies by default). If an off-site backup service is used, its configured retention period also applies.</li>
      </ul>
    ),
  },
  {
    key: 'choices',
    title: 'Your choices and requests',
    icon: <IconHelp />,
    summary: 'See, correct or delete your information, and opt out of sale',
    content: () => (
      <>
        <p>Email {mail(S.privacyEmail)} to:</p>
        <ul>
          <li>see the personal information we have about you;</li>
          <li>correct it (advertisers can also ask us to update their profile at any time);</li>
          <li>delete it, unless we must keep it by law (for example, billing records);</li>
          <li>
            <strong>opt out of the sale of your information.</strong> We don't sell personal information, but Nevada residents may still send
            this request, and we'll honor it for any future information too (NRS 603A.345).
          </li>
        </ul>
        <p>
          We'll confirm who you are using the email address or other details you gave us, and reply within 60 days (at most 30 days more if
          we need longer, and we'll tell you if so). This email address is our designated request address under Nevada law.
        </p>
      </>
    ),
  },
  {
    key: 'security',
    title: 'Security',
    icon: <IconStop />,
    summary: 'Encrypted connections, hashed passwords, signed data, least access',
    content: () => (
      <p>
        We use encrypted connections, store only one-way codes of passwords and sign-in tokens, sign the listings and directory we publish so they
        can't be altered in transit, limit who can access personal information, and keep a record of administrator sign-ins and account actions. No system is perfectly secure. If a breach affects your
        information, we'll notify you as Nevada law requires (NRS 603A.220).
      </p>
    ),
  },
  {
    key: 'children-homeowners',
    title: 'Children and homeowners',
    icon: <IconHome />,
    summary: 'For adults only. Homeowners in foreclosure can find free help',
    content: () => (
      <>
        <p>
          The site is for adults. It isn't directed to children, and we don't knowingly collect information from anyone under 18. If you believe
          a child has sent us information, email {mail(S.privacyEmail)} and we'll delete it.
        </p>
        <p>
          If your home appears on the site because of a public record, we don't show owner names for homes that aren't for sale, and we tell every
          visitor not to contact homeowners in foreclosure. Our <a href="#/homeowner-help">homeowner help page</a> lists free, trustworthy help.
        </p>
      </>
    ),
  },
  {
    key: 'changes',
    title: 'Changes and contact',
    icon: <IconFile />,
    summary: `Effective ${fmtDate(PRIVACY_EFFECTIVE)}. How we announce changes and how to reach us`,
    content: () => (
      <>
        <p>
          When we change this policy, we update the effective date at the top. For a material change, we also post a notice on the site for at
          least 30 days before it takes effect and email active advertisers.
        </p>
        <p>
          {S.operatorName} runs {S.siteName}. Contact: {mail(S.privacyEmail)}.
        </p>
      </>
    ),
  },
];

export default function PrivacyPage({ section }: { section?: string }) {
  const open = section === 'all' || SECTIONS.some((x) => x.key === section);
  return (
    <main className="page">
      <PageHero
        compact={open}
        top={open ? <a href="#/privacy">← Privacy policy</a> : undefined}
        eyebrow={<span className="eyebrow">Effective {fmtDate(PRIVACY_EFFECTIVE)}</span>}
        title={open ? <a className="title-link" href="#/privacy">Privacy policy</a> : <>Privacy <span className="grad">policy</span></>}
        sub={open ? undefined : 'What we collect, why, who sees it, and your choices. Written in plain language.'}
      />
      <LegalDraftNotice />
      <DrillDown sections={SECTIONS} active={section} baseHref="#/privacy" label="Privacy policy" showAll />
    </main>
  );
}
