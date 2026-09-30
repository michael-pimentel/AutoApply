'use client';

import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';

export interface ApiTokenRow {
    id: string;
    name: string;
    prefix: string;
    createdAt: string;
    lastUsedAt: string | null;
    revokedAt: string | null;
}

function ago(iso: string | null): string {
    return iso ? formatDistanceToNow(new Date(iso), { addSuffix: true }) : 'never';
}

export default function ApiTokenManager({ initialTokens }: { initialTokens: ApiTokenRow[] }) {
    const [tokens, setTokens] = useState<ApiTokenRow[]>(initialTokens);
    const [name, setName] = useState('');
    const [newToken, setNewToken] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function generate() {
        setBusy(true);
        setError(null);
        setCopied(false);
        try {
            const res = await fetch('/api/api-tokens', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Could not generate token');
            setTokens(prev => [data.token, ...prev]);
            setNewToken(data.rawToken);
            setName('');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not generate token');
        } finally {
            setBusy(false);
        }
    }

    async function revoke(id: string) {
        if (!window.confirm('Revoke this token? The extension using it will stop working.')) return;
        setError(null);
        try {
            const res = await fetch(`/api/api-tokens/${id}`, { method: 'DELETE' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Could not revoke token');
            setTokens(prev => prev.map(t => (t.id === id ? { ...t, revokedAt: new Date().toISOString() } : t)));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not revoke token');
        }
    }

    async function copy() {
        if (!newToken) return;
        await navigator.clipboard.writeText(newToken);
        setCopied(true);
    }

    return (
        <div className="space-y-5">
            <div className="flex gap-3">
                <input
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="Token name, e.g. Chrome on laptop"
                    className="input-field flex-1"
                    maxLength={60}
                    aria-label="Token name"
                />
                <button onClick={generate} disabled={busy} className="btn-primary px-4 disabled:opacity-50 disabled:cursor-not-allowed">
                    {busy ? 'Generating...' : 'Generate token'}
                </button>
            </div>

            {newToken && (
                <div className="rounded-lg border border-[#e4a820]/30 bg-[#e4a820]/5 p-4 space-y-2">
                    <p className="text-sm text-[#e4a820] font-medium">Copy this token now. It won&apos;t be shown again.</p>
                    <div className="flex gap-2">
                        <code className="flex-1 break-all rounded bg-black px-3 py-2 text-xs text-white font-mono">{newToken}</code>
                        <button onClick={copy} className="btn-secondary text-xs px-3">{copied ? 'Copied' : 'Copy'}</button>
                    </div>
                    <p className="text-xs text-zinc-500">Paste it into the AutoApply extension popup.</p>
                </div>
            )}

            {error && <p className="text-sm text-red-400">{error}</p>}

            {tokens.length === 0 ? (
                <p className="text-sm text-zinc-600 italic">No tokens yet.</p>
            ) : (
                <ul className="divide-y divide-[#1a1a1a] rounded-lg border border-[#1a1a1a]">
                    {tokens.map(t => (
                        <li key={t.id} className="flex items-center justify-between gap-4 px-4 py-3">
                            <div className="min-w-0">
                                <p className={`text-sm font-medium truncate ${t.revokedAt ? 'text-zinc-600 line-through' : 'text-white'}`}>{t.name}</p>
                                <p className="text-xs text-zinc-500 font-mono">
                                    {t.prefix}… · created {ago(t.createdAt)} · last used {ago(t.lastUsedAt)}
                                </p>
                            </div>
                            {t.revokedAt ? (
                                <span className="text-xs text-zinc-600 shrink-0">Revoked {ago(t.revokedAt)}</span>
                            ) : (
                                <button onClick={() => revoke(t.id)} className="text-xs text-red-400 hover:text-red-300 shrink-0">
                                    Revoke
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
