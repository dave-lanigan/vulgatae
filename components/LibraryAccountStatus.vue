<template>
  <div class="flex items-center gap-3 p-4 rounded-lg bg-transparent border-2 border-[#f3f4f6]">
    <template v-if="status.mode === 'account'">
      <Icon name="lucide:cloud-check" size="22" class="text-success shrink-0" />
      <div class="flex-1 min-w-0">
        <p class="text-sm font-semibold text-base-content/80">Saved to your account</p>
        <p class="text-xs text-base-content/50">Your bookmarks, notes, and progress are available wherever you sign in.</p>
      </div>
    </template>

    <template v-else-if="status.mode === 'fallback' && !status.syncing">
      <Icon name="lucide:cloud-off" size="22" class="text-warning shrink-0" />
      <div class="flex-1 min-w-0">
        <p class="text-sm font-semibold text-base-content/80">Couldn't reach your account</p>
        <p class="text-xs text-base-content/50">Showing the library saved on this device. Changes can't be saved until your account is back.</p>
      </div>
      <button class="btn btn-outline btn-sm" @click="retry">Retry</button>
    </template>

    <template v-else-if="status.mode === 'pending' || status.syncing || isSignedIn">
      <span class="loading loading-spinner loading-sm text-primary shrink-0" />
      <p class="text-sm text-base-content/60">Loading your library…</p>
    </template>

    <template v-else>
      <Icon name="lucide:hard-drive" size="22" class="text-base-content/40 shrink-0" />
      <div class="flex-1 min-w-0">
        <p class="text-sm font-semibold text-base-content/80">Saved on this device only</p>
        <p class="text-xs text-base-content/50">Sign in and everything saved here is added to your account.</p>
      </div>
      <SignInButton mode="modal">
        <button class="btn btn-primary btn-sm">Sign in</button>
      </SignInButton>
    </template>
  </div>
</template>

<script setup>
const status = useLibraryStatus()
const { isSignedIn, userId } = useAuth()

function retry() {
  if (userId.value) activateAccountLibrary(userId.value)
}
</script>
