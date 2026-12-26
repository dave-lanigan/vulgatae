<template>
  <div class="min-h-screen">

    <!-- Top bar matching other pages -->
    <div class="pt-4 pb-4 bg-white shadow-md">
      <div class="mx-auto flex items-center justify-between w-full max-w-screen-lg px-4">
        <NuxtLink to="/" class="btn btn-ghost text-xs sm:text-sm">
          <Icon name="material-symbols:arrow-back" size="20" />
          <span class="hidden sm:inline">Home</span>
        </NuxtLink>
        <h1 class="font-bold text-xl text-center">Your Profile</h1>
        <div class="w-16" /> <!-- spacer -->
      </div>
    </div>

    <!-- Who's reading -->
    <div class="mx-auto max-w-screen-lg px-4 mt-6">
      <AccountProfileCard v-if="accountsEnabled" />
      <ProfileCard v-else title="Your library" subtitle="Everything you save is kept in this browser." />
    </div>

    <!-- Library / Settings -->
    <div class="mx-auto max-w-screen-lg px-4 mt-6">
      <div role="tablist" class="tabs tabs-border">
        <NuxtLink
          v-for="item in sections"
          :key="item.key"
          role="tab"
          class="tab gap-2"
          :class="{ 'tab-active': section === item.key }"
          :aria-selected="section === item.key"
          :to="{ query: item.key === 'library' ? {} : { tab: item.key } }"
          replace
        >
          <Icon :name="item.icon" size="16" />
          {{ item.label }}
        </NuxtLink>
      </div>
    </div>

    <div class="mx-auto max-w-screen-lg px-4 py-6">
      <ProfileLibrary v-show="section === 'library'" />
      <ProfileSettings v-show="section === 'settings'" />
    </div>
  </div>
</template>

<script setup>
const route = useRoute()
const { public: { accountsEnabled } } = useRuntimeConfig()

const sections = [
  { key: 'library', label: 'Library', icon: 'lucide:library' },
  { key: 'settings', label: 'Settings', icon: 'lucide:settings' }
]

const section = computed(() => (route.query.tab === 'settings' ? 'settings' : 'library'))

useHead({
  title: computed(() => (section.value === 'settings' ? 'Settings – Vulgatae' : 'Your Library – Vulgatae'))
})
</script>
