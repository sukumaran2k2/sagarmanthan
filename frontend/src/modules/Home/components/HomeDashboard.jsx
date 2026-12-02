import { useEffect, useRef, useState, useCallback } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Anchor,
  Briefcase,
  Activity,
  ShieldCheck,
  Users,
  TrendingUp,
  Compass,
  ChevronDown,
  ArrowRight,
  Waves,
  Sparkles,
  Ship,
  BarChart3,
  FileText,
  Globe,
  CircleDollarSign,
  Landmark,
  Scale,
  UserCheck,
  GraduationCap,
  Target,
  Handshake,
  Eye,
  Gauge,
  PieChart,
  Truck,
  Building2,
  ClipboardCheck,
  BookOpen,
  Medal,
  Megaphone,
} from 'lucide-react';

gsap.registerPlugin(ScrollTrigger);

const CHAPTERS = [
  {
    badge: 'The Flagship',
    headline: ['Navigating the', 'Future of Maritime'],
    tagline: 'Sagarmanthan — the unified digital platform of the Ministry of Ports, Shipping and Waterways.',
    icon: Anchor,
    accent: '#38bdf8',
    glow: '#0ea5e9',
    bgImage: '/bg-port-aerial-new.jpg',
    overlay: 'linear-gradient(to right, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.18) 50%, rgba(0,0,0,0.05) 100%)',
    stat: { value: 13, suffix: '+', label: 'Major Ports' },
    features: [
      { icon: Ship, label: 'Port Monitoring', desc: 'Real-time tracking of all major port operations' },
      { icon: Globe, label: 'Unified Platform', desc: 'One portal for the entire maritime ecosystem' },
      { icon: BarChart3, label: 'Live Analytics', desc: 'Data-driven decisions with real-time dashboards' },
      { icon: FileText, label: 'Digital Records', desc: 'Paperless governance across all port authorities' },
    ],
    secondaryStat: { value: 200, suffix: '+', label: 'Modules' },
  },
  {
    badge: 'Projects & Finance',
    headline: ["Building India's", 'Port Infrastructure'],
    tagline: 'Tracking projects, capital expenditure and CSR investments across every major port authority.',
    icon: Briefcase,
    accent: '#a5b4fc',
    glow: '#818cf8',
    bgImage: '/bg-port-cranes.jpg',
    overlay: 'linear-gradient(to left, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.18) 50%, rgba(0,0,0,0.05) 100%)',
    stat: { value: 673, suffix: '', label: 'Projects' },
    features: [
      { icon: CircleDollarSign, label: 'Capex Tracking', desc: 'Capital expenditure monitoring in real time' },
      { icon: Landmark, label: 'CSR Investments', desc: 'Corporate social responsibility across ports' },
      { icon: PieChart, label: 'Budget Analysis', desc: 'Financial breakdowns and variance reports' },
      { icon: Truck, label: 'Supply Chain', desc: 'Infrastructure project supply chain oversight' },
    ],
    secondaryStat: { value: 45, suffix: 'K Cr', label: 'Under Tracking' },
  },
  {
    badge: 'KPI & Performance',
    headline: ['Measuring What', 'Matters Most'],
    tagline: 'Real-time KPIs for traffic, financial performance, and operational excellence across port authorities.',
    icon: Activity,
    accent: '#5eead4',
    glow: '#2dd4bf',
    bgImage: '/bg-ocean-sunset-new.jpg',
    overlay: 'linear-gradient(to right, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.15) 50%, rgba(0,0,0,0.05) 100%)',
    stat: { value: 12, suffix: '+', label: 'KPI Categories' },
    features: [
      { icon: Gauge, label: 'Traffic KPIs', desc: 'Vessel and cargo throughput metrics' },
      { icon: BarChart3, label: 'Financial KPIs', desc: 'Revenue, operating ratio, net surplus' },
      { icon: Target, label: 'Operational KPIs', desc: 'Turnaround time, berth productivity' },
      { icon: Eye, label: 'Dwell Monitoring', desc: 'Container and vessel dwell time tracking' },
    ],
    secondaryStat: { value: 800, suffix: 'M+', label: 'Tonnes Tracked' },
  },
  {
    badge: 'Governance',
    headline: ['Transparent', 'Accountable Governance'],
    tagline: 'Parliamentary issues, cabinet notes, audit paras, VIP references — every governance thread in one place.',
    icon: ShieldCheck,
    accent: '#d8b4fe',
    glow: '#c084fc',
    bgImage: '/bg-lighthouse-new.jpg',
    overlay: 'linear-gradient(to left, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.15) 50%, rgba(0,0,0,0.05) 100%)',
    stat: { value: 10, suffix: '+', label: 'Modules' },
    features: [
      { icon: Scale, label: 'Audit Paras', desc: 'Tracking audit observations to resolution' },
      { icon: Landmark, label: 'Parliament Issues', desc: 'Questions, assurances & committee matters' },
      { icon: FileText, label: 'Cabinet Notes', desc: 'Inter-ministerial & MoPSW cabinet notes' },
      { icon: ClipboardCheck, label: 'VIP References', desc: 'High-priority reference management' },
    ],
    secondaryStat: { value: 500, suffix: '+', label: 'Issues Tracked' },
  },
  {
    badge: 'HR & Institutional',
    headline: ['Empowering the', 'Maritime Workforce'],
    tagline: 'Human resources, young professionals, consultant appointments and training across the maritime sector.',
    icon: Users,
    accent: '#fcd34d',
    glow: '#fbbf24',
    bgImage: '/bg-container-port.jpg',
    overlay: 'linear-gradient(to right, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.15) 50%, rgba(0,0,0,0.05) 100%)',
    stat: { value: 50, suffix: 'K+', label: 'Employees' },
    features: [
      { icon: UserCheck, label: 'HR Management', desc: 'Staff data across all port authorities' },
      { icon: GraduationCap, label: 'Young Professionals', desc: 'YP engagement and tracking system' },
      { icon: Handshake, label: 'Consultants', desc: 'Consultant appointments and renewals' },
      { icon: Building2, label: 'E-Office', desc: 'File pendency and disposal tracking' },
    ],
    secondaryStat: { value: 13, suffix: '', label: 'Port Authorities' },
  },
  {
    badge: 'Long Term Strategies',
    headline: ['Charting the', 'Course to 2030'],
    tagline: 'Maritime India Vision 2030, GMIS MoUs, NMP, Drishti Portal — strategies that shape the decade ahead.',
    icon: TrendingUp,
    accent: '#6ee7b7',
    glow: '#34d399',
    bgImage: '/bg-sea-route.jpg',
    overlay: 'linear-gradient(to left, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.15) 50%, rgba(0,0,0,0.05) 100%)',
    stat: { value: 2030, suffix: '', label: 'Vision Horizon' },
    features: [
      { icon: Target, label: 'MIV 2030', desc: 'Maritime India Vision milestones & targets' },
      { icon: Handshake, label: 'GMIS & MoUs', desc: 'Global maritime summits & partnerships' },
      { icon: BookOpen, label: 'NMP', desc: 'National Monetisation Pipeline tracking' },
      { icon: Megaphone, label: 'Media & Outreach', desc: 'Press coverage and outreach monitoring' },
    ],
    secondaryStat: { value: 150, suffix: '+', label: 'Initiatives' },
  },
];

