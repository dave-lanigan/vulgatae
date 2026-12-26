export function requireUserId(event) {
  const userId = event.context.auth?.()?.userId
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Sign in to use your account library.' })
  }
  // The app names the account each request is for, so a request sent just as someone switches accounts
  // is refused instead of changing the other account's library.
  if (getHeader(event, 'x-library-user') !== userId) {
    throw createError({ statusCode: 409, statusMessage: 'The signed-in account has changed.' })
  }
  return userId
}

// Where a change falls in the sequence of changes from one running copy of the app (see applyInOrder in
// server/utils/userLibrary.js).
export function requireWriteOrder(event) {
  const order = sanitizeWriteOrder(getHeader(event, 'x-library-session'), getHeader(event, 'x-library-seq'))
  if (!order) {
    throw createError({ statusCode: 400, statusMessage: 'Missing or invalid change order.' })
  }
  return { ...order, now: Date.now() }
}
