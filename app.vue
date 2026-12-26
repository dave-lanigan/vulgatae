<template>
  <div :data-theme="theme">
    <DrawerNavigation>
      <NavBar />
      <NuxtPage />
      <Footer />
    </DrawerNavigation>
    <Analytics />
    <LibrarySync v-if="accountsEnabled" />
  </div>
</template>


<script setup>
import { Analytics } from '@vercel/analytics/nuxt'

const { theme } = useThemePreference()
const { public: { accountsEnabled } } = useRuntimeConfig()
</script>
