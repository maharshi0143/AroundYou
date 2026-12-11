import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useEffect } from 'react'
import { ArrowRight, Compass, MapPin, ShieldCheck, UsersThree, Sparkle, Heart, Clock } from '@phosphor-icons/react'
import { motion as Motion, useReducedMotion } from 'framer-motion'
import { Card } from '../components/ui/primitives.jsx'
import { getPublicStats } from '../api/public.api.js'

const heroImage = {
  src: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1600&q=80',
  alt: 'Friends laughing together outdoors in the city',
  fallback: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1600&q=80',
}

const cityImages = {
  Bengaluru: { src: 'https://commons.wikimedia.org/wiki/Special:FilePath/Vidhana%20Soudha%20sunset.jpg?width=1200', alt: 'Vidhana Soudha in Bengaluru at sunset' },
  Hyderabad: { src: 'https://commons.wikimedia.org/wiki/Special:FilePath/Charminar%20Hyderabad%201.jpg?width=1200', alt: 'Charminar in Hyderabad' },
  Vijayawada: { src: 'https://commons.wikimedia.org/wiki/Special:FilePath/Prakasam%20Barrage.jpg?width=1200', alt: 'Prakasam Barrage in Vijayawada' },
  Mumbai: { src: 'https://commons.wikimedia.org/wiki/Special:FilePath/Mumbai%2003-2016%2030%20Gateway%20of%20India.jpg?width=1200', alt: 'Gateway of India in Mumbai' },
  Chennai: { src: 'https://commons.wikimedia.org/wiki/Special:FilePath/Chennai%20-%20bird%27s-eye%20view.jpg?width=1200', alt: 'Chennai city coastline view' },
}

const storySteps = [
  { icon: Compass, step: '01', title: 'Find a plan that feels like you', body: 'Browse real activities happening around your city — a coffee walk, a game night, a morning run, or a creative meetup. Every listing is created by a real host.' },
  { icon: UsersThree, step: '02', title: 'Join with clarity', body: 'See who is hosting, how many spots are open, and whether joining is instant or needs host approval before you commit.' },
  { icon: MapPin, step: '03', title: 'Show up and connect', body: 'Once you are approved, you get the exact location and directions. Meet people in the real world and make your city feel familiar.' },
]

const values = [
  { icon: ShieldCheck, title: 'Safety by design', body: 'Verified accounts, report and block tools, and exact location shared only after approval.' },
  { icon: Heart, title: 'Small plans, real people', body: 'Activities are built for showing up — not endless scrolling or fake engagement.' },
  { icon: Clock, title: 'Simple from start to meet', body: 'Discover, join, get the location, and chat with the group in one place.' },
]

function Stat({ value, label, loading }) {
  return (
    <div className="landing-stat">
      <div className="landing-stat-value">{loading ? '—' : value}</div>
      <div className="landing-stat-label">{label}</div>
    </div>
  )
}

