export type GenderOption = 'unspecified' | 'male' | 'female' | 'non-binary';
export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'other';

export interface UserProfileInput {
  username: string;
  age?: unknown;
  gender?: GenderOption;
  interests?: string[];
}

export interface ValidatedUserProfile {
  username: string;
  age: number | null;
  gender: GenderOption;
  interests: string[];
}

export interface QueuedSeeker {
  sessionId: string;
  friendId?: string;
  socketId: string;
  username: string;
  age?: number | null;
  gender: GenderOption;
  interests: string[];
  queuedAt: number;
}

export interface MatchResult {
  candidate: QueuedSeeker;
  sharedInterests: string[];
  score: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  reason?: 'cooldown' | 'burst' | 'duplicate';
  retryAfterMs: number;
  message?: string;
}

export const USERNAME_MIN_LEN = 2;
export const USERNAME_MAX_LEN = 24;
export const MESSAGE_MAX_LEN = 1000;
export const IMAGE_MAX_BYTES = 1_000_000;

export function generateUsernameCandidates(
  username: string,
  count = 20,
  random: () => number = Math.random
): string[] {
  const cleaned = username
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[^a-zA-Z0-9 _-]/g, '');
  const baseName = cleaned.replace(/[0-9_-]+$/, '') || cleaned;
  if (baseName.length < USERNAME_MIN_LEN) return [];

  const typoIndex = Math.max(0, baseName.length - 3);
  const typoName =
    baseName.slice(0, typoIndex) +
    baseName[typoIndex + 1] +
    baseName[typoIndex] +
    baseName.slice(typoIndex + 2);
  const makeVariant = (name: string, separator: string, digits: number) => {
    const suffix = Math.floor(random() * 10 ** digits)
      .toString()
      .padStart(digits, '0');
    const prefixLength = USERNAME_MAX_LEN - separator.length - suffix.length;
    return `${name.slice(0, prefixLength)}${separator}${suffix}`;
  };
  const variants: string[] = [];
  const seen = new Set<string>();
  const maxAttempts = Math.max(count * 10, 10);

  for (let attempt = 0; variants.length < count && attempt < maxAttempts; attempt += 1) {
    let candidate = '';
    switch (attempt % 6) {
      case 0:
      case 1:
        candidate = makeVariant(baseName, '', 3);
        break;
      case 2:
        candidate = makeVariant(baseName, '', 4);
        break;
      case 3:
        candidate = makeVariant(baseName.slice(1), '', 5);
        break;
      case 4:
        candidate = makeVariant(typoName, '-', 3);
        break;
      default:
        candidate = makeVariant(baseName, '_', 4);
        break;
    }

    const key = candidate.toLowerCase();
    if (candidate.length >= USERNAME_MIN_LEN && !seen.has(key)) {
      seen.add(key);
      variants.push(candidate);
    }
  }

  return variants;
}

export function suggestUsernameVariants(username: string): string[] {
  return generateUsernameCandidates(username, 5);
}
export const VOICE_NOTE_MAX_BYTES = 500_000;
export const MAX_INTERESTS = 8;
export const INTEREST_MAX_LEN = 24;
export const MESSAGE_TTL_SECONDS = 1800; // 30 minutes automatic expiration
export const FRIEND_ID_PATTERN = /^[a-zA-Z0-9-]{12,64}$/;
export const FRIEND_ID_LEASE_TTL_MS = 15_000;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface FriendLeaseRecord {
  tabId: string;
  friendId: string;
  updatedAt: number;
}

export function isValidFriendId(value: string | null | undefined): value is string {
  return Boolean(value && FRIEND_ID_PATTERN.test(value));
}

export function getFriendPairKey(friendA: string, friendB: string): string {
  return [friendA, friendB].sort().join('::');
}

export function getFriendRoomId(friendA: string, friendB: string): string {
  return `friend::${getFriendPairKey(friendA, friendB)}`;
}

function readFriendLease(
  storage: StorageLike | null,
  leaseKey: string
): FriendLeaseRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(leaseKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FriendLeaseRecord>;
    if (
      typeof parsed?.tabId === 'string' &&
      isValidFriendId(parsed.friendId) &&
      typeof parsed.updatedAt === 'number' &&
      Number.isFinite(parsed.updatedAt)
    ) {
      return {
        tabId: parsed.tabId,
        friendId: parsed.friendId,
        updatedAt: parsed.updatedAt,
      };
    }
  } catch {
    // Ignore malformed lease records
  }
  return null;
}

