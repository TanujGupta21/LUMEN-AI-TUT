import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import {
  ArrowRight,
  Bot,
  BrainCircuit,
  Check,
  Copy,
  FileText,
  History,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { LiquidGlass } from '@/components/LiquidGlass'
import {
  api,
  getStoredStudent,
  setLastStudyProgress,
  type TutorHistoryMessage,
  type TutorSessionSummary,
} from '@/lib/api'
import { cn } from '@/utils/cn'

const STARTER_PROMPTS = [
  'Teach me my notes step by step',
  'Summarize the main concepts in my notes',
  'Explain the hardest concept simply with an example',
  'What are the key takeaways I should focus on?',
] as const

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-[#0B2E1E]">
          {tok.slice(2, -2)}
        </strong>
      )
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded border border-[#D3E4D9] bg-[#EBF4EE] px-1.5 py-0.5 font-mono text-[12.5px] text-[#0D6E4B]"
        >
          {tok.slice(1, -1)}
        </code>
      )
    }
    return <Fragment key={i}>{tok}</Fragment>
  })
}

function formatMessageTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

export function AiTutorPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const student = getStoredStudent()
  const initialModeParam = searchParams.get('mode')
  const initialPromptParam = searchParams.get('prompt')
  const initialTopicParam = searchParams.get('topic')

  const [sessions, setSessions] = useState<TutorSessionSummary[]>([])
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null)
  const [activeSession, setActiveSession] = useState<TutorSessionSummary | null>(null)
  const [showHistorySidebar, setShowHistorySidebar] = useState(true)
  const [sessionSearch, setSessionSearch] = useState('')
  const [showContextSummary, setShowContextSummary] = useState(false)
  const [copiedMsgId, setCopiedMsgId] = useState<number | null>(null)
  const [messages, setMessages] = useState<TutorHistoryMessage[]>([])
  const [input, setInput] = useState('')
  const [isLoadingHistory, setIsLoadingHistory] = useState(true)
  const [isSending, setIsSending] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const autoPromptSentRef = useRef(false)

  const refreshSessionsAndSelect = async (targetSessionId?: number) => {
    if (!student) return
    const [sessionsRes, historyRes] = await Promise.all([
      api.getTutorSessions(student.id),
      api.getTutorHistory(student.id, targetSessionId),
    ])
    setSessions(sessionsRes.sessions)
    if (historyRes.session) {
      setActiveSession(historyRes.session)
      setActiveSessionId(historyRes.session.id)
    }
    setMessages(historyRes.messages)
  }

  useEffect(() => {
    if (!student) return
    let active = true
    setIsLoadingHistory(true)
    Promise.all([
      api.getTutorSessions(student.id),
      api.getTutorHistory(student.id),
    ])
      .then(([sessionsRes, historyRes]) => {
        if (!active) return
        setSessions(sessionsRes.sessions)
        if (historyRes.session) {
          setActiveSession(historyRes.session)
          setActiveSessionId(historyRes.session.id)
        }
        setMessages(historyRes.messages)
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (active) setIsLoadingHistory(false)
      })
    return () => {
      active = false
    }
  }, [student?.id])

  useEffect(() => {
    if (!student || isLoadingHistory) return
    if (initialTopicParam) {
      setInput(`Explain "${initialTopicParam}" clearly from my notes and help me clear any doubts.`)
      searchParams.delete('topic')
      setSearchParams(searchParams, { replace: true })
      composerRef.current?.focus()
    } else if (initialModeParam === 'teach' || initialPromptParam === 'teach') {
      searchParams.delete('mode')
      searchParams.delete('conceptIndex')
      searchParams.delete('prompt')
      setSearchParams(searchParams, { replace: true })
      if (!autoPromptSentRef.current && messages.length === 0) {
        autoPromptSentRef.current = true
        void sendChatQuestion('Teach me my notes step by step')
      } else {
        setInput('Teach me my notes step by step')
        composerRef.current?.focus()
      }
    }
  }, [student?.id, isLoadingHistory, initialModeParam, initialPromptParam, initialTopicParam])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isSending])

  const handleSelectSession = async (sessionId: number) => {
    if (!student || sessionId === activeSessionId) return
    setIsLoadingHistory(true)
    try {
      const historyRes = await api.getTutorHistory(student.id, sessionId)
      setActiveSessionId(sessionId)
      if (historyRes.session) setActiveSession(historyRes.session)
      setMessages(historyRes.messages)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load chat session')
    } finally {
      setIsLoadingHistory(false)
    }
  }

  const handleNewChat = async () => {
    if (!student || isSending) return
    try {
      const created = await api.createTutorSession(student.id)
      setSessions((prev) => [created, ...prev])
      setActiveSession(created)
      setActiveSessionId(created.id)
      setMessages([])
      setShowContextSummary(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create new chat')
    }
  }

  const handleDeleteSession = async (sessionId: number) => {
    if (!student) return
    try {
      await api.deleteTutorSession(student.id, sessionId)
      const remaining = sessions.filter((s) => s.id !== sessionId)
      setSessions(remaining)
      if (activeSessionId === sessionId) {
        if (remaining.length > 0) {
          await handleSelectSession(remaining[0].id)
        } else {
          await refreshSessionsAndSelect()
        }
      }
      toast.success('Chat deleted')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete chat')
    }
  }

  const handleCopyMessage = async (msgId: number, content: string) => {
    try {
      await navigator.clipboard.writeText(content)
      setCopiedMsgId(msgId)
      window.setTimeout(() => setCopiedMsgId((cur) => (cur === msgId ? null : cur)), 1800)
    } catch {
      toast.error('Could not copy message')
    }
  }

  const filteredSessions = sessionSearch.trim()
    ? sessions.filter((s) => {
        const q = sessionSearch.toLowerCase()
        return (
          s.title.toLowerCase().includes(q) ||
          s.last_message_preview.toLowerCase().includes(q) ||
          s.active_concepts.some((c) => c.toLowerCase().includes(q))
        )
      })
    : sessions

  const sendChatQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim()
    if (!student || !question || isSending) return
    setInput('')

    const tempUserMsg: TutorHistoryMessage = {
      id: Date.now(),
      role: 'user',
      content: question,
      source_doc: null,
      source_page: null,
      turn: messages.filter((m) => m.role === 'user').length + 1,
      created_at: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, tempUserMsg])
    setIsSending(true)

    try {
      const reply = await api.askTutor(student.id, question, activeSessionId ?? undefined)
      const assistantMsg: TutorHistoryMessage = {
        id: Date.now() + 1,
        session_id: reply.session_id,
        role: 'assistant',
        content: reply.answer,
        source_doc: reply.source_doc,
        source_page: reply.source_page,
        verification: reply.verification ?? null,
        turn: reply.turn,
        created_at: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, assistantMsg])
      setActiveSessionId(reply.session_id)
      const updatedTitle = reply.session_title || activeSession?.title || 'AI Tutor Chat'
      const updatedConcepts = reply.active_concepts ?? activeSession?.active_concepts ?? []
      setActiveSession((prev) => ({
        id: reply.session_id,
        student_id: student.id,
        title: updatedTitle,
        summary: reply.session_summary ?? prev?.summary ?? '',
        active_concepts: updatedConcepts,
        message_count: (prev?.message_count ?? 0) + 2,
        last_message_preview: reply.answer.slice(0, 90),
        created_at: prev?.created_at ?? new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }))
      setLastStudyProgress(student.id, {
        conceptName: updatedConcepts[0] || updatedTitle,
        route: '/tutor',
      })
      setIsSending(false)
      void api
        .getTutorSessions(student.id)
        .then((sessionsRes) => setSessions(sessionsRes.sessions))
        .catch(() => {})
    } catch (err) {
      setIsSending(false)
      toast.error(err instanceof Error ? err.message : 'Tutor failed to respond')
    }
  }

  const handleChatSubmit = async (e: FormEvent) => {
    e.preventDefault()
    await sendChatQuestion(input)
  }

  const goToDoubtFocusedQuiz = () => {
    const qs = new URLSearchParams({ autoStart: '1', fromChat: '1' })
    if (activeSessionId) qs.set('sessionId', String(activeSessionId))
    navigate(`/quiz?${qs.toString()}`)
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-[calc(100vh-4.25rem)] overflow-hidden bg-transparent text-[#0F2419]">
        {/* Collapsible Chat History Sidebar */}
        <AnimatePresence initial={false}>
          {showHistorySidebar && (
            <motion.aside
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 256, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="lumen-glass-surface m-2.5 mr-0 flex shrink-0 flex-col overflow-hidden rounded-2xl border border-[#D3E4D9]/80 bg-[#F8FCF9]/65 backdrop-blur-xl"
            >
              <div className="flex w-64 items-center justify-between border-b border-[#D3E4D9] px-3.5 py-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F2419]">
                  <History className="h-3.5 w-3.5 text-[#10855B]" />
                  <span>Chats</span>
                </div>
                <div className="flex items-center gap-1">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={() => void handleNewChat()}
                    title="New Chat"
                    className="inline-flex items-center gap-1 rounded-md bg-[#10855B] px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-[#0C6B49]"
                  >
                    <Plus className="h-3 w-3" />
                    New
                  </motion.button>
                  <button
                    type="button"
                    onClick={() => setShowHistorySidebar(false)}
                    title="Hide History"
                    className="rounded-md p-1 text-[#4B6858] hover:bg-[#EBF4EE] hover:text-[#0F2419]"
                  >
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {sessions.length > 2 && (
                <div className="w-64 border-b border-[#E3EFE7] px-2.5 py-2">
                  <div className="flex items-center gap-1.5 rounded-lg border border-[#D3E4D9] bg-white px-2.5 py-1.5 focus-within:border-[#10855B]">
                    <Search className="h-3 w-3 shrink-0 text-[#7C9888]" />
                    <input
                      type="text"
                      value={sessionSearch}
                      onChange={(e) => setSessionSearch(e.target.value)}
                      placeholder="Search chats..."
                      className="w-full bg-transparent text-[11.5px] text-[#0F2419] placeholder-[#7C9888] outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="w-64 flex-1 space-y-1 overflow-y-auto p-2">
                {filteredSessions.length === 0 ? (
                  <p className="px-2 py-4 text-center text-[11px] text-[#7C9888]">
                    No matching chats
                  </p>
                ) : (
                  filteredSessions.map((s) => {
                    const isActive = s.id === activeSessionId
                    return (
                      <motion.div
                        key={s.id}
                        layout
                        whileHover={{ x: 2 }}
                        whileTap={{ scale: 0.985 }}
                        transition={{ duration: 0.14 }}
                        className={cn(
                          'group flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                          isActive
                            ? 'border-[#10855B]/30 bg-[#DCF2E7] text-[#0B5D3F]'
                            : 'border-transparent text-[#4B6858] hover:border-[#D3E4D9] hover:bg-[#EBF4EE] hover:text-[#0F2419]',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => void handleSelectSession(s.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-xs font-medium">{s.title}</div>
                          <div className="mt-0.5 truncate text-[10.5px] text-[#7C9888]">
                            {s.message_count > 0
                              ? `${s.message_count} msgs · ${s.last_message_preview || 'Saved chat'}`
                              : 'Empty chat'}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSession(s.id)}
                          title="Delete chat"
                          className="mt-0.5 shrink-0 rounded p-1 text-[#7C9888] opacity-0 transition hover:bg-rose-100 hover:text-rose-600 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </motion.div>
                    )
                  })
                )}
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Main Gemini-Style Chat Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Minimal Liquid-Glass Header Bar */}
          <div className="lumen-glass-surface mx-4 mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D3E4D9]/80 bg-[#F8FCF9]/65 px-4 py-2 text-xs backdrop-blur-xl sm:mx-6">
            <div className="flex min-w-0 items-center gap-2">
              {!showHistorySidebar && (
                <button
                  type="button"
                  onClick={() => setShowHistorySidebar(true)}
                  title="Show Chat History"
                  className="inline-flex items-center gap-1 rounded-md border border-[#D3E4D9] bg-white px-2 py-1 text-[11px] text-[#4B6858] hover:bg-[#EBF4EE] hover:text-[#0F2419]"
                >
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                  Chats
                </button>
              )}
              <span className="truncate font-semibold text-[#0F2419]">
                {activeSession?.title || 'New Chat'}
              </span>
              {activeSession && activeSession.active_concepts.length > 0 && (
                <div className="hidden items-center gap-1 md:flex">
                  {activeSession.active_concepts.slice(0, 3).map((concept) => (
                    <span
                      key={concept}
                      className="rounded-full border border-[#10855B]/20 bg-[#E3F5EC] px-2 py-0.5 text-[10.5px] font-medium text-[#0D6E4B]"
                    >
                      {concept}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {activeSession?.summary && (
                <button
                  type="button"
                  onClick={() => setShowContextSummary((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4B6858] hover:text-[#0F2419]"
                >
                  <BrainCircuit className="h-3.5 w-3.5 text-[#0D9488]" />
                  <span>{showContextSummary ? 'Hide Memory' : 'Chat Memory'}</span>
                </button>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={goToDoubtFocusedQuiz}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#10855B] px-3 py-1.5 text-[11.5px] font-semibold text-white shadow-sm transition hover:bg-[#0C6B49]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Quiz My Doubts
                <ArrowRight className="h-3 w-3" />
              </motion.button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {showContextSummary && activeSession?.summary && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="overflow-hidden border-b border-[#D3E4D9] bg-[#EBF4EE]/80"
              >
                <div className="px-6 py-2.5 text-xs text-[#4B6858]">
                  <span className="font-semibold text-[#0D6E4B]">Session Context: </span>
                  {activeSession.summary}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Conversation Stream */}
          <div className="flex flex-1 justify-center overflow-y-auto px-5 pb-4 pt-6 sm:px-8">
            <div className="flex w-full max-w-[740px] flex-col gap-6">
              {isLoadingHistory ? (
                <div className="flex items-center justify-center gap-2 py-20 text-sm text-[#4B6858]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#10855B]" />
                  Loading conversation...
                </div>
              ) : messages.length === 0 ? (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: 'easeOut' }}
                  className="my-auto space-y-6 py-12 text-center"
                >
                  <motion.div
                    animate={{ y: [0, -4, 0] }}
                    transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#10855B] to-[#0D9488] text-white shadow-[0_10px_28px_rgba(16,133,91,0.22)]"
                  >
                    <Sparkles className="h-5 w-5" />
                  </motion.div>
                  <div className="space-y-1.5">
                    <h2 className="font-heading text-xl font-semibold text-[#0F2419]">
                      What would you like to learn?
                    </h2>
                    <p className="mx-auto max-w-md text-[13.5px] leading-relaxed text-[#4B6858]">
                      Chat naturally about your notes and ask about anything confusing. When you&apos;re
                      ready, hit <strong>Quiz My Doubts</strong> to focus practice on what you struggled with.
                    </p>
                  </div>
                  <div className="mx-auto flex max-w-xl flex-wrap justify-center gap-2">
                    {STARTER_PROMPTS.map((promptText, idx) => (
                      <motion.button
                        key={promptText}
                        type="button"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.06 + idx * 0.04, duration: 0.2 }}
                        whileHover={{ y: -1.5, scale: 1.02 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => void sendChatQuestion(promptText)}
                        className="rounded-full border border-[#D3E4D9] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F2419] shadow-sm transition-colors hover:border-[#10855B]/50 hover:bg-[#E3F5EC]"
                      >
                        {promptText}
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              ) : (
                <AnimatePresence initial={false}>
                  {messages.map((msg, msgIdx) => {
                    const isUser = msg.role === 'user'
                    const isLastMsg = msgIdx === messages.length - 1
                    const v = msg.verification

                    if (isUser) {
                      return (
                        <motion.div
                          key={msg.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.18 }}
                          className="flex justify-end"
                        >
                          <div className="max-w-[78%] rounded-2xl rounded-tr-sm bg-[#10855B] px-4 py-2.5 text-[14px] leading-relaxed text-white shadow-sm">
                            <div className="whitespace-pre-wrap">{msg.content}</div>
                          </div>
                        </motion.div>
                      )
                    }

                    return (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2 }}
                        className="group flex items-start gap-3.5"
                      >
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#10855B] to-[#0D9488] text-white shadow-sm">
                          <Bot className="h-3.5 w-3.5" />
                        </div>

                        <div className="min-w-0 flex-1 space-y-2.5">
                          <div className="whitespace-pre-wrap text-[14.5px] leading-[1.68] text-[#0F2419]">
                            {renderInlineMarkdown(msg.content)}
                          </div>

                          {v?.analogy && !msg.content.includes(v.analogy) && (
                            <p className="text-[13.5px] italic leading-relaxed text-[#2F5340]">
                              {v.analogy}
                            </p>
                          )}

                          {isLastMsg && !isSending && v?.follow_up_prompts && v.follow_up_prompts.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {v.follow_up_prompts.map((fp, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => void sendChatQuestion(fp)}
                                  className="rounded-full border border-[#10855B]/25 bg-white px-3 py-1 text-[11.5px] font-medium text-[#0D6E4B] transition hover:border-[#10855B]/60 hover:bg-[#E3F5EC]"
                                >
                                  {fp}
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#648271]">
                            {msg.source_doc && (
                              <span className="inline-flex items-center gap-1 text-[#10855B]">
                                <FileText className="h-3 w-3" />
                                {msg.source_doc}
                                {msg.source_page ? ` · p.${msg.source_page}` : ''}
                              </span>
                            )}
                            <span>{formatMessageTime(msg.created_at)}</span>
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 opacity-70 transition hover:text-[#0F2419] hover:opacity-100"
                            >
                              {copiedMsgId === msg.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" />
                                  <span className="text-emerald-700">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    )
                  })}
                </AnimatePresence>
              )}

              <AnimatePresence>
                {isSending && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex items-center gap-3.5"
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#10855B] to-[#0D9488] text-white">
                      <Bot className="h-3.5 w-3.5" />
                    </div>
                    <div className="flex items-center gap-2 text-[13px] text-[#4B6858]">
                      <span className="flex gap-1">
                        {[0, 1, 2].map((dot) => (
                          <motion.span
                            key={dot}
                            animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
                            transition={{ duration: 0.9, repeat: Infinity, delay: dot * 0.18 }}
                            className="h-1.5 w-1.5 rounded-full bg-[#10855B]"
                          />
                        ))}
                      </span>
                      <span>Thinking...</span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div ref={endRef} />
            </div>
          </div>

          {/* Clean Floating Liquid-Glass Gemini Composer */}
          <div className="flex shrink-0 justify-center px-5 pb-4 pt-2 sm:px-8">
            <div className="w-full max-w-[740px]">
              <LiquidGlass
                radius={18}
                strength={10}
                blur={2}
                tint={58}
                spec={0.85}
                edge={0.7}
              >
                <form
                  onSubmit={handleChatSubmit}
                  className="flex items-end gap-2.5 py-2 pl-4 pr-2"
                >
                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={input}
                    onChange={(e) => {
                      setInput(e.target.value)
                      e.target.style.height = 'auto'
                      e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        if (input.trim() && !isSending) {
                          void sendChatQuestion(input)
                          if (composerRef.current) {
                            composerRef.current.style.height = 'auto'
                          }
                        }
                      }
                    }}
                    placeholder="Ask anything about your notes or tell me what's confusing… (Enter to send)"
                    className="max-h-[140px] flex-1 resize-none border-none bg-transparent py-1.5 text-[14px] leading-relaxed text-[#0F2419] placeholder-[#7C9888] outline-none"
                  />
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.94 }}
                    disabled={isSending || !input.trim()}
                    aria-label="Send message"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#10855B] text-white transition-colors hover:bg-[#0C6B49] disabled:opacity-45"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </motion.button>
                </form>
              </LiquidGlass>
            </div>
          </div>
        </div>
      </div>
    </MotionConfig>
  )
}