/* ─── Animated counter ─── */
function useAnimatedCount(target, inView, duration = 1.6) {
  const [count, setCount] = useState(0);
  const hasRun = useRef(false);
  useEffect(() => {
    if (!inView || hasRun.current) return;
    hasRun.current = true;
    const obj = { val: 0 };
    gsap.to(obj, {
      val: target,
      duration,
      ease: 'power2.out',
      onUpdate: () => setCount(Math.round(obj.val)),
    });
  }, [inView, target, duration]);
  return count;
}

/* ─── Mouse parallax hook ─── */
function useMouseParallax(ref, strength = 0.02) {
  const pos = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handleMove = (e) => {
      const rect = el.getBoundingClientRect();
      const cx = (e.clientX - rect.left) / rect.width - 0.5;
      const cy = (e.clientY - rect.top) / rect.height - 0.5;
      pos.current = { x: cx, y: cy };
      const shapes = el.querySelectorAll('.cine-float-shape');
      shapes.forEach((s, i) => {
        const factor = (i + 1) * strength * 40;
        gsap.to(s, { x: cx * factor, y: cy * factor, duration: 0.8, ease: 'power2.out' });
      });
      const glow = el.querySelector('.cine-cursor-glow');
      if (glow) {
        gsap.to(glow, { left: e.clientX - rect.left, top: e.clientY - rect.top, duration: 0.4, ease: 'power2.out' });
      }
    };
    el.addEventListener('mousemove', handleMove);
    return () => el.removeEventListener('mousemove', handleMove);
  }, [ref, strength]);
}

/* ─── Floating particles ─── */
function FloatingParticles({ count = 20 }) {
  return (
    <div className="cine-particles" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="cine-particle"
          style={{
            '--px': `${Math.random() * 100}%`,
            '--py': `${Math.random() * 100}%`,
            '--size': `${2 + Math.random() * 5}px`,
            '--dur': `${4 + Math.random() * 8}s`,
            '--delay': `${Math.random() * -10}s`,
            '--drift': `${-30 + Math.random() * 60}px`,
            '--alpha': `${0.3 + Math.random() * 0.7}`,
          }}
        />
      ))}
    </div>
  );
}

/* ─── Aurora light beams ─── */
function AuroraBeams() {
  return (
    <div className="cine-aurora" aria-hidden="true">
      <div className="cine-aurora-beam cine-aurora-1" />
      <div className="cine-aurora-beam cine-aurora-2" />
      <div className="cine-aurora-beam cine-aurora-3" />
    </div>
  );
}

/* ─── Orbiting ring for stat ─── */
function OrbitRing({ color, size }) {
  return (
    <div className="cine-orbit" style={{ width: size, height: size }}>
      <svg viewBox="0 0 200 200" className="cine-orbit-svg">
        <circle cx="100" cy="100" r="96" fill="none" stroke={color} strokeWidth="1.5" strokeDasharray="6 10" opacity="0.5" />
        <circle cx="100" cy="100" r="80" fill="none" stroke={color} strokeWidth="0.8" strokeDasharray="4 14" opacity="0.25" />
        <circle cx="100" cy="100" r="64" fill="none" stroke={color} strokeWidth="0.5" strokeDasharray="3 18" opacity="0.15" />
      </svg>
      <span className="cine-orbit-dot" style={{ background: color, boxShadow: `0 0 12px ${color}` }} />
      <span className="cine-orbit-dot cine-orbit-dot-2" style={{ background: color, boxShadow: `0 0 10px ${color}` }} />
      <span className="cine-orbit-dot cine-orbit-dot-3" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
    </div>
  );
}

/* ─── Ship silhouette ─── */
function ShipSilhouette({ className }) {
  return (
    <svg viewBox="0 0 320 110" className={className} aria-hidden="true">
      <g fill="currentColor">
        <path d="M18 78 h268 l-26 24 H40 Z" />
        <rect x="34" y="70" width="238" height="9" rx="2" />
        <rect x="52" y="52" width="34" height="18" rx="1.5" opacity="0.85" />
        <rect x="92" y="44" width="34" height="26" rx="1.5" opacity="0.9" />
        <rect x="132" y="50" width="34" height="20" rx="1.5" opacity="0.85" />
        <rect x="172" y="42" width="34" height="28" rx="1.5" opacity="0.9" />
        <rect x="226" y="40" width="40" height="30" rx="2" />
        <rect x="236" y="26" width="20" height="16" rx="2" />
        <rect x="258" y="18" width="10" height="24" rx="2" opacity="0.9" />
        <rect x="243" y="6" width="3" height="22" opacity="0.8" />
        <circle cx="244.5" cy="5" r="3" className="cine-beacon" />
      </g>
    </svg>
  );
}

/* ─── Wave layer ─── */
function WaveLayer({ color, opacity, speed, height }) {
  const path =
    'M0,64 C120,96 240,96 360,70 C480,44 600,44 720,64 C840,84 960,84 1080,64 C1200,44 1320,44 1440,64 L1440,120 L0,120 Z';
  return (
    <div className="cine-wave" style={{ opacity, '--wave-speed': speed, '--wave-h': height }}>
      <svg viewBox="0 0 1440 120" preserveAspectRatio="none">
        <path fill={color} d={path} />
      </svg>
      <svg viewBox="0 0 1440 120" preserveAspectRatio="none">
        <path fill={color} d={path} />
      </svg>
    </div>
  );
}

