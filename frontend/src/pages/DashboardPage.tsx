import { AnimatePresence, motion } from 'framer-motion'
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Calendar,
  CheckSquare,
  Clock,
  FileText,
  GitBranch,
  Loader2,
  Network,
  RefreshCw,
  Sparkles,
  UploadCloud,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, Card, PageHeader } from '@/components'
import {
  api,
  getStoredStudent,
  type ConceptSummaryResponse,
  type DocumentRecord,
  type GapReportResponse,
  type GraphEdge,
  type GraphNode,
  type StudyPlanItem,
} from '@/lib/api'
import { cn } from '@/utils/cn'

function priorityStyle(priority: string): string {
  switch (priority.toLowerCase()) {
    case 'high':
    case 'critical':
      return 'border-rose-200 bg-rose-50 text-rose-700'
    case 'medium':
      return 'border-amber-200 bg-amber-50 text-amber-800'
    default:
      return 'border-[#0D9488]/25 bg-[#E0F5F3] text-[#0F766E]'
  }
}

function statusLabel(status: GraphNode['status']): string {
  switch (status) {
    case 'mastered':
      return 'Mastered (>80%)'
    case 'improving':
      return 'Improving (40–80%)'
    case 'weak':
      return 'Weak (<40%)'
    default:
      return 'Not Tested'
  }
}

