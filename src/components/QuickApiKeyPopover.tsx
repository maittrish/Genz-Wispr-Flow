import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Eye, EyeOff, KeyRound, Sparkles, X } from 'lucide-react';
import { AppSettings } from '../shared/types';
import { VibeModeMeta } from '../shared/vibes';

interface QuickApiKeyPopoverProps {
  settings: AppSettings;
  vibe: VibeModeMeta;
  onSave: (patch: Partial<AppSettings>) => Promise<void>;
  onClose: () => void;
}

export function QuickApiKeyPopover({
  settings,
  vibe,
  onSave,
  onClose,
}: QuickApiKeyPopoverProps) {
  const [keyInput, setKeyInput] = useState(settings.apiKey || '');
  const [mockMode, setMockMode] = useState(settings.mockMode);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    window.yapflow?.setPillFocusable(true);
    return () => {
      window.yapflow?.setPillFocusable(false);
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        apiKey: keyInput.trim(),
        mockMode: keyInput.trim().length > 0 ? mockMode : true,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      className="neo-glass pointer-events-auto mb-2.5 w-[356px] rounded-2xl p-3.5 shadow-pill"
      style={{ borderColor: vibe.borderRgba }}
    >
      <div className="mb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className="flex h-6 w-6 items-center justify-center rounded-lg"
            style={{ backgroundColor: vibe.softBgRgba, color: vibe.accentHex }}
          >
            <KeyRound className="h-3.5 w-3.5" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-tight text-zinc-100">
              gemini api key
            </p>
            <p className="text-[10px] text-zinc-400">
              stored locally · single-call flash pipeline
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg p-1 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
          title="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="relative mb-2.5">
        <input
          type={showKey ? 'text' : 'password'}
          value={keyInput}
          onChange={(e) => {
            setKeyInput(e.target.value);
            if (e.target.value.trim().length > 10 && mockMode) {
              setMockMode(false);
            }
          }}
          placeholder="AIza..."
          autoFocus
          className="w-full rounded-xl border border-white/10 bg-black/50 py-2 pl-3 pr-9 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-white/30 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setShowKey((s) => !s)}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 transition hover:text-zinc-200"
        >
          {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMockMode((m) => !m)}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
            mockMode
              ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
              : 'border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Sparkles className="h-3 w-3" />
          demo mode: {mockMode ? 'on' : 'off'}
        </button>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition active:scale-95 disabled:opacity-60"
          style={{ backgroundColor: vibe.accentHex }}
        >
          {saving ? 'saving...' : 'save'}
        </button>
      </div>
    </motion.div>
  );
}
