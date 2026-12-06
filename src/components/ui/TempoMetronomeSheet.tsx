import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import {
  TEMPO_PRESETS,
  TempoMetronome,
  type TempoPreset,
  type TempoTickState,
} from '../../lib/tempoAudio';
import { cn } from '../../lib/cn';
import { BottomSheet } from './BottomSheet';

interface TempoMetronomeSheetProps {
  open: boolean;
  onClose: () => void;
}

export const TempoMetronomeSheet: React.FC<TempoMetronomeSheetProps> = ({ open, onClose }) => {
  const [preset, setPreset] = useState<TempoPreset>(TEMPO_PRESETS[0]);
  const [running, setRunning] = useState(false);
  const [audioOn, setAudioOn] = useState(true);
  const [tick, setTick] = useState<TempoTickState | null>(null);
  const engineRef = useRef<TempoMetronome | null>(null);

  useEffect(() => {
    engineRef.current = new TempoMetronome();
    return () => {
      engineRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!open && running) {
      engineRef.current?.stop();
      setRunning(false);
      setTick(null);
    }
  }, [open, running]);

  useEffect(() => {
    engineRef.current?.setPreferences({ audioEnabled: audioOn, hapticsEnabled: true });
  }, [audioOn]);

  const toggleRun = () => {
    if (!engineRef.current) return;
    if (running) {
      engineRef.current.stop();
      setRunning(false);
      setTick(null);
    } else {
      setRunning(true);
      engineRef.current.start(preset, (state) => setTick(state));
    }
  };

  const selectPreset = (next: TempoPreset) => {
    setPreset(next);
    if (running && engineRef.current) {
      engineRef.current.start(next, (state) => setTick(state));
    }
  };

  const phaseColor =
    tick?.phase === 'concentric'
      ? 'bg-[#10B981] text-white'
      : tick?.phase === 'pause_bottom'
        ? 'bg-[#F59E0B] text-white'
        : 'bg-[#2563EB] text-white';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Tempo metronome"
      subtitle="Eccentric-pause-drive audio & haptic cues."
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {TEMPO_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPreset(p)}
              className={cn(
                'rounded-2xl p-3 text-left transition-all',
                preset.id === p.id
                  ? 'bg-[#EFF6FF] ring-2 ring-[#2563EB]'
                  : 'bg-[#F4F6F9] hover:bg-slate-200/70'
              )}
            >
              <div className="font-mono text-sm font-extrabold text-[#0B1220]">{p.label}</div>
              <div className="text-[11px] font-semibold text-[#64748B]">{p.name}</div>
            </button>
          ))}
        </div>

        {/* Live Visual Beat Circle */}
        <div className="flex flex-col items-center justify-center rounded-[24px] bg-[#F4F6F9] py-6">
          <motion.div
            key={tick ? `${tick.phase}-${tick.remainingInPhase}` : 'idle'}
            initial={{ scale: 0.92 }}
            animate={{ scale: 1 }}
            className={cn(
              'flex h-28 w-28 flex-col items-center justify-center rounded-full shadow-md transition-colors',
              tick ? phaseColor : 'bg-white text-[#0B1220]'
            )}
          >
            <span className="text-xs font-bold uppercase tracking-wider">
              {tick ? tick.phaseLabel : 'Ready'}
            </span>
            <span className="font-mono text-3xl font-extrabold tabular-nums">
              {tick ? tick.remainingInPhase : preset.label.split('-')[0]}
            </span>
            {tick && (
              <span className="font-mono text-[10px] font-semibold opacity-90">
                Rep {tick.repCount}
              </span>
            )}
          </motion.div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAudioOn((v) => !v)}
            aria-label="Toggle audio cues"
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4F6F9] text-[#0B1220]"
          >
            {audioOn ? <Volume2 className="h-5 w-5 text-[#2563EB]" /> : <VolumeX className="h-5 w-5 text-[#94A3B8]" />}
          </button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={toggleRun}
            className={cn(
              'flex flex-1 min-h-[48px] items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white',
              running ? 'bg-[#0B1220]' : 'bg-[#2563EB]'
            )}
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
            <span>{running ? 'Stop tempo' : 'Start tempo'}</span>
          </motion.button>
        </div>
      </div>
    </BottomSheet>
  );
};
