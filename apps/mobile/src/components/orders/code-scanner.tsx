import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Linking from 'expo-linking';
import { useRef } from 'react';
import { View } from 'react-native';

import { Button, LoadingState, Sheet, Text } from '@/components/ui';
import { useTheme } from '@/theme';

/** Phones can scan the buyer's QR code; the web build types it instead. */
export const canScanCodes = true;

/** A camera sheet that reads one QR code and hands back what it holds. */
export function CodeScanner({
  visible,
  onClose,
  onScanned,
}: {
  visible: boolean;
  onClose: () => void;
  onScanned: (value: string) => void;
}) {
  return (
    <Sheet visible={visible} title="Scan the buyer's code" onClose={onClose} testID="code-scanner">
      <Scanner onScanned={onScanned} />
    </Sheet>
  );
}

function Scanner({ onScanned }: { onScanned: (value: string) => void }) {
  const { radii, spacing } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  // The camera reports the same code many times a second; take the first.
  const done = useRef(false);

  if (!permission) return <LoadingState />;
  if (!permission.granted) {
    return (
      <View style={{ gap: spacing.md }}>
        <Text>
          Cirqlu needs the camera to scan the buyer&apos;s QR code. You can also type their code
          instead.
        </Text>
        {permission.canAskAgain ? (
          <Button title="Allow camera" onPress={() => void requestPermission()} />
        ) : (
          <Button
            title="Open Settings"
            variant="secondary"
            onPress={() => void Linking.openSettings()}
          />
        )}
      </View>
    );
  }

  const handle = ({ data }: BarcodeScanningResult) => {
    if (done.current) return;
    done.current = true;
    onScanned(data);
  };

  return (
    <View style={{ gap: spacing.md }}>
      <CameraView
        style={{ width: '100%', aspectRatio: 1, borderRadius: radii.lg, overflow: 'hidden' }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={handle}
      />
      <Text color="textSecondary" align="center">
        Point the camera at the QR code on the buyer&apos;s phone.
      </Text>
    </View>
  );
}
