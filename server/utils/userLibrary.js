// Account library storage for signed-in users. Everything here works on any `db` with a libSQL-style
// `batch(statements, mode)`, so the SQL can be tested against plain SQLite.

import { entryFingerprint } from '#shared/utils/libraryDelta.js'

export const LIBRARY_LIMITS = {
  maxBook: 73,
  maxChapterOrVerse: 999,
  snippetLength: 300,
  noteLength: 50_000,
  queryLength: 1_000,
  searchHistory: 20,
  mergeItems: 10_000,
}

export const USER_LIBRARY_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS user_bookmarks (
    user_id TEXT NOT NULL,
    verse_key TEXT NOT NULL,
    book INTEGER NOT NULL,
    chapter INTEGER NOT NULL,
    verse INTEGER NOT NULL,
    latin TEXT,
    english TEXT,
    saved_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, verse_key)
  )`,
  `CREATE TABLE IF NOT EXISTS user_notes (
    user_id TEXT NOT NULL,
    verse_key TEXT NOT NULL,
    book INTEGER NOT NULL,
    chapter INTEGER NOT NULL,
    verse INTEGER NOT NULL,
    text TEXT NOT NULL,
    latin TEXT,
    english TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, verse_key)
  )`,
  `CREATE TABLE IF NOT EXISTS user_reading_progress (
    user_id TEXT NOT NULL,
    chapter_key TEXT NOT NULL,
    book INTEGER NOT NULL,
    chapter INTEGER NOT NULL,
    read_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, chapter_key)
  )`,
  `CREATE TABLE IF NOT EXISTS user_last_read (
    user_id TEXT PRIMARY KEY,
    book INTEGER NOT NULL,
    chapter INTEGER NOT NULL,
    verse INTEGER NOT NULL,
    latin TEXT,
    english TEXT,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_search_history (
    user_id TEXT NOT NULL,
    query TEXT NOT NULL,
    searched_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, query)
  )`,
  // Fingerprints (shared/utils/libraryDelta.js) of the device entries already merged into each account.
  `CREATE TABLE IF NOT EXISTS user_merged_entries (
    user_id TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    merged_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, fingerprint)
  )`,
  // The last change number applied from each running copy of the app (see applyInOrder).
  `CREATE TABLE IF NOT EXISTS user_write_sessions (
    user_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    last_seq INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, session_id)
  )`,
]

// ── Validation ────────────────────────────────────────────────

function toInt(value, max) {
  const number = Number(value)
  return Number.isInteger(number) && number >= 1 && number <= max ? number : null
}

function toSnippet(value) {
  return typeof value === 'string' && value.length > 0
    ? value.slice(0, LIBRARY_LIMITS.snippetLength)
    : null
}

// Client clocks decide which edit is newer, but are capped at the server time so a device with a
// clock set in the future can't win every later merge.
function toTimestamp(value, now) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.min(Math.trunc(number), now) : null
}

function toVerseRef(input) {
  const book = toInt(input?.book, LIBRARY_LIMITS.maxBook)
  const chapter = toInt(input?.chapter, LIBRARY_LIMITS.maxChapterOrVerse)
  const verse = toInt(input?.verse, LIBRARY_LIMITS.maxChapterOrVerse)
  return book && chapter && verse ? { book, chapter, verse } : null
}

export function verseKey(book, chapter, verse) {
  return `${book}-${chapter}-${verse}`
}

export function chapterKey(book, chapter) {
  return `${book}-${chapter}`
}

export function parseVerseKey(value) {
  const match = /^(\d+)-(\d+)-(\d+)$/.exec(String(value ?? ''))
  const ref = match && toVerseRef({ book: match[1], chapter: match[2], verse: match[3] })
  return ref ? verseKey(ref.book, ref.chapter, ref.verse) : null
}

export function parseChapterKey(value) {
  const match = /^(\d+)-(\d+)$/.exec(String(value ?? ''))
  if (!match) return null
  const book = toInt(match[1], LIBRARY_LIMITS.maxBook)
  const chapter = toInt(match[2], LIBRARY_LIMITS.maxChapterOrVerse)
  return book && chapter ? chapterKey(book, chapter) : null
}

export function sanitizeBookmark(input, now) {
  const ref = toVerseRef(input)
  if (!ref) return null
  return {
    id: verseKey(ref.book, ref.chapter, ref.verse),
    ...ref,
    latin: toSnippet(input.latin),
    english: toSnippet(input.english),
    savedAt: toTimestamp(input.savedAt, now) ?? now,
  }
}

export function sanitizeNote(input, now) {
  const ref = toVerseRef(input)
  if (!ref || typeof input.text !== 'string' || input.text.length > LIBRARY_LIMITS.noteLength) return null
  const updatedAt = toTimestamp(input.updatedAt, now) ?? toTimestamp(input.createdAt, now) ?? now
  return {
    id: verseKey(ref.book, ref.chapter, ref.verse),
    ...ref,
    text: input.text,
    latin: toSnippet(input.latin),
    english: toSnippet(input.english),
    createdAt: Math.min(toTimestamp(input.createdAt, now) ?? updatedAt, updatedAt),
    updatedAt,
  }
}

export function sanitizeReadProgress(input, now) {
  const book = toInt(input?.book, LIBRARY_LIMITS.maxBook)
  const chapter = toInt(input?.chapter, LIBRARY_LIMITS.maxChapterOrVerse)
  if (!book || !chapter) return null
  return {
    id: chapterKey(book, chapter),
    book,
    chapter,
    readAt: toTimestamp(input.readAt, now) ?? now,
  }
}

export function sanitizeLastRead(input, now) {
  const ref = toVerseRef(input)
  if (!ref) return null
  return {
    id: verseKey(ref.book, ref.chapter, ref.verse),
    ...ref,
    latin: toSnippet(input.latin),
    english: toSnippet(input.english),
    updatedAt: toTimestamp(input.updatedAt, now) ?? now,
  }
}

export function sanitizeSearchQuery(value) {
  if (typeof value !== 'string') return null
  const query = value.trim()
  return query.length > 0 && query.length <= LIBRARY_LIMITS.queryLength ? query : null
}

function dedupeById(items, pick) {
  const byId = new Map()
  for (const item of items) {
    const current = byId.get(item.id)
    byId.set(item.id, current ? pick(current, item) : item)
  }
  return [...byId.values()]
}

// Validates the device library sent for merging. Unusable entries are dropped rather than failing the
// whole merge, since a device can hold data written by older versions of the app. Each entry keeps the
// fingerprint of the device entry it came from.
export function sanitizeDeviceSnapshot(input, now) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null

  const lists = {}
  for (const name of ['bookmarks', 'notes', 'readProgress', 'searchHistory']) {
    const list = input[name] ?? []
    if (!Array.isArray(list) || list.length > LIBRARY_LIMITS.mergeItems) return null
    lists[name] = list
  }

  const clean = (type, item, sanitize) => {
    const entry = sanitize(item, now)
    return entry && { ...entry, fingerprint: entryFingerprint[type](item) }
  }
  const cleanList = (type, sanitize) => lists[type].map((item) => clean(type, item, sanitize)).filter(Boolean)

  return {
    bookmarks: dedupeById(cleanList('bookmarks', sanitizeBookmark), (current) => current),
    notes: dedupeById(cleanList('notes', sanitizeNote), (current, next) =>
      next.updatedAt > current.updatedAt ? next : current
    ),
    readProgress: dedupeById(cleanList('readProgress', sanitizeReadProgress), (current, next) =>
      next.readAt < current.readAt ? next : current
    ),
    lastReadVerse: input.lastReadVerse ? clean('lastReadVerse', input.lastReadVerse, sanitizeLastRead) : null,
    searchHistory: [...new Set(lists.searchHistory.map(sanitizeSearchQuery).filter(Boolean))]
      .slice(0, LIBRARY_LIMITS.searchHistory),
  }
}

// ── SQL ───────────────────────────────────────────────────────

// Stays under SQLite's historical 999 bound-parameter limit.
const MAX_SQL_VARIABLES = 900

const BOOKMARK_COLUMNS = ['user_id', 'verse_key', 'book', 'chapter', 'verse', 'latin', 'english', 'saved_at']
const NOTE_COLUMNS = ['user_id', 'verse_key', 'book', 'chapter', 'verse', 'text', 'latin', 'english', 'created_at', 'updated_at']
const PROGRESS_COLUMNS = ['user_id', 'chapter_key', 'book', 'chapter', 'read_at']
const LAST_READ_COLUMNS = ['user_id', 'book', 'chapter', 'verse', 'latin', 'english', 'updated_at']
const SEARCH_COLUMNS = ['user_id', 'query', 'searched_at']

const KEEP_EXISTING = 'ON CONFLICT DO NOTHING'

const NOTE_SET = 'text = excluded.text, latin = excluded.latin, english = excluded.english, updated_at = excluded.updated_at'
const NOTE_OVERWRITE = `ON CONFLICT (user_id, verse_key) DO UPDATE SET ${NOTE_SET}`
const NOTE_NEWEST_WINS = `ON CONFLICT (user_id, verse_key) DO UPDATE SET ${NOTE_SET},
  created_at = MIN(user_notes.created_at, excluded.created_at)
  WHERE excluded.updated_at > user_notes.updated_at`

const LAST_READ_SET = 'book = excluded.book, chapter = excluded.chapter, verse = excluded.verse, latin = excluded.latin, english = excluded.english, updated_at = excluded.updated_at'
const LAST_READ_OVERWRITE = `ON CONFLICT (user_id) DO UPDATE SET ${LAST_READ_SET}`
const LAST_READ_NEWEST_WINS = `${LAST_READ_OVERWRITE} WHERE excluded.updated_at > user_last_read.updated_at`

const SEARCH_KEEP_LATEST = 'ON CONFLICT (user_id, query) DO UPDATE SET searched_at = MAX(user_search_history.searched_at, excluded.searched_at)'

function insertRows(table, columns, rows, conflictClause) {
  const statements = []
  const rowsPerStatement = Math.max(1, Math.floor(MAX_SQL_VARIABLES / columns.length))
  const placeholders = `(${columns.map(() => '?').join(', ')})`
  for (let start = 0; start < rows.length; start += rowsPerStatement) {
    const chunk = rows.slice(start, start + rowsPerStatement)
    statements.push({
      sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${chunk.map(() => placeholders).join(', ')} ${conflictClause}`,
      args: chunk.flat(),
    })
  }
  return statements
}

