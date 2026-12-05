import { useCallback, useState } from 'react'

export function useSidebar() {
  const [isMobileOpen, setIsMobileOpen] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(false)

  const openMobile = useCallback(() => setIsMobileOpen(true), [])
  const closeMobile = useCallback(() => setIsMobileOpen(false), [])
  const toggleMobile = useCallback(() => setIsMobileOpen((prev) => !prev), [])
  const toggleCollapse = useCallback(() => setIsCollapsed((prev) => !prev), [])

  return {
    isMobileOpen,
    isCollapsed,
    openMobile,
    closeMobile,
    toggleMobile,
    toggleCollapse,
  }
}
