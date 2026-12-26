// The conversation on screen right now, so a push for it isn't shown on top of it.
let active: string | null = null;

export function setActiveConversation(id: string | null) {
  active = id;
}

export function activeConversationId(): string | null {
  return active;
}
