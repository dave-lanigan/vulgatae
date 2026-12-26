# vulgatae.com

This is a Latin focused Bible application. The primary goal of this app is to bring Latin more to the fore in one's relationshipw with scripture, while at the same time providing bible app with more modern features.

## Tech

- Nuxt.JS
- Tailwind CSS
- SQLite3
- Algolia for search
- Clerk for sign-in
- Turso for signed-in users' saved data

## Accounts & saved data

Bookmarks, notes, reading progress, the continue-reading position, and search history are saved in the browser (localStorage). Signing in also saves them to the user's account in Turso, so they're available on any device.

- **Signed out:** the library lives on the device, exactly as before accounts existed.
- **Signing in:** everything saved on the device is automatically added to the account. Bookmarks and reading progress are only ever added. For a note on the same verse, and for the continue-reading position, the most recently edited version is kept. Each version of a device entry is added only once, so something deleted from the account doesn't come back unless it's changed on the device again.
- **Signed in:** changes are saved to the account, and nothing is written to the device. Signing in or out never changes or deletes the device library; after signing out it's shown again as it was. If the account can't be reached, the device library is shown read-only until it's back.

The switching logic lives in `utils/libraryStore.js`; `composables/useAppStorage.js` exposes it to components.

The navbar shows the signed-in user's Clerk profile photo and links to **Your Profile** (`/user`). That page has the user's library and, under `/user?tab=settings`, their settings: managing the account (photo, name, email, password), signing out, where the library is saved, clearing search history, resetting the reading position, and downloading a copy of the library.

Accounts are only switched on when both Clerk keys are set. Without them the app runs in device-only mode.

### Environment

Copy `.env.example` to `.env` and fill it in:

| Variable | Purpose |
|---|---|
| `NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key |
| `NUXT_CLERK_SECRET_KEY` | Clerk secret key |
| `TURSO_DATABASE_URL` | Turso database URL (`libsql://…`) |
| `TURSO_AUTH_TOKEN` | Turso database token |

The Turso tables are created automatically on first use. On Vercel, set the same variables and redeploy, since whether Clerk is enabled is decided at build time.

### Tests

```bash
bun run test
```

## Resources

- [Duay-Rheims](https://www.drbo.org/)
- [Septuagent](https://septuaginta.net/)
- [vulgate.org](https://vulgate.org/)
