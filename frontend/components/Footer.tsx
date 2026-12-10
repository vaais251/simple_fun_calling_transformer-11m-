import React from "react";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
        <span>
          FinAgent Studio · Built by <strong className="text-slate-700">Shahid Hussain</strong>{" "}
          (Reg #241389, BSAI, Air University Islamabad)
        </span>
        <span>PyTorch From-Scratch Transformer · FastAPI · MongoDB · Next.js App Router</span>
      </div>
    </footer>
  );
}
