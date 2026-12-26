import { useState } from 'react';
import { View } from 'react-native';

import { REPORT_REASONS, type ReportReason } from '@cirqlu/shared';

import { Button, Notice, RadioRow, Sheet, Text, TextField } from '@/components/ui';
import { useReport, type ReportTarget } from '@/features/safety/queries';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

/** Report a person, a listing or a message to the Cirqlu team. Null target: closed. */
export function ReportSheet({
  target,
  onClose,
}: {
  target: ReportTarget | null;
  onClose: () => void;
}) {
  if (!target) return null;
  return <ReportSheetBody target={target} onClose={onClose} />;
}

function ReportSheetBody({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const { spacing } = useTheme();
  const report = useReport();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);

  const title =
    target.kind === 'listing'
      ? 'Report listing'
      : target.kind === 'message'
        ? 'Report message'
        : `Report ${target.name}`;
  const who = target.kind === 'listing' ? 'The seller' : target.name;

  const submit = async () => {
    if (!reason) {
      setError('Pick a reason.');
      return;
    }
    setError(null);
    try {
      await report.mutateAsync({ target, reason, details: details.trim() || null });
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  return (
    <Sheet
      visible
      title={title}
      onClose={onClose}
      testID="report-sheet"
      footer={
        report.isSuccess ? (
          <Button title="Done" onPress={onClose} testID="report-done" />
        ) : (
          <Button
            title="Send report"
            onPress={() => void submit()}
            loading={report.isPending}
            disabled={report.isPending}
            testID="report-submit"
          />
        )
      }
    >
      {report.isSuccess ? (
        <Notice
          tone="success"
          title="Thanks for telling us"
          body="Our team reviews every report. If you feel unsafe, contact campus police or call 911."
        />
      ) : (
        <>
          <Text color="textSecondary">Reports are private. {who} won't know you sent one.</Text>
          <View accessibilityRole="radiogroup" style={{ gap: spacing.xxs }}>
            {REPORT_REASONS.map((option) => (
              <RadioRow
                key={option.value}
                label={option.label}
                selected={reason === option.value}
                onPress={() => setReason(option.value)}
                testID={`report-reason-${option.value}`}
              />
            ))}
          </View>
          <TextField
            label="Anything else we should know? (optional)"
            value={details}
            onChangeText={setDetails}
            multiline
            maxLength={1000}
            testID="report-details"
          />
          {error ? (
            <Text variant="small" color="danger" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
        </>
      )}
    </Sheet>
  );
}
