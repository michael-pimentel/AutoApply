import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';
import { getJwtSecret } from './lib/auth/jwt-secret';

const secret = getJwtSecret();

// The landing page is public, but ONLY the landing page -- matched exactly. (A prefix
// match on '/' made every path public, which silently disabled this whole middleware.)
const PUBLIC_EXACT = new Set(['/']);

// Public route trees, matched on a path-segment boundary so '/auth/login' doesn't also
// open up '/auth/loginx'.
const PUBLIC_PREFIXES = [
    '/auth/login',
    '/auth/signup',
    '/auth/forgot-password',
    '/auth/reset-password',
    '/api/auth',
];

function matchesPrefix(pathname: string, prefix: string): boolean {
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isPublicPath(pathname: string): boolean {
    return PUBLIC_EXACT.has(pathname) || PUBLIC_PREFIXES.some(p => matchesPrefix(pathname, p));
}

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;

    // Allow public paths and static assets through
    if (
        isPublicPath(pathname) ||
        pathname.startsWith('/_next') ||
        pathname.startsWith('/favicon')
    ) {
        return NextResponse.next();
    }

    // /api/ingest authenticates itself with a CRON_SECRET bearer token (checked in
    // the route handler) instead of a session cookie -- Vercel Cron has no cookie.
    // /api/ingest/trigger is the session-authenticated variant and checks its own session.
    if (matchesPrefix(pathname, '/api/ingest')) {
        return NextResponse.next();
    }

    // /api/ext/* is called by the browser extension with an API token, not a cookie;
    // every route there is wrapped in withApiToken (lib/auth/api-token.ts).
    // Off unless EXTENSION_API_ENABLED=true: these routes hand out the profile and resume.
    if (matchesPrefix(pathname, '/api/ext')) {
        if (process.env.EXTENSION_API_ENABLED !== 'true') return NextResponse.json({ error: 'Not found' }, { status: 404 });
        return NextResponse.next();
    }

    const token = request.cookies.get('session')?.value;

    if (!token && process.env.LOCAL_AUTO_LOGIN === 'true' && !pathname.startsWith('/api/')) {
        const url = new URL('/api/auth/local', `http://${request.headers.get('host') ?? 'localhost:3000'}`);
        url.searchParams.set('next', pathname + request.nextUrl.search);
        return NextResponse.redirect(url);
    }

    if (!token) {
        // API routes → 401 JSON, pages → redirect to login
        if (pathname.startsWith('/api/')) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        return NextResponse.redirect(new URL('/auth/login', request.url));
    }

    try {
        await jwtVerify(token, secret);
        return NextResponse.next();
    } catch {
        // Invalid/expired token
        const response = pathname.startsWith('/api/')
            ? NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
            : NextResponse.redirect(new URL('/auth/login', request.url));

        // Clear the bad cookie
        response.cookies.delete('session');
        return response;
    }
}

export const config = {
    matcher: [
        // Match all paths except static files
        '/((?!_next/static|_next/image|favicon.ico).*)',
    ],
};
