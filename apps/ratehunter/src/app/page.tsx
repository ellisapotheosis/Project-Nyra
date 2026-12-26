"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Mail,
  MessageSquare,
  Phone,
  Shield,
  Sparkles,
  TrendingUp,
  ChevronRight,
  DollarSign,
  Clock,
  Users,
} from "lucide-react";

import { BlurFade } from "@/components/ui/blur-fade";
import { MovingBorder } from "@/components/ui/moving-border";
import { ScrollProgress } from "@/components/ui/scroll-progress";
import { TextGenerateEffect } from "@/components/ui/text-generate-effect";
import { TypingAnimation } from "@/components/ui/typing-animation";
import { OrbitingCircles } from "@/components/ui/orbiting-circles";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { HolographicShowcase } from "@/components/HolographicShowcase";

// ============================================================================
// CONTENT DATA
// ============================================================================

const contact = {
  name: "Ellis Andersen",
  roles: ["Branch Manager", "Mortgage Broker", "Real Estate Agent"],
  company: "West Capital Lending",
  phone: "+1 (949) 449-9570",
  phoneHref: "tel:+19494499570",
  smsHref: "sms:+19494499570",
  email: "Ellisandersen@ratehunter.net",
  emailHref: "mailto:Ellisandersen@ratehunter.net",
  fax: "+1 (949) 892-1736",
  address: "24 Executive Park, Suite 250, Irvine, CA 92614",
};

// ============================================================================
// CUSTOM EFFECT COMPONENTS (since shadcn URLs failed)
// ============================================================================

/** Aurora Background with animated colored blobs */
function AuroraBackground() {
  return (
    <div className="absolute inset-0 overflow-hidden opacity-60">
      {/* Purple blob */}
      <div
        className="absolute -top-1/2 -left-1/2 w-full h-full rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle at 20% 50%, rgba(102, 0, 255, 0.4) 0%, transparent 50%)",
          animation: "aurora-shift 8s ease-in-out infinite",
        }}
      />
      {/* Cyan blob */}
      <div
        className="absolute -top-1/2 -right-1/2 w-full h-full rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle at 80% 30%, rgba(1, 255, 255, 0.3) 0%, transparent 50%)",
          animation: "aurora-shift 10s ease-in-out infinite reverse",
        }}
      />
      {/* Gold/amber blob */}
      <div
        className="absolute top-1/4 left-1/3 w-2/3 h-2/3 rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(201, 168, 76, 0.25) 0%, transparent 60%)",
          animation: "aurora-pulse 6s ease-in-out infinite",
        }}
      />
      <style>{`
        @keyframes aurora-shift {
          0%, 100% { transform: translate(0, 0); }
          50% { transform: translate(30px, -30px); }
        }
        @keyframes aurora-pulse {
          0%, 100% { opacity: 0.25; }
          50% { opacity: 0.4; }
        }
      `}</style>
    </div>
  );
}

/** Tracing beam that follows scroll */
function TracingBeam() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(docHeight > 0 ? scrollTop / docHeight : 0);
    };

    window.addEventListener("scroll", handleScroll);
    setHeight(container.offsetHeight);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <div
      ref={containerRef}
      className="fixed left-8 top-0 h-full w-1 pointer-events-none"
    >
      <svg
        className="absolute inset-0 w-full h-full"
        style={{ filter: "drop-shadow(0 0 8px rgba(201, 168, 76, 0.6))" }}
      >
        <line
          x1="0.5"
          y1="0"
          x2="0.5"
          y2={`${height * scrollProgress}px`}
          stroke="rgba(201, 168, 76, 0.8)"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}

/** FlickeringGrid with tiny cells */
function FlickeringGrid() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const drawingCanvas = canvas;

    const ctx = drawingCanvas.getContext("2d");
    if (!ctx) return;
    const drawingContext = ctx;

    drawingCanvas.width = window.innerWidth;
    drawingCanvas.height = window.innerHeight;

    const cellSize = 5;
    const cols = Math.ceil(drawingCanvas.width / cellSize);
    const rows = Math.ceil(drawingCanvas.height / cellSize);
    const grid: number[][] = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => Math.random() * 0.8)
    );

    let frameCount = 0;

    function draw() {
      drawingContext.fillStyle = "rgba(15, 31, 61, 1)"; // Navy bg
      drawingContext.fillRect(0, 0, drawingCanvas.width, drawingCanvas.height);

      frameCount++;

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (Math.random() > 0.95) {
            grid[y][x] = Math.random() * 0.8;
          } else {
            grid[y][x] *= 0.95;
          }

          const alpha = grid[y][x];
          if (alpha > 0.05) {
            drawingContext.fillStyle = `rgba(201, 168, 76, ${alpha * 0.6})`;
            drawingContext.fillRect(
              x * cellSize,
              y * cellSize,
              cellSize - 1,
              cellSize - 1
            );
          }
        }
      }

      requestAnimationFrame(draw);
    }

    draw();

    const handleResize = () => {
      drawingCanvas.width = window.innerWidth;
      drawingCanvas.height = window.innerHeight;
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none"
      style={{ zIndex: 0 }}
    />
  );
}

