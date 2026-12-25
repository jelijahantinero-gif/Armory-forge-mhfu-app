interface SlotPipsProps {
  total: number;
  used?: number;
}

export function SlotPips({ total, used = 0 }: SlotPipsProps) {
  const slots = [0, 1, 2];
  return (
    <span
      className="inline-flex items-center gap-1 font-mono text-xs tabular-nums"
      title={`${total} slots (${used} used, ${Math.max(0, total - used)} free)`}
    >
      {slots.map((idx) => {
        if (idx >= total) {
          return (
            <span key={idx} className="text-slate-600 select-none">
              -
            </span>
          );
        }
        const isFilled = idx < used;
        return (
          <span
            key={idx}
            className={isFilled ? 'text-amber-400' : 'text-slate-300'}
          >
            {isFilled ? '●' : '○'}
          </span>
        );
      })}
    </span>
  );
}
