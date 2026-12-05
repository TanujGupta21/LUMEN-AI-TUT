import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  HelpCircle,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  XCircle,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Badge, Button, Card, CountUp, PageHeader } from '@/components'
import {
  api,
  getStoredStudent,
  type QuizEvaluationResponse,
  type QuizQuestionItem,
  type QuizSessionSummary,
} from '@/lib/api'
import { cn } from '@/utils/cn'

type ScreenPhase = 'setup' | 'active' | 'summary'
type QuizMode = 'learn' | 'test'

export function PracticeQuizPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const student = getStoredStudent()

  const paramConceptId = searchParams.get('conceptId')
  const paramConceptName = searchParams.get('conceptName')
  const paramSessionId = searchParams.get('sessionId')
  const autoStartParam = searchParams.get('autoStart')
  const focusedConceptId = paramConceptId ? Number(paramConceptId) : undefined
  const chatSessionId = paramSessionId ? Number(paramSessionId) : undefined
  const autoStartedRef = useRef(false)

  const [screenPhase, setScreenPhase] = useState<ScreenPhase>('setup')
  const [quizMode, setQuizMode] = useState<QuizMode>('learn')
  const [numQuestions, setNumQuestions] = useState(focusedConceptId ? 3 : 5)
  const [focusChatDoubts, setFocusChatDoubts] = useState(true)
  const [focusedDoubtTopics, setFocusedDoubtTopics] = useState<string[]>([])

  const [sessionId, setSessionId] = useState<number | null>(null)
  const [questions, setQuestions] = useState<QuizQuestionItem[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)

  const [answerText, setAnswerText] = useState('')
  const [confidence, setConfidence] = useState<number>(3)
  const [showHint, setShowHint] = useState(false)
  const [showFullExplanation, setShowFullExplanation] = useState(false)
  const [evaluation, setEvaluation] = useState<QuizEvaluationResponse | null>(null)
  const [summary, setSummary] = useState<QuizSessionSummary | null>(null)

  const [isStarting, setIsStarting] = useState(false)
  const [isEvaluating, setIsEvaluating] = useState(false)

  useEffect(() => {
    if (focusedConceptId) {
      setNumQuestions(3)
    }
  }, [focusedConceptId])

  useEffect(() => {
    if (!student || autoStartedRef.current) return
    if (autoStartParam === '1') {
      autoStartedRef.current = true
      searchParams.delete('autoStart')
      searchParams.delete('fromChat')
      searchParams.delete('sessionId')
      setSearchParams(searchParams, { replace: true })
      void handleStartQuiz('learn')
    }
  }, [student?.id, autoStartParam])

  const currentQuestion = questions[currentIndex]

  const resetQuestionState = () => {
    setAnswerText('')
    setConfidence(3)
    setShowHint(false)
    setShowFullExplanation(false)
    setEvaluation(null)
  }

  const handleStartQuiz = async (modeOverride?: QuizMode) => {
    if (!student) return
    if (modeOverride) setQuizMode(modeOverride)
    setIsStarting(true)
    try {
      const res = await api.startQuiz(student.id, numQuestions, focusedConceptId, {
        sessionId: Number.isFinite(chatSessionId) ? chatSessionId : undefined,
        focusChatDoubts,
      })
      setSessionId(res.session_id)
      setQuestions(res.questions)
      setFocusedDoubtTopics(res.doubt_topics ?? [])
      setCurrentIndex(0)
      resetQuestionState()
      setSummary(null)
      setScreenPhase('active')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not start quiz')
    } finally {
      setIsStarting(false)
    }
  }

  const handleSubmitAnswer = async (usedDontKnow = false) => {
    if (!student || !sessionId || !currentQuestion) return
    const submittedText = usedDontKnow
      ? answerText.trim() || "I didn't know — reviewed full explanation."
      : answerText.trim()

    if (!usedDontKnow && !submittedText) {
      toast.error('Please write your answer or click "I don\'t know / Partial Hint".')
      return
    }

    setIsEvaluating(true)
    try {
      const evalRes = await api.submitQuizAnswer({
        session_id: sessionId,
        student_id: student.id,
        concept_id: currentQuestion.concept_id,
        question: currentQuestion.question,
        student_answer: submittedText,
        correct_answer: currentQuestion.full_answer,
        confidence_given: usedDontKnow ? 1 : confidence,
      })
      setEvaluation(evalRes)
      setShowFullExplanation(true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to evaluate answer')
    } finally {
      setIsEvaluating(false)
    }
  }

  const handleNextQuestion = async () => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((i) => i + 1)
      resetQuestionState()
      return
    }

    if (!sessionId) return
    try {
      const sessionSummary = await api.getQuizSession(sessionId)
      setSummary(sessionSummary)
      setScreenPhase('summary')
      window.dispatchEvent(new Event('lumen-progress-updated'))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load quiz summary')
    }
  }

  const wrongAnswers = summary?.answers.filter((a) => !a.is_correct) ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Revision & Mastery Check"
        description="Test your recall on your notes — weak or untested topics are prioritized automatically, with instant feedback and 1-click tutor review."
      />

      {screenPhase === 'setup' && isStarting && (
        <Card className="mx-auto flex max-w-xl items-center justify-center gap-3 p-12 text-sm text-[#4B6858]">
          <Loader2 className="h-5 w-5 animate-spin text-[#10855B]" />
          Preparing your personalized revision quiz...
        </Card>
      )}

      {screenPhase === 'setup' && !isStarting && (
        <div className="mx-auto max-w-2xl space-y-5">
          {focusedConceptId && (
            <Card className="flex flex-wrap items-center justify-between gap-3 border-[#10855B]/30 bg-[#E3F5EC] p-4">
              <div className="flex items-center gap-2 text-sm text-[#0F2419]">
                <Sparkles className="h-4 w-4 text-[#10855B]" />
                <span>
                  Focused Revision: <strong>{paramConceptName || `Concept #${focusedConceptId}`}</strong>
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  searchParams.delete('conceptId')
                  searchParams.delete('conceptName')
                  setSearchParams(searchParams)
                  setNumQuestions(5)
                }}
              >
                Switch to All Topics
              </Button>
            </Card>
          )}

          <Card className="space-y-6 p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <Badge variant="primary" dot>
                  Smart Revision
                </Badge>
                <h3 className="pt-1 font-heading text-xl font-bold text-[#0F2419]">
                  Ready to test what you&apos;ve learnt?
                </h3>
                <p className="text-sm text-[#4B6858]">
                  {focusedConceptId
                    ? 'Generates targeted questions for your selected topic.'
                    : 'Prioritizes topics you had doubts about in AI Tutor chat, plus weak or untested concepts.'}
                </p>
              </div>
            </div>

            <div className="grid gap-4 rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#4B6858]">Quiz Length</div>
                <div className="flex gap-2">
                  {[
                    { count: 3, label: 'Quick (3)' },
                    { count: 5, label: 'Standard (5)' },
                    { count: 8, label: 'Deep (8)' },
                  ].map((opt) => (
                    <button
                      key={opt.count}
                      type="button"
                      onClick={() => setNumQuestions(opt.count)}
                      className={cn(
                        'flex-1 rounded-lg border px-2.5 py-2 text-xs font-medium transition-all',
                        numQuestions === opt.count
                          ? 'border-[#10855B] bg-[#DCF2E7] text-[#0B5D3F]'
                          : 'border-[#D3E4D9] bg-white text-[#4B6858] hover:text-[#0F2419]',
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[#4B6858]">Support Level</div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setQuizMode('learn')}
                    className={cn(
                      'flex-1 rounded-lg border px-2.5 py-2 text-xs font-medium transition-all',
                      quizMode === 'learn'
                        ? 'border-[#10855B] bg-[#DCF2E7] text-[#0B5D3F]'
                        : 'border-[#D3E4D9] bg-white text-[#4B6858] hover:text-[#0F2419]',
                    )}
                  >
                    With Hints
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuizMode('test')}
                    className={cn(
                      'flex-1 rounded-lg border px-2.5 py-2 text-xs font-medium transition-all',
                      quizMode === 'test'
                        ? 'border-[#10855B] bg-[#DCF2E7] text-[#0B5D3F]'
                        : 'border-[#D3E4D9] bg-white text-[#4B6858] hover:text-[#0F2419]',
                    )}
                  >
                    Exam Check
                  </button>
                </div>
              </div>
            </div>

            {!focusedConceptId && (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] px-4 py-3 text-xs">
                <div>
                  <div className="font-semibold text-[#0F2419]">
                    Focus extra questions on doubts from AI Tutor chat
                  </div>
                  <div className="mt-0.5 text-[#4B6858]">
                    Detects confusing topics from your recent learning chat and weights them higher.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={focusChatDoubts}
                  onChange={(e) => setFocusChatDoubts(e.target.checked)}
                  className="h-4 w-4 accent-[#10855B]"
                />
              </label>
            )}

            <div className="space-y-3">
              <Button
                variant="primary"
                disabled={isStarting}
                leftIcon={<Play className="h-4 w-4" />}
                onClick={() => handleStartQuiz()}
                className="w-full"
              >
                Start Revision Quiz
              </Button>
              <button
                type="button"
                onClick={() => navigate('/tutor?prompt=teach')}
                className="w-full text-center text-xs font-medium text-[#4B6858] transition hover:text-[#10855B]"
              >
                Haven&apos;t learnt this yet? Chat with AI Tutor first →
              </button>
            </div>
          </Card>
        </div>
      )}

      {screenPhase === 'active' && currentQuestion && (
        <div className="mx-auto max-w-2xl space-y-5">
          {focusedDoubtTopics.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#10855B]/25 bg-[#E3F5EC] px-3.5 py-2 text-xs text-[#0D6E4B]">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#10855B]" />
              <span>
                Focused on doubts from your chat:{' '}
                <strong>{focusedDoubtTopics.join(', ')}</strong>
              </span>
            </div>
          )}

          {/* Progress bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#4B6858]">
              <span>
                Question {currentIndex + 1} of {questions.length} •{' '}
                {quizMode === 'learn' ? 'Learn Mode' : 'Test Mode'}
              </span>
              <span>Concept: {currentQuestion.concept_tested}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCECE2]">
              <motion.div
                initial={false}
                animate={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className="h-full rounded-full bg-gradient-to-r from-[#10855B] to-[#65A30D]"
              />
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={currentIndex}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              <Card className="space-y-5 p-6">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="secondary">{currentQuestion.concept_tested}</Badge>
              <span className="text-xs text-[#4B6858]">Source: {currentQuestion.source_doc}</span>
            </div>

            <h3 className="font-heading text-lg font-semibold leading-snug text-[#0F2419]">
              {currentQuestion.question}
            </h3>

            {/* Partial Hint Box */}
            <AnimatePresence>
              {showHint && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="rounded-xl border border-[#84CC16]/35 bg-[#F2FCE2] p-4"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#4D7C0F]">
                    <Lightbulb className="h-4 w-4" />
                    Partial Hint
                  </div>
                  <p className="mt-1.5 text-sm text-[#2D4212]">{currentQuestion.hint}</p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Full Explanation Box (if clicked before submit, or after evaluation) */}
            <AnimatePresence>
              {showFullExplanation && !evaluation && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-2 rounded-xl border border-[#10855B]/25 bg-[#E3F5EC] p-4"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0D6E4B]">
                    <BookOpen className="h-4 w-4" />
                    Full Explanation
                  </div>
                  <p className="text-sm text-[#0F2419]">{currentQuestion.full_answer}</p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Answer textarea */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#4B6858]">
                Your Answer
              </label>
              <textarea
                rows={4}
                disabled={Boolean(evaluation)}
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !evaluation && !isEvaluating) {
                    e.preventDefault()
                    void handleSubmitAnswer(false)
                  }
                }}
                placeholder="Explain in your own words... (Ctrl+Enter to submit)"
                className="w-full rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-3 text-sm text-[#0F2419] placeholder-[#7C9888] focus:border-[#10855B] focus:bg-white focus:outline-none disabled:opacity-70"
              />
            </div>

            {/* Help buttons: I don't know / Partial Hint -> Full Explanation */}
            {!evaluation && (
              <div className="flex flex-wrap gap-2">
                {!showHint && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<HelpCircle className="h-4 w-4 text-[#0D9488]" />}
                    onClick={() => setShowHint(true)}
                  >
                    I don&apos;t know / Partial Hint
                  </Button>
                )}

                {showHint && !showFullExplanation && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<BookOpen className="h-4 w-4 text-[#10855B]" />}
                    onClick={() => setShowFullExplanation(true)}
                  >
                    Still stuck? Show Full Explanation
                  </Button>
                )}
              </div>
            )}

            {/* Confidence rating 1-5 stars */}
            {!evaluation && (
              <div className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#4B6858]">
                    How confident are you in this answer? (1–5)
                  </span>
                  <span className="text-xs font-semibold text-[#0F2419]">{confidence} / 5</span>
                </div>
                <div className="mt-2.5 flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <motion.button
                      key={star}
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      onClick={() => setConfidence(star)}
                      className={cn(
                        'flex flex-1 items-center justify-center gap-1 rounded-xl border py-2 text-xs font-medium transition-colors',
                        confidence >= star
                          ? 'border-[#10855B] bg-[#DCF2E7] text-[#0B5D3F]'
                          : 'border-[#D3E4D9] bg-white text-[#7C9888]',
                      )}
                    >
                      <Star
                        className={cn('h-3.5 w-3.5', confidence >= star && 'fill-[#10855B]')}
                      />
                      {star}
                    </motion.button>
                  ))}
                </div>
              </div>
            )}

            {/* Evaluation result */}
            {evaluation && (
              <div className="space-y-3">
                {evaluation.illusion_of_knowing && (
                  <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <div className="font-semibold">Illusion of Knowing Detected</div>
                      <div className="text-xs text-amber-800">
                        You rated your confidence {confidence}/5, but key points were missed. Review
                        the explanation carefully!
                      </div>
                    </div>
                  </div>
                )}

                <div
                  className={cn(
                    'space-y-2 rounded-xl border p-4',
                    evaluation.is_correct
                      ? 'border-emerald-200 bg-emerald-50'
                      : 'border-rose-200 bg-rose-50',
                  )}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#0F2419]">
                    {evaluation.is_correct ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-600" />
                    )}
                    {evaluation.is_correct ? 'Correct' : 'Needs Review'} (Score:{' '}
                    {Math.round(evaluation.score * 100)}%)
                  </div>
                  <p className="text-sm text-[#0F2419]">{evaluation.feedback}</p>
                  {evaluation.missing_points.length > 0 && (
                    <div className="text-xs text-[#4B6858]">
                      <span className="font-semibold">Missing points:</span>{' '}
                      {evaluation.missing_points.join(', ')}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] p-4">
                  <div className="text-xs font-semibold text-[#0D6E4B]">Full Explanation</div>
                  <p className="mt-1 text-sm text-[#0F2419]">{currentQuestion.full_answer}</p>
                </div>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex flex-wrap justify-end gap-3">
              {!evaluation ? (
                <>
                  {showFullExplanation && (
                    <Button
                      variant="outline"
                      disabled={isEvaluating}
                      onClick={() => handleSubmitAnswer(true)}
                    >
                      Mark for Revision &amp; Continue
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    disabled={isEvaluating}
                    onClick={() => handleSubmitAnswer(false)}
                  >
                    {isEvaluating ? 'Evaluating...' : 'Submit Answer'}
                  </Button>
                </>
              ) : (
                <Button
                  variant="primary"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                  onClick={handleNextQuestion}
                >
                  {currentIndex + 1 < questions.length ? 'Next Question' : 'View Session Summary'}
                </Button>
              )}
            </div>
              </Card>
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {screenPhase === 'summary' && summary && (
        <div className="mx-auto max-w-3xl space-y-6">
          <Card className="space-y-6 p-8">
            <div className="flex items-center justify-between">
              <div>
                <Badge variant="primary">Session Complete</Badge>
                <h3 className="mt-2 font-heading text-2xl font-bold text-[#0F2419]">
                  {summary.correct_count} / {summary.total_answered} Correct (
                  <CountUp
                    to={Math.round(summary.accuracy * 100)}
                    duration={0.9}
                    trigger="load"
                    suffix="%"
                  />
                  )
                </h3>
              </div>
              <Sparkles className="h-8 w-8 text-[#10855B]" />
            </div>

            {summary.illusion_of_knowing_concepts.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Illusion of Knowing Alert
                </div>
                <p className="mt-1 text-xs">
                  High confidence (4–5) but incorrect on:{' '}
                  <strong>{summary.illusion_of_knowing_concepts.join(', ')}</strong>
                </p>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="text-xs font-semibold text-emerald-700">Strong Concepts</div>
                <p className="mt-1 text-sm text-[#0F2419]">
                  {summary.strong_concepts.length > 0
                    ? summary.strong_concepts.join(', ')
                    : 'Keep practicing to build mastered concepts!'}
                </p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                <div className="text-xs font-semibold text-rose-700">Weak Concepts</div>
                <p className="mt-1 text-sm text-[#0F2419]">
                  {summary.weak_concepts.length > 0
                    ? summary.weak_concepts.join(', ')
                    : 'None — great work!'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              {summary.weak_concepts.length > 0 && (
                <Button
                  variant="primary"
                  leftIcon={<Bot className="h-4 w-4" />}
                  onClick={() =>
                    navigate(`/tutor?topic=${encodeURIComponent(summary.weak_concepts[0])}`)
                  }
                >
                  Revise Weak Topics in Tutor
                </Button>
              )}
              <Button
                variant={summary.weak_concepts.length > 0 ? 'secondary' : 'primary'}
                rightIcon={<ArrowRight className="h-4 w-4" />}
                onClick={() => navigate('/dashboard')}
              >
                See Study Plan &amp; Gaps
              </Button>
              <Button
                variant="outline"
                leftIcon={<RotateCcw className="h-4 w-4" />}
                onClick={() => setScreenPhase('setup')}
              >
                Take Another Quiz
              </Button>
            </div>
          </Card>

          {/* Wrong Questions Revision Summary */}
          <Card className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-semibold text-[#0F2419]">
                Revision Summary — Questions You Got Wrong ({wrongAnswers.length})
              </h3>
              <Badge variant="secondary">Revise Before Moving On</Badge>
            </div>

            {wrongAnswers.length === 0 ? (
              <p className="text-sm text-emerald-700">
                You got every question right in this session — nothing to revise!
              </p>
            ) : (
              <div className="space-y-4">
                {wrongAnswers.map((ans, idx) => (
                  <div
                    key={ans.id}
                    className="space-y-2.5 rounded-xl border border-rose-200 bg-[#FFF8F9] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary">{ans.concept_name}</Badge>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-[#4B6858]">Mistake #{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/tutor?topic=${encodeURIComponent(ans.concept_name)}`)
                          }
                          className="rounded-md border border-[#10855B]/25 bg-[#E3F5EC] px-2 py-0.5 text-[11px] font-medium text-[#0D6E4B] hover:bg-[#D1F0E1]"
                        >
                          Review in Tutor →
                        </button>
                      </div>
                    </div>
                    <div className="text-sm font-semibold text-[#0F2419]">{ans.question_text}</div>
                    <div className="text-xs text-rose-700">
                      <span className="font-semibold">Your answer:</span> {ans.student_answer}
                    </div>
                    <div className="text-xs text-[#4B6858]">
                      <span className="font-semibold text-[#0F2419]">Feedback:</span>{' '}
                      {ans.feedback}
                    </div>
                    {ans.correct_answer && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                        <span className="font-semibold">Correct Explanation:</span>{' '}
                        {ans.correct_answer}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}