const bookmarkRow = (userId, b) => [userId, b.id, b.book, b.chapter, b.verse, b.latin, b.english, b.savedAt]
const noteRow = (userId, n) => [userId, n.id, n.book, n.chapter, n.verse, n.text, n.latin, n.english, n.createdAt, n.updatedAt]
const progressRow = (userId, p) => [userId, p.id, p.book, p.chapter, p.readAt]
const lastReadRow = (userId, l) => [userId, l.book, l.chapter, l.verse, l.latin, l.english, l.updatedAt]

function trimSearchHistory(userId) {
  return {
    sql: `DELETE FROM user_search_history WHERE user_id = ? AND query NOT IN (
      SELECT query FROM user_search_history WHERE user_id = ? ORDER BY searched_at DESC LIMIT ?
    )`,
    args: [userId, userId, LIBRARY_LIMITS.searchHistory],
  }
}

// Inserts one device entry unless its fingerprint was already merged into this account. The SELECT's
// WHERE clause also keeps SQLite from misreading the upsert clause that follows.
function insertUnlessMerged(table, columns, userId, row, fingerprint, conflictClause) {
  return {
    sql: `INSERT INTO ${table} (${columns.join(', ')}) SELECT ${columns.map(() => '?').join(', ')}
      WHERE NOT EXISTS (SELECT 1 FROM user_merged_entries WHERE user_id = ? AND fingerprint = ?) ${conflictClause}`,
    args: [...row, userId, fingerprint],
  }
}

