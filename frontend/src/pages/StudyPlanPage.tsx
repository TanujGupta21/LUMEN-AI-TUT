import { motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Clock,
  FileText,
  GitBranch,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, Card, PageHeader } from '@/components'
import {
  api,
  getStoredStudent,
  type GapReportResponse,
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

export function StudyPlanPage() {
  const navigate = useNavigate()
  const student = getStoredStudent()
  const [plan, setPlan] = useState<StudyPlanItem[]>([])
  const [generatedAt, setGeneratedAt] = useState<string>('')
  const [gapsReport, setGapsReport] = useState<GapReportResponse>({
    gaps: [],
    most_critical_gap: null,
  })
  const [examDate, setExamDate] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isRegenerating, setIsRegenerating] = useState(false)

  const loadAll = useCallback(
    async (refresh = false) => {
      if (!student) return
      if (refresh) setIsRegenerating(true)
      else setIsLoading(true)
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
        toast.error(err instanceof Error ? err.message : 'Could not load study plan')
      } finally {
        setIsLoading(false)
        setIsRegenerating(false)
      }
    },
    [student?.id, examDate],
  )

  useEffect(() => {
    void loadAll(false)
  }, [student?.id])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Here is what you should study tonight"
        description="Prioritized by prerequisite root gaps first, then weakest concepts, then untested topics."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-[#D3E4D9] bg-[#EBF4EE] p-0.5">
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="rounded-[9px] px-3 py-1.5 text-xs font-medium text-[#4B6858] hover:text-[#0F2419]"
              >
                Topic Map
              </button>
              <button
                type="button"
                onClick={() => navigate('/plan')}
                className="rounded-[9px] bg-[#10855B] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Study Plan &amp; Gaps
              </button>
            </div>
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
              variant="primary"
              disabled={isRegenerating}
              leftIcon={
                <RefreshCw className={cn('h-4 w-4', isRegenerating && 'animate-spin')} />
              }
              onClick={() => loadAll(true)}
            >
              Regenerate
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <Card className="flex items-center justify-center gap-3 p-12 text-sm text-[#4B6858]">
          <Loader2 className="h-5 w-5 animate-spin text-[#10855B]" />
          Building your personalized tonight study plan...
        </Card>
      ) : (
        <>
          {/* Tonight's Plan */}
          <Card className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-semibold text-[#0F2419]">
                Tonight&apos;s Priority Topics ({plan.length})
              </h3>
              {generatedAt && (
                <span className="text-xs text-[#4B6858]">
                  Updated {new Date(generatedAt).toLocaleTimeString()}
                </span>
              )}
            </div>

            {plan.length === 0 ? (
              <p className="text-sm text-[#4B6858]">
                Upload study materials and take a quick quiz to generate a personalized study plan.
              </p>
            ) : (
              <div className="space-y-3">
                {plan.map((item, idx) => (
                  <motion.div
                    key={`${item.concept}-${idx}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, delay: idx * 0.06 }}
                    whileHover={{ x: 4 }}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#10855B]">#{idx + 1}</span>
                        <span className="font-heading text-base font-semibold text-[#0F2419]">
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
                      <p className="text-sm text-[#4B6858]">{item.reason}</p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs text-[#0F2419]">
                      <span className="inline-flex items-center gap-1 rounded-lg border border-[#D3E4D9] bg-white px-2.5 py-1">
                        <Clock className="h-3.5 w-3.5 text-[#0D9488]" />
                        {item.estimated_minutes} min
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg border border-[#D3E4D9] bg-white px-2.5 py-1">
                        <FileText className="h-3.5 w-3.5 text-[#10855B]" />
                        {item.study_from_doc}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </Card>

          {/* Prerequisite Gap Report */}
          <Card className="space-y-4 p-6">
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
                  Most Critical Root Gap: {gapsReport.most_critical_gap}
                </Badge>
              )}
            </div>

            {gapsReport.gaps.length === 0 ? (
              <p className="text-sm text-[#4B6858]">
                No prerequisite knowledge gaps detected yet. Complete a quiz to uncover hidden root
                gaps.
              </p>
            ) : (
              <div className="space-y-3">
                {gapsReport.gaps.map((gap, idx) => (
                  <div
                    key={`${gap.weak_concept}-${gap.root_gap_concept}-${idx}`}
                    className="space-y-3 rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4"
                  >
                    <p className="text-sm text-[#0F2419]">{gap.explanation}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {gap.chain.map((nodeName, stepIdx) => (
                        <motion.div
                          key={`${nodeName}-${stepIdx}`}
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.2, delay: stepIdx * 0.08 }}
                          className="flex items-center gap-2"
                        >
                          <span
                            className={cn(
                              'rounded-lg border px-2.5 py-1 text-xs font-medium',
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
                            <ArrowRight className="h-3.5 w-3.5 text-[#10855B]" />
                          )}
                        </motion.div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
