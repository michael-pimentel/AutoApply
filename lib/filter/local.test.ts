import { describe, expect, it } from 'vitest';
import { isLocalLocation } from './local';

describe('isLocalLocation', () => {
    it.each([
        'Modesto, CA', 'Turlock, California', 'Livermore, CA, United States', 'Stockton', 'Sacramento, CA',
        'Remote; Pleasanton, CA', 'Stanislaus County',
    ])('treats %s as local', loc => expect(isLocalLocation(loc)).toBe(true));

    it.each([
        'Dublin, Ireland', 'Dublin, OH', 'Davis, OK', 'San Francisco, CA', 'Remote in USA', 'Stockton, UK', null, '',
    ])('does not treat %s as local', loc => expect(isLocalLocation(loc)).toBe(false));
});
