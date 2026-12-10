"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Wrench,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TokenInfo, TokenTraceStep } from "@/lib/types";

interface TokenProbabilityVisualizerProps {
  promptTokens: TokenInfo[];
  tokenTrace: TokenTraceStep[];
  modelVersion: string;
  architecture?: Record<string, number> | null;
  finalAnswer: string;
  confidence: number;
  autoPlay?: boolean;
}

const SPEED_PRESETS = [
  { label: "0.2×", value: 0.2 },
  { label: "0.5×", value: 0.5 },
  { label: "1×", value: 1 },
  { label: "2×", value: 2 },
] as const;

const BASE_STEP_MS = 750;

function formatToken(display: string, raw?: string): string {
  if (!display) return raw || "∅";
  return display.replace(/^ /, "␣").replace(/\n/g, "↵").replace(/\t/g, "⇥");
}

function getTokenChipClasses(segment: string, isActive: boolean): string {
  if (isActive) {
    if (segment === "obs") {
      return "border-indigo-400 bg-indigo-100 text-indigo-950 ring-2 ring-indigo-300 font-semibold";
    }
    if (segment === "call") {
      return "border-sky-400 bg-sky-100 text-sky-950 ring-2 ring-sky-300 font-semibold";
    }
    return "border-emerald-500 bg-emerald-100 text-emerald-950 ring-2 ring-emerald-300 font-semibold";
  }

  switch (segment) {
    case "call":
      return "border-sky-200 bg-sky-50 text-sky-900 hover:border-sky-300";
    case "obs":
      return "border-indigo-200 bg-indigo-50 text-indigo-900 hover:border-indigo-300";
    case "ans":
      return "border-emerald-200 bg-emerald-50 text-emerald-900 hover:border-emerald-300";
    case "eos":
      return "border-amber-200 bg-amber-50 text-amber-900 hover:border-amber-300";
    default:
      return "border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300";
  }
}

