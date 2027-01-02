/** Where a job is, in the order that matters here: Bay Area, the rest of California, remote, elsewhere. */
import { isLocalLocation } from './local';
import { statesIn } from './location';

export type Region = 'bay' | 'ca' | 'remote' | 'other';

const BAY_CITIES = [
    'san francisco', 'sf bay', 'bay area', 'silicon valley', 'oakland', 'berkeley', 'emeryville', 'alameda', 'richmond', 'san leandro', 'hayward', 'fremont', 'newark', 'union city',
    'san jose', 'santa clara', 'sunnyvale', 'mountain view', 'palo alto', 'menlo park', 'cupertino', 'milpitas', 'campbell', 'los gatos', 'los altos', 'saratoga', 'morgan hill', 'gilroy',
    'redwood city', 'redwood shores', 'san mateo', 'foster city', 'burlingame', 'south san francisco', 'san bruno', 'daly city', 'belmont', 'san carlos', 'brisbane', 'millbrae', 'half moon bay',
    'san rafael', 'novato', 'sausalito', 'mill valley', 'petaluma', 'santa rosa', 'napa', 'vallejo', 'walnut creek', 'concord', 'pleasant hill', 'san ramon', 'danville', 'dublin', 'pleasanton', 'livermore', 'moffett field', 'stanford',
];
const BAY = new RegExp(`\\b(${BAY_CITIES.join('|')})\\b`, 'i');

export function regionOf(location: string | null | undefined, remote: boolean): Region {
    const text = location ?? '';
    for (const part of text.split(/\s*(?:;|\||\n)\s*/)) {
        const states = statesIn(part);
        // "Richmond, VA" and "Dublin, Ireland" share names with Bay Area cities.
        if (BAY.test(part) && (states.includes('CA') || (!states.length && /san francisco|bay area|silicon valley|palo alto|mountain view|menlo park|sunnyvale|san jose(?!,? costa)|cupertino|oakland|berkeley/i.test(part)))) return 'bay';
    }
    if (statesIn(text).includes('CA') || isLocalLocation(text)) return 'ca';
    return remote || /remote/i.test(text) ? 'remote' : 'other';
}
