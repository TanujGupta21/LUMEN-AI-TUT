import { AnimatePresence, motion } from 'framer-motion'
import { Menu, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/Button'
import { LiquidGlass } from '@/components/LiquidGlass'
import { HOME_NAV_LINKS } from '@/data/home'

export function LandingNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const navigate = useNavigate()

  const handleAnchorClick = (href: string) => {
    setMobileOpen(false)
    const id = href.replace('#', '')
    const target = document.getElementById(id)
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <header className="sticky top-0 z-50 px-4 pt-3 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <LiquidGlass
          radius={20}
          strength={14}
          blur={2.5}
          tint={42}
          spec={0.9}
          edge={0.8}
          behind="main"
        >
          <div className="flex h-14 items-center justify-between px-4 sm:px-6">
        {/* Brand */}
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault()
            handleAnchorClick('#home')
          }}
          className="group flex items-center gap-3"
        >
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#10855B] to-[#0D9488] shadow-glow-purple transition-transform duration-200 group-hover:scale-105">
            <span className="absolute inset-0 -z-10 rounded-xl bg-[#10855B]/30 blur-md" />
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <span className="font-heading text-xl font-bold tracking-tight text-[#0F2419]">
            Lumen
          </span>
        </a>

        {/* Desktop Links */}
        <nav aria-label="Homepage navigation" className="hidden md:flex items-center gap-8">
          {HOME_NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => {
                e.preventDefault()
                handleAnchorClick(link.href)
              }}
              className="text-sm font-medium text-[#4B6858] transition-colors hover:text-[#0F2419]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Desktop Actions */}
        <div className="hidden md:flex items-center gap-3">
          <Link to="/login">
            <Button variant="ghost" size="sm">
              Login
            </Button>
          </Link>
          <Button variant="primary" size="sm" onClick={() => navigate('/dashboard')}>
            Get Started
          </Button>
        </div>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D3E4D9] bg-white text-[#4B6858] transition-colors hover:text-[#0F2419] md:hidden"
        >
          {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
          </div>
        </LiquidGlass>
      </div>

      {/* Mobile Dropdown */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="mx-auto mt-2 max-w-7xl overflow-hidden rounded-2xl border border-[#D3E4D9] bg-[#F8FCF9]/95 shadow-lg backdrop-blur-xl md:hidden"
          >
            <div className="space-y-2 px-4 py-4">
              {HOME_NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault()
                    handleAnchorClick(link.href)
                  }}
                  className="block rounded-xl px-3 py-2 text-sm font-medium text-[#4B6858] transition-colors hover:bg-[#EBF4EE] hover:text-[#0F2419]"
                >
                  {link.label}
                </a>
              ))}
              <div className="flex flex-col gap-2 border-t border-[#D3E4D9] pt-3">
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    setMobileOpen(false)
                    navigate('/login')
                  }}
                >
                  Login
                </Button>
                <Button
                  variant="primary"
                  className="w-full"
                  onClick={() => {
                    setMobileOpen(false)
                    navigate('/dashboard')
                  }}
                >
                  Get Started
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}
