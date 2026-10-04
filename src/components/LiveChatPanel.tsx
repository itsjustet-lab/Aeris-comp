import React, { useState, useRef, useEffect } from 'react';
import { 
  MessageSquare, 
  Send, 
  Copy, 
  Check, 
  Download, 
  Star, 
  Trash2, 
  X, 
  FileText,
  Sparkles,
  Radio
} from 'lucide-react';

export interface ChatMessage {
  id: number;
  role: 'user' | 'model';
  text: string;
  timestamp?: string;
}

interface LiveChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
  transcripts: ChatMessage[];
  isConnected: boolean;
  isSpeaking: boolean;
  isUserTalking: boolean;
  isThinking?: boolean;
  companionName?: string;
  onSendMessage: (text: string) => void;
  onClearChat?: () => void;
}

export const LiveChatPanel: React.FC<LiveChatPanelProps> = ({
  isOpen,
  onClose,
  transcripts,
  isConnected,
  isSpeaking,
  isUserTalking,
  isThinking = false,
  companionName = 'Aeris',
  onSendMessage,
  onClearChat,
}) => {
  const [inputText, setInputText] = useState('');
  const [copied, setCopied] = useState(false);
  const [rating, setRating] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('study_group_rating')) || 0;
    } catch {
      return 0;
    }
  });
  const [notes, setNotes] = useState<string>(() => {
    try {
      return localStorage.getItem('study_group_notes') || '';
    } catch {
      return '';
    }
  });
  const [showGrading, setShowGrading] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      // Auto-focus input when panel opens
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  }, [transcripts, isOpen]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setInputText('');
  };

  const handleCopyTranscript = () => {
    if (transcripts.length === 0) return;
    const formatted = transcripts
      .map(t => `[${t.role === 'user' ? 'USER' : 'ASSISTANT'}] ${t.text}`)
      .join('\n\n');
    navigator.clipboard.writeText(formatted).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  const handleExportTranscript = () => {
    const data = {
      title: "Analytical Dialogue & Realism Evaluation Log",
      exportedAt: new Date().toISOString(),
      evaluation: {
        realismRating: `${rating} / 5`,
        studyNotes: notes,
      },
      turnCount: transcripts.length,
      conversation: transcripts.map(t => ({
        role: t.role,
        text: t.text,
      })),
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analytical-dialogue-data-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRatingChange = (newRating: number) => {
    setRating(newRating);
    try {
      localStorage.setItem('study_group_rating', String(newRating));
    } catch {}
  };

  const handleNotesChange = (newNotes: string) => {
    setNotes(newNotes);
    try {
      localStorage.setItem('study_group_notes', newNotes);
    } catch {}
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Background Overlay */}
      <div 
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity"
      />

      <aside className="fixed inset-y-0 right-0 z-50 w-full sm:w-[440px] bg-zinc-950/98 backdrop-blur-2xl border-l border-white/10 shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 bg-black/40">
          <div className="flex items-center gap-2">
            <MessageSquare size={16} className="text-purple-400" />
            <h2 className="text-sm font-semibold text-white">Conversation & Analytical Log</h2>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30">
              {transcripts.length} {transcripts.length === 1 ? 'Turn' : 'Turns'}
            </span>
          </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowGrading(!showGrading)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
              showGrading 
                ? 'bg-purple-600/30 border-purple-400 text-purple-200' 
                : 'bg-white/5 border-white/10 text-zinc-300 hover:text-white hover:bg-white/10'
            }`}
            title="Toggle Research Grading & Metrics"
          >
            <Star size={12} className={rating > 0 ? "text-amber-400 fill-amber-400" : ""} />
            <span className="text-[11px]">Grading</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            title="Close panel"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Research Grading Drawer / Banner */}
      {showGrading && (
        <div className="p-3.5 bg-purple-950/20 border-b border-purple-500/20 flex flex-col gap-2.5 text-xs animate-fadeIn">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-zinc-200 flex items-center gap-1.5">
              <Sparkles size={13} className="text-purple-400" />
              Realism & Acoustic Grading
            </span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => handleRatingChange(star)}
                  className="p-0.5 hover:scale-110 transition-transform"
                  title={`Grade ${star} / 5`}
                >
                  <Star
                    size={14}
                    className={
                      star <= rating
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-zinc-600 hover:text-amber-400/50'
                    }
                  />
                </button>
              ))}
            </div>
          </div>

          <textarea
            value={notes}
            onChange={(e) => handleNotesChange(e.target.value)}
            placeholder="Record analytical data, vocal observations, or evaluation notes here..."
            rows={2}
            className="w-full p-2 rounded-lg bg-black/60 border border-white/10 text-[11px] text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-purple-400 resize-none"
          />
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-white/5 bg-zinc-900/40 text-xs">
        <div className="flex items-center gap-2 text-zinc-400">
          <span className={`w-2 h-2 rounded-full ${
            isConnected ? (isSpeaking ? 'bg-purple-400 animate-pulse' : isUserTalking ? 'bg-emerald-400' : 'bg-emerald-400/60') : 'bg-zinc-600'
          }`} />
          <span className="text-[11px]">
            {isConnected ? (isSpeaking ? 'Assistant speaking' : isUserTalking ? 'User speaking' : 'Live call listening') : 'Call idle'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopyTranscript}
            disabled={transcripts.length === 0}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-zinc-300 hover:text-white hover:bg-white/10 disabled:opacity-40 transition-colors"
            title="Copy dialogue to clipboard"
          >
            {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportTranscript}
            disabled={transcripts.length === 0}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-zinc-300 hover:text-white hover:bg-white/10 disabled:opacity-40 transition-colors"
            title="Download analytical JSON log"
          >
            <Download size={12} />
            <span>Export</span>
          </button>

          {onClearChat && transcripts.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              className="p-1 rounded-md text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
              title="Clear dialogue"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Conversation Message List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {transcripts.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-zinc-500">
            <Radio size={28} className="text-zinc-600 mb-2 animate-pulse" />
            <p className="text-xs font-medium text-zinc-400">No Dialogue Recorded Yet</p>
            <p className="text-[11px] text-zinc-600 mt-1 max-w-xs leading-relaxed">
              Start the voice call or send a text message below to begin recording and evaluating conversational realism.
            </p>
          </div>
        ) : (
          transcripts.map((t, index) => {
            const isUser = t.role === 'user';
            return (
              <div
                key={t.id || index}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 mb-1 px-1">
                  <span className={`text-[10px] font-semibold tracking-wider uppercase ${
                    isUser ? 'text-emerald-400' : 'text-purple-400'
                  }`}>
                    {isUser ? 'Cosmo (You)' : companionName}
                  </span>
                </div>
                <div
                  className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed ${
                    isUser
                      ? 'bg-purple-600 text-white rounded-br-none shadow-md shadow-purple-900/30'
                      : 'bg-zinc-800/90 text-zinc-100 border border-white/10 rounded-bl-none shadow-sm'
                  }`}
                >
                  <p className="whitespace-pre-wrap select-text">{t.text}</p>
                </div>
              </div>
            );
          })
        )}
        {isThinking && (
          <div className="flex flex-col items-start animate-fadeIn">
            <div className="flex items-center gap-1.5 mb-1 px-1">
              <span className="text-[10px] font-semibold tracking-wider uppercase text-purple-400">
                {companionName}
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-none bg-zinc-800/80 border border-purple-500/30 text-xs text-purple-200 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
              <span>{companionName} is typing / replying...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input bar */}
      <form onSubmit={handleSend} className="p-3 border-t border-white/10 bg-black/60 flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={`Message ${companionName}...`}
          autoFocus
          className="flex-1 px-3.5 py-2.5 rounded-full bg-white/10 border border-white/15 text-xs text-white placeholder-zinc-400 focus:outline-none focus:border-purple-400 focus:ring-1 focus:ring-purple-400/50"
        />
        <button
          type="submit"
          disabled={!inputText.trim()}
          className="p-2.5 rounded-full bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white transition-all shadow-md active:scale-95"
          title="Send message"
        >
          <Send size={14} />
        </button>
      </form>
    </aside>
    </>
  );
};
