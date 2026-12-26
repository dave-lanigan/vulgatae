// Decides which parts of this device's library still need to be sent to an account. Every version of a
// device entry has a fingerprint; the server records the fingerprints it has merged (see
// server/utils/userLibrary.js) and never merges one twice, so an entry deleted from the account isn't
// added back. This device also keeps a marker of what it has sent, only to avoid sending it again.
// Fingerprints don't depend on the clock being right.

const MARKER_VERSION = 1

function textHash(text) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

// Prefixed by type so fingerprints are unique across a whole library.
export const entryFingerprint = {
  bookmarks: (b) => `b:${b?.id}@${b?.savedAt}`,
  notes: (n) => `n:${n?.id}@${n?.updatedAt}#${textHash(String(n?.text ?? ''))}`,
  readProgress: (p) => `p:${p?.id}@${p?.readAt}`,
  lastReadVerse: (l) => `l:${l?.id}@${l?.updatedAt}`,
  searchHistory: (query) => `s:${query}`,
}

export function buildDeviceDelta(device, marker) {
  const sent = new Set(marker?.version === MARKER_VERSION ? marker.sent : [])
  const notSent = (type) => (item) => !sent.has(entryFingerprint[type](item))

  const snapshot = {
    bookmarks: device.bookmarks.filter(notSent('bookmarks')),
    notes: device.notes.filter(notSent('notes')),
    readProgress: device.readProgress.filter(notSent('readProgress')),
    lastReadVerse: device.lastReadVerse && notSent('lastReadVerse')(device.lastReadVerse) ? device.lastReadVerse : null,
    searchHistory: device.searchHistory.filter(notSent('searchHistory')),
  }

  const isEmpty = snapshot.bookmarks.length === 0
    && snapshot.notes.length === 0
    && snapshot.readProgress.length === 0
    && !snapshot.lastReadVerse
    && snapshot.searchHistory.length === 0

  return { snapshot, isEmpty }
}

export function createSyncMarker(device) {
  return {
    version: MARKER_VERSION,
    sent: [
      ...device.bookmarks.map(entryFingerprint.bookmarks),
      ...device.notes.map(entryFingerprint.notes),
      ...device.readProgress.map(entryFingerprint.readProgress),
      ...(device.lastReadVerse ? [entryFingerprint.lastReadVerse(device.lastReadVerse)] : []),
      ...device.searchHistory.map(entryFingerprint.searchHistory),
    ],
  }
}
