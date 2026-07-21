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
                            Sign up
                        </Link>
                    </div>
                </div>
            </nav>

            {/* Hero */}
            <section className="pt-40 pb-24 px-6 relative overflow-hidden">
                <div className="hero-grid absolute inset-0 pointer-events-none" />
                <div className="absolute top-32 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-[#e4a820]/5 rounded-full blur-[120px] pointer-events-none" />

                <div className="relative max-w-3xl mx-auto text-center">
                    <h1 className="text-4xl md:text-6xl font-bold tracking-tight leading-[1.05] mb-6">
                        Job discovery,
                        <span className="text-[#e4a820]"> not job applying</span>
                    </h1>

                    <p className="text-lg text-zinc-400 max-w-xl mx-auto mb-10 leading-relaxed">
                        Pulls fresh postings directly from public ATS feeds — Greenhouse, Lever, Ashby, and
                        more — filters out the noise, and gives you a short, ranked list to review by hand.
                        No auto-fill, no auto-submit.
                    </p>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                        <Link href="/auth/signup" className="btn-primary px-7 py-3 text-base font-semibold">
                            Sign up
                        </Link>
                        <Link href="/auth/login" className="btn-secondary px-7 py-3 text-base">
                            Sign in
                        </Link>
                    </div>
                </div>
            </section>

            {/* How it works */}
            <section className="py-24 px-6 border-t border-[#111111]">
                <div className="max-w-4xl mx-auto grid md:grid-cols-3 gap-4">
                    <StepCard index="01" title="Pull"
                        description="Fetches postings straight from each company's public ATS JSON feed on a schedule. No browser automation, no scraping." />
                    <StepCard index="02" title="Filter"
                        description="Deterministic rules cut the volume first — title, location, age, blacklist. An LLM scores only what survives." />
                    <StepCard index="03" title="Triage"
                        description="A single keyboard-driven list, sorted by fit. Shortlist, skip, blacklist, or open to apply — in minutes." />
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
                        You still apply. This just finds and sorts the postings.
                    </p>
                </div>
            </footer>
        </div>
    );
}

function StepCard({ index, title, description }: { index: string; title: string; description: string }) {
    return (
        <div className="p-6 rounded-xl border border-[#1a1a1a] bg-[#0a0a0a]">
            <div className="text-xs font-mono text-[#e4a820]/60 mb-4 tracking-widest">{index}</div>
            <h3 className="text-white font-semibold mb-2 tracking-tight">{title}</h3>
            <p className="text-zinc-500 text-sm leading-relaxed">{description}</p>
        </div>
    );
}
