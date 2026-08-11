import type { DefaultSession } from 'next-auth';

/** Augment Auth.js session/user with Caropet's role enum. */
declare module 'next-auth' {
  type AppRole = 'ceo' | 'devadmin' | 'manager' | 'engineer' | 'vendor' | 'client';

  interface Session {
    user: {
      id: string;
      role: AppRole;
    } & DefaultSession['user'];
  }

  interface User {
    role?: AppRole;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    role?: 'ceo' | 'devadmin' | 'manager' | 'engineer' | 'vendor' | 'client';
  }
}
