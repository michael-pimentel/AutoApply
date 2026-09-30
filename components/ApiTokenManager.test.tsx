// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ApiTokenManager, { type ApiTokenRow } from './ApiTokenManager';

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const EXISTING: ApiTokenRow = {
    id: 't1', name: 'Old laptop', prefix: 'aa_1234567', createdAt: '2026-09-01T00:00:00Z', lastUsedAt: null, revokedAt: null,
};

describe('ApiTokenManager', () => {
    it('shows a newly generated raw token once, and lists it by prefix only', async () => {
        const raw = 'aa_' + 'x'.repeat(43);
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
            rawToken: raw,
            token: { id: 't2', name: 'Chrome', prefix: raw.slice(0, 10), createdAt: new Date().toISOString(), lastUsedAt: null, revokedAt: null },
        }), { status: 201 })));

        const user = userEvent.setup();
        render(<ApiTokenManager initialTokens={[EXISTING]} />);
        await user.type(screen.getByLabelText('Token name'), 'Chrome');
        await user.click(screen.getByRole('button', { name: 'Generate token' }));

        expect(await screen.findByText(raw)).toBeInTheDocument();
        expect(screen.getByText(/won.t be shown again/i)).toBeInTheDocument();
        expect(screen.getByText('Chrome')).toBeInTheDocument();
        expect(screen.getByText(/aa_xxxxxxx…/)).toBeInTheDocument();
    });

    it('revokes a token after confirmation', async () => {
        const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ revoked: true }), { status: 200 }));
        vi.stubGlobal('fetch', fetchSpy);
        vi.spyOn(window, 'confirm').mockReturnValue(true);

        const user = userEvent.setup();
        render(<ApiTokenManager initialTokens={[EXISTING]} />);
        await user.click(screen.getByRole('button', { name: 'Revoke' }));

        expect(fetchSpy).toHaveBeenCalledWith('/api/api-tokens/t1', { method: 'DELETE' });
        expect(await screen.findByText(/^Revoked/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Revoke' })).not.toBeInTheDocument();
    });
});
