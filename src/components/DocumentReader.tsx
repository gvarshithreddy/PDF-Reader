import React, { useState, useEffect, useRef, useCallback } from 'react';
import { usePdfTtsEngine } from '../hooks/usePdfTtsEngine';
import MinimalControlBar from './MinimalControlBar';
import { PdfPageRenderer } from './PdfPageRenderer';

export default function DocumentReader() {
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
  const [showIpModal, setShowIpModal] = useState<boolean>(() => !localStorage.getItem('tts_server_ip'));
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  
  // States for scroll and UI
  const [visiblePage, setVisiblePage] = useState<number>(1);
  const [isScrolling, setIsScrolling] = useState<boolean>(false);
  const [scrollProgress, setScrollProgress] = useState<number>(0);

  const scrollTimeoutRef = useRef<number | null>(null);
  const lastScrolledPageRef = useRef<number>(1);
  const isDraggingSliderRef = useRef<boolean>(false);

  const [ttsOptions, setTtsOptions] = useState({
    voice: 'af_bella',
    speed: 1.0,
    pitch: 1.0,
    serverIp: localStorage.getItem('tts_server_ip') || '',
  });

  const {
    pdfDocument,
    chunks,
    currentChunkIndex,
    isPlaying,
    isLoading,
    isBuffering,
    loadPdf,
    togglePlayPause,
    setCurrentChunkIndex,
  } = usePdfTtsEngine(ttsOptions);

  // Smooth scroll used ONLY by the TTS engine auto-scrolling
  const scrollToPage = useCallback((pageNum: number) => {
    const element = document.getElementById(`pdf-page-${pageNum}`);
    if (!element) return;
    const targetY = element.getBoundingClientRect().top + window.scrollY - 80;
    window.scrollTo({ top: targetY, behavior: 'smooth' });
  }, []);

  // Update slider progress if the user scrolls normally (mousewheel/trackpad)
  useEffect(() => {
    const handleScroll = () => {
      if (isDraggingSliderRef.current) return;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (maxScroll > 0) {
        setScrollProgress((window.scrollY / maxScroll) * 100);
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Intersection Observer for detecting visible page
  useEffect(() => {
    if (!pdfDocument || isLoading) return;
    const observer = new IntersectionObserver((entries) => {
      if (isDraggingSliderRef.current) return;
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const pageNum = parseInt(entry.target.id.replace('pdf-page-', ''));
          if (!isNaN(pageNum)) setVisiblePage(pageNum);
        }
      });
    }, { root: null, rootMargin: '-5% 0px -50% 0px', threshold: 0 });

    const timeout = setTimeout(() => {
      document.querySelectorAll('[id^="pdf-page-"]').forEach(p => observer.observe(p));
    }, 500);

    return () => {
      clearTimeout(timeout);
      observer.disconnect();
    };
  }, [pdfDocument, isLoading]);

  // TTS auto-scroll effect
  useEffect(() => {
    if (chunks.length > 0 && currentChunkIndex >= 0) {
      const activeChunk = chunks[currentChunkIndex];
      if (activeChunk?.items.length > 0) {
        const requiredPage = activeChunk.items[0].pageNum;
        if (requiredPage !== lastScrolledPageRef.current) {
          lastScrolledPageRef.current = requiredPage;
          scrollToPage(requiredPage);
        }
      }
    }
  }, [currentChunkIndex, chunks, scrollToPage]);

  // Analog Scroll Handler
  const handleAnalogScroll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!pdfDocument) return;
    const progress = parseFloat(e.target.value);
    
    setScrollProgress(progress);
    isDraggingSliderRef.current = true;
    setIsScrolling(true);
    
    // Calculate estimated page for the tooltip
    const estimatedPage = Math.max(1, Math.min(pdfDocument.numPages, Math.ceil((progress / 100) * pdfDocument.numPages)));
    setVisiblePage(estimatedPage);
    
    // Calculate exact pixel position
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const targetY = (progress / 100) * maxScroll;

    // Instant behavior prevents rubber-banding while dragging
    window.scrollTo({ top: targetY, behavior: 'auto' });

    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = window.setTimeout(() => {
      setIsScrolling(false);
      isDraggingSliderRef.current = false;
    }, 1200);
  };

  const handleIpSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const ip = formData.get('serverIp') as string;
    if (!ip.trim()) return;
    setIsConnecting(true);
    setConnectionError(null);
    try {
      const response = await fetch(`http://${ip}/synthesize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: "health check", voice: "af_bella", speed: 1, pitch: 1, sample_rate: 24000 }),
      });
      if (response.ok) {
        setTtsOptions(prev => ({ ...prev, serverIp: ip }));
        localStorage.setItem('tts_server_ip', ip);
        setShowIpModal(false);
      } else {
        throw new Error('Server responded with an error.');
      }
    } catch {
      setConnectionError('Connection failed. Please verify the IP and ensure the server is running.');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      loadPdf(URL.createObjectURL(file));
      lastScrolledPageRef.current = 1;
      setScrollProgress(0); 
    }
  };

  const handleWordClick = (pageNum: number, itemIndex: number) => {
    const targetChunkIndex = chunks.findIndex(chunk =>
      chunk.items.some(item => item.pageNum === pageNum && item.itemIndex === itemIndex)
    );
    if (targetChunkIndex !== -1) setCurrentChunkIndex(targetChunkIndex);
  };

  const activePdfItems = chunks[currentChunkIndex]?.items || [];

  return (
    <div className={`min-h-screen transition-colors duration-300 ${isDarkMode ? 'bg-zinc-950 text-zinc-100 dark' : 'bg-stone-100 text-stone-900'}`}>

      {showIpModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 backdrop-blur-xl bg-black/60">
          <form onSubmit={handleIpSubmit} className="bg-white dark:bg-zinc-900 p-8 rounded-3xl shadow-2xl w-full max-sm:w-[95%] max-w-sm border border-stone-200/50 dark:border-zinc-800/50">
            <h2 className="text-xl font-bold mb-2 tracking-tight text-zinc-900 dark:text-white">Backend Configuration</h2>
            <p className="text-sm opacity-60 mb-6 leading-relaxed text-zinc-600 dark:text-zinc-400">Enter your TTS server IP and port to establish a neural link.</p>
            <div className="space-y-4">
              <div>
                <input autoFocus name="serverIp" type="text" placeholder="e.g. 192.168.1.5:8000" defaultValue={ttsOptions.serverIp}
                  className="w-full bg-stone-100 dark:bg-zinc-800 border-none rounded-2xl px-4 py-3 text-sm font-mono focus:ring-2 focus:ring-zinc-500 transition-all outline-none text-zinc-900 dark:text-white placeholder:text-zinc-400"
                  required disabled={isConnecting} />
                {connectionError && <p className="text-[10px] text-red-500 mt-2 ml-1 leading-tight font-medium">{connectionError}</p>}
              </div>
              <button type="submit" disabled={isConnecting}
                className={`w-full font-bold py-3 rounded-2xl transition-all shadow-lg flex items-center justify-center gap-2 ${isConnecting ? 'bg-zinc-200 dark:bg-zinc-700 text-zinc-400 cursor-not-allowed' : 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:scale-[1.02] active:scale-[0.98]'}`}>
                {isConnecting ? <div className="w-4 h-4 border-2 border-zinc-400 border-t-transparent rounded-full animate-spin" /> : 'Connect to Server'}
              </button>
            </div>
          </form>
        </div>
      )}

      <header className="fixed top-0 left-0 right-0 p-3 sm:p-6 flex justify-between items-center z-50 backdrop-blur-md bg-white/10 dark:bg-zinc-950/50 border-b border-stone-200/20 dark:border-zinc-800/50">
        <label className="text-[10px] sm:text-xs tracking-widest uppercase cursor-pointer opacity-70 hover:opacity-100 font-bold transition-opacity">
          [ Load ]
          <input type="file" accept=".pdf" onChange={handleFileChange} className="hidden" />
        </label>
        {pdfDocument && (
          <span className="text-[10px] sm:text-xs font-mono font-bold uppercase tracking-widest text-amber-500">
            Page {visiblePage} of {pdfDocument.numPages}
          </span>
        )}
        <div className="flex gap-3 sm:gap-4 items-center">
          <button onClick={() => setShowIpModal(true)} className="text-[10px] sm:text-xs tracking-widest uppercase opacity-70 hover:opacity-100 font-bold transition-opacity">[ Server ]</button>
          <button onClick={() => setIsDarkMode(!isDarkMode)} className="text-[10px] sm:text-xs tracking-widest uppercase opacity-70 hover:opacity-100 font-bold transition-opacity">{isDarkMode ? '[ Light ]' : '[ Dark ]'}</button>
        </div>
      </header>

      {pdfDocument && (
        <div className={`fixed right-0 sm:right-4 top-1/2 -translate-y-1/2 z-[60] h-[60vh] flex items-center transition-opacity duration-500 ${isScrolling ? 'opacity-100' : 'opacity-40 hover:opacity-100'}`}>
          <div className="relative h-full flex items-center justify-center w-12">
            
            <input
              type="range"
              min="0"
              max="100"
              step="0.01"
              value={scrollProgress}
              onChange={handleAnalogScroll}
              className="vertical-slider"
              style={{
                position: 'absolute', // Stops the parent flexbox from squishing the width
                width: '60vh',        // Actual visual height on screen
                transform: 'rotate(90deg)',
                transformOrigin: 'center center',
                cursor: 'pointer',
                background: 'transparent',
                margin: 0,
              }}
            />

            {isScrolling && (
              <div className="absolute right-14 top-1/2 -translate-y-1/2 bg-amber-500 text-white font-bold text-xl px-5 py-3 rounded-2xl shadow-2xl border-2 border-white/20 backdrop-blur-md transition-all duration-200 ease-out">
                <span className="text-xs opacity-70 block uppercase tracking-tighter mb-0.5">Page</span>
                {visiblePage}
              </div>
            )}
          </div>
        </div>
      )}

      <main className="max-w-4xl mx-auto pt-20 sm:pt-24 pb-48 sm:pb-40 px-3 sm:px-6 flex flex-col items-center gap-6 sm:gap-8">
        {isLoading && <div className="flex items-center justify-center h-64 opacity-40 text-[10px] sm:text-xs tracking-widest uppercase animate-pulse">Parsing visual streams...</div>}
        {!isLoading && !pdfDocument && (
          <div className="flex flex-col w-full max-w-2xl items-center justify-center min-h-[50vh] opacity-30 text-center border border-dashed border-stone-400 dark:border-zinc-700 rounded-3xl p-8 mt-4">
            <p className="text-sm italic tracking-wide">Drop a PDF or tap 'Load' to begin synthesis.</p>
          </div>
        )}
        {pdfDocument && Array.from({ length: pdfDocument.numPages }, (_, i) => i + 1).map(pageNum => (
          <div key={pageNum} id={`pdf-page-${pageNum}`} className="w-full relative shadow-lg rounded-xl overflow-hidden bg-white dark:bg-zinc-900 border border-stone-200/20 dark:border-zinc-800/50">
            <PdfPageRenderer pdfDoc={pdfDocument} pageNumber={pageNum} activeItems={activePdfItems} onWordClick={handleWordClick} />
          </div>
        ))}
      </main>

      {chunks.length > 0 && <MinimalControlBar isPlaying={isPlaying} options={ttsOptions} setOptions={setTtsOptions} onPlayPause={togglePlayPause} />}
      {isBuffering && <div className="fixed bottom-28 sm:bottom-32 left-1/2 -translate-x-1/2 text-[9px] sm:text-[10px] font-mono tracking-widest uppercase bg-amber-200 text-stone-900 px-3 py-1 rounded-full shadow-lg animate-pulse z-50 whitespace-nowrap">Buffering Audio Streams...</div>}
    </div>
  );
}