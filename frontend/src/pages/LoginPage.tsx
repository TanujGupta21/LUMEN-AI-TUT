import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Mail, Sparkles, User } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import toast from 'react-hot-toast'
import { Link, useNavigate } from 'react-router-dom'
import { Badge, Button, Card } from '@/components'
import { api, ensureGuestStudent, getStoredStudent, setStoredStudent } from '@/lib/api'

export function LoginPage() {
  const navigate = useNavigate()
  const existing = getStoredStudent()
  const [name, setName] = useState(existing?.name ?? '')
  const [email, setEmail] = useState(existing?.email ?? '')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGuestLoading, setIsGuestLoading] = useState(false)

  const handleGuestLogin = async () => {
    setIsGuestLoading(true)
    try {
      const student = await ensureGuestStudent()
      toast.success(`Entered as ${student.name}`)
      navigate('/upload')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not open guest workspace.'
      toast.error(msg)
    } finally {
      setIsGuestLoading(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const cleanName = name.trim()
    const cleanEmail = email.trim()
    if (!cleanName || !cleanEmail) {
      toast.error('Please enter your name and email.')
      return
    }

    setIsSubmitting(true)
    try {
      const student = await api.createStudent(cleanName, cleanEmail)
      setStoredStudent(student)
      toast.success(`Welcome, ${student.name}!`)
      navigate('/upload')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not sign in.'
      toast.error(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F3F8F5] px-4 text-[#0F2419]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-96 w-96 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#A7F3D0]/55 blur-[130px]"
      />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="relative z-10 w-full max-w-md"
      >
        <Card className="p-8">
          <div className="mb-6 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#10855B] to-[#0D9488] shadow-glow-purple">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
              <span className="font-heading text-lg font-bold text-[#0F2419]">Lumen</span>
            </Link>
            <Badge variant="secondary">Quick Start</Badge>
          </div>

          <div className="mb-6 space-y-2">
            <h1 className="font-heading text-2xl font-bold text-[#0F2419]">Enter your workspace</h1>
            <p className="text-sm leading-relaxed text-[#4B6858]">
              No password or OAuth needed. Enter your name and email to save your uploaded notes,
              knowledge map, and quiz progress.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#4B6858]">Full Name</label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#648271]" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] py-2.5 pl-10 pr-3 text-sm text-[#0F2419] placeholder-[#7C9888] focus:border-[#10855B] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#4B6858]">Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#648271]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@university.edu"
                  className="w-full rounded-xl border border-[#D3E4D9] bg-[#F8FCF9] py-2.5 pl-10 pr-3 text-sm text-[#0F2419] placeholder-[#7C9888] focus:border-[#10855B] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3 pt-2">
              <Button
                type="submit"
                variant="primary"
                disabled={isSubmitting || isGuestLoading}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                {isSubmitting ? 'Signing in...' : 'Continue to Lumen'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={isSubmitting || isGuestLoading}
                onClick={handleGuestLogin}
              >
                {isGuestLoading ? 'Opening Guest Workspace...' : 'Continue as Guest (No Sign-Up)'}
              </Button>
              <Button
                type="button"
                variant="outline"
                leftIcon={<ArrowLeft className="h-4 w-4" />}
                onClick={() => navigate('/')}
              >
                Back to Home
              </Button>
            </div>
          </form>
        </Card>
      </motion.div>
    </div>
  )
}
