import { useState } from 'react';
import { z } from 'zod';

import { DISPUTE_REASON_LABELS, disputeSchema, type DisputeReason } from '@cirqlu/shared';

import { Button, Notice, RadioRow, Sheet, Text, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/errors';

const REASONS = Object.keys(DISPUTE_REASON_LABELS) as DisputeReason[];

/** The buyer reports a problem during the protection window; the payment stays on hold. */
export function DisputeSheet({
  visible,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (input: { reason: DisputeReason; details: string }) => Promise<void>;
}) {
  return (
    <Sheet visible={visible} title="Report a problem" onClose={onClose} testID="dispute-sheet">
      <DisputeForm onSubmit={onSubmit} onDone={onClose} />
    </Sheet>
  );
}

function DisputeForm({
  onSubmit,
  onDone,
}: {
  onSubmit: (input: { reason: DisputeReason; details: string }) => Promise<void>;
  onDone: () => void;
}) {
  const [reason, setReason] = useState<DisputeReason | null>(null);
  const [details, setDetails] = useState('');
  const [errors, setErrors] = useState<{
    reason?: string | undefined;
    details?: string | undefined;
    form?: string | undefined;
  }>({});
  const [sending, setSending] = useState(false);

  const send = async () => {
    const parsed = disputeSchema.safeParse({ reason: reason ?? undefined, details });
    if (!parsed.success) {
      const fields = z.flattenError(parsed.error).fieldErrors;
      setErrors({ reason: fields.reason?.[0], details: fields.details?.[0] });
      return;
    }
    setErrors({});
    setSending(true);
    try {
      await onSubmit(parsed.data);
      onDone();
    } catch (e) {
      setErrors({ form: friendlyError(e) });
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Notice body="Cirqlu keeps the payment on hold while we look into it, and we'll contact you both. Keep any messages and photos." />
      <Text variant="bodyStrong">What went wrong?</Text>
      {REASONS.map((value) => (
        <RadioRow
          key={value}
          label={DISPUTE_REASON_LABELS[value]}
          selected={reason === value}
          onPress={() => setReason(value)}
          testID={`dispute-${value}`}
        />
      ))}
      {errors.reason ? (
        <Text variant="small" color="danger">
          {errors.reason}
        </Text>
      ) : null}
      <TextField
        label="What happened?"
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={2000}
        style={{ minHeight: 120, paddingTop: 12, textAlignVertical: 'top' }}
        error={errors.details}
        testID="dispute-details"
      />
      {errors.form ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {errors.form}
        </Text>
      ) : null}
      <Button
        title="Report problem"
        variant="danger"
        onPress={() => void send()}
        loading={sending}
        testID="submit-dispute"
      />
    </>
  );
}
