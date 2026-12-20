export type OwnedRecord = { id: string; ownerId?: string };

export function visibleWalksForOwner<T extends OwnedRecord>(
  walks: readonly T[],
  ownerId: string | null,
): T[] {
  return walks.filter((walk) => !walk.ownerId || walk.ownerId === ownerId);
}

export function mergeVisibleWalks<T extends OwnedRecord>(
  visibleWalks: readonly T[],
  storedWalks: readonly T[],
  ownerId: string | null,
): T[] {
  const visibleIds = new Set(visibleWalks.map((walk) => walk.id));
  const otherAccounts = storedWalks.filter(
    (walk) => walk.ownerId && walk.ownerId !== ownerId && !visibleIds.has(walk.id),
  );
  return [...visibleWalks, ...otherAccounts];
}
