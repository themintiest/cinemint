import { X } from "lucide-react";
import type { ReactNode } from "react";

interface ProblemNoticeProps {
  message: string;
  closeLabel: string;
  onClose: () => void;
  /** A button that solves the problem. */
  children?: ReactNode;
}

/**
 * Says what went wrong with a file. Not a dialog: the writer may be typing
 * again, and the next Enter must go to the page.
 */
export function ProblemNotice({
  message,
  closeLabel,
  onClose,
  children,
}: ProblemNoticeProps) {
  return (
    <div className="flex shrink-0 items-center justify-center gap-3 bg-destructive-soft px-4 py-2 text-sm text-destructive">
      <p className="max-w-3xl" role="alert">
        {message}
      </p>
      {children}
      <button
        aria-label={closeLabel}
        className="shrink-0 rounded-sm p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onClose}
        type="button"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
