import { Handle, Position, type NodeProps } from '@xyflow/react'
import { CONCEPT_STATUS_META, type ConceptFlowNode } from '@/data/knowledgeMap'
import { cn } from '@/utils/cn'

export function ConceptNode({ data, selected }: NodeProps<ConceptFlowNode>) {
  const meta = CONCEPT_STATUS_META[data.status]

  return (
    <div
      className={cn(
        'w-56 rounded-2xl border bg-white/95 p-3.5 shadow-card backdrop-blur-md transition-all duration-150',
        meta.borderClass,
        selected
          ? 'ring-2 ring-[#10855B] ring-offset-2 ring-offset-[#F3F8F5] shadow-glow-purple'
          : 'hover:border-[#10855B]/50',
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !border-2 !border-white !bg-[#0D9488]"
      />

      <div className="flex items-start justify-between gap-2">
        <span className="font-heading text-sm font-semibold leading-snug text-[#0F2419]">
          {data.label}
        </span>
        <span
          className={cn(
            'shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold',
            meta.bgClass,
            meta.borderClass,
            meta.textClass,
          )}
        >
          {data.status === 'untested' ? '0%' : `${data.mastery}%`}
        </span>
      </div>

      <div className="mt-3 space-y-2">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E3EFE7]">
          <div
            style={{ width: `${data.mastery}%` }}
            className={cn('h-full rounded-full transition-all duration-300', meta.barClass)}
          />
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#4B6858]">
            <span className={cn('h-2 w-2 rounded-full', meta.dotClass)} />
            {meta.label}
          </span>
          <span className="text-[#648271]">Click for details</span>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-2 !border-white !bg-[#10855B]"
      />
    </div>
  )
}
