import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import type { ConversationSummary } from '@/features/chat/api';

import { ConversationRow } from '../conversation-row';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://storage.test/${bucket}/${path}` },
        }),
      }),
    },
  },
}));

const ME = 'user-me';

function conversation(overrides: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    id: 'conv-1',
    listing_id: 'listing-1',
    listing_title: 'Desk lamp',
    listing_kind: 'item',
    listing_status: 'active',
    listing_price_cents: 2000,
    listing_price_unit: 'each',
    listing_negotiable: true,
    listing_quantity: 1,
    listing_duration_minutes: null,
    listing_cover_thumb_path: 'seller-1/lamp-thumb.jpg',
    is_seller: true,
    other_user_id: 'user-bea',
    other_display_name: 'Bea Buyer',
    other_username: 'bea',
    other_avatar_path: null,
    last_message_at: new Date().toISOString(),
    last_message_preview: 'Is it still available?',
    last_message_sender_id: 'user-bea',
    unread_count: 2,
    other_last_read_at: null,
    is_blocked: false,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

describe('ConversationRow', () => {
  it('reads out who, what, the latest message and how many are unread', async () => {
    const user = userEvent.setup();
    const onPress = jest.fn();
    await render(<ConversationRow conversation={conversation()} me={ME} onPress={onPress} />);

    const row = screen.getByRole('button', {
      name: 'Bea Buyer, about Desk lamp. Is it still available?. 2 unread. just now',
    });
    expect(screen.getByText('Selling · Desk lamp')).toBeOnTheScreen();
    expect(screen.getByText('2')).toBeOnTheScreen();

    await user.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('marks my own last message and hides the count once read', async () => {
    await render(
      <ConversationRow
        conversation={conversation({
          is_seller: false,
          last_message_sender_id: ME,
          last_message_preview: 'Sounds good',
          unread_count: 0,
        })}
        me={ME}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('You: Sounds good')).toBeOnTheScreen();
    expect(screen.getByText('Buying · Desk lamp')).toBeOnTheScreen();
    expect(screen.getByRole('button').props.accessibilityLabel).not.toMatch(/unread/);
  });

  it('caps the count', async () => {
    await render(
      <ConversationRow
        conversation={conversation({ unread_count: 120 })}
        me={ME}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('99+')).toBeOnTheScreen();
  });

  it('says when there are no messages yet', async () => {
    await render(
      <ConversationRow
        conversation={conversation({
          last_message_at: null,
          last_message_preview: null,
          last_message_sender_id: null,
          unread_count: 0,
        })}
        me={ME}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('No messages yet')).toBeOnTheScreen();
  });
});
