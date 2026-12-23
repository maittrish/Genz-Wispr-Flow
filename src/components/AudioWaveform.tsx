import { motion } from 'framer-motion';

interface AudioWaveformProps {
  levels: number[];
  volume: number;
  accentHex: string;
  active: boolean;
}

export function AudioWaveform({ levels, volume, accentHex, active }: AudioWaveformProps) {
  const barCount = levels.length || 18;

  return (
    <div className="relative flex h-8 items-center justify-center gap-[3px] px-1">
      {/* Subtle organic volume-reactive glow blob behind bars */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-x-2 inset-y-0 rounded-full blur-md"
        animate={{
          opacity: active ? 0.28 + volume * 0.45 : 0.08,
          scaleY: active ? 0.8 + volume * 0.8 : 0.6,
        }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        style={{ backgroundColor: accentHex }}
      />

      {Array.from({ length: barCount }).map((_, idx) => {
        const level = active ? levels[idx] ?? 0.08 : 0.08;
        const heightPx = active ? Math.max(4, Math.min(26, 4 + level * 24)) : 4;
        return (
          <motion.span
            key={idx}
            className="relative z-10 w-[3px] rounded-full"
            animate={{
              height: heightPx,
              opacity: active ? Math.max(0.45, 0.45 + level * 0.55) : 0.35,
            }}
            transition={{
              type: 'spring',
              stiffness: 480,
              damping: 28,
              mass: 0.4,
            }}
            style={{
              backgroundColor: accentHex,
              boxShadow: active && level > 0.35 ? `0 0 8px ${accentHex}` : 'none',
            }}
          />
        );
      })}
    </div>
  );
}
