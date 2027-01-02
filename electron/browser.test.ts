import { expect, it } from 'vitest';
import { addressFor, zoomStep } from './browser.cjs';

it.each([
    ['https://stripe.com/jobs', 'https://stripe.com/jobs'], ['stripe.com/jobs', 'https://stripe.com/jobs'], ['localhost:3000', 'http://localhost:3000/'],
    ['what is a mutex', 'https://www.google.com/search?q=what%20is%20a%20mutex'], ['node.js tutorial', 'https://www.google.com/search?q=node.js%20tutorial'],
    ['javascript:alert(1)', 'https://www.google.com/search?q=javascript%3Aalert(1)'], ['file:///C:/x', 'https://www.google.com/search?q=file%3A%2F%2F%2FC%3A%2Fx'], ['stripe', 'https://www.google.com/search?q=stripe'],
])('%s -> %s', (text, url) => expect(addressFor(text)).toBe(url));
it('opens nothing for an empty box', () => expect(addressFor('  ')).toBeNull());
it('zooms in steps', () => { expect(zoomStep(1, 1)).toBe(1.1); expect(zoomStep(1, -1)).toBe(0.9); expect(zoomStep(1.5, 0)).toBe(1); expect(zoomStep(2, 1)).toBe(2); });
