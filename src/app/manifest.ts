import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'IMG Cylinder QMS',
    short_name: 'Cylinders',
    description: 'Scan, check and record gas cylinders',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#e6f6f9',
    theme_color: '#08797e',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
