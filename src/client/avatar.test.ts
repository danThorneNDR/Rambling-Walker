import { afterEach, expect, it, vi } from 'vitest';
import { defaultAvatar, readAvatar } from './avatar';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('restores the saved appearance without applying unrelated stored properties', () => {
  const avatar = { ...defaultAvatar, gender: 'Female', jacket: '#123abc', hair: '#ffaa00' };
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ ...avatar, extra: true }) });
  expect(readAvatar()).toEqual(avatar);
});

it.each([{ hair: 'invalid' }, { gender: 'unknown' }])('recovers from invalid avatar settings %o', invalid => {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ ...defaultAvatar, ...invalid }) });
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(readAvatar()).toEqual(defaultAvatar);
  expect(warning).toHaveBeenCalled();
});
