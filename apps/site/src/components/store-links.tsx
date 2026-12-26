import { siteConfig } from '@/lib/config';

/** Download links once the apps are listed; until then, a note that they're coming. */
export function StoreLinks() {
  const { appStoreUrl, playStoreUrl } = siteConfig;
  if (!appStoreUrl && !playStoreUrl) {
    return <p className="store-note">Coming soon to iPhone and Android.</p>;
  }
  return (
    <div className="store-links">
      {appStoreUrl ? (
        <a className="button" href={appStoreUrl}>
          Download on the App Store
        </a>
      ) : null}
      {playStoreUrl ? (
        <a className="button button-secondary" href={playStoreUrl}>
          Get it on Google Play
        </a>
      ) : null}
    </div>
  );
}
