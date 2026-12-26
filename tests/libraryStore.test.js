import { describe, expect, test } from 'bun:test'
import { createStorage } from 'unstorage'
import localStorageDriver from 'unstorage/drivers/localstorage'
import { createLibraryStore } from '../utils/libraryStore.js'

// What the app saved in a browser before accounts existed.
const DEVICE = {
  'vulgatae:bookmarks': JSON.stringify([{ id: '1-1-1', book: 1, chapter: 1, verse: 1, latin: 'In principio', english: 'In the beginning', savedAt: 1000 }]),
  'vulgatae:notes': JSON.stringify([{ id: '1-1-1', book: 1, chapter: 1, verse: 1, text: 'Device note', updatedAt: 1000, createdAt: 1000 }]),
  'vulgatae:readProgress': JSON.stringify([{ id: '1-1', book: 1, chapter: 1, readAt: 1000 }]),
  'vulgatae:lastReadVerse': JSON.stringify({ id: '1-1-1', book: 1, chapter: 1, verse: 1, updatedAt: 1000 }),
  'vulgatae:searchHistory': JSON.stringify(['grace']),
  'vulgatae:preferences:theme': 'vulgatae-light',
}

const ACCOUNT_LIBRARY = {
  bookmarks: [{ id: '5-5-5', book: 5, chapter: 5, verse: 5, latin: null, english: null, savedAt: 2000 }],
  notes: [{ id: '5-5-5', book: 5, chapter: 5, verse: 5, text: 'Account note', latin: null, english: null, createdAt: 2000, updatedAt: 2000 }],
  readProgress: [],
  lastReadVerse: null,
  searchHistory: [],
}

// Stands in for window.localStorage, so tests check the exact strings kept on the device.
function createLocalStorage(entries) {
  const data = new Map(Object.entries(entries))
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)) },
    removeItem: (key) => { data.delete(key) },
    contents: () => Object.fromEntries(data),
  }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

// The store with a fake device and a fake account API. Every request succeeds and library requests
// return ACCOUNT_LIBRARY, unless a test replaces `api.handle`.
function setup(options = {}) {
  const localStorage = createLocalStorage(DEVICE)
  const api = {
    requests: [],
    handle: (request) => (request.url.startsWith('/api/me/library') ? structuredClone(ACCOUNT_LIBRARY) : { ok: true }),
    saves: () => api.requests.filter((r) => !r.url.startsWith('/api/me/library')),
  }
  const store = createLibraryStore({
    storage: createStorage({ driver: localStorageDriver({ base: 'vulgatae:', localStorage }) }),
    getToken: async () => 'session-token',
    fetch: async (url, options = {}) => {
      const { headers } = options
      const request = { url, method: options.method ?? 'GET', body: options.body, user: headers['X-Library-User'], session: headers['X-Library-Session'], seq: Number(headers['X-Library-Seq']) }
      api.requests.push(request)
      return api.handle(request)
    },
    ...options,
  })
  // The device library's own keys, leaving out the merge markers.
  const deviceData = () => Object.fromEntries(Object.entries(localStorage.contents()).filter(([key]) => !key.startsWith('vulgatae:sync:')))
  return { store, api, localStorage, deviceData }
}

const texts = (notes) => notes.value.map((n) => n.text)

describe('signed out', () => {
  test('a change only adds itself to what is stored, keeping what other tabs saved', async () => {
    const { store, localStorage } = setup()
    store.activateGuest()
    store.activateGuest()
    await store.ensureLoaded()

    const otherTabNote = { id: '1-1-3', book: 1, chapter: 1, verse: 3, text: 'Other tab note', updatedAt: 1500, createdAt: 1500 }
    localStorage.setItem('vulgatae:notes', JSON.stringify([...JSON.parse(DEVICE['vulgatae:notes']), otherTabNote]))
    await store.saveNote(1, 1, 2, 'New note')

    expect(JSON.parse(localStorage.contents()['vulgatae:notes']).map((n) => n.text)).toEqual(['Device note', 'Other tab note', 'New note'])
    expect(texts(store.notes)).toEqual(['Device note', 'Other tab note', 'New note'])
  })
})

