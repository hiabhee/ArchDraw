'use client';

import { createAuthClient } from 'better-auth/client';

export const authClient = createAuthClient({
  baseURL: (typeof window !== 'undefined' ? window.location.origin : '') || process.env.NEXT_PUBLIC_APP_URL || 'https://archdraw.live',
});

export const { signIn, signUp, signOut, useSession } = authClient;
