export default defineEventHandler(async (event) => {
  const userId = requireUserId(event)
  const order = requireWriteOrder(event)
  const query = sanitizeSearchQuery((await readBody(event))?.query)
  if (!query) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid search query.' })
  }

  const db = await useUserLibraryDb()
  await addUserSearchQuery(db, userId, query, order)
  return { query }
})