export function DashboardPage() {
  const navigate = useNavigate()
  const student = getStoredStudent()

  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [graphNodes, setGraphNodes] = useState<GraphNode[]>([])
  const [graphEdges, setGraphEdges] = useState<GraphEdge[]>([])
  const [openedTopic, setOpenedTopic] = useState<GraphNode | null>(null)
  const [topicSummary, setTopicSummary] = useState<ConceptSummaryResponse | null>(null)
  const [isLoadingSummary, setIsLoadingSummary] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [plan, setPlan] = useState<StudyPlanItem[]>([])
  const [generatedAt, setGeneratedAt] = useState<string>('')
  const [gapsReport, setGapsReport] = useState<GapReportResponse>({
    gaps: [],
    most_critical_gap: null,
  })
  const [examDate, setExamDate] = useState('')
  const [isPlanLoading, setIsPlanLoading] = useState(true)
  const [isRegenerating, setIsRegenerating] = useState(false)

  const loadStudyPlanAndGaps = useCallback(
    async (refresh = false) => {
      if (!student) return
      if (refresh) setIsRegenerating(true)
      else setIsPlanLoading(true)
      try {
        const [planRes, gapRes] = await Promise.all([
          api.getStudyPlan(student.id, { examDate: examDate || undefined, refresh }),
          api.getGaps(student.id),
        ])
        setPlan(planRes.plan)
        setGeneratedAt(planRes.generated_at)
        setGapsReport(gapRes)
        if (refresh) toast.success('Fresh study plan generated!')
      } catch (err) {
        if (refresh) {
          toast.error(err instanceof Error ? err.message : 'Could not regenerate study plan')
        }
      } finally {
        setIsPlanLoading(false)
        setIsRegenerating(false)
      }
    },
    [student?.id, examDate],
  )

  useEffect(() => {
    if (!student) return
    let active = true
    setIsLoading(true)
    Promise.all([api.getDocuments(student.id), api.getGraph(student.id)])
      .then(([docsRes, graphRes]) => {
        if (!active) return
        setDocuments(docsRes.documents)
        setGraphNodes(graphRes.nodes)
        setGraphEdges(graphRes.edges)
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (active) setIsLoading(false)
      })
    void loadStudyPlanAndGaps(false)
    return () => {
      active = false
    }
  }, [student?.id])

  const openTopicDetail = async (node: GraphNode) => {
    if (!student) return
    setOpenedTopic(node)
    setTopicSummary(null)
    setIsLoadingSummary(true)
    try {
      const res = await api.getConceptSummary(student.id, node.id)
      setTopicSummary(res)
    } catch (err) {
      console.error(err)
    } finally {
      setIsLoadingSummary(false)
    }
  }

  const flowNodes: Node[] = useMemo(() => {
    if (graphNodes.length === 0) return []

    // Topological layer layout: place prerequisite roots on the left, dependents on the right
    const incoming = new Map<number, number[]>()
    for (const n of graphNodes) incoming.set(n.id, [])
    for (const e of graphEdges) {
      if (incoming.has(e.target) && incoming.has(e.source) && e.source !== e.target) {
        incoming.get(e.target)!.push(e.source)
      }
    }

    const depthMemo = new Map<number, number>()
    const visiting = new Set<number>()
    const getDepth = (id: number): number => {
      if (depthMemo.has(id)) return depthMemo.get(id)!
      if (visiting.has(id)) return 0
      visiting.add(id)
      const parents = incoming.get(id) ?? []
      const d = parents.length > 0 ? 1 + Math.max(...parents.map(getDepth)) : 0
      visiting.delete(id)
      depthMemo.set(id, d)
      return d
    }

    const hasEdges = graphEdges.length > 0
    const rowCounters = new Map<number, number>()
    const colsFallback = 3

    return graphNodes.map((node, index) => {
      let col: number
      let row: number
      if (hasEdges) {
        col = getDepth(node.id)
        row = rowCounters.get(col) ?? 0
        rowCounters.set(col, row + 1)
      } else {
        col = index % colsFallback
        row = Math.floor(index / colsFallback)
      }
      return {
        id: String(node.id),
        position: { x: 40 + col * 245, y: 40 + row * 125 },
        data: {
          label: (
            <div className="text-left">
              <div className="text-xs font-semibold text-[#0F2419]">{node.name}</div>
              <div className="mt-1 text-[10px] text-[#4B6858]">
                {node.correct_rate !== null
                  ? `${Math.round(node.correct_rate * 100)}% mastery`
                  : 'Click to explore'}
              </div>
            </div>
          ),
        },
        style: {
          background: 'rgba(255, 255, 255, 0.92)',
          border: `2px solid ${node.color}`,
          borderRadius: '14px',
          padding: '10px 14px',
          width: 196,
          cursor: 'pointer',
          boxShadow: `0 6px 18px -8px ${node.color}`,
        },
      }
    })
  }, [graphNodes, graphEdges])

  const flowEdges: Edge[] = useMemo(() => {
    return graphEdges.map((e) => ({
      id: e.id,
      source: String(e.source),
      target: String(e.target),
      animated: true,
      style: { stroke: '#10855B', strokeWidth: 2 },
      markerEnd: { type: MarkerType.ArrowClosed, color: '#10855B' },
    }))
  }, [graphEdges])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Study Plan &amp; Topic Map"
        description="See what to study tonight, spot prerequisite root gaps, and explore every topic across your notes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-[#D3E4D9] bg-white px-3 py-1.5 shadow-sm">
              <Calendar className="h-3.5 w-3.5 text-[#4B6858]" />
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                aria-label="Exam date"
                className="bg-transparent text-xs text-[#0F2419] focus:outline-none"
              />
            </div>
            <Button
              variant="outline"
              disabled={isRegenerating}
              leftIcon={
                <RefreshCw className={cn('h-4 w-4', isRegenerating && 'animate-spin')} />
              }
              onClick={() => void loadStudyPlanAndGaps(true)}
            >
              Regenerate
            </Button>
            <Button
              variant="outline"
              leftIcon={<Bot className="h-4 w-4" />}
              onClick={() => navigate('/tutor')}
            >
              Ask AI Tutor
            </Button>
            <Button
              variant="primary"
              leftIcon={<CheckSquare className="h-4 w-4" />}
              onClick={() => navigate('/quiz?autoStart=1')}
            >
              Start Revision
            </Button>
          </div>
        }
      />

      {/* Section 1: Tonight's Priority Plan & Prerequisite Gaps */}
      <div id="study-plan" className="grid gap-6 lg:grid-cols-12">
        <Card className="space-y-4 p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading text-base font-semibold text-[#0F2419]">
              Tonight&apos;s Priority Topics ({plan.length})
            </h3>
            {generatedAt && (
              <span className="text-xs text-[#4B6858]">
                Updated {new Date(generatedAt).toLocaleTimeString()}
              </span>
            )}
          </div>

          {isPlanLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-[#4B6858]">
              <Loader2 className="h-4 w-4 animate-spin text-[#10855B]" />
              Building your personalized study plan...
            </div>
          ) : plan.length === 0 ? (
            <p className="text-sm text-[#4B6858]">
              Upload study materials and take a quick quiz to generate a personalized study plan.
            </p>
          ) : (
            <div className="space-y-3">
              {plan.map((item, idx) => (
                <motion.div
                  key={`${item.concept}-${idx}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: idx * 0.05 }}
                  whileHover={{ x: 3 }}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#10855B]">#{idx + 1}</span>
                      <span className="font-heading text-[15px] font-semibold text-[#0F2419]">
                        {item.concept}
                      </span>
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase',
                          priorityStyle(item.priority),
                        )}
                      >
                        {item.priority}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#4B6858]">{item.reason}</p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-[#0F2419]">
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#D3E4D9] bg-white px-2 py-1">
                      <Clock className="h-3 w-3 text-[#0D9488]" />
                      {item.estimated_minutes}m
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/tutor?topic=${encodeURIComponent(item.concept)}`)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#10855B]/30 bg-[#E3F5EC] px-2.5 py-1 text-xs font-semibold text-[#0D6E4B] transition hover:bg-[#D1F0E1]"
                    >
                      Revise
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-4 p-6 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-[#0D9488]" />
              <h3 className="font-heading text-base font-semibold text-[#0F2419]">
                Prerequisite Gap Report
              </h3>
            </div>
            {gapsReport.most_critical_gap && (
              <Badge variant="secondary" className="border-rose-200 bg-rose-50 text-rose-700">
                <AlertTriangle className="mr-1 h-3 w-3" />
                Root Gap: {gapsReport.most_critical_gap}
              </Badge>
            )}
          </div>

          {isPlanLoading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-[#4B6858]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0D9488]" />
              Analyzing prerequisite dependencies...
            </div>
          ) : gapsReport.gaps.length === 0 ? (
            <p className="text-sm text-[#4B6858]">
              No prerequisite knowledge gaps detected yet. Complete a quiz to uncover hidden root
              gaps.
            </p>
          ) : (
            <div className="space-y-3">
              {gapsReport.gaps.map((gap, idx) => (
                <div
                  key={`${gap.weak_concept}-${gap.root_gap_concept}-${idx}`}
                  className="space-y-2.5 rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-3.5"
                >
                  <p className="text-xs leading-relaxed text-[#0F2419]">{gap.explanation}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {gap.chain.map((nodeName, stepIdx) => (
                      <div key={`${nodeName}-${stepIdx}`} className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            'rounded-lg border px-2 py-0.5 text-[11px] font-medium',
                            stepIdx === 0
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : stepIdx === gap.chain.length - 1
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-[#D3E4D9] bg-white text-[#0F2419]',
                          )}
                        >
                          {nodeName}
                        </span>
                        {stepIdx < gap.chain.length - 1 && (
                          <ArrowRight className="h-3 w-3 text-[#10855B]" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {isLoading ? (
        <Card className="flex items-center justify-center gap-3 p-12 text-sm text-[#4B6858]">
          <Loader2 className="h-5 w-5 animate-spin text-[#10855B]" />
          Loading your knowledge map...
        </Card>
      ) : graphNodes.length === 0 ? (
        <Card className="space-y-4 p-10 text-center">
          <Network className="mx-auto h-10 w-10 text-[#10855B]" />
          <h3 className="font-heading text-lg font-semibold text-[#0F2419]">No concepts mapped yet</h3>
          <p className="text-sm text-[#4B6858]">
            Upload your notes, slides, PDFs, or handwritten images to build your knowledge map.
          </p>
          <Button
            variant="primary"
            leftIcon={<UploadCloud className="h-4 w-4" />}
            onClick={() => navigate('/upload')}
          >
            Upload Study Material
          </Button>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left panel: Uploaded documents */}
          <Card className="space-y-4 p-5 lg:col-span-3">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-sm font-semibold text-[#0F2419]">
                Uploaded Docs ({documents.length})
              </h3>
              <Button size="sm" variant="ghost" onClick={() => navigate('/upload')}>
                + Add
              </Button>
            </div>
            <div className="space-y-2">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center gap-2.5 rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-3"
                >
                  <FileText className="h-4 w-4 shrink-0 text-[#0D9488]" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-[#0F2419]">{doc.filename}</div>
                    <div className="text-[10px] text-[#4B6858]">
                      {doc.file_type.toUpperCase()} • {doc.status}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Center: Knowledge Map OR Topic Deep-Dive View */}
          <Card className="space-y-4 overflow-hidden p-5 lg:col-span-6">
            <AnimatePresence mode="wait">
              {openedTopic ? (
                <motion.div
                  key={`topic-${openedTopic.id}`}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className="space-y-5"
                >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3EFE7] pb-3">
                  <Button
                    size="sm"
                    variant="ghost"
                    leftIcon={<ArrowLeft className="h-4 w-4" />}
                    onClick={() => setOpenedTopic(null)}
                  >
                    Back to Graph
                  </Button>
                  <Badge variant="secondary">{statusLabel(openedTopic.status)}</Badge>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-[#10855B]" />
                    <h3 className="font-heading text-xl font-bold text-[#0F2419]">
                      {openedTopic.name}
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs text-[#4B6858]">
                    <span>Attempts: {openedTopic.attempts}</span>
                    <span>
                      Accuracy:{' '}
                      {openedTopic.correct_rate !== null
                        ? `${Math.round(openedTopic.correct_rate * 100)}%`
                        : 'Not tested'}
                    </span>
                    <span>
                      Confidence:{' '}
                      {openedTopic.confidence_score !== null
                        ? `${Math.round(openedTopic.confidence_score * 100)}%`
                        : 'N/A'}
                    </span>
                  </div>
                </div>

                {isLoadingSummary ? (
                  <div className="flex items-center gap-3 rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-6 text-sm text-[#4B6858]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#10855B]" />
                    Generating topic summary from your notes...
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-2 rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#0D9488]">
                        <BookOpen className="h-3.5 w-3.5" />
                        Core Idea &amp; Summary
                      </div>
                      <p className="text-sm leading-relaxed text-[#0F2419]">
                        {topicSummary?.summary ||
                          openedTopic.description ||
                          'Review this topic in your uploaded study notes.'}
                      </p>
                      {topicSummary?.source_doc && (
                        <div className="pt-1 text-[11px] text-[#4B6858]">
                          Source: {topicSummary.source_doc}
                        </div>
                      )}
                    </div>

                    {topicSummary && topicSummary.key_points.length > 0 && (
                      <div className="space-y-2 rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
                        <div className="text-xs font-semibold text-[#0D6E4B]">Key Takeaways</div>
                        <ul className="list-disc space-y-1.5 pl-4 text-sm text-[#0F2419]">
                          {topicSummary.key_points.map((pt, idx) => (
                            <li key={idx}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Topic-specific Quiz option beneath the summary */}
                <div className="flex flex-col gap-3 rounded-xl border border-[#10855B]/25 bg-[#E3F5EC] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-sm font-semibold text-[#0F2419]">
                      Practice {openedTopic.name}
                    </div>
                    <div className="text-xs text-[#4B6858]">
                      Take a focused quiz specifically on this topic.
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Bot className="h-4 w-4" />}
                      onClick={() =>
                        navigate(`/tutor?topic=${encodeURIComponent(openedTopic.name)}`)
                      }
                    >
                      Ask Tutor
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<CheckSquare className="h-4 w-4" />}
                      onClick={() =>
                        navigate(
                          `/quiz?conceptId=${openedTopic.id}&conceptName=${encodeURIComponent(openedTopic.name)}`,
                        )
                      }
                    >
                      Quiz on This Topic
                    </Button>
                  </div>
                </div>
                </motion.div>
              ) : (
                <motion.div
                  key="knowledge-graph"
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 16 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-heading text-sm font-semibold text-[#0F2419]">
                    Concept Knowledge Map
                  </h3>
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#4B6858]">
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" /> Mastered
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" /> Improving
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" /> Weak
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#71717A]" /> Untested
                    </span>
                  </div>
                </div>

                <div className="h-[460px] w-full overflow-hidden rounded-xl border border-[#D3E4D9] bg-[#F4F9F6]">
                  <ReactFlow
                    nodes={flowNodes}
                    edges={flowEdges}
                    fitView
                    onNodeClick={(_, node) => {
                      const found = graphNodes.find((g) => String(g.id) === node.id)
                      if (found) void openTopicDetail(found)
                    }}
                  >
                    <Background variant={BackgroundVariant.Dots} color="#B8D4C2" gap={18} />
                    <Controls />
                  </ReactFlow>
                </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>

          {/* Right panel: Topics & Mastery bars */}
          <Card className="space-y-4 p-5 lg:col-span-3">
            <h3 className="font-heading text-sm font-semibold text-[#0F2419]">
              Topics &amp; Mastery
            </h3>
            <div className="max-h-[490px] space-y-3 overflow-y-auto pr-1">
              {graphNodes.map((c) => {
                const pct = c.correct_rate !== null ? Math.round(c.correct_rate * 100) : 0
                const isSelected = openedTopic?.id === c.id
                return (
                  <motion.button
                    key={c.id}
                    type="button"
                    whileHover={{ x: 2 }}
                    whileTap={{ scale: 0.99 }}
                    onClick={() => void openTopicDetail(c)}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-[#10855B] bg-[#DCF2E7]'
                        : 'border-[#D3E4D9] bg-[#F8FCF9] hover:border-[#10855B]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-[#0F2419]">{c.name}</span>
                      <span className="shrink-0 text-[#4B6858]">
                        {c.correct_rate !== null ? `${pct}%` : 'Open →'}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#DCECE2]">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.55, ease: 'easeOut' }}
                        className="h-full rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                    </div>
                  </motion.button>
                )
              })}
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
