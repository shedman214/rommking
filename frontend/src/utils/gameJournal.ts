import type { UserNoteSchema } from "@/__generated__";

export const JOURNAL_KINDS = [
  "session",
  "walkthrough",
  "milestone",
  "review",
] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number];

export function journalTag(kind: JournalKind): string {
  return `romking-journal:${kind}`;
}

export function journalKind(
  note: Pick<UserNoteSchema, "tags">,
): JournalKind | undefined {
  return JOURNAL_KINDS.find((kind) => note.tags?.includes(journalTag(kind)));
}

export function visibleGameNotes(
  notes: readonly UserNoteSchema[],
  userId: number | undefined,
): UserNoteSchema[] {
  return notes.filter(
    (note) => note.is_public || (userId != null && note.user_id === userId),
  );
}

export function filterGameNotes(
  notes: readonly UserNoteSchema[],
  userId: number | undefined,
  { journalOnly, search }: { journalOnly: boolean; search: string },
): UserNoteSchema[] {
  const query = (search ?? "").trim().toLocaleLowerCase();
  return visibleGameNotes(notes, userId)
    .filter(
      (note) =>
        !journalOnly || (note.user_id === userId && !!journalKind(note)),
    )
    .filter(
      (note) =>
        !query ||
        `${note.title}\n${note.content}`.toLocaleLowerCase().includes(query),
    )
    .sort((a, b) =>
      journalOnly
        ? Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id
        : a.title.localeCompare(b.title),
    );
}

export function nextJournalTitle(
  base: string,
  existing: readonly string[],
): string {
  const titles = new Set(existing);
  let title = base;
  let suffix = 2;
  while (titles.has(title)) title = `${base} (${suffix++})`;
  return title;
}