describe('signing in', () => {
  test('adds the device library to the account once and never changes it on the device', async () => {
    const { store, api, localStorage, deviceData } = setup()
    store.activateGuest()
    await store.ensureLoaded()

    store.activateAccount('user_a')
    await store.ensureLoaded()
    expect(api.requests).toHaveLength(1)
    expect(api.requests[0]).toMatchObject({ method: 'POST', url: '/api/me/library/merge', user: 'user_a' })
    expect(api.requests[0].body.bookmarks.map((b) => b.id)).toEqual(['1-1-1'])
    expect(api.requests[0].body.notes.map((n) => n.text)).toEqual(['Device note'])
    expect(store.status.mode).toBe('account')
    expect(texts(store.notes)).toEqual(['Account note'])

    await store.toggleBookmark(2, 2, 2)
    await store.saveNote(1, 1, 1, 'Edited while signed in')
    await store.markChapterRead(2, 2)
    await store.setLastReadVerse(2, 2, 2)
    await store.addSearchQuery('mercy')
    expect(api.saves().map((r) => `${r.method} ${r.url}`)).toEqual([
      'PUT /api/me/bookmarks/2-2-2',
      'PUT /api/me/notes/1-1-1',
      'PUT /api/me/progress/2-2',
      'PUT /api/me/last-read',
      'POST /api/me/search-history',
    ])
    expect(Object.keys(localStorage.contents()).sort()).toEqual([...Object.keys(DEVICE), 'vulgatae:sync:user_a'].sort())
    expect(deviceData()).toEqual(DEVICE)

    store.activateGuest()
    await store.ensureLoaded()
    expect(texts(store.notes)).toEqual(['Device note'])
    expect(deviceData()).toEqual(DEVICE)

    store.activateAccount('user_a')
    await store.ensureLoaded()
    expect(api.requests.filter((r) => r.url === '/api/me/library/merge')).toHaveLength(1)
  })

  test('changes made while the account library loads are saved to the account, not the device', async () => {
    const { store, api, deviceData } = setup()
    store.activateGuest()
    await store.ensureLoaded()
    const merge = deferred()
    api.handle = (request) => (request.url === '/api/me/library/merge' ? merge.promise : { ok: true })

    store.activateAccount('user_a')
    const adding = store.addBookmark(3, 3, 3)
    merge.resolve(structuredClone(ACCOUNT_LIBRARY))
    await adding

    expect(api.saves().map((r) => `${r.method} ${r.url}`)).toEqual(['PUT /api/me/bookmarks/3-3-3'])
    expect(store.bookmarks.value.map((b) => b.id)).toEqual(['5-5-5', '3-3-3'])
    expect(deviceData()).toEqual(DEVICE)
  })

  test("when the account can't be reached, the device library is shown and nothing is saved", async () => {
    const { store, api, deviceData } = setup()
    api.handle = () => { throw new Error('offline') }

    store.activateAccount('user_a')
    await store.ensureLoaded()
    expect(store.status.mode).toBe('fallback')
    expect(texts(store.notes)).toEqual(['Device note'])

    await store.addBookmark(3, 3, 3)
    await store.markChapterRead(3, 3)
    expect(store.bookmarks.value.map((b) => b.id)).toEqual(['1-1-1'])
    expect(store.status.notice).toBeTruthy()
    expect(api.requests).toHaveLength(1)
    expect(deviceData()).toEqual(DEVICE)
  })

  test('switching accounts mid-sign-in never adds the device library to the wrong account', async () => {
    const { store, api, localStorage } = setup()
    store.activateAccount('user_a')
    store.activateAccount('user_b')
    await store.ensureLoaded()

    expect(api.requests.map((r) => `${r.url} for ${r.user}`)).toEqual(['/api/me/library/merge for user_b'])
    expect(store.status.userId).toBe('user_b')
    expect(localStorage.contents()['vulgatae:sync:user_a']).toBeUndefined()
    expect(localStorage.contents()['vulgatae:sync:user_b']).toBeDefined()
  })

  test("signing in before the app finishes starting isn't undone by the startup fallback", async () => {
    const { store, api, deviceData } = setup({ accountDetectionTimeoutMs: 5 })
    store.activateAccount('user_a')
    store.init({ accountsEnabled: true })
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(store.status.mode).toBe('account')
    await store.addBookmark(3, 3, 3)
    expect(api.saves().map((r) => r.url)).toEqual(['/api/me/bookmarks/3-3-3'])
    expect(deviceData()).toEqual(DEVICE)
  })
})

