export default defineEventHandler(async (event) => {
  const userId = requireUserId(event)
  const order = requireWriteOrder(event)
  const key = parseVerseKey(getRouterParam(event, 'key'))
  if (!key) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid note.' })
  }

  const db = await useUserLibraryDb()
  await deleteUserNote(db, userId, key, order)
  return { ok: true }
})
