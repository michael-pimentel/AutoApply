import { NextRequest, NextResponse } from 'next/server';
import { createSession } from '@/lib/auth/session';
import { getOwnerUser } from '@/lib/auth/owner';

/**
 * Local mode: signs the owner in without a password when LOCAL_AUTO_LOGIN=true and the
 * request is to localhost. `npm run app` binds the server to 127.0.0.1 only, so nothing
 * else on the network can reach this.
 */
export async function GET(request: NextRequest) {
    const host = (request.headers.get('host') ?? '').split(':')[0];
    if (process.env.LOCAL_AUTO_LOGIN !== 'true' || !['localhost', '127.0.0.1', '[::1]'].includes(host)) {
        return NextResponse.redirect(new URL('/auth/login', request.url));
    }
    const owner = await getOwnerUser();
    await createSession(owner.id, owner.email);
    const next = request.nextUrl.searchParams.get('next') ?? '/today';
    const safe = next.startsWith('/') && !next.startsWith('//') ? next : '/today';
    // Redirect on the host you came in on: the session cookie is only valid there
    // (request.url says localhost even for 127.0.0.1, which looped).
    return NextResponse.redirect(new URL(safe, `http://${request.headers.get('host') ?? 'localhost:3000'}`));
}
