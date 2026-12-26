export default defineEventHandler(async (event) => {
  const userId = requireUserId(event)
  const order = requireWriteOrder(event)
  const bookmark = sanitizeBookmark(await readBody(event), order.now)
  if (!bookmark || bookmark.id !== parseVerseKey(getRouterParam(event, 'key'))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid bookmark.' })
  }

  const db = await useUserLibraryDb()
  await upsertUserBookmark(db, userId, bookmark, order)
  return bookmark
})
