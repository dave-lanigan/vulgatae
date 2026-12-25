<template>
  <div :data-theme="theme">
    <DrawerNavigation>
      <NavBar />
      <NuxtPage />
      <Footer />
    </DrawerNavigation>
    <Analytics />
  </div>
</template>


<script setup>
import { Analytics } from '@vercel/analytics/nuxt'

const { theme } = useThemePreference()
</script>
