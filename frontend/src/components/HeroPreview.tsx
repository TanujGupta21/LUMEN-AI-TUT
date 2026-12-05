import { motion } from 'framer-motion'
import { Bot, CheckCircle2, Layers, Sparkles, TrendingUp } from 'lucide-react'
import { Badge } from '@/components/Badge'
import { LiquidGlass } from '@/components/LiquidGlass'
import { HERO_PREVIEW_CONCEPTS } from '@/data/home'
import { cn } from '@/utils/cn'

export function HeroPreview() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: 0.15 }}
      className="relative"
    >
      {/* Ambient glow behind dashboard preview (zero-blur radial gradient) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 rounded-3xl"
        style={{
          background:
            'radial-gradient(circle at 25% 25%, rgba(16, 133, 91, 0.16), transparent 60%), radial-gradient(circle at 80% 80%, rgba(132, 204, 22, 0.16), transparent 60%)',
        }}
      />

      {/* Main Preview Glass Card */}
      <LiquidGlass
        radius={20}
        strength={14}
        blur={2}
        tint={54}
        spec={0.88}
        edge={0.78}
        className="relative"
        contentClassName="p-5 sm:p-6"
      >
        {/* Window Top Bar */}
        <div className="mb-5 flex items-center justify-between border-b border-[#E3EFE7] pb-4">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#B8D4C2]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#B8D4C2]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#B8D4C2]" />
            <span className="ml-2 text-xs font-medium text-[#4B6858]">
              Lumen Workspace · Machine Learning
            </span>
          </div>
          <Badge variant="secondary" dot>
            Adaptive Mode
          </Badge>
        </div>

        {/* Learning Progress Row */}
        <div className="mb-5 rounded-xl border border-[#D3E4D9] bg-[#F6FBF8] p-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <span className="text-xs font-medium text-[#4B6858]">Weekly Mastery</span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-heading text-2xl font-bold text-[#0F2419]">78%</span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0D9488]">
                  <TrendingUp className="h-3.5 w-3.5" />
                  +14% this week
                </span>
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#10855B]/25 bg-[#E3F5EC] text-[#10855B]">
              <Layers className="h-5 w-5" />
            </div>
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#DCECE2]">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: '78%' }}
              transition={{ duration: 0.9, delay: 0.35, ease: 'easeOut' }}
              className="h-full rounded-full bg-gradient-to-r from-[#10855B] to-[#65A30D]"
            />
          </div>
        </div>

        {/* Concept Cards */}
        <div className="mb-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-medium text-[#4B6858]">
            <span>Concept Knowledge Map</span>
            <span>3 active topics</span>
          </div>

          {HERO_PREVIEW_CONCEPTS.map((concept) => (
            <div
              key={concept.name}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#DCECE2] bg-[#F8FCF9] px-3.5 py-2.5 transition-colors hover:border-[#B8D4C2]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      concept.status === 'Strong'
                        ? 'text-[#0D9488]'
                        : concept.status === 'In Progress'
                          ? 'text-[#10855B]'
                          : 'text-[#7C9888]',
                    )}
                  />
                  <span className="truncate text-xs font-medium text-[#0F2419]">
                    {concept.name}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="font-mono text-xs text-[#4B6858]">{concept.mastery}%</span>
                <Badge
                  variant={
                    concept.status === 'Strong'
                      ? 'secondary'
                      : concept.status === 'In Progress'
                        ? 'primary'
                        : 'neutral'
                  }
                  className="text-[10px]"
                >
                  {concept.status}
                </Badge>
              </div>
            </div>
          ))}
        </div>

        {/* Socratic AI Tutor Interface Preview */}
        <div className="rounded-xl border border-[#10855B]/25 bg-gradient-to-br from-[#E3F5EC]/75 via-white to-[#ECFCCB]/50 p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#10855B]/15 text-[#10855B]">
                <Bot className="h-3.5 w-3.5" />
              </div>
              <span className="text-xs font-semibold text-[#0F2419]">Verified AI Tutor</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0D9488]">
              <Sparkles className="h-3 w-3" />
              Guided Hint
            </span>
          </div>

          <p className="text-xs leading-relaxed text-[#4B6858]">
            &ldquo;Notice how <span className="font-medium text-[#0F2419]">L2 regularisation</span>{' '}
            penalises large weights. What happens to model variance when weights shrink?&rdquo;
          </p>

          <div className="mt-3 flex items-center justify-between rounded-lg border border-[#D3E4D9] bg-white px-3 py-2 text-[11px] text-[#4B6858]">
            <span>Ask a follow-up or request another hint...</span>
            <span className="rounded bg-[#E3F5EC] px-1.5 py-0.5 font-medium text-[#0D6E4B]">
              Reply
            </span>
          </div>
        </div>
      </LiquidGlass>
    </motion.div>
  )
}
