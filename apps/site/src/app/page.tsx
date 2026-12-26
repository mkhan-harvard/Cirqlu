import Link from 'next/link';

import {
  DEFAULT_BUYER_FEE_BPS,
  DEFAULT_BUYER_FEE_FIXED_CENTS,
  DEFAULT_PROMO_FEE_BPS,
  DEFAULT_PROTECTION_HOURS,
  PROMOTION_DAYS,
  formatBps,
  formatPrice,
} from '@cirqlu/shared';

import { StoreLinks } from '@/components/store-links';

const promises = [
  {
    title: 'Only students from your school',
    body: 'Everyone signs up with a campus email address, and only sees listings from their own campus.',
  },
  {
    title: 'Your money is held until you have it',
    body: 'Pay in the app. The seller is paid after you meet up and check the item or get the service.',
  },
  {
    title: 'Stuff and services',
    body: 'Furniture, textbooks, electronics and tickets, plus haircuts, tutoring, moving help and more.',
  },
];

const steps = [
  {
    title: 'Find it or list it',
    body: 'Browse what classmates are selling, or post your own listing with photos in a minute.',
  },
  {
    title: 'Chat and make an offer',
    body: 'Ask questions and agree on a price in the chat. For services, suggest up to three times.',
  },
  {
    title: 'Pay in the app',
    body: 'Your payment is held, not sent to the seller yet. Pick one of the meetup spots on campus.',
  },
  {
    title: 'Meet up and share your code',
    body: `When you have it, show the seller your 6-digit code. You then have ${DEFAULT_PROTECTION_HOURS} hours to report a problem before they're paid.`,
  },
];

const buyerFee = `${formatBps(DEFAULT_BUYER_FEE_BPS)} + ${formatPrice(DEFAULT_BUYER_FEE_FIXED_CENTS)}`;

export default function HomePage() {
  return (
    <>
      <section className="hero">
        <div className="container">
          <h1>The marketplace for your campus.</h1>
          <p className="lead">
            Buy, sell and book services with verified classmates, then meet up on campus.
          </p>
          <StoreLinks />
        </div>
      </section>

      <section className="container section" aria-labelledby="why">
        <h2 id="why" className="visually-hidden">
          Why Cirqlu
        </h2>
        <ul className="cards">
          {promises.map((item) => (
            <li key={item.title} className="card">
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="container section" aria-labelledby="how">
        <h2 id="how">How it works</h2>
        <ol className="steps">
          {steps.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
        <p>
          <Link href="/buyer-protection">How Buyer Protection works</Link>
        </p>
      </section>

      <section className="container section" aria-labelledby="cost">
        <h2 id="cost">What it costs</h2>
        <ul className="facts">
          <li>
            <strong>Listing and selling are free.</strong> Sellers get the full price, unless they
            promote the listing.
          </li>
          <li>
            <strong>Buyers pay a Buyer Protection fee</strong> of {buyerFee} per order, shown before
            they pay and refunded with any full refund.
          </li>
          <li>
            <strong>Promoting a listing costs nothing up front.</strong> It runs for{' '}
            {PROMOTION_DAYS} days, and the seller pays {formatBps(DEFAULT_PROMO_FEE_BPS)} of the
            price only if it sells while promoted.
          </li>
        </ul>
      </section>

      <section className="container section" aria-labelledby="safety">
        <h2 id="safety">Made for meeting up safely</h2>
        <ul className="facts">
          <li>Every account belongs to a student with an email address from your school.</li>
          <li>Meet at public spots on campus that the app suggests.</li>
          <li>The seller is only paid once you share your handoff code.</li>
          <li>Report or block anyone from the app. Our team reviews every report.</li>
          <li>
            Listings are screened for things that{' '}
            <Link href="/prohibited">aren&apos;t allowed</Link>.
          </li>
        </ul>
        <p>
          Read the <Link href="/guidelines">community guidelines</Link>.
        </p>
      </section>

      <section className="container section" aria-labelledby="school">
        <h2 id="school">Is Cirqlu at your school?</h2>
        <p>
          Cirqlu opens one campus at a time. Sign up with your school email address in the app: if
          your school isn&apos;t on Cirqlu yet, you can join the waitlist.
        </p>
      </section>
    </>
  );
}
