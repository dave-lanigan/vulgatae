<template>
  <ProfileCard :title="title" :subtitle="subtitle" :loading="loadingUser">
    <template #avatar>
      <ProfileAvatar size="lg" :image-url="user?.imageUrl || ''" :name="displayName" :loading="loadingUser" />
    </template>

    <template #actions>
      <button v-if="user" class="btn btn-outline btn-primary btn-sm" @click="openAccount">
        <Icon name="lucide:user-pen" size="16" />
        Manage account
      </button>
      <template v-else-if="!loadingUser">
        <SignInButton mode="modal">
          <button class="btn btn-primary btn-sm">Sign in</button>
        </SignInButton>
        <SignUpButton mode="modal">
          <button class="btn btn-outline btn-primary btn-sm">Create account</button>
        </SignUpButton>
      </template>
    </template>
  </ProfileCard>
</template>

<script setup>
// The profile card for the signed-in Clerk user, or a sign-in prompt when signed out. Only rendered
// when accounts are enabled.
const { isSignedIn } = useAuth()
const { user } = useUser()
const clerk = useClerk()

const loadingUser = computed(() => isSignedIn.value === true && !user.value)
const email = computed(() => user.value?.primaryEmailAddress?.emailAddress || '')
const displayName = computed(() => user.value?.fullName || user.value?.username || email.value)

const title = computed(() => (user.value ? displayName.value || 'Your account' : 'Not signed in'))
const subtitle = computed(() => {
  if (user.value) return email.value !== title.value ? email.value : ''
  return 'Sign in to keep your library in your account and read on any device.'
})

// Clerk's account window, where the user changes their photo, name, email, and password.
function openAccount() {
  clerk.value?.openUserProfile()
}
</script>