// Merge rules: bookmarks and reading progress are only added; for notes and the reading position the
// most recently edited version wins; device searches go first in the history, capped like on device.
// An entry already merged once is skipped, so merging again (for example after a lost response, or from
// another tab) never adds back something deleted from the account since.
export function buildMergeStatements(userId, snapshot, now) {
  const searches = snapshot.searchHistory.map((query, index) => ({
    row: [userId, query, now - index],
    fingerprint: entryFingerprint.searchHistory(query),
  }))
  const statements = [
    ...snapshot.bookmarks.map((b) => insertUnlessMerged('user_bookmarks', BOOKMARK_COLUMNS, userId, bookmarkRow(userId, b), b.fingerprint, KEEP_EXISTING)),
    ...snapshot.notes.map((n) => insertUnlessMerged('user_notes', NOTE_COLUMNS, userId, noteRow(userId, n), n.fingerprint, NOTE_NEWEST_WINS)),
    ...snapshot.readProgress.map((p) => insertUnlessMerged('user_reading_progress', PROGRESS_COLUMNS, userId, progressRow(userId, p), p.fingerprint, KEEP_EXISTING)),
    ...searches.map((s) => insertUnlessMerged('user_search_history', SEARCH_COLUMNS, userId, s.row, s.fingerprint, SEARCH_KEEP_LATEST)),
  ]
  if (snapshot.lastReadVerse) {
    const l = snapshot.lastReadVerse
    statements.push(insertUnlessMerged('user_last_read', LAST_READ_COLUMNS, userId, lastReadRow(userId, l), l.fingerprint, LAST_READ_NEWEST_WINS))
  }
  if (searches.length > 0) statements.push(trimSearchHistory(userId))

  const fingerprints = [
    ...snapshot.bookmarks, ...snapshot.notes, ...snapshot.readProgress, ...searches,
    ...(snapshot.lastReadVerse ? [snapshot.lastReadVerse] : []),
  ].map((entry) => [userId, entry.fingerprint, now])
  statements.push(...insertRows('user_merged_entries', ['user_id', 'fingerprint', 'merged_at'], fingerprints, KEEP_EXISTING))
  return statements
}

