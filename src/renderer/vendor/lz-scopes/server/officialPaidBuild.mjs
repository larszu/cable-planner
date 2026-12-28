// Build-time marker: ordinary development, Pages/mobile and legacy releases stay unlocked.
// A separately staged commercial desktop candidate sets this literal before bundling.
// The packaged bridge and Vite renderer both import this exact file, not runtime environment.
export const OFFICIAL_PAID_BUILD = false;
