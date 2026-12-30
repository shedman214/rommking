export interface HomeRow {
  id: string;
  label: string;
}

/** Bad or obsolete preferences must not hide a row. */
export function orderHomeRows<T extends HomeRow>(
  saved: unknown,
  defaults: readonly T[],
): T[] {
  const remaining = new Map(defaults.map((row) => [row.id, row]));
  const ordered: T[] = [];
  if (Array.isArray(saved)) {
    for (const id of saved) {
      if (typeof id !== "string") continue;
      const row = remaining.get(id);
      if (row) {
        ordered.push(row);
        remaining.delete(id);
      }
    }
  }
  return [...ordered, ...remaining.values()];
}

export function moveHomeRow(
  rows: readonly HomeRow[],
  from: number,
  to: number,
): string[] {
  const ids = rows.map((row) => row.id);
  if (
    from < 0 ||
    to < 0 ||
    from >= ids.length ||
    to >= ids.length ||
    from === to
  ) {
    return ids;
  }
  ids.splice(to, 0, ...ids.splice(from, 1));
  return ids;
}
