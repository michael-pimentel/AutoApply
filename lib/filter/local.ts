// "Local" means a reasonable commute from Modesto: Stanislaus, San Joaquin and Merced
// counties plus the Tri-Valley (Livermore/Pleasanton/Dublin, ~1 hr) and Sacramento
// (~1.25 hr, mostly hybrid roles). Remote jobs are never "local" -- they're shown
// separately.

export const HOME_CITY = 'Modesto, CA';

const LOCAL_CITIES = [
    // Stanislaus County
    'modesto', 'turlock', 'ceres', 'riverbank', 'oakdale', 'salida', 'patterson', 'newman',
    'hughson', 'waterford', 'denair', 'keyes', 'empire', 'crows landing',
    // San Joaquin County
    'stockton', 'manteca', 'tracy', 'lathrop', 'ripon', 'escalon', 'lodi', 'french camp', 'mountain house',
    // Merced County
    'merced', 'atwater', 'los banos', 'livingston', 'delhi',
    // Tri-Valley
    'livermore', 'pleasanton', 'dublin', 'san ramon', 'danville',
    // Sacramento area
    'sacramento', 'elk grove', 'rancho cordova', 'west sacramento', 'roseville', 'folsom', 'davis',
    // Foothills
    'sonora', 'jamestown',
];

const LOCAL_REGIONS = [
    'stanislaus', 'san joaquin county', 'merced county', 'central valley', 'tri-valley',
    'lawrence livermore', 'llnl',
];

const CITY_RE = new RegExp(`\\b(${LOCAL_CITIES.map(c => c.replace(/ /g, '\\s+')).join('|')})\\b`, 'i');
const REGION_RE = new RegExp(`\\b(${LOCAL_REGIONS.join('|')})\\b`, 'i');
// Cities that share a name with a far-away place.
const FALSE_FRIENDS = /\b(dublin,?\s*(ireland|oh|ohio|ga|georgia)|davis,?\s*(ok|oklahoma)|merced\s+river|stockton,?\s*(uk|england)|denair\s+ave)\b/i;

/** True when one of the job's locations is commutable from Modesto. */
export function isLocalLocation(location: string | null | undefined): boolean {
    if (!location) return false;
    if (FALSE_FRIENDS.test(location)) return false;
    // A city match only counts in California (or with no state at all).
    for (const part of location.split(/\s*(?:;|\||\/|\bor\b|\n)\s*/i)) {
        if (REGION_RE.test(part)) return true;
        if (!CITY_RE.test(part)) continue;
        const otherState = /,\s*(?!ca\b|california\b|usa?\b|united states\b)[a-z]{2,}\b/i.test(part.replace(CITY_RE, ''));
        if (!otherState) return true;
    }
    return false;
}
