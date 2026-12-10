import { Figure } from "@/components/ui/figure";
import { dialTicksLit, DIAL_TICKS } from "@/lib/dial";
import { cn } from "@/lib/utils";

interface SideStat {
  value: number;
  label: string;
  detail?: string;
}

/** Home's headline figure: a number inside a ring of ticks that light up as
 *  `done` approaches `total`, with two supporting figures beside it.
 *
 *  Like StatStrip it has no box, so it can't be mistaken for one of the
 *  buttons below it. The ring is decoration over `summary`, which is what a
 *  screen reader gets. */
export function StatDial({
  value,
  label,
  done,
  total,
  summary,
  side,
  className,
}: {
  value: number;
  label: string;
  done: number;
  total: number;
  /** The ring in words: "21 of 24 products bought this week". */
  summary: string;
  side: [SideStat, SideStat];
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-5 px-5 pt-6 pb-2", className)}>
      <div role="img" aria-label={`${value} ${label}. ${summary}`} className="relative aspect-square w-[58%] max-w-[210px] shrink-0">
        <span
          className="absolute inset-[10%] rounded-full"
          style={{ background: "radial-gradient(closest-side, var(--ring-soft), transparent)" }}
        />
        <Ring lit={dialTicksLit(done, total)} />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
          <span
            className={cn(
              // Size before leading: tailwind-merge drops a leading-* that a
              // later font size could be carrying, and Figure clips at 1em.
              value >= 1000 ? "text-[44px]" : value >= 100 ? "text-[56px]" : "text-[72px]",
              "font-ui leading-none font-bold tracking-metric text-text-strong",
            )}
          >
            <Figure value={value} />
          </span>
          <span className="font-ui text-small-strong text-text-body">{label}</span>
        </div>
      </div>
      <dl className="m-0 flex min-w-0 flex-1 flex-col gap-5">
        {side.map((s, i) => (
          <div key={s.label} className="flex min-w-0 flex-col">
            <dt className="order-2 mt-1.5 font-ui text-body-strong text-text-strong">{s.label}</dt>
            <dd
              className={cn(
                i === 0 && s.value < 1000 ? "text-[48px]" : "text-[30px]",
                "order-1 m-0 font-ui leading-none font-bold tracking-metric text-text-strong",
              )}
            >
              <Figure value={s.value} />
            </dd>
            {s.detail ? <dd className="order-3 m-0 font-ui text-small text-text-muted">{s.detail}</dd> : null}
          </div>
        ))}
      </dl>
    </div>
  );
}

function Ring({ lit }: { lit: number }) {
  return (
    <svg viewBox="0 0 210 210" className="absolute inset-0 size-full" aria-hidden="true">
      {Array.from({ length: DIAL_TICKS }, (_, i) => {
        const on = i < lit;
        return (
          <line
            key={i}
            x1={105}
            x2={105}
            y1={3}
            y2={on ? 21 : 15}
            transform={`rotate(${(i * 360) / DIAL_TICKS} 105 105)`}
            stroke={on ? "var(--text-strong)" : "var(--line-strong)"}
            strokeOpacity={on ? (0.3 + (0.7 * (i + 1)) / lit).toFixed(2) : 1}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
}
