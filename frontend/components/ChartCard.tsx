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
    <section className="rounded-2xl border border-slate-200/90 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
        </div>
        {action && <div>{action}</div>}
      </div>
      <div className={`p-5 ${heightClass}`}>{children}</div>
    </section>
  );
}
