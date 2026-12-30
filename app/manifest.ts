import type { MetadataRoute } from 'next';
import { APP_NAME, DESCRIPTION } from '@/lib/brand';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/app',
    name: APP_NAME,
    short_name: APP_NAME,
    description: DESCRIPTION,
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#f3f3f8',
    theme_color: '#f3f3f8',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // From a long press on the app's icon. iPhones don't have this for web apps.
    shortcuts: [
      {
        name: 'Add expense',
        url: '/app?sheet=expense',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