/**
 * Resolves a tab-unique friendId while preserving localStorage persistence when
 * only one tab is active in the browser. Simultaneous tabs get distinct IDs so
 * they can send friend requests to each other during local multi-tab use.
 */
export function resolveTabFriendId(options: {
  localStorage: StorageLike | null;
  sessionStorage: StorageLike | null;
  generateId: () => string;
  friendIdKey?: string;
  leaseKey?: string;
  tabIdKey?: string;
  now?: number;
  leaseTtlMs?: number;
}): { friendId: string; tabId: string; ownsPrimaryLease: boolean } {
  const {
    localStorage,
    sessionStorage,
    generateId,
    friendIdKey = 'drift99_friend_id',
    leaseKey = 'drift99_friend_id_lease',
    tabIdKey = 'drift99_friend_tab_id',
    now = Date.now(),
    leaseTtlMs = FRIEND_ID_LEASE_TTL_MS,
  } = options;

  let tabId = '';
  try {
    const storedTabId = sessionStorage?.getItem(tabIdKey);
    tabId = isValidFriendId(storedTabId) ? storedTabId : generateId();
    sessionStorage?.setItem(tabIdKey, tabId);
  } catch {
    tabId = generateId();
  }

  let sessionFriendId: string | null = null;
  try {
    const stored = sessionStorage?.getItem(friendIdKey);
    if (isValidFriendId(stored)) {
      sessionFriendId = stored;
    }
  } catch {
    // Ignore sessionStorage read failure
  }

  let primaryFriendId: string | null = null;
  let localStorageAvailable = false;
  if (localStorage) {
    try {
      const existingPrimary = localStorage.getItem(friendIdKey);
      if (isValidFriendId(existingPrimary)) {
        primaryFriendId = existingPrimary;
      } else if (!sessionFriendId) {
        primaryFriendId = generateId();
        localStorage.setItem(friendIdKey, primaryFriendId);
      }
      localStorageAvailable = true;
    } catch {
      localStorageAvailable = false;
    }
  }

  if (sessionFriendId) {
    if (localStorageAvailable && primaryFriendId === sessionFriendId) {
      const lease = readFriendLease(localStorage, leaseKey);
      const activeOtherTab =
        lease &&
        lease.friendId === sessionFriendId &&
        lease.tabId !== tabId &&
        now - lease.updatedAt < leaseTtlMs;
      if (!activeOtherTab) {
        try {
          localStorage?.setItem(
            leaseKey,
            JSON.stringify({ tabId, friendId: sessionFriendId, updatedAt: now })
          );
          return { friendId: sessionFriendId, tabId, ownsPrimaryLease: true };
        } catch {
          return { friendId: sessionFriendId, tabId, ownsPrimaryLease: false };
        }
      }
      // Another live tab owns the primary ID (e.g. duplicated tab); give this tab its own ID
      const distinctId = generateId();
      try {
        sessionStorage?.setItem(friendIdKey, distinctId);
      } catch {
        // Ignore storage write failure
      }
      return { friendId: distinctId, tabId, ownsPrimaryLease: false };
    }
    return { friendId: sessionFriendId, tabId, ownsPrimaryLease: false };
  }

  if (localStorageAvailable && primaryFriendId) {
    const lease = readFriendLease(localStorage, leaseKey);
    const activeOtherTab =
      lease &&
      lease.friendId === primaryFriendId &&
      lease.tabId !== tabId &&
      now - lease.updatedAt < leaseTtlMs;

    if (!activeOtherTab) {
      try {
        localStorage?.setItem(
          leaseKey,
          JSON.stringify({ tabId, friendId: primaryFriendId, updatedAt: now })
        );
        sessionStorage?.setItem(friendIdKey, primaryFriendId);
        return { friendId: primaryFriendId, tabId, ownsPrimaryLease: true };
      } catch {
        // Fall through to tab-scoped ID
      }
    }

    const secondaryId = generateId();
    try {
      sessionStorage?.setItem(friendIdKey, secondaryId);
    } catch {
      // Ignore sessionStorage write failure
    }
    return { friendId: secondaryId, tabId, ownsPrimaryLease: false };
  }

  const fallbackId = generateId();
  try {
    sessionStorage?.setItem(friendIdKey, fallbackId);
  } catch {
    // Ignore sessionStorage write failure
  }
  return { friendId: fallbackId, tabId, ownsPrimaryLease: false };
}

