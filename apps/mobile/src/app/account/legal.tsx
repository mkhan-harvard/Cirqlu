import * as Application from 'expo-application';
import Constants from 'expo-constants';

import { Card, ListRow, Screen, Text } from '@/components/ui';
import { LEGAL_PAGES, openPolicy } from '@/lib/legal';

/** The app's version and build, e.g. "1.0.0 (12)". Web builds have only the version. */
function appVersion(): string {
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '';
  const build = Application.nativeBuildVersion;
  return build ? `${version} (${build})` : version;
}

export default function LegalScreen() {
  const version = appVersion();
  return (
    <Screen edges={['bottom']}>
      <Card>
        {LEGAL_PAGES.map((page) => (
          <ListRow
            key={page.slug}
            icon="document"
            label={page.label}
            onPress={() => void openPolicy(page.slug)}
            testID={`policy-row-${page.slug}`}
          />
        ))}
      </Card>
      <Text variant="caption" color="textSecondary">
        Cirqlu isn't affiliated with, endorsed by or sponsored by any college or university.
      </Text>
      {version ? (
        <Text variant="caption" color="textSecondary">
          Version {version}
        </Text>
      ) : null}
    </Screen>
  );
}
