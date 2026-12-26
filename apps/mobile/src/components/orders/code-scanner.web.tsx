/** The web build has no QR scanner; sellers type the buyer's code. */
export const canScanCodes = false;

export function CodeScanner(_props: {
  visible: boolean;
  onClose: () => void;
  onScanned: (value: string) => void;
}) {
  return null;
}
