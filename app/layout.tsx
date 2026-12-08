import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Sidebar from '@/components/Sidebar'
import './globals.css'

export const metadata: Metadata = {
  title: 'Assessment Results | IATC Riyadh',
  description: 'Filter and review student exam results.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <Sidebar />
          <div className="app-main">
            <main className="container">{children}</main>
            <footer className="site-footer">
              International Aviation Technical College at Riyadh · Assessment Department · Prototype
            </footer>
          </div>
        </div>
      </body>
    </html>
  )
}