export function TokenProbabilityVisualizer({
  promptTokens,
  tokenTrace,
  finalAnswer,
  autoPlay = true,
}: TokenProbabilityVisualizerProps) {
  const totalSteps = tokenTrace.length;
  const [currentStep, setCurrentStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(autoPlay && totalSteps > 1);
  const [speed, setSpeed] = useState<number>(0.5);

  const activeTokenRef = useRef<HTMLButtonElement | null>(null);
  const streamContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCurrentStep(0);
    setIsPlaying(autoPlay && tokenTrace.length > 1);
  }, [tokenTrace, autoPlay]);

  const safeStepIdx = Math.min(currentStep, Math.max(0, totalSteps - 1));
  const activeStep: TokenTraceStep | undefined = tokenTrace[safeStepIdx];

  const stepDelayMs = Math.max(150, Math.round(BASE_STEP_MS / speed));
  const barTransitionMs = Math.min(400, Math.max(100, Math.round(stepDelayMs * 0.45)));

  // Step timer
  useEffect(() => {
    if (!isPlaying || totalSteps === 0) return;
    if (safeStepIdx >= totalSteps - 1) {
      setIsPlaying(false);
      return;
    }

    const dwell = activeStep?.kind === "tool_injection" ? Math.round(stepDelayMs * 1.4) : stepDelayMs;
    const timer = window.setTimeout(() => {
      setCurrentStep((prev) => {
        const next = prev + 1;
        if (next >= totalSteps - 1) setIsPlaying(false);
        return Math.min(next, totalSteps - 1);
      });
    }, dwell);

    return () => window.clearTimeout(timer);
  }, [isPlaying, safeStepIdx, totalSteps, stepDelayMs, activeStep?.kind]);

  useEffect(() => {
    if (activeTokenRef.current && streamContainerRef.current) {
      activeTokenRef.current.scrollIntoView({
        behavior: speed > 1.5 ? "auto" : "smooth",
        block: "nearest",
        inline: "nearest",
      });
    }
  }, [safeStepIdx, speed]);

  const handlePlayPause = useCallback(() => {
    if (totalSteps === 0) return;
    if (!isPlaying && safeStepIdx >= totalSteps - 1) {
      setCurrentStep(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((prev) => !prev);
    }
  }, [isPlaying, safeStepIdx, totalSteps]);

  const handlePrev = useCallback(() => {
    setIsPlaying(false);
    setCurrentStep((prev) => Math.max(0, prev - 1));
  }, []);

  const handleNext = useCallback(() => {
    setIsPlaying(false);
    setCurrentStep((prev) => Math.min(Math.max(0, totalSteps - 1), prev + 1));
  }, [totalSteps]);

  const handleReset = useCallback(() => {
    setCurrentStep(0);
    setIsPlaying(totalSteps > 1);
  }, [totalSteps]);

  const handleSeek = useCallback(
    (idx: number) => {
      setIsPlaying(false);
      setCurrentStep(Math.max(0, Math.min(totalSteps - 1, idx)));
    },
    [totalSteps]
  );

  // Keyboard shortcuts: Space to pause/play, Left/Right to step
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        handlePlayPause();
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlePlayPause, handlePrev, handleNext]);

  // Simple 1-line confidence graph data
  const graphData = useMemo(() => {
    return tokenTrace.map((step, idx) => {
      if (step.kind === "tool_injection") {
        return {
          step: idx + 1,
          token: "<obs>",
          prob: 100,
          isTool: true,
        };
      }
      return {
        step: idx + 1,
        token: formatToken(step.chosen_display || "", step.chosen_token || ""),
        prob: Number(((step.chosen_prob ?? 0) * 100).toFixed(1)),
        isTool: false,
      };
    });
  }, [tokenTrace]);

  if (!tokenTrace.length) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Run a prompt to see next-token predictions.
      </div>
    );
  }

  const promptText = promptTokens
    .map((t) => (t.display === "<usr>" ? "" : t.display))
    .join("")
    .trim();

  return (
    <div className="space-y-5 text-slate-900">
      {/* 1. Simple Playback & Speed Controls */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Play / Pause / Step */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePlayPause}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                isPlaying
                  ? "bg-amber-500 text-white hover:bg-amber-600"
                  : "bg-emerald-600 text-white hover:bg-emerald-700"
              }`}
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {isPlaying ? "Pause" : safeStepIdx >= totalSteps - 1 ? "Replay" : "Play"}
            </button>

            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={handlePrev}
                disabled={safeStepIdx === 0}
                title="Previous step"
                className="rounded-lg p-1.5 text-slate-600 transition hover:bg-white hover:text-slate-900 disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[80px] px-2 text-center font-mono text-xs font-semibold text-slate-700 tabular-nums">
                Step {safeStepIdx + 1} / {totalSteps}
              </span>
              <button
                type="button"
                onClick={handleNext}
                disabled={safeStepIdx >= totalSteps - 1}
                title="Next step"
                className="rounded-lg p-1.5 text-slate-600 transition hover:bg-white hover:text-slate-900 disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleReset}
              title="Restart animation"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          {/* Speed Control */}
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-medium text-slate-500">Speed</span>
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              {SPEED_PRESETS.map((p) => {
                const active = Math.abs(speed - p.value) < 0.03;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setSpeed(p.value)}
                    className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold transition ${
                      active
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:bg-white hover:text-slate-900"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <input
              type="range"
              min={0.1}
              max={3}
              step={0.1}
              value={speed}
              aria-label="Animation speed"
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="h-1.5 w-24 cursor-pointer accent-emerald-600"
            />
            <span className="min-w-[54px] font-mono text-xs text-slate-500 tabular-nums">
              {speed.toFixed(1)}×
            </span>
          </div>
        </div>

        {/* Clean Step Scrubber */}
        <div className="mt-3.5">
          <input
            type="range"
            min={0}
            max={Math.max(0, totalSteps - 1)}
            step={1}
            value={safeStepIdx}
            aria-label="Scrub through generation steps"
            onChange={(e) => handleSeek(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer rounded-lg bg-slate-200 accent-emerald-600"
          />
        </div>
      </div>

      {/* 2. Generated Sequence (GPT-2 Style Token Stream) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Generated Tokens</h3>
          <span className="text-xs text-slate-400">Click any token to pause &amp; inspect</span>
        </div>

        <div
          ref={streamContainerRef}
          className="flex max-h-44 flex-wrap items-center gap-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 font-mono text-xs leading-relaxed"
        >
          {/* User Prompt */}
          <span className="mr-1 rounded-lg bg-slate-200/80 px-2.5 py-1 font-sans text-xs font-medium text-slate-700">
            {promptText}
          </span>

          {/* Revealed Generated Tokens */}
          {tokenTrace.slice(0, safeStepIdx + 1).map((step, idx) => {
            const isActive = idx === safeStepIdx;
            if (step.kind === "tool_injection") {
              return (
                <button
                  key={`tok-${idx}`}
                  ref={isActive ? activeTokenRef : null}
                  type="button"
                  onClick={() => handleSeek(idx)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 transition-all ${getTokenChipClasses(
                    "obs",
                    isActive
                  )}`}
                >
                  <Wrench className="h-3 w-3 shrink-0" />
                  <span>{step.tool_obs}</span>
                </button>
              );
            }

            return (
              <button
                key={`tok-${idx}`}
                ref={isActive ? activeTokenRef : null}
                type="button"
                onClick={() => handleSeek(idx)}
                className={`rounded-lg border px-2 py-1 transition-all ${getTokenChipClasses(
                  step.segment,
                  isActive
                )}`}
              >
                {formatToken(step.chosen_display || "", step.chosen_token || "")}
              </button>
            );
          })}

          {safeStepIdx < totalSteps - 1 && (
            <span
              className="inline-block h-5 w-1.5 animate-pulse rounded-sm bg-emerald-600"
              aria-hidden="true"
            />
          )}
        </div>

        {safeStepIdx >= totalSteps - 1 && finalAnswer && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-sm text-emerald-950">
            <span className="font-semibold text-emerald-700">Answer: </span>
            {finalAnswer}
          </div>
        )}
      </div>

      {/* 3. Next 5 Token Probabilities (Clean Animated Bars) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Next 5 Token Probabilities — Step {safeStepIdx + 1}
            </h3>
            <p className="text-xs text-slate-500">
              {activeStep?.kind === "tool_injection"
                ? "Python tool executed and injected its exact result into the sequence."
                : "Top 5 most likely next tokens predicted by the model at this step."}
            </p>
          </div>
          {activeStep?.kind === "model" && (
            <span className="rounded-full bg-emerald-50 px-3 py-1 font-mono text-xs font-semibold text-emerald-700">
              Chosen: {formatToken(activeStep.chosen_display || "", activeStep.chosen_token || "")} (
              {((activeStep.chosen_prob ?? 0) * 100).toFixed(1)}%)
            </span>
          )}
        </div>

        {activeStep?.kind === "tool_injection" ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                <Wrench className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-semibold text-indigo-900">Python Tool Execution</p>
                <p className="mt-0.5 font-mono text-xs text-slate-700">
                  {activeStep.tool_call} →{" "}
                  <strong className="text-indigo-800">{activeStep.tool_obs}</strong>
                </p>
              </div>
            </div>
            <span className="rounded-full bg-white px-3 py-1 font-mono text-xs font-semibold text-indigo-700 shadow-xs">
              Exact Result (100%)
            </span>
          </div>
        ) : (
          <div className="space-y-3">
            {(activeStep?.top_k ?? []).map((cand, idx) => {
              const pct = cand.prob * 100;
              const isWinner = idx === 0;
              const widthPct = Math.max(pct > 0 ? 1 : 0, Math.min(100, pct));

              return (
                <div
                  key={`cand-${cand.rank}`}
                  className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                    isWinner
                      ? "border-emerald-300 bg-emerald-50/60"
                      : "border-slate-200/80 bg-slate-50/40"
                  }`}
                >
                  {/* Rank */}
                  <span
                    className={`w-6 text-center font-mono text-xs font-bold ${
                      isWinner ? "text-emerald-700" : "text-slate-400"
                    }`}
                  >
                    #{cand.rank}
                  </span>

                  {/* Token Pill */}
                  <span
                    className={`min-w-[84px] max-w-[120px] truncate rounded-lg border px-2.5 py-1 text-center font-mono text-xs font-semibold ${
                      isWinner
                        ? "border-emerald-300 bg-white text-emerald-950"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                    title={cand.display || cand.token}
                  >
                    {formatToken(cand.display, cand.token)}
                  </span>

                  {/* Smooth Progress Bar */}
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className={`h-full rounded-full transition-[width] ease-out ${
                        isWinner ? "bg-emerald-500" : "bg-sky-400"
                      }`}
                      style={{
                        width: `${widthPct}%`,
                        transitionDuration: `${barTransitionMs}ms`,
                      }}
                    />
                  </div>

                  {/* Percentage */}
                  <span
                    className={`min-w-[66px] text-right font-mono text-sm font-bold tabular-nums ${
                      isWinner ? "text-emerald-700" : "text-slate-600"
                    }`}
                  >
                    {pct >= 0.1 ? `${pct.toFixed(1)}%` : `${pct.toFixed(2)}%`}
                  </span>

                  {/* Selected check */}
                  <span className="w-5 flex justify-center">
                    {isWinner && <Check className="h-4 w-4 text-emerald-600" />}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Simple Step-by-Step Probability Graph */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Chosen Token Probability Over Steps
            </h3>
            <p className="text-xs text-slate-500">
              Click any point on the graph to jump to that step.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500">
            Current: Step {safeStepIdx + 1}
          </span>
        </div>

        <div className="h-[190px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={graphData}
              margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
              onClick={(state) => {
                if (state && typeof state.activeTooltipIndex === "number") {
                  handleSeek(state.activeTooltipIndex);
                }
              }}
            >
              <defs>
                <linearGradient id="lightProbFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="step"
                tick={{ fill: "#64748b", fontSize: 11 }}
                axisLine={{ stroke: "#cbd5e1" }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                ticks={[0, 50, 100]}
                tickFormatter={(v) => `${v}%`}
                tick={{ fill: "#64748b", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#ffffff",
                  borderColor: "#e2e8f0",
                  borderRadius: "10px",
                  fontSize: "12px",
                  color: "#0f172a",
                  boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
                }}
                labelFormatter={(stepNum) => {
                  const row = graphData[Number(stepNum) - 1];
                  return row ? `Step ${stepNum} · "${row.token}"` : `Step ${stepNum}`;
                }}
                formatter={(value: unknown) => [`${Number(value).toFixed(1)}%`, "Probability"]}
              />
              <ReferenceLine
                x={safeStepIdx + 1}
                stroke="#0f172a"
                strokeWidth={1.5}
                strokeDasharray="3 3"
              />
              <Area
                type="monotone"
                dataKey="prob"
                stroke="#059669"
                strokeWidth={2}
                fill="url(#lightProbFill)"
                isAnimationActive={false}
                dot={{ r: 2.5, fill: "#059669", strokeWidth: 0 }}
                activeDot={{ r: 5, fill: "#10b981", stroke: "#ffffff", strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