const ALLOWED_GENDERS = new Set<GenderOption>([
  'unspecified',
  'male',
  'female',
  'non-binary',
]);

const ALLOWED_REPORT_REASONS = new Set<ReportReason>([
  'spam',
  'harassment',
  'inappropriate',
  'other',
]);

/**
 * Strips invisible control characters and collapses abnormal whitespace.
 */
export function stripControlChars(input: string): string {
  // Remove C0/C1 control chars except newline (\n) and tab (\t), plus zero-width chars
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

export function sanitizeInterestTag(raw: string): string | null {
  const cleaned = stripControlChars(raw)
    .toLowerCase()
    .replace(/[^a-z0-9\s\-+#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 2 || cleaned.length > INTEREST_MAX_LEN) {
    return null;
  }
  return cleaned;
}

export function normalizeInterests(rawList: unknown): string[] {
  if (!Array.isArray(rawList)) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const tag = sanitizeInterestTag(item);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      result.push(tag);
      if (result.length >= MAX_INTERESTS) break;
    }
  }
  return result;
}

export function validateProfileInput(
  input: unknown
): { ok: true; data: ValidatedUserProfile } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Profile details are required.' };
  }

  const record = input as Record<string, unknown>;
  if (typeof record.username !== 'string') {
    return { ok: false, error: 'Please choose a username.' };
  }

  const rawUsername = stripControlChars(record.username).replace(/\s+/g, ' ');
  if (rawUsername.length < USERNAME_MIN_LEN) {
    return {
      ok: false,
      error: `Username must be at least ${USERNAME_MIN_LEN} characters.`,
    };
  }
  if (rawUsername.length > USERNAME_MAX_LEN) {
    return {
      ok: false,
      error: `Username cannot exceed ${USERNAME_MAX_LEN} characters.`,
    };
  }
  if (!/^[a-zA-Z0-9 _-]+$/.test(rawUsername)) {
    return {
      ok: false,
      error: 'Username may only contain letters, numbers, spaces, hyphens, or underscores.',
    };
  }

  if (
    typeof record.age !== 'number' ||
    !Number.isInteger(record.age) ||
    record.age < 18 ||
    record.age > 120
  ) {
    return { ok: false, error: 'You must be at least 18 years old to use chat.' };
  }
  const age = record.age;

  const gender: GenderOption =
    typeof record.gender === 'string' && ALLOWED_GENDERS.has(record.gender as GenderOption)
      ? (record.gender as GenderOption)
      : 'unspecified';

  const interests = normalizeInterests(record.interests);

  return {
    ok: true,
    data: {
      username: rawUsername,
      age,
      gender,
      interests,
    },
  };
}

export function isSpamContent(text: string): { spam: boolean; reason?: string } {
  // Repeated character flood (e.g., 20+ identical chars in a row)
  if (/(.)\1{19,}/.test(text)) {
    return { spam: true, reason: 'Please avoid repeating the same character excessively.' };
  }

  // Excessive links in a single message
  const urlMatches = text.match(/https?:\/\/|www\./gi);
  if (urlMatches && urlMatches.length > 2) {
    return { spam: true, reason: 'Too many links in a single message.' };
  }

  return { spam: false };
}

export function validateChatMessage(
  rawContent: unknown
): { ok: true; content: string } | { ok: false; error: string } {
  if (typeof rawContent !== 'string') {
    return { ok: false, error: 'Message must be text.' };
  }

  const cleaned = stripControlChars(rawContent).replace(/\r\n/g, '\n');
  if (cleaned.length === 0) {
    return { ok: false, error: 'Message cannot be empty.' };
  }
  if (cleaned.length > MESSAGE_MAX_LEN) {
    return {
      ok: false,
      error: `Message cannot exceed ${MESSAGE_MAX_LEN} characters.`,
    };
  }

  const spamCheck = isSpamContent(cleaned);
  if (spamCheck.spam) {
    return { ok: false, error: spamCheck.reason || 'Message flagged as spam.' };
  }

  return { ok: true, content: cleaned };
}

