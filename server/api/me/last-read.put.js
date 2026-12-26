export default defineEventHandler(async (event) => {
  const userId = requireUserId(event)
  const order = requireWriteOrder(event)
  const now = order.now
  const lastRead = sanitizeLastRead(await readBody(event), now)
  if (!lastRead) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid reading position.' })
  }

  // Stamped with the server's time, like note edits.
  const saved = { ...lastRead, updatedAt: now }
  const db = await useUserLibraryDb()
  await upsertUserLastRead(db, userId, saved, order)
  return saved
})
