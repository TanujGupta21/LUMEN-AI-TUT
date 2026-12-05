import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  Check,
  CheckSquare,
  FileText,
  GraduationCap,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import { LiquidGlass } from '@/components/LiquidGlass'
import {
  api,
  getStoredStudent,
  type ConceptRecord,
  type DocumentRecord,
} from '@/lib/api'
import { cn } from '@/utils/cn'

const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.pptx', '.txt', '.md', '.jpg', '.jpeg', '.png']

type InputTab = 'upload' | 'paste'

export function MaterialsPage() {
  const navigate = useNavigate()
  const student = getStoredStudent()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [inputTab, setInputTab] = useState<InputTab>('upload')

  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)

  const [pasteTitle, setPasteTitle] = useState('')
  const [pasteContent, setPasteContent] = useState('')

  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [concepts, setConcepts] = useState<ConceptRecord[]>([])
  const [expandedDocId, setExpandedDocId] = useState<number | null>(null)

  const loadData = useCallback(async () => {
    if (!student) return
    try {
      const [docsRes, conceptsRes] = await Promise.all([
        api.getDocuments(student.id),
        api.getConcepts(student.id),
      ])
      setDocuments(docsRes.documents)
      setConcepts(conceptsRes.concepts)
    } catch (err) {
      console.error(err)
    }
  }, [student?.id])

  useEffect(() => {
    void loadData()
  }, [loadData])

  // Poll while any document is processing
  useEffect(() => {
    if (!student) return
    const hasProcessing = documents.some((d) => d.status === 'processing')
    if (!hasProcessing) return

    const timer = window.setInterval(async () => {
      try {
        const docsRes = await api.getDocuments(student.id)
        setDocuments(docsRes.documents)
        const stillProcessing = docsRes.documents.some((d) => d.status === 'processing')
        if (!stillProcessing) {
          const conceptsRes = await api.getConcepts(student.id)
          setConcepts(conceptsRes.concepts)
          window.dispatchEvent(new Event('lumen-progress-updated'))
          const failed = docsRes.documents.find((d) => d.status === 'error')
          if (failed) {
            toast.error(failed.error_message || `Processing failed for ${failed.filename}`)
          } else {
            toast.success('Material ready and topics extracted!')
          }
        }
      } catch (err) {
        console.error(err)
      }
    }, 2000)

    return () => window.clearInterval(timer)
  }, [documents, student?.id])

  const uploadSingleFile = async (file: File) => {
    if (!student) return
    const lower = file.name.toLowerCase()
    const valid = ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext))
    if (!valid) {
      toast.error(`Unsupported file. Accepted: ${ACCEPTED_EXTENSIONS.join(', ')}`)
      return
    }

    setIsUploading(true)
    setUploadProgress(25)
    const progressTimer = window.setInterval(() => {
      setUploadProgress((prev) => (prev < 85 ? prev + 15 : prev))
    }, 220)

    try {
      const res = await api.uploadFile(student.id, file)
      window.clearInterval(progressTimer)
      setUploadProgress(100)
      setExpandedDocId(res.doc_id)
      toast.success(`Uploaded ${res.filename}. Extracting topics...`)
      await loadData()
    } catch (err) {
      window.clearInterval(progressTimer)
      setUploadProgress(0)
      toast.error(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      window.setTimeout(() => {
        setIsUploading(false)
        setUploadProgress(0)
      }, 400)
    }
  }

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    for (const file of Array.from(fileList)) {
      await uploadSingleFile(file)
    }
  }

  const handlePasteSubmit = async () => {
    const cleanText = pasteContent.trim()
    if (!cleanText) {
      toast.error('Please paste some study notes first.')
      return
    }
    const baseName = pasteTitle.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || 'pasted_notes'
    const file = new File([cleanText], `${baseName}.txt`, { type: 'text/plain' })
    setPasteTitle('')
    setPasteContent('')
    await uploadSingleFile(file)
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
    void handleFiles(e.dataTransfer.files)
  }

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleFiles(e.target.files)
    e.target.value = ''
  }

  const handleDeleteDoc = async (docId: number, filename: string) => {
    if (!student) return
    try {
      await api.deleteDocument(student.id, docId)
      if (expandedDocId === docId) setExpandedDocId(null)
      toast.success(`Removed ${filename}`)
      await loadData()
      try {
        const latestConcepts = await api.getConcepts(student.id)
        if (latestConcepts.concepts.length === 0) {
          localStorage.removeItem(`lumen_study_progress_${student.id}`)
        }
      } catch {
        // ignore
      }
      window.dispatchEvent(new Event('lumen-progress-updated'))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove file')
    }
  }

  const handleClearAllDocs = async () => {
    if (!student) return
    try {
      await api.clearDocuments(student.id)
      setExpandedDocId(null)
      setDocuments([])
      setConcepts([])
      localStorage.removeItem(`lumen_study_progress_${student.id}`)
      window.dispatchEvent(new Event('lumen-progress-updated'))
      toast.success('All existing materials removed. Ready for a fresh topic!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to clear materials')
    }
  }

  const readyDocs = documents.filter((d) => d.status === 'ready')
  const hasMaterial = documents.length > 0
  const hasReadyMaterial = readyDocs.length > 0
  const weakOrDueCount = useMemo(
    () =>
      concepts.filter(
        (c) => c.status === 'weak' || (c.correct_rate !== null && c.correct_rate < 0.6),
      ).length,
    [concepts],
  )

  const currentStep = hasReadyMaterial ? 2 : 1

  return (
    <div className="mx-auto max-w-[920px] pb-10 text-[#0F2419]">
      {/* Page Header / Step pill */}
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1
            className="text-[20px] font-semibold tracking-tight text-[#0F2419]"
            style={{ fontFamily: "'Sora', sans-serif" }}
          >
            Upload &amp; Learn
          </h1>
          <div className="mt-1.5 flex items-center gap-2 text-[12.5px] text-[#4B6858]">
            <span>Student Workspace</span>
            <span className="rounded-full border border-[#10855B]/20 bg-[#E3F5EC] px-2.5 py-0.5 text-[12px] font-medium text-[#0D6E4B]">
              Step {currentStep} of 3
            </span>
          </div>
        </div>
      </div>

      {/* 3-Step Stepper */}
      <div className="mb-9 flex items-center">
        {/* Step 1 */}
        <div className="flex flex-1 items-center gap-2.5">
          <div
            className={cn(
              'flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold transition-all',
              hasReadyMaterial
                ? 'bg-[#65A30D] text-white'
                : 'bg-[#10855B] text-white shadow-[0_0_0_4px_#DCF2E7]',
            )}
          >
            {hasReadyMaterial ? <Check className="h-3.5 w-3.5 stroke-[2.8]" /> : '1'}
          </div>
          <span className="whitespace-nowrap text-[13px] font-medium text-[#0F2419]">
            Upload material
          </span>
        </div>

        <div
          className={cn(
            'mx-3.5 h-px flex-1 transition-colors',
            hasReadyMaterial ? 'bg-[#65A30D]/50' : 'bg-[#D3E4D9]',
          )}
        />

        {/* Step 2 */}
        <div className="flex flex-1 items-center gap-2.5">
          <div
            className={cn(
              'flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold transition-all',
              hasReadyMaterial
                ? 'bg-[#10855B] text-white shadow-[0_0_0_4px_#DCF2E7]'
                : 'border border-[#D3E4D9] bg-white text-[#7C9888]',
            )}
          >
            2
          </div>
          <span
            className={cn(
              'whitespace-nowrap text-[13px] font-medium',
              hasReadyMaterial ? 'text-[#0F2419]' : 'text-[#7C9888]',
            )}
          >
            Learn or revise
          </span>
        </div>

        <div className="mx-3.5 h-px flex-1 bg-[#D3E4D9]" />

        {/* Step 3 */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border border-[#D3E4D9] bg-white text-[11.5px] font-semibold text-[#7C9888]">
            3
          </div>
          <span className="whitespace-nowrap text-[13px] font-medium text-[#7C9888]">
            Mastery &amp; gaps
          </span>
        </div>
      </div>

      {/* Panel 1: Add your material */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="mb-5"
      >
        <LiquidGlass
          radius={18}
          strength={9}
          blur={2.5}
          tint={70}
          spec={0.85}
          edge={0.7}
          contentClassName="p-6 sm:p-8"
        >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2
            className="flex items-center gap-2.5 text-[15px] font-semibold text-[#0F2419]"
            style={{ fontFamily: "'Sora', sans-serif" }}
          >
            <span className="inline-flex h-[21px] w-[21px] items-center justify-center rounded-[6px] bg-[#E3F5EC] text-[11px] font-bold text-[#0D6E4B]">
              1
            </span>
            Add your material
          </h2>

          {/* Segmented Toggle: Upload file | Paste text */}
          <div className="flex gap-0.5 rounded-[9px] border border-[#D3E4D9] bg-[#EBF4EE] p-[3px]">
            <button
              type="button"
              onClick={() => setInputTab('upload')}
              className={cn(
                'rounded-[7px] px-3.5 py-1.5 text-[12.5px] font-medium transition-colors',
                inputTab === 'upload'
                  ? 'bg-[#10855B] text-white'
                  : 'text-[#4B6858] hover:text-[#0F2419]',
              )}
            >
              Upload file
            </button>
            <button
              type="button"
              onClick={() => setInputTab('paste')}
              className={cn(
                'rounded-[7px] px-3.5 py-1.5 text-[12.5px] font-medium transition-colors',
                inputTab === 'paste'
                  ? 'bg-[#10855B] text-white'
                  : 'text-[#4B6858] hover:text-[#0F2419]',
              )}
            >
              Paste text
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {inputTab === 'upload' ? (
            <motion.div
              key="tab-upload"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
            >
              <motion.div
                animate={{ scale: isDragging ? 1.01 : 1 }}
                transition={{ duration: 0.15 }}
                onDragOver={(e) => {
                  e.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={onDrop}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  'flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-[14px] border-[1.5px] border-dashed px-5 py-9 text-center transition-colors',
                  isDragging
                    ? 'border-[#10855B] bg-[#E3F5EC]'
                    : 'border-[#B8D4C2] bg-[#F8FCF9] hover:border-[#10855B]/70 hover:bg-[#F1F8F4]',
                )}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_EXTENSIONS.join(',')}
                  onChange={onFileChange}
                  className="hidden"
                />
                <motion.div
                  animate={isDragging ? { y: [0, -5, 0] } : { y: 0 }}
                  transition={{ duration: 0.7, repeat: isDragging ? Infinity : 0 }}
                  className="flex h-[42px] w-[42px] items-center justify-center rounded-[11px] border border-[#D3E4D9] bg-white text-[#10855B] shadow-sm"
                >
                  <Upload className="h-5 w-5" />
                </motion.div>
                <p className="text-[13.5px] text-[#4B6858]">
                  <strong className="font-medium text-[#0F2419]">Drop a file</strong> or click to
                  browse — PDF, slides, notes, or images
                </p>
                <span className="text-[11.5px] text-[#7C9888]">
                  Max 50MB · PDF, DOCX, PPTX, TXT, MD, JPG, PNG
                </span>
              </motion.div>
            </motion.div>
          ) : (
            <motion.div
              key="tab-paste"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="space-y-3"
            >
              <input
                type="text"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                placeholder="Topic or note title (e.g. Computer Networks Ch 2)"
                className="w-full rounded-[11px] border border-[#D3E4D9] bg-[#F8FCF9] px-3.5 py-2.5 text-[13px] text-[#0F2419] placeholder-[#7C9888] focus:border-[#10855B] focus:bg-white focus:outline-none"
              />
              <textarea
                rows={5}
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder="Paste your lecture notes, textbook excerpt, or study summary here..."
                className="w-full rounded-[11px] border border-[#D3E4D9] bg-[#F8FCF9] p-3.5 text-[13px] text-[#0F2419] placeholder-[#7C9888] focus:border-[#10855B] focus:bg-white focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isUploading || !pasteContent.trim()}
                  onClick={handlePasteSubmit}
                  className="inline-flex items-center gap-2 rounded-[10px] bg-[#10855B] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#0C6B49] disabled:opacity-50"
                >
                  Process Notes
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Upload Progress Bar */}
        {isUploading && (
          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-[11.5px] text-[#4B6858]">
              <span>Uploading &amp; extracting text...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCECE2]">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${uploadProgress}%` }}
                className="h-full rounded-full"
                style={{ background: 'linear-gradient(90deg, #10855B, #65A30D)' }}
              />
            </div>
          </div>
        )}

        {/* File Rows */}
        {hasMaterial && (
          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11.5px] font-medium text-[#4B6858]">
                Uploaded materials ({documents.length})
              </span>
              <button
                type="button"
                onClick={() => void handleClearAllDocs()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11.5px] font-medium text-rose-700 transition hover:bg-rose-100"
              >
                <Trash2 className="h-3 w-3" />
                Remove all materials
              </button>
            </div>
            {documents.map((doc) => {
              const docConcepts = concepts.filter((c) => c.source_doc_id === doc.id)
              const isExpanded = expandedDocId === doc.id

              return (
                <motion.div
                  key={doc.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="overflow-hidden rounded-[11px] border border-[#D3E4D9] bg-[#F8FCF9]"
                >
                  <div className="flex w-full items-center gap-2 pr-2.5">
                    <button
                      type="button"
                      onClick={() => setExpandedDocId(isExpanded ? null : doc.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[#EBF4EE]"
                    >
                      <div className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[8px] bg-[#DCF2E7] text-[#10855B]">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <strong className="block truncate text-[13px] font-medium text-[#0F2419]">
                          {doc.filename}
                        </strong>
                        <span className="text-[11.5px] text-[#4B6858]">
                          {doc.status === 'ready'
                            ? `${docConcepts.length} topics found · ${doc.file_type.toUpperCase()}`
                            : doc.status === 'processing'
                              ? 'Extracting concepts & building graph...'
                              : doc.error_message || 'Processing error'}
                        </span>
                      </div>

                      {doc.status === 'ready' && (
                        <div className="flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium text-[#10855B]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#10855B]" />
                          Ready
                        </div>
                      )}
                      {doc.status === 'processing' && (
                        <div className="flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium text-[#0D9488]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#10855B]" />
                          Processing...
                        </div>
                      )}
                      {doc.status === 'error' && (
                        <div className="flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium text-rose-600">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
                          Error
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      aria-label={`Remove ${doc.filename}`}
                      title={`Remove ${doc.filename}`}
                      onClick={() => void handleDeleteDoc(doc.id, doc.filename)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-transparent text-[#7C9888] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Expandable 300-char preview + extracted concepts */}
                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="space-y-2.5 border-t border-[#D3E4D9] px-4 py-3 text-[12px] text-[#4B6858]"
                      >
                        {doc.preview_text && (
                          <div>
                            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#648271]">
                              Extracted Text Preview
                            </div>
                            <p className="rounded-lg border border-[#D3E4D9] bg-white p-2.5 leading-relaxed text-[#0F2419]">
                              {doc.preview_text}
                            </p>
                          </div>
                        )}
                        {docConcepts.length > 0 && (
                          <div>
                            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#648271]">
                              Concepts Found ({docConcepts.length})
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {docConcepts.map((c) => (
                                <span
                                  key={c.id}
                                  className="rounded-md border border-[#D3E4D9] bg-white px-2 py-1 text-[11.5px] text-[#0F2419]"
                                >
                                  {c.name}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )
            })}
          </div>
        )}
        </LiquidGlass>
      </motion.section>

      {/* Panel 2: Direct 2-Path Learning vs Revision */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.05 }}
      >
        <LiquidGlass
          radius={18}
          strength={9}
          blur={2.5}
          tint={70}
          spec={0.85}
          edge={0.7}
          contentClassName="p-6 sm:p-8"
        >
        <div className="mb-5">
          <h2
            className="flex items-center gap-2.5 text-[15px] font-semibold text-[#0F2419]"
            style={{ fontFamily: "'Sora', sans-serif" }}
          >
            <span className="inline-flex h-[21px] w-[21px] items-center justify-center rounded-[6px] bg-[#E3F5EC] text-[11px] font-bold text-[#0D6E4B]">
              2
            </span>
            Have you studied this material before?
          </h2>
          <p className="mt-1 text-[12.5px] text-[#4B6858]">
            Pick one path — we&apos;ll guide you through the rest step by step.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Path 1: New to topic -> Step-by-step lesson then revision */}
          <LiquidGlass
            radius={16}
            className="transition-all duration-200 hover:-translate-y-0.5 hover:border-[#10855B]/45"
            contentClassName="flex flex-col justify-between p-5"
          >
            <div>
              <div className="mb-3.5 flex items-center justify-between">
                <div className="flex h-[38px] w-[38px] items-center justify-center rounded-[10px] bg-[#10855B] text-white">
                  <GraduationCap className="h-[19px] w-[19px]" />
                </div>
                <span className="rounded-full border border-[#10855B]/20 bg-[#E3F5EC] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#0D6E4B]">
                  Step-by-step
                </span>
              </div>
              <h3
                className="mb-1.5 text-[15px] font-semibold text-[#0F2419]"
                style={{ fontFamily: "'Sora', sans-serif" }}
              >
                No, teach me from scratch
              </h3>
              <p className="text-[12.5px] leading-relaxed text-[#4B6858]">
                Walks through each concept with analogies and quick checks, then takes you straight
                to a revision quiz.
              </p>
            </div>

            <div className="mt-5 space-y-2">
              <button
                type="button"
                disabled={!hasReadyMaterial}
                onClick={() => navigate('/tutor?prompt=teach')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#10855B] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#0C6B49] disabled:opacity-45"
              >
                Start Learning in Chat
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!hasReadyMaterial}
                onClick={() => navigate('/tutor')}
                className="w-full text-center text-[11.5px] font-medium text-[#4B6858] transition hover:text-[#10855B] disabled:opacity-45"
              >
                Or open Q&amp;A chat directly →
              </button>
            </div>
          </LiquidGlass>

          {/* Path 2: Already learnt -> Straight to revision */}
          <LiquidGlass
            radius={16}
            className="transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0D9488]/45"
            contentClassName="flex flex-col justify-between p-5"
          >
            <div>
              <div className="mb-3.5 flex items-center justify-between">
                <div className="flex h-[38px] w-[38px] items-center justify-center rounded-[10px] bg-[#0D9488] text-white">
                  <CheckSquare className="h-[19px] w-[19px]" />
                </div>
                <span className="rounded-full bg-[#ECFCCB] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#3F6212]">
                  {weakOrDueCount > 0 ? `${weakOrDueCount} weak / due` : `${concepts.length || 0} topics`}
                </span>
              </div>
              <h3
                className="mb-1.5 text-[15px] font-semibold text-[#0F2419]"
                style={{ fontFamily: "'Sora', sans-serif" }}
              >
                Yes, take me straight to revision
              </h3>
              <p className="text-[12.5px] leading-relaxed text-[#4B6858]">
                Skip the lesson and test your recall right away. Missed topics are flagged with a
                1-click tutor review.
              </p>
            </div>

            <div className="mt-5 space-y-2">
              <button
                type="button"
                disabled={!hasReadyMaterial}
                onClick={() => navigate('/quiz?autoStart=1')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[10px] border border-[#0D9488]/30 bg-[#E0F5F3] px-4 py-2.5 text-[13px] font-semibold text-[#0F766E] transition hover:bg-[#CCFBF1] disabled:opacity-45"
              >
                Start Revision Quiz
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!hasReadyMaterial}
                onClick={() => navigate('/dashboard')}
                className="w-full text-center text-[11.5px] font-medium text-[#4B6858] transition hover:text-[#0D9488] disabled:opacity-45"
              >
                Or inspect Knowledge Map ({concepts.length} topics) →
              </button>
            </div>
          </LiquidGlass>
        </div>
        </LiquidGlass>
      </motion.section>
    </div>
  )
}
