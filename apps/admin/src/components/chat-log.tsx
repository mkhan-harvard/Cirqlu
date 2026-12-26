'use client';

import { useQuery } from '@tanstack/react-query';

import { chatPhotoUrl, fetchChat } from '@/features/moderation';
import { formatDateTime } from '@/lib/format';

import { ErrorState, Loading } from './ui';

/**
 * A chat as staff see it while it's part of a report, a dispute or an order on hold: the
 * messages up to `upTo` (all of them without it), with `highlightId` marked.
 */
export function ChatLog({
  conversationId,
  upTo,
  highlightId,
  names,
}: {
  conversationId: string;
  upTo?: string | null;
  highlightId?: string | null;
  /** Display names by user id, for the people in the chat. */
  names: Record<string, string>;
}) {
  const chat = useQuery({
    queryKey: ['chat', conversationId, upTo ?? null],
    queryFn: () => fetchChat(conversationId, upTo),
  });
  if (chat.isPending) return <Loading label="Loading the chat…" />;
  if (chat.isError) return <ErrorState error={chat.error} onRetry={() => void chat.refetch()} />;
  if (chat.data.length === 0) return <p className="text-sm text-zinc-500">No messages.</p>;

  return (
    <ol className="space-y-2" data-testid="chat-log">
      {chat.data.map((message) => {
        const highlighted = message.id === highlightId;
        if (message.kind === 'system' || message.kind === 'offer') {
          return (
            <li key={message.id} className="text-center text-xs text-zinc-500 italic">
              {message.body ?? (message.kind === 'offer' ? 'Offer' : '')}
            </li>
          );
        }
        return (
          <li
            key={message.id}
            className={`rounded-lg px-3 py-2 text-sm ${
              highlighted ? 'bg-amber-50 ring-1 ring-amber-300' : 'bg-zinc-50'
            }`}
            data-testid={highlighted ? 'reported-message' : undefined}
          >
            <p className="text-xs text-zinc-500">
              <span className="font-medium text-zinc-700">
                {(message.sender_id && names[message.sender_id]) || 'Someone'}
              </span>{' '}
              · {formatDateTime(message.created_at)}
              {highlighted ? (
                <span className="ml-2 font-medium text-amber-800">Reported</span>
              ) : null}
            </p>
            {message.image_path ? <ChatPhoto path={message.image_path} /> : null}
            {message.body ? <p className="mt-0.5 whitespace-pre-line">{message.body}</p> : null}
          </li>
        );
      })}
    </ol>
  );
}

function ChatPhoto({ path }: { path: string }) {
  const url = useQuery({
    queryKey: ['chat-photo', path],
    queryFn: () => chatPhotoUrl(path),
    // Signed links last five minutes.
    staleTime: 4 * 60_000,
  }).data;
  if (!url) return <p className="mt-1 text-xs text-zinc-500">Photo</p>;
  return <img src={url} alt="Chat photo" className="mt-1 max-h-48 rounded-md" />;
}
