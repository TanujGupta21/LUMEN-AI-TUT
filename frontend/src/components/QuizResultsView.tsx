import { motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Compass,
  Gauge,
  RotateCcw,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, Card, CardDescription, CardHeader, CardTitle } from '@/components'
import {
  computeConceptPerformance,
  formatElapsedTime,
  generateRecommendations,
  type QuestionResultRecord,
} from '@/data/quiz'
import { cn } from '@/utils/cn'

export interface QuizResultsViewProps {
  subject: string
  records: QuestionResultRecord[]
  elapsedSeconds: number
  onRetryQuiz: () => void
}

export function QuizResultsView({
  subject,
  records,
  elapsedSeconds,
  onRetryQuiz,
}: QuizResultsViewProps) {
  const navigate = useNavigate()

  const summary = useMemo(() => {
    const total = records.length || 1
    const correct = records.filter((r) => r.isCorrect).length
    const incorrect = records.length - correct
    const accuracy = Math.round((correct / total) * 100)
    const avgConfidence = (
      records.reduce((acc, r) => acc + r.confidence, 0) / total
    ).toFixed(1)
    const illusions = records.filter((r) => r.illusionOfKnowing).length
    const conceptPerf = computeConceptPerformance(records)
    const masteredConcepts = conceptPerf
      .filter((c) => c.status === 'Strong')
      .map((c) => c.concept)
    const revisionConcepts = conceptPerf
      .filter((c) => c.status !== 'Strong')
      .map((c) => c.concept)
    const recommendations = generateRecommendations(conceptPerf)

    return {
      total: records.length,
      correct,
      incorrect,
      accuracy,
      avgConfidence,
      illusions,
      conceptPerf,
      masteredConcepts,
      revisionConcepts,
      recommendations,
    }
  }, [records])

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-8"
    >
      {/* Top Performance Summary Banner */}
      <Card className="relative overflow-hidden border-[#D3E4D9] p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#10855B]/15 blur-[100px]"
        />
        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="primary" dot>
                {subject}
              </Badge>
              <Badge variant="secondary">Quiz Completed</Badge>
              {summary.illusions > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                  <AlertTriangle className="h-3 w-3" />
                  {summary.illusions} Illusion of Knowing{' '}
                  {summary.illusions === 1 ? 'Flag' : 'Flags'}
                </span>
              )}
            </div>

            <h2 className="font-heading text-2xl font-bold text-[#0F2419] sm:text-3xl">
              Performance Summary
            </h2>
            <p className="text-sm text-[#4B6858]">
              Review your accuracy, confidence calibration, and personalised next study steps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              leftIcon={<RotateCcw className="h-4 w-4" />}
              onClick={onRetryQuiz}
            >
              Retry Quiz
            </Button>
            <Button
              variant="secondary"
              leftIcon={<Compass className="h-4 w-4" />}
              onClick={() => navigate('/knowledge-map')}
            >
              Review Weak Concepts
            </Button>
            <Button
              variant="primary"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={() => navigate('/dashboard')}
            >
              Back to Dashboard
            </Button>
          </div>
        </div>

        {/* Summary Metric Grid */}
        <div className="relative z-10 mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
            <span className="text-xs text-[#4B6858]">Total Questions</span>
            <div className="mt-1 font-heading text-2xl font-bold text-[#0F2419]">
              {summary.total}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Correct
            </span>
            <div className="mt-1 font-heading text-2xl font-bold text-emerald-950">
              {summary.correct}
            </div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
            <span className="inline-flex items-center gap-1 text-xs text-rose-700">
              <XCircle className="h-3.5 w-3.5" />
              Incorrect
            </span>
            <div className="mt-1 font-heading text-2xl font-bold text-rose-950">
              {summary.incorrect}
            </div>
          </div>

          <div className="rounded-xl border border-[#10855B]/25 bg-[#E3F5EC] p-4">
            <span className="inline-flex items-center gap-1 text-xs text-[#0D6E4B]">
              <Target className="h-3.5 w-3.5" />
              Accuracy
            </span>
            <div className="mt-1 font-heading text-2xl font-bold text-[#0F2419]">
              {summary.accuracy}%
            </div>
          </div>

          <div className="rounded-xl border border-[#0D9488]/25 bg-[#E0F5F3] p-4">
            <span className="inline-flex items-center gap-1 text-xs text-[#0F766E]">
              <Gauge className="h-3.5 w-3.5" />
              Avg Confidence
            </span>
            <div className="mt-1 font-heading text-2xl font-bold text-[#0F2419]">
              {summary.avgConfidence} / 5
            </div>
          </div>

          <div className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
            <span className="inline-flex items-center gap-1 text-xs text-[#4B6858]">
              <Clock className="h-3.5 w-3.5 text-[#10855B]" />
              Time Taken
            </span>
            <div className="mt-1 font-heading text-2xl font-bold text-[#0F2419]">
              {formatElapsedTime(elapsedSeconds)}
            </div>
          </div>
        </div>

        {/* Mastered vs Revision Summary Chips */}
        <div className="relative z-10 mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <Award className="h-4 w-4" />
              Concepts Mastered ({summary.masteredConcepts.length})
            </div>
            {summary.masteredConcepts.length === 0 ? (
              <p className="text-xs text-[#4B6858]">
                Keep practising — concepts above 80% accuracy appear here.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {summary.masteredConcepts.map((c) => (
                  <Badge key={c} variant="secondary">
                    {c}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-amber-700">
              <AlertTriangle className="h-4 w-4" />
              Concepts Requiring Revision ({summary.revisionConcepts.length})
            </div>
            {summary.revisionConcepts.length === 0 ? (
              <p className="text-xs text-[#4B6858]">
                Great job! No weak concepts flagged in this session.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {summary.revisionConcepts.map((c) => (
                  <Badge key={c} variant="primary">
                    {c}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Concept Performance Analysis */}
      <section aria-label="Your Concept Performance" className="space-y-4">
        <div>
          <h3 className="font-heading text-xl font-semibold text-[#0F2419]">
            Your Concept Performance
          </h3>
          <p className="text-sm text-[#4B6858]">
            Breakdown of accuracy and mastery status per tested concept.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {summary.conceptPerf.map((item) => {
            const statusClasses =
              item.status === 'Strong'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : item.status === 'Improving'
                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                  : 'border-rose-200 bg-rose-50 text-rose-700'

            const barClass =
              item.status === 'Strong'
                ? 'bg-emerald-500'
                : item.status === 'Improving'
                  ? 'bg-amber-500'
                  : 'bg-rose-500'

            return (
              <Card key={item.concept} hoverable>
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-heading text-base font-semibold text-[#0F2419]">
                      {item.concept}
                    </h4>
                    <p className="mt-0.5 text-xs text-[#4B6858]">
                      {item.correct} of {item.total} correct
                    </p>
                  </div>
                  <span
                    className={cn(
                      'inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium',
                      statusClasses,
                    )}
                  >
                    {item.status}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#4B6858]">Accuracy</span>
                    <span className="font-mono font-semibold text-[#0F2419]">
                      {item.accuracy}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#E3EFE7]">
                    <div
                      style={{ width: `${item.accuracy}%` }}
                      className={cn('h-full rounded-full transition-all duration-500', barClass)}
                    />
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      </section>

      {/* Recommended Next Actions */}
      <section aria-label="Recommended Next Actions" className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Recommended Next Actions</CardTitle>
            <CardDescription>
              Personalised study steps generated from your quiz performance.
            </CardDescription>
          </div>
          <Sparkles className="h-5 w-5 text-[#0D9488]" />
        </CardHeader>

        <div className="grid gap-5 md:grid-cols-3">
          {summary.recommendations.map((rec) => (
            <Card key={rec.id} hoverable className="flex flex-col justify-between">
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <Badge variant="primary">Recommended</Badge>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#D3E4D9] bg-[#F8FCF9] px-2.5 py-1 text-xs text-[#4B6858]">
                    <Clock className="h-3 w-3 text-[#0D9488]" />
                    {rec.duration}
                  </span>
                </div>
                <h4 className="font-heading text-base font-semibold text-[#0F2419]">
                  {rec.title}
                </h4>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4B6858]">
                  {rec.reason}
                </p>
              </div>

              <div className="mt-5 border-t border-[#E3EFE7] pt-4">
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                  onClick={() => navigate(rec.route)}
                >
                  Start Revision
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </motion.div>
  )
}
