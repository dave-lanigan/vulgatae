<template>
  <footer class="bg-gray-900 text-gray-300 py-12 mt-16">
    <div class="max-w-6xl mx-auto px-6">
      <div class="mb-12 text-center">
        <h2 class="text-2xl font-bold text-white mb-4">Read and Study the Vulgate</h2>
        <p class="text-lg leading-relaxed max-w-4xl mx-auto">
          Vulgatae makes the Latin Vulgate Bible accessible, with the Latin text
          alongside English translation and tools for study.
        </p>
      </div>

      <div class="grid md:grid-cols-3 gap-8">
        <div>
          <h3 class="text-white font-semibold mb-4 text-lg">Navigate</h3>
          <ul class="space-y-2">
            <li><NuxtLink to="/" class="hover:text-white transition-colors">Home</NuxtLink></li>
            <li><NuxtLink to="/#books-list" class="hover:text-white transition-colors">Books</NuxtLink></li>
            <li><NuxtLink to="/user" class="hover:text-white transition-colors">Your Library</NuxtLink></li>
            <li><NuxtLink to="/about" class="hover:text-white transition-colors">About</NuxtLink></li>
            <li><NuxtLink to="/contact" class="hover:text-white transition-colors">Contact</NuxtLink></li>
          </ul>
        </div>

        <div>
          <h3 class="text-white font-semibold mb-4 text-lg">Popular Passages</h3>
          <ul class="space-y-2">
            <li><NuxtLink to="/books/1/chapters/1#verse-1" class="hover:text-white transition-colors">Genesis 1 (Creation)</NuxtLink></li>
            <li><NuxtLink to="/books/21/chapters/22" class="hover:text-white transition-colors">Psalm 22</NuxtLink></li>
            <li><NuxtLink to="/books/50/chapters/3#verse-16" class="hover:text-white transition-colors">John 3:16</NuxtLink></li>
            <li><NuxtLink to="/books/47/chapters/5" class="hover:text-white transition-colors">Beatitudes</NuxtLink></li>
            <li><NuxtLink to="/books/53/chapters/13" class="hover:text-white transition-colors">1 Corinthians 13</NuxtLink></li>
            <li><NuxtLink to="/books/52/chapters/8" class="hover:text-white transition-colors">Romans 8</NuxtLink></li>
          </ul>
        </div>

        <div>
          <h3 class="text-white font-semibold mb-4 text-lg">Contact</h3>
          <ul class="space-y-2">
            <li><a href="mailto:dav.lanigan@gmail.com" class="hover:text-white transition-colors">dav.lanigan@gmail.com</a></li>
          </ul>
        </div>
      </div>

      <div class="mt-12 pt-8 border-t border-gray-700">
        <div class="flex flex-col md:flex-row justify-between items-center">
          <div class="text-center md:text-left mb-4 md:mb-0">
            <p class="text-sm">
              <NuxtLink to="/about" class="hover:text-white transition-colors">About</NuxtLink> •
              <NuxtLink to="/privacy" class="hover:text-white transition-colors">Privacy</NuxtLink> •
              <NuxtLink to="/terms" class="hover:text-white transition-colors">Terms</NuxtLink> •
              <NuxtLink to="/contact" class="hover:text-white transition-colors">Contact</NuxtLink>
            </p>
            <p class="text-sm mt-2">© 2026 Vulgatae.com</p>
          </div>
          <div class="text-center md:text-right">
            <p class="text-sm text-gray-400">In nomine Patris, et Filii, et Spiritus Sancti</p>
          </div>
        </div>
      </div>
    </div>
  </footer>
</template>
