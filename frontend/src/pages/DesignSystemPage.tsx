import { motion } from 'framer-motion'
import { ArrowRight, CheckCircle2, Palette, Sparkles } from 'lucide-react'
import toast from 'react-hot-toast'
import { Badge, Button, Card, CardDescription, CardHeader, CardTitle, PageHeader } from '@/components'

const COLOR_TOKENS = [
  { name: 'Background', hex: '#F3F8F5', sampleClass: 'bg-[#F3F8F5] border border-[#D3E4D9]' },
  { name: 'Card Surface', hex: '#FFFFFF', sampleClass: 'bg-white border border-[#D3E4D9]' },
  { name: 'Primary Accent', hex: '#10855B', sampleClass: 'bg-[#10855B]' },
  { name: 'Secondary Accent', hex: '#0D9488', sampleClass: 'bg-[#0D9488]' },
  { name: 'Primary Text', hex: '#0F2419', sampleClass: 'bg-[#0F2419]' },
  { name: 'Muted Text', hex: '#4B6858', sampleClass: 'bg-[#4B6858]' },
]

export function DesignSystemPage() {
  const handleToastPreview = () => {
    toast.success('Lumen design system initialized', {
      icon: '🌿',
    })
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      <PageHeader
        title="Lumen Design System"
        description="Core botanical light theme tokens, typography scale, and reusable UI primitives for the Adaptive AI Learning Assistant."
        badge={
          <Badge variant="primary" dot>
            Light Botanical Theme
          </Badge>
        }
        actions={
          <>
            <Button variant="outline" onClick={handleToastPreview}>
              Test Toast
            </Button>
            <Button variant="primary" rightIcon={<ArrowRight className="h-4 w-4" />}>
              Primary Action
            </Button>
          </>
        }
      />

      {/* Color Tokens */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Color Palette</CardTitle>
            <CardDescription>Global greenish-white theme tokens configured in Tailwind CSS.</CardDescription>
          </div>
          <Palette className="h-5 w-5 text-[#10855B]" />
        </CardHeader>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {COLOR_TOKENS.map((token) => (
            <div
              key={token.name}
              className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-3"
            >
              <div className={`mb-3 h-10 w-full rounded-lg ${token.sampleClass}`} />
              <div className="text-xs font-medium text-[#0F2419]">{token.name}</div>
              <div className="mt-0.5 font-mono text-[11px] text-[#4B6858]">{token.hex}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* Typography & Components */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card hoverable>
          <CardHeader>
            <div>
              <CardTitle>Typography</CardTitle>
              <CardDescription>Space Grotesk for headings paired with Inter for body copy.</CardDescription>
            </div>
            <Badge variant="secondary">Fonts Loaded</Badge>
          </CardHeader>

          <div className="space-y-4">
            <div className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
              <span className="text-[11px] uppercase tracking-wider text-[#0D9488]">
                Heading · Space Grotesk
              </span>
              <p className="mt-1 font-heading text-2xl font-bold text-[#0F2419]">
                Adaptive learning, tailored to your pace.
              </p>
            </div>

            <div className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
              <span className="text-[11px] uppercase tracking-wider text-[#10855B]">
                Body · Inter
              </span>
              <p className="mt-1 text-sm leading-relaxed text-[#4B6858]">
                Clean legibility across study notes, structured explanations, and interactive modules.
              </p>
            </div>
          </div>
        </Card>

        <Card hoverable>
          <CardHeader>
            <div>
              <CardTitle>Buttons &amp; Badges</CardTitle>
              <CardDescription>Reusable primitives with consistent focus and hover states.</CardDescription>
            </div>
            <Sparkles className="h-5 w-5 text-[#0D9488]" />
          </CardHeader>

          <div className="space-y-5">
            <div className="flex flex-wrap gap-3">
              <Button variant="primary">Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 border-t border-[#E3EFE7] pt-2">
              <Badge variant="default">Default</Badge>
              <Badge variant="primary" dot>
                Emerald Accent
              </Badge>
              <Badge variant="secondary" dot>
                Teal Accent
              </Badge>
              <Badge variant="neutral">
                <CheckCircle2 className="h-3 w-3 text-[#0D9488]" />
                Ready
              </Badge>
            </div>
          </div>
        </Card>
      </div>
    </motion.div>
  )
}