export async function mergeDeviceLibrary(db, userId, snapshot, now) {
  const statements = buildMergeStatements(userId, snapshot, now)
  if (statements.length > 0) await db.batch(statements, 'immediate')
}

export async function readUserLibrary(db, userId) {
  const [bookmarks, notes, progress, lastRead, searches] = await db.batch([
    { sql: 'SELECT verse_key, book, chapter, verse, latin, english, saved_at FROM user_bookmarks WHERE user_id = ? ORDER BY saved_at, verse_key', args: [userId] },
    { sql: 'SELECT verse_key, book, chapter, verse, text, latin, english, created_at, updated_at FROM user_notes WHERE user_id = ? ORDER BY updated_at, verse_key', args: [userId] },
    { sql: 'SELECT chapter_key, book, chapter, read_at FROM user_reading_progress WHERE user_id = ? ORDER BY read_at, chapter_key', args: [userId] },
    { sql: 'SELECT book, chapter, verse, latin, english, updated_at FROM user_last_read WHERE user_id = ?', args: [userId] },
    { sql: 'SELECT query FROM user_search_history WHERE user_id = ? ORDER BY searched_at DESC, query LIMIT ?', args: [userId, LIBRARY_LIMITS.searchHistory] },
  ])

  const last = lastRead.rows[0]
  return {
    bookmarks: bookmarks.rows.map((row) => ({
      id: row.verse_key, book: row.book, chapter: row.chapter, verse: row.verse,
      latin: row.latin, english: row.english, savedAt: row.saved_at,
    })),
    notes: notes.rows.map((row) => ({
      id: row.verse_key, book: row.book, chapter: row.chapter, verse: row.verse, text: row.text,
      latin: row.latin, english: row.english, createdAt: row.created_at, updatedAt: row.updated_at,
    })),
    readProgress: progress.rows.map((row) => ({
      id: row.chapter_key, book: row.book, chapter: row.chapter, readAt: row.read_at,
    })),
    lastReadVerse: last
      ? {
          id: verseKey(last.book, last.chapter, last.verse), book: last.book, chapter: last.chapter, verse: last.verse,
          latin: last.latin, english: last.english, updatedAt: last.updated_at,
        }
      : null,
    searchHistory: searches.rows.map((row) => row.query),
  }
}

// ── Single changes made while signed in ───────────────────────

