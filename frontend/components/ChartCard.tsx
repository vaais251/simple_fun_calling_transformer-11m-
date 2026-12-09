import React from "react";

interface ChartCardProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  heightClass?: string;
}

export function ChartCard({
  title,
  description,
  action,
  children,
  heightClass = "min-h-[320px]",
}: ChartCardProps) {
  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/75 shadow-lg shadow-black/20">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
        <div>
          <h3 className="text-base font-semibold text-slate-100">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-slate-400">{description}</p>}
        </div>
        {action && <div>{action}</div>}
      </div>
      <div className={`p-5 ${heightClass}`}>{children}</div>
    </section>
  );
}
