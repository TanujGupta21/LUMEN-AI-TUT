import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, PlayCircle, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { LiquidGlass } from '@/components/LiquidGlass'
import { SIDEBAR_NAV_ITEMS } from '@/data/navigation'
import { CountUp } from '@/components/reactbits'
import {
  api,
  getLastStudyProgress,
  getStoredStudent,
  type LastStudyProgress,
} from '@/lib/api'
import { cn } from '@/utils/cn'

export interface SidebarProps {
  isCollapsed: boolean
  isMobileOpen: boolean
  onToggleCollapse: () => void
  onCloseMobile: () => void
}

function SidebarContent({
  isCollapsed,
  onToggleCollapse,
  onCloseMobile,
  isMobile = false,
}: {
  isCollapsed: boolean
  onToggleCollapse: () => void
  onCloseMobile: () => void
  isMobile?: boolean
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const [masteryPct, setMasteryPct] = useState(0)
  const [masteredCount, setMasteredCount] = useState(0)
  const [conceptCount, setConceptCount] = useState(0)
  const [docCount, setDocCount] = useState(0)
  const [lastProgress, setLastProgress] = useState<LastStudyProgress | null>(null)

  const refreshSidebarStats = useCallback(async () => {
    const student = getStoredStudent()
    if (!student) return
    setLastProgress(getLastStudyProgress(student.id))
    try {
      const [conceptRes, docRes] = await Promise.all([
        api.getConcepts(student.id),
        api.getDocuments(student.id),
      ])
      const concepts = conceptRes.concepts ?? []
      const readyDocs = (docRes.documents ?? []).filter((d) => d.status === 'ready')
      const mastered = concepts.filter((c) => c.status === 'mastered').length
      const pct = concepts.length > 0 ? Math.round((mastered / concepts.length) * 100) : 0
      setConceptCount(concepts.length)
      setMasteredCount(mastered)
      setMasteryPct(pct)
      setDocCount(readyDocs.length)
    } catch {
      // keep existing sidebar counts on transient error
    }
  }, [])

  useEffect(() => {
    void refreshSidebarStats()
  }, [location.pathname, refreshSidebarStats])

  useEffect(() => {
    const onProgress = () => {
      const student = getStoredStudent()
      if (student) {
        setLastProgress(getLastStudyProgress(student.id))
      }
      void refreshSidebarStats()
    }
    window.addEventListener('lumen-progress-updated', onProgress)
    return () => window.removeEventListener('lumen-progress-updated', onProgress)
  }, [refreshSidebarStats])

  return (
    <LiquidGlass
      radius={isMobile ? 0 : 20}
      strength={11}
      blur={2.5}
      tint={62}
      spec={0.86}
      edge={0.75}
      className="h-full"
      contentClassName="flex h-full flex-col justify-between px-3.5 py-5"
    >
      <div>
        {/* Brand */}
        <div
          className={cn(
            'mb-7 flex items-center',
            isCollapsed && !isMobile ? 'justify-center px-1' : 'justify-between px-2',
          )}
        >
          <Link to="/" className="flex items-center gap-3 overflow-hidden">
            <div
              aria-hidden="true"
              className="h-8 w-8 shrink-0 rounded-[9px] shadow-sm"
              style={{
                background: 'linear-gradient(135deg, #10855B 0%, #0D9488 55%, #84CC16 100%)',
              }}
            />
            {(!isCollapsed || isMobile) && (
              <div className="min-w-0">
                <div
                  className="text-[15px] font-semibold tracking-tight text-[#0F2419]"
                  style={{ fontFamily: "'Sora', sans-serif" }}
                >
                  Lumen
                </div>
                <p className="truncate text-[11.5px] text-[#4B6858]">Adaptive Learning</p>
              </div>
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="rounded-lg p-1.5 text-[#4B6858] hover:bg-[#EBF4EE] hover:text-[#0F2419]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={cn(
                'hidden lg:inline-flex rounded-lg p-1.5 text-[#4B6858] transition-colors hover:bg-[#EBF4EE] hover:text-[#0F2419]',
                isCollapsed && 'mt-0',
              )}
            >
              {isCollapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {/* Navigation */}
        <nav aria-label="Primary navigation" className="space-y-1.5">
          {SIDEBAR_NAV_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={isMobile ? onCloseMobile : undefined}
                className={({ isActive }) =>
                  cn(
                    'group flex items-center rounded-[9px] px-3 py-2.5 text-[13.5px] font-medium transition-all duration-150',
                    isCollapsed && !isMobile ? 'justify-center' : 'justify-between',
                    isActive
                      ? 'bg-[#DCF2E7] text-[#0B5D3F] shadow-[inset_0_0_0_1px_rgba(16,133,91,0.2)]'
                      : 'text-[#4B6858] hover:bg-[#EBF4EE] hover:text-[#0F2419]',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={cn(
                          'h-[17px] w-[17px] shrink-0 transition-colors',
                          isActive
                            ? 'text-[#10855B]'
                            : 'text-[#5E7C6B] group-hover:text-[#0F2419]',
                        )}
                      />
                      {(!isCollapsed || isMobile) && (
                        <span className="truncate">{item.label}</span>
                      )}
                    </span>
                    {(!isCollapsed || isMobile) && item.badge && (
                      <span className="rounded-[5px] bg-[#10855B]/12 px-1.5 py-0.5 text-[9.5px] font-semibold tracking-wide text-[#0D6E4B]">
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>
      </div>

      {/* Footer status & resume card */}
      {(!isCollapsed || isMobile) && (
        <div className="lumen-glass-surface space-y-2.5 rounded-[14px] border border-[#D3E4D9]/80 bg-white/75 p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2 text-[12.5px]">
            <span className="font-medium text-[#0F2419]">Your Mastery</span>
            <span className="font-semibold text-[#10855B]">
              <CountUp to={masteryPct} duration={0.85} trigger="load" suffix="% mastered" />
            </span>
          </div>
          <div className="h-[5px] w-full overflow-hidden rounded bg-[#E3EFE7]">
            <div
              className="h-full rounded transition-all duration-300"
              style={{
                width: `${masteryPct}%`,
                background: 'linear-gradient(90deg, #10855B, #65A30D)',
              }}
            />
          </div>
          <p className="text-[11.5px] leading-relaxed text-[#4B6858]">
            {conceptCount > 0
              ? `${masteredCount}/${conceptCount} topics mastered across ${docCount} ready ${docCount === 1 ? 'note' : 'notes'}.`
              : 'Upload your notes in Step 1 to map topics and track mastery.'}
          </p>
          {lastProgress && (
            <button
              type="button"
              onClick={() => {
                onCloseMobile()
                navigate(lastProgress.route)
              }}
              className="flex w-full items-center gap-2 rounded-xl border border-[#BFE0CD] bg-[#EEF7F1] px-2.5 py-2 text-left text-[11.5px] font-medium text-[#0D6B49] transition hover:bg-[#E1F1E7]"
            >
              <PlayCircle className="h-3.5 w-3.5 shrink-0 text-[#10855B]" />
              <span className="truncate">Resume: {lastProgress.conceptName}</span>
            </button>
          )}
        </div>
      )}
    </LiquidGlass>
  )
}

export function Sidebar({
  isCollapsed,
  isMobileOpen,
  onToggleCollapse,
  onCloseMobile,
}: SidebarProps) {
  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'hidden lg:block shrink-0 transition-all duration-200',
          isCollapsed ? 'w-[86px]' : 'w-[268px]',
        )}
      >
        <div className="sticky top-0 h-screen py-2.5 pl-2.5">
          <SidebarContent
            isCollapsed={isCollapsed}
            onToggleCollapse={onToggleCollapse}
            onCloseMobile={onCloseMobile}
          />
        </div>
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {isMobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-[#0F2419]/30 backdrop-blur-sm"
              onClick={onCloseMobile}
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="relative z-10 h-full w-64"
            >
              <SidebarContent
                isCollapsed={false}
                isMobile
                onToggleCollapse={onToggleCollapse}
                onCloseMobile={onCloseMobile}
              />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}
