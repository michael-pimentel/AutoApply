import Link from "next/link";

export default function HomePage() {
    return (
        <div className="min-h-screen bg-black text-white">

            {/* Navigation */}
            <nav className="fixed top-0 inset-x-0 z-50 border-b border-[#111111] bg-black/80 backdrop-blur-xl">
                <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 bg-[#e4a820] rounded-md flex items-center justify-center">
                            <span className="text-black font-bold text-sm">A</span>
                        </div>
                        <span className="text-white font-semibold tracking-tight">AutoApply</span>
                    </div>
                    <div className="flex items-center gap-3">
                        <Link href="/auth/login" className="text-zinc-400 hover:text-white text-sm transition-colors px-3 py-1.5">
                            Sign in
                        </Link>
                        <Link href="/auth/signup" className="btn-primary text-sm px-4 py-2">
                            Get started
                        </Link>
                    </div>
                </div>
            </nav>

            {/* Hero */}
            <section className="pt-40 pb-32 px-6 relative overflow-hidden">
                <div className="hero-grid absolute inset-0 pointer-events-none" />
                <div className="absolute top-32 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-[#e4a820]/5 rounded-full blur-[120px] pointer-events-none" />

                <div className="relative max-w-4xl mx-auto text-center">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#e4a820]/20 bg-[#e4a820]/5 text-[#e4a820] text-xs font-medium mb-8 animate-fade-in">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#e4a820] inline-block" />
                        AI-powered job automation
                    </div>

                    <h1 className="text-5xl md:text-7xl font-bold tracking-tight leading-[1.05] mb-6 animate-slide-up">
                        Land your
                        <span className="text-[#e4a820]"> dream internship</span>
                        <br />on autopilot
                    </h1>

                    <p className="text-lg text-zinc-400 max-w-2xl mx-auto mb-10 leading-relaxed animate-slide-up">
                        AutoApply scrapes hundreds of SWE internship listings daily, tailors your resume with AI,
                        and tracks every application — all from one dashboard.
                    </p>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3 animate-slide-up">
                        <Link href="/auth/signup" className="btn-primary px-7 py-3 text-base font-semibold">
                            Start for free
                        </Link>
                        <Link href="#features" className="btn-secondary px-7 py-3 text-base">
                            See how it works
                        </Link>
                    </div>

                    <p className="mt-8 text-zinc-600 text-sm animate-fade-in">
                        Scrapes Greenhouse · Lever · Ashby · Simplify and more
                    </p>
                </div>
            </section>

            {/* Stats bar */}
            <section className="border-y border-[#1a1a1a] py-10">
                <div className="max-w-4xl mx-auto px-6 grid grid-cols-3 gap-8 text-center">
                    <StatItem number="1,000+" label="Jobs scraped daily" />
                    <StatItem number="30+" label="Top companies" />
                    <StatItem number="10x" label="Faster than manual" />
                </div>
            </section>

            {/* Features */}
            <section id="features" className="py-32 px-6">
                <div className="max-w-6xl mx-auto">
                    <div className="text-center mb-16">
                        <p className="text-[#e4a820] text-xs font-medium uppercase tracking-widest mb-3">Features</p>
                        <h2 className="text-3xl md:text-4xl font-bold tracking-tight">Everything you need to get hired</h2>
                    </div>
                    <div className="grid md:grid-cols-3 gap-4">
                        <FeatureCard index="01" title="Smart Job Scraping"
                            description="Pulls fresh listings from Greenhouse, Lever, Ashby, and Simplify every morning. No more manual searching." />
                        <FeatureCard index="02" title="AI Resume Tailoring"
                            description="Uses Groq's Llama 3.3 to rewrite your resume for each job's requirements. Higher fit scores, more interviews." />
                        <FeatureCard index="03" title="Autopilot Mode"
                            description="Set a fit score threshold and daily limit. AutoApply handles the rest while you stay in full control." />
                        <FeatureCard index="04" title="Keyboard-First Review"
                            description="Swipe through jobs with keyboard shortcuts. Review hundreds of listings in minutes, not hours." />
                        <FeatureCard index="05" title="Application Tracking"
                            description="One dashboard to see every application — draft, pending, submitted, or failed — with full history." />
                        <FeatureCard index="06" title="Privacy First"
                            description="Supports local Ollama models for fully offline AI. Your resume never has to leave your machine." />
                    </div>
                </div>
            </section>

            {/* CTA */}
            <section className="py-32 px-6">
                <div className="max-w-3xl mx-auto">
                    <div className="relative rounded-2xl border border-[#e4a820]/20 bg-[#0a0a0a] p-12 text-center overflow-hidden">
                        <div className="absolute inset-0 bg-[#e4a820]/3 rounded-2xl pointer-events-none" />
                        <div className="relative">
                            <h2 className="text-3xl md:text-4xl font-bold tracking-tight mb-4">
                                Ready to automate your job search?
                            </h2>
                            <p className="text-zinc-400 mb-8 max-w-lg mx-auto leading-relaxed">
                                Free to use. No credit card required. Start applying to top companies in minutes.
                            </p>
                            <Link href="/auth/signup" className="btn-primary px-8 py-3 text-base font-semibold">
                                Create your account
                            </Link>
                        </div>
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="border-t border-[#111111] py-10 px-6">
                <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                        <div className="w-6 h-6 bg-[#e4a820] rounded flex items-center justify-center">
                            <span className="text-black font-bold text-xs">A</span>
                        </div>
                        <span className="text-zinc-500 text-sm font-medium">AutoApply</span>
                    </div>
                    <p className="text-zinc-600 text-sm">
                        © 2026 AutoApply · Use responsibly · Always review before submitting
                    </p>
                </div>
            </footer>
        </div>
    );
}

function FeatureCard({ index, title, description }: { index: string; title: string; description: string }) {
    return (
        <div className="p-6 rounded-xl border border-[#1a1a1a] bg-[#0a0a0a] hover:border-[#2a2a2a] hover:bg-[#0f0f0f] transition-all duration-200">
            <div className="text-xs font-mono text-[#e4a820]/60 mb-4 tracking-widest">{index}</div>
            <h3 className="text-white font-semibold mb-2 tracking-tight">{title}</h3>
            <p className="text-zinc-500 text-sm leading-relaxed">{description}</p>
        </div>
    );
}

function StatItem({ number, label }: { number: string; label: string }) {
    return (
        <div>
            <div className="text-3xl font-bold text-[#e4a820] mb-1">{number}</div>
            <div className="text-zinc-500 text-sm">{label}</div>
        </div>
    );
}