export function validateChatAttachment(
  type: 'image' | 'audio',
  rawContent: unknown
): { ok: true; content: string } | { ok: false; error: string } {
  const isImage = type === 'image';
  const pattern = isImage
    ? /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/
    : /^data:audio\/(?:webm|ogg|mp4|mpeg|wav);base64,[A-Za-z0-9+/]+={0,2}$/;
  const maxEncodedLength = isImage ? 1_400_000 : 700_000;

  if (
    typeof rawContent !== 'string' ||
    rawContent.length > maxEncodedLength ||
    !pattern.test(rawContent)
  ) {
    return { ok: false, error: `Invalid or oversized ${type} attachment.` };
  }

  return { ok: true, content: rawContent };
}

export function validateReportInput(
  input: unknown
):
  | {
      ok: true;
      data: {
        reportedSessionId: string;
        roomId: string;
        reason: ReportReason;
        details: string;
        blockUser: boolean;
      };
    }
  | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Invalid report payload.' };
  }
  const rec = input as Record<string, unknown>;
  if (typeof rec.reportedSessionId !== 'string' || rec.reportedSessionId.trim().length < 6) {
    return { ok: false, error: 'Invalid target user.' };
  }
  if (typeof rec.roomId !== 'string' || rec.roomId.trim().length < 6) {
    return { ok: false, error: 'Invalid chat room reference.' };
  }
  const reason: ReportReason =
    typeof rec.reason === 'string' && ALLOWED_REPORT_REASONS.has(rec.reason as ReportReason)
      ? (rec.reason as ReportReason)
      : 'other';

  const details =
    typeof rec.details === 'string' ? stripControlChars(rec.details).slice(0, 400) : '';

  const blockUser = Boolean(rec.blockUser);

  return {
    ok: true,
    data: {
      reportedSessionId: rec.reportedSessionId.trim(),
      roomId: rec.roomId.trim(),
      reason,
      details,
      blockUser,
    },
  };
}

export function areSeekersCompatible(a: QueuedSeeker, b: QueuedSeeker): boolean {
  return a.sessionId !== b.sessionId && a.socketId !== b.socketId;
}

export function getSharedInterests(aInterests: string[], bInterests: string[]): string[] {
  if (aInterests.length === 0 || bInterests.length === 0) {
    return [];
  }
  const bSet = new Set(bInterests);
  return aInterests.filter((tag) => bSet.has(tag));
}

/**
 * Finds the best compatible match while excluding blocked users and accepted friends.
 */
export function findBestMatch(
  seeker: QueuedSeeker,
  queue: QueuedSeeker[],
  isBlockedPair: (sessionA: string, sessionB: string) => boolean,
  now: number = Date.now(),
  isFriendPair: (friendA: string, friendB: string) => boolean = () => false
): MatchResult | null {
  let best: MatchResult | null = null;

  for (const candidate of queue) {
    if (!areSeekersCompatible(seeker, candidate)) {
      continue;
    }
    if (isBlockedPair(seeker.sessionId, candidate.sessionId)) {
      continue;
    }
    if (
      isFriendPair(
        seeker.friendId || seeker.sessionId,
        candidate.friendId || candidate.sessionId
      )
    ) {
      continue;
    }

    const sharedInterests = getSharedInterests(seeker.interests, candidate.interests);
    const waitSeconds = Math.max(0, (now - candidate.queuedAt) / 1000);
    // If seeker has interests, strongly prefer shared interests;
    // still allow matching with someone waiting > 3s when no interest match exists.
    const interestScore = sharedInterests.length * 100;
    const waitBonus = Math.min(waitSeconds, 60);
    const score = interestScore + waitBonus;

    if (!best || score > best.score) {
      best = { candidate, sharedInterests, score };
    }
  }

  return best;
}

/**
 * Sliding-window spam & rate guard per user session.
 */
export class SessionSpamGuard {
  private messageTimestamps = new Map<string, number[]>();
  private recentMessages = new Map<string, { text: string; at: number }[]>();
  private skipTimestamps = new Map<string, number[]>();

