export default defineEventHandler(async (event) => {
  const userId = requireUserId(event)
  const order = requireWriteOrder(event)
  const now = order.now
  const note = sanitizeNote(await readBody(event), now)
  if (!note || note.id !== parseVerseKey(getRouterParam(event, 'key'))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid note.' })
  }

  // Stamped with the server's time, so edits from different devices apply in the order they arrive
  // whatever each device's clock says. Edits from one device stay in order through requireWriteOrder.
  const saved = { ...note, updatedAt: now }
  const db = await useUserLibraryDb()
  await upsertUserNote(db, userId, saved, order)
  return saved
})
