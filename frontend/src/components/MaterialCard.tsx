import { AnimatePresence, motion } from 'framer-motion'
import {
  Calendar,
  Eye,
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  HardDrive,
  MoreVertical,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge } from '@/components/Badge'
import { Card } from '@/components/Card'
import type { MaterialFileType, MaterialItem } from '@/data/materials'
import { cn } from '@/utils/cn'

const TYPE_STYLE_MAP: Record<
  MaterialFileType,
  { icon: typeof FileText; accentClass: string; badgeVariant: 'primary' | 'secondary' | 'neutral' }
> = {
  PDF: {
    icon: FileText,
    accentClass: 'border-[#10855B]/25 bg-[#E3F5EC] text-[#0D6E4B]',
    badgeVariant: 'primary',
  },
  DOCX: {
    icon: FileText,
    accentClass: 'border-[#0D9488]/25 bg-[#E0F5F3] text-[#0F766E]',
    badgeVariant: 'secondary',
  },
  PPTX: {
    icon: FileSpreadsheet,
    accentClass: 'border-[#10855B]/25 bg-[#E3F5EC] text-[#0D6E4B]',
    badgeVariant: 'primary',
  },
  TXT: {
    icon: File,
    accentClass: 'border-[#D3E4D9] bg-[#EBF4EE] text-[#0F2419]',
    badgeVariant: 'neutral',
  },
  PNG: {
    icon: FileImage,
    accentClass: 'border-[#0D9488]/25 bg-[#E0F5F3] text-[#0F766E]',
    badgeVariant: 'secondary',
  },
  JPG: {
    icon: FileImage,
    accentClass: 'border-[#0D9488]/25 bg-[#E0F5F3] text-[#0F766E]',
    badgeVariant: 'secondary',
  },
}

export function MaterialTypeIcon({
  type,
  className,
}: {
  type: MaterialFileType
  className?: string
}) {
  const config = TYPE_STYLE_MAP[type]
  const Icon = config.icon

  return (
    <div
      className={cn(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border',
        config.accentClass,
        className,
      )}
    >
      <Icon className="h-5 w-5" />
    </div>
  )
}

export interface MaterialCardProps {
  material: MaterialItem
  onView: (material: MaterialItem) => void
  onDelete: (id: string) => void
}

export function MaterialCard({ material, onView, onDelete }: MaterialCardProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [menuOpen])

  const badgeVariant = TYPE_STYLE_MAP[material.type].badgeVariant

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.22 }}
      whileHover={{ y: -3 }}
    >
      <Card hoverable className="relative flex h-full flex-col justify-between">
        <div>
          <div className="mb-4 flex items-start justify-between gap-3">
            <MaterialTypeIcon type={material.type} />

            <div className="flex items-center gap-2">
              <Badge variant={badgeVariant}>{material.type}</Badge>

              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  aria-label={`Actions for ${material.name}`}
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[#4B6858] transition-colors hover:border-[#D3E4D9] hover:bg-[#EBF4EE] hover:text-[#0F2419]"
                >
                  <MoreVertical className="h-4 w-4" />
                </button>

                <AnimatePresence>
                  {menuOpen && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: -4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: -4 }}
                      transition={{ duration: 0.14 }}
                      className="absolute right-0 top-10 z-20 w-36 overflow-hidden rounded-xl border border-[#D3E4D9] bg-white p-1 shadow-card"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          onView(material)
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#0F2419] transition-colors hover:bg-[#EBF4EE]"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#0D9488]" />
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false)
                          onDelete(material.id)
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

          <h3
            title={material.name}
            className="truncate font-heading text-base font-semibold text-[#0F2419]"
          >
            {material.name}
          </h3>
          <p className="mt-1 truncate text-xs font-medium text-[#4B6858]">
            {material.subject}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-[#E3EFE7] pt-3.5 text-xs text-[#4B6858]">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-[#10855B]" />
            {material.uploadedDateLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono">
            <HardDrive className="h-3.5 w-3.5 text-[#0D9488]" />
            {material.sizeLabel}
          </span>
        </div>
      </Card>
    </motion.div>
  )
}
