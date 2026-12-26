import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import {
  USER_LIBRARY_SCHEMA,
  addUserSearchQuery,
  deleteUserBookmark,
  deleteUserNote,
  mergeDeviceLibrary,
  readUserLibrary,
  sanitizeDeviceSnapshot,
  upsertUserBookmark,
  upsertUserNote,
} from '../server/utils/userLibrary.js'
import { buildDeviceDelta, createSyncMarker } from '#shared/utils/libraryDelta.js'

const USER = 'user_test'
const NOW = 1_800_000_000_000

// In-memory SQLite behind the same `batch()` contract as the Turso driver.
async function createDb() {
  const sqlite = new Database(':memory:')
  const db = {
    async batch(statements, mode) {
      const run = () => statements.map((statement) => {
        const { sql, args = [] } = typeof statement === 'string' ? { sql: statement } : statement
        return { rows: sqlite.query(sql).all(...args) }
      })
      return mode ? sqlite.transaction(run)() : run()
    },
  }
  await db.batch(USER_LIBRARY_SCHEMA)
  return db
}

async function merge(db, device, now = NOW) {
  await mergeDeviceLibrary(db, USER, sanitizeDeviceSnapshot(device, now), now)
  return readUserLibrary(db, USER)
}

const bookmark = (verse, savedAt) => ({
  id: `1-1-${verse}`, book: 1, chapter: 1, verse, latin: 'In principio', english: 'In the beginning', savedAt,
})
const note = (verse, text, updatedAt) => ({ id: `1-1-${verse}`, book: 1, chapter: 1, verse, text, createdAt: updatedAt, updatedAt })
const progress = (chapter, readAt) => ({ id: `1-${chapter}`, book: 1, chapter, readAt })
const notesById = (library) => Object.fromEntries(library.notes.map((n) => [n.id, n.text]))
// Where a signed-in change falls among the changes from one running copy of the app.
const order = (seq, { sessionId = 'tab-a-session', now = NOW } = {}) => ({ sessionId, seq, now })

describe('merging a device library into an account', () => {
  test('copies everything into an empty account', async () => {
    const db = await createDb()
    const library = await merge(db, {
      bookmarks: [bookmark(1, NOW - 50)],
      notes: [note(2, 'Fiat lux', NOW - 40)],
      readProgress: [progress(1, NOW - 30)],
      lastReadVerse: { book: 1, chapter: 1, verse: 3, updatedAt: NOW - 20 },
      searchHistory: ['grace', 'light'],
    })

    expect(library.bookmarks).toEqual([bookmark(1, NOW - 50)])
    expect(notesById(library)).toEqual({ '1-1-2': 'Fiat lux' })
    expect(library.readProgress).toEqual([progress(1, NOW - 30)])
    expect(library.lastReadVerse).toMatchObject({ id: '1-1-3', book: 1, chapter: 1, verse: 3 })
    expect(library.searchHistory).toEqual(['grace', 'light'])
  })

  test('never removes or replaces bookmarks and progress the account already has', async () => {
    const db = await createDb()
    await merge(db, { bookmarks: [bookmark(1, NOW - 100)], readProgress: [progress(1, NOW - 100)] })

    const library = await merge(db, {
      bookmarks: [bookmark(2, NOW - 10), { ...bookmark(1, NOW - 5), latin: 'changed' }],
      readProgress: [progress(2, NOW - 10), progress(1, NOW - 5)],
    })

    expect(library.bookmarks).toEqual([bookmark(1, NOW - 100), bookmark(2, NOW - 10)])
    expect(library.readProgress).toEqual([progress(1, NOW - 100), progress(2, NOW - 10)])
  })

  test('keeps the most recently edited note and reading position', async () => {
    const db = await createDb()
    await merge(db, {
      notes: [note(1, 'account, older', NOW - 100), note(2, 'account, newer', NOW - 10)],
      lastReadVerse: { book: 1, chapter: 1, verse: 1, updatedAt: NOW - 100 },
    })

    const library = await merge(db, {
      notes: [note(1, 'device, newer', NOW - 50), note(2, 'device, older', NOW - 60)],
      lastReadVerse: { book: 1, chapter: 2, verse: 5, updatedAt: NOW - 50 },
    })
    expect(notesById(library)).toEqual({ '1-1-1': 'device, newer', '1-1-2': 'account, newer' })
    expect(library.lastReadVerse).toMatchObject({ book: 1, chapter: 2, verse: 5 })

    const afterOlderDevice = await merge(db, { lastReadVerse: { book: 2, chapter: 1, verse: 1, updatedAt: NOW - 70 } })
    expect(afterOlderDevice.lastReadVerse).toMatchObject({ book: 1, chapter: 2, verse: 5 })
  })

  test('an edit made while signed in replaces the note even if another clock ran ahead', async () => {
    const db = await createDb()
    await merge(db, { notes: [note(1, 'from a fast clock', NOW - 10)] })

    await upsertUserNote(db, USER, note(1, 'just edited', NOW - 500), order(1))

    expect(notesById(await readUserLibrary(db, USER))).toEqual({ '1-1-1': 'just edited' })
  })

  test('puts device searches first and keeps the history capped at 20', async () => {
    const db = await createDb()
    for (let i = 0; i < 20; i++) await addUserSearchQuery(db, USER, `account ${i}`, order(i + 1, { now: NOW - 1000 + i }))

    const library = await merge(db, { searchHistory: ['device a', 'account 19', 'device b'] })

    expect(library.searchHistory).toHaveLength(20)
    expect(library.searchHistory.slice(0, 4)).toEqual(['device a', 'account 19', 'device b', 'account 18'])
    expect(library.searchHistory).not.toContain('account 0')
  })

  test('drops unusable entries instead of failing the merge', async () => {
    const db = await createDb()
    const library = await merge(db, {
      bookmarks: [bookmark(1, NOW - 5), { book: 99, chapter: 1, verse: 1 }, { book: 1, chapter: 'x', verse: 1 }, null],
      notes: [{ book: 1, chapter: 1, verse: 2, text: 42 }],
      searchHistory: ['  ', 'ok', 7],
    })

    expect(library.bookmarks.map((b) => b.id)).toEqual(['1-1-1'])
    expect(library.notes).toEqual([])
    expect(library.searchHistory).toEqual(['ok'])
    expect(sanitizeDeviceSnapshot({ bookmarks: 'not a list' }, NOW)).toBeNull()
  })

  test('merging the same device library twice changes nothing', async () => {
    const db = await createDb()
    const device = {
      bookmarks: [bookmark(1, NOW - 5)],
      notes: [note(1, 'Fiat lux', NOW - 5)],
      readProgress: [progress(1, NOW - 5)],
      lastReadVerse: { book: 1, chapter: 1, verse: 1, updatedAt: NOW - 5 },
      searchHistory: ['grace'],
    }

    const first = await merge(db, device)
    expect(await merge(db, device)).toEqual(first)
  })

  test('an entry merged once is not added back after being deleted from the account', async () => {
    const db = await createDb()
    const device = { bookmarks: [bookmark(1, NOW - 50), bookmark(2, NOW - 40)], notes: [note(3, 'Fiat lux', NOW - 30)] }
    await merge(db, device)
    await deleteUserBookmark(db, USER, '1-1-1', order(1))
    await deleteUserNote(db, USER, '1-1-3', order(2))

    // The same entries sent again, e.g. because the first response was lost.
    const library = await merge(db, device)
    expect(library.bookmarks.map((b) => b.id)).toEqual(['1-1-2'])
    expect(library.notes).toEqual([])
  })
})

