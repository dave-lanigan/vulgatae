export default defineEventHandler(async (event) => {
  const userId = requireUserId(event)
  const order = requireWriteOrder(event)
  const progress = sanitizeReadProgress(await readBody(event), order.now)
  if (!progress || progress.id !== parseChapterKey(getRouterParam(event, 'key'))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid reading progress.' })
  }

  const db = await useUserLibraryDb()
  await insertUserReadProgress(db, userId, progress, order)
  return progress
})
