/** One id per real posting, however it was found, so the same job is never shown or applied to twice. */
export function postingKey(url: string): string {
    const gh = url.match(/greenhouse\.io\/[^/?#]+\/jobs\/(\d+)/i) ?? url.match(/[?&]gh_jid=(\d+)/i) ?? url.match(/greenhouse\.io\/embed\/job_app\?(?:[^#]*&)?token=(\d+)/i);
    if (gh) return `gh:${gh[1]}`;
    const uuid = url.match(/(?:lever\.co|ashbyhq\.com)\/[^/?#]+\/([0-9a-f]{8}-[0-9a-f-]{27})/i);
    if (uuid) return `id:${uuid[1].toLowerCase()}`;
    try {
        const u = new URL(url);
        for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|source$|src$|gh_src$)/i.test(k)) u.searchParams.delete(k);
        u.searchParams.sort();
        return `${u.host}${u.pathname.replace(/\/(apply|application)?\/?$/, '')}${u.search}`.toLowerCase();
    } catch { return url.toLowerCase(); }
}
