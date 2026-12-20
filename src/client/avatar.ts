import type { CSSProperties } from 'react';

export const avatarKey = 'rambling-walker.avatar.v1';
export const colours = {
  skin: 'Skin tone',
  hair: 'Hair colour',
  hat: 'Hat',
  jacket: 'Jacket',
  trousers: 'Trousers',
  boots: 'Boots',
};
export const genders = ['Neutral', 'Female', 'Male'] as const;
export const colourKeys = Object.keys(colours) as (keyof typeof colours)[];
export type Avatar = Record<keyof typeof colours, string> & { gender: typeof genders[number] };
export const defaultAvatar: Avatar = {
  gender: 'Neutral', skin: '#e6a16d', hair: '#51382c', hat: '#12685a',
  jacket: '#ff751e', trousers: '#324765', boots: '#412e24',
};

export function readAvatar(): Avatar {
  try {
    const raw = localStorage.getItem(avatarKey);
    if (raw === null) return defaultAvatar;
    const saved: unknown = JSON.parse(raw);
    if (saved && typeof saved === 'object' && 'gender' in saved) {
      const gender = genders.find(option => saved.gender === option);
      if (!gender) throw new Error('Invalid avatar gender');
      const avatar = { ...defaultAvatar };
      for (const key of colourKeys) {
        const value: unknown = Reflect.get(saved, key);
        if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Invalid colour');
        avatar[key] = value;
      }
      return { ...avatar, gender };
    }
    throw new Error('Invalid avatar');
  } catch (error) {
    console.warn('Could not load saved hiker. Using the original appearance.', error);
    return defaultAvatar;
  }
}

export function avatarStyle(avatar: Avatar): CSSProperties {
  return Object.fromEntries(colourKeys.map(key => [`--hiker-${key}`, avatar[key]]));
}
