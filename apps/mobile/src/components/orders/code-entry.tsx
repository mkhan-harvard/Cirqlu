import { useState } from 'react';
import { View } from 'react-native';

import {
  HANDOFF_CODE_LENGTH,
  formatHandoffCode,
  normalizeHandoffCode,
  parseHandoffQr,
} from '@cirqlu/shared';

import { Button, Icon, Text, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

import { CodeScanner, canScanCodes } from './code-scanner';

/**
 * The seller types the buyer's code, or scans their QR code, to confirm the handoff.
 * `onSubmit` resolves to an error message to show, or null once confirmed.
 */
export function CodeEntry({
  orderId,
  buyerName,
  onSubmit,
}: {
  orderId: string;
  buyerName: string;
  onSubmit: (code: string) => Promise<string | null>;
}) {
  const { spacing } = useTheme();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const complete = code.length === HANDOFF_CODE_LENGTH;

  const submit = async (value: string) => {
    setError(null);
    setBusy(true);
    try {
      const problem = await onSubmit(value);
      if (problem) {
        setError(problem);
        setCode('');
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const scanned = (value: string) => {
    setScanning(false);
    const parsed = parseHandoffQr(value);
    if (!parsed) {
      setError("That isn't a Cirqlu handoff code.");
    } else if (parsed.orderId !== orderId.toLowerCase()) {
      setError('That code is for a different order.');
    } else {
      setCode(parsed.code);
      void submit(parsed.code);
    }
  };

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Icon name="lock" size={18} color="primary" />
        <Text variant="bodyStrong">Confirm the handoff</Text>
      </View>
      <TextField
        label={`${buyerName}'s ${HANDOFF_CODE_LENGTH}-digit code`}
        value={formatHandoffCode(code)}
        onChangeText={(text) => {
          setCode(normalizeHandoffCode(text));
          setError(null);
        }}
        keyboardType="number-pad"
        autoComplete="off"
        autoCorrect={false}
        maxLength={HANDOFF_CODE_LENGTH + 1}
        placeholder="123 456"
        error={error ?? undefined}
        hint="Ask for it once they've checked everything."
        testID="handoff-code-input"
      />
      <Button
        title="Confirm handoff"
        onPress={() => void submit(code)}
        disabled={!complete}
        loading={busy}
        testID="confirm-handoff"
      />
      {canScanCodes ? (
        <Button
          title="Scan their QR code"
          variant="secondary"
          size="md"
          icon={<Icon name="camera" size={18} color="primary" />}
          onPress={() => setScanning(true)}
          disabled={busy}
        />
      ) : null}
      <CodeScanner visible={scanning} onClose={() => setScanning(false)} onScanned={scanned} />
    </View>
  );
}
