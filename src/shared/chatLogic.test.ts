import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateProfileInput,
  validateChatAttachment,
  validateChatMessage,
  validateReportInput,
  normalizeInterests,
  findBestMatch,
  SessionSpamGuard,
  calculateMessageExpiry,
  formatLastSeen,
  getFriendPairKey,
  getFriendRoomId,
  resolveTabFriendId,
  generateUsernameCandidates,
  suggestUsernameVariants,
  type QueuedSeeker,
  type StorageLike,
} from './chatLogic';

test('formatLastSeen reports recent and older activity clearly', () => {
  const now = new Date('2026-12-20T12:00:00.000Z').getTime();
  assert.equal(formatLastSeen(now - 5 * 60_000, now), 'Last seen 5m ago');
  assert.equal(formatLastSeen(now - 3 * 60 * 60_000, now), 'Last seen 3h ago');
  assert.equal(formatLastSeen('invalid date', now), '');
});

test('validateProfileInput accepts valid profile and normalizes interests', () => {
  const result = validateProfileInput({
    username: '  Alex_99  ',
    age: 24,
    gender: 'male',
    preferredGender: 'female',
    interests: ['Music', 'music', 'Coding!', 'A', 'Movies'],
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.username, 'Alex_99');
    assert.equal(result.data.age, 24);
    assert.equal(result.data.gender, 'male');
    assert.equal('preferredGender' in result.data, false);
    assert.deepEqual(result.data.interests, ['music', 'coding', 'movies']);
  }
});

test('validateProfileInput requires users to be at least 18 years old', () => {
  const unsetAge = validateProfileInput({ username: 'Alex' });
  assert.equal(unsetAge.ok, false);
  assert.equal(validateProfileInput({ username: 'Alex', age: 17 }).ok, false);
  assert.equal(validateProfileInput({ username: 'Alex', age: '17b' }).ok, false);
  assert.equal(validateProfileInput({ username: 'Alex', age: 18 }).ok, true);
  assert.equal(validateProfileInput({ username: 'Alex', age: 24.5 }).ok, false);
});

test('validateProfileInput rejects short or unsafe usernames', () => {
  const shortRes = validateProfileInput({ username: 'A' });
  assert.equal(shortRes.ok, false);

  const scriptRes = validateProfileInput({ username: '<script>alert(1)</script>' });
  assert.equal(scriptRes.ok, false);
});

test('username suggestions vary formats and avoid duplicates', () => {
  const randomValues = [0.276, 0.751, 0.0276, 0.08725, 0.232];
  let randomIndex = 0;
  const suggestions = generateUsernameCandidates(
    'Anjali',
    5,
    () => randomValues[randomIndex++ % randomValues.length]
  );

  assert.equal(suggestions.length, 5);
  assert.equal(new Set(suggestions.map((name) => name.toLowerCase())).size, 5);
  assert.ok(suggestions.includes('Anjali276'));
  assert.ok(suggestions.includes('Anjali751'));
  assert.ok(suggestions.includes('njali08725'));
  assert.ok(suggestions.includes('Anjlai-232'));
  assert.equal(suggestUsernameVariants('Anjali').length, 5);
  assert.deepEqual(generateUsernameCandidates('J'), []);
});

test('normalizeInterests caps tags at 8 and deduplicates', () => {
  const tags = normalizeInterests([
    'tag1',
    'TAG1',
    'tag2',
    'tag3',
    'tag4',
    'tag5',
    'tag6',
    'tag7',
    'tag8',
    'tag9',
  ]);
  assert.equal(tags.length, 8);
  assert.deepEqual(tags.slice(0, 2), ['tag1', 'tag2']);
});

test('validateChatMessage enforces length, non-empty, and spam rules', () => {
  assert.equal(validateChatMessage('   ').ok, false);
  assert.equal(validateChatMessage('a'.repeat(1001)).ok, false);
  assert.equal(validateChatMessage('aaaaaaaaaaaaaaaaaaaaa').ok, false);
  assert.equal(
    validateChatMessage('https://a.com https://b.com https://c.com').ok,
    false
  );

  const okRes = validateChatMessage('Hey there! How is your day going?');
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.content, 'Hey there! How is your day going?');
  }
});

