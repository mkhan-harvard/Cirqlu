import { useState } from 'react';
import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { formatHandoffCode, handoffQrValue } from '@cirqlu/shared';

import { Button, Icon, Text } from '@/components/ui';
import { useTheme } from '@/theme';

/**
 * The buyer's 6-digit code and the same code as a QR code. The seller enters or scans it at
 * the meetup, which confirms the handoff, so it stays hidden until the buyer asks for it.
 */
export function HandoffCode({
  orderId,
  code,
  sellerName,
  service,
}: {
  orderId: string;
  code: string;
  sellerName: string;
  service: boolean;
}) {
  const { colors, radii, spacing } = useTheme();
  const [shown, setShown] = useState(false);

  if (!shown) {
    return (
      <View style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Icon name="lock" size={18} color="primary" />
          <Text variant="bodyStrong">Your handoff code</Text>
        </View>
        <Text color="textSecondary">
          {service
            ? `Show it to ${sellerName} after the service. It's how they get paid, so don't share it before.`
            : `Show it to ${sellerName} once you've checked the item. It's how they get paid, so don't share it before.`}
        </Text>
        <Button title="Show my code" onPress={() => setShown(true)} testID="show-code" />
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.md, alignItems: 'center' }}>
      <Text variant="caption" color="textSecondary">
        Your handoff code
      </Text>
      <Text
        variant="display"
        style={{ letterSpacing: 4 }}
        accessibilityLabel={`Code ${code.split('').join(' ')}`}
        testID="handoff-code"
        selectable
      >
        {formatHandoffCode(code)}
      </Text>
      {/* QR codes scan best dark on light, so this stays white in dark mode too. */}
      <View
        style={{
          padding: spacing.md,
          backgroundColor: '#FFFFFF',
          borderRadius: radii.md,
          borderWidth: 1,
          borderColor: colors.border,
        }}
        accessibilityLabel="QR code with your handoff code"
        accessible
      >
        <QRCode value={handoffQrValue(orderId, code)} size={176} ecl="M" />
      </View>
      <Text variant="caption" color="textSecondary" align="center">
        {sellerName} can scan this or type the code.
      </Text>
      <Button
        title="Hide code"
        variant="ghost"
        size="md"
        fullWidth={false}
        onPress={() => setShown(false)}
      />
    </View>
  );
}
