/** Line icons, 16px grid, drawn to match each other. */
const PATHS = {
    jobs: 'M2 5.5h12v8H2zM5.5 5.5v-2h5v2M2 9h12',
    applications: 'M5 3.5h9M5 8h9M5 12.5h9M1.8 3.5l.8.8 1.3-1.6M1.8 8l.8.8 1.3-1.6M1.8 12.5l.8.8 1.3-1.6',
    resumes: 'M4 1.8h5.5L12.5 5v9.2H4zM9.3 1.8V5.2h3.2M6 8.5h4.5M6 11h4.5',
    profile: 'M8 8a2.8 2.8 0 1 0 0-5.6A2.8 2.8 0 0 0 8 8zM2.8 14c.3-2.8 2.4-4.3 5.2-4.3s4.900 1.500 5.200 4.300',
    settings: 'M2 4.500h6M11.500 4.500H14M2 11.500h2.500M8 11.500h6M9.700 2.800v3.400M6.200 9.800v3.400',
    search: 'M7 11.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9zM10.300 10.300 14 14',
    plus: 'M8 3v10M3 8h10', pen: 'M3 13l.7-2.900 7.600-7.600 2.200 2.200-7.600 7.600zM10 3.800l2.200 2.200',
    close: 'M4 4l8 8M12 4l-8 8', back: 'M9.500 3.500 5 8l4.500 4.500', forward: 'M6.500 3.500 11 8l-4.500 4.500',
    down: 'M4 6l4 4 4-4', right: 'M6 4l4 4-4 4',
    reload: 'M13 8a5 5 0 1 1-1.500-3.600M13 2.500v2.700h-2.700', external: 'M9 2.500h4.500V7M13.500 2.500 7.500 8.500M11.500 9.500v4h-9v-9h4',
    check: 'M3 8.500l3.200 3.200L13 4.800', panel: 'M2 3h12v10H2zM10.500 3v10', filter: 'M2 3.500h12L9.500 8.700v4L6.500 11V8.700z',
    sync: 'M13 7A5.200 5.200 0 0 0 3.500 5M3 9a5.200 5.200 0 0 0 9.500 2M3.300 2.300V5H6M12.700 13.700V11H10', copy: 'M5.500 5.500h8v8h-8zM10.500 5.500v-3h-8v8h3',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
    return (
        <svg aria-hidden width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={size > 18 ? 1 : 1.2} strokeLinecap="round" strokeLinejoin="round" className={className}>
            <path d={PATHS[name]} />
        </svg>
    );
}