test('validateChatAttachment restricts image and voice-note data URLs and sizes', () => {
  assert.equal(validateChatAttachment('image', 'data:image/png;base64,aGVsbG8=').ok, true);
  assert.equal(validateChatAttachment('audio', 'data:audio/webm;base64,aGVsbG8=').ok, true);
  assert.equal(validateChatAttachment('image', 'data:image/svg+xml;base64,PHN2Zz4=').ok, false);
  assert.equal(validateChatAttachment('audio', 'data:audio/webm;base64,' + 'A'.repeat(700_001)).ok, false);
});

test('validateReportInput validates fields and sanitizes details', () => {
  const invalid = validateReportInput({ reportedSessionId: 'x', roomId: 'y' });
  assert.equal(invalid.ok, false);

  const valid = validateReportInput({
    reportedSessionId: 'session-12345',
    roomId: 'room-12345',
    reason: 'harassment',
    details: 'Rude messages\u0000',
    blockUser: true,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.reason, 'harassment');
    assert.equal(valid.data.details, 'Rude messages');
    assert.equal(valid.data.blockUser, true);
  }
});

test('findBestMatch prioritizes shared interests and respects blocks without gender filters', () => {
  const now = 100_000;
  const seeker: QueuedSeeker = {
    sessionId: 's1',
    socketId: 'sock1',
    username: 'Seeker',
    gender: 'female',
    interests: ['music', 'cinema'],
    queuedAt: now,
  };

  const blockedCandidate: QueuedSeeker = {
    sessionId: 's2',
    socketId: 'sock2',
    username: 'BlockedUser',
    gender: 'male',
    interests: ['music', 'cinema'],
    queuedAt: now - 10_000,
  };

  const genderMismatch: QueuedSeeker = {
    sessionId: 's3',
    socketId: 'sock3',
    username: 'OnlyMale',
    gender: 'male',
    interests: ['music', 'cinema'],
    queuedAt: now - 5_000,
  };

  const noOverlapCandidate: QueuedSeeker = {
    sessionId: 's4',
    socketId: 'sock4',
    username: 'Gamer',
    gender: 'male',
    interests: ['gaming'],
    queuedAt: now - 20_000,
  };

  const interestMatchCandidate: QueuedSeeker = {
    sessionId: 's5',
    socketId: 'sock5',
    username: 'MusicFan',
    gender: 'non-binary',
    interests: ['music', 'art'],
    queuedAt: now - 2_000,
  };

  const isBlocked = (a: string, b: string) =>
    (a === 's1' && b === 's2') || (a === 's2' && b === 's1');

  const match = findBestMatch(
    seeker,
    [seeker, blockedCandidate, genderMismatch, noOverlapCandidate, interestMatchCandidate],
    isBlocked,
    now
  );

  assert.ok(match);
  assert.equal(match.candidate.sessionId, 's3');
  assert.deepEqual(match.sharedInterests, ['music', 'cinema']);
});

test('findBestMatch skips accepted friends and selects another compatible seeker', () => {
  const seeker: QueuedSeeker = {
    sessionId: 'seeker-session',
    friendId: 'friend-a',
    socketId: 'seeker-socket',
    username: 'Seeker',
    gender: 'unspecified',
    interests: ['music'],
    queuedAt: 1_000,
  };
  const friend: QueuedSeeker = {
    ...seeker,
    sessionId: 'friend-session',
    friendId: 'friend-b',
    socketId: 'friend-socket',
    username: 'Friend',
  };
  const stranger: QueuedSeeker = {
    ...friend,
    sessionId: 'stranger-session',
    friendId: 'friend-c',
    socketId: 'stranger-socket',
    username: 'Stranger',
  };
  const acceptedFriendPairs = new Set(['friend-a::friend-b']);
  const match = findBestMatch(
    seeker,
    [friend, stranger],
    () => false,
    2_000,
    (firstFriendId, secondFriendId) =>
      acceptedFriendPairs.has([firstFriendId, secondFriendId].sort().join('::'))
  );

  assert.equal(match?.candidate.sessionId, 'stranger-session');
});