  private readonly minCooldownMs: number;
  private readonly burstLimit: number;
  private readonly burstWindowMs: number;
  private readonly maxDuplicates: number;
  private readonly duplicateWindowMs: number;
  private readonly maxSkipsPerWindow: number;
  private readonly skipWindowMs: number;

  constructor(options?: {
    minCooldownMs?: number;
    burstLimit?: number;
    burstWindowMs?: number;
    maxDuplicates?: number;
    duplicateWindowMs?: number;
    maxSkipsPerWindow?: number;
    skipWindowMs?: number;
  }) {
    this.minCooldownMs = options?.minCooldownMs ?? 350;
    this.burstLimit = options?.burstLimit ?? 6;
    this.burstWindowMs = options?.burstWindowMs ?? 6000;
    this.maxDuplicates = options?.maxDuplicates ?? 3;
    this.duplicateWindowMs = options?.duplicateWindowMs ?? 30000;
    this.maxSkipsPerWindow = options?.maxSkipsPerWindow ?? 6;
    this.skipWindowMs = options?.skipWindowMs ?? 15000;
  }

  checkMessage(sessionId: string, content: string, now: number = Date.now()): RateLimitDecision {
    const timestamps = (this.messageTimestamps.get(sessionId) ?? []).filter(
      (ts) => now - ts < this.burstWindowMs
    );

    if (timestamps.length > 0) {
      const last = timestamps[timestamps.length - 1];
      const elapsed = now - last;
      if (elapsed < this.minCooldownMs) {
        return {
          allowed: false,
          reason: 'cooldown',
          retryAfterMs: this.minCooldownMs - elapsed,
          message: 'Slow down slightly before sending the next message.',
        };
      }
    }

    if (timestamps.length >= this.burstLimit) {
      const oldest = timestamps[0];
      const retryAfterMs = Math.max(200, this.burstWindowMs - (now - oldest));
      return {
        allowed: false,
        reason: 'burst',
        retryAfterMs,
        message: 'Too many messages sent at once. Please wait a moment.',
      };
    }

    const normalizedText = content.trim().toLowerCase();
    const recentTexts = (this.recentMessages.get(sessionId) ?? []).filter(
      (entry) => now - entry.at < this.duplicateWindowMs
    );
    const sameCount = recentTexts.filter((entry) => entry.text === normalizedText).length;
    if (sameCount >= this.maxDuplicates) {
      return {
        allowed: false,
        reason: 'duplicate',
        retryAfterMs: 5000,
        message: 'Repeated identical messages are blocked by spam protection.',
      };
    }

    timestamps.push(now);
    recentTexts.push({ text: normalizedText, at: now });
    this.messageTimestamps.set(sessionId, timestamps);
    this.recentMessages.set(sessionId, recentTexts);

    return { allowed: true, retryAfterMs: 0 };
  }

  checkSkip(sessionId: string, now: number = Date.now()): RateLimitDecision {
    const skips = (this.skipTimestamps.get(sessionId) ?? []).filter(
      (ts) => now - ts < this.skipWindowMs
    );

    if (skips.length >= this.maxSkipsPerWindow) {
      const retryAfterMs = Math.max(500, this.skipWindowMs - (now - skips[0]));
      return {
        allowed: false,
        reason: 'burst',
        retryAfterMs,
        message: 'You are skipping too quickly. Give the next match a few seconds.',
      };
    }

    skips.push(now);
    this.skipTimestamps.set(sessionId, skips);
    return { allowed: true, retryAfterMs: 0 };
  }

  clearSession(sessionId: string): void {
    this.messageTimestamps.delete(sessionId);
    this.recentMessages.delete(sessionId);
    this.skipTimestamps.delete(sessionId);
  }
}

export function formatTime(isoOrDate: string | number | Date): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatLastSeen(
  isoOrDate: string | number | Date,
  now = Date.now()
): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '';

  const minutes = Math.floor(Math.max(0, now - date.getTime()) / 60_000);
  if (minutes < 1) return 'Last seen just now';
  if (minutes < 60) return `Last seen ${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Last seen ${hours}h ago`;

  return `Last seen ${date.toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  })}`;
}

export function calculateMessageExpiry(createdAt: Date, ttlSeconds = MESSAGE_TTL_SECONDS): Date {
  return new Date(createdAt.getTime() + ttlSeconds * 1000);
}
