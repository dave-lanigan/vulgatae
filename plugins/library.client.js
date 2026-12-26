export default defineNuxtPlugin(() => {
  const { public: { accountsEnabled } } = useRuntimeConfig()
  // Wait for hydration so the first client render matches the server's (empty) library.
  onNuxtReady(() => initLibrary({ accountsEnabled: Boolean(accountsEnabled) }))
})
