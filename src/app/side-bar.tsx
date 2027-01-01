import type { ReactNode } from "react";

/** The column at the left edge. A child with `mt-auto` goes to the bottom. */
export function SideBar({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-[78px] shrink-0 flex-col items-stretch gap-1 border-r border-border bg-card p-1.5">
      {children}
    </div>
  );
}
