import { createStorage } from 'unstorage'
import localStorageDriver from 'unstorage/drivers/localstorage'
import { createLibraryStore } from '~/utils/libraryStore'

// The library composables show this device's library (localStorage, `vulgatae:*` keys) while signed
// out and the account library (Turso, via /api/me/*) while signed in. utils/libraryStore.js does the
// switching and keeps the device library from ever being overwritten by it.
let storage = null

function getStorage() {
  if (!storage) {
    storage = createStorage({
      driver: localStorageDriver({ base: 'vulgatae:' })
    })
  }
  return storage
}

// ── Keys ──────────────────────────────────────────────────────
const KEYS = {
  theme: 'preferences:theme'
}

let getAuthToken = async () => null

const library = createLibraryStore({
  storage: {
    getItem: (key) => getStorage().getItem(key),
    setItem: (key, value) => getStorage().setItem(key, value)
  },
  fetch: (url, options) => $fetch(url, options),
  getToken: () => getAuthToken()
})

// Library changes only happen in the browser.
function clientOnly(fn) {
  return (...args) => (import.meta.client ? fn(...args) : Promise.resolve())
}

// ── Account switching (used by LibrarySync) ─────────────────

export function initLibrary(options) {
  if (import.meta.client) library.init(options)
}

export function setLibraryAuthTokenGetter(getter) {
  getAuthToken = getter
}

export function useLibraryStatus() {
  return library.status
}

export const activateGuestLibrary = clientOnly(library.activateGuest)
export const activateAccountLibrary = clientOnly(library.activateAccount)

// ── Bookmarks ─────────────────────────────────────────────────

export function useBookmarks() {
  return {
    bookmarks: library.bookmarks,
    addBookmark: clientOnly(library.addBookmark),
    removeBookmark: clientOnly(library.removeBookmark),
    toggleBookmark: clientOnly(library.toggleBookmark),
    isBookmarked: library.isBookmarked,
    load: clientOnly(library.ensureLoaded)
  }
}

// ── Reading Progress ──────────────────────────────────────────

export function useReadingProgress() {
  return {
    readChapters: library.readChapters,
    markChapterRead: clientOnly(library.markChapterRead),
    isChapterRead: library.isChapterRead,
    load: clientOnly(library.ensureLoaded)
  }
}

// ── Last Read Verse ─────────────────────────────────────────

export function useLastReadVerse() {
  return {
    lastReadVerse: library.lastReadVerse,
    setLastReadVerse: clientOnly(library.setLastReadVerse),
    clearLastReadVerse: clientOnly(library.clearLastReadVerse),
    load: clientOnly(library.ensureLoaded)
  }
}

// ── Search History ────────────────────────────────────────────

export function useSearchHistory() {
  return {
    history: library.searchHistory,
    addSearchQuery: clientOnly(library.addSearchQuery),
    clearHistory: clientOnly(library.clearHistory),
    load: clientOnly(library.ensureLoaded)
  }
}

// ── Notes ─────────────────────────────────────────────────────

export function useNotes() {
  return {
    notes: library.notes,
    saveNote: clientOnly(library.saveNote),
    removeNote: clientOnly(library.removeNote),
    getNote: library.getNote,
    hasNote: library.hasNote,
    load: clientOnly(library.ensureLoaded)
  }
}

// ── Theme Preference ──────────────────────────────────────────

export function useThemePreference() {
  const theme = useState('theme', () => 'vulgatae-light')

  async function load() {
    if (!import.meta.client) return
    const stored = await getStorage().getItem(KEYS.theme)
    if (stored) {
      theme.value = stored
    }
  }

  async function setTheme(newTheme) {
    theme.value = newTheme
    if (!import.meta.client) return
    await getStorage().setItem(KEYS.theme, newTheme)
  }

  if (import.meta.client) {
    load()
  }

  return { theme, setTheme, load }
}
