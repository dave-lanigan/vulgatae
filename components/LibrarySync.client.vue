<template>
  <div v-if="status.notice" class="toast toast-end toast-bottom z-[10000]">
    <div role="alert" class="alert alert-warning shadow-lg text-sm max-w-sm">
      <Icon name="lucide:cloud-off" size="18" />
      <span>{{ status.notice }}</span>
      <button class="btn btn-ghost btn-xs" @click="status.notice = null">Dismiss</button>
    </div>
  </div>
</template>

<script setup>
// Points the library composables at the account library while signed in and at this device's
// library while signed out.
const { isLoaded, isSignedIn, userId, getToken } = useAuth()
const status = useLibraryStatus()

setLibraryAuthTokenGetter(() => getToken.value())

// Wait for hydration so the first client render matches the server's (empty) library.
const hydrated = ref(false)
onNuxtReady(() => { hydrated.value = true })

function syncWithAuth() {
  if (!hydrated.value || !isLoaded.value) return
  if (isSignedIn.value && userId.value) {
    activateAccountLibrary(userId.value)
  } else {
    activateGuestLibrary()
  }
}

// While the account can't be reached the device library is shown read-only, so try again when it may
// be reachable.
function retryAccountLibrary() {
  if (status.mode === 'fallback' && !status.syncing && isSignedIn.value && userId.value) {
    activateAccountLibrary(userId.value)
  }
}

let noticeTimer = null
watch(() => status.notice, (notice) => {
  clearTimeout(noticeTimer)
  if (notice) {
    noticeTimer = setTimeout(() => {
      if (status.notice === notice) status.notice = null
    }, 8000)
  }
})

watch([hydrated, isLoaded, isSignedIn, userId], syncWithAuth, { immediate: true })

onMounted(() => {
  window.addEventListener('online', retryAccountLibrary)
  window.addEventListener('focus', retryAccountLibrary)
})

onBeforeUnmount(() => {
  clearTimeout(noticeTimer)
  window.removeEventListener('online', retryAccountLibrary)
  window.removeEventListener('focus', retryAccountLibrary)
})
</script>