/* ─── Light streaks ─── */
function LightStreaks({ color }) {
  return (
    <div className="cine-light-streaks" aria-hidden="true">
      <div className="cine-streak cine-streak-1" style={{ background: `linear-gradient(90deg, transparent, ${color}30, transparent)` }} />
      <div className="cine-streak cine-streak-2" style={{ background: `linear-gradient(90deg, transparent, ${color}20, transparent)` }} />
      <div className="cine-streak cine-streak-3" style={{ background: `linear-gradient(90deg, transparent, ${color}25, transparent)` }} />
    </div>
  );
}

/* ─── Horizontal scrolling ticker ─── */
function MarqueeTicker({ text, accent }) {
  const content = `${text}  ◆  `.repeat(8);
  return (
    <div className="cine-ticker" aria-hidden="true" style={{ color: accent }}>
      <div className="cine-ticker-track">
        <span>{content}</span>
        <span>{content}</span>
      </div>
    </div>
  );
}

/* ─── Feature card with animated entrance ─── */
function FeatureCard({ icon: Icon, label, desc, accent, delay }) {
  return (
    <div className="cine-feature" style={{ '--feat-delay': `${delay}s`, borderColor: `${accent}25` }}>
      <div className="cine-feature-icon" style={{ color: accent, background: `${accent}15` }}>
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <div className="cine-feature-label">{label}</div>
        <div className="cine-feature-desc">{desc}</div>
      </div>
    </div>
  );
}

/* ─── Animated horizontal divider line ─── */
function AnimatedDivider({ color }) {
  return (
    <div className="cine-divider" aria-hidden="true">
      <div className="cine-divider-line" style={{ background: `linear-gradient(90deg, transparent, ${color}, transparent)` }} />
      <div className="cine-divider-dot" style={{ background: color, boxShadow: `0 0 10px ${color}` }} />
    </div>
  );
}

/* ─── Chapter section — FULL WIDTH EDGE-TO-EDGE ─── */
function ChapterSection({ chapter, index, onNavigate }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  const count = useAnimatedCount(chapter.stat.value, inView);
  const secondaryCount = useAnimatedCount(chapter.secondaryStat.value, inView, 2);
  const Icon = chapter.icon;
  const isEven = index % 2 === 0;

  useMouseParallax(ref);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const ctx = gsap.context(() => {
      gsap.to(el.querySelector('.cine-ch-bg'), {
        yPercent: -15,
        ease: 'none',
        scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true },
      });

      gsap.fromTo(el.querySelector('.cine-ch-bg'), { scale: 1.1 }, {
        scale: 1,
        ease: 'none',
        scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true },
      });

      const tl = gsap.timeline({
        scrollTrigger: { trigger: el, start: 'top 80%', end: 'top 10%', scrub: 1 },
      });

      tl.from(el.querySelector('.cine-glass-card'), {
        x: isEven ? -120 : 120, opacity: 0, duration: 0.4,
      }, 0);
      tl.from(el.querySelector('.cine-badge'), {
        y: -30, opacity: 0, duration: 0.2,
      }, 0.1);
      tl.from(el.querySelectorAll('.cine-headline span'), {
        y: 80, opacity: 0, stagger: 0.08, duration: 0.3,
      }, 0.12);
      tl.from(el.querySelector('.cine-tagline'), {
        y: 50, opacity: 0, duration: 0.3,
      }, 0.24);
      tl.from(el.querySelectorAll('.cine-feature'), {
        y: 40, opacity: 0, scale: 0.9, stagger: 0.05, duration: 0.25,
      }, 0.28);
      tl.from(el.querySelector('.cine-cta'), {
        y: 30, opacity: 0, duration: 0.2,
      }, 0.4);

      tl.from(el.querySelector('.cine-stat-wrap'), {
        scale: 0.2, opacity: 0, rotation: isEven ? -30 : 30, duration: 0.5, ease: 'back.out(1.4)',
      }, 0.15);
      tl.from(el.querySelector('.cine-orbit'), {
        scale: 0, opacity: 0, duration: 0.5,
      }, 0.25);

      const secStat = el.querySelector('.cine-secondary-stat');
      if (secStat) {
        tl.from(secStat, { y: 60, opacity: 0, scale: 0.8, duration: 0.3 }, 0.35);
      }

      tl.from(el.querySelectorAll('.cine-float-shape'), {
        scale: 0, opacity: 0, stagger: 0.04, duration: 0.2,
      }, 0.2);

      const divider = el.querySelector('.cine-divider-line');
      if (divider) {
        tl.from(divider, { scaleX: 0, duration: 0.4 }, 0.3);
      }

      ScrollTrigger.create({
        trigger: el,
        start: 'top 55%',
        onEnter: () => setInView(true),
      });
    }, el);

    return () => ctx.revert();
  }, [isEven]);

  return (
    <section ref={ref} className="cine-chapter" style={{ '--ch-accent': chapter.accent, '--ch-glow': chapter.glow }}>
      <div
        className="cine-ch-bg"
        style={{ backgroundImage: `${chapter.overlay}, url(${chapter.bgImage})` }}
      />
      <div className="cine-ch-grain" />
      <div className="cine-cursor-glow" style={{ background: `radial-gradient(300px circle, ${chapter.accent}12, transparent 70%)` }} />
      <LightStreaks color={chapter.accent} />
      <FloatingParticles count={16} />

      <div className="cine-float-shape cine-fs-1" style={{ borderColor: chapter.accent }} />
      <div className="cine-float-shape cine-fs-2" style={{ background: `${chapter.accent}18` }} />
      <div className="cine-float-shape cine-fs-3" style={{ borderColor: `${chapter.accent}35` }} />
      <div className="cine-float-shape cine-fs-4" style={{ background: `${chapter.accent}12` }} />
      <div className="cine-float-shape cine-fs-5" style={{ borderColor: `${chapter.accent}20` }} />

      <div className={`cine-chapter-inner ${isEven ? '' : 'cine-chapter-reverse'}`}>
        {/* TEXT SIDE */}
        <div className="cine-chapter-text cine-glass-card">
          <div className="cine-badge">
            <span
              className="cine-badge-pill"
              style={{ background: chapter.accent, boxShadow: `0 0 24px ${chapter.accent}70` }}
            >
              {chapter.badge}
            </span>
          </div>

          <h2 className="cine-headline">
            {chapter.headline.map((line, i) => (
              <span key={i} className="block">{line}</span>
            ))}
          </h2>

          <p className="cine-tagline">{chapter.tagline}</p>

          <AnimatedDivider color={chapter.accent} />

          <div className="cine-features-grid">
            {chapter.features.map((f, i) => (
              <FeatureCard key={f.label} {...f} accent={chapter.accent} delay={i * 0.1} />
            ))}
          </div>

          <button
            type="button"
            className="cine-cta"
            onClick={() => onNavigate?.(chapter.icon === Anchor ? 'landing' : chapter.badge.toLowerCase())}
            style={{ '--cta-accent': chapter.accent }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Explore Module</span>
            <ArrowRight className="h-4 w-4 cine-cta-arrow" />
          </button>
        </div>

        {/* VISUAL SIDE */}
        <div className="cine-chapter-visual">
          <OrbitRing color={chapter.accent} size="clamp(280px, 32vw, 420px)" />
          <div className="cine-stat-wrap">
            <div
              className="cine-stat-ring"
              style={{
                borderColor: chapter.accent,
                boxShadow: `0 0 80px ${chapter.glow}40, inset 0 0 50px ${chapter.glow}10`,
              }}
            >
              <div className="cine-stat-pulse" style={{ background: `${chapter.glow}20` }} />
              <Icon className="cine-stat-icon" style={{ color: chapter.accent }} />
              <span className="cine-stat-value">{count}{chapter.stat.suffix}</span>
              <span className="cine-stat-label">{chapter.stat.label}</span>
            </div>
          </div>
          <div className="cine-secondary-stat" style={{ borderColor: `${chapter.accent}40` }}>
            <span className="cine-sec-value" style={{ color: chapter.accent }}>{secondaryCount}{chapter.secondaryStat.suffix}</span>
            <span className="cine-sec-label">{chapter.secondaryStat.label}</span>
          </div>
        </div>
      </div>

      <MarqueeTicker text={chapter.badge} accent={`${chapter.accent}30`} />
    </section>
  );
}

