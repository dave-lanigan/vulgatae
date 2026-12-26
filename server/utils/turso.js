import { connect } from '@tursodatabase/serverless'
import { USER_LIBRARY_SCHEMA } from './userLibrary.js'

let schemaReady = null

// Opens a Turso connection for one request. Each connection starts its own server-side stream, so a
// serverless instance that sat idle never reuses a stream that has already expired.
export async function useUserLibraryDb() {
  const { tursoDatabaseUrl, tursoAuthToken } = useRuntimeConfig()
  if (!tursoDatabaseUrl) {
    throw createError({ statusCode: 503, statusMessage: 'Account library storage is not configured.' })
  }

  const db = connect({ url: tursoDatabaseUrl, authToken: tursoAuthToken || undefined })
  if (!schemaReady) {
    schemaReady = db.batch(USER_LIBRARY_SCHEMA).catch((error) => {
      schemaReady = null
      throw error
    })
  }
  await schemaReady
  return db
}
