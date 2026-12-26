export default defineEventHandler(async (event) => {
  const userId = requireUserId(event)
  const order = requireWriteOrder(event)
  const key = parseVerseKey(getRouterParam(event, 'key'))
  if (!key) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid bookmark.' })
  }

  const db = await useUserLibraryDb()
  await deleteUserBookmark(db, userId, key, order)
  return { ok: true }
})
