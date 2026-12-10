"use client";

import React, { useMemo, useState } from "react";

interface AttentionHeatmapProps {
  tokens: string[];
  attentionMatrix: number[][][]; // (n_heads, T, T)
}

function formatToken(tok: string): string {
  return tok.replace(/Ġ/g, "·").replace(/Ċ/g, "↵");
}

export function AttentionHeatmap({ tokens, attentionMatrix }: AttentionHeatmapProps) {
  const nHeads = attentionMatrix.length;
  const [selectedHead, setSelectedHead] = useState(0);
  const [hovered, setHovered] = useState<{ q: number; k: number; w: number } | null>(null);

  const safeHead = Math.min(selectedHead, Math.max(0, nHeads - 1));
  const maxTokens = Math.min(tokens.length, 48);
  const visibleTokens = useMemo(() => tokens.slice(0, maxTokens), [tokens, maxTokens]);
  const headWeights = attentionMatrix[safeHead] || [];

  const cellSize = visibleTokens.length > 32 ? 15 : 20;
  const labelWidth = 78;
  const topPadding = 76;
  const svgWidth = labelWidth + visibleTokens.length * cellSize + 16;
  const svgHeight = topPadding + visibleTokens.length * cellSize + 16;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-slate-500">Attention Head:</span>
          {Array.from({ length: nHeads }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setSelectedHead(idx)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                safeHead === idx
                  ? "bg-emerald-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white"
              }`}
            >
              Head {idx}
            </button>
          ))}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700">
          {hovered ? (
            <span>
              Query <strong className="text-emerald-700">{formatToken(visibleTokens[hovered.q])}</strong>
              {" -> "}
              Key <strong className="text-sky-700">{formatToken(visibleTokens[hovered.k])}</strong>:{" "}
              <strong className="text-slate-900">{(hovered.w * 100).toFixed(1)}%</strong>
            </span>
          ) : (
            <span className="text-slate-500">Hover any lower-triangular cell to inspect weight</span>
          )}
        </div>
      </div>

      {tokens.length > maxTokens && (
        <p className="text-xs text-slate-500">
          Showing the first {maxTokens} of {tokens.length} sequence tokens for legibility.
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <svg width={svgWidth} height={svgHeight} className="block select-none">
          {visibleTokens.map((tok, kIdx) => (
            <text
              key={`col-${kIdx}`}
              x={labelWidth + kIdx * cellSize + cellSize / 2}
              y={topPadding - 8}
              fill="#475569"
              fontSize="10"
              fontFamily="monospace"
              textAnchor="start"
              transform={`rotate(-55, ${labelWidth + kIdx * cellSize + cellSize / 2}, ${topPadding - 8})`}
            >
              {formatToken(tok)}
            </text>
          ))}

          {visibleTokens.map((tok, qIdx) => {
            const row = headWeights[qIdx] || [];
            return (
              <g key={`row-${qIdx}`}>
                <text
                  x={labelWidth - 8}
                  y={topPadding + qIdx * cellSize + cellSize * 0.72}
                  fill="#334155"
                  fontSize="10"
                  fontFamily="monospace"
                  textAnchor="end"
                >
                  {formatToken(tok)}
                </text>
                {visibleTokens.map((_, kIdx) => {
                  const isMasked = kIdx > qIdx;
                  const weight = isMasked ? 0 : row[kIdx] ?? 0;
                  const alpha = isMasked ? 1 : Math.min(1, 0.08 + Math.pow(weight, 0.65) * 0.92);
                  return (
                    <rect
                      key={`cell-${qIdx}-${kIdx}`}
                      x={labelWidth + kIdx * cellSize}
                      y={topPadding + qIdx * cellSize}
                      width={cellSize - 1.5}
                      height={cellSize - 1.5}
                      rx={2}
                      fill={isMasked ? "#e2e8f0" : `rgba(5, 150, 105, ${alpha.toFixed(3)})`}
                      stroke={
                        hovered && hovered.q === qIdx && hovered.k === kIdx
                          ? "#0f172a"
                          : "transparent"
                      }
                      strokeWidth={1.2}
                      onMouseEnter={() => {
                        if (!isMasked) setHovered({ q: qIdx, k: kIdx, w: weight });
                      }}
                      onMouseLeave={() => setHovered(null)}
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
