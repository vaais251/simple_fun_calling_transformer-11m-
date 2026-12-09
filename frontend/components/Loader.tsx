import React from "react";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";

export function LoadingState({ message = "Loading..." }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/50 py-12 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
      <p className="text-sm text-slate-400">{message}</p>
    </div>
  );
}

export function EmptyState({
  title = "Nothing here yet",
  description = "No records matched your current filters.",
  action,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-12 text-center">
      <Inbox className="h-8 w-8 text-slate-600" />
      <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
      <p className="max-w-md text-xs text-slate-400">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-rose-900/70 bg-rose-950/30 px-6 py-8 text-center">
      <AlertCircle className="h-6 w-6 text-rose-400" />
      <p className="max-w-lg text-sm text-rose-200">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
        >
          Try Again
        </button>
      )}
    </div>
  );
}