/** LightRays — overlapping gold streaks for premium depth */
function LightRays() {
  return (
    <div className="absolute inset-0 overflow-hidden opacity-40">
      {/* Diagonal ray 1 — top-left to center */}
      <div
        className="absolute -inset-full"
        style={{
          background:
            "linear-gradient(135deg, rgba(201, 168, 76, 0.3) 0%, transparent 30%, transparent 70%, rgba(201, 168, 76, 0.15) 100%)",
          transform: "rotate(-45deg)",
          animation: "light-ray-1 8s ease-in-out infinite",
        }}
      />
      {/* Diagonal ray 2 — top-right to center */}
      <div
        className="absolute -inset-full"
        style={{
          background:
            "linear-gradient(45deg, transparent 20%, rgba(201, 168, 76, 0.25) 40%, transparent 60%)",
          transform: "rotate(45deg)",
          animation: "light-ray-2 10s ease-in-out infinite reverse",
        }}
      />
      {/* Vertical ray — center glow */}
      <div
        className="absolute left-1/2 -translate-x-1/2 top-0 w-96 h-full"
        style={{
          background:
            "linear-gradient(180deg, rgba(201, 168, 76, 0.2) 0%, transparent 40%, transparent 60%, rgba(201, 168, 76, 0.1) 100%)",
          filter: "blur(40px)",
          animation: "light-ray-pulse 6s ease-in-out infinite",
        }}
      />
      <style>{`
        @keyframes light-ray-1 {
          0%, 100% { transform: translateX(-10%) rotateZ(-45deg); }
          50% { transform: translateX(10%) rotateZ(-45deg); }
        }
        @keyframes light-ray-2 {
          0%, 100% { transform: translateX(10%) rotateZ(45deg); }
          50% { transform: translateX(-10%) rotateZ(45deg); }
        }
        @keyframes light-ray-pulse {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 0.6; }
        }
      `}</style>
    </div>
  );
}

