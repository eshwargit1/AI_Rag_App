import { useEffect, useState } from 'react'
import { useWorkspace } from '../context/useWorkspace'
import Icon from './Icon'

const PIPELINE_STEPS = [
  'Text Extracted',
  'Chunking',
  'Generating Embeddings...',
  'Vector DB Index',
]

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return null
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function UploadProcessPopup() {
  const { uploadProcess, dismissUploadProcess } = useWorkspace()
  const [stageTick, setStageTick] = useState(0)

  const phase = uploadProcess?.phase

  useEffect(() => {
    if (phase !== 'processing') return
    const interval = setInterval(() => {
      setStageTick((prev) => (prev < 4 ? prev + 1 : prev))
    }, 650)
    return () => clearInterval(interval)
  }, [phase])

  useEffect(() => {
    if (phase !== 'done') return
    const timer = setTimeout(dismissUploadProcess, 1800)
    return () => clearTimeout(timer)
  }, [phase, dismissUploadProcess])

  if (!uploadProcess) return null

  const { title, detail, filename, size, count, pages } = uploadProcess
  const isProcessing = phase === 'processing'
  const isDone = phase === 'done'
  const isError = phase === 'error'

  // Keep active processing progressing realistically to step 3 ("Generating Embeddings...") until backend finishes
  const activeStep = isDone
    ? PIPELINE_STEPS.length
    : Math.min(stageTick, 2)

  const percent = isDone
    ? 100
    : isError
      ? 100
      : [24, 46, 68, 78, 86][stageTick] ?? 68

  const stageSummary = isDone
    ? 'Indexing complete — ready for chat'
    : isError
      ? detail || 'Failed to index document.'
      : stageTick === 0
        ? 'Extracting PDF text...'
        : stageTick === 1
          ? 'Chunking document passages...'
          : 'Extracting & embedding text...'

  const formattedSize = formatSize(size)
  const metaParts = [
    formattedSize,
    pages ? `${pages} ${pages === 1 ? 'page' : 'pages'}` : null,
  ].filter(Boolean)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Indexing Queue"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-xs dark:bg-black/60"
    >
      <div className="w-full max-w-[440px] rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xl dark:border-slate-700/80 dark:bg-[#111420]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="m-0 text-base font-bold tracking-tight text-[#11131c] dark:text-white">
              Indexing Queue
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                isDone
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : isError
                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {isDone
                ? 'Ready'
                : isError
                  ? 'Failed'
                  : `${count || 1} processing`}
            </span>
          </div>

          <button
            type="button"
            onClick={dismissUploadProcess}
            aria-label="Close status"
            className="grid size-7 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <Icon name="close" size={14} />
          </button>
        </div>

        {/* Inner Progress Card */}
        <div className="mt-4 rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#0d1019]">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-[#161a29] dark:text-slate-300">
              <Icon name="file" size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p
                className="m-0 truncate text-sm font-bold text-[#11131c] dark:text-white"
                title={filename || title}
              >
                {filename || title}
              </p>
              <p className="mb-0 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {metaParts.length ? metaParts.join(' · ') : 'Preparing document'}
              </p>
            </div>
          </div>

          {/* Progress Text & Bar */}
          <div className="mt-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span
                className={`truncate font-medium ${
                  isError
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {stageSummary}
              </span>
              <span className="shrink-0 font-semibold text-[#11131c] tabular-nums dark:text-slate-200">
                {percent}%
              </span>
            </div>

            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                style={{ width: `${percent}%` }}
                className={`h-full rounded-full transition-all duration-500 ease-out ${
                  isDone
                    ? 'bg-emerald-500'
                    : isError
                      ? 'bg-rose-500'
                      : 'bg-gradient-to-r from-[#4f46e5] via-[#6366f1] to-[#7c3aed]'
                }`}
              />
            </div>
          </div>

          {/* 4-Step Pipeline Timeline */}
          <div className="mt-4 space-y-0">
            {PIPELINE_STEPS.map((stepLabel, index) => {
              const stepCompleted = isDone || index < activeStep
              const stepCurrent = !isDone && index === activeStep
              const stepError = isError && stepCurrent
              const isLast = index === PIPELINE_STEPS.length - 1

              const label =
                isDone && index === 2 ? 'Embeddings Generated' : stepLabel

              return (
                <div key={stepLabel} className="flex items-stretch">
                  {/* Left Timeline Marker & Connector */}
                  <div className="flex w-5 shrink-0 flex-col items-center">
                    <div className="flex h-7 items-center justify-center">
                      {stepCompleted ? (
                        <span className="grid size-4.5 place-items-center rounded-full bg-emerald-500 text-white">
                          <Icon name="check" size={10} strokeWidth={2.5} />
                        </span>
                      ) : stepError ? (
                        <span className="grid size-4.5 place-items-center rounded-full bg-rose-500 text-white">
                          <Icon name="close" size={10} strokeWidth={2.5} />
                        </span>
                      ) : stepCurrent && isProcessing ? (
                        <span className="grid size-4.5 place-items-center rounded-full bg-indigo-100 dark:bg-indigo-500/25">
                          <span className="size-2.5 animate-pulse rounded-full bg-[#4f46e5] shadow-[0_0_8px_rgba(79,70,229,0.7)] dark:bg-indigo-400" />
                        </span>
                      ) : (
                        <span className="size-4.5 rounded-full border-2 border-slate-300 bg-white dark:border-slate-600 dark:bg-[#0d1019]" />
                      )}
                    </div>
                    {!isLast && (
                      <div
                        className={`h-3.5 w-0.5 rounded-full ${
                          stepCompleted
                            ? 'bg-emerald-400 dark:bg-emerald-500/70'
                            : stepCurrent && isProcessing
                              ? 'bg-indigo-300 dark:bg-indigo-500/60'
                              : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    )}
                  </div>

                  {/* Step Pill */}
                  <div className="flex h-7 items-center pl-2.5">
                    <span
                      className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs transition-all duration-300 ${
                        stepCompleted
                          ? 'border-emerald-200 bg-emerald-50 font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : stepError
                            ? 'border-rose-200 bg-rose-50 font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
                            : stepCurrent && isProcessing
                              ? 'border-indigo-300 bg-indigo-50/90 font-semibold text-[#3730a3] shadow-sm shadow-indigo-500/15 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200'
                              : 'border-slate-200 bg-white font-medium text-slate-500 dark:border-slate-700 dark:bg-[#141824] dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