test('SessionSpamGuard blocks cooldown, burst, duplicate spam, and excessive skips', () => {
  const guard = new SessionSpamGuard({
    minCooldownMs: 300,
    burstLimit: 4,
    burstWindowMs: 5000,
    maxDuplicates: 2,
    duplicateWindowMs: 20000,
    maxSkipsPerWindow: 3,
    skipWindowMs: 10000,
  });

  // First message OK
  assert.equal(guard.checkMessage('u1', 'hello', 1000).allowed, true);
  // Cooldown hit at 1100ms
  const cooldown = guard.checkMessage('u1', 'world', 1100);
  assert.equal(cooldown.allowed, false);
  assert.equal(cooldown.reason, 'cooldown');

  // Allowed after cooldown
  assert.equal(guard.checkMessage('u1', 'msg2', 1500).allowed, true);
  assert.equal(guard.checkMessage('u1', 'msg3', 2000).allowed, true);
  assert.equal(guard.checkMessage('u1', 'msg4', 2500).allowed, true);

  // Burst hit on 5th message within 5000ms
  const burst = guard.checkMessage('u1', 'msg5', 3000);
  assert.equal(burst.allowed, false);
  assert.equal(burst.reason, 'burst');

  // Duplicate spam test on fresh session
  assert.equal(guard.checkMessage('u2', 'Copy paste', 1000).allowed, true);
  assert.equal(guard.checkMessage('u2', 'copy paste', 2000).allowed, true);
  const dup = guard.checkMessage('u2', 'COPY PASTE', 3000);
  assert.equal(dup.allowed, false);
  assert.equal(dup.reason, 'duplicate');

  // Skip burst test
  assert.equal(guard.checkSkip('u3', 1000).allowed, true);
  assert.equal(guard.checkSkip('u3', 2000).allowed, true);
  assert.equal(guard.checkSkip('u3', 3000).allowed, true);
  assert.equal(guard.checkSkip('u3', 4000).allowed, false);
});

test('calculateMessageExpiry adds 30 minutes TTL accurately', () => {
  const created = new Date('2026-12-08T10:00:00.000Z');
  const expiry = calculateMessageExpiry(created);
  assert.equal(expiry.toISOString(), '2026-12-08T10:30:00.000Z');
});

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('resolveTabFriendId gives simultaneous tabs distinct IDs while persisting primary ID across restarts', () => {
  const local = createMemoryStorage();
  const tab1Session = createMemoryStorage();
  const tab2Session = createMemoryStorage();
  let seq = 0;
  const gen = () => `friend-id-generated-${String(++seq).padStart(4, '0')}`;

  const tab1 = resolveTabFriendId({
    localStorage: local,
    sessionStorage: tab1Session,
    generateId: gen,
    now: 1000,
  });
  assert.equal(tab1.ownsPrimaryLease, true);

  // Second simultaneous tab shares localStorage but gets its own distinct friendId
  const tab2 = resolveTabFriendId({
    localStorage: local,
    sessionStorage: tab2Session,
    generateId: gen,
    now: 2000,
  });
  assert.equal(tab2.ownsPrimaryLease, false);
  assert.notEqual(tab2.friendId, tab1.friendId);

  // Refreshing tab2 keeps its distinct ID
  const tab2Reload = resolveTabFriendId({
    localStorage: local,
    sessionStorage: tab2Session,
    generateId: gen,
    now: 3000,
  });
  assert.equal(tab2Reload.friendId, tab2.friendId);

  // Once tab1's lease expires, a new tab reclaims the persisted primary friendId
  const tab3Session = createMemoryStorage();
  const tab3 = resolveTabFriendId({
    localStorage: local,
    sessionStorage: tab3Session,
    generateId: gen,
    now: 20_000,
  });
  assert.equal(tab3.ownsPrimaryLease, true);
  assert.equal(tab3.friendId, tab1.friendId);
});

test('getFriendPairKey and getFriendRoomId are symmetric across both users', () => {
  const a = 'friend-alpha-0001';
  const b = 'friend-beta-00002';
  assert.equal(getFriendPairKey(a, b), getFriendPairKey(b, a));
  assert.equal(getFriendRoomId(a, b), getFriendRoomId(b, a));
  assert.ok(getFriendRoomId(a, b).startsWith('friend::'));
});
