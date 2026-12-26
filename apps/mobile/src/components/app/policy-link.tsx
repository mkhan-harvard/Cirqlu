import type { PolicySlug } from '@cirqlu/shared';

import { Text, type TextProps } from '@/components/ui';
import { openPolicy } from '@/lib/legal';

/** A link to one of Cirqlu's policies on the website, set inside a sentence of <Text>. */
export function PolicyLink({
  slug,
  children,
  variant = 'small',
}: {
  slug: PolicySlug;
  children: string;
  variant?: TextProps['variant'];
}) {
  return (
    <Text
      variant={variant}
      color="primary"
      accessibilityRole="link"
      onPress={() => void openPolicy(slug)}
      style={{ textDecorationLine: 'underline' }}
      testID={`policy-link-${slug}`}
    >
      {children}
    </Text>
  );
}
