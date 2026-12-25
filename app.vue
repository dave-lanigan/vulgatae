<template>
  <div :data-theme="theme">
    <Analytics />
    <DrawerNavigation>
      <NavBar />
      <NuxtPage />
      <Footer />
    </DrawerNavigation>
  </div>
</template>


<script setup lang="ts">
import { Analytics } from '@vercel/analytics/nuxt'

const { theme } = useThemePreference()
</script>
