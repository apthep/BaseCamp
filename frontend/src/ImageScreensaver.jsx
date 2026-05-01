import { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import API_BASE_URL from './config';

function ImageScreensaver() {
  const [screensavers, setScreensavers] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const preloadedRef = useRef(new Set());
  const containerRef = useRef(null);
  const isVisibleRef = useRef(true);
  
  // Fetch list of available screensavers and preload first image immediately
  useEffect(() => {
    const fetchScreensavers = async () => {
      try {
        const response = await axios.get(`${API_BASE_URL}/api/screensavers`);
        if (response.data && response.data.screensavers && response.data.screensavers.length > 0) {
          const screensaverList = response.data.screensavers;
          setScreensavers(screensaverList);
          setCurrentIndex(0);
          
          // Immediately preload first image with highest priority
          if (screensaverList.length > 0) {
            const firstImg = new Image();
            firstImg.src = `/${screensaverList[0]}`;
            firstImg.fetchPriority = 'high';
            preloadedRef.current.add(screensaverList[0]);
            
            // Preload next 2 images in background
            for (let i = 1; i < Math.min(3, screensaverList.length); i++) {
              const img = new Image();
              img.src = `/${screensaverList[i]}`;
              img.fetchPriority = 'low';
              preloadedRef.current.add(screensaverList[i]);
            }
          }
        }
      } catch (error) {
        console.error('Failed to fetch screensavers:', error);
      }
    };
    
    fetchScreensavers();
  }, []);
  
  // Intersection Observer - only preload when visible
  useEffect(() => {
    if (!containerRef.current || screensavers.length === 0) return;
    
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(entry => {
          isVisibleRef.current = entry.isIntersecting;
        });
      },
      { threshold: 0.1 }
    );
    
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [screensavers]);
  
  // Aggressively preload current, next, and previous images when visible
  useEffect(() => {
    if (screensavers.length === 0 || !isVisibleRef.current) return;
    
    const current = screensavers[currentIndex];
    const next = screensavers[(currentIndex + 1) % screensavers.length];
    const prev = screensavers[(currentIndex - 1 + screensavers.length) % screensavers.length];
    
    // Preload current with high priority
    if (current && !preloadedRef.current.has(current)) {
      const img = new Image();
      img.src = `/${current}`;
      img.fetchPriority = 'high';
      preloadedRef.current.add(current);
    }
    
    // Preload next and prev with low priority
    [next, prev].forEach((screensaver) => {
      if (screensaver && !preloadedRef.current.has(screensaver)) {
        const img = new Image();
        img.src = `/${screensaver}`;
        img.fetchPriority = 'low';
        preloadedRef.current.add(screensaver);
      }
    });
    
    // Preload remaining images in background when idle
    if (window.requestIdleCallback) {
      window.requestIdleCallback(() => {
        screensavers.forEach((screensaver) => {
          if (!preloadedRef.current.has(screensaver)) {
            const img = new Image();
            img.src = `/${screensaver}`;
            img.fetchPriority = 'low';
            preloadedRef.current.add(screensaver);
          }
        });
      }, { timeout: 2000 });
    }
  }, [screensavers, currentIndex]);
  
  const handleClick = useCallback((e) => {
    e.stopPropagation();
    if (screensavers.length > 1) {
      // Use requestAnimationFrame for smoother updates
      requestAnimationFrame(() => {
        setCurrentIndex(prev => (prev + 1) % screensavers.length);
      });
    }
  }, [screensavers.length]);
  
  if (!screensavers || screensavers.length === 0) {
    return null;
  }
  
  const safeIndex = Math.max(0, Math.min(currentIndex, screensavers.length - 1));
  const currentScreensaver = screensavers[safeIndex];
  
  return (
    <div 
      ref={containerRef}
      style={{ 
        height: '100%', 
        width: '100%', 
        position: 'relative',
        overflow: 'hidden',
        cursor: 'pointer',
        WebkitTapHighlightColor: 'transparent',
        touchAction: 'manipulation',
        zIndex: 1,
        transform: 'translateZ(0)',
        willChange: 'contents'
      }}
      onClick={handleClick}
    >
      <img 
        key={currentScreensaver}
        src={`/${currentScreensaver}`}
        alt={`Screensaver ${safeIndex + 1}`}
        loading="eager"
        decoding="async"
        fetchPriority="high"
        style={{ 
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%', 
          height: '100%', 
          objectFit: 'cover',
          objectPosition: 'center',
          borderRadius: '8px',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          pointerEvents: 'none',
          transform: 'translateZ(0)',
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
          imageRendering: 'auto',
          willChange: 'auto'
        }}
        onError={(e) => {
          e.target.style.display = 'none';
        }}
      />
      {screensavers.length > 1 && (
        <div style={{
          position: 'absolute',
          bottom: '20px',
          right: '20px',
          color: 'rgba(255, 255, 255, 0.6)',
          fontSize: '0.75rem',
          backgroundColor: 'rgba(0, 0, 0, 0.3)',
          padding: '4px 8px',
          borderRadius: '4px',
          pointerEvents: 'none',
          userSelect: 'none',
          zIndex: 10
        }}>
          {safeIndex + 1} / {screensavers.length}
        </div>
      )}
    </div>
  );
}

export default ImageScreensaver;
