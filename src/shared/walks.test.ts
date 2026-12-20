import { describe, expect, it } from 'vitest';
import { mergeVisibleWalks, visibleWalksForOwner } from './walks.js';

describe('account-scoped walk storage', () => {
  const anonymousWalk = { id: 'guest-walk' };
  const alexWalk = { id: 'alex-walk', ownerId: 'alex' };
  const samWalk = { id: 'sam-walk', ownerId: 'sam' };

  it('only displays device and current-account walks', () => {
    expect(visibleWalksForOwner([anonymousWalk, alexWalk, samWalk], 'alex')).toEqual([
      anonymousWalk,
      alexWalk,
    ]);
    expect(visibleWalksForOwner([anonymousWalk, alexWalk, samWalk], null)).toEqual([
      anonymousWalk,
    ]);
  });

  it('updates visible walks without deleting other accounts’ cached tracks', () => {
    const updatedAlexWalk = { id: 'alex-walk', ownerId: 'alex', distance: 12 };
    expect(
      mergeVisibleWalks([updatedAlexWalk], [alexWalk, samWalk], 'alex'),
    ).toEqual([updatedAlexWalk, samWalk]);
  });
});
