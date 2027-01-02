/** Page frame for the form-like views: an outline on the left, a readable column on the right. */
export default function Document({ title, intro, outline = [], children }: { title: string; intro?: string; outline?: Array<{ id: string; label: string }>; children: React.ReactNode }) {
    return (
        <div className="flex h-full min-h-0">
            {outline.length > 0 && (
                <nav aria-label={`${title} sections`} className="w-[250px] shrink-0 overflow-y-auto border-r border-wb-line bg-wb-side">
                    <div className="flex h-[35px] items-center px-4 text-[12px] text-wb-dim">{title}</div>
                    {outline.map(o => <a key={o.id} href={`#${o.id}`} className="flex h-[24px] items-center px-4 hover:bg-wb-hover hover:text-white">{o.label}</a>)}
                </nav>
            )}
            <div className="min-w-0 flex-1 overflow-y-auto px-8 pt-6">
                <div className="max-w-[760px]">
                    <h1 className="text-[20px] font-semibold text-white">{title}</h1>
                    {intro && <p className="mt-1 text-wb-dim">{intro}</p>}
                    <div className="mt-5">{children}</div>
                </div>
            </div>
        </div>
    );
}
