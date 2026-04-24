import { useEffect, useRef } from 'react';
import { Mic, MicOff, RefreshCw, Radio, Waves } from 'lucide-react';

export default function MicrophonePanel({
  transcript,
  isRecording,
  onStartRecording,
  onStopRecording,
  onRefresh,
  isRefreshing,
}) {
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcript]);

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
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50">
            <Radio className="h-4 w-4 text-primary-600" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-surface-800">Transcript</h2>
            <p className="text-xs text-surface-400">
              {isRecording ? (
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent-rose animate-pulse" />
                  Recording in 30s chunks
                </span>
              ) : (
                'Ready to record'
              )}
            </p>
          </div>
        </div>

        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          className="rounded-lg p-2 text-surface-400 transition-all duration-200 hover:bg-primary-50 hover:text-primary-600 disabled:cursor-not-allowed disabled:opacity-40"
          title="Refresh transcript and suggestions"
        >
          <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div ref={scrollRef} className="scrollbar-thin flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {transcript.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-50">
              <Mic className="h-7 w-7 text-surface-300" />
            </div>
            <p className="text-sm font-medium text-surface-400">No transcript yet</p>
            <p className="mt-1 text-xs text-surface-300">
              Start recording to capture audio and transcribe with Groq Whisper
            </p>
          </div>
        ) : (
          transcript.map((chunk, index) => (
            <div
              key={`${chunk.timestamp}-${index}`}
              className="animate-fade-in-up"
              style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
            >
              <div className="rounded-2xl border border-surface-100 bg-surface-50/70 px-4 py-3">
                <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-surface-400">
                  <Waves className="h-3 w-3" />
                  <span>{formatTime(chunk.timestamp)}</span>
                </div>
                <p className="text-sm leading-relaxed text-surface-700">{chunk.text}</p>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-surface-100 bg-surface-50/50 px-5 py-4">
        <button
          onClick={isRecording ? onStopRecording : onStartRecording}
          className={`flex w-full items-center justify-center gap-3 rounded-2xl px-4 py-4 text-sm font-semibold transition-all duration-300 ${
            isRecording
              ? 'border border-accent-rose/20 bg-accent-rose/10 text-accent-rose hover:bg-accent-rose/20'
              : 'bg-primary-600 text-white shadow-lg shadow-primary-600/25 hover:bg-primary-700 hover:shadow-primary-600/40'
          }`}
        >
          {isRecording ? (
            <>
              <MicOff className="h-5 w-5" />
              Stop Recording
            </>
          ) : (
            <>
              <Mic className="h-5 w-5" />
              Start Recording
            </>
          )}
        </button>
      </div>
    </div>
  );
}
