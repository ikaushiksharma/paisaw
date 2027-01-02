import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource-variable/dm-sans/wght.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { type ReactNode, Suspense } from 'react';
import { Toaster } from 'sonner';
import { ServiceWorker } from '@/components/ServiceWorker';
import { Usage } from '@/components/Usage';
import { APP_NAME, DESCRIPTION, TAGLINE } from '@/lib/brand';

export const metadata: Metadata = {
  title: { default: `${APP_NAME}: ${TAGLINE}`, template: `%s · ${APP_NAME}` },
  description: DESCRIPTION,
  openGraph: { title: `${APP_NAME}: ${TAGLINE}`, description: DESCRIPTION, siteName: APP_NAME },
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: 'default' },
  // iPhones otherwise turn long amounts into phone links.
  formatDetection: { telephone: false },
  robots: { index: false },
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3f3f8' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0b10' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="font-sans">
        {children}
        <Toaster
          position="top-center"
          // Clear of the button to add an expense and the note about syncing.
          mobileOffset={{ bottom: '8.5rem' }}
          offset={{ bottom: '4.5rem' }}
          toastOptions={{
            classNames: { description: 'text-quiet!' },
            style: {
              background: 'var(--raised)',
              color: 'var(--ink)',
              borderColor: 'var(--line)',
              borderRadius: '1rem',
              font: 'inherit',
              fontSize: '0.9375rem',
            },
          }}
        />
        <ServiceWorker />
        <Suspense>
          <Usage />
        </Suspense>
      </body>
    </html>
  );
}
