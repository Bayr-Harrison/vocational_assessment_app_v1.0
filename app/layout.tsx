import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Header from '@/components/Header'
import './globals.css'
import './neumorphic.css'

export const metadata: Metadata = {
  title: 'Assessment Results | IATC Riyadh',
  description: 'Filter and review student exam results.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Header />
        <main className="container">{children}</main>
        <footer className="site-footer">
          International Aviation Technical College at Riyadh · Assessment Department · Prototype
        </footer>
      </body>
    </html>
  )
}
