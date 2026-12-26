<template>
  <section>
    <h2 class="text-sm font-bold tracking-wide uppercase text-base-content/50 mb-2 px-1">Account</h2>
    <ul class="list rounded-box border-2 border-[#f3f4f6]">
      <template v-if="user">
        <li class="list-row items-center">
          <AccountAvatar />
          <div>
            <div class="font-semibold text-base-content/80">Profile</div>
            <div class="text-xs text-base-content/50">Photo, name, email, and password</div>
          </div>
          <button class="btn btn-outline btn-sm" @click="openAccount">Manage</button>
        </li>
        <li class="list-row items-center">
          <Icon name="lucide:log-out" size="22" class="text-base-content/40" />
          <div class="min-w-0">
            <div class="font-semibold text-base-content/80">Sign out</div>
            <div class="text-xs text-base-content/50 break-all">Signed in as {{ email || displayName }}</div>
          </div>
          <SignOutButton redirect-url="/user?tab=settings">
            <button class="btn btn-outline btn-error btn-sm">Sign out</button>
          </SignOutButton>
        </li>
      </template>

      <li v-else-if="loadingUser" class="list-row items-center" aria-hidden="true">
        <div class="skeleton size-8 rounded-full" />
        <div class="space-y-2">
          <div class="skeleton h-4 w-24" />
          <div class="skeleton h-3 w-48 max-w-full" />
        </div>
      </li>

      <li v-else class="list-row items-center">
        <Icon name="lucide:log-in" size="22" class="text-base-content/40" />
        <div>
          <div class="font-semibold text-base-content/80">Not signed in</div>
          <div class="text-xs text-base-content/50">Sign in to keep your library in your account and read on any device.</div>
        </div>
        <SignInButton mode="modal">
          <button class="btn btn-primary btn-sm">Sign in</button>
        </SignInButton>
      </li>
    </ul>
  </section>
</template>

<script setup>
// Account settings for the Clerk user. Only rendered when accounts are enabled.
const { isSignedIn } = useAuth()
const { user } = useUser()
const clerk = useClerk()

const loadingUser = computed(() => isSignedIn.value === true && !user.value)
const email = computed(() => user.value?.primaryEmailAddress?.emailAddress || '')
const displayName = computed(() => user.value?.fullName || user.value?.username || '')

function openAccount() {
  clerk.value?.openUserProfile()
}
</script>
