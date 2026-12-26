import { useState } from 'react';

import { Button, ErrorState, LoadingState, RadioRow, Sheet, Text } from '@/components/ui';
import { useMeetupSpots } from '@/features/orders/queries';
import { friendlyError } from '@/lib/errors';

/** Picks one of the campus's public meetup spots. */
export function MeetupSheet({
  visible,
  currentSpotId,
  onClose,
  onSave,
}: {
  visible: boolean;
  currentSpotId: string | null;
  onClose: () => void;
  onSave: (spotId: string) => Promise<void>;
}) {
  return (
    <Sheet visible={visible} title="Where to meet" onClose={onClose} testID="meetup-sheet">
      <SpotPicker currentSpotId={currentSpotId} onSave={onSave} onDone={onClose} />
    </Sheet>
  );
}

function SpotPicker({
  currentSpotId,
  onSave,
  onDone,
}: {
  currentSpotId: string | null;
  onSave: (spotId: string) => Promise<void>;
  onDone: () => void;
}) {
  const spots = useMeetupSpots();
  const [picked, setPicked] = useState(currentSpotId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (spots.isPending) return <LoadingState />;
  if (spots.isError) {
    return <ErrorState message={friendlyError(spots.error)} onRetry={() => void spots.refetch()} />;
  }

  const save = async () => {
    if (!picked) return;
    setError(null);
    setSaving(true);
    try {
      await onSave(picked);
      onDone();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Text color="textSecondary">
        These are busy public places on campus. Pick one you can both get to.
      </Text>
      {spots.data.map((spot) => (
        <RadioRow
          key={spot.id}
          label={spot.name}
          {...(spot.description ? { hint: spot.description } : {})}
          selected={picked === spot.id}
          onPress={() => setPicked(spot.id)}
          testID={`spot-${spot.id}`}
        />
      ))}
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <Button
        title="Save meetup spot"
        onPress={() => void save()}
        disabled={!picked || picked === currentSpotId}
        loading={saving}
        testID="save-spot"
      />
    </>
  );
}