/* ─── Progress rail ─── */
function ProgressRail({ activeIndex }) {
  return (
    <div className="cine-rail">
      {CHAPTERS.map((ch, i) => {
        const Icon = ch.icon;
        const active = i <= activeIndex;
        return (
          <div key={i} className="cine-rail-node">
            <div
              className={`cine-rail-dot ${active ? 'cine-rail-active-dot' : ''}`}
              style={active ? { background: ch.accent, boxShadow: `0 0 14px ${ch.accent}` } : {}}
            >
              <Icon className="h-3.5 w-3.5" />
            </div>
            {i < CHAPTERS.length - 1 && (
              <div className="cine-rail-line">
                <div
                  className="cine-rail-fill"
                  style={
                    i < activeIndex
                      ? { transform: 'scaleY(1)', background: `linear-gradient(${ch.accent}, ${CHAPTERS[i + 1].accent})` }
                      : {}
                  }
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ═══════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════ */
export default function HomeDashboard({ onNavigate }) {
  const containerRef = useRef(null);
  const [activeChapter, setActiveChapter] = useState(0);
  const [scrollHintVisible, setScrollHintVisible] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      CHAPTERS.forEach((_, i) => {
        ScrollTrigger.create({
          trigger: el.querySelectorAll('.cine-chapter')[i],
          start: 'top center',
          end: 'bottom center',
          onEnter: () => setActiveChapter(i),
          onEnterBack: () => setActiveChapter(i),
        });
      });
    }, el);
    return () => ctx.revert();
  }, []);

  useEffect(() => {
    const hide = () => setScrollHintVisible(false);
    window.addEventListener('scroll', hide, { once: true, passive: true });
    return () => window.removeEventListener('scroll', hide);
  }, []);

  useEffect(() => {
    const el = containerRef.current?.querySelector('.cine-hero');
    if (!el) return;
    const ctx = gsap.context(() => {
      gsap.to(el.querySelector('.cine-hero-bg'), {
        y: 150,
        scale: 1.1,
        ease: 'none',
        scrollTrigger: { trigger: el, start: 'top top', end: 'bottom top', scrub: true },
      });
      gsap.to(el.querySelector('.cine-hero-content'), {
        y: -100,
        opacity: 0,
        ease: 'none',
        scrollTrigger: { trigger: el, start: 'top top', end: '70% top', scrub: true },
      });
      gsap.to(el.querySelectorAll('.cine-hero-stat-card'), {
        y: -40,
        opacity: 0,
        stagger: 0.05,
        ease: 'none',
        scrollTrigger: { trigger: el, start: 'top top', end: '60% top', scrub: true },
      });
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={containerRef} className="cine-dashboard">
      <style>{STYLES}</style>

      {/* ═══════ HERO — FULL SCREEN ═══════ */}
      <div className="cine-hero">
        <div className="cine-hero-bg" style={{ backgroundImage: 'url(/bg-cargo-ship.jpg)' }} />
        <div className="cine-hero-vignette" />
        <AuroraBeams />
        <FloatingParticles count={30} />


        <div className="cine-hero-content">
          <div className="cine-hero-pill">
            <Compass className="h-4 w-4 cine-spin-slow" />
            <span>Ministry of Ports, Shipping and Waterways</span>
          </div>
          <h1 className="cine-hero-title">
            <span className="block">Sagarmanthan</span>
            <span className="block cine-hero-title-sub">Portal Dashboard</span>
          </h1>
          <p className="cine-hero-desc">
            A unified command centre for India's maritime sector — tracking projects, performance,
            governance and human capital across every port authority and waterway.
          </p>

          <div className="cine-hero-stats">
            {[
              { val: '13+', label: 'Major Ports', icon: Ship },
              { val: '200+', label: 'Modules', icon: BarChart3 },
              { val: '50K+', label: 'Employees', icon: Users },
              { val: '673', label: 'Projects', icon: Briefcase },
            ].map((s) => (
              <div key={s.label} className="cine-hero-stat-card">
                <s.icon className="h-4 w-4 text-cyan-300" />
                <span className="cine-hero-stat-val">{s.val}</span>
                <span className="cine-hero-stat-lbl">{s.label}</span>
              </div>
            ))}
          </div>
        </div>


        {scrollHintVisible && (
          <div className="cine-scroll-hint">
            <ChevronDown className="h-6 w-6 animate-bounce" />
            <span>Scroll to discover</span>
          </div>
        )}
      </div>

      <ProgressRail activeIndex={activeChapter} />

      <div className="cine-chapters">
        {CHAPTERS.map((ch, i) => (
          <ChapterSection key={i} chapter={ch} index={i} onNavigate={onNavigate} />
        ))}
      </div>

      {/* ═══════ CLOSING — FULL SCREEN ═══════ */}
      <div className="cine-closing" style={{ backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.1) 40%, rgba(0,0,0,0.1) 60%, rgba(0,0,0,0.4) 100%), url(/bg-ocean-sunset-new.jpg)' }}>
        <FloatingParticles count={20} />
        <div className="cine-closing-content">
          <Waves className="h-14 w-14 text-cyan-300 mx-auto mb-6 cine-pulse" />
          <p className="cine-closing-text">Every data point. Every decision. One platform.</p>
          <p className="cine-closing-sub">Sagarmanthan — Powering India's Maritime Future</p>
          <div className="cine-closing-stats">
            {['13+ Major Ports', '200+ Digital Modules', '50,000+ Employees', '₹45,000 Cr+ Projects'].map((s) => (
              <span key={s} className="cine-closing-pill">{s}</span>
            ))}
          </div>
        </div>
        <div className="cine-closing-ocean">
          <WaveLayer color="#22d3ee" opacity={0.3} speed="28s" height="80px" />
          <WaveLayer color="#0ea5e9" opacity={0.55} speed="20s" height="60px" />
          <WaveLayer color="#0284c7" opacity={0.85} speed="14s" height="40px" />
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   STYLES
   ═══════════════════════════════════════════════ */
const STYLES = `

/* ========== FOUNDATIONS — FULL BLEED ========== */
.cine-dashboard {
  position: relative;
  overflow-x: hidden;
  margin-left: -0.75rem;
  margin-right: -0.75rem;
  width: calc(100% + 1.5rem);
}
@media (min-width: 640px) {
  .cine-dashboard { margin-left: -1.5rem; margin-right: -1.5rem; width: calc(100% + 3rem); }
}
@media (min-width: 1024px) {
  .cine-dashboard { margin-left: -2rem; margin-right: -2rem; width: calc(100% + 4rem); }
}

/* ========== HERO ========== */
.cine-hero {
  position: relative;
  height: 100vh; min-height: 600px;
  display: flex; align-items: center; justify-content: center;
  overflow: hidden;
}
.cine-hero-bg {
  position: absolute; inset: -15% 0;
  background-size: cover; background-position: center;
  will-change: transform;
}
.cine-hero-vignette {
  position: absolute; inset: 0; z-index: 1; pointer-events: none;
  background:
    radial-gradient(ellipse 80% 60% at 50% 50%, rgba(0,0,0,0.65) 0%, rgba(0,0,0,0.3) 50%, transparent 100%),
    linear-gradient(to top, rgba(0,0,0,0.7) 0%, transparent 40%),
    linear-gradient(to bottom, rgba(0,0,0,0.4) 0%, transparent 30%);
}

/* aurora */
.cine-aurora { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 1; mix-blend-mode: screen; }
.cine-aurora-beam { position: absolute; width: 45%; height: 130%; border-radius: 50%; filter: blur(80px); opacity: 0.55; }
.cine-aurora-1 { background: radial-gradient(circle, #60a5fa 0%, transparent 70%); top: -30%; left: -5%; animation: cine-aurora-drift-1 8s ease-in-out infinite alternate; }
.cine-aurora-2 { background: radial-gradient(circle, #a78bfa 0%, transparent 70%); top: -20%; right: -10%; animation: cine-aurora-drift-2 10s ease-in-out infinite alternate; }
.cine-aurora-3 { background: radial-gradient(circle, #22d3ee 0%, transparent 70%); bottom: -40%; left: 30%; animation: cine-aurora-drift-3 12s ease-in-out infinite alternate; }

/* particles */
.cine-particles { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 1; }
.cine-particle {
  position: absolute; left: var(--px); top: var(--py);
  width: var(--size); height: var(--size);
  border-radius: 50%; background: #fff; opacity: var(--alpha);
  animation: cine-particle-float var(--dur) ease-in-out var(--delay) infinite alternate;
}

/* hero content */
.cine-hero-content {
  position: relative; z-index: 3;
  text-align: center;
  padding: 2rem 1.5rem;
  max-width: 960px; width: 100%;
  will-change: transform, opacity;
  display: flex; flex-direction: column; align-items: center;
}
.cine-hero-pill {
  display: inline-flex; align-items: center; gap: 8px;
  background: rgba(255,255,255,0.12);
  border: 1px solid rgba(255,255,255,0.2);
  border-radius: 999px; padding: 7px 22px;
  font-size: 11px; font-weight: 800; letter-spacing: 0.12em;
  text-transform: uppercase; color: #fff;
  margin-bottom: 1.5rem;
  animation: cine-fade-down 0.8s 0.2s ease both;
  box-shadow: 0 4px 30px rgba(14,165,233,0.25);
}
.cine-hero-title {
  font-family: var(--font-display, 'Google Sans', system-ui);
  font-size: clamp(3rem, 7.5vw, 5.5rem);
  font-weight: 900; line-height: 1.02;
  color: #fff; letter-spacing: -0.03em;
  animation: cine-fade-up 0.9s 0.4s ease both;
  text-shadow: 0 4px 60px rgba(0,0,0,0.3);
}
.cine-hero-title-sub {
  font-size: clamp(1.6rem, 4vw, 3rem);
  font-weight: 800;
  background: linear-gradient(90deg, #fef08a 0%, #fbbf24 30%, #f0abfc 60%, #c4b5fd 100%);
  -webkit-background-clip: text; background-clip: text;
  -webkit-text-fill-color: transparent; color: transparent;
  animation: cine-gradient-shift 6s ease infinite;
  background-size: 200% 100%;
}
.cine-hero-desc {
  margin-top: 1.5rem;
  font-size: clamp(14px, 1.6vw, 17px);
  line-height: 1.8; color: rgba(255,255,255,0.88);
  font-weight: 500; max-width: 680px; margin-inline: auto;
  animation: cine-fade-up 0.9s 0.6s ease both;
}

/* hero stat cards row */
.cine-hero-stats {
  display: flex; justify-content: center; gap: 12px;
  margin-top: 2.5rem; flex-wrap: wrap;
  animation: cine-fade-up 0.9s 0.8s ease both;
}
.cine-hero-stat-card {
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  background: rgba(255,255,255,0.08);
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 16px; padding: 14px 20px; min-width: 110px;
  transition: transform 0.3s ease, background 0.3s ease;
}
.cine-hero-stat-card:hover {
  transform: translateY(-4px) scale(1.05);
  background: rgba(255,255,255,0.18);
}
.cine-hero-stat-val {
  font-family: var(--font-display, 'Google Sans', system-ui);
  font-size: 1.3rem; font-weight: 900; color: #fff;
}
.cine-hero-stat-lbl {
  font-size: 10px; font-weight: 700; letter-spacing: 0.08em;
  text-transform: uppercase; color: rgba(255,255,255,0.6);
}

/* hero ship */
.cine-hero-ship {
  position: absolute;
  bottom: clamp(50px, 10vh, 100px);
  left: 0; right: 0;
  display: flex; justify-content: center;
  z-index: 2; pointer-events: none;
  animation: cine-sail 28s ease-in-out infinite alternate;
  will-change: transform;
}
.cine-hero-ship-svg {
  width: clamp(130px, 18vw, 220px);
  color: rgba(255,255,255,0.5);
  filter: drop-shadow(0 4px 16px rgba(0,0,0,0.3));
  animation: cine-bob 5s ease-in-out infinite;
}
.cine-beacon { animation: cine-beacon-flash 2s ease-in-out infinite; fill: #fbbf24; }

/* hero ocean + waves */
.cine-hero-ocean { position: absolute; bottom: 0; left: 0; right: 0; height: clamp(100px, 18vh, 170px); overflow: hidden; pointer-events: none; z-index: 2; }
.cine-wave { position: absolute; left: 0; bottom: 0; width: 200%; display: flex; animation: cine-wave-roll var(--wave-speed) linear infinite; }
.cine-wave svg { width: 50%; height: var(--wave-h); display: block; }

/* scroll hint */
.cine-scroll-hint {
  position: absolute; bottom: 24px; left: 50%; transform: translateX(-50%);
  z-index: 4; display: flex; flex-direction: column; align-items: center; gap: 6px;
  color: #fff; opacity: 0.9;
  font-size: 11px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase;
  animation: cine-fade-up 0.8s 1.1s ease both;
  text-shadow: 0 1px 8px rgba(0,0,0,0.3);
}
.cine-spin-slow { animation: cine-spin 12s linear infinite; }

/* ========== PROGRESS RAIL ========== */
.cine-rail {
  position: fixed; right: clamp(14px, 2vw, 30px);
  top: 50%; transform: translateY(-50%);
  z-index: 30;
  display: none; flex-direction: column; align-items: center;
  background: rgba(0,0,0,0.4);
  border-radius: 999px; padding: 10px 6px;
  border: 1px solid rgba(255,255,255,0.08);
}
@media (min-width: 1024px) { .cine-rail { display: flex; } }
.cine-rail-node { display: flex; flex-direction: column; align-items: center; }
.cine-rail-dot {
  width: 30px; height: 30px; border-radius: 50%;
  background: rgba(255,255,255,0.08);
  display: flex; align-items: center; justify-content: center;
  color: rgba(255,255,255,0.3);
  transition: all 0.4s cubic-bezier(.4,0,.2,1);
}
.cine-rail-active-dot { color: #fff; transform: scale(1.15); }
.cine-rail-line { width: 2px; height: 28px; background: rgba(255,255,255,0.06); position: relative; overflow: hidden; }
.cine-rail-fill { position: absolute; inset: 0; transform: scaleY(0); transform-origin: top; transition: transform 0.6s cubic-bezier(.4,0,.2,1); }

/* ========== CHAPTERS — FULL WIDTH ========== */
.cine-chapters { display: flex; flex-direction: column; }

.cine-chapter {
  position: relative;
  min-height: 100vh;
  display: flex; align-items: center; justify-content: center;
  padding: clamp(2rem, 4vh, 3rem) 0;
  overflow: hidden; color: #fff;
}

.cine-ch-bg {
  position: absolute; inset: -20% 0; z-index: 0;
  will-change: transform;
  background-size: cover; background-position: center;
}
.cine-ch-grain {
  position: absolute; inset: 0; z-index: 1; pointer-events: none;
  background-image: radial-gradient(circle at center, rgba(255,255,255,0.015) 1px, transparent 1px);
  background-size: 3px 3px; opacity: 0.6;
}

/* cursor-following glow */
.cine-cursor-glow {
  position: absolute; width: 600px; height: 600px;
  border-radius: 50%; pointer-events: none; z-index: 1;
  transform: translate(-50%, -50%);
  opacity: 0.6;
}

/* light streaks */
.cine-light-streaks { position: absolute; inset: 0; z-index: 1; pointer-events: none; overflow: hidden; }
.cine-streak { position: absolute; height: 1px; width: 60%; transform: rotate(-25deg); }
.cine-streak-1 { top: 20%; left: -10%; animation: cine-streak-move 10s ease-in-out infinite alternate; }
.cine-streak-2 { bottom: 25%; right: -10%; animation: cine-streak-move 14s ease-in-out infinite alternate-reverse; }
.cine-streak-3 { top: 60%; left: 20%; animation: cine-streak-move 18s ease-in-out infinite alternate; }

/* ticker */
.cine-ticker {
  position: absolute; bottom: 0; left: 0; right: 0;
  overflow: hidden; z-index: 2;
  font-size: 11px; font-weight: 900; letter-spacing: 0.15em; text-transform: uppercase;
  opacity: 0.4;
}
.cine-ticker-track { display: flex; white-space: nowrap; animation: cine-ticker-scroll 20s linear infinite; }
.cine-ticker-track span { flex-shrink: 0; padding: 8px 0; }

/* ── CHAPTER LAYOUT — FULL WIDTH EDGE-TO-EDGE ── */
.cine-chapter-inner {
  width: 100%;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0;
  align-items: center;
  position: relative; z-index: 3;
}
.cine-chapter-reverse { direction: rtl; }
.cine-chapter-reverse > * { direction: ltr; }

@media (max-width: 768px) {
  .cine-chapter-inner,
  .cine-chapter-reverse {
    grid-template-columns: 1fr;
    direction: ltr; text-align: center;
  }
}

/* text side */
.cine-chapter-text {
  padding: clamp(2rem, 4vw, 4rem) clamp(2rem, 5vw, 6rem);
}

/* text card */
.cine-glass-card {
  position: relative;
  overflow: hidden;
}

/* badge */
.cine-badge { display: flex; align-items: center; gap: 12px; margin-bottom: 1.5rem; flex-wrap: wrap; }
@media (max-width: 768px) { .cine-badge { justify-content: center; } }
.cine-badge-pill {
  display: inline-block;
  padding: 8px 24px; border-radius: 999px;
  font-size: 11px; font-weight: 900; letter-spacing: 0.1em;
  text-transform: uppercase; color: #fff;
  animation: cine-pulse-glow 3s ease-in-out infinite;
}

/* headline */
.cine-headline {
  font-family: var(--font-display, 'Google Sans', system-ui);
  font-size: clamp(2.2rem, 4.5vw, 3.8rem);
  font-weight: 900; line-height: 1.08;
  color: #fff; letter-spacing: -0.025em;
  overflow: hidden;
  text-shadow: 0 2px 8px rgba(0,0,0,0.5), 0 4px 30px rgba(0,0,0,0.3);
}
.cine-headline span { display: block; }

/* tagline */
.cine-tagline {
  margin-top: 1rem;
  font-size: clamp(14px, 1.4vw, 16px);
  line-height: 1.7; color: rgba(255,255,255,0.9);
  font-weight: 500; max-width: 520px;
  text-shadow: 0 1px 4px rgba(0,0,0,0.4);
}
@media (max-width: 768px) { .cine-tagline { max-width: 100%; margin-inline: auto; } }

/* animated divider */
.cine-divider { position: relative; margin: 1.5rem 0; height: 2px; }
.cine-divider-line { position: absolute; inset: 0; transform-origin: left; }
.cine-divider-dot {
  position: absolute; top: -3px; left: 50%;
  width: 8px; height: 8px; border-radius: 50%;
  transform: translateX(-50%);
  animation: cine-pulse-scale 2s ease-in-out infinite;
}

/* feature cards grid */
.cine-features-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 1.5rem;
}
@media (max-width: 480px) { .cine-features-grid { grid-template-columns: 1fr; } }

.cine-feature {
  display: flex; align-items: flex-start; gap: 10px;
  padding: 12px;
  background: rgba(255,255,255,0.05);
  border: 1px solid;
  border-radius: 12px;
  transition: all 0.3s ease;
  cursor: default;
}
.cine-feature:hover {
  background: rgba(255,255,255,0.1);
  transform: translateY(-2px);
  box-shadow: 0 8px 25px rgba(0,0,0,0.2);
}
.cine-feature-icon {
  flex-shrink: 0;
  width: 32px; height: 32px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 8px;
}
.cine-feature-label {
  font-size: 12px; font-weight: 800; color: #fff;
  letter-spacing: 0.02em;
}
.cine-feature-desc {
  font-size: 11px; color: rgba(255,255,255,0.6);
  line-height: 1.4; margin-top: 2px;
}

/* CTA */
.cine-cta {
  margin-top: 0.5rem;
  display: inline-flex; align-items: center; gap: 8px;
  padding: 14px 32px; border-radius: 999px;
  background: rgba(255,255,255,0.1);
  color: #fff; border: 1px solid rgba(255,255,255,0.2);
  font-size: 11px; font-weight: 800; letter-spacing: 0.1em;
  text-transform: uppercase; cursor: pointer;
  transition: all 0.35s cubic-bezier(.4,0,.2,1);
  box-shadow: 0 4px 28px rgba(0,0,0,0.2);
  position: relative; overflow: hidden;
}
.cine-cta::before {
  content: '';
  position: absolute; inset: 0;
  background: linear-gradient(90deg, transparent, var(--cta-accent, rgba(255,255,255,0.2)), transparent);
  transform: translateX(-100%);
  transition: transform 0.6s ease;
}
.cine-cta:hover::before { transform: translateX(100%); }
.cine-cta:hover {
  background: rgba(255,255,255,0.25);
  transform: translateY(-3px) scale(1.04);
  box-shadow: 0 8px 40px rgba(0,0,0,0.3);
}
.cine-cta-arrow { transition: transform 0.3s ease; }
.cine-cta:hover .cine-cta-arrow { transform: translateX(4px); }

/* ── VISUAL SIDE ── */
.cine-chapter-visual {
  display: flex; align-items: center; justify-content: center;
  position: relative;
  min-height: 400px;
  padding: 2rem;
}
.cine-stat-wrap {
  position: absolute;
  display: flex; align-items: center; justify-content: center;
}
.cine-stat-ring {
  width: clamp(190px, 22vw, 280px);
  height: clamp(190px, 22vw, 280px);
  border-radius: 50%; border: 2.5px solid;
  display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 4px;
  background: rgba(0,0,0,0.35);
  position: relative; overflow: hidden;
}
.cine-stat-pulse { position: absolute; inset: -25%; border-radius: 50%; animation: cine-pulse-ring 3.5s ease-in-out infinite; }
.cine-stat-icon { width: 30px; height: 30px; opacity: 0.9; position: relative; z-index: 1; filter: drop-shadow(0 0 8px currentColor); }
.cine-stat-value {
  font-family: var(--font-display, 'Google Sans', system-ui);
  font-size: clamp(2rem, 4.5vw, 3.2rem);
  font-weight: 900; line-height: 1;
  letter-spacing: -0.02em; color: #fff;
  position: relative; z-index: 1;
  text-shadow: 0 2px 16px rgba(0,0,0,0.35);
}
.cine-stat-label {
  font-size: 10px; font-weight: 800; letter-spacing: 0.1em;
  text-transform: uppercase; color: rgba(255,255,255,0.7);
  text-align: center; max-width: 140px;
  position: relative; z-index: 1;
}

/* secondary stat */
.cine-secondary-stat {
  position: absolute;
  bottom: clamp(20px, 5vh, 60px);
  right: clamp(20px, 4vw, 80px);
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  background: rgba(0,0,0,0.35);
  border: 1px solid;
  border-radius: 16px; padding: 14px 22px;
  animation: cine-float-gentle 4s ease-in-out infinite;
}
.cine-sec-value {
  font-family: var(--font-display, 'Google Sans', system-ui);
  font-size: 1.4rem; font-weight: 900;
}
.cine-sec-label {
  font-size: 9px; font-weight: 700; letter-spacing: 0.08em;
  text-transform: uppercase; color: rgba(255,255,255,0.6);
}

/* orbiting ring */
.cine-orbit { position: relative; animation: cine-spin 22s linear infinite; }
.cine-orbit-svg { width: 100%; height: 100%; }
.cine-orbit-dot {
  position: absolute; top: 0; left: 50%;
  width: 9px; height: 9px; border-radius: 50%;
  transform: translate(-50%, -50%);
}
.cine-orbit-dot-2 { top: auto; bottom: 0; left: 50%; transform: translate(-50%, 50%); width: 6px; height: 6px; opacity: 0.6; }
.cine-orbit-dot-3 { top: 50%; left: 0; transform: translate(-50%, -50%); width: 5px; height: 5px; opacity: 0.4; }

/* floating shapes */
.cine-float-shape { position: absolute; z-index: 1; border-radius: 50%; pointer-events: none; will-change: transform; }
.cine-fs-1 { width: 100px; height: 100px; border: 2px solid; opacity: 0.3; top: 12%; right: 10%; animation: cine-shape-drift-1 8s ease-in-out infinite alternate; }
.cine-fs-2 { width: 160px; height: 160px; opacity: 0.4; bottom: 8%; left: 4%; animation: cine-shape-drift-2 10s ease-in-out infinite alternate; }
.cine-fs-3 { width: 60px; height: 60px; border: 1.5px solid; opacity: 0.25; top: 55%; right: 22%; animation: cine-shape-drift-3 7s ease-in-out infinite alternate; }
.cine-fs-4 { width: 200px; height: 200px; opacity: 0.15; top: 30%; left: 50%; transform: translateX(-50%); animation: cine-shape-drift-4 12s ease-in-out infinite alternate; }
.cine-fs-5 { width: 80px; height: 80px; border: 1.5px solid; opacity: 0.2; bottom: 20%; right: 35%; animation: cine-shape-drift-1 9s ease-in-out 2s infinite alternate; }

/* ========== CLOSING ========== */
.cine-closing {
  position: relative;
  min-height: 70vh;
  display: flex; align-items: center; justify-content: center;
  overflow: hidden;
  background-size: cover; background-position: center;
}
.cine-closing-content {
  position: relative; z-index: 2;
  text-align: center;
  padding: 4rem 1.5rem 7rem;
}
.cine-closing-text {
  font-family: var(--font-display, 'Google Sans', system-ui);
  font-size: clamp(1.4rem, 3.5vw, 2.5rem);
  font-weight: 800; color: #fff;
  letter-spacing: -0.01em;
  text-shadow: 0 2px 24px rgba(0,0,0,0.3);
}
.cine-closing-sub {
  margin-top: 0.75rem;
  font-size: clamp(12px, 1.4vw, 15px);
  font-weight: 600; letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(255,255,255,0.65);
}
.cine-closing-stats {
  display: flex; flex-wrap: wrap; justify-content: center; gap: 10px;
  margin-top: 2rem;
}
.cine-closing-pill {
  display: inline-block;
  padding: 8px 18px; border-radius: 999px;
  background: rgba(255,255,255,0.1);
  border: 1px solid rgba(255,255,255,0.15);
  font-size: 12px; font-weight: 700; color: rgba(255,255,255,0.85);
  letter-spacing: 0.03em;
}
.cine-closing-ocean { position: absolute; bottom: 0; left: 0; right: 0; height: 120px; overflow: hidden; pointer-events: none; }

/* ========== UTILITY ========== */
.cine-pulse { animation: cine-pulse-scale 2.5s ease-in-out infinite; }

/* ========== KEYFRAMES ========== */
@keyframes cine-fade-up {
  from { opacity: 0; transform: translateY(30px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes cine-fade-down {
  from { opacity: 0; transform: translateY(-16px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes cine-wave-roll {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}
@keyframes cine-sail {
  from { transform: translateX(-18vw); }
  to { transform: translateX(18vw); }
}
@keyframes cine-bob {
  0%, 100% { transform: translateY(0) rotate(-0.7deg); }
  50% { transform: translateY(-8px) rotate(0.7deg); }
}
@keyframes cine-beacon-flash {
  0%, 100% { opacity: 0.3; }
  50% { opacity: 1; }
}
@keyframes cine-spin {
  to { transform: rotate(360deg); }
}
@keyframes cine-pulse-scale {
  0%, 100% { transform: scale(1); opacity: 0.8; }
  50% { transform: scale(1.15); opacity: 1; }
}
@keyframes cine-pulse-ring {
  0%, 100% { transform: scale(0.8); opacity: 0.3; }
  50% { transform: scale(1.15); opacity: 0.6; }
}
@keyframes cine-pulse-glow {
  0%, 100% { filter: brightness(1); }
  50% { filter: brightness(1.4); }
}
@keyframes cine-gradient-shift {
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}
@keyframes cine-border-glow {
  0%, 100% { opacity: 0.3; }
  50% { opacity: 1; }
}
@keyframes cine-float-gentle {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-8px); }
}
@keyframes cine-ticker-scroll {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}

/* aurora drifts */
@keyframes cine-aurora-drift-1 { from { transform: translate(0, 0) scale(1); } to { transform: translate(80px, 40px) scale(1.2); } }
@keyframes cine-aurora-drift-2 { from { transform: translate(0, 0) scale(1.1); } to { transform: translate(-60px, 50px) scale(0.9); } }
@keyframes cine-aurora-drift-3 { from { transform: translate(0, 0) scale(0.9); } to { transform: translate(50px, -40px) scale(1.15); } }

/* particles */
@keyframes cine-particle-float {
  from { transform: translate(0, 0) scale(1); opacity: var(--alpha); }
  to { transform: translate(var(--drift), calc(var(--drift) * -0.7)) scale(0.6); opacity: 0.1; }
}

/* shapes */
@keyframes cine-shape-drift-1 { from { transform: translate(0, 0) rotate(0deg); } to { transform: translate(-30px, 25px) rotate(90deg); } }
@keyframes cine-shape-drift-2 { from { transform: translate(0, 0) rotate(0deg) scale(1); } to { transform: translate(40px, -20px) rotate(-60deg) scale(1.15); } }
@keyframes cine-shape-drift-3 { from { transform: translate(0, 0) rotate(0deg); } to { transform: translate(-25px, -30px) rotate(120deg); } }
@keyframes cine-shape-drift-4 { from { transform: translateX(-50%) scale(1); opacity: 0.15; } to { transform: translateX(-50%) scale(1.3); opacity: 0.08; } }

/* streaks */
@keyframes cine-streak-move { from { transform: rotate(-25deg) translateX(-20%); opacity: 0.3; } to { transform: rotate(-25deg) translateX(20%); opacity: 0.8; } }

/* ========== REDUCED MOTION ========== */
@media (prefers-reduced-motion: reduce) {
  .cine-dashboard *, .cine-dashboard *::before, .cine-dashboard *::after {
    animation-duration: 0.001ms !important;
    transition-duration: 0.001ms !important;
  }
}
`;
