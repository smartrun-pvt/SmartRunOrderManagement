let currentPushToken: string | null = null;

export function setRegisteredPushToken(token: string | null): void {
  currentPushToken = token ? token.trim() || null : null;
}

export function getRegisteredPushToken(): string | null {
  return currentPushToken;
}
