import { reactive, shallowRef } from 'vue'
import { buildDeviceDelta, createSyncMarker } from '#shared/utils/libraryDelta.js'

// The library shown in the app is either this device's library (localStorage) or, while signed in, the
// user's account library (Turso, via /api/me/*). Rules that keep the device library safe:
// - Device writes apply one change to what is stored right now (never to what's in memory), one at a
//   time, and only while the device library is the one shown and the user is signed out.
// - While signed in, nothing is written to the device; it is only read, to add its entries to the account.
// - Every change is bound to the library that was shown when it was made and never lands in another.

// Keys (under the `vulgatae:` prefix) the device library has used since before accounts existed.
const DEVICE_KEYS = {
  bookmarks: 'bookmarks',
  notes: 'notes',
  readProgress: 'readProgress',
  lastReadVerse: 'lastReadVerse',
  searchHistory: 'searchHistory'
}

const MAX_SEARCH_HISTORY = 20
const NO_CHANGE = Symbol('no change')

const NOTICES = {
  unreachable: "Couldn't reach your account, so this device's library is shown and changes can't be saved for now.",
  readOnly: "Couldn't reach your account, so that change wasn't saved. Please try again in a moment.",
  saveFailed: "Couldn't save that change to your account. Please try again."
}

class SupersededError extends Error {
  constructor() {
    super('The library changed before this request was sent.')
  }
}

const verseId = (book, chapter, verse) => `${book}-${chapter}-${verse}`
const asList = (value) => (Array.isArray(value) ? value : [])
const asEntry = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : null)

function emptyLibrary() {
  return { bookmarks: [], notes: [], readProgress: [], lastReadVerse: null, searchHistory: [] }
}

function withTimeout(promise, ms, message) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// A view is one library being shown: 'guest' (the device library), 'account', or 'fallback' (the
// device library shown read-only because the signed-in account can't be reached). `ready` resolves when
// the view's library has loaded, or when another view replaces it first.
function createView(mode, userId) {
  let wake
  const view = {
    mode,
    userId,
    isReady: false,
    ready: new Promise((resolve) => { wake = resolve }),
    lastRead: { pending: null, sending: null }
  }
  view.markReady = () => {
    view.isReady = true
    wake()
  }
  view.release = wake
  return view
}

