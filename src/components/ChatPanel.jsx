import { useEffect, useRef, useState } from 'react';
import { Bot, MessageSquare, Send, User } from 'lucide-react';

function TypingIndicator() {
  return (
    <div className="flex items-center gap-1 px-3 py-2">
      <div className="animate-pulse-dot h-1.5 w-1.5 rounded-full bg-surface-400" />
      <div className="animate-pulse-dot-delay-1 h-1.5 w-1.5 rounded-full bg-surface-400" />
      <div className="animate-pulse-dot-delay-2 h-1.5 w-1.5 rounded-full bg-surface-400" />
    </div>
  );
}

function MessageBubble({ message }) {
  const isUser = message.role === 'user';

  return (
    <div className={`animate-fade-in-up flex items-end gap-2 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
        isUser ? 'bg-primary-100' : 'bg-accent-violet/10'
      }`}>
        {isUser ? (
          <User className="h-3 w-3 text-primary-600" />
        ) : (
          <Bot className="h-3 w-3 text-accent-violet" />
        )}
      </div>
      <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
        isUser
          ? 'rounded-br-md bg-primary-600 text-white'
          : 'rounded-bl-md bg-surface-100 text-surface-700'
      }`}>
        <p className="whitespace-pre-wrap break-words">{message.content}</p>
      </div>
    </div>
  );
}

export default function ChatPanel({ messages, onSendMessage, isStreaming }) {
  const [input, setInput] = useState('');
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isStreaming]);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!input.trim() || isStreaming) {
      return;
    }

    onSendMessage(input.trim());
    setInput('');
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSubmit(event);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-surface-200 bg-white shadow-sm">
      <div className="flex items-center gap-2.5 border-b border-surface-100 px-5 py-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-teal/10">
          <MessageSquare className="h-4 w-4 text-accent-teal" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-surface-800">Chat</h2>
          <p className="text-xs text-surface-400">
            {isStreaming ? 'Responding...' : 'Ask about the meeting'}
          </p>
        </div>
      </div>

      <div ref={scrollRef} className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-50">
              <MessageSquare className="h-7 w-7 text-surface-300" />
            </div>
            <p className="text-sm font-medium text-surface-400">No messages yet</p>
            <p className="mt-1 text-xs text-surface-300">Click a suggestion or type below</p>
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
            {isStreaming && <TypingIndicator />}
          </>
        )}
      </div>

      <form onSubmit={handleSubmit} className="border-t border-surface-100 bg-surface-50/50 px-4 py-3">
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about the meeting..."
            rows={2}
            className="flex-1 resize-none rounded-xl border border-surface-200 bg-white px-4 py-3 text-sm text-surface-800 placeholder:text-surface-300 transition-all duration-200 focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
          />
          <button
            type="submit"
            disabled={!input.trim() || isStreaming}
            className="rounded-xl bg-primary-600 p-2.5 text-white shadow-sm transition-all duration-200 hover:bg-primary-700 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
