export default defineEventHandler(async (event) => {
  const userId = requireUserId(event)
  const db = await useUserLibraryDb()
  return readUserLibrary(db, userId)
})
