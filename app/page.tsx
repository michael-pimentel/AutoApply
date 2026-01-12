import Link from "next/link";

export default function HomePage() {
    return (
        <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800">
            {/* Navigation */}
            <nav className="border-b border-gray-200 dark:border-gray-700 bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm sticky top-0 z-50">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="flex justify-between items-center h-16">
                        <div className="flex items-center space-x-2">
                            <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center">
                                <span className="text-white font-bold text-lg">A</span>
                            </div>
                            <span className="text-xl font-bold text-gray-900 dark:text-white">AutoApply</span>
                        </div>
                        <div className="flex items-center space-x-4">
                            <Link href="/auth/login" className="text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors">
                                Login
                            </Link>
                            <Link href="/auth/signup" className="btn-primary">
                                Get Started
                            </Link>
                        </div>
                    </div>
                </div>
            </nav>

            {/* Hero Section */}
            <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
                <div className="text-center max-w-3xl mx-auto">
                    <h1 className="text-5xl md:text-6xl font-bold text-gray-900 dark:text-white mb-6 animate-fade-in">
                        Land Your Dream
                        <span className="block text-primary-600">SWE Internship</span>
                    </h1>
                    <p className="text-xl text-gray-600 dark:text-gray-300 mb-8 animate-slide-up">
                        Automate your internship search with AI-powered resume tailoring,
                        smart job matching, and one-click applications.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-4 justify-center animate-slide-up">
                        <Link href="/auth/signup" className="btn-primary text-lg px-8 py-3">
                            Start Applying Now
                        </Link>
                        <Link href="#features" className="btn-secondary text-lg px-8 py-3">
                            Learn More
                        </Link>
                    </div>
                </div>

                {/* Features Grid */}
                <div id="features" className="mt-32 grid md:grid-cols-3 gap-8">
                    <FeatureCard
                        icon="🎯"
                        title="Smart Job Matching"
                        description="Our AI scrapes and filters internship postings from top companies, showing you only the most relevant opportunities."
                    />
                    <FeatureCard
                        icon="✨"
                        title="AI Resume Tailoring"
                        description="Automatically customize your resume for each job using local LLM technology. Highlight the right skills for every application."
                    />
                    <FeatureCard
                        icon="🚀"
                        title="Autopilot Mode"
                        description="Enable autopilot to automatically apply to jobs that match your criteria. You stay in control with daily limits and oversight."
                    />
                    <FeatureCard
                        icon="📊"
                        title="Application Tracking"
                        description="Track all your applications in one place. See what's pending, submitted, or needs your attention."
                    />
                    <FeatureCard
                        icon="⚡"
                        title="Fast Review"
                        description="Swipe through jobs with keyboard shortcuts. Review hundreds of postings in minutes, not hours."
                    />
                    <FeatureCard
                        icon="🔒"
                        title="Privacy First"
                        description="Your data stays local. Use Ollama for on-device AI processing. No third-party data sharing."
                    />
                </div>

                {/* Stats Section */}
                <div className="mt-32 grid md:grid-cols-3 gap-8 text-center">
                    <StatCard number="1000+" label="Jobs Scraped Daily" />
                    <StatCard number="10x" label="Faster Applications" />
                    <StatCard number="100%" label="Free & Open Source" />
                </div>

                {/* CTA Section */}
                <div className="mt-32 bg-primary-600 rounded-2xl p-12 text-center text-white">
                    <h2 className="text-3xl md:text-4xl font-bold mb-4">
                        Ready to Automate Your Job Search?
                    </h2>
                    <p className="text-xl text-primary-100 mb-8 max-w-2xl mx-auto">
                        Join students who are landing internships faster with AutoApply.
                    </p>
                    <Link href="/auth/signup" className="inline-block bg-white text-primary-600 px-8 py-3 rounded-lg font-semibold hover:bg-gray-100 transition-colors">
                        Create Free Account
                    </Link>
                </div>
            </main>

            {/* Footer */}
            <footer className="border-t border-gray-200 dark:border-gray-700 mt-32 py-12">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center text-gray-600 dark:text-gray-400">
                    <p>© 2026 AutoApply. Built for students, by students.</p>
                    <p className="mt-2 text-sm">
                        Use responsibly. Always review applications before submission.
                    </p>
                </div>
            </footer>
        </div>
    );
}

function FeatureCard({ icon, title, description }: { icon: string; title: string; description: string }) {
    return (
        <div className="card hover:shadow-md transition-shadow">
            <div className="text-4xl mb-4">{icon}</div>
            <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">{title}</h3>
            <p className="text-gray-600 dark:text-gray-300">{description}</p>
        </div>
    );
}

function StatCard({ number, label }: { number: string; label: string }) {
    return (
        <div>
            <div className="text-4xl md:text-5xl font-bold text-primary-600 mb-2">{number}</div>
            <div className="text-gray-600 dark:text-gray-300">{label}</div>
        </div>
    );
}
