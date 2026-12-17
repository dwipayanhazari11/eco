const ROOM_ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function randomSegment(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ROOM_ID_ALPHABET[bytes[i] % ROOM_ID_ALPHABET.length];
  }
  return out;
}

/** Generates a clean, URL-safe, human-readable ECO room ID. */
export function generateRoomId(): string {
  return `eco-${randomSegment(4)}-${randomSegment(4)}`;
}

/**
 * Extracts a clean room ID from either a raw room ID or a full invite URL.
 * Returns null if the input is empty or invalid.
 */
export function parseRoomIdInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Handle full URLs like https://eco.app/room/eco-abcd-1234?ref=invite
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const segments = url.pathname.split('/').filter(Boolean);
      const roomIndex = segments.indexOf('room');
      if (roomIndex !== -1 && segments[roomIndex + 1]) {
        return decodeURIComponent(segments[roomIndex + 1]).trim();
      }
      if (segments.length > 0) {
        return decodeURIComponent(segments[segments.length - 1]).trim();
      }
      return null;
    } catch {
      return null;
    }
  }

  // Handle relative paths like /room/eco-abcd-1234
  if (trimmed.includes('/')) {
    const cleanPath = trimmed.split(/[?#]/)[0];
    const segments = cleanPath.split('/').filter(Boolean);
    const roomIndex = segments.indexOf('room');
    if (roomIndex !== -1 && segments[roomIndex + 1]) {
      return decodeURIComponent(segments[roomIndex + 1]).trim();
    }
    return segments.length > 0 ? decodeURIComponent(segments[segments.length - 1]).trim() : null;
  }

  // Raw room ID
  return trimmed.replace(/[^\w-]/g, '') || null;
}

/** Formats Firestore Timestamp / Date / string / number values safely. */
export function formatTimestamp(value: unknown): string {
  if (!value) return 'Just now';

  let date: Date | null = null;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      date = parsed;
    }
  }

  if (!date) return 'Just now';

  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

/** Returns numeric milliseconds for sorting Firestore timestamps descending. */
export function timestampToMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'object' && value !== null && 'toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const t = Date.parse(value);
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
}
