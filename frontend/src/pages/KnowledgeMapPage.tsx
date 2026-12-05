import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Compass,
  GitFork,
  Maximize2,
  RotateCcw,
  Sparkles,
  Target,
  TrendingUp,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardTitle,
  ConceptNode,
  PageHeader,
} from '@/components'
import {
  CONCEPT_STATUS_META,
  KNOWLEDGE_MAP_DATA,
  SUBJECT_OPTIONS,
  type ConceptFlowNode,
  type GapPriority,
  type SubjectKey,
} from '@/data/knowledgeMap'
import { cn } from '@/utils/cn'

const nodeTypes = {
  concept: ConceptNode,
}

function getPriorityBadgeClasses(priority: GapPriority): string {
  switch (priority) {
    case 'Critical':
      return 'border-rose-200 bg-rose-50 text-rose-700'
    case 'High Priority':
      return 'border-amber-200 bg-amber-50 text-amber-800'
    case 'Medium Priority':
      return 'border-[#0D9488]/25 bg-[#E0F5F3] text-[#0F766E]'
  }
}

interface ConceptGraphCanvasProps {
  subjectKey: SubjectKey
  initialNodes: ConceptFlowNode[]
  initialEdges: Edge[]
  selectedNodeId: string
  onSelectNode: (nodeId: string) => void
}