/** FloatingDock — fixed action links (Loan Programs, Discuss Your Loan, Contact Ellis) */
function FloatingDock() {
  const actions = [
    {
      label: "Loan Programs",
      icon: TrendingUp,
      href: "#services",
      description: "Compare loan programs",
    },
    {
      label: "Discuss Your Loan",
      icon: CheckCircle2,
      href: "#quote",
      description: "Discuss your loan options",
    },
    {
      label: "Contact Ellis",
      icon: CalendarDays,
      href: "#quote",
      description: "Contact Ellis about a loan",
    },
  ];

  return (
    <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 flex gap-3">
      {actions.map((action, i) => (
        <Link
          key={i}
          href={action.href}
          target={action.href.startsWith("http") ? "_blank" : undefined}
          rel={
            action.href.startsWith("http") ? "noopener noreferrer" : undefined
          }
          className="group"
          title={action.description}
          aria-label={action.label}
        >
          <div className="relative">
            {/* Animated glow background */}
            <div className="absolute inset-0 bg-[#c9a84c]/20 rounded-full blur-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            {/* Button */}
            <span className="relative flex items-center justify-center w-12 h-12 rounded-full border border-[#c9a84c]/40 bg-[#c9a84c]/10 hover:bg-[#c9a84c]/20 text-[#c9a84c] hover:text-[#f0d080] transition-all duration-300 backdrop-blur-sm">
              <action.icon className="w-5 h-5" aria-hidden="true" />
            </span>
            {/* Tooltip label */}
            <div className="absolute -top-10 left-1/2 -translate-x-1/2 px-2 py-1 bg-[#0a1628]/90 border border-[#c9a84c]/30 rounded text-xs whitespace-nowrap text-[#f5f0e8] opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-300">
              {action.label}
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}

const actionLinks = [
  {
    label: "Contact Ellis",
    href: "#quote",
    icon: CalendarDays,
    description: "Discuss your loan options",
  },
  {
    label: "Get Your Quote",
    href: "#quote",
    icon: ArrowRight,
    description: "Discuss your quote",
  },
  {
    label: "Fixed Rate HELOC",
    href: "#quote",
    icon: Building2,
    description: "Home equity line of credit",
  },
];

const conversationTopics = [
  { title: "Explore", description: "Start with your financing goal." },
  { title: "Compare", description: "Review available loan options and tradeoffs." },
  { title: "Plan", description: "Discuss the documents and next steps for your situation." },
];

// Placeholder icon for loan type
const HomeIcon = Building2;

const loanTypes = [
  {
    icon: HomeIcon,
    label: "Purchase",
    description: "Conventional, FHA, VA, Jumbo",
  },
  {
    icon: TrendingUp,
    label: "Refinance",
    description: "Rate-term, cash-out, HELOC",
  },
  {
    icon: Building2,
    label: "Residential",
    description: "Single family, multi-unit",
  },
  {
    icon: Shield,
    label: "Commercial",
    description: "Investment & business lending",
  },
  {
    icon: DollarSign,
    label: "Construction",
    description: "New builds & renovations",
  },
  { icon: Clock, label: "Timing", description: "Discuss your preferred closing timeline" },
];

const firstCallChecklist = [
  { title: "Your goal", description: "Purchase, refinance, or home equity." },
  { title: "Property location", description: "The state and county, if you know them." },
  { title: "Approximate amount", description: "A rough purchase price or current property value." },
  { title: "Your timing", description: "When you would like to move forward." },
];

// ============================================================================
// MAIN PAGE
// ============================================================================

export default function Home() {
  return (
    <main className="relative min-h-screen bg-[#0a1628] text-[#f5f0e8] overflow-x-hidden">
      {/* Global effects layer */}
      <ScrollProgress className="top-0 h-1 bg-[#c9a84c]" />
      <FlickeringGrid />
      <TracingBeam />

      {/* Content container */}
      <div className="relative z-10">
        {/* ─────────────────────────────────────────────────────────── */}
        {/* NAVBAR */}
        {/* ─────────────────────────────────────────────────────────── */}
        <nav className="sticky top-0 z-40 border-b border-[rgba(201,168,76,0.2)] bg-[#0a1628]/80 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 md:px-6 lg:px-8">
            <div className="flex items-center gap-2">
              <span className="text-xl font-black tracking-[0.18em] text-[#f5f0e8]">
                RATE<span className="text-[#c9a84c]">HUNTER</span>
              </span>
            </div>
            <a
              href="https://3d.ratehunter.net"
              className="shrink-0 rounded text-xs font-semibold text-[#f5f0e8] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c9a84c]"
            >
              Spatial view
            </a>
            <div className="hidden items-center gap-8 text-xs font-semibold uppercase tracking-wider text-[#8899aa] md:flex">
              <Link
                href="/programs"
                className="hover:text-[#c9a84c] transition-colors"
              >
                Programs
              </Link>
              <Link
                href="/blog"
                className="hover:text-[#c9a84c] transition-colors"
              >
                Blog
              </Link>
              <a
                href="#quote"
                className="hover:text-[#c9a84c] transition-colors"
              >
                Quote
              </a>
              <a
                href="#services"
                className="hover:text-[#c9a84c] transition-colors"
              >
                Services
              </a>
              <a
                href="#contact"
                className="hover:text-[#c9a84c] transition-colors"
              >
                Contact
              </a>
            </div>
            <Link
              href="#quote"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8 border-[#c9a84c]/30 bg-[#c9a84c]/5 px-4 text-[#c9a84c] hover:bg-[#c9a84c]/10 hover:text-[#f0d080]"
              )}
            >
              Consult
            </Link>
          </div>
        </nav>

        {/* ─────────────────────────────────────────────────────────── */}
        {/* HERO */}
        {/* ─────────────────────────────────────────────────────────── */}
        <section className="relative min-h-screen flex items-center justify-center overflow-hidden pt-20">
          <AuroraBackground />
          <LightRays />

          <div className="relative z-20 mx-auto max-w-4xl px-4 text-center md:px-6 lg:px-8">
            <h1 className="text-4xl sm:text-5xl md:text-7xl font-bold tracking-tight mb-6 font-[family-name:var(--font-display)]">
              HUNT FOR THE RIGHT LOAN
            </h1>

            <BlurFade delay={0.4}>
              <div className="text-lg md:text-2xl text-[#c9a84c] mb-8 font-mono tracking-wide">
                <TypingAnimation
                  words={["Purchase", "Refinance", "HELOC", "Jumbo"]}
                  typingSpeed={60}
                  pauseDuration={1500}
                />
              </div>
            </BlurFade>

            <p className="mb-12 text-lg md:text-xl text-[#f5f0e8]">
              Explore mortgage options with your goals in mind.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center mb-12">
                <a
                  href="#quote"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#c9a84c] px-6 py-3 font-semibold text-[#0a1628] hover:bg-[#f0d080] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c9a84c]"
                >
                  Discuss Your Loan <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href="#services"
                  className={cn(buttonVariants({ variant: "outline" }), "border-[#c9a84c]/30 hover:bg-[#c9a84c]/5")}
                >
                  Learn More
                </a>
            </div>

            {/* Quick action badges */}
            <BlurFade delay={1}>
              <div className="flex flex-wrap gap-2 justify-center">
                {actionLinks.slice(0, 3).map((link) => (
                  <Badge
                    key={link.label}
                    asChild
                    variant="outline"
                    className="border-[#c9a84c]/20 text-[#c9a84c]"
                  >
                    <a href={link.href}>
                      <link.icon className="w-3 h-3 mr-1" aria-hidden="true" />
                      {link.label}
                    </a>
                  </Badge>
                ))}
              </div>
            </BlurFade>
          </div>

          {/* Scroll indicator */}
          <BlurFade
            delay={1.2}
            className="absolute bottom-24 left-1/2 -translate-x-1/2"
          >
            <div className="text-center text-xs text-[#8899aa]">
              <div>Scroll to explore</div>
              <div className="text-[#c9a84c] mt-2">↓</div>
            </div>
          </BlurFade>

          {/* Floating Dock */}
          <FloatingDock />
        </section>

        {/* ─────────────────────────────────────────────────────────── */}
        {/* CONVERSATION STRIP */}
        {/* ─────────────────────────────────────────────────────────── */}
        <section className="relative py-20 border-t border-b border-[#c9a84c]/10">
          <div className="mx-auto max-w-6xl px-4 grid md:grid-cols-3 gap-8 md:px-6 lg:px-8">
            {conversationTopics.map((topic, i) => (
              <BlurFade key={i} delay={0.2 + i * 0.2}>
                <MovingBorder
                  duration={3000}
                  borderRadius="0.75rem"
                  className="rounded-lg bg-[#0f1f3d]/40 p-6"
                >
                  <div className="text-center">
                    <h2 className="text-2xl font-bold text-[#c9a84c] mb-2">{topic.title}</h2>
                    <p className="text-sm text-[#8899aa]">{topic.description}</p>
                  </div>
                </MovingBorder>
              </BlurFade>
            ))}
          </div>
        </section>

        {/* ─────────────────────────────────────────────────────────── */}
        {/* SERVICES (id="services") */}
        {/* ─────────────────────────────────────────────────────────── */}
        <section id="services" className="relative py-24">
          <div className="mx-auto max-w-6xl px-4 md:px-6 lg:px-8">
            <BlurFade delay={0.2}>
              <h2 className="text-4xl md:text-5xl font-bold mb-16 text-center">
                Mortgage Solutions
              </h2>
            </BlurFade>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {loanTypes.map((loan, i) => (
                <BlurFade key={i} delay={0.2 + i * 0.1}>
                  <Card className="bg-[#0f1f3d]/40 border-[#c9a84c]/10 hover:border-[#c9a84c]/30 transition-all hover:shadow-lg hover:shadow-[#c9a84c]/10">
                    <CardHeader>
                      <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-[#c9a84c]/10 rounded-lg">
                          <loan.icon className="w-5 h-5 text-[#c9a84c]" />
                        </div>
                        <CardTitle className="text-lg">{loan.label}</CardTitle>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-[#8899aa]">
                        {loan.description}
                      </p>
                    </CardContent>
                  </Card>
                </BlurFade>
              ))}
            </div>
          </div>
        </section>

        {/* ─────────────────────────────────────────────────────────── */}
        {/* HOW IT WORKS */}
        {/* ─────────────────────────────────────────────────────────── */}
        <section className="relative py-24 border-t border-[#c9a84c]/10">
          <div className="mx-auto max-w-6xl px-4 md:px-6 lg:px-8">
            <BlurFade delay={0.2}>
              <h2 className="text-4xl md:text-5xl font-bold mb-16 text-center">
                The RateHunter Process
              </h2>
            </BlurFade>

            <div className="grid md:grid-cols-5 gap-2 md:gap-4">
              {[
                {
                  step: 1,
                  label: "Info",
                  description: "Tell us your scenario",
                },
                { step: 2, label: "Hunt", description: "Explore available loan options" },
                { step: 3, label: "Compare", description: "Review rates, costs and terms" },
                { step: 4, label: "Lock", description: "Discuss a rate lock, if applicable" },
                {
                  step: 5,
                  label: "Close",
                  description: "Review closing requirements and timing",
                },
              ].map((item, i) => (
                <BlurFade key={i} delay={0.2 + i * 0.1}>
                  <div className="text-center">
                    <div className="relative">
                      <div className="w-12 h-12 rounded-full bg-[#c9a84c] text-[#0a1628] flex items-center justify-center font-bold mx-auto mb-3">
                        {item.step}
                      </div>
                      {i < 4 && (
                        <div className="absolute left-full top-1/2 -translate-y-1/2 w-full md:w-12 h-0.5 bg-[#c9a84c]/20" />
                      )}
                    </div>
                    <h3 className="font-semibold mb-1">{item.label}</h3>
                    <p className="text-xs text-[#8899aa]">{item.description}</p>
                  </div>
                </BlurFade>
              ))}
            </div>
          </div>
        </section>

        {/* ─────────────────────────────────────────────────────────── */}
        {/* FIRST CALL CHECKLIST */}
        {/* ─────────────────────────────────────────────────────────── */}
        <section id="first-call" aria-labelledby="first-call-heading" className="relative py-24 border-t border-[#c9a84c]/10">
          <div className="mx-auto max-w-6xl px-4 md:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center mb-10">
              <h2 id="first-call-heading" className="text-3xl md:text-5xl font-bold mb-4">
                What to have ready for a first call
              </h2>
              <p className="text-[#8899aa]">
                A few rough details can help guide the conversation. No application or documents are needed for an initial discussion.
              </p>
            </div>
            <ul className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {firstCallChecklist.map((item) => (
                <li key={item.title} className="rounded-xl border border-[#c9a84c]/20 bg-[#0f1f3d]/40 p-5">
                  <CheckCircle2 className="w-5 h-5 text-[#c9a84c] mb-3" aria-hidden="true" />
                  <h3 className="font-semibold mb-2">{item.title}</h3>
                  <p className="text-sm text-[#8899aa]">{item.description}</p>
                </li>
              ))}
            </ul>
            <div className="mt-8 text-center">
              <a href={contact.phoneHref} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#c9a84c] px-5 py-3 font-semibold text-[#0a1628] hover:bg-[#f0d080] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c9a84c]">
                <Phone className="h-4 w-4" aria-hidden="true" /> Call Ellis
              </a>
              <p className="mt-3 text-sm text-[#8899aa]">Loan availability, terms and timing vary by situation and lender requirements.</p>
            </div>
          </div>
        </section>

        {/* ─────────────────────────────────────────────────────────── */}
        {/* CONTACT HANDOFF (id="quote") */}
        {/* ─────────────────────────────────────────────────────────── */}
        <section
          id="quote"
          className="relative scroll-mt-20 py-24 border-t border-[#c9a84c]/10"
        >
          <div className="mx-auto max-w-2xl px-4 md:px-6 lg:px-8">
            <div className="text-center mb-12">
                <h2 className="text-4xl md:text-5xl font-bold mb-4">
                  Discuss Your Mortgage Options
                </h2>
                <p className="text-[#8899aa]">
                  Talk with Ellis about your purchase, refinance, or HELOC options.
                </p>
            </div>

              <MovingBorder
                duration={3000}
                borderRadius="1rem"
                className="rounded-2xl bg-[#0f1f3d]/60 p-8"
              >
                <div className="space-y-4 text-center">
                  <a
                    href={contact.phoneHref}
                    className="flex min-h-12 w-full flex-wrap items-center justify-center gap-2 rounded-lg bg-[#c9a84c] px-4 py-3 font-bold text-[#0a1628] hover:bg-[#f0d080] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c9a84c]"
                  >
                    <Phone className="h-5 w-5" aria-hidden="true" />
                    Call {contact.phone}
                  </a>
                  <a
                    href={contact.emailHref}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-[#c9a84c]/40 px-4 py-3 font-semibold text-[#f5f0e8] hover:bg-[#c9a84c]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c9a84c]"
                  >
                    <Mail className="h-5 w-5" aria-hidden="true" />
                    Email Ellis
                  </a>
                  <p className="text-sm text-[#8899aa]">
                    Calling is the preferred way to get in touch. Please do not send
                    loan documents, Social Security numbers, or other sensitive
                    information by ordinary email.
                  </p>
                </div>
              </MovingBorder>
          </div>
        </section>

        {/* ─────────────────────────────────────────────────────────── */}
        {/* HOLOGRAPHIC SHOWCASE */}
        {/* ─────────────────────────────────────────────────────────── */}
        <HolographicShowcase />

        {/* ─────────────────────────────────────────────────────────── */}
        {/* CONTACT & FOOTER (id="contact") */}
        {/* ─────────────────────────────────────────────────────────── */}
        <footer
          id="contact"
          className="relative py-24 border-t border-[#c9a84c]/10 bg-[#0f1f3d]/40"
        >
          <div className="mx-auto max-w-6xl px-4 md:px-6 lg:px-8">
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8 mb-12">
              {/* Brand */}
              <BlurFade delay={0.2}>
                <div>
                  <p className="mb-4 text-lg font-black tracking-[0.16em] text-[#f5f0e8]">
                    RATE<span className="text-[#c9a84c]">HUNTER</span>
                  </p>
                  <p className="text-xs text-[#8899aa]">
                    Explore mortgage options for purchase, refinance, and home equity.
                  </p>
                </div>
              </BlurFade>

              {/* Quick Links */}
              <BlurFade delay={0.3}>
                <div>
                  <h3 className="font-semibold mb-4">Quick Links</h3>
                  <ul className="space-y-2 text-sm">
                    <li>
                      <a
                        href="#quote"
                        className="text-[#8899aa] hover:text-[#c9a84c]"
                      >
                        Contact Ellis
                      </a>
                    </li>
                    <li>
                      <a
                        href="#quote"
                        className="text-[#8899aa] hover:text-[#c9a84c]"
                      >
                        Get Quote
                      </a>
                    </li>
                    <li>
                      <a
                        href="#services"
                        className="text-[#8899aa] hover:text-[#c9a84c]"
                      >
                        Loan Programs
                      </a>
                    </li>
                  </ul>
                </div>
              </BlurFade>

              {/* Contact Info */}
              <BlurFade delay={0.4}>
                <div>
                  <h3 className="font-semibold mb-4">Contact</h3>
                  <ul className="space-y-2 text-sm">
                    <li>
                      <a
                        href={contact.phoneHref}
                        className="text-[#8899aa] hover:text-[#c9a84c] flex items-center gap-2"
                      >
                        <Phone className="w-3 h-3" />
                        {contact.phone}
                      </a>
                    </li>
                    <li>
                      <a
                        href={contact.emailHref}
                        className="text-[#8899aa] hover:text-[#c9a84c] flex items-center gap-2"
                      >
                        <Mail className="w-3 h-3" />
                        {contact.email}
                      </a>
                    </li>
                  </ul>
                </div>
              </BlurFade>

              {/* Social */}
              <BlurFade delay={0.5}>
                <div>
                  <h3 className="font-semibold mb-4">Social</h3>
                  <ul className="space-y-2 text-sm">
                    <li>
                      <a
                        href="https://linkedin.com/in/ellisandersen"
                        className="text-[#8899aa] hover:text-[#c9a84c]"
                      >
                        LinkedIn
                      </a>
                    </li>
                    <li>
                      <a
                        href="https://instagram.com/ellisapotheosis"
                        className="text-[#8899aa] hover:text-[#c9a84c]"
                      >
                        Instagram
                      </a>
                    </li>
                  </ul>
                </div>
              </BlurFade>
            </div>

            <div className="border-t border-[#c9a84c]/10 pt-8 text-center text-xs text-[#8899aa]">
              <p>© 2024 RateHunter. All rights reserved.</p>
              <p className="mt-2">
                NMLS #{1912260} | West Capital Lending NMLS #{1566096}
              </p>
            </div>
          </div>
        </footer>
      </div>
    </main>
  );
}
