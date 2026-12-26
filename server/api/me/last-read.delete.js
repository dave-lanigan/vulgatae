export default defineEventHandler(async (event) => {
  const userId = requireUserId(event)
  const order = requireWriteOrder(event)
  const db = await useUserLibraryDb()
  await deleteUserLastRead(db, userId, order)
  return { ok: true }
})
