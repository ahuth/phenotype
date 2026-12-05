import {ClerkProvider} from '@clerk/nextjs'
import type {Metadata} from 'next'
import type {ReactNode} from 'react'
import './globals.css'

export const metadata: Metadata = {
  description:
    'Design through selection. Discover a visual direction by choosing, not describing.',
  title: 'Phenotype',
}

export default function RootLayout({children}: {children: ReactNode}) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <ClerkProvider>{children}</ClerkProvider>
      </body>
    </html>
  )
}
