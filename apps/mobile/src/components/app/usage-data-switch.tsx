import { useEffect, useState } from 'react';

import { SwitchRow } from '@/components/ui';
import { readSharingUsage, setSharingUsage } from '@/lib/analytics';

/** Lets a student stop sending usage analytics from this phone. */
export function UsageDataSwitch() {
  // null until the saved choice is read; analytics are on until someone turns them off.
  const [sharing, setSharing] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    void readSharingUsage().then((value) => {
      if (live) setSharing(value);
    });
    return () => {
      live = false;
    };
  }, []);

  const change = (next: boolean) => {
    setSharing(next);
    void setSharingUsage(next);
  };

  return (
    <SwitchRow
      label="Share usage data"
      hint="Shows us which features students use, so we know what to improve. Never your messages, emails or payment details."
      value={sharing ?? true}
      onValueChange={change}
      testID="usage-data-switch"
    />
  );
}
