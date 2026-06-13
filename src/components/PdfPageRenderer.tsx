import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PdfTextItemRef } from '../hooks/usePdfTtsEngine';

interface PdfPageRendererProps {
  pdfDoc: any;
  pageNumber: number;
  activeItems: PdfTextItemRef[];
  onWordClick: (pageNum: number, itemIndex: number) => void;
}

export function PdfPageRenderer({ pdfDoc, pageNumber, activeItems, onWordClick }: PdfPageRendererProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<any>(null);
  const [textContent, setTextContent] = useState<any>(null);

  useEffect(() => {
    if (!pdfDoc) return;
    let isMounted = true;
    let renderTask: any = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (!isMounted) return;

        // Dynamic Scaling logic: Get container width or default to window width
        const containerWidth = containerRef.current?.clientWidth || window.innerWidth - 32;
        const baseViewport = page.getViewport({ scale: 1.0 });
        const dynamicScale = containerWidth / baseViewport.width;
        
        // Ensure scale is not too extreme but fits the screen
        const vp = page.getViewport({ scale: dynamicScale });
        setViewport(vp);

        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          
          // Use device pixel ratio for sharper rendering on mobile/retina
          const dpr = window.devicePixelRatio || 1;
          canvas.width = vp.width * dpr;
          canvas.height = vp.height * dpr;
          canvas.style.width = `${vp.width}px`;
          canvas.style.height = `${vp.height}px`;
          ctx.scale(dpr, dpr);

          renderTask = page.render({ canvasContext: ctx, viewport: vp });
          await renderTask.promise;
        }

        const tc = await page.getTextContent();
        if (isMounted) setTextContent(tc);

        const textLayerDiv = textLayerRef.current;
        if (textLayerDiv && tc) {
          textLayerDiv.innerHTML = ''; 
          
          const textLayer = new pdfjsLib.TextLayer({
            textContentSource: tc,
            container: textLayerDiv,
            viewport: vp,
          });
          
          await textLayer.render();

          const textElements = Array.from(textLayerDiv.children) as HTMLElement[];
          textElements.forEach((element, index) => {
            element.classList.add('hover:bg-amber-400/10', 'cursor-pointer', 'rounded-sm');
            element.onclick = () => onWordClick(pageNumber, index);
          });
        }

      } catch (error: any) {
        if (error?.name === 'RenderingCancelledException') return;
        console.error(`Page ${pageNumber} render error:`, error);
      }
    };

    renderPage();

    return () => {
      isMounted = false;
      if (renderTask) renderTask.cancel();
    };
  }, [pdfDoc, pageNumber, onWordClick]);

  const itemsOnThisPage = activeItems.filter(item => item.pageNum === pageNumber);

  return (
    <div 
      ref={containerRef}
      className="relative shadow-xl bg-white dark:bg-zinc-900 rounded-lg mx-auto transition-all w-full overflow-hidden"
      style={{ height: viewport ? `${viewport.height}px` : '600px' }}
    >
      {/* 1. Visual Canvas */}
      <canvas ref={canvasRef} className="block mx-auto" />

      {/* 2. Audio Tracking Highlighter */}
      {viewport && textContent && itemsOnThisPage.length > 0 && (
        <div className="absolute inset-0 pointer-events-none z-10">
          {itemsOnThisPage.map((activeRef) => {
            const item = textContent.items[activeRef.itemIndex];
            if (!item || !item.transform) return null;

            const unscaledX = item.transform[4];
            const unscaledY = item.transform[5];
            const fontHeight = item.transform[3]; 

            const tl = viewport.convertToViewportPoint(unscaledX, unscaledY + fontHeight);

            return (
              <div
                key={activeRef.itemIndex}
                className="absolute bg-amber-400/40 mix-blend-multiply dark:mix-blend-darken rounded-sm shadow-[0_0_8px_rgba(251,191,36,0.5)]"
                style={{
                  left: `${tl[0]}px`,
                  top: `${tl[1]}px`,
                  width: `${item.width * viewport.scale}px`,
                  height: `${fontHeight * viewport.scale}px`,
                  padding: '2px',
                  transform: 'translate(-2px, -2px)'
                }}
              />
            );
          })}
        </div>
      )}

      {/* 3. Interactive Audio Trigger Layer */}
      <div 
        ref={textLayerRef} 
        className="textLayer absolute inset-0 z-20 select-none opacity-0 hover:opacity-100" 
        style={{ '--scale-factor': viewport?.scale || 1.0 } as any}
      />
    </div>
  );
}