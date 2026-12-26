// https://nuxt.com/docs/api/configuration/nuxt-config
import tailwindcss from "@tailwindcss/vite";

// Clerk is only loaded when its keys are configured. Without them every request would fail, so the
// app falls back to device-only storage (the pre-accounts behavior) instead.
const accountsEnabled = Boolean(
  process.env.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.NUXT_CLERK_SECRET_KEY
);

export default defineNuxtConfig({
    app: {
    head: {
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' }
      ],
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'apple-touch-icon', href: '/icons/icons/web/apple-touch-icon.png' }
      ]
    }
  },
  modules: [
    '@nuxt/icon',
    '@nuxtjs/color-mode',
    '@nuxt/content',
    '@vite-pwa/nuxt',
    ...(accountsEnabled ? ['@clerk/nuxt'] : []),
  ],
  ...(accountsEnabled && {
    clerk: {
      appearance: {
        variables: {
          colorPrimary: '#162455',
        },
      },
    },
  }),
  vite: {
    plugins: [
      tailwindcss()
    ],
  },
  pwa: {
    registerType: 'autoUpdate',
    devOptions: {
      enabled: false,
      suppressWarnings: true
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html}'],
      navigateFallback: null,
      navigateFallbackDenylist: [/./],
      skipWaiting: true,
      clientsClaim: true
    },
    manifest: {
      name: 'Vulgatae.com',
      short_name: 'Vulgatae',
      description: 'A Latin focused Bible app for studying the Vulgate.',
      theme_color: '#b6862c',
      background_color: '#ffffff',
      display: 'standalone',
      orientation: 'portrait',
      scope: '/',
      start_url: '/',
      lang: 'en',
      icons: [
        {
          src: '/icons/icons/web/icon-192.png',
          sizes: '192x192',
          type: 'image/png',
        },
        {
          src: '/icons/icons/web/icon-512.png',
          sizes: '512x512',
          type: 'image/png',
        }
      ]
    }
  },
  css: ["~/assets/app.css"],
  compatibilityDate: '2025-08-10',
  devtools: { enabled: true },
  runtimeConfig: {
    geminiApiKey: process.env.NUXT_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '',
    tursoDatabaseUrl: process.env.NUXT_TURSO_DATABASE_URL || process.env.TURSO_DATABASE_URL || '',
    tursoAuthToken: process.env.NUXT_TURSO_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || '',
    public: {
      accountsEnabled,
      algoliaApplicationId: process.env.NUXT_PUBLIC_ALGOLIA_APPLICATION_ID || '',
      algoliaSearchApiKey: process.env.NUXT_PUBLIC_ALGOLIA_SEARCH_API_KEY || '',
      algoliaIndexName: process.env.NUXT_PUBLIC_ALGOLIA_INDEX || 'verses',
      dbPath: process.env.NUXT_DB_PATH,
    }
  },
  nitro: {
    devProxy: {
      '/.well-known': {
        target: 'https://example.com',
        changeOrigin: true
      }
    }
  }
});