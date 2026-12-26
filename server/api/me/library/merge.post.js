export default defineEventHandler(async (event) => {
  const userId = requireUserId(event)
  const now = Date.now()
  const snapshot = sanitizeDeviceSnapshot(await readBody(event), now)
  if (!snapshot) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid library snapshot.' })
  }

  const db = await useUserLibraryDb()
  await mergeDeviceLibrary(db, userId, snapshot, now)
  return readUserLibrary(db, userId)
})
