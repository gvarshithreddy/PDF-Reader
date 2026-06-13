import React from 'react';
import { Play, Pause, Volume2 } from 'lucide-react';
import type { TTSOptions } from '../hooks/usePdfTtsEngine';

interface ControlBarProps {
  isPlaying: boolean;
  options: TTSOptions;
  setOptions: React.Dispatch<React.SetStateAction<TTSOptions>>;
  onPlayPause: () => void;
}

// Extracted exactly from your Swagger HTML Enum
const VOICES = [
  'af_alloy', 'af_aoede', 'af_bella', 'af_heart', 'af_kore', 'af_nicole', 
  'af_sarah', 'af_sky', 'am_adam', 'am_fenrir', 'am_michael', 'am_onyx', 
  'am_puck', 'bf_alice', 'bf_emma', 'bf_isabella', 'bf_lily', 'bm_daniel', 
  'bm_fable', 'bm_george', 'bm_lewis'
];

export default function MinimalControlBar({ isPlaying, options, setOptions, onPlayPause }: ControlBarProps) {
  return (
    <div className="fixed bottom-6 left-0 right-0 px-4 z-50 flex justify-center">
      <div className="backdrop-blur-2xl bg-white/80 dark:bg-zinc-900/80 border border-stone-200/40 dark:border-zinc-800/40 rounded-[2.5rem] shadow-2xl p-2 sm:p-3 flex items-center gap-2 sm:gap-6 transition-all overflow-x-auto no-scrollbar max-w-full sm:max-w-3xl">
        
        <button
          onClick={onPlayPause}
          className="w-12 h-12 flex-shrink-0 flex items-center justify-center rounded-full bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:scale-105 active:scale-95 transition-transform shadow-lg"
        >
          {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} className="ml-0.5" fill="currentColor" />}
        </button>

        <div className="flex items-center gap-2 px-3 sm:px-0 border-r sm:border-none border-stone-200/40 dark:border-zinc-800/40 flex-shrink-0">
          <Volume2 size={16} className="opacity-40 text-stone-900 dark:text-stone-100 hidden sm:block" />
          <select
            value={options.voice}
            onChange={(e) => setOptions(prev => ({ ...prev, voice: e.target.value }))}
            className="bg-transparent text-[11px] sm:text-xs font-mono tracking-tight border-none focus:outline-none cursor-pointer opacity-70 hover:opacity-100 text-stone-900 dark:text-stone-100 py-2 uppercase"
          >
            {VOICES.map((v) => (
              <option key={v} value={v} className="bg-stone-100 dark:bg-zinc-900 text-stone-900 dark:text-stone-100">
                {v.split('_')[1].toUpperCase()}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 flex-shrink-0 min-w-[100px] sm:flex-1 sm:max-w-[140px]">
          <span className="text-[9px] sm:text-[10px] font-mono opacity-40 w-6 text-stone-900 dark:text-stone-100">SPD</span>
          <input
            type="range" min="0.5" max="2.0" step="0.1"
            value={options.speed}
            onChange={(e) => setOptions(prev => ({ ...prev, speed: parseFloat(e.target.value) }))}
            className="w-full h-1 bg-stone-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-zinc-900 dark:accent-white"
          />
          <span className="text-[9px] sm:text-[10px] font-mono opacity-60 w-8 text-right text-stone-900 dark:text-stone-100">{options.speed.toFixed(1)}</span>
        </div>

        <div className="flex items-center gap-3 flex-shrink-0 min-w-[100px] sm:flex-1 sm:max-w-[140px] pr-2 sm:pr-0">
          <span className="text-[9px] sm:text-[10px] font-mono opacity-40 w-6 text-stone-900 dark:text-stone-100">PCH</span>
          <input
            type="range" min="0.5" max="1.5" step="0.1"
            value={options.pitch}
            onChange={(e) => setOptions(prev => ({ ...prev, pitch: parseFloat(e.target.value) }))}
            className="w-full h-1 bg-stone-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-zinc-900 dark:accent-white"
          />
          <span className="text-[9px] sm:text-[10px] font-mono opacity-60 w-8 text-right text-stone-900 dark:text-stone-100">{options.pitch.toFixed(1)}</span>
        </div>

      </div>
    </div>
  );
}