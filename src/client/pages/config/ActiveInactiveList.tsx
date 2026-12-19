import type { ReactNode } from 'react';

interface ActiveInactiveListProps<T> {
  items: T[];
  isActive: (item: T) => boolean;
  getKey: (item: T) => string | number;
  emptyAllLabel: string;
  emptyActiveLabel: string;
  inactiveHint: string;
  renderRow: (item: T, active: boolean) => ReactNode;
}

export function ActiveInactiveList<T>({
  items,
  isActive,
  getKey,
  emptyAllLabel,
  emptyActiveLabel,
  inactiveHint,
  renderRow,
}: ActiveInactiveListProps<T>) {
  if (items.length === 0) {
    return (
      <div className="app-surface rounded-2xl border">
        <p className="p-6 text-center text-xs text-zinc-400">{emptyAllLabel}</p>
      </div>
    );
  }

  const activas: T[] = [];
  const inactivas: T[] = [];
  for (const item of items) {
    if (isActive(item)) activas.push(item);
    else inactivas.push(item);
  }

  return (
    <div className="space-y-5">
      <section aria-label="Activas" className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold text-zinc-200">Activas</h3>
            <span className="rounded-full bg-zinc-800/90 px-2 py-0.5 text-[11px] font-medium text-zinc-300 tabular-nums">
              {activas.length}
            </span>
          </div>
        </div>
        <div className="app-surface divide-y divide-zinc-800/70 rounded-2xl border">
          {activas.length === 0 ? (
            <p className="p-5 text-center text-xs text-zinc-400">{emptyActiveLabel}</p>
          ) : (
            activas.map((item) => <div key={getKey(item)}>{renderRow(item, true)}</div>)
          )}
        </div>
      </section>

      {inactivas.length > 0 && (
        <section aria-label="Inactivas" className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold text-zinc-400">Inactivas</h3>
              <span className="rounded-full bg-zinc-800/70 px-2 py-0.5 text-[11px] font-medium text-zinc-400 tabular-nums">
                {inactivas.length}
              </span>
            </div>
            <span className="text-xs text-zinc-400">{inactiveHint}</span>
          </div>
          <div className="divide-y divide-zinc-800/60 rounded-2xl border border-zinc-800/80 bg-zinc-950/35">
            {inactivas.map((item) => (
              <div key={getKey(item)}>{renderRow(item, false)}</div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
