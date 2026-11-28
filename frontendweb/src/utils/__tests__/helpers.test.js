import { describe, expect, it } from 'vitest';
import {
    extractApiError,
    extractList,
    extractPaginationMeta,
    getAvatarFallback,
    getDefaultPortrait,
    getReadAnnouncementsKey,
    isSafeHttpUrl,
    paginateClientList,
    toSafeUrl,
} from '../helpers';

describe('helpers', () => {
    describe('extractList', () => {
        it('handles arrays, MentiQ { data }, { data: { results } }, DRF { results }, and empty values', () => {
            expect(extractList([{ id: 1 }])).toEqual([{ id: 1 }]);
            expect(extractList({ data: [{ id: 2 }] })).toEqual([{ id: 2 }]);
            expect(extractList({ data: { data: { results: [{ id: 3 }] } } })).toEqual([{ id: 3 }]);
            expect(extractList({ data: { results: [{ id: 4 }] } })).toEqual([{ id: 4 }]);
            expect(extractList(null)).toEqual([]);
            expect(extractList({})).toEqual([]);
        });
    });

    describe('extractPaginationMeta', () => {
        it('parses custom StandardPagination and DRF PageNumberPagination payloads', () => {
            expect(
                extractPaginationMeta({
                    data: {
                        pagination: { count: 42, has_next: true, has_previous: false, total_pages: 3 },
                    },
                })
            ).toEqual({ count: 42, hasNext: true, hasPrevious: false, totalPages: 3 });

            expect(
                extractPaginationMeta({
                    data: {
                        count: 45,
                        data: { count: 45, next: 'http://example.com/?page=2', previous: null, results: [] },
                    },
                })
            ).toEqual({ count: 45, hasNext: true, hasPrevious: false, totalPages: 3 });

            expect(extractPaginationMeta(null, 5)).toEqual({
                count: 5,
                hasNext: false,
                hasPrevious: false,
                totalPages: 1,
            });
        });
    });

    describe('extractApiError', () => {
        it('extracts nested validation details, detail, message, non_field_errors, and string bodies', () => {
            expect(
                extractApiError({
                    response: { data: { error: { details: { email: ['Already taken.'] }, message: 'Bad' } } },
                })
            ).toBe('Already taken.');
            expect(extractApiError({ response: { data: { error: { message: 'Invalid token' } } } })).toBe('Invalid token');
            expect(extractApiError({ response: { data: { detail: 'Forbidden' } } })).toBe('Forbidden');
            expect(extractApiError({ response: { data: { non_field_errors: ['Mismatch'] } } })).toBe('Mismatch');
            expect(extractApiError({ response: { data: 'Server unavailable' } })).toBe('Server unavailable');
            expect(extractApiError(null, 'Fallback msg')).toBe('Fallback msg');
        });
    });

    describe('URL sanitization', () => {
        it('allows http, https, and single-slash relative URLs while blocking javascript: and protocol-relative URLs', () => {
            expect(isSafeHttpUrl('https://example.com/path')).toBe(true);
            expect(isSafeHttpUrl('http://localhost:8000/media/a.png')).toBe(true);
            expect(isSafeHttpUrl('/assets/pic.png')).toBe(true);

            expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
            expect(isSafeHttpUrl('data:text/html,<script>')).toBe(false);
            expect(isSafeHttpUrl('//evil.example.com/x.js')).toBe(false);
            expect(isSafeHttpUrl('')).toBe(false);

            expect(toSafeUrl('/media/pic.jpg', 'https://api.mentiq.test/')).toBe('https://api.mentiq.test/media/pic.jpg');
            expect(toSafeUrl('javascript:alert(1)', 'https://api.mentiq.test')).toBeNull();
        });
    });

    describe('avatars and default portraits', () => {
        it('produces deterministic fallback avatar URLs and feminine/masculine portrait fallbacks', () => {
            const avatar = getAvatarFallback('Aarav Sharma');
            expect(avatar).toContain('https://ui-avatars.com/api/?name=Aarav%20Sharma');
            expect(avatar).toContain('background=6366f1');

            expect(getDefaultPortrait('Priya Nair')).toBe('/premium_student_portrait_female.png');
            expect(getDefaultPortrait('Rohan Mehta')).toBe('/premium_student_portrait.png');
        });
    });

    describe('session-scoped read announcements & client pagination', () => {
        it('scopes read announcement storage keys per user and paginates arrays cleanly', () => {
            expect(getReadAnnouncementsKey({ id: 'u-42', email: 'a@b.com' })).toBe('read_announcements_u-42');
            expect(getReadAnnouncementsKey({ email: 'a@b.com' })).toBe('read_announcements_a@b.com');
            expect(getReadAnnouncementsKey(null)).toBe('read_announcements');

            const items = Array.from({ length: 25 }, (_, i) => ({ id: i + 1 }));
            const page2 = paginateClientList(items, 2, 20);
            expect(page2).toEqual({
                items: items.slice(20),
                page: 2,
                totalPages: 2,
                totalCount: 25,
                hasNext: false,
                hasPrevious: true,
            });
        });
    });
});
