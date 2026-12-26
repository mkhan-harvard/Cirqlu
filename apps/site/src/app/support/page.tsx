import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import {
  DEFAULT_BUYER_FEE_BPS,
  DEFAULT_BUYER_FEE_FIXED_CENTS,
  DEFAULT_PROTECTION_HOURS,
  ITEM_HANDOFF_DAYS,
  MIN_CASH_OUT_CENTS,
  OTP_LENGTH,
  SERVICE_HANDOFF_HOURS,
  formatBps,
  formatPrice,
} from '@cirqlu/shared';

import { siteConfig } from '@/lib/config';

export const metadata: Metadata = {
  title: 'Support',
  description: 'Answers to common questions about Cirqlu, and how to reach us.',
  alternates: { canonical: '/support/' },
};

const questions: { q: string; a: ReactNode }[] = [
  {
    q: 'Who can join Cirqlu?',
    a: (
      <p>
        Students at schools where Cirqlu is open, aged 18 or older, who sign up with their school
        email address. If your school isn&apos;t on Cirqlu yet, the app lets you join the waitlist.
      </p>
    ),
  },
  {
    q: "I didn't get my sign-in code.",
    a: (
      <p>
        Check your spam or junk folder, and that you typed your school email correctly. Codes have{' '}
        {OTP_LENGTH} digits and work for 10 minutes. You can ask for a new one once a minute. Some
        school email systems hold messages from new senders for a few minutes.
      </p>
    ),
  },
  {
    q: 'How does Buyer Protection work?',
    a: (
      <p>
        You pay in the app and your money is held. When you meet the seller and you&apos;re happy,
        you show them your handoff code. You then have {DEFAULT_PROTECTION_HOURS} hours to report a
        problem before the seller is paid. If there&apos;s no handoff within {ITEM_HANDOFF_DAYS}{' '}
        days for an item ({SERVICE_HANDOFF_HOURS} hours after the booked time for a service), you
        get a full refund automatically. <Link href="/buyer-protection">Read the details</Link>.
      </p>
    ),
  },
  {
    q: 'What does it cost?',
    a: (
      <p>
        Listing and selling are free. Buyers pay a Buyer Protection fee, currently{' '}
        {formatBps(DEFAULT_BUYER_FEE_BPS)} of the price plus{' '}
        {formatPrice(DEFAULT_BUYER_FEE_FIXED_CENTS)}, shown before they pay. Sellers who promote a
        listing pay a fee only if it sells while promoted.
      </p>
    ),
  },
  {
    q: 'How do I get paid?',
    a: (
      <p>
        Set up payouts in the app (Me &gt; Earnings and payouts). Stripe, our payment processor,
        asks a few questions to verify you. Once a sale is released, the money shows in your
        earnings, and you tap Cash out to send it to your bank. The minimum is{' '}
        {formatPrice(MIN_CASH_OUT_CENTS)}.
      </p>
    ),
  },
  {
    q: 'Something went wrong with an order.',
    a: (
      <p>
        Open the order in the app. Before the handoff, either of you can cancel for a full refund.
        After the handoff, the buyer can report a problem until the protection window ends, and our
        team decides what happens to the money.
      </p>
    ),
  },
  {
    q: 'Someone is making me uncomfortable.',
    a: (
      <p>
        Block them from their profile or the chat menu, and report them. If you&apos;re in danger,
        call 911 or your campus police first. <Link href="/guidelines">Our guidelines</Link> have
        tips for meeting up safely.
      </p>
    ),
  },
  {
    q: 'How do I delete my account?',
    a: (
      <p>
        In the app, go to Me &gt; Delete account.{' '}
        <Link href="/delete-account">Here&apos;s what&apos;s deleted and what&apos;s kept</Link>,
        and how to ask us if you can&apos;t use the app.
      </p>
    ),
  },
];

export default function SupportPage() {
  return (
    <section className="container prose">
      <h1>Support</h1>
      <p className="lead">
        Email us at <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a> from
        your school email address, and we&apos;ll get back to you within two business days.
      </p>
      <div className="faq">
        {questions.map((item) => (
          <details key={item.q}>
            <summary>{item.q}</summary>
            {item.a}
          </details>
        ))}
      </div>
    </section>
  );
}
