import { useEffect, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { Brain, Download, Loader2, Settings as SettingsIcon } from 'lucide-react';
import MicrophonePanel from './components/MicrophonePanel';
import SuggestionsPanel from './components/SuggestionsPanel';
import ChatPanel from './components/ChatPanel';
import Settings from './components/Settings';
import ToastContainer from './components/ToastContainer';
import { DEFAULT_MEETING_CONFIG } from './config/meetingAssistantConfig';
import {
  convertToWav,
  flushCurrentChunk,
  getMicrophonePermissionState,
  getAudioChunks,
  requestMicrophonePermission,
  startRecording,
  stopRecording,
} from './services/audioService';
import { generateSuggestions, transcribeAudio } from './services/groqApi';
import { generateDetailedAnswer } from './services/detailedAnswerEngine';

const DEFAULT_CONFIG = {
  ...DEFAULT_MEETING_CONFIG,
  apiKey: import.meta.env.VITE_GROQ_API_KEY?.trim() || DEFAULT_MEETING_CONFIG.apiKey,
};

function loadConfig() {
  try {
    const saved = localStorage.getItem('twinmind_config');
    if (saved) {
      return { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
    }
  } catch {
    // ignore localStorage parse errors
  }

  return DEFAULT_CONFIG;
}

function requireConfiguredApiKey(config, addToast, openSettings, contextMessage = 'Please set your API key in Settings.') {
  if (config.apiKey) {
    return true;
  }

  addToast(contextMessage);
  openSettings(true);
  return false;
}

export default function App() {
  const [transcript, setTranscript] = useState([]);
  const [suggestionBatches, setSuggestionBatches] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [config, setConfig] = useState(loadConfig);
  const [isRecording, setIsRecording] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSuggestionsLoading, setIsSuggestionsLoading] = useState(false);
  const [isChatStreaming, setIsChatStreaming] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isTranscriptLoading, setIsTranscriptLoading] = useState(false);
  const [toasts, setToasts] = useState([]);

  const transcriptRef = useRef([]);
  const suggestionBatchesRef = useRef([]);
  const chatMessagesRef = useRef([]);
  const recordingLoopIdRef = useRef(0);
  const chunkProcessorRef = useRef(Promise.resolve());

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    suggestionBatchesRef.current = suggestionBatches;
  }, [suggestionBatches]);

  useEffect(() => {
    chatMessagesRef.current = chatMessages;
  }, [chatMessages]);

  const addToast = (message, type = 'error') => {
    const id = uuidv4();
    setToasts((prev) => [...prev, { id, message, type }]);
  };

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  };

  const handleSaveConfig = (nextConfig) => {
    setConfig(nextConfig);
    localStorage.setItem('twinmind_config', JSON.stringify(nextConfig));
    addToast('Settings saved', 'success');
  };

  const handleResetConfig = () => {
    setConfig(DEFAULT_CONFIG);
    localStorage.setItem('twinmind_config', JSON.stringify(DEFAULT_CONFIG));
    addToast('Settings reset to defaults', 'success');
    return DEFAULT_CONFIG;
  };

  const appendTranscriptEntry = (text, timestamp = new Date()) => {
    if (!text?.trim()) {
      return transcriptRef.current;
    }

    const nextTranscript = [
      ...transcriptRef.current,
      {
        text: text.trim(),
        timestamp,
      },
    ];

    transcriptRef.current = nextTranscript;
    setTranscript(nextTranscript);
    return nextTranscript;
  };

  const fetchSuggestions = async (transcriptSnapshot = transcriptRef.current) => {
    if (!requireConfiguredApiKey(
      config,
      addToast,
      setIsSettingsOpen,
      'Add your Groq API key in Settings to generate suggestions.',
    )) {
      return;
    }

    if (!transcriptSnapshot.length) {
      return;
    }

    setIsSuggestionsLoading(true);
    try {
      const previousSuggestions = suggestionBatchesRef.current.flatMap((batch) => batch.suggestions);
      const suggestions = await generateSuggestions(
        transcriptSnapshot,
        previousSuggestions,
        config.apiKey,
        config,
      );

      if (suggestions.length === 3) {
        const batch = {
          id: uuidv4(),
          timestamp: new Date(),
          suggestions: suggestions.map((suggestion) => ({
            id: suggestion.id || uuidv4(),
            type: suggestion.type,
            preview: suggestion.preview,
            query: suggestion.query,
          })),
        };

        const nextBatches = [batch, ...suggestionBatchesRef.current];
        suggestionBatchesRef.current = nextBatches;
        setSuggestionBatches(nextBatches);
      }
    } catch (error) {
      addToast(`Suggestions failed: ${error.message}`);
    } finally {
      setIsSuggestionsLoading(false);
    }
  };

  const processAudioBlob = async (audioBlob, { refreshSuggestions = true } = {}) => {
    if (!audioBlob || audioBlob.size === 0) {
      return transcriptRef.current;
    }

    if (!requireConfiguredApiKey(
      config,
      addToast,
      setIsSettingsOpen,
      'Add your Groq API key in Settings before transcribing audio.',
    )) {
      return transcriptRef.current;
    }

    setIsTranscriptLoading(true);
    try {
      const whisperReadyBlob = await convertToWav(audioBlob);
      const text = await transcribeAudio(whisperReadyBlob, config.apiKey);
      const nextTranscript = appendTranscriptEntry(text, new Date());

      if (refreshSuggestions && nextTranscript.length > 0) {
        await fetchSuggestions(nextTranscript);
      }

      return nextTranscript;
    } catch (error) {
      addToast(`Transcription failed: ${error.message}`);
      return transcriptRef.current;
    } finally {
      setIsTranscriptLoading(false);
    }
  };

  const queueAudioProcessing = (audioBlob, options) => {
    chunkProcessorRef.current = chunkProcessorRef.current
      .catch(() => undefined)
      .then(() => processAudioBlob(audioBlob, options));

    return chunkProcessorRef.current;
  };

  const runChunkLoop = async (loopId) => {
    try {
      for await (const chunk of getAudioChunks(30000)) {
        if (recordingLoopIdRef.current !== loopId) {
          break;
        }

        await queueAudioProcessing(chunk, { refreshSuggestions: true });
      }
    } catch (error) {
      addToast(`Recording failed: ${error.message}`);
      setIsRecording(false);
    }
  };

  const handleStartRecording = async () => {
    if (isRecording) {
      return;
    }

    try {
      const permissionState = await getMicrophonePermissionState();
      if (permissionState !== 'granted') {
        await requestMicrophonePermission();
      }

      await startRecording();
      setIsRecording(true);
      const nextLoopId = recordingLoopIdRef.current + 1;
      recordingLoopIdRef.current = nextLoopId;
      runChunkLoop(nextLoopId);
    } catch (error) {
      addToast(`Microphone error: ${error.message}`);
    }
  };

  const handleStopRecording = async () => {
    recordingLoopIdRef.current += 1;
    setIsRecording(false);

    try {
      const finalChunk = await stopRecording();
      await queueAudioProcessing(finalChunk, { refreshSuggestions: true });
    } catch (error) {
      addToast(`Unable to stop recording: ${error.message}`);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (isRecording) {
        const nextLoopId = recordingLoopIdRef.current + 1;
        recordingLoopIdRef.current = nextLoopId;
        const currentChunk = await flushCurrentChunk();
        if (currentChunk) {
          await queueAudioProcessing(currentChunk, { refreshSuggestions: true });
        } else {
          await fetchSuggestions();
        }
        runChunkLoop(nextLoopId);
      } else {
        await fetchSuggestions();
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSuggestionClick = async (suggestion) => {
    if (!requireConfiguredApiKey(
      config,
      addToast,
      setIsSettingsOpen,
      'Add your Groq API key in Settings to open detailed answers.',
    )) {
      return;
    }

    const userMessage = {
      id: uuidv4(),
      role: 'user',
      content: suggestion.query,
      timestamp: new Date(),
    };

    const assistantMessageId = uuidv4();
    const nextMessages = [
      ...chatMessagesRef.current,
      userMessage,
      {
        id: assistantMessageId,
        role: 'assistant',
        content: '',
        timestamp: new Date(),
      },
    ];

    chatMessagesRef.current = nextMessages;
    setChatMessages(nextMessages);
    setIsChatStreaming(true);

    try {
      let fullText = '';
      for await (const chunk of generateDetailedAnswer(suggestion, transcriptRef.current, config.apiKey, {
        systemPrompt: config.detailedPrompt,
        temperature: 0.6,
        maxTokens: 1500,
      })) {
        fullText += chunk;
        const updatedMessages = chatMessagesRef.current.map((message) =>
          message.id === assistantMessageId
            ? { ...message, content: fullText }
            : message,
        );
        chatMessagesRef.current = updatedMessages;
        setChatMessages(updatedMessages);
      }
    } catch (error) {
      addToast(`Failed to get answer: ${error.message}`);
      const updatedMessages = chatMessagesRef.current.map((message) =>
        message.id === assistantMessageId
          ? { ...message, content: 'Sorry, I encountered an error. Please try again.' }
          : message,
      );
      chatMessagesRef.current = updatedMessages;
      setChatMessages(updatedMessages);
    } finally {
      setIsChatStreaming(false);
    }
  };

  const handleSendMessage = async (message) => {
    if (!requireConfiguredApiKey(
      config,
      addToast,
      setIsSettingsOpen,
      'Add your Groq API key in Settings to use chat.',
    )) {
      return;
    }

    const userMessage = {
      id: uuidv4(),
      role: 'user',
      content: message,
      timestamp: new Date(),
    };

    const assistantMessageId = uuidv4();
    const nextMessages = [
      ...chatMessagesRef.current,
      userMessage,
      {
        id: assistantMessageId,
        role: 'assistant',
        content: '',
        timestamp: new Date(),
      },
    ];

    chatMessagesRef.current = nextMessages;
    setChatMessages(nextMessages);
    setIsChatStreaming(true);

    try {
      let fullText = '';
      for await (const chunk of generateDetailedAnswer(message, transcriptRef.current, config.apiKey, {
        systemPrompt: config.chatPrompt,
        temperature: 0.6,
        maxTokens: 1500,
      })) {
        fullText += chunk;
        const updatedMessages = chatMessagesRef.current.map((chatMessage) =>
          chatMessage.id === assistantMessageId
            ? { ...chatMessage, content: fullText }
            : chatMessage,
        );
        chatMessagesRef.current = updatedMessages;
        setChatMessages(updatedMessages);
      }
    } catch (error) {
      addToast(`Chat error: ${error.message}`);
      const updatedMessages = chatMessagesRef.current.map((chatMessage) =>
        chatMessage.id === assistantMessageId
          ? { ...chatMessage, content: 'Sorry, I encountered an error. Please try again.' }
          : chatMessage,
      );
      chatMessagesRef.current = updatedMessages;
      setChatMessages(updatedMessages);
    } finally {
      setIsChatStreaming(false);
    }
  };

  const handleExport = () => {
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      transcript: transcriptRef.current,
      suggestionBatches: suggestionBatchesRef.current,
      chatMessages: chatMessagesRef.current,
      config: {
        ...config,
        apiKey: config.apiKey ? '[redacted]' : '',
      },
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `twinmind-session-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    addToast('Session exported', 'success');
  };

  useEffect(() => {
    return () => {
      recordingLoopIdRef.current += 1;
      stopRecording().catch(() => undefined);
    };
  }, []);

  const statusText = isRecording
    ? 'Recording live'
    : transcript.length > 0
      ? 'Ready to resume'
      : 'Ready to start';

  return (
    <div className="h-screen w-screen overflow-hidden bg-surface-50">
      <div className="flex h-full flex-col">
        <header className="shrink-0 border-b border-surface-100 bg-white/90 px-6 py-4 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-500 via-accent-teal to-primary-700 shadow-lg shadow-primary-500/20">
                <Brain className="h-5 w-5 text-white" />
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-surface-800">TwinMind</h1>
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-surface-400">
                  Live Meeting Suggestions
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-surface-500">
              <div className="rounded-full border border-surface-200 bg-surface-50 px-3 py-1.5 font-medium">
                {statusText}
              </div>
              {(isTranscriptLoading || isSuggestionsLoading || isChatStreaming) && (
                <div className="flex items-center gap-2 rounded-full border border-surface-200 bg-white px-3 py-1.5 font-medium text-surface-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Working
                </div>
              )}
              <button
                onClick={handleExport}
                className="flex items-center gap-2 rounded-xl px-3.5 py-2 font-medium text-surface-500 transition-all hover:bg-surface-100 hover:text-surface-700"
                title="Export session"
              >
                <Download className="h-4 w-4" />
                <span className="hidden sm:inline">Export</span>
              </button>
              <button
                onClick={() => setIsSettingsOpen(true)}
                className="flex items-center gap-2 rounded-xl px-3.5 py-2 font-medium text-surface-500 transition-all hover:bg-surface-100 hover:text-surface-700"
                title="Settings"
              >
                <SettingsIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Settings</span>
              </button>
            </div>
          </div>
        </header>

        <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[1.1fr_0.9fr_1fr]">
          <MicrophonePanel
            transcript={transcript}
            isRecording={isRecording}
            isRefreshing={isRefreshing || isTranscriptLoading}
            onStartRecording={handleStartRecording}
            onStopRecording={handleStopRecording}
            onRefresh={handleRefresh}
          />
          <SuggestionsPanel
            suggestionBatches={suggestionBatches}
            onSuggestionClick={handleSuggestionClick}
            isLoading={isSuggestionsLoading}
          />
          <ChatPanel
            messages={chatMessages}
            onSendMessage={handleSendMessage}
            isStreaming={isChatStreaming}
          />
        </main>

        {isSettingsOpen && (
          <Settings
            key={JSON.stringify(config)}
            config={config}
            onSave={handleSaveConfig}
            onReset={handleResetConfig}
            onClose={() => setIsSettingsOpen(false)}
            isOpen={isSettingsOpen}
          />
        )}

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    </div>
  );
}
