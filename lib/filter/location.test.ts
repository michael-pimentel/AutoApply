import { describe, it, expect } from 'vitest';
import { isUsLocation } from './location';

describe('isUsLocation', () => {
    // Required acceptance cases -- each of these slipped through the old regex list,
    // because IN/DE/IL/CO/CA are both US state codes and country codes, and \bin\b
    // matches the English word "in".
    it.each([
        'Bengaluru, IN',
        'Berlin, DE',
        'Tel Aviv, IL',
        'Bogota, CO',
        'Toronto, ON, CA',
        'Hybrid in London',
    ])('rejects %s', location => {
        expect(isUsLocation(location, false)).toBe(false);
    });

    it.each([
        'San Jose, CA',
        'Remote - US',
        'New York, NY',
    ])('accepts %s', location => {
        expect(isUsLocation(location, false)).toBe(true);
    });

    it('rejects the same foreign locations even when the ATS flags the job remote', () => {
        for (const location of ['Bengaluru, IN', 'Toronto, ON, CA', 'Hybrid in London', 'Remote - Canada', 'Remote, EMEA']) {
            expect(isUsLocation(location, true)).toBe(false);
        }
    });

    it.each([
        'Chicago, IL',
        'Indianapolis, IN',
        'Denver, CO',
        'Wilmington, DE',
        'Portland, OR',
        'Paris, TX',
        'Vancouver, WA',
        'Cambridge, MA',
        'Mountain View, California, United States',
        'US-CA-San Francisco',
        'Remote (U.S.)',
        'USA - Remote',
        'Seattle',
        'New Mexico',
        'Austin, TX or Remote',
    ])('accepts US location %s', location => {
        expect(isUsLocation(location, false)).toBe(true);
    });

    it.each([
        'London, United Kingdom',
        'Casablanca, Morocco',
        'Mexico City',
        'Dublin',
        'Remote - Latin America',
        'Sydney, NSW, AU',
        'London, ON',
        'Join us in London',
    ])('rejects foreign location %s', location => {
        expect(isUsLocation(location, false)).toBe(false);
    });

    it('accepts a multi-location posting if any option is in the US', () => {
        expect(isUsLocation('London, UK; New York, NY', false)).toBe(true);
        expect(isUsLocation('Toronto, ON | Remote - US', false)).toBe(true);
        // Real strings from the local job table that an earlier draft rejected:
        expect(isUsLocation('San Francisco, CA and New York City, NY', false)).toBe(true);
        expect(isUsLocation('New York, San Francisco, London or Remote', false)).toBe(true);
        expect(isUsLocation('New York, San Francisco, Munich or London', false)).toBe(true);
    });

    it('accepts a remote job with no country restriction, but not an unknown in-office one', () => {
        expect(isUsLocation('Remote', true)).toBe(true);
        expect(isUsLocation('Anywhere', true)).toBe(true);
        expect(isUsLocation('', true)).toBe(true);
        expect(isUsLocation(null, false)).toBe(false);
        expect(isUsLocation('Hybrid', false)).toBe(false);
    });
});
