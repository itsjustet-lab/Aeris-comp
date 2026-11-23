import React, { useState, useEffect, useRef } from 'react';
import { 
  Bot, 
  Sparkles, 
  Send, 
  RefreshCw, 
  Check, 
  Key, 
  ExternalLink, 
  Volume2, 
  X, 
  MessageSquare, 
  Brain, 
  Layers, 
  Loader2, 
  VolumeX,
  Play,
  Square
} from 'lucide-react';

interface KindroidMessage {
  id: string;
  sender: 'ai' | 'user';
  display_name?: string;
  timestamp?: number;
  message: string;
}

interface KindroidModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSyncPersona: (persona: string, memory: string, name: string) => void;
  currentVoice: string;
  aiEngine?: 'kindroid' | 'gemini';
  onSelectEngine?: (engine: 'kindroid' | 'gemini') => void;
  onUpdateCredentials?: (apiKey: string, aiId: string) => void;
}

export const KindroidModal: React.FC<KindroidModalProps> = ({
  isOpen,
  onClose,
  onSyncPersona,
  currentVoice,
  aiEngine = 'kindroid',
  onSelectEngine,
  onUpdateCredentials,
}) => {
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('kindroid_api_key') || 'kn_b22cc528-dc8a-4f1b-b4f5-f50838a3afbf');
  const [aiId, setAiId] = useState(() => localStorage.getItem('kindroid_ai_id') || 'ExUUKAJnD1WyWgKirOS2');
  
  const [status, setStatus] = useState<{ connected: boolean; companionName?: string; messageCount?: number; latestMessage?: string } | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncSuccess, setSyncSuccess] = useState(false);

  // Messages Chat
  const [messages, setMessages] = useState<KindroidMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [inputMessage, setInputMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Check status & fetch messages
  const checkStatus = async () => {
    try {
      setLoadingStatus(true);
      const res = await fetch(`/api/kindroid/status?apiKey=${encodeURIComponent(apiKey)}&aiId=${encodeURIComponent(aiId)}`);
      const data = await res.json();
      setStatus(data);
      if (data.connected) {
        fetchMessages();
      }
    } catch (e) {
      setStatus({ connected: false });
    } finally {
      setLoadingStatus(false);
    }
  };

  const fetchMessages = async () => {
    try {
      setLoadingMessages(true);
      const res = await fetch(`/api/kindroid/messages?apiKey=${encodeURIComponent(apiKey)}&aiId=${encodeURIComponent(aiId)}&limit=25`);
      const data = await res.json();
      if (data.messages && Array.isArray(data.messages)) {
        // Reverse so oldest is top, newest bottom
        setMessages([...data.messages].reverse());
      }
    } catch (e) {
      console.error('Failed to load Kindroid messages', e);
    } finally {
      setLoadingMessages(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      checkStatus();
    }
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSaveCredentials = () => {
    localStorage.setItem('kindroid_api_key', apiKey.trim());
    localStorage.setItem('kindroid_ai_id', aiId.trim());
    if (onUpdateCredentials) {
      onUpdateCredentials(apiKey.trim(), aiId.trim());
    }
    checkStatus();
  };

  const handleSyncToLiveCall = async () => {
    try {
      setIsSyncing(true);
      setSyncSuccess(false);
      const res = await fetch('/api/kindroid/sync-persona', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKey.trim(), aiId: aiId.trim() })
      });
      const data = await res.json();
      if (data.persona) {
        onSyncPersona(data.persona, data.memory, data.companionName || 'Aeris');
        setSyncSuccess(true);
        setTimeout(() => setSyncSuccess(false), 4000);
      }
    } catch (e) {
      console.error('Failed to sync persona', e);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputMessage.trim();
    if (!text || sending) return;

    // Optimistic user message
    const tempUserMsg: KindroidMessage = {
      id: 'temp-' + Date.now(),
      sender: 'user',
      message: text,
      timestamp: Date.now()
    };
    setMessages(prev => [...prev, tempUserMsg]);
    setInputMessage('');
    setSending(true);

    try {
      const res = await fetch('/api/kindroid/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: apiKey.trim(),
          aiId: aiId.trim(),
          message: text,
          voice: currentVoice,
          synthesizeAudio: true
        })
      });

      const data = await res.json();
      if (data.text) {
        const aiMsg: KindroidMessage = {
          id: 'ai-' + Date.now(),
          sender: 'ai',
          display_name: status?.companionName || 'Aeris',
          message: data.text,
          timestamp: Date.now()
        };
        setMessages(prev => [...prev, aiMsg]);

        // If voice audio returned, play it
        if (data.audio) {
          playBase64Audio(data.audio);
        }
      }
    } catch (err) {
      console.error('Failed to send message to Kindroid', err);
    } finally {
      setSending(false);
    }
  };

  const playBase64Audio = (base64Data: string) => {
    try {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(`data:audio/mp3;base64,${base64Data}`);
      audioRef.current = audio;
      setIsPlayingAudio(true);
      audio.onended = () => setIsPlayingAudio(false);
      audio.onerror = () => setIsPlayingAudio(false);
      audio.play().catch(() => setIsPlayingAudio(false));
    } catch (e) {
      console.error('Audio playback error', e);
      setIsPlayingAudio(false);
    }
  };

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-3xl shadow-2xl flex flex-col h-[90vh] max-h-[750px] overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-zinc-900/70">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-purple-600/20 border border-purple-500/30 text-purple-400">
              <Bot size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white">Kindroid Companion Hub</h3>
                {status?.connected && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Connected: {status.companionName || 'Terra'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400">
                Direct integration with your official Kindroid companion account & memories
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Action Bar / Sync Controls */}
        <div className="px-5 py-3 bg-purple-950/20 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {/* Primary Engine Button */}
            {onSelectEngine && (
              <button
                type="button"
                onClick={() => onSelectEngine('kindroid')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold shadow-md transition-all ${
                  aiEngine === 'kindroid'
                    ? 'bg-emerald-600 text-white ring-2 ring-emerald-400/40'
                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
                title="Set Kindroid as the active AI Model & Voice for all live calls"
              >
                <Bot size={13} />
                <span>{aiEngine === 'kindroid' ? 'Active Call Engine' : 'Set as Call Engine'}</span>
                {aiEngine === 'kindroid' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-ping" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleSyncToLiveCall}
              disabled={isSyncing || !status?.connected}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold shadow-md transition-all disabled:opacity-50"
              title="Extracts companion's lore, nicknames, and memory into the live voice call system instructions"
            >
              {isSyncing ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Syncing Kindroid Lore...</span>
                </>
              ) : syncSuccess ? (
                <>
                  <Check size={13} className="text-emerald-300" />
                  <span>Synced to Live Voice Call!</span>
                </>
              ) : (
                <>
                  <Sparkles size={13} className="text-purple-200" />
                  <span>Sync Persona into Live Call</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={fetchMessages}
              disabled={loadingMessages}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 transition-all"
              title="Refresh messages from Kindroid"
            >
              <RefreshCw size={12} className={loadingMessages ? "animate-spin" : ""} />
              <span>Refresh Chat</span>
            </button>
          </div>

          {isPlayingAudio && (
            <button
              type="button"
              onClick={stopAudio}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-600/30 border border-purple-400/40 text-purple-200 text-xs animate-pulse"
            >
              <Square size={10} fill="currentColor" />
              <span>Stop Voice Audio</span>
            </button>
          )}
        </div>

        {/* Main Content Area (Chat + API Settings Accordion) */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 divide-y md:divide-y-0 md:divide-x divide-white/10">
          
          {/* Left / Main: Live Kindroid Chat Log */}
          <div className="flex-1 flex flex-col min-h-0 bg-zinc-950/60">
            {/* Messages List */}
            <div className="flex-1 p-4 overflow-y-auto space-y-3">
              {loadingMessages && messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-zinc-500 text-xs">
                  <Loader2 size={20} className="animate-spin text-purple-400" />
                  <span>Loading Kindroid messages...</span>
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-zinc-500 text-xs text-center p-4">
                  <MessageSquare size={24} className="text-zinc-600 mb-1" />
                  <span>No message history found for this Kindroid ID yet.</span>
                  <span className="text-[11px] text-zinc-600">Send a message below to start chatting with {status?.companionName || 'your companion'}.</span>
                </div>
              ) : (
                messages.map((m, idx) => {
                  const isAi = m.sender === 'ai';
                  return (
                    <div
                      key={m.id || idx}
                      className={`flex flex-col ${isAi ? 'items-start' : 'items-end'}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 text-[10px] text-zinc-400">
                        <span className="font-semibold text-zinc-300">{isAi ? (m.display_name || status?.companionName || 'Aeris') : 'Cosmo (You)'}</span>
                        {m.timestamp && (
                          <span className="text-zinc-600">{new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        )}
                      </div>

                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                          isAi 
                            ? 'bg-zinc-900 border border-white/10 text-zinc-200 shadow-md' 
                            : 'bg-purple-600 text-white shadow-md'
                        }`}
                      >
                        <p className="whitespace-pre-wrap select-text">
                          {m.message}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <form onSubmit={handleSendMessage} className="p-3 border-t border-white/10 bg-zinc-900/60 flex items-center gap-2">
              <input
                type="text"
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                placeholder={status?.connected ? `Message ${status.companionName || 'Aeris'} on Kindroid...` : "Enter credentials to connect..."}
                disabled={sending || !status?.connected}
                className="flex-1 px-3.5 py-2 rounded-xl bg-black/60 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-400 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={sending || !inputMessage.trim() || !status?.connected}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold disabled:opacity-50 transition-all shadow"
              >
                {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                <span>Send</span>
              </button>
            </form>
          </div>

          {/* Right: Companion Credentials & Status Sidebar */}
          <div className="w-full md:w-72 p-4 bg-zinc-900/40 flex flex-col gap-3 overflow-y-auto">
            <h4 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
              <Key size={13} className="text-purple-400" />
              <span>Kindroid Configuration</span>
            </h4>

            <div className="space-y-2 text-xs">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1 font-medium">Kindroid API Key</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="kn_..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-purple-400"
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1 font-medium">AI Companion ID</label>
                <input
                  type="text"
                  value={aiId}
                  onChange={(e) => setAiId(e.target.value)}
                  placeholder="e.g. ExUUKAJnD1WyWgKirOS2"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-purple-400"
                />
              </div>

              <button
                type="button"
                onClick={handleSaveCredentials}
                disabled={loadingStatus}
                className="w-full py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-all flex items-center justify-center gap-1"
              >
                {loadingStatus ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                <span>Save & Test Connection</span>
              </button>
            </div>

            {/* Connection Status Box */}
            <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-1.5 mt-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Status:</span>
                <span className={status?.connected ? "text-emerald-400 font-semibold" : "text-amber-400 font-semibold"}>
                  {status?.connected ? "Active & Verified" : "Disconnected"}
                </span>
              </div>
              {status?.connected && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Companion:</span>
                    <span className="text-white font-medium">{status.companionName || 'Aeris'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Synced Turns:</span>
                    <span className="text-purple-300 font-mono">{messages.length}</span>
                  </div>
                </>
              )}
            </div>

            <div className="p-2.5 rounded-xl bg-purple-950/20 border border-purple-500/20 text-[10px] text-zinc-400 leading-relaxed">
              💡 <strong>Tip:</strong> Click <strong>"Sync Persona into Live Call"</strong> to import Aeris's backstory and memory bank directly into real-time voice calls.
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