describe('changes made while signed in', () => {
  test('a change that reaches the server after a newer one from the same app is ignored', async () => {
    const db = await createDb()
    // Change 1 timed out on the device, which then sent change 2; change 1 still arrives, last.
    await upsertUserNote(db, USER, note(1, 'newer', NOW), order(2))
    await upsertUserNote(db, USER, note(1, 'older', NOW), order(1))
    // A save that arrives after the delete that followed it doesn't bring the bookmark back.
    await upsertUserBookmark(db, USER, bookmark(2, NOW), order(3))
    await deleteUserBookmark(db, USER, '1-1-2', order(5))
    await upsertUserBookmark(db, USER, bookmark(2, NOW), order(4))

    const library = await readUserLibrary(db, USER)
    expect(notesById(library)).toEqual({ '1-1-1': 'newer' })
    expect(library.bookmarks).toEqual([])

    // Another tab or device numbers its changes separately.
    await upsertUserNote(db, USER, note(1, 'from another device', NOW), order(1, { sessionId: 'tab-b-session' }))
    expect(notesById(await readUserLibrary(db, USER))).toEqual({ '1-1-1': 'from another device' })
  })
})

describe('choosing which device entries to merge', () => {
  const device = {
    bookmarks: [bookmark(1, 100), bookmark(2, 300)],
    notes: [note(1, 'unchanged', 100), note(2, 'first draft', 300)],
    readProgress: [progress(1, 100)],
    lastReadVerse: { id: '1-2-1', book: 1, chapter: 2, verse: 1, updatedAt: 300 },
    searchHistory: ['old search'],
  }

  test('sends the whole device library the first time', () => {
    const { snapshot, isEmpty } = buildDeviceDelta(device, null)
    expect(isEmpty).toBe(false)
    expect(snapshot).toEqual(device)
  })

  test('afterwards sends only entries that are new or changed, whatever their timestamps', () => {
    const marker = createSyncMarker(device)
    expect(buildDeviceDelta(device, marker).isEmpty).toBe(true)

    // The clock went backwards: these are older than everything already merged, but new.
    const later = {
      bookmarks: [...device.bookmarks, bookmark(3, 50)],
      notes: [note(1, 'unchanged', 100), note(2, 'edited', 300)],
      readProgress: [...device.readProgress, progress(2, 50)],
      lastReadVerse: { id: '1-3-1', book: 1, chapter: 3, verse: 1, updatedAt: 50 },
      searchHistory: ['new search', 'old search'],
    }
    const { snapshot } = buildDeviceDelta(later, marker)
    expect(snapshot.bookmarks.map((b) => b.id)).toEqual(['1-1-3'])
    expect(snapshot.notes.map((n) => n.text)).toEqual(['edited'])
    expect(snapshot.readProgress.map((p) => p.id)).toEqual(['1-2'])
    expect(snapshot.lastReadVerse).toEqual(later.lastReadVerse)
    expect(snapshot.searchHistory).toEqual(['new search'])
  })

  test('an entry already merged is not sent again, even with a timestamp in the future', () => {
    const futureBookmark = { bookmarks: [bookmark(1, NOW * 2)], notes: [], readProgress: [], lastReadVerse: null, searchHistory: [] }
    expect(buildDeviceDelta(futureBookmark, createSyncMarker(futureBookmark)).isEmpty).toBe(true)
  })
})
