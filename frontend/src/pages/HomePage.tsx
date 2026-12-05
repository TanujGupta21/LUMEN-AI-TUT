import { motion } from 'framer-motion'
import { ArrowRight, ChevronRight, Mail, Sparkles } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Badge, BlurText, Button, Card, GradientText, HeroPreview, LandingNavbar } from '@/components'
import { FEATURES, HOW_IT_WORKS_STEPS } from '@/data/home'
import { cn } from '@/utils/cn'

export function HomePage() {
  const navigate = useNavigate()

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#F3F8F5] text-[#0F2419]">
      {/* Static GPU-friendly radial botanical glows */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="absolute -left-40 -top-40 h-[560px] w-[560px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(167, 243, 208, 0.55) 0%, rgba(167, 243, 208, 0) 70%)',
          }}
        />
        <div
          className="absolute -right-32 top-32 h-[520px] w-[520px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(217, 249, 157, 0.42) 0%, rgba(217, 249, 157, 0) 70%)',
          }}
        />
      </div>

      {/* 1. Sticky Navbar */}
      <LandingNavbar />

      <main className="relative z-10">
        {/* 2. Hero Section */}
        <section
          id="home"
          className="scroll-mt-20 mx-auto max-w-7xl px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:px-8 lg:pb-28 lg:pt-24"
        >
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="lg:col-span-6 space-y-6"
            >
              <Badge variant="primary" dot className="px-3 py-1">
                Adaptive AI Learning Assistant
              </Badge>

              <h1 className="font-heading text-4xl font-bold tracking-tight text-[#0F2419] sm:text-5xl lg:text-6xl lg:leading-[1.08]">
                <BlurText
                  text="Learn Smarter."
                  animateBy="words"
                  delay={75}
                  stepDuration={0.32}
                  blur={6}
                  distance={14}
                  trigger="load"
                  className="inline-flex flex-wrap"
                />{' '}
                <GradientText
                  colors={['#10855B', '#0D9488', '#65A30D', '#10855B']}
                  animationSpeed={5.5}
                  className="inline-block font-bold"
                >
                  Not Harder.
                </GradientText>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-[#4B6858] sm:text-lg">
                Your personal AI learning companion that understands what you know,
                identifies what you don&apos;t, and builds a learning path just for you.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Button
                  variant="primary"
                  size="lg"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                  onClick={() => navigate('/dashboard')}
                >
                  Start Learning
                </Button>

                <Button
                  variant="outline"
                  size="lg"
                  rightIcon={<ChevronRight className="h-4 w-4 text-[#0D9488]" />}
                  onClick={() => scrollToSection('features')}
                >
                  Explore Features
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-4 text-xs text-[#4B6858]">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#0D9488]" />
                  Personalised concept graphs
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#10855B]" />
                  Cross-checked guided explanations
                </div>
              </div>
            </motion.div>

            <div className="lg:col-span-6">
              <HeroPreview />
            </div>
          </div>
        </section>

        {/* 3. Features Section */}
        <section
          id="features"
          className="scroll-mt-20 mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"
        >
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45 }}
            className="mx-auto mb-14 max-w-2xl text-center"
          >
            <Badge variant="secondary" dot className="mb-4">
              Core Capabilities
            </Badge>
            <h2 className="font-heading text-3xl font-bold tracking-tight text-[#0F2419] sm:text-4xl">
              Built for deep comprehension
            </h2>
            <p className="mt-3 text-base text-[#4B6858]">
              Every tool inside Lumen is designed to turn passive reading into active mastery.
            </p>
          </motion.div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feature, index) => {
              const Icon = feature.icon
              const isPurple = feature.accent === 'purple'

              return (
                <motion.div
                  key={feature.title}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: index * 0.08 }}
                  whileHover={{ y: -5 }}
                >
                  <Card hoverable className="group flex h-full flex-col justify-between">
                    <div>
                      <div className="mb-5 flex items-center justify-between">
                        <div
                          className={cn(
                            'flex h-11 w-11 items-center justify-center rounded-xl border transition-shadow duration-200',
                            isPurple
                              ? 'border-[#10855B]/25 bg-[#E3F5EC] text-[#10855B] group-hover:shadow-glow-purple'
                              : 'border-[#0D9488]/25 bg-[#E0F5F3] text-[#0D9488] group-hover:shadow-glow-cyan',
                          )}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <Badge variant={isPurple ? 'primary' : 'secondary'}>
                          {feature.tag}
                        </Badge>
                      </div>

                      <h3 className="font-heading text-lg font-semibold text-[#0F2419]">
                        {feature.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#4B6858]">
                        {feature.description}
                      </p>
                    </div>
                  </Card>
                </motion.div>
              )
            })}
          </div>
        </section>

        {/* 4. How It Works Section */}
        <section
          id="how-it-works"
          className="scroll-mt-20 mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"
        >
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45 }}
            className="mx-auto mb-14 max-w-2xl text-center"
          >
            <Badge variant="primary" dot className="mb-4">
              How It Works
            </Badge>
            <h2 className="font-heading text-3xl font-bold tracking-tight text-[#0F2419] sm:text-4xl">
              From raw notes to structured mastery
            </h2>
            <p className="mt-3 text-base text-[#4B6858]">
              Three focused steps to map your knowledge and accelerate retention.
            </p>
          </motion.div>

          <div className="relative grid gap-6 lg:grid-cols-3">
            {/* Subtle connector line on large screens */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[16%] right-[16%] top-12 hidden h-px bg-gradient-to-r from-[#10855B]/35 via-[#0D9488]/35 to-[#65A30D]/35 lg:block"
            />

            {HOW_IT_WORKS_STEPS.map((item, index) => {
              const Icon = item.icon

              return (
                <motion.div
                  key={item.step}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: index * 0.1 }}
                >
                  <Card hoverable className="relative h-full">
                    <div className="mb-5 flex items-center justify-between">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#D3E4D9] bg-[#F8FCF9] text-[#10855B] shadow-sm">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="font-heading text-2xl font-bold text-[#10855B]/20">
                        {item.step}
                      </span>
                    </div>

                    <h3 className="font-heading text-xl font-semibold text-[#0F2419]">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#4B6858]">
                      {item.description}
                    </p>
                  </Card>
                </motion.div>
              )
            })}
          </div>
        </section>

        {/* 5. About & Final CTA Section */}
        <section
          id="about"
          className="scroll-mt-20 mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"
        >
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.45 }}
            className="relative overflow-hidden rounded-3xl border border-[#D3E4D9] bg-white px-6 py-14 text-center shadow-card sm:px-12 sm:py-16"
          >
            {/* Gradient glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 h-64 w-96 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#A7F3D0]/55 to-[#D9F99D]/45 blur-3xl"
            />

            <div className="relative z-10 mx-auto max-w-2xl space-y-6">
              <Badge variant="secondary" dot>
                About Lumen
              </Badge>

              <h2 className="font-heading text-3xl font-bold tracking-tight text-[#0F2419] sm:text-4xl">
                Ready to transform the way you learn?
              </h2>

              <p className="text-base leading-relaxed text-[#4B6858]">
                Lumen combines adaptive knowledge mapping with Socratic guidance so you spend
                less time rereading and more time truly understanding.
              </p>

              <div className="pt-2">
                <Button
                  variant="primary"
                  size="lg"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                  onClick={() => navigate('/dashboard')}
                >
                  Get Started for Free
                </Button>
              </div>
            </div>
          </motion.div>
        </section>
      </main>

      {/* 6. Footer */}
      <footer
        id="contact"
        className="relative z-10 border-t border-[#D3E4D9] bg-[#F8FCF9] py-12"
      >
        <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="max-w-sm space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#10855B] to-[#0D9488] shadow-glow-purple">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
              <span className="font-heading text-lg font-bold tracking-tight text-[#0F2419]">
                Lumen
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[#4B6858]">
              Adaptive AI learning assistant built to help you map concepts, close gaps, and
              learn with clarity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm text-[#4B6858]">
            <a
              href="#features"
              onClick={(e) => {
                e.preventDefault()
                scrollToSection('features')
              }}
              className="transition-colors hover:text-[#0F2419]"
            >
              Features
            </a>
            <a
              href="#about"
              onClick={(e) => {
                e.preventDefault()
                scrollToSection('about')
              }}
              className="transition-colors hover:text-[#0F2419]"
            >
              About
            </a>
            <a
              href="mailto:hello@lumen.ai"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-[#0F2419]"
            >
              <Mail className="h-3.5 w-3.5 text-[#0D9488]" />
              Contact
            </a>
          </div>
        </div>

        <div className="mx-auto mt-8 max-w-7xl border-t border-[#E3EFE7] px-4 pt-6 text-xs text-[#648271] sm:px-6 lg:px-8">
          &copy; {new Date().getFullYear()} Lumen. All rights reserved.
        </div>
      </footer>
    </div>
  )
}
