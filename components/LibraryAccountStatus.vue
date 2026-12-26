<template>
  <li class="list-row items-center">
    <template v-if="status.mode === 'account'">
      <Icon name="lucide:cloud-check" size="22" class="text-success" />
      <div>
        <div class="font-semibold text-base-content/80">Saved to your account</div>
        <div class="text-xs text-base-content/50">Your bookmarks, notes, and progress are available wherever you sign in.</div>
      </div>
    </template>

    <template v-else-if="status.mode === 'fallback' && !status.syncing">
      <Icon name="lucide:cloud-off" size="22" class="text-warning" />
      <div>
        <div class="font-semibold text-base-content/80">Couldn't reach your account</div>
        <div class="text-xs text-base-content/50">Showing the library saved on this device. Changes can't be saved until your account is back.</div>
      </div>
      <button class="btn btn-outline btn-sm" @click="retry">Retry</button>
    </template>

    <template v-else-if="status.mode === 'pending' || status.syncing || isSignedIn">
      <span class="loading loading-spinner loading-sm text-primary" />
      <div class="text-sm text-base-content/60">Loading your library…</div>
    </template>

    <template v-else>
      <Icon name="lucide:hard-drive" size="22" class="text-base-content/40" />
      <div>
        <div class="font-semibold text-base-content/80">Saved on this device only</div>
        <div class="text-xs text-base-content/50">Sign in and everything saved here is added to your account.</div>
      </div>
    </template>
  </li>
</template>

<script setup>
// Where the library is saved; a row of the settings list. Only rendered when accounts are enabled.
const status = useLibraryStatus()
const { isSignedIn, userId } = useAuth()

function retry() {
  if (userId.value) activateAccountLibrary(userId.value)
}
</script>