describe('signing out', () => {
  test('a change still being saved does not touch the device library', async () => {
    const { store, api, deviceData } = setup()
    store.activateAccount('user_a')
    await store.ensureLoaded()
    const save = deferred()
    api.handle = () => save.promise

    const saving = store.saveNote(5, 5, 5, 'Edited just before signing out')
    await tick()
    expect(api.saves()).toHaveLength(1)
    store.activateGuest()
    await store.ensureLoaded()
    save.reject(new Error('signed out'))
    await saving

    expect(texts(store.notes)).toEqual(['Device note'])
    expect(deviceData()).toEqual(DEVICE)
  })

  test('a change made at the moment of signing out is not written to the device', async () => {
    const { store, deviceData } = setup()
    store.activateAccount('user_a')
    await store.ensureLoaded()

    const saving = store.saveNote(5, 5, 5, 'Edited as the user signs out')
    store.activateGuest()
    await saving
    await store.ensureLoaded()

    expect(texts(store.notes)).toEqual(['Device note'])
    expect(deviceData()).toEqual(DEVICE)
  })
})

describe('saving to the account', () => {
  test('changes are sent one at a time in order, and a failed one undoes only itself', async () => {
    const { store, api } = setup()
    store.activateAccount('user_a')
    await store.ensureLoaded()
    const first = deferred()
    api.handle = (request) => (request.url === '/api/me/notes/1-1-1' ? first.promise : { ok: true })

    const savingA = store.saveNote(1, 1, 1, 'A')
    const savingB = store.saveNote(1, 1, 2, 'B')
    await tick()
    expect(api.saves().map((r) => r.url)).toEqual(['/api/me/notes/1-1-1'])

    first.reject(new Error('server error'))
    await Promise.all([savingA, savingB])
    expect(api.saves().map((r) => r.url)).toEqual(['/api/me/notes/1-1-1', '/api/me/notes/1-1-2'])
    expect(texts(store.notes)).toEqual(['Account note', 'B'])
    expect(store.status.notice).toBeTruthy()
  })

  test('the reading position is saved right away, and the newest one wins', async () => {
    const { store, api } = setup()
    store.activateAccount('user_a')
    await store.ensureLoaded()
    const first = deferred()
    api.handle = () => first.promise

    store.setLastReadVerse(1, 1, 1)
    await tick()
    expect(api.saves().map((r) => r.body.verse)).toEqual([1])

    store.setLastReadVerse(1, 1, 2)
    const saving = store.setLastReadVerse(1, 1, 3)
    api.handle = () => ({ ok: true })
    first.resolve({ ok: true })
    await saving

    expect(api.saves().map((r) => r.body.verse)).toEqual([1, 3])
    expect(store.lastReadVerse.value.verse).toBe(3)
  })

  test('a save still in flight from before signing out and back in lands before newer ones', async () => {
    const { store, api } = setup()
    store.activateAccount('user_a')
    await store.ensureLoaded()
    const olderSave = deferred()
    const respond = api.handle
    api.handle = (request) => (request.method === 'PUT' && !olderSave.taken ? ((olderSave.taken = true), olderSave.promise) : respond(request))

    store.saveNote(5, 5, 5, 'Older edit')
    await tick()
    store.activateGuest()
    await store.ensureLoaded()
    store.activateAccount('user_a')
    const newerSave = store.saveNote(5, 5, 5, 'Newer edit')
    await tick()
    expect(api.requests.at(-1).body.text).toBe('Older edit')

    olderSave.resolve({ ok: true })
    await newerSave
    expect(api.saves().map((r) => r.body.text)).toEqual(['Older edit', 'Newer edit'])
    const [older, newer] = api.saves()
    expect(newer.session).toBe(older.session)
    expect(newer.seq).toBeGreaterThan(older.seq)
  })
})
