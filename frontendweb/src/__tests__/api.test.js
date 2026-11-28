import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';

describe('api interceptors & single-flight refresh', () => {
    beforeEach(() => {
        vi.resetModules();
        localStorage.clear();
    });

    it('uses a single refresh call for concurrent 401 responses and stores rotated refresh token', async () => {
        localStorage.setItem('accessToken', 'expired-access');
        localStorage.setItem('refreshToken', 'old-refresh');

        const requestHandlers = [];
        const responseErrorHandlers = [];

        const mockClient = vi.fn((config) => Promise.resolve({ data: { ok: true, url: config.url, auth: config.headers.Authorization } }));
        mockClient.interceptors = {
            request: { use: vi.fn((fn) => requestHandlers.push(fn)) },
            response: { use: vi.fn((_, onErr) => responseErrorHandlers.push(onErr)) },
        };

        const createSpy = vi.spyOn(axios, 'create').mockReturnValue(mockClient);
        const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({
            data: { access: 'new-access-123', refresh: 'rotated-refresh-456' },
        });

        await import('../api');

        expect(createSpy).toHaveBeenCalledTimes(1);
        const onRejected = responseErrorHandlers[0];
        const req1 = { url: 'courses/', headers: {} };
        const req2 = { url: 'badges/', headers: {} };

        const [res1, res2] = await Promise.all([
            onRejected({ response: { status: 401 }, config: req1 }),
            onRejected({ response: { status: 401 }, config: req2 }),
        ]);

        expect(postSpy).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem('accessToken')).toBe('new-access-123');
        expect(localStorage.getItem('refreshToken')).toBe('rotated-refresh-456');
        expect(res1.data.auth).toBe('Bearer new-access-123');
        expect(res2.data.auth).toBe('Bearer new-access-123');

        createSpy.mockRestore();
        postSpy.mockRestore();
    });

    it('clears tokens and dispatches auth:session_expired when refresh fails', async () => {
        localStorage.setItem('accessToken', 'expired-access');
        localStorage.setItem('refreshToken', 'bad-refresh');

        const responseErrorHandlers = [];
        const mockClient = vi.fn();
        mockClient.interceptors = {
            request: { use: vi.fn() },
            response: { use: vi.fn((_, onErr) => responseErrorHandlers.push(onErr)) },
        };

        const createSpy = vi.spyOn(axios, 'create').mockReturnValue(mockClient);
        const postSpy = vi.spyOn(axios, 'post').mockRejectedValue(new Error('Invalid refresh'));
        const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

        await import('../api');
        const onRejected = responseErrorHandlers[0];

        await expect(
            onRejected({ response: { status: 401 }, config: { url: 'auth/profile/', headers: {} } })
        ).rejects.toThrow('Invalid refresh');

        expect(localStorage.getItem('accessToken')).toBeNull();
        expect(localStorage.getItem('refreshToken')).toBeNull();
        expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'auth:session_expired' }));

        createSpy.mockRestore();
        postSpy.mockRestore();
        dispatchSpy.mockRestore();
    });
});
