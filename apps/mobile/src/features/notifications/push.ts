import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { activeConversationId } from '@/features/chat/active';
import { supabase } from '@/lib/supabase';

export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

let registeredToken: string | null = null;
const handledResponses = new Set<string>();

let handlerSet = false;

/**
 * While the app is open, shows pushes as banners, except for the chat already on screen.
 * Call once the app is running (not at import, so tests can load this file).
 */
export function configurePushHandling() {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      const onScreen =
        typeof data?.conversation_id === 'string' &&
        data.conversation_id === activeConversationId();
      return {
        shouldShowBanner: !onScreen,
        shouldShowList: !onScreen,
        shouldPlaySound: !onScreen,
        shouldSetBadge: false,
      };
    },
  });
}

/** Android groups notifications into channels people can mute separately. */
async function createAndroidChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('messages', {
    name: 'Messages',
    importance: AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync('activity', {
    name: 'Offers and bookings',
    importance: AndroidImportance.DEFAULT,
  });
}

function easProjectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

export async function getPushPermission(): Promise<PushPermission> {
  if (!Device.isDevice) return 'unsupported';
  const { status } = await Notifications.getPermissionsAsync();
  return status as PushPermission;
}

/**
 * Registers this phone for pushes if the person allows them. With `ask`, shows the
 * system prompt when they haven't decided yet; otherwise never prompts.
 */
export async function registerForPush({ ask = false } = {}): Promise<PushPermission> {
  if (!Device.isDevice) return 'unsupported';
  await createAndroidChannels();
  let { status } = await Notifications.getPermissionsAsync();
  if (status === 'undetermined' && ask) {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return status as PushPermission;

  const projectId = easProjectId();
  if (!projectId) {
    // Development builds made before `eas init` have no project id to get a token for.
    console.warn('Push notifications need an EAS project id. Run `eas init` in apps/mobile.');
    return 'granted';
  }
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const { error } = await supabase.rpc('register_push_token', {
    p_token: token,
    p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
  });
  if (error) throw error;
  registeredToken = token;
  return 'granted';
}

/** Stops pushes to this phone, before its account signs out. */
export async function unregisterPush() {
  const token = registeredToken;
  if (!token) return;
  registeredToken = null;
  await supabase.rpc('unregister_push_token', { p_token: token });
}

/** Opens the chat a tapped notification is about, including one that launched the app. */
export function useNotificationTaps(openConversation: (conversationId: string) => void) {
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const { identifier, content } = response.notification.request;
    if (handledResponses.has(identifier)) return;
    handledResponses.add(identifier);
    const conversationId = (content.data as Record<string, unknown> | undefined)?.conversation_id;
    if (typeof conversationId === 'string') openConversation(conversationId);
  }, [response, openConversation]);
}
