<template>
  <div class="space-y-8">
    <AccountSettings v-if="accountsEnabled" />

    <section>
      <h2 class="text-sm font-bold tracking-wide uppercase text-base-content/50 mb-2 px-1">Library</h2>
      <ul class="list rounded-box border-2 border-[#f3f4f6]">
        <LibraryAccountStatus v-if="accountsEnabled" />
        <li v-else class="list-row items-center">
          <Icon name="lucide:hard-drive" size="22" class="text-base-content/40" />
          <div>
            <div class="font-semibold text-base-content/80">Saved on this device</div>
            <div class="text-xs text-base-content/50">Your bookmarks, notes, and progress are kept in this browser.</div>
          </div>
        </li>

        <li class="list-row items-center">
          <Icon name="lucide:history" size="22" class="text-base-content/40" />
          <div>
            <div class="font-semibold text-base-content/80">Search history</div>
            <div class="text-xs text-base-content/50">
              {{ history.length === 1 ? '1 recent search' : history.length ? `${history.length} recent searches` : 'No recent searches' }}
            </div>
          </div>
          <button class="btn btn-outline btn-sm" :disabled="!canChange || history.length === 0" @click="askToClearHistory">
            Clear
          </button>
        </li>

        <li class="list-row items-center">
          <Icon name="lucide:rotate-ccw" size="22" class="text-base-content/40" />
          <div>
            <div class="font-semibold text-base-content/80">Reading position</div>
            <div class="text-xs text-base-content/50">
              {{ lastReadVerse ? `Continue Reading opens ${readingPosition}` : 'Continue Reading starts at Genesis 1:1' }}
            </div>
          </div>
          <button class="btn btn-outline btn-sm" :disabled="!canChange || !lastReadVerse" @click="askToResetPosition">
            Reset
          </button>
        </li>

        <li class="list-row items-center">
          <Icon name="lucide:download" size="22" class="text-base-content/40" />
          <div>
            <div class="font-semibold text-base-content/80">Download your library</div>
            <div class="text-xs text-base-content/50">A copy of your bookmarks, notes, and reading progress as a JSON file.</div>
          </div>
          <button class="btn btn-outline btn-sm" :disabled="!libraryReady" @click="downloadLibrary">
            Download
          </button>
        </li>
      </ul>
    </section>

    <!-- Confirmation before clearing anything -->
    <dialog ref="confirmDialog" class="modal">
      <div class="modal-box">
        <h3 class="font-bold text-lg">{{ pending?.title }}</h3>
        <p class="py-4 text-base-content/70">{{ pending?.message }}</p>
        <div class="modal-action">
          <button class="btn btn-ghost" @click="closeConfirm">Cancel</button>
          <button class="btn btn-error" @click="confirm">{{ pending?.action }}</button>
        </div>
      </div>
      <form method="dialog" class="modal-backdrop">
        <button>close</button>
      </form>
    </dialog>
  </div>
</template>

<script setup>
const { public: { accountsEnabled } } = useRuntimeConfig()

const status = useLibraryStatus()
const { bookmarks } = useBookmarks()
const { notes } = useNotes()
const { readChapters } = useReadingProgress()
const { lastReadVerse, clearLastReadVerse } = useLastReadVerse()
const { history, clearHistory } = useSearchHistory()
const { bookTitle } = useBookTitles()

const libraryReady = computed(() => status.mode !== 'pending' && !status.syncing)
// The library can't be changed while it loads, or while the account can't be reached.
const canChange = computed(() => libraryReady.value && (status.mode === 'guest' || status.mode === 'account'))
const inAccount = computed(() => status.mode === 'account')

const readingPosition = computed(() => {
  const position = lastReadVerse.value
  return position ? `${bookTitle(position.book)} ${position.chapter}:${position.verse}` : ''
})

// ── Confirmation ──────────────────────────────────────────────

const confirmDialog = ref(null)
const pending = ref(null)

function ask(request) {
  pending.value = request
  confirmDialog.value?.showModal()
}

function closeConfirm() {
  confirmDialog.value?.close()
}

async function confirm() {
  const run = pending.value?.run
  closeConfirm()
  await run?.()
}

function askToClearHistory() {
  ask({
    title: 'Clear search history?',
    message: inAccount.value
      ? 'This removes your recent searches from your account. Searches saved in this browser while signed out are not affected.'
      : 'This removes the recent searches saved in this browser.',
    action: 'Clear history',
    run: clearHistory
  })
}

function askToResetPosition() {
  ask({
    title: 'Reset reading position?',
    message: inAccount.value
      ? 'Continue Reading will start from Genesis 1:1 again wherever you sign in.'
      : 'Continue Reading on this device will start from Genesis 1:1 again.',
    action: 'Reset',
    run: clearLastReadVerse
  })
}

// ── Download ──────────────────────────────────────────────────

function downloadLibrary() {
  const library = {
    app: 'vulgatae.com',
    exportedAt: new Date().toISOString(),
    savedIn: inAccount.value ? 'account' : 'device',
    bookmarks: bookmarks.value,
    notes: notes.value,
    readingProgress: readChapters.value,
    continueReading: lastReadVerse.value,
    searchHistory: history.value
  }
  const blob = new Blob([JSON.stringify(library, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `vulgatae-library-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>
