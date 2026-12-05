import { Linking } from 'react-native';
import { enablePush } from '../lib/push';
import { Pip } from './Pip';
import { type SheetProps, presentSheet } from './Sheet';
import { toast } from './Toast';
import { Button } from './base';
import { T } from './text';

function Offer({ close }: SheetProps) {
  return (
    <>
      <Pip mood="wave" size={96} />
      <T>
        Let Pip tap your shoulder: presence checks while you focus, new messages and followers, room
        invitations, and a reminder before your streak goes out.
      </T>
      <Button
        label="Turn on notifications"
        icon="notifications"
        onPress={() => {
          close();
          void enablePush()
            .then((result) => {
              if (result === 'on') toast('Notifications are on', 'good');
              // Android stops asking after a refusal, so the settings page is the way in.
              else if (result === 'denied') void Linking.openSettings();
            })
            .catch(() => toast('Could not turn them on. Try from Settings.', 'bad'));
        }}
      />
      <Button label="Not now" variant="ghost" onPress={close} />
    </>
  );
}

export const offerPush = () => presentSheet('Never lose your streak', Offer);