function ConceptGraphCanvas({
  subjectKey,
  initialNodes,
  initialEdges,
  selectedNodeId,
  onSelectNode,
}: ConceptGraphCanvasProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<ConceptFlowNode>(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges)
  const { fitView, zoomIn, zoomOut } = useReactFlow()

  useEffect(() => {
    setNodes(
      initialNodes.map((n) => ({
        ...n,
        selected: n.id === selectedNodeId,
      })),
    )
    setEdges(initialEdges)

    const timer = window.setTimeout(() => {
      fitView({ padding: 0.22, duration: 300 })
    }, 60)
    return () => window.clearTimeout(timer)
  }, [subjectKey, initialNodes, initialEdges, setNodes, setEdges, fitView])

  useEffect(() => {
    setNodes((prev) =>
      prev.map((node) => ({
        ...node,
        selected: node.id === selectedNodeId,
      })),
    )
  }, [selectedNodeId, setNodes])

  const handleResetLayout = () => {
    setNodes(
      initialNodes.map((n) => ({
        ...n,
        selected: n.id === selectedNodeId,
      })),
    )
    window.setTimeout(() => {
      fitView({ padding: 0.22, duration: 300 })
    }, 40)
    toast.success('Graph layout reset')
  }

  return (
    <div className="relative h-[440px] w-full overflow-hidden rounded-2xl border border-[#D3E4D9] bg-[#F4F9F6] sm:h-[500px]">
      {/* Custom Top-Right Graph Toolbar */}
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5 rounded-xl border border-[#D3E4D9] bg-white/90 p-1 backdrop-blur-md shadow-sm">
        <button
          type="button"
          onClick={() => zoomIn({ duration: 200 })}
          aria-label="Zoom in"
          title="Zoom in"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6858] transition-colors hover:bg-[#EBF4EE] hover:text-[#0F2419]"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => zoomOut({ duration: 200 })}
          aria-label="Zoom out"
          title="Zoom out"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6858] transition-colors hover:bg-[#EBF4EE] hover:text-[#0F2419]"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => fitView({ padding: 0.22, duration: 300 })}
          aria-label="Fit to screen"
          title="Fit to screen"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6858] transition-colors hover:bg-[#EBF4EE] hover:text-[#0F2419]"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleResetLayout}
          aria-label="Reset layout"
          title="Reset layout"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6858] transition-colors hover:bg-[#EBF4EE] hover:text-[#0F2419]"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={(_, node) => onSelectNode(node.id)}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        minZoom={0.4}
        maxZoom={1.75}
        nodesDraggable
        panOnDrag
        zoomOnScroll
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.2}
          color="#B8D4C2"
        />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}

export function KnowledgeMapPage() {
  const navigate = useNavigate()
  const [subjectKey, setSubjectKey] = useState<SubjectKey>('toc')

  const subjectData = KNOWLEDGE_MAP_DATA[subjectKey]
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    KNOWLEDGE_MAP_DATA.toc.nodes[3]?.id ?? KNOWLEDGE_MAP_DATA.toc.nodes[0].id,
  )

  const handleSubjectChange = (nextKey: SubjectKey) => {
    setSubjectKey(nextKey)
    const nextSubject = KNOWLEDGE_MAP_DATA[nextKey]
    const weakOrFirst =
      nextSubject.nodes.find((n) => n.data.status === 'weak') ?? nextSubject.nodes[0]
    setSelectedNodeId(weakOrFirst.id)
    toast.success(`Switched to ${nextSubject.name}`)
  }

  const selectedNode = useMemo(() => {
    return (
      subjectData.nodes.find((node) => node.id === selectedNodeId) ??
      subjectData.nodes[0]
    )
  }, [subjectData, selectedNodeId])

  const selectedMeta = CONCEPT_STATUS_META[selectedNode.data.status]

  const overviewCards = useMemo(() => {
    const total = subjectData.nodes.length || 1
    return [
      {
        id: 'overall',
        label: 'Overall Mastery',
        value: `${subjectData.overallMastery}%`,
        progress: subjectData.overallMastery,
        sublabel: `${subjectData.name} average`,
        accent: 'purple' as const,
        icon: Target,
      },
      {
        id: 'mastered',
        label: 'Mastered Concepts',
        value: String(subjectData.counts.mastered),
        progress: Math.round((subjectData.counts.mastered / total) * 100),
        sublabel: 'Score above 80%',
        accent: 'green' as const,
        icon: CheckCircle2,
      },
      {
        id: 'improving',
        label: 'Improving Concepts',
        value: String(subjectData.counts.improving),
        progress: Math.round((subjectData.counts.improving / total) * 100),
        sublabel: 'Score between 40% and 80%',
        accent: 'amber' as const,
        icon: TrendingUp,
      },
      {
        id: 'weak',
        label: 'Weak Concepts',
        value: String(subjectData.counts.weak),
        progress: Math.round((subjectData.counts.weak / total) * 100),
        sublabel: 'Score below 40%',
        accent: 'red' as const,
        icon: AlertTriangle,
      },
    ]
  }, [subjectData])

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-8"
    >
      {/* 1. Page Header & Subject Selector */}
      <PageHeader
        title="Knowledge Map"
        description="Understand what you know, discover your weak areas and identify missing prerequisites."
        badge={
          <Badge variant="primary" dot>
            Interactive Graph
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2.5">
            <label
              htmlFor="subject-selector"
              className="hidden text-xs font-medium text-[#4B6858] sm:inline"
            >
              Subject
            </label>
            <select
              id="subject-selector"
              aria-label="Select subject"
              value={subjectKey}
              onChange={(e) => handleSubjectChange(e.target.value as SubjectKey)}
              className="h-10 rounded-xl border border-[#D3E4D9] bg-white px-3.5 text-sm font-medium text-[#0F2419] shadow-sm focus:border-[#10855B] focus:outline-none"
            >
              {SUBJECT_OPTIONS.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {/* 2. Knowledge Overview Cards */}
      <section aria-label="Knowledge overview" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {overviewCards.map((card, index) => {
          const Icon = card.icon
          const iconStyles = {
            purple: 'border-[#10855B]/25 bg-[#E3F5EC] text-[#0D6E4B]',
            green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
            amber: 'border-amber-200 bg-amber-50 text-amber-700',
            red: 'border-rose-200 bg-rose-50 text-rose-700',
          }[card.accent]

          const barStyles = {
            purple: 'bg-gradient-to-r from-[#10855B] to-[#65A30D]',
            green: 'bg-emerald-500',
            amber: 'bg-amber-500',
            red: 'bg-rose-500',
          }[card.accent]

          const cardTint = {
            purple: 'from-[#E3F5EC]/60',
            green: 'from-emerald-50/70',
            amber: 'from-amber-50/70',
            red: 'from-rose-50/70',
          }[card.accent]

          return (
            <motion.div
              key={`${subjectKey}-${card.id}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: index * 0.05 }}
              whileHover={{ y: -3 }}
            >
              <Card
                hoverable
                className={cn(
                  'h-full bg-gradient-to-br via-white to-white',
                  cardTint,
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-xs font-medium text-[#4B6858]">{card.label}</span>
                    <div className="mt-1.5 font-heading text-2xl font-bold text-[#0F2419] sm:text-3xl">
                      {card.value}
                    </div>
                  </div>
                  <div
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
                      iconStyles,
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCECE2]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${card.progress}%` }}
                      transition={{ duration: 0.65, ease: 'easeOut' }}
                      className={cn('h-full rounded-full', barStyles)}
                    />
                  </div>
                  <p className="text-xs text-[#4B6858]">{card.sublabel}</p>
                </div>
              </Card>
            </motion.div>
          )
        })}
      </section>

      {/* 3. Interactive Concept Knowledge Map + Detail Panel */}
      <section aria-label="Interactive Concept Knowledge Map" className="grid gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <GitFork className="h-4 w-4 text-[#0D9488]" />
                <CardTitle>{subjectData.name} — Concept Graph</CardTitle>
              </div>
              <CardDescription className="mt-1">
                Drag nodes, scroll to zoom, or click any concept to inspect prerequisites.
              </CardDescription>
            </div>

            {/* Color Legend */}
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#4B6858]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Mastered (&ge;80%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                Improving (40–79%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                Weak (&lt;40%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#94B0A0]" />
                Untested
              </span>
            </div>
          </div>

          <ReactFlowProvider>
            <ConceptGraphCanvas
              subjectKey={subjectKey}
              initialNodes={subjectData.nodes}
              initialEdges={subjectData.edges}
              selectedNodeId={selectedNode.id}
              onSelectNode={setSelectedNodeId}
            />
          </ReactFlowProvider>
        </Card>

        {/* Concept Detail Panel */}
        <Card className="flex flex-col justify-between xl:col-span-4">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#E3EFE7] pb-4">
              <div>
                <span className="text-xs font-medium uppercase tracking-wider text-[#0D9488]">
                  Concept Details
                </span>
                <h3 className="mt-1 font-heading text-xl font-bold text-[#0F2419]">
                  {selectedNode.data.label}
                </h3>
              </div>

              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
                  selectedMeta.bgClass,
                  selectedMeta.borderClass,
                  selectedMeta.textClass,
                )}
              >
                <span className={cn('h-1.5 w-1.5 rounded-full', selectedMeta.dotClass)} />
                {selectedMeta.label}
              </span>
            </div>

            <p className="text-sm leading-relaxed text-[#4B6858]">
              {selectedNode.data.summary}
            </p>

            {/* Mastery Score */}
            <div className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#4B6858]">Mastery Score</span>
                <span className="font-mono text-base font-bold text-[#0F2419]">
                  {selectedNode.data.mastery}%
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#DCECE2]">
                <motion.div
                  key={selectedNode.id}
                  initial={{ width: 0 }}
                  animate={{ width: `${selectedNode.data.mastery}%` }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  className={cn('h-full rounded-full', selectedMeta.barClass)}
                />
              </div>
            </div>

            {/* Prerequisites */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#0F2419]">
                <Compass className="h-3.5 w-3.5 text-[#10855B]" />
                Prerequisite Concepts
              </div>

              {selectedNode.data.prerequisites.length === 0 ? (
                <p className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] px-3.5 py-2.5 text-xs text-[#4B6858]">
                  Foundational concept — no prerequisites required.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {selectedNode.data.prerequisites.map((prereqName) => {
                    const targetNode = subjectData.nodes.find(
                      (n) => n.data.label === prereqName,
                    )
                    return (
                      <button
                        key={prereqName}
                        type="button"
                        onClick={() => {
                          if (targetNode) setSelectedNodeId(targetNode.id)
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D3E4D9] bg-[#F8FCF9] px-3 py-1.5 text-xs font-medium text-[#0F2419] transition-colors hover:border-[#10855B]/50 hover:bg-[#E3F5EC]"
                      >
                        {prereqName}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Recommended Action */}
            <div className="rounded-xl border border-[#10855B]/25 bg-[#E3F5EC] p-4">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#0D6E4B]">
                <Sparkles className="h-3.5 w-3.5" />
                Recommended Action
              </div>
              <p className="text-xs leading-relaxed text-[#0F2419]">
                {selectedNode.data.recommendedAction}
              </p>
            </div>
          </div>

          <div className="mt-6 border-t border-[#E3EFE7] pt-4">
            <Button
              variant="primary"
              className="w-full"
              rightIcon={<ArrowRight className="h-4 w-4" />}
              onClick={() => {
                toast(`Opening AI Tutor for ${selectedNode.data.label}`, { icon: '✨' })
                navigate('/ai-tutor')
              }}
            >
              Study in AI Tutor
            </Button>
          </div>
        </Card>
      </section>

      {/* 4. Knowledge Gap Report ("Your Learning Gaps") */}
      <section aria-label="Your Learning Gaps" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-heading text-xl font-semibold text-[#0F2419]">
              Your Learning Gaps
            </h2>
            <p className="text-sm text-[#4B6858]">
              Prioritised insights highlighting where missing prerequisites slow progress.
            </p>
          </div>
          <Badge variant="neutral">{subjectData.gaps.length} Detected</Badge>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {subjectData.gaps.map((gap, index) => (
            <motion.div
              key={gap.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: index * 0.06 }}
              whileHover={{ y: -3 }}
            >
              <Card hoverable className="flex h-full flex-col justify-between">
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600">
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
                        getPriorityBadgeClasses(gap.priority),
                      )}
                    >
                      {gap.priority}
                    </span>
                  </div>

                  <h3 className="font-heading text-base font-semibold text-[#0F2419]">
                    {gap.concept}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#4B6858]">
                    {gap.message}
                  </p>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      </section>

      {/* 5. Recommended Learning Actions */}
      <section aria-label="Recommended Learning Actions" className="space-y-4">
        <div>
          <h2 className="font-heading text-xl font-semibold text-[#0F2419]">
            Recommended Learning Actions
          </h2>
          <p className="text-sm text-[#4B6858]">
            Targeted next steps ordered to close your biggest knowledge gaps first.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {subjectData.recommendations.map((rec, index) => (
            <motion.div
              key={rec.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: index * 0.06 }}
              whileHover={{ y: -4 }}
            >
              <Card hoverable className="flex h-full flex-col justify-between">
                <div>
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
                        getPriorityBadgeClasses(rec.priority),
                      )}
                    >
                      {rec.priority}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#D3E4D9] bg-[#F8FCF9] px-2.5 py-1 text-xs text-[#4B6858]">
                      <Clock className="h-3 w-3 text-[#0D9488]" />
                      {rec.duration}
                    </span>
                  </div>

                  <div className="mb-2 flex items-center gap-2">
                    <BookOpenCheck className="h-4 w-4 shrink-0 text-[#10855B]" />
                    <h3 className="font-heading text-base font-semibold text-[#0F2419]">
                      {rec.title}
                    </h3>
                  </div>

                  <p className="text-sm leading-relaxed text-[#4B6858]">
                    {rec.explanation}
                  </p>
                </div>

                <div className="mt-6 border-t border-[#E3EFE7] pt-4">
                  <Button
                    variant="secondary"
                    className="w-full"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                    onClick={() => {
                      toast(`Starting: ${rec.title}`, { icon: '🚀' })
                      navigate(rec.targetRoute)
                    }}
                  >
                    Start Learning
                  </Button>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      </section>
    </motion.div>
  )
}
