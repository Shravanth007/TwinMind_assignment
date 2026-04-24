import { useState } from 'react';
import { X, Key, MessageSquare, Thermometer, Clock, Sparkles, FileText } from 'lucide-react';

export default function Settings({ config, onSave, onReset, onClose, isOpen }) {
  const [local, setLocal] = useState(config);

  if (!isOpen) return null;

  const handleChange = (key, value) => {
    setLocal(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    onSave(local);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-surface-900/40 backdrop-blur-sm animate-fade-in-up"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-surface-200 overflow-hidden animate-fade-in-up">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-surface-100">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-surface-50">
              <Sparkles className="w-5 h-5 text-surface-600" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-surface-800">Settings</h2>
              <p className="text-xs text-surface-400">Configure your AI assistant</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-surface-400 hover:text-surface-600 hover:bg-surface-100 transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5 max-h-[65vh] overflow-y-auto scrollbar-thin">
          {/* API Key */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-surface-600 uppercase tracking-wider">
              <Key className="w-3.5 h-3.5" />
              API Key
            </label>
            <input
              type="password"
              value={local.apiKey}
              onChange={(e) => handleChange('apiKey', e.target.value)}
              placeholder="Enter your Groq API key..."
              className="w-full px-4 py-2.5 rounded-xl border border-surface-200 bg-surface-50 text-sm text-surface-800 placeholder:text-surface-300 focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-400 transition-all"
            />
          </div>

          {/* Suggestion Prompt */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-surface-600 uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              Suggestion Prompt
            </label>
            <textarea
              value={local.suggestionPrompt}
              onChange={(e) => handleChange('suggestionPrompt', e.target.value)}
              rows={3}
              className="w-full px-4 py-2.5 rounded-xl border border-surface-200 bg-surface-50 text-sm text-surface-800 placeholder:text-surface-300 focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-400 transition-all resize-none"
            />
          </div>

          {/* Detailed Answer Prompt */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-surface-600 uppercase tracking-wider">
              <FileText className="w-3.5 h-3.5" />
              Detailed Answer Prompt
            </label>
            <textarea
              value={local.detailedPrompt}
              onChange={(e) => handleChange('detailedPrompt', e.target.value)}
              rows={3}
              className="w-full px-4 py-2.5 rounded-xl border border-surface-200 bg-surface-50 text-sm text-surface-800 placeholder:text-surface-300 focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-400 transition-all resize-none"
            />
          </div>

          {/* Chat Prompt */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-surface-600 uppercase tracking-wider">
              <MessageSquare className="w-3.5 h-3.5" />
              Chat Prompt
            </label>
            <textarea
              value={local.chatPrompt}
              onChange={(e) => handleChange('chatPrompt', e.target.value)}
              rows={3}
              className="w-full px-4 py-2.5 rounded-xl border border-surface-200 bg-surface-50 text-sm text-surface-800 placeholder:text-surface-300 focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-400 transition-all resize-none"
            />
          </div>

          {/* Row: Context Window + Temperature */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-xs font-semibold text-surface-600 uppercase tracking-wider">
                <Clock className="w-3.5 h-3.5" />
                Context Window (min)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={local.contextWindowMinutes}
                onChange={(e) => handleChange('contextWindowMinutes', parseInt(e.target.value) || 3)}
                className="w-full px-4 py-2.5 rounded-xl border border-surface-200 bg-surface-50 text-sm text-surface-800 focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-400 transition-all"
              />
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-xs font-semibold text-surface-600 uppercase tracking-wider">
                <Thermometer className="w-3.5 h-3.5" />
                Temperature: {local.temperature.toFixed(1)}
              </label>
              <div className="flex items-center gap-3 pt-1">
                <span className="text-[10px] text-surface-400">0</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={local.temperature}
                  onChange={(e) => handleChange('temperature', parseFloat(e.target.value))}
                  className="flex-1 h-1.5 bg-surface-200 rounded-full appearance-none cursor-pointer accent-primary-600"
                />
                <span className="text-[10px] text-surface-400">1</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-surface-100 bg-surface-50/50">
          <button
            onClick={() => {
              const nextConfig = onReset();
              setLocal(nextConfig);
            }}
            className="px-5 py-2.5 rounded-xl text-sm font-medium text-surface-500 hover:bg-surface-100 transition-all"
          >
            Reset Defaults
          </button>
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-sm font-medium text-surface-600 hover:bg-surface-100 transition-all"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-5 py-2.5 rounded-xl text-sm font-medium bg-primary-600 text-white hover:bg-primary-700 shadow-sm hover:shadow-md transition-all"
          >
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}
