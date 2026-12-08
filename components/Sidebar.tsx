'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { AwardIcon, BookIcon, MenuIcon, ToolsIcon, CloseIcon } from './icons'

// To add a page: create app/<name>/page.tsx and add one line here.
const NAV = [
  { href: '/theory', label: 'Theory results', hint: 'Summative exams', Icon: BookIcon },
  { href: '/practical', label: 'Practical results', hint: 'Batches & task results', Icon: ToolsIcon },
  { href: '/capstone', label: 'Capstone results', hint: 'Capstone tasks', Icon: AwardIcon },
]

export default function Sidebar() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  // Close the mobile menu after choosing a page.
  useEffect(() => setOpen(false), [pathname])

  return (
    <>
      <div className="topbar">
        <button
          type="button"
          className="menu-btn"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <CloseIcon /> : <MenuIcon />}
        </button>
        <span className="topbar-title">Assessment Results</span>
      </div>

      {open && <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />}

      <aside id="site-nav" className={`sidebar${open ? ' is-open' : ''}`} aria-label="Main">
        <div className="sidebar-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="logo"
            src="/logo.png"
            alt="International Aviation Technical College at Riyadh, operated by ARX"
            width={212}
            height={96}
          />
        </div>

        <nav className="nav">
          <p className="nav-heading">Pages</p>
          <ul>
            {NAV.map(({ href, label, hint, Icon }) => {
              const active = pathname === href || pathname.startsWith(href + '/')
              return (
                <li key={href}>
                  <Link href={href} className={`nav-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
                    <Icon className="nav-icon" />
                    <span className="nav-text">
                      <span className="nav-label">{label}</span>
                      <span className="nav-hint">{hint}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="sidebar-foot">
          <span className="product-tag">Prototype</span>
          <span>Assessment Department</span>
        </div>
      </aside>
    </>
  )
}
