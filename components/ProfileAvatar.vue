<template>
  <div v-if="loading" class="skeleton aspect-square shrink-0 rounded-full" :class="sizeClass" aria-hidden="true" />
  <div v-else-if="src && !failed" class="avatar shrink-0">
    <div class="rounded-full" :class="[sizeClass, size === 'lg' ? 'ring-2 ring-base-300 ring-offset-2 ring-offset-base-100' : '']">
      <img :src="src" :alt="alt" @error="failed = true" />
    </div>
  </div>
  <div v-else class="avatar avatar-placeholder shrink-0">
    <div class="rounded-full bg-base-200 text-base-content/60" :class="sizeClass">
      <Icon name="lucide:user" :size="size === 'lg' ? 36 : 20" />
    </div>
  </div>
</template>

<script setup>
const props = defineProps({
  imageUrl: { type: String, default: '' },
  name: { type: String, default: '' },
  // 'sm' for the navbar, 'lg' for the profile page
  size: { type: String, default: 'sm' },
  loading: { type: Boolean, default: false }
})

const SIZES = {
  sm: { class: 'w-8', px: 32 },
  lg: { class: 'w-16 sm:w-20', px: 80 }
}

const sizeClass = computed(() => (SIZES[props.size] ?? SIZES.sm).class)
const alt = computed(() => (props.name ? `${props.name}'s profile photo` : 'Profile photo'))

// Clerk resizes profile images on request; ask for twice the shown size so it stays sharp on
// high-density screens.
const src = computed(() => {
  if (!props.imageUrl) return ''
  const px = String((SIZES[props.size] ?? SIZES.sm).px * 2)
  try {
    const url = new URL(props.imageUrl)
    url.searchParams.set('width', px)
    url.searchParams.set('height', px)
    url.searchParams.set('fit', 'crop')
    return url.toString()
  } catch {
    return props.imageUrl
  }
})

const failed = ref(false)
watch(src, () => { failed.value = false })
</script>
