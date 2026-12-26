<template>
  <section class="card bg-base-100 border-2 border-[#f3f4f6]">
    <div class="card-body p-5 sm:p-6 gap-5">
      <div class="flex flex-col sm:flex-row sm:items-center gap-4">
        <div class="flex items-center gap-4 flex-1 min-w-0">
          <slot name="avatar">
            <ProfileAvatar size="lg" />
          </slot>
          <div class="flex-1 min-w-0 space-y-1">
            <div v-if="loading" class="space-y-2" aria-hidden="true">
              <div class="skeleton h-6 w-40" />
              <div class="skeleton h-4 w-56 max-w-full" />
            </div>
            <template v-else>
              <h2 class="text-xl sm:text-2xl font-bold font-serif text-primary truncate">{{ title }}</h2>
              <p v-if="subtitle" class="text-sm text-base-content/60 break-words">{{ subtitle }}</p>
            </template>
            <span class="badge badge-sm gap-1 mt-1" :class="storage.class">
              <Icon :name="storage.icon" size="12" :class="{ 'animate-spin': storage.spin }" />
              {{ storage.label }}
            </span>
          </div>
        </div>
        <div v-if="$slots.actions" class="flex flex-wrap gap-2 sm:justify-end">
          <slot name="actions" />
        </div>
      </div>

      <div class="grid grid-cols-3 rounded-box bg-base-200/60 divide-x divide-base-300">
        <div v-for="stat in stats" :key="stat.label" class="px-2 py-3 text-center">
          <div class="text-2xl sm:text-3xl font-bold font-serif text-primary leading-none">
            {{ libraryReady ? stat.value : '–' }}
          </div>
          <div class="text-xs text-base-content/60 mt-1">{{ stat.label }}</div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
defineProps({
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  loading: { type: Boolean, default: false }
})

const status = useLibraryStatus()
const { bookmarks } = useBookmarks()
const { notes } = useNotes()
const { readChapters } = useReadingProgress()

const libraryReady = computed(() => status.mode !== 'pending' && !status.syncing)

const storage = computed(() => {
  if (status.mode === 'account') {
    return { label: 'Saved to your account', icon: 'lucide:cloud-check', class: 'badge-success badge-soft' }
  }
  if (status.mode === 'fallback' && !status.syncing) {
    return { label: "Couldn't reach your account", icon: 'lucide:cloud-off', class: 'badge-warning badge-soft' }
  }
  if (!libraryReady.value) {
    return { label: 'Loading your library…', icon: 'lucide:loader-circle', class: 'badge-ghost', spin: true }
  }
  return { label: 'Saved on this device', icon: 'lucide:hard-drive', class: 'badge-ghost' }
})

const stats = computed(() => [
  { label: 'Bookmarks', value: bookmarks.value.length },
  { label: 'Notes', value: notes.value.length },
  { label: 'Chapters read', value: readChapters.value.length }
])
</script>
