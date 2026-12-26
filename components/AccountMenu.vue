<template>
  <Show when="signed-in">
    <div class="flex items-center px-2">
      <UserButton />
    </div>
  </Show>
  <Show when="signed-out">
    <SignInButton mode="modal">
      <button class="btn btn-ghost btn-sm">Sign in</button>
    </SignInButton>
  </Show>
</template>
