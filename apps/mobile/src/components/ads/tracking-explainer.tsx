import { Button, InfoPoint, Sheet } from '@/components/ui';

/**
 * What Cirqlu says before iOS asks about tracking. Apple allows an explanation first, as
 * long as it doesn't look like the system's question or reward one answer.
 */
export function TrackingExplainer({
  visible,
  onContinue,
  onClose,
}: {
  visible: boolean;
  onContinue: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      visible={visible}
      title="Ads on Cirqlu"
      onClose={onClose}
      testID="tracking-explainer"
      footer={<Button title="Continue" onPress={onContinue} testID="tracking-continue" />}
    >
      <InfoPoint
        icon="promote"
        title="Ads keep Cirqlu free"
        body="You'll see a few, marked Ad, in the feed and on listings. Never in chats, checkout or orders."
      />
      <InfoPoint
        icon="help"
        title="Next, your iPhone asks a question"
        body="Whether Cirqlu may use your activity in other companies' apps and websites to choose ads. Either way you see the same number of ads; allowing makes them more relevant."
      />
      <InfoPoint
        icon="lock"
        title="Your Cirqlu stays private"
        body="Advertisers never get your messages, purchases or school email from us. You can change your answer later in Settings."
      />
    </Sheet>
  );
}
