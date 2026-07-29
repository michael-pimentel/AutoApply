/**
 * Runs Stage 1 (deterministic filter) then Stage 2 (LLM scoring on survivors) and
 * prints the funnel + scoring summary.
 *
 * Usage: npx tsx scripts/score.ts
 * Env: LLM_PROVIDER (groq|openai|ollama, default groq), SCORE_MAX_PER_RUN (default 200)
 */
import 'dotenv/config';
import { db } from '../lib/db/db';
import { runStage1 } from '../lib/filter/run-stage1';
import { getResumeText } from '../lib/scoring/get-resume-text';
import { scoreJobs } from '../lib/scoring/score-jobs';
import { getLLMProvider } from '../lib/llm/providers';

// Approximate published rates, not live-fetched -- only shown for paid providers.
// Check the provider's pricing page for current numbers before trusting this closely.
const APPROX_COST_PER_1M_TOKENS: Record<string, { input: number; output: number }> = {
    openai: { input: 0.15, output: 0.60 }, // gpt-4o-mini
};

async function main() {
    console.log('=== Stage 1: deterministic filter ===\n');

    const stage1 = await runStage1();
    if (stage1.seededDefaultPrefs) {
        console.log(`No UserFilterPrefs found -- seeded the default patterns for this user.\n`);
    }

    const f = stage1.funnel;
    console.log(`Total open jobs (all time):   ${stage1.totalOpenJobsAllTime}`);
    console.log(`Open + within age window:     ${f.total}  (age cutoff is applied before this point, in SQL, for performance)`);
    console.log(`After title include:          ${f.afterTitleInclude}`);
    console.log(`After title exclude:          ${f.afterTitleExclude}`);
    console.log(`After location:               ${f.afterLocation}`);
    console.log(`After age:                    ${f.afterAge}  (== after location; age was already applied above)`);
    console.log(`Final stage-1 count:          ${f.final}  (also applies blacklist + already-reviewed + salary)`);

    if (stage1.survivors.length === 0) {
        console.log('\nNo stage-1 survivors -- nothing to score.');
        return;
    }

    console.log('\n=== Stage 2: LLM scoring ===\n');

    const provider = getLLMProvider();
    console.log(`Provider: ${provider.name}`);

    const resumeText = await getResumeText(stage1.userId);

    const candidates = stage1.survivors.map(s => ({
        id: s.id,
        title: s.title,
        companyName: s.companyName,
        descriptionText: s.descriptionText,
        descriptionHtml: s.descriptionHtml,
        firstSeenAt: s.firstSeenAt,
        reviewScore: s.reviewScore,
    }));

    const summary = await scoreJobs(candidates, resumeText, { provider });

    console.log(`\nScored:                 ${summary.scored}`);
    console.log(`Unscored (parse failed): ${summary.unscored}`);
    console.log(`Skipped (already cached): ${summary.skippedAlreadyCached}`);
    console.log(`Skipped (over cap):      ${summary.skippedOverCap}`);
    console.log(`Average score:           ${summary.avgScore != null ? summary.avgScore.toFixed(1) : 'n/a'}`);

    if (summary.hasUsageData) {
        console.log(`Prompt tokens:           ${summary.totalPromptTokens}`);
        console.log(`Completion tokens:       ${summary.totalCompletionTokens}`);

        const rates = APPROX_COST_PER_1M_TOKENS[provider.name];
        if (rates) {
            const cost = (summary.totalPromptTokens / 1_000_000) * rates.input
                + (summary.totalCompletionTokens / 1_000_000) * rates.output;
            console.log(`Approx cost:             $${cost.toFixed(4)} (published rate, not live-fetched -- verify against ${provider.name}'s current pricing)`);
        } else {
            console.log(`Approx cost:             n/a for ${provider.name} (free/local tier)`);
        }
    } else {
        console.log('Cost estimate:           n/a (provider did not report token usage)');
    }
}

main()
    .catch(err => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => db.$disconnect());
