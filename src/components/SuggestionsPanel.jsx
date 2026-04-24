import {
  BadgeCheck,
  ChevronRight,
  HelpCircle,
  Lightbulb,
  Loader2,
  MessageCircleQuestion,
  ShieldAlert,
} from 'lucide-react';

const typeConfig = {
  question: {
    icon: HelpCircle,
    label: 'Question',
    bg: 'bg-primary-50',
    hover: 'hover:bg-primary-50',
    border: 'border-primary-100',
    badge: 'bg-primary-50 text-primary-700',
  },
  talking_point: {
    icon: Lightbulb,
    label: 'Talking Point',
    bg: 'bg-amber-50',
    hover: 'hover:bg-amber-50',
    border: 'border-amber-100',
    badge: 'bg-amber-50 text-amber-700',
  },
  answer: {
    icon: BadgeCheck,
    label: 'Answer',
    bg: 'bg-emerald-50',
    hover: 'hover:bg-emerald-50',
    border: 'border-emerald-100',
    badge: 'bg-emerald-50 text-emerald-700',
  },
  fact_check: {
    icon: ShieldAlert,
    label: 'Fact Check',
    bg: 'bg-rose-50',
    hover: 'hover:bg-rose-50',
    border: 'border-rose-100',
    badge: 'bg-rose-50 text-rose-700',
  },
  clarification: {
    icon: MessageCircleQuestion,
    label: 'Clarification',
    bg: 'bg-violet-50',
    hover: 'hover:bg-violet-50',
    border: 'border-violet-100',
    badge: 'bg-violet-50 text-violet-700',
  },
};

function SuggestionCard({ suggestion, onClick }) {
  const config = typeConfig[suggestion.type] || typeConfig.question;
  const Icon = config.icon;

  return (
    <button
      onClick={() => onClick(suggestion)}
      className={`group w-full cursor-pointer rounded-xl border ${config.border} ${config.bg}/30 p-4 text-left transition-all duration-200 ${config.hover} hover:shadow-sm`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-2">
            <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${config.badge}`}>
              <Icon className="h-3 w-3" />
              {config.label}
            </span>
            <span className="text-[10px] font-medium text-surface-300">Click for expanded answer</span>
          </div>
          <p className="text-sm leading-relaxed text-surface-700">{suggestion.preview}</p>
        </div>
        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-surface-300 transition-all group-hover:translate-x-0.5 group-hover:text-surface-500" />
      </div>
    </button>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-xl border border-surface-100 bg-surface-50/50 p-4">
      <div className="mb-3 flex items-center gap-2">
        <div className="animate-shimmer h-4 w-20 rounded-md" />
      </div>
      <div className="space-y-2">
        <div className="animate-shimmer h-3 w-full rounded" />
        <div className="animate-shimmer h-3 w-3/4 rounded" />
      </div>
    </div>
  );
}

export default function SuggestionsPanel({ suggestionBatches, onSuggestionClick, isLoading }) {
  const formatTime = (timestamp) => {
    const value = new Date(timestamp);
    return value.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-surface-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-surface-100 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-violet/10">
            <Lightbulb className="h-4 w-4 text-accent-violet" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-surface-800">Suggestions</h2>
            <p className="text-xs text-surface-400">
              {isLoading ? 'Generating...' : `${suggestionBatches.length} batch${suggestionBatches.length !== 1 ? 'es' : ''}`}
            </p>
          </div>
        </div>

        {isLoading && <Loader2 className="h-4 w-4 animate-spin text-accent-violet" />}
      </div>

      <div className="scrollbar-thin flex-1 space-y-6 overflow-y-auto px-5 py-4">
        {isLoading && suggestionBatches.length === 0 && (
          <div className="animate-fade-in-up space-y-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        )}

        {suggestionBatches.length === 0 && !isLoading ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-50">
              <Lightbulb className="h-7 w-7 text-surface-300" />
            </div>
            <p className="text-sm font-medium text-surface-400">No suggestions yet</p>
            <p className="mt-1 text-xs text-surface-300">Record a meeting and fresh suggestions will appear here</p>
          </div>
        ) : (
          suggestionBatches.map((batch, batchIndex) => (
            <div
              key={batch.id}
              className="animate-fade-in-up"
              style={{ animationDelay: `${batchIndex * 50}ms` }}
            >
              <div className="mb-3 flex items-center gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-surface-300">
                  {formatTime(batch.timestamp)}
                </span>
                <span className="text-[10px] text-surface-300">{batch.suggestions.length} suggestions</span>
                <div className="h-px flex-1 bg-surface-100" />
              </div>

              <div className="space-y-2.5">
                {batch.suggestions.map((suggestion) => (
                  <SuggestionCard
                    key={suggestion.id}
                    suggestion={suggestion}
                    onClick={onSuggestionClick}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
