export const API_BASE_URL =
  import.meta.env.VITE_API_URL?.replace(/\/$/, '') || 'http://localhost:8000'

export interface StudentProfile {
  id: number
  name: string
  email: string
  created_at?: string
}

export interface DocumentRecord {
  id: number
  student_id: number
  filename: string
  file_type: 'pdf' | 'docx' | 'pptx' | 'image' | 'txt' | string
  uploaded_at: string
  status: 'processing' | 'ready' | 'error' | string
  preview_text: string
  error_message?: string | null
}

export interface UploadResponse {
  doc_id: number
  filename: string
  file_type: string
  status: string
  preview_text: string
}

export interface ConceptRecord {
  id: number
  student_id: number
  name: string
  description: string
  source_doc_id?: number | null
  source_doc?: string | null
  confidence_score: number | null
  correct_rate: number | null
  attempts: number
  last_tested: string | null
  status: 'mastered' | 'improving' | 'weak' | 'not_tested'
}

export interface GraphNode extends ConceptRecord {
  color: string
}

export interface GraphEdge {
  id: string
  source: number
  target: number
}

export interface GraphResponse {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface QuizQuestionItem {
  concept_id: number
  question: string
  hint: string
  full_answer: string
  concept_tested: string
  source_doc: string
}

export interface QuizStartResponse {
  session_id: number
  student_id: number
  started_at: string
  questions: QuizQuestionItem[]
  focused_on_doubts?: boolean
  doubt_topics?: string[]
}

export interface QuizEvaluationResponse {
  is_correct: boolean
  score: number
  feedback: string
  missing_points: string[]
  illusion_of_knowing: boolean
}

export interface QuizSessionSummary {
  session_id: number
  student_id: number
  started_at: string
  ended_at: string | null
  total_answered: number
  correct_count: number
  accuracy: number
  strong_concepts: string[]
  weak_concepts: string[]
  illusion_of_knowing_concepts: string[]
  answers: Array<{
    id: number
    concept_id: number
    concept_name: string
    question_text: string
    student_answer: string
    correct_answer: string
    is_correct: boolean
    confidence_given: number
    illusion_of_knowing: boolean
    feedback: string
    evaluated_at: string
  }>
}

export interface ConceptSummaryResponse {
  concept_id: number
  name: string
  summary: string
  key_points: string[]
  source_doc: string
}

export interface TutorVerification {
  verified: boolean
  verdict: 'verified' | 'needs_review' | 'unsupported' | 'unverified' | string
  confidence: number
  attempts: number
  generator_provider: string
  verifier_provider: string
  issues_found: string[]
  remaining_issues: string[]
  verification_summary: string
  cited_sources: Array<{ doc: string; page: number; quote?: string }>
  analogy?: string
  follow_up_prompts?: string[]
  concepts_covered?: string[]
}

export interface TutorSessionSummary {
  id: number
  student_id: number
  title: string
  summary: string
  active_concepts: string[]
  message_count: number
  last_message_preview: string
  created_at: string
  updated_at: string
}

export interface TutorAskResponse {
  session_id: number
  session_title: string
  session_summary: string
  active_concepts: string[]
  answer: string
  analogy?: string
  follow_up_prompts?: string[]
  source_doc: string | null
  source_page: number | null
  turn: number
  mode_switch?: 'teach' | null
  verification?: TutorVerification | null
}

export interface TutorTeachStepResponse {
  overall_topic: string
  concept_id: number
  concept_name: string
  concept_index: number
  total_concepts: number
  action: string
  analogy: string
  explanation: string
  check_in: string
  source_doc: string
  source_page: number
  has_more: boolean
  verification?: TutorVerification | null
}

export interface TutorCheckResponse {
  concept_id: number
  concept_name: string
  format: 'mcq' | 'open'
  question: string
  options: string[]
  correct_index: number
  correct_answer: string
  hint: string
}

export interface TutorCheckEvalResponse {
  is_correct: boolean
  score: number
  praise: string
  correction: string
  re_explanation: string
  correct_answer: string
}

export interface TutorHistoryMessage {
  id: number
  session_id?: number | null
  role: 'user' | 'assistant'
  content: string
  source_doc: string | null
  source_page: number | null
  verification?: TutorVerification | null
  turn: number
  created_at: string
}

export interface GapItem {
  weak_concept: string
  root_gap_concept: string
  explanation: string
  chain: string[]
  impact_score: number
}

export interface GapReportResponse {
  gaps: GapItem[]
  most_critical_gap: string | null
}

export interface StudyPlanItem {
  concept: string
  reason: string
  priority: 'high' | 'medium' | 'low' | string
  estimated_minutes: number
  study_from_doc: string
}

export interface StudyPlanResponse {
  plan: StudyPlanItem[]
  generated_at: string
}

const STUDENT_STORAGE_KEY = 'lumen_student'

export interface LastStudyProgress {
  conceptIndex?: number
  conceptName: string
  route: string
  updatedAt: string
}

export function getStoredStudent(): StudentProfile | null {
  try {
    const raw = localStorage.getItem(STUDENT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StudentProfile
    return parsed && typeof parsed.id === 'number' ? parsed : null
  } catch {
    return null
  }
}

export function setStoredStudent(student: StudentProfile): void {
  localStorage.setItem(STUDENT_STORAGE_KEY, JSON.stringify(student))
}

export function clearStoredStudent(): void {
  localStorage.removeItem(STUDENT_STORAGE_KEY)
}

export function getLastStudyProgress(studentId: number): LastStudyProgress | null {
  try {
    const raw = localStorage.getItem(`lumen_study_progress_${studentId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as LastStudyProgress
    return parsed && typeof parsed.route === 'string' ? parsed : null
  } catch {
    return null
  }
}

export function setLastStudyProgress(
  studentId: number,
  progress: Omit<LastStudyProgress, 'updatedAt'>,
): void {
  try {
    localStorage.setItem(
      `lumen_study_progress_${studentId}`,
      JSON.stringify({ ...progress, updatedAt: new Date().toISOString() }),
    )
    window.dispatchEvent(new Event('lumen-progress-updated'))
  } catch {
    // ignore storage quota errors
  }
}

let guestBootstrapPromise: Promise<StudentProfile> | null = null

export async function ensureGuestStudent(): Promise<StudentProfile> {
  const existing = getStoredStudent()
  if (existing) return existing
  if (!guestBootstrapPromise) {
    guestBootstrapPromise = api
      .createStudent('Guest Learner', 'guest@lumen.local')
      .then((student) => {
        setStoredStudent(student)
        return student
      })
      .finally(() => {
        guestBootstrapPromise = null
      })
  }
  return guestBootstrapPromise
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...options?.headers,
    },
  })

  if (!res.ok) {
    let detail = `Request failed (${res.status})`
    try {
      const errBody = await res.json()
      if (errBody?.detail) detail = String(errBody.detail)
    } catch {
      // ignore parse failure
    }
    throw new Error(detail)
  }

  return res.json() as Promise<T>
}

export const api = {
  createStudent: (name: string, email: string) =>
    request<StudentProfile>('/api/student', {
      method: 'POST',
      body: JSON.stringify({ name, email }),
    }),

  getStudent: (id: number) => request<StudentProfile>(`/api/student/${id}`),

  uploadFile: (studentId: number, file: File): Promise<UploadResponse> => {
    const form = new FormData()
    form.append('student_id', String(studentId))
    form.append('file', file)
    return request<UploadResponse>('/api/upload', {
      method: 'POST',
      body: form,
    })
  },

  getDocuments: (studentId: number) =>
    request<{ documents: DocumentRecord[] }>(`/api/documents/${studentId}`),

  deleteDocument: (studentId: number, docId: number) =>
    request<{ deleted: boolean; doc_id: number }>(`/api/documents/${studentId}/${docId}`, {
      method: 'DELETE',
    }),

  clearDocuments: (studentId: number) =>
    request<{ deleted_count: number }>(`/api/documents/${studentId}`, {
      method: 'DELETE',
    }),

  getConcepts: (studentId: number) =>
    request<{ concepts: ConceptRecord[] }>(`/api/concepts/${studentId}`),

  getConceptSummary: (studentId: number, conceptId: number) =>
    request<ConceptSummaryResponse>(`/api/concepts/${studentId}/${conceptId}/summary`),

  getGraph: (studentId: number) => request<GraphResponse>(`/api/graph/${studentId}`),

  startQuiz: (
    studentId: number,
    numQuestions = 5,
    conceptId?: number,
    opts?: { sessionId?: number; focusChatDoubts?: boolean },
  ) =>
    request<QuizStartResponse>('/api/quiz/start', {
      method: 'POST',
      body: JSON.stringify({
        student_id: studentId,
        num_questions: numQuestions,
        ...(conceptId !== undefined ? { concept_id: conceptId } : {}),
        ...(opts?.sessionId !== undefined ? { session_id: opts.sessionId } : {}),
        ...(opts?.focusChatDoubts !== undefined ? { focus_chat_doubts: opts.focusChatDoubts } : {}),
      }),
    }),

  submitQuizAnswer: (payload: {
    session_id: number
    student_id: number
    concept_id: number
    question: string
    student_answer: string
    correct_answer: string
    confidence_given: number
  }) =>
    request<QuizEvaluationResponse>('/api/quiz/answer', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getQuizSession: (sessionId: number) =>
    request<QuizSessionSummary>(`/api/quiz/session/${sessionId}`),

  askTutor: (studentId: number, question: string, sessionId?: number) =>
    request<TutorAskResponse>('/api/tutor/ask', {
      method: 'POST',
      body: JSON.stringify({
        student_id: studentId,
        question,
        ...(sessionId !== undefined ? { session_id: sessionId } : {}),
      }),
    }),

  getTutorSessions: (studentId: number) =>
    request<{ sessions: TutorSessionSummary[] }>(`/api/tutor/sessions/${studentId}`),

  createTutorSession: (studentId: number, title = 'New Chat') =>
    request<TutorSessionSummary>('/api/tutor/sessions', {
      method: 'POST',
      body: JSON.stringify({ student_id: studentId, title }),
    }),

  deleteTutorSession: (studentId: number, sessionId: number) =>
    request<{ deleted: boolean; session_id: number }>(
      `/api/tutor/sessions/${studentId}/${sessionId}`,
      { method: 'DELETE' },
    ),

  getTutorHistory: (studentId: number, sessionId?: number) => {
    const qs = sessionId !== undefined ? `?session_id=${sessionId}` : ''
    return request<{ session?: TutorSessionSummary; messages: TutorHistoryMessage[] }>(
      `/api/tutor/history/${studentId}${qs}`,
    )
  },

  teachStep: (payload: {
    student_id: number
    concept_index?: number
    action?: 'start' | 'next' | 'explain_again' | 'give_example'
    user_note?: string
  }) =>
    request<TutorTeachStepResponse>('/api/tutor/teach', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateTutorCheck: (payload: {
    student_id: number
    concept_id: number
    taught_content: string
    difficulty?: 'normal' | 'harder'
  }) =>
    request<TutorCheckResponse>('/api/tutor/check', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  evaluateTutorCheck: (payload: {
    student_id: number
    concept_id: number
    format: 'mcq' | 'open'
    question: string
    student_answer: string
    correct_answer: string
    taught_content?: string
    selected_index?: number
    correct_index?: number
  }) =>
    request<TutorCheckEvalResponse>('/api/tutor/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getGaps: (studentId: number) => request<GapReportResponse>(`/api/gaps/${studentId}`),

  getStudyPlan: (studentId: number, opts?: { examDate?: string; refresh?: boolean }) => {
    const params = new URLSearchParams()
    if (opts?.examDate) params.set('exam_date', opts.examDate)
    if (opts?.refresh) params.set('refresh', 'true')
    const qs = params.toString()
    return request<StudyPlanResponse>(`/api/plan/${studentId}${qs ? `?${qs}` : ''}`)
  },
}
