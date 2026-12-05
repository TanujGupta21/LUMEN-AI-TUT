import { LogOut, Menu } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ROUTE_TITLES } from '@/data/navigation'
import { clearStoredStudent, getStoredStudent } from '@/lib/api'
import { Badge } from './Badge'
import { Button } from './Button'
import { LiquidGlass } from './LiquidGlass'

export interface NavbarProps {
  onOpenMobileSidebar: () => void
}

export function Navbar({ onOpenMobileSidebar }: NavbarProps) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const student = getStoredStudent()
  const pageTitle = ROUTE_TITLES[pathname] ?? 'Lumen Workspace'
  const initial = student?.name?.charAt(0).toUpperCase() || 'S'

  return (
    <header className="sticky top-0 z-30 px-4 pt-2.5 sm:px-6 lg:px-8">
      <LiquidGlass
        radius={16}
        strength={12}
        blur={2.5}
        tint={44}
        spec={0.85}
        edge={0.75}
        behind="main"
        contentClassName="flex h-14 items-center justify-between px-4 sm:px-5"
      >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D3E4D9] bg-white text-[#4B6858] transition-colors hover:text-[#0F2419] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <h2 className="font-heading text-[15px] font-semibold tracking-tight text-[#0F2419]">
            {pageTitle}
          </h2>
          {pathname === '/tutor' || pathname === '/ai-tutor' ? (
            <span className="rounded-full border border-[#10855B]/20 bg-[#E3F5EC] px-2.5 py-0.5 text-[11.5px] font-medium text-[#0D6E4B]">
              Verified AI Tutor
            </span>
          ) : (
            <Badge variant="primary" dot className="hidden sm:inline-flex">
              Student Workspace
            </Badge>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {student ? (
          <>
            <div className="flex items-center gap-2.5 rounded-xl border border-[#D3E4D9] bg-white py-1 pl-1.5 pr-3 shadow-sm">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#10855B] to-[#0D9488] font-heading text-xs font-bold text-white">
                {initial}
              </div>
              <div className="hidden text-left sm:block">
                <div className="text-xs font-medium leading-none text-[#0F2419]">{student.name}</div>
                <div className="mt-0.5 text-[10px] leading-none text-[#4B6858]">
                  {student.email}
                </div>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Switch student"
              onClick={() => {
                clearStoredStudent()
                navigate('/login')
              }}
              className="h-9 rounded-xl border border-[#D3E4D9] bg-white px-2.5 text-xs text-[#4B6858] hover:bg-[#EBF4EE] hover:text-[#0F2419]"
            >
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </>
        ) : (
          <Button variant="primary" size="sm" onClick={() => navigate('/login')}>
            Sign In
          </Button>
        )}
      </div>
      </LiquidGlass>
    </header>
  )
}
