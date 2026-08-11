import { PwaInit } from '@/components/PwaInit';
import { getCompanyBrand } from '@/lib/company-config';
import { ThemeProvider } from '@rapidcircuitry/ui';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Toaster } from 'sonner';
import './globals.css';

// Applied before first paint to avoid a flash of the wrong theme. Mirrors the
// resolution logic in ThemeProvider (localStorage key 'rc-theme', default light).
const NO_FLASH_THEME = `(function(){try{var t=localStorage.getItem('rc-theme');var d=document.documentElement;var s=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var r=(t==='dark'||t==='light')?t:(t==='system'?s:'light');d.classList.remove('light','dark');d.classList.add(r);d.setAttribute('data-theme',r);}catch(e){}})();`;

// Self-hosted Inter (variable) — avoids a build-time fetch to Google Fonts,
// which intermittently rate-limits Vercel's build IPs and fails the build.
const inter = localFont({
  src: './fonts/Inter-variable.woff2',
  variable: '--font-sans',
  display: 'swap',
  weight: '100 900',
});

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getCompanyBrand();
  return {
    title: {
      default: `${brand.wordmark} — Caropet Accounting`,
      template: `%s | ${brand.wordmark}`,
    },
    description: 'Caropet Technologies Pvt Ltd in-house accounting and projects platform.',
    manifest: '/manifest.json',
    applicationName: 'RC Accounting',
    formatDetection: { telephone: false },
    appleWebApp: { capable: true, title: 'RC Accounting', statusBarStyle: 'default' },
    icons: {
      icon: [
        { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
        { url: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
      ],
      apple: [{ url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
    },
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  // Draw into the notch/home-indicator area so env(safe-area-inset-*) resolves
  // to real values — without this the BottomNav's safe-area padding is a no-op.
  viewportFit: 'cover',
  themeColor: '#10B981',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={inter.variable} suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static no-flash theme script */}
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_THEME }} />
      </head>
      <body className="antialiased">
        <ThemeProvider defaultTheme="light">
          {children}
          <Toaster
            richColors
            closeButton
            position="top-right"
            // On phones sonner stacks toasts full-width at the top — push them
            // clear of the notch / status bar (viewportFit: 'cover' draws into
            // the safe area, so without this they can sit under the camera).
            mobileOffset={{
              top: 'calc(env(safe-area-inset-top) + 12px)',
              left: '12px',
              right: '12px',
            }}
            toastOptions={{ duration: 4000 }}
          />
        </ThemeProvider>
        <PwaInit />
      </body>
    </html>
  );
}
