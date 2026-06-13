import { useState, useEffect, useRef, useCallback } from 'react';

export interface TTSOptions {
  voice: string;
  speed: number;
  pitch: number;
  serverIp: string;
}

export interface PdfTextItemRef {
  pageNum: number;
  itemIndex: number;
}

export interface TtsChunk {
  text: string;
  items: PdfTextItemRef[];
}

export const usePdfTtsEngine = (ttsOptions: TTSOptions) => {
  const [pdfDocument, setPdfDocument] = useState<any>(null);
  const [chunks, setChunks] = useState<TtsChunk[]>([]);
  const [currentChunkIndex, setCurrentChunkIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);

  // Web Audio API Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const bufferQueueRef = useRef<Map<number, AudioBuffer>>(new Map());
  const activeFetchesRef = useRef<Map<number, Promise<AudioBuffer | null>>>(new Map());
  const scheduledNodesRef = useRef<{ node: AudioBufferSourceNode; index: number; startTime: number; duration: number }[]>([]);
  
  // Timing & Control Refs
  const nextStartTimeRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const chunksRef = useRef<TtsChunk[]>([]);
  const currentChunkIndexRef = useRef<number>(-1);
  const schedulerTimerRef = useRef<number | null>(null);

  useEffect(() => { chunksRef.current = chunks; }, [chunks]);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { currentChunkIndexRef.current = currentChunkIndex; }, [currentChunkIndex]);

  const initAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }
    return audioContextRef.current;
  }, []);

  const stopAllPlayback = useCallback(() => {
    scheduledNodesRef.current.forEach(({ node }) => {
      try {
        node.onended = null;
        node.stop();
        node.disconnect();
      } catch {
        // Node might have already stopped
      }
    });
    scheduledNodesRef.current = [];
    if (schedulerTimerRef.current) {
      clearInterval(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
  }, []);

  const fetchTtsChunk = useCallback((index: number): Promise<AudioBuffer | null> => {
    if (index < 0 || index >= chunksRef.current.length) return Promise.resolve(null);
    if (bufferQueueRef.current.has(index)) return Promise.resolve(bufferQueueRef.current.get(index)!);
    
    if (activeFetchesRef.current.has(index)) {
      return activeFetchesRef.current.get(index)!;
    }

    const fetchPromise = (async () => {
      const textToSynthesize = chunksRef.current[index].text;
      try {
        const ctx = initAudioContext();
        const response = await fetch(`http://${ttsOptions.serverIp}/synthesize`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: textToSynthesize,
            voice: ttsOptions.voice,
            speed: ttsOptions.speed,
            pitch: ttsOptions.pitch,
            sample_rate: 24000
          }),
        });

        if (!response.ok) throw new Error(`TTS failed for chunk ${index}`);

        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
        
        bufferQueueRef.current.set(index, audioBuffer);
        return audioBuffer;
      } catch (error) {
        console.error(`Error fetching chunk ${index}:`, error);
        return null;
      } finally {
        activeFetchesRef.current.delete(index);
      }
    })();

    activeFetchesRef.current.set(index, fetchPromise);
    return fetchPromise;
  }, [ttsOptions.voice, ttsOptions.speed, ttsOptions.pitch, ttsOptions.serverIp, initAudioContext]);

  const prefetchChunks = useCallback((currentIndex: number) => {
    const lookahead = 10; // Slightly more lookahead
    for (let i = 1; i <= lookahead; i++) {
      fetchTtsChunk(currentIndex + i);
    }
  }, [fetchTtsChunk]);

  const runScheduler = useCallback(function scheduler() {
    if (!isPlayingRef.current) return;
    
    const ctx = initAudioContext();
    const LOOKAHEAD_WINDOW = 2.0; // Increased from 0.5s for more stable buffering
    const CHUNK_OVERLAP = 0.05; // 50ms overlap to ensure no gaps (crossfade-like)
    
    // Check if we need to update the current UI index based on current time
    const activeNode = scheduledNodesRef.current.find(item => 
      ctx.currentTime >= item.startTime && ctx.currentTime < item.startTime + item.duration
    );
    if (activeNode && activeNode.index !== currentChunkIndexRef.current) {
      setCurrentChunkIndex(activeNode.index);
    }

    // Schedule next chunks if within the lookahead window
    while (nextStartTimeRef.current < ctx.currentTime + LOOKAHEAD_WINDOW) {
      const indexToSchedule = scheduledNodesRef.current.length > 0 
        ? scheduledNodesRef.current[scheduledNodesRef.current.length - 1].index + 1
        : (currentChunkIndexRef.current === -1 ? 0 : currentChunkIndexRef.current);

      if (indexToSchedule >= chunksRef.current.length) break;

      const buffer = bufferQueueRef.current.get(indexToSchedule);
      if (!buffer) {
        setIsBuffering(true);
        fetchTtsChunk(indexToSchedule).then(b => {
          if (b && isPlayingRef.current) scheduler();
        });
        break;
      }

      setIsBuffering(false);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      // Apply overlap: start slightly before the calculated next start time
      const startTime = Math.max(ctx.currentTime, nextStartTimeRef.current - (scheduledNodesRef.current.length > 0 ? CHUNK_OVERLAP : 0));
      source.start(startTime);
      
      source.onended = () => {
        // Remove from scheduled list
        scheduledNodesRef.current = scheduledNodesRef.current.filter(item => item.node !== source);
        
        // Cleanup old buffer to save memory
        bufferQueueRef.current.delete(indexToSchedule);

        if (indexToSchedule + 1 >= chunksRef.current.length && scheduledNodesRef.current.length === 0) {
          setIsPlaying(false);
        }
      };

      scheduledNodesRef.current.push({ 
        node: source, 
        index: indexToSchedule, 
        startTime: startTime, 
        duration: buffer.duration 
      });
      
      // Update nextStartTime based on actual scheduled startTime + duration
      nextStartTimeRef.current = startTime + buffer.duration;
      prefetchChunks(indexToSchedule);
    }
  }, [initAudioContext, fetchTtsChunk, prefetchChunks]);

  const startPlayback = useCallback(async (startIndex: number) => {
    stopAllPlayback();
    initAudioContext();
    
    currentChunkIndexRef.current = startIndex;
    setCurrentChunkIndex(startIndex);
    nextStartTimeRef.current = 0; // Reset timing for fresh start
    
    setIsPlaying(true);
    isPlayingRef.current = true;
    
    // Initial fetch if needed
    const buffer = await fetchTtsChunk(startIndex);
    if (buffer) {
      runScheduler();
      if (!schedulerTimerRef.current) {
        schedulerTimerRef.current = window.setInterval(runScheduler, 100);
      }
    } else {
      setIsBuffering(true);
      // Scheduler will retry once fetch finishes
    }
  }, [stopAllPlayback, initAudioContext, fetchTtsChunk, runScheduler]);

  const togglePlayPause = useCallback(async () => {
    if (isPlaying) {
      setIsPlaying(false);
      isPlayingRef.current = false;
      if (audioContextRef.current) {
        audioContextRef.current.suspend();
      }
      if (schedulerTimerRef.current) {
        clearInterval(schedulerTimerRef.current);
        schedulerTimerRef.current = null;
      }
    } else {
      const ctx = initAudioContext();
      setIsPlaying(true);
      isPlayingRef.current = true;
      
      if (scheduledNodesRef.current.length > 0) {
        ctx.resume();
      } else {
        const targetIndex = currentChunkIndexRef.current === -1 ? 0 : currentChunkIndexRef.current;
        startPlayback(targetIndex);
      }

      if (!schedulerTimerRef.current) {
        schedulerTimerRef.current = window.setInterval(runScheduler, 100);
      }
    }
  }, [isPlaying, initAudioContext, startPlayback, runScheduler]);

  const loadPdf = useCallback(async (fileUrl: string) => {
    setIsLoading(true);
    const pdfjs = await import('pdfjs-dist');
    // Ensure worker is loaded - typically set in main.tsx but being safe
    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`;
    }

    const loadingTask = pdfjs.getDocument({ url: fileUrl });
    const pdf = await loadingTask.promise;
    
    setPdfDocument(pdf);
    const allChunks: TtsChunk[] = [];
    let currentSentenceText = "";
    let currentSentenceItems: PdfTextItemRef[] = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();

      textContent.items.forEach((item: any, index: number) => {
        const text = item.str.trim();
        if (text) {
          currentSentenceText += text + " ";
          currentSentenceItems.push({ pageNum: i, itemIndex: index });

          if (text.match(/[.!?]$/) || currentSentenceText.length > 200) {
            allChunks.push({
              text: currentSentenceText.trim(),
              items: currentSentenceItems
            });
            currentSentenceText = "";
            currentSentenceItems = [];
          }
        }
      });
    }
    
    if (currentSentenceText.trim()) {
      allChunks.push({ text: currentSentenceText.trim(), items: currentSentenceItems });
    }

    setChunks(allChunks);
    setCurrentChunkIndex(0);
    currentChunkIndexRef.current = 0;
    setIsLoading(false);
  }, []);

  // Handle options changes
  useEffect(() => {
    if (chunks.length > 0 && currentChunkIndexRef.current !== -1) {
      // Clear buffer as it's now invalid for the new options
      bufferQueueRef.current.clear();
      activeFetchesRef.current.clear();
      if (isPlayingRef.current) {
        startPlayback(currentChunkIndexRef.current);
      }
    }
  }, [ttsOptions.voice, ttsOptions.speed, ttsOptions.pitch, ttsOptions.serverIp, chunks.length, startPlayback]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopAllPlayback();
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, [stopAllPlayback]);

  return {
    pdfDocument,
    chunks,
    currentChunkIndex,
    isPlaying,
    isLoading,
    isBuffering,
    loadPdf,
    togglePlayPause,
    setCurrentChunkIndex: async (idx: number) => {
      if (idx === currentChunkIndexRef.current) return;
      
      if (isPlaying) {
        startPlayback(idx);
      } else {
        stopAllPlayback();
        setCurrentChunkIndex(idx);
        currentChunkIndexRef.current = idx;
        nextStartTimeRef.current = 0;
        // Pre-fetch for when they do hit play
        fetchTtsChunk(idx);
      }
    }
  };
};