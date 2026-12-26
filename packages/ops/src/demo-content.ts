/**
 * What App Store and Google Play reviewers find on the review campus: a few classmates
 * selling things and offering services, so the app isn't empty when they look around.
 * Nobody can sign up there, so no real student ever sees this.
 */

export type DemoSeller = {
  /** Added to the review mailbox's address as +key, e.g. appreview+jamie@example.com. */
  key: string;
  displayName: string;
  username: string;
  bio: string;
  gradYear: number;
  shop?: { name: string; slug: string; about: string };
  listings: DemoListing[];
};

export type DemoListing = {
  kind: 'item' | 'service';
  categorySlug: string;
  title: string;
  description: string;
  priceCents: number;
  priceUnit: 'each' | 'session' | 'hour';
  condition?: 'new' | 'like_new' | 'good' | 'fair' | 'poor';
  negotiable: boolean;
  durationMinutes?: number;
  locationNote?: string;
};

export const REVIEW_CAMPUS = {
  slug: 'app-review',
  name: 'Cirqlu Demo',
  // A domain that can never have mailboxes (RFC 2606), so it matches no one's email. Review
  // accounts are on the sign-up allowlist instead.
  emailDomain: 'app-review.invalid',
  timezone: 'America/New_York',
} as const;

export const DEMO_MEETUP_SPOTS = [
  { name: 'Student Center lobby', description: 'Staffed front desk, open late.', sortOrder: 1 },
  { name: 'Main library entrance', description: 'Well lit, with security cameras.', sortOrder: 2 },
] as const;

export const DEMO_SELLERS: DemoSeller[] = [
  {
    key: 'jamie',
    displayName: 'Jamie Park',
    username: 'demo.jamie',
    bio: 'Moving off campus at the end of term, so my dorm stuff has to go.',
    gradYear: 2027,
    listings: [
      {
        kind: 'item',
        categorySlug: 'dorm-kitchen',
        title: 'Mini fridge, 3.2 cu ft',
        description: 'Works perfectly and has a small freezer. Defrosted and cleaned.',
        priceCents: 6000,
        priceUnit: 'each',
        condition: 'like_new',
        negotiable: true,
        locationNote: 'North Hall',
      },
      {
        kind: 'item',
        categorySlug: 'furniture',
        title: 'Five-shelf bookcase',
        description: 'Sturdy, white, about 6 feet tall. Easy to take apart for moving.',
        priceCents: 3500,
        priceUnit: 'each',
        condition: 'good',
        negotiable: true,
      },
      {
        kind: 'item',
        categorySlug: 'textbooks',
        title: 'Intro to Economics textbook',
        description: 'Latest edition. A little highlighting in the first two chapters.',
        priceCents: 4000,
        priceUnit: 'each',
        condition: 'good',
        negotiable: false,
      },
    ],
  },
  {
    key: 'marcus',
    displayName: 'Marcus Lee',
    username: 'demo.marcus',
    bio: 'Cutting hair on weekends. Message me to book a time.',
    gradYear: 2026,
    shop: {
      name: 'Fresh Cuts by Marcus',
      slug: 'fresh-cuts',
      about: 'Fades, tapers and lineups. Weekends in the Student Center.',
    },
    listings: [
      {
        kind: 'service',
        categorySlug: 'hair-beauty',
        title: 'Haircut: fade, taper or lineup',
        description: 'Clippers and scissors. Bring a reference photo if you have one.',
        priceCents: 2000,
        priceUnit: 'session',
        negotiable: false,
        durationMinutes: 45,
        locationNote: 'Student Center, lower level',
      },
    ],
  },
  {
    key: 'priya',
    displayName: 'Priya Shah',
    username: 'demo.priya',
    bio: 'Computer science major and course assistant for Intro to Programming.',
    gradYear: 2027,
    listings: [
      {
        kind: 'service',
        categorySlug: 'tutoring',
        title: 'Intro to programming tutoring (Python)',
        description: 'Concepts, debugging and exam prep. I explain; you write the code.',
        priceCents: 2500,
        priceUnit: 'hour',
        negotiable: true,
        durationMinutes: 60,
        locationNote: 'Library study rooms',
      },
      {
        kind: 'item',
        categorySlug: 'electronics',
        title: 'Graphing calculator',
        description: 'Works great, new batteries. Comes with the cover.',
        priceCents: 5500,
        priceUnit: 'each',
        condition: 'good',
        negotiable: true,
      },
    ],
  },
];
