/**
 * Reference payload verification suite for VitaChow Firestore Security Rules.
 * Evaluates the Dirty Dozen payloads against the hardened schema constraints.
 */

export const DIRTY_DOZEN_PAYLOADS = [
  { name: 'Unauthenticated read', auth: null, path: '/users/userA', op: 'get' },
  { name: 'Cross-tenant read', auth: { uid: 'userB', email_verified: true }, path: '/users/userA', op: 'get' },
  { name: 'Unverified email write', auth: { uid: 'userA', email_verified: false }, path: '/users/userA', op: 'create' },
  { name: 'Shadow field injection', path: '/users/userA', data: { isAdmin: true } },
  { name: 'Owner UID spoofing', path: '/users/userA', data: { ownerId: 'userB' } },
  { name: 'Immutable createdAt mutation', path: '/users/userA', op: 'update', data: { createdAt: '1999-01-01' } },
  { name: 'Forged updatedAt timestamp', path: '/users/userA', op: 'update', data: { updatedAt: '2020-01-01' } },
  { name: 'Path / ID poisoning', path: '/users/userA', data: { activeCharacterId: 'a'.repeat(500) } },
  { name: 'Unbounded unlockedCosmetics', path: '/users/userA', data: { unlockedCosmetics: new Array(105).fill('cos_1') } },
  { name: 'Invalid dateId format', path: '/users/userA/dayLogs/invalid-date', data: { date: 'invalid-date' } },
  { name: 'XP cap bypass', path: '/users/userA/dayLogs/2026-12-07', data: { xpEarnedToday: 99999, coinsAwarded: 500 } },
  { name: 'Negative numeric poisoning', path: '/users/userA', data: { coins: -1000 } },
];
