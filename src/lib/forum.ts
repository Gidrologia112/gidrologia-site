// Порядок тем архива форума: сначала закреплённые вручную (src/data/forum-order.json,
// правится в кабинете «Порядок тем архива», и необязательное поле order в теме forum.json),
// затем все остальные — от новых к старым (date по убыванию, при равенстве — id по убыванию).

// Файл может отсутствовать или быть «пустым» по-разному ({}, { pinned: [] }, без ключа) —
// glob не падает, если файла нет.
const files = import.meta.glob('../data/forum-order.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const raw = Object.values(files)[0] as { pinned?: unknown } | null | undefined;

const toNum = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

// номер темы → [порядок, позиция в списке]
const pinnedRank = new Map<number, [number, number]>();
const list: unknown[] = raw && Array.isArray(raw.pinned) ? raw.pinned : [];
list.forEach((p, i) => {
  const item = (p && typeof p === 'object' ? p : { id: p }) as { id?: unknown; order?: unknown };
  const id = toNum(item.id);
  if (id === undefined || pinnedRank.has(id)) return; // повтор номера — берём первое упоминание
  pinnedRank.set(id, [toNum(item.order) ?? Infinity, i]);
});

interface Sortable { id: number; date: string; order?: unknown }

const rankOf = (t: Sortable): [number, number] | undefined => {
  const r = pinnedRank.get(t.id);
  if (r) return r;
  const o = toNum(t.order);
  return o === undefined ? undefined : [o, Infinity];
};

/** Возвращает новый отсортированный массив (исходный не меняется).
 *  Номера из списка, которых нет в архиве, просто ни на что не влияют. */
export function sortTopics<T extends Sortable>(topics: readonly T[]): T[] {
  return [...topics].sort((a, b) => {
    const ra = rankOf(a), rb = rankOf(b);
    if (ra && !rb) return -1;
    if (rb && !ra) return 1;
    if (ra && rb) {
      if (ra[0] !== rb[0]) return ra[0] < rb[0] ? -1 : 1;
      if (ra[1] !== rb[1]) return ra[1] < rb[1] ? -1 : 1;
    }
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return b.id - a.id;
  });
}