export function createLibraryStore({
  storage,
  fetch,
  getToken,
  accountDetectionTimeoutMs = 5000,
  tokenTimeoutMs = 8000,
  requestTimeoutMs = 30000
}) {
  // Shallow refs: every change replaces the whole list, and undoing a change relies on finding its exact
  // entry object again, which deep refs would hide behind reactive proxies.
  const bookmarks = shallowRef([])
  const notes = shallowRef([])
  const readChapters = shallowRef([])
  const lastReadVerse = shallowRef(null)
  const searchHistory = shallowRef([])
  const status = reactive({ mode: 'pending', userId: null, syncing: false, notice: null })

  const stateFor = {
    bookmarks,
    notes,
    readProgress: readChapters,
    lastReadVerse,
    searchHistory
  }

  let view = createView('pending', null)
  let deviceQueue = Promise.resolve()

  // ── Views ───────────────────────────────────────────────────

  function startView(mode, userId) {
    const previous = view
    view = createView(mode, userId)
    previous.release()
    return view
  }

  function show(v, library) {
    if (view !== v) return
    bookmarks.value = asList(library?.bookmarks)
    notes.value = asList(library?.notes)
    readChapters.value = asList(library?.readProgress)
    lastReadVerse.value = asEntry(library?.lastReadVerse)
    searchHistory.value = asList(library?.searchHistory)
    status.mode = v.mode
    status.userId = v.userId
    status.syncing = false
    v.markReady()
  }

  async function ensureLoaded() {
    while (!view.isReady) await view.ready
  }

  // Runs `action` with the library being shown once it has loaded. `action` starts in the same tick as
  // that check, so the library can't change between the check and the start of the change.
  async function withReadyView(action) {
    while (!view.isReady) await view.ready
    return action(view)
  }

  function init({ accountsEnabled }) {
    if (!accountsEnabled) {
      activateGuest()
      return
    }
    // If Clerk can't load (offline, blocked), show the device library rather than nothing. Only the
    // initial pending view is ever replaced, never a library that Clerk has already chosen.
    if (view.mode !== 'pending') return
    const initial = view
    setTimeout(() => {
      if (view === initial) activateGuest()
    }, accountDetectionTimeoutMs)
  }

  function activateGuest() {
    if (view.mode === 'guest') return view.ready
    const v = startView('guest', null)
    loadDeviceInto(v)
    return v.ready
  }

  function activateAccount(userId) {
    if (view.mode === 'account' && view.userId === userId) return view.ready
    const v = startView('account', userId)
    status.syncing = true
    loadAccountInto(v)
    return v.ready
  }

  // ── Device library ──────────────────────────────────────────

  // Device reads and writes run one at a time, so each one sees the result of the one before.
  function enqueueDevice(task) {
    const run = deviceQueue.then(task)
    deviceQueue = run.catch(() => {})
    return run
  }

  async function readDevice() {
    const [storedBookmarks, storedNotes, storedProgress, storedLastRead, storedSearches] = await Promise.all([
      storage.getItem(DEVICE_KEYS.bookmarks),
      storage.getItem(DEVICE_KEYS.notes),
      storage.getItem(DEVICE_KEYS.readProgress),
      storage.getItem(DEVICE_KEYS.lastReadVerse),
      storage.getItem(DEVICE_KEYS.searchHistory)
    ])
    return {
      bookmarks: asList(storedBookmarks),
      notes: asList(storedNotes),
      readProgress: asList(storedProgress),
      lastReadVerse: asEntry(storedLastRead),
      searchHistory: asList(storedSearches)
    }
  }

  function loadDeviceInto(v) {
    return enqueueDevice(readDevice).then(
      (library) => show(v, library),
      (error) => {
        console.error("[library] Couldn't read this device's library:", error)
        show(v, emptyLibrary())
      }
    )
  }

  // Applies one change to what is stored on this device right now, so a device write can only ever make
  // the change it was asked for, whatever is in memory.
  function updateDevice(v, name, update) {
    const isList = name !== 'lastReadVerse'
    return enqueueDevice(async () => {
      const stored = await storage.getItem(DEVICE_KEYS[name])
      if (isList && stored != null && !Array.isArray(stored)) {
        console.warn(`[library] Left "${name}" on this device untouched because it holds unexpected data.`)
        return
      }
      const current = isList ? asList(stored) : asEntry(stored)
      const next = update(current)
      if (next !== NO_CHANGE) await storage.setItem(DEVICE_KEYS[name], next)
      if (view === v) stateFor[name].value = next === NO_CHANGE ? current : next
    })
  }

  // ── Account library ─────────────────────────────────────────

  function markerKey(userId) {
    return `sync:${userId}`
  }

  // Requests for an account go out one at a time in the order they were made, even across signing out
  // and back in. Each is numbered (per running copy of the app) so the server can also ignore one that
  // arrives after a newer one, e.g. after this side stopped waiting for it.
  const accountQueues = new Map()
  const sessionId = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  let lastSeq = 0

  function send(v, url, options = {}) {
    const run = (accountQueues.get(v.userId) ?? Promise.resolve()).then(async () => {
      const token = await withTimeout(Promise.resolve(getToken()), tokenTimeoutMs, 'Timed out waiting for a session token.')
      // Checked once it's this request's turn, so nothing is sent for a library that is no longer
      // shown, such as one for an account that was just signed out of.
      if (view !== v) throw new SupersededError()
      if (!token) throw new Error('Not signed in.')
      return fetch(url, {
        ...options,
        timeout: requestTimeoutMs,
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Library-User': v.userId,
          'X-Library-Session': sessionId,
          'X-Library-Seq': String(++lastSeq)
        }
      })
    })
    accountQueues.set(v.userId, run.catch(() => {}))
    return run
  }

  // Adds this device's new or changed entries to the account (merge rules are in
  // server/utils/userLibrary.js) and returns the account library.
  async function loadAccountLibrary(v) {
    let device = null
    let marker = null
    try {
      // Queued behind pending device writes, so changes made just before signing in are included.
      ({ device, marker } = await enqueueDevice(async () => ({
        device: await readDevice(),
        marker: await storage.getItem(markerKey(v.userId))
      })))
    } catch (error) {
      console.warn("[library] Couldn't read this device's library, so nothing was added from it:", error)
    }
    if (!device) return send(v, '/api/me/library')

    const { snapshot, isEmpty } = buildDeviceDelta(device, marker)
    if (isEmpty) return send(v, '/api/me/library')

    const library = await send(v, '/api/me/library/merge', { method: 'POST', body: snapshot })
    try {
      // Only spares sending these entries again; the server skips anything it has already merged.
      await storage.setItem(markerKey(v.userId), createSyncMarker(device))
    } catch (error) {
      console.warn("[library] Couldn't record what was sent, so it will be sent again next time:", error)
    }
    return library
  }

  async function loadAccountInto(v) {
    try {
      const library = await loadAccountLibrary(v)
      if (view !== v) return
      status.notice = null
      show(v, library)
    } catch (error) {
      if (view !== v) return
      console.error("[library] Couldn't load your account library:", error)
      status.notice = NOTICES.unreachable
      loadDeviceInto(startView('fallback', v.userId))
    }
  }

  // Account changes show right away and are sent in order (see send); if one can't be saved, only that
  // change is undone.
  async function sendChange(v, url, options, undo, { silent = false } = {}) {
    try {
      await send(v, url, options)
    } catch (error) {
      if (view !== v || error instanceof SupersededError) return
      undo()
      console.error("[library] Couldn't save to your account:", error)
      if (!silent) status.notice = NOTICES.saveFailed
    }
  }

  // The reading position changes on every verse tap. It is saved right away, one save at a time, and a
  // save that starts after another finishes sends the latest position.
  function sendLastRead(v, request) {
    v.lastRead.pending = request
    if (v.lastRead.sending) return v.lastRead.sending
    v.lastRead.sending = (async () => {
      while (v.lastRead.pending) {
        const next = v.lastRead.pending
        v.lastRead.pending = null
        try {
          // keepalive lets the save finish if the tab is closing.
          await send(v, '/api/me/last-read', { ...next, keepalive: true })
        } catch (error) {
          if (!(error instanceof SupersededError)) console.warn("[library] Couldn't save your reading position:", error)
        }
      }
      v.lastRead.sending = null
    })()
    return v.lastRead.sending
  }

  // While the account can't be reached the device library is shown read-only.
  function rejectWhileUnreachable({ silent = false } = {}) {
    if (!silent) status.notice = NOTICES.readOnly
  }

  // ── Bookmarks ───────────────────────────────────────────────

  function bookmarkEntry(book, chapter, verse, meta) {
    return { id: verseId(book, chapter, verse), book, chapter, verse, ...meta, savedAt: Date.now() }
  }

  function changeBookmark(id, entry, want) {
    return withReadyView((v) => {
      if (v.mode === 'guest') {
        return updateDevice(v, 'bookmarks', (list) => {
          const has = list.some((b) => b?.id === id)
          const add = want === 'add' || (want === 'toggle' && !has)
          if (add) return has ? NO_CHANGE : [...list, entry]
          return has ? list.filter((b) => b?.id !== id) : NO_CHANGE
        })
      }
      if (v.mode !== 'account') return rejectWhileUnreachable()

      const existing = bookmarks.value.find((b) => b.id === id)
      if (want === 'add' || (want === 'toggle' && !existing)) {
        if (existing) return
        bookmarks.value = [...bookmarks.value, entry]
        return sendChange(v, `/api/me/bookmarks/${id}`, { method: 'PUT', body: entry }, () => {
          bookmarks.value = bookmarks.value.filter((b) => b !== entry)
        })
      }
      if (!existing) return
      bookmarks.value = bookmarks.value.filter((b) => b !== existing)
      return sendChange(v, `/api/me/bookmarks/${id}`, { method: 'DELETE' }, () => {
        if (!bookmarks.value.some((b) => b.id === id)) bookmarks.value = [...bookmarks.value, existing]
      })
    })
  }

  function addBookmark(book, chapter, verse, meta = {}) {
    const entry = bookmarkEntry(book, chapter, verse, meta)
    return changeBookmark(entry.id, entry, 'add')
  }

  function removeBookmark(book, chapter, verse) {
    return changeBookmark(verseId(book, chapter, verse), null, 'remove')
  }

  function toggleBookmark(book, chapter, verse, meta = {}) {
    const entry = bookmarkEntry(book, chapter, verse, meta)
    return changeBookmark(entry.id, entry, 'toggle')
  }

  function isBookmarked(book, chapter, verse) {
    const id = verseId(book, chapter, verse)
    return bookmarks.value.some((b) => b.id === id)
  }

  // ── Reading progress ────────────────────────────────────────

  function markChapterRead(book, chapter) {
    const id = `${book}-${chapter}`
    const entry = { id, book, chapter, readAt: Date.now() }
    return withReadyView((v) => {
      if (v.mode === 'guest') {
        return updateDevice(v, 'readProgress', (list) => (list.some((r) => r?.id === id) ? NO_CHANGE : [...list, entry]))
      }
      if (v.mode !== 'account') return rejectWhileUnreachable({ silent: true })
      if (readChapters.value.some((r) => r.id === id)) return
      readChapters.value = [...readChapters.value, entry]
      return sendChange(v, `/api/me/progress/${id}`, { method: 'PUT', body: entry }, () => {
        readChapters.value = readChapters.value.filter((r) => r !== entry)
      }, { silent: true })
    })
  }

  function isChapterRead(book, chapter) {
    const id = `${book}-${chapter}`
    return readChapters.value.some((r) => r.id === id)
  }

  // ── Last read verse ─────────────────────────────────────────

  function setLastReadVerse(book, chapter, verse, meta = {}) {
    const entry = { id: verseId(book, chapter, verse), book, chapter, verse, ...meta, updatedAt: Date.now() }
    return withReadyView((v) => {
      if (v.mode === 'guest') return updateDevice(v, 'lastReadVerse', () => entry)
      if (v.mode !== 'account') return rejectWhileUnreachable({ silent: true })
      lastReadVerse.value = entry
      return sendLastRead(v, { method: 'PUT', body: entry })
    })
  }

  function clearLastReadVerse() {
    return withReadyView((v) => {
      if (v.mode === 'guest') return updateDevice(v, 'lastReadVerse', (current) => (current ? null : NO_CHANGE))
      if (v.mode !== 'account') return rejectWhileUnreachable()
      lastReadVerse.value = null
      return sendLastRead(v, { method: 'DELETE' })
    })
  }

  // ── Search history ──────────────────────────────────────────

  function addSearchQuery(query) {
    const trimmed = String(query ?? '').trim()
    if (!trimmed) return Promise.resolve()
    const add = (list) => [trimmed, ...list.filter((q) => q !== trimmed)].slice(0, MAX_SEARCH_HISTORY)
    return withReadyView((v) => {
      if (v.mode === 'guest') return updateDevice(v, 'searchHistory', add)
      if (v.mode !== 'account') return rejectWhileUnreachable({ silent: true })
      const previous = searchHistory.value
      const next = add(previous)
      searchHistory.value = next
      return sendChange(v, '/api/me/search-history', { method: 'POST', body: { query: trimmed } }, () => {
        if (searchHistory.value === next) searchHistory.value = previous
      }, { silent: true })
    })
  }

  function clearHistory() {
    return withReadyView((v) => {
      if (v.mode === 'guest') return updateDevice(v, 'searchHistory', (list) => (list.length > 0 ? [] : NO_CHANGE))
      if (v.mode !== 'account') return rejectWhileUnreachable()
      const previous = searchHistory.value
      const next = []
      searchHistory.value = next
      return sendChange(v, '/api/me/search-history', { method: 'DELETE' }, () => {
        if (searchHistory.value === next) searchHistory.value = previous
      })
    })
  }

  // ── Notes ───────────────────────────────────────────────────

  function saveNote(book, chapter, verse, text, meta = {}) {
    const id = verseId(book, chapter, verse)
    const now = Date.now()
    const build = (existing) => ({ id, book, chapter, verse, text, ...meta, createdAt: existing?.createdAt ?? now, updatedAt: now })
    return withReadyView((v) => {
      if (v.mode === 'guest') {
        return updateDevice(v, 'notes', (list) => {
          const index = list.findIndex((n) => n?.id === id)
          const entry = build(list[index])
          return index >= 0 ? list.map((n, i) => (i === index ? entry : n)) : [...list, entry]
        })
      }
      if (v.mode !== 'account') return rejectWhileUnreachable()

      const previous = notes.value.find((n) => n.id === id) || null
      const entry = build(previous)
      notes.value = previous ? notes.value.map((n) => (n === previous ? entry : n)) : [...notes.value, entry]
      return sendChange(v, `/api/me/notes/${id}`, { method: 'PUT', body: entry }, () => {
        if (!notes.value.includes(entry)) return
        notes.value = previous
          ? notes.value.map((n) => (n === entry ? previous : n))
          : notes.value.filter((n) => n !== entry)
      })
    })
  }

  function removeNote(book, chapter, verse) {
    const id = verseId(book, chapter, verse)
    return withReadyView((v) => {
      if (v.mode === 'guest') {
        return updateDevice(v, 'notes', (list) => (list.some((n) => n?.id === id) ? list.filter((n) => n?.id !== id) : NO_CHANGE))
      }
      if (v.mode !== 'account') return rejectWhileUnreachable()

      const existing = notes.value.find((n) => n.id === id)
      if (!existing) return
      notes.value = notes.value.filter((n) => n !== existing)
      return sendChange(v, `/api/me/notes/${id}`, { method: 'DELETE' }, () => {
        if (!notes.value.some((n) => n.id === id)) notes.value = [...notes.value, existing]
      })
    })
  }

  function getNote(book, chapter, verse) {
    const id = verseId(book, chapter, verse)
    return notes.value.find((n) => n.id === id) || null
  }

  function hasNote(book, chapter, verse) {
    const id = verseId(book, chapter, verse)
    return notes.value.some((n) => n.id === id)
  }

  return {
    status,
    bookmarks,
    notes,
    readChapters,
    lastReadVerse,
    searchHistory,
    init,
    activateGuest,
    activateAccount,
    ensureLoaded,
    addBookmark,
    removeBookmark,
    toggleBookmark,
    isBookmarked,
    markChapterRead,
    isChapterRead,
    setLastReadVerse,
    clearLastReadVerse,
    addSearchQuery,
    clearHistory,
    saveNote,
    removeNote,
    getNote,
    hasNote
  }
}