export function LandingPage() {
  const nav = useNavigate()
  const reduce = useReducedMotion()
  const statsQuery = useQuery({ queryKey: ['public-stats'], queryFn: getPublicStats, staleTime: 30000 })
  const stats = statsQuery.data

  useEffect(() => {
    if (window.location.hash === '#how-it-works') {
      requestAnimationFrame(() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }, [])

  const go = (to = '/login') => (e) => { e.preventDefault(); nav(to) }
  const reveal = reduce ? {} : { initial: { opacity: 0, y: 28 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.2 }, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } }
  const stagger = { hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.1 } } }
  const child = reduce ? {} : { hidden: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0, transition: { duration: 0.5 } } }

  return (
    <div className="landing-page">
      <section className="landing-hero">
        <div className="container-shell landing-hero-grid">
          <Motion.div {...reveal} className="landing-hero-copy">
            <p className="eyebrow"><Sparkle size={14} weight="fill" style={{ verticalAlign: -2 }} /> Real plans, real people</p>
            <h1 className="landing-title">Find people nearby.<span className="landing-title-accent"> Do something real.</span></h1>
            <p className="landing-lead">Around You helps you discover local activities, join with confidence, and meet people in person — without the noise of a typical social feed.</p>
            <div className="landing-cta-row">
              <a href="/register" data-auth-intent="register" className="btn btn-primary" onClick={go('/register')}>Get started <ArrowRight size={18} /></a>
              <a href="#how-it-works" className="btn btn-secondary" data-landing-scroll="how-it-works" onClick={(e) => { e.preventDefault(); document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>See how it works</a>
            </div>
            <div className="landing-stats" aria-label="Live community stats">
              <Stat loading={statsQuery.isLoading} value={stats?.active_activities ?? '—'} label="Live activities" />
              <Stat loading={statsQuery.isLoading} value={stats?.members ?? '—'} label="People on Around You" />
              <Stat loading={statsQuery.isLoading} value={stats?.cities ?? Object.keys(cityImages).length} label="Cities" />
            </div>
            {statsQuery.isError && <p className="landing-stats-note">Live numbers will appear once connected.</p>}
          </Motion.div>

          <Motion.div initial={reduce ? undefined : { opacity: 0, scale: 0.98, y: 20 }} animate={reduce ? undefined : { opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }} className="landing-hero-visual">
            <div className="landing-hero-image-wrap">
              <img src={heroImage.src} alt={heroImage.alt} className="landing-hero-image" loading="eager" fetchPriority="high" decoding="async" onError={(e) => { if (e.currentTarget.src !== heroImage.fallback) e.currentTarget.src = heroImage.fallback }} />
              <div className="landing-hero-overlay" />
              <div className="landing-float-card landing-float-card-a"><span className="landing-float-dot" /> Live local plans</div>
              <div className="landing-float-card landing-float-card-b"><MapPin size={16} weight="fill" color="var(--color-primary)" /><span>Exact location after approval</span></div>
            </div>
          </Motion.div>
        </div>
      </section>

      <section className="landing-section" id="how-it-works">
        <div className="container-shell">
          <Motion.div {...reveal} className="section-heading">
            <p className="eyebrow">How it works</p>
            <h2 className="section-title">From “what’s happening?” to “I’m glad I went.”</h2>
            <p className="section-lead">Around You is built for the moment you want to do something real — and want the right people to do it with.</p>
          </Motion.div>
          <Motion.div className="story-grid" variants={stagger} initial={reduce ? undefined : 'hidden'} whileInView={reduce ? undefined : 'show'} viewport={{ once: true, amount: 0.15 }}>
            {storySteps.map((s, idx) => {
              const Icon = s.icon
              return (
                <Motion.article key={s.step} className="story-card" variants={child}>
                  <div className="story-step-row"><div className="story-step-num">{s.step}</div>{idx < storySteps.length - 1 && <div className="story-connector" aria-hidden="true" />}</div>
                  <div className="story-icon"><Icon size={24} weight="duotone" /></div>
                  <h3 className="story-title">{s.title}</h3>
                  <p className="story-body">{s.body}</p>
                </Motion.article>
              )
            })}
          </Motion.div>
        </div>
      </section>

      <section className="landing-section landing-section-soft">
        <div className="container-shell">
          <Motion.div {...reveal} className="section-heading section-heading-row">
            <div><p className="eyebrow">Why Around You</p><h2 className="section-title">Built for genuine plans.</h2></div>
            <p className="section-lead" style={{ margin: 0 }}>No inflated promises. Just the tools people need to find a plan and show up safely.</p>
          </Motion.div>
          <div className="value-grid">
            {values.map((v, i) => {
              const Icon = v.icon
              return (
                <Motion.div key={v.title} initial={reduce ? undefined : { opacity: 0, y: 24 }} whileInView={reduce ? undefined : { opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.5, delay: reduce ? 0 : i * 0.08 }}>
                  <Card className="value-card">
                    <div className="value-icon"><Icon size={24} weight="duotone" /></div>
                    <h3 className="value-title">{v.title}</h3>
                    <p className="value-body">{v.body}</p>
                  </Card>
                </Motion.div>
              )
            })}
          </div>
        </div>
      </section>

      <section className="landing-section">
        <div className="container-shell">
          <Motion.div {...reveal} className="section-heading section-heading-row">
            <div><p className="eyebrow">Cities</p><h2 className="section-title">Starting where people are ready to meet.</h2></div>
            <p className="section-lead" style={{ margin: 0 }}>Live in {stats?.cities ?? Object.keys(cityImages).length} cities. Pick yours and see what&apos;s happening nearby.</p>
          </Motion.div>
          <div className="city-grid">
            {Object.entries(cityImages).map(([name, media], i) => (
              <Motion.a key={name} href="/register" data-auth-intent="register" onClick={go('/register')} className="city-card" initial={reduce ? undefined : { opacity: 0, y: 20 }} whileInView={reduce ? undefined : { opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.45, delay: reduce ? 0 : i * 0.05 }}>
                <img src={media.src} alt={media.alt} loading="lazy" className="city-card-image" onError={(e) => { e.currentTarget.style.display = 'none' }} />
                <div className="city-card-overlay" />
                <div className="city-card-body"><div className="city-card-name">{name}</div><div className="city-card-cta">Explore plans <ArrowRight size={14} /></div></div>
              </Motion.a>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-section landing-section-dark">
        <div className="container-shell landing-cta-panel">
          <Motion.div {...reveal}>
            <p className="eyebrow" style={{ color: 'rgba(255,255,255,0.72)' }}>Ready when you are</p>
            <h2 className="landing-cta-title">Your city is already happening.</h2>
            <p className="landing-cta-lead">Create an account to discover real activities, join safely, and meet people nearby.</p>
            <div className="landing-cta-row">
              <a href="/register" data-auth-intent="register" className="btn btn-primary" onClick={go('/register')}>Create your account <ArrowRight size={18} /></a>
              <a href="/login" data-auth-intent="login" className="btn btn-secondary landing-btn-light" onClick={go('/login')}>Log in</a>
            </div>
          </Motion.div>
        </div>
      </section>
    </div>
  )
}
