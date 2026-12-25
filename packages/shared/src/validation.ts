import { z } from 'zod';

export const OTP_LENGTH = 6;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address.'));

export const otpSchema = z
  .string()
  .trim()
  .regex(new RegExp(`^\\d{${OTP_LENGTH}}$`), `Enter the ${OTP_LENGTH}-digit code from your email.`);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,20}$/, 'Use 3-20 letters, numbers, dots or underscores.');

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter your name.')
  .max(50, 'Keep it under 50 characters.');

export const gradYearSchema = z
  .number()
  .int()
  .min(1950, 'Enter a valid year.')
  .max(2100, 'Enter a valid year.');

export const onboardingSchema = z.object({
  displayName: displayNameSchema,
  username: usernameSchema,
  gradYear: gradYearSchema.optional(),
});

export type OnboardingInput = z.input<typeof onboardingSchema>;
export type OnboardingValues = z.output<typeof onboardingSchema>;

export const bioSchema = z.string().trim().max(280, 'Keep your bio under 280 characters.');

export const profileEditSchema = z.object({
  displayName: displayNameSchema,
  username: usernameSchema,
  bio: bioSchema,
  gradYear: gradYearSchema.optional(),
});

export type ProfileEditInput = z.input<typeof profileEditSchema>;
export type ProfileEditValues = z.output<typeof profileEditSchema>;

/** Domain part of an email address, lowercased, or null. Mirrors public.email_domain(). */
export function emailDomain(email: string): string | null {
  const match = /^[^@\s]+@([^@\s]+\.[^@\s]+)$/.exec(email.trim());
  return match?.[1] ? match[1].toLowerCase() : null;
}

/**
 * Suggests a username from an email address: "Jo.Smith-2@x.edu" -> "jo.smith2".
 * Returns "" when too little is left to make a valid username, so the student picks one.
 */
export function suggestUsername(email: string): string {
  const local = email.trim().split('@')[0] ?? '';
  const candidate = local
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 20);
  return usernameSchema.safeParse(candidate).success ? candidate : '';
}