// Each running copy of the app numbers its changes in the order they're made. A change applies only if
// no later-numbered change from the same copy has already been applied, so a request that reaches the
// server late (say, after the app gave up waiting and sent a newer change) can't undo a newer change.
// The check runs in the same transaction as the change.
const WRITE_ORDER_TTL_MS = 7 * 24 * 60 * 60 * 1000
const CLAIMED = 'EXISTS (SELECT 1 FROM user_write_sessions WHERE user_id = ? AND session_id = ? AND last_seq = ?)'

export function sanitizeWriteOrder(sessionId, seq) {
  const session = typeof sessionId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(sessionId) ? sessionId : null
  const number = Number(seq)
  return session && Number.isSafeInteger(number) && number > 0 ? { sessionId: session, seq: number } : null
}

// `order` is { sessionId, seq, now }; each statement's SQL must end its WHERE clause with CLAIMED.
function applyInOrder(db, userId, order, statements) {
  const claimedArgs = [userId, order.sessionId, order.seq]
  return db.batch([
    {
      sql: `INSERT INTO user_write_sessions (user_id, session_id, last_seq, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id, session_id) DO UPDATE SET last_seq = excluded.last_seq, updated_at = excluded.updated_at
        WHERE excluded.last_seq > user_write_sessions.last_seq`,
      args: [userId, order.sessionId, order.seq, order.now],
    },
    ...statements.map(({ sql, args }) => ({ sql, args: [...args, ...claimedArgs] })),
    { sql: 'DELETE FROM user_write_sessions WHERE user_id = ? AND updated_at < ?', args: [userId, order.now - WRITE_ORDER_TTL_MS] },
  ], 'immediate')
}

function insertInOrder(table, columns, row, conflictClause) {
  return {
    sql: `INSERT INTO ${table} (${columns.join(', ')}) SELECT ${columns.map(() => '?').join(', ')} WHERE ${CLAIMED} ${conflictClause}`,
    args: row,
  }
}

export function upsertUserBookmark(db, userId, bookmark, order) {
  return applyInOrder(db, userId, order, [insertInOrder('user_bookmarks', BOOKMARK_COLUMNS, bookmarkRow(userId, bookmark), KEEP_EXISTING)])
}

export function deleteUserBookmark(db, userId, key, order) {
  return applyInOrder(db, userId, order, [{ sql: `DELETE FROM user_bookmarks WHERE user_id = ? AND verse_key = ? AND ${CLAIMED}`, args: [userId, key] }])
}

export function upsertUserNote(db, userId, note, order) {
  return applyInOrder(db, userId, order, [insertInOrder('user_notes', NOTE_COLUMNS, noteRow(userId, note), NOTE_OVERWRITE)])
}

export function deleteUserNote(db, userId, key, order) {
  return applyInOrder(db, userId, order, [{ sql: `DELETE FROM user_notes WHERE user_id = ? AND verse_key = ? AND ${CLAIMED}`, args: [userId, key] }])
}

export function insertUserReadProgress(db, userId, progress, order) {
  return applyInOrder(db, userId, order, [insertInOrder('user_reading_progress', PROGRESS_COLUMNS, progressRow(userId, progress), KEEP_EXISTING)])
}

export function upsertUserLastRead(db, userId, lastRead, order) {
  return applyInOrder(db, userId, order, [insertInOrder('user_last_read', LAST_READ_COLUMNS, lastReadRow(userId, lastRead), LAST_READ_OVERWRITE)])
}

export function deleteUserLastRead(db, userId, order) {
  return applyInOrder(db, userId, order, [{ sql: `DELETE FROM user_last_read WHERE user_id = ? AND ${CLAIMED}`, args: [userId] }])
}

export function addUserSearchQuery(db, userId, query, order) {
  const trim = trimSearchHistory(userId)
  return applyInOrder(db, userId, order, [
    insertInOrder('user_search_history', SEARCH_COLUMNS, [userId, query, order.now], SEARCH_KEEP_LATEST),
    { sql: `${trim.sql} AND ${CLAIMED}`, args: trim.args },
  ])
}

export function clearUserSearchHistory(db, userId, order) {
  return applyInOrder(db, userId, order, [{ sql: `DELETE FROM user_search_history WHERE user_id = ? AND ${CLAIMED}`, args: [userId] }])
}
