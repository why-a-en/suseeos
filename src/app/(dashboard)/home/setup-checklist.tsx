import Link from "next/link";
import { Icon, type IconName } from "@/components/icon";
import { IconButton } from "@/components/ui/icon-button";
import type { StoreSetup } from "@/lib/store-setup";
import { cn } from "@/lib/utils";
import { dismissSetupAction } from "./setup-actions";

interface Step {
  done: boolean;
  label: string;
  doneLabel: string;
  href: string;
  icon: IconName;
}

/** Whatever an Admin skipped in /welcome, waiting on Home until it's done or
 *  dismissed. Same bordered-panel module as Draft orders below it — it's
 *  unfinished work, not a destination. Done steps stay listed (ticked, not
 *  linked) so the count reads as progress rather than a shrinking list. */
export function SetupChecklist({ setup }: { setup: StoreSetup }) {
  const steps: Step[] = [
    { done: setup.hasStaff, label: "Invite your staff", doneLabel: "Staff invited", href: "/admin/staff/new", icon: "user-plus" },
    { done: setup.hasProducts, label: "Add your products", doneLabel: "Products added", href: "/products/new", icon: "package" },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div className="mx-5 mt-4 overflow-hidden rounded-md border border-line-hairline bg-surface-card shadow-raised">
      <div className="flex items-center gap-2 border-b border-line-hairline py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1">
          <div className="font-ui text-body-strong text-text-strong">Set up your store</div>
          <div className="font-ui text-small text-text-faint">
            {doneCount} of {steps.length} done
          </div>
        </div>
        <form action={dismissSetupAction}>
          <IconButton icon="x" label="Dismiss setup" size="icon-sm" type="submit" />
        </form>
      </div>
      {steps.map((s, i) => {
        const body = (
          <>
            <Icon
              name={s.done ? "circle-check" : "circle"}
              size={18}
              color={s.done ? "var(--color-text-strong)" : "var(--color-text-faint)"}
            />
            <span className={cn("min-w-0 flex-1 truncate font-ui", s.done ? "text-small text-text-faint" : "text-body-strong")}>
              {s.done ? s.doneLabel : s.label}
            </span>
            {s.done ? null : <Icon name="chevron-right" size={16} color="var(--color-text-faint)" />}
          </>
        );
        const shell = cn("flex items-center gap-2.5 px-4 py-3 text-text-strong", i < steps.length - 1 && "border-b border-line-hairline");
        return s.done ? (
          <div key={s.href} className={shell}>
            {body}
          </div>
        ) : (
          <Link
            key={s.href}
            href={s.href}
            className={cn(shell, "ds-nav-link transition-colors duration-fast ease-standard active:bg-surface-hover")}
          >
            {body}
          </Link>
        );
      })}
    </div>
  );
}
