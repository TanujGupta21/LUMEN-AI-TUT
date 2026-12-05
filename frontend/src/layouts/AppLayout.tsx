import { Outlet, useLocation } from 'react-router-dom'
import { Navbar, Sidebar } from '@/components'
import { useSidebar } from '@/hooks/useSidebar'

export function AppLayout() {
  const { pathname } = useLocation()
  const {
    isCollapsed,
    isMobileOpen,
    openMobile,
    closeMobile,
    toggleCollapse,
  } = useSidebar()

  return (
    <div className="relative flex min-h-screen overflow-x-clip bg-[#F3F8F5] text-[#0F2419]">
      {/* Static GPU-friendly radial botanical glows (zero blur repaint overhead) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="absolute -left-40 -top-40 h-[560px] w-[560px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(167, 243, 208, 0.55) 0%, rgba(167, 243, 208, 0) 70%)',
          }}
        />
        <div
          className="absolute left-1/3 top-1/4 h-[460px] w-[460px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(217, 249, 157, 0.38) 0%, rgba(217, 249, 157, 0) 70%)',
          }}
        />
        <div
          className="absolute -bottom-40 -right-24 h-[520px] w-[520px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(153, 246, 228, 0.5) 0%, rgba(153, 246, 228, 0) 70%)',
          }}
        />
      </div>

      <Sidebar
        isCollapsed={isCollapsed}
        isMobileOpen={isMobileOpen}
        onToggleCollapse={toggleCollapse}
        onCloseMobile={closeMobile}
      />

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <Navbar onOpenMobileSidebar={openMobile} />

        <main
          className={
            pathname === '/tutor' || pathname === '/ai-tutor'
              ? 'flex-1 overflow-hidden'
              : 'flex-1 px-4 py-6 sm:px-6 lg:px-8'
          }
        >
          <div
            key={pathname}
            className={
              pathname === '/tutor' || pathname === '/ai-tutor'
                ? 'h-full w-full'
                : 'mx-auto max-w-7xl'
            }
          >
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
