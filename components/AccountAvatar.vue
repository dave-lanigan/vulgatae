<template>
  <ProfileAvatar
    :image-url="user?.imageUrl || ''"
    :name="user?.fullName || ''"
    :size="size"
    :loading="isSignedIn === true && !user"
  />
</template>

<script setup>
// The signed-in user's profile photo from Clerk. Only rendered when accounts are enabled; shows a
// placeholder while signed out and a skeleton until Clerk has loaded the user.
defineProps({
  size: { type: String, default: 'sm' }
})

const { isSignedIn } = useAuth()
const { user } = useUser()
</script>
