import { useEffect, useState, useMemo, memo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckSquare, Square, Flame } from 'lucide-react';
import confetti from 'canvas-confetti';

// Separate isolated component for milestone animation - not affected by parent re-renders
const MilestoneAnimation = ({ milestone, onComplete }) => {
  if (!milestone) return null;

  return createPortal(
    <motion.div
      key={milestone.id}
      initial={{ 
        opacity: 0,
        scale: 0,
        x: '-50%',
        y: '-50%'
      }}
      animate={{ 
        opacity: [0, 1, 1, 0],
        scale: [0, 1.2, 1],
        x: '-50%',
        y: '-50%'
      }}
      exit={{ opacity: 0 }}
      transition={{ 
        duration: 2.5,
        opacity: {
          times: [0, 0.1, 0.8, 1],
          duration: 2.5
        },
        scale: {
          type: "spring",
          stiffness: 600,
          damping: 20,
          mass: 0.4
        },
        x: { duration: 0 },
        y: { duration: 0 }
      }}
      onAnimationComplete={onComplete}
      style={{
        position: 'fixed',
        left: '50%',
        top: '50%',
        zIndex: 999998,
        pointerEvents: 'none',
        fontFamily: 'Courier Prime, monospace',
        fontSize: '3rem',
        fontWeight: '800',
        color: '#ffed4e',
        textShadow: '0 0 20px rgba(255, 237, 78, 0.9), 0 0 40px rgba(255, 237, 78, 0.7), 0 4px 12px rgba(0, 0, 0, 0.9), 0 0 60px rgba(255, 237, 78, 0.5)',
        letterSpacing: '4px',
        textTransform: 'uppercase',
        whiteSpace: 'nowrap'
      }}
    >
      {milestone.streak} DAY STREAK
    </motion.div>,
    document.body
  );
};

function HabitTracker({ habits = [], onToggle }) {
  const total = habits.length;
  const completed = habits.filter(h => h.done).length;
  const progress = total === 0 ? 0 : (completed / total) * 100;

  // Helper functions for completion state tracking
  const getCompletionKey = () => {
    return `${total}-${completed}-${habits.map(h => `${h.id}-${h.done}`).sort().join(',')}`;
  };
  
  const hasShownConfettiForState = () => {
    const key = getCompletionKey();
    const stored = localStorage.getItem('confetti-shown');
    return stored === key;
  };
  
  // Initialize showAccomplished synchronously to prevent flash
  const allComplete = progress === 100 && total > 0 && completed === total;
  
  const [showAccomplished, setShowAccomplished] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const [fadeOutTasks, setFadeOutTasks] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [currentMilestone, setCurrentMilestone] = useState(null);
  const milestoneQueue = useRef([]);
  const previousStreaks = useRef({});
  const isAnimatingMilestone = useRef(false);

  const markConfettiShown = () => {
    const key = getCompletionKey();
    localStorage.setItem('confetti-shown', key);
  };

  useEffect(() => {
    const allComplete = progress === 100 && total > 0 && completed === total;
    
    if (allComplete) {
      const hasShownForThisState = hasShownConfettiForState();
      
      // Always show the GIF when completing all tasks
      setShowGif(true);
      setFadeOutTasks(true);
      setIsFadingOut(false);

      // Only fire confetti if we haven't shown it for this exact completion state
      if (!hasShownForThisState) {
    confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.7 },
          colors: ['#a4c96a', '#e8e4d2', '#d67c7c']
        });
        markConfettiShown();
      }
        
        // Start fading out GIF after 4 seconds
        const gifTimer = setTimeout(() => {
          setIsFadingOut(true);
          // Remove from DOM after fade completes (0.2s fade + small buffer)
          setTimeout(() => {
            setShowGif(false);
          }, 250);
        }, 4000);
        
        // Show accomplished screen after GIF fades out (fade takes ~0.2s, so total ~4.2s)
        const accomplishedTimer = setTimeout(() => {
          setShowAccomplished(true);
        }, 4200);
        
        return () => {
          clearTimeout(gifTimer);
          clearTimeout(accomplishedTimer);
        };
    } else {
      // Reset when not all complete
      setShowAccomplished(false);
      setShowGif(false);
      setFadeOutTasks(false);
      setIsFadingOut(false);
      // Clear confetti tracking when tasks become incomplete (so it can replay if completed again)
      localStorage.removeItem('confetti-shown');
    }
  }, [progress, total, completed, habits]);

  // Detect milestone streaks (7, 30, 50, then every 50)
  const isMilestone = useCallback((streak) => {
    if (streak === 7 || streak === 30 || streak === 50) return true;
    if (streak > 50 && streak % 50 === 0) return true;
    return false;
  }, []);

  // Process milestone queue
  const processMilestoneQueue = useCallback(() => {
    if (milestoneQueue.current.length > 0 && !isAnimatingMilestone.current) {
      const nextMilestone = milestoneQueue.current.shift();
      isAnimatingMilestone.current = true;
      setCurrentMilestone(nextMilestone);
      
      // Fire confetti for this milestone
      const particleCount = nextMilestone.particleCount;
      confetti({
        particleCount: particleCount,
        spread: 70,
        origin: { y: 0.5 },
        colors: ['#7db0b8', '#e8e4d2', '#a4c96a'],
        gravity: 0.8,
        ticks: 120
      });
    }
  }, []);

  // Track streak changes and detect milestones
  useEffect(() => {
    habits.forEach(habit => {
      const currentStreak = habit.streak || 0;
      const previousStreak = previousStreaks.current[habit.id] || 0;
      
      // Only process if streak actually increased (not just changed)
      const streakIncreased = currentStreak > previousStreak;
      
      // If streak increased and hit a milestone
      if (streakIncreased && isMilestone(currentStreak) && habit.done) {
        // More confetti for longer milestones
        let particleCount = 50; // Base: 7 and 30 days
        if (currentStreak >= 50 && currentStreak < 100) {
          particleCount = 75; // 50 days
        } else if (currentStreak >= 100) {
          particleCount = 100; // 100+ days (every 50)
        }
        
        const milestone = {
          id: `${habit.id}-${currentStreak}-${Date.now()}`,
          streak: currentStreak,
          taskId: habit.id,
          timestamp: Date.now(),
          particleCount: particleCount
        };
        
        // Add to queue or show immediately if nothing is currently showing
        if (isAnimatingMilestone.current) {
          milestoneQueue.current.push(milestone);
        } else {
          isAnimatingMilestone.current = true;
          setCurrentMilestone(milestone);
          // Fire confetti immediately
          confetti({
            particleCount: particleCount,
            spread: 70,
            origin: { y: 0.5 },
            colors: ['#7db0b8', '#e8e4d2', '#a4c96a'],
            gravity: 0.8,
            ticks: 120
          });
        }
      }
      
      // Update previous streak tracking (even if streak decreased, track the change)
      previousStreaks.current[habit.id] = currentStreak;
    });
  }, [habits, isMilestone]);

  // Process queue when current milestone completes
  useEffect(() => {
    if (!currentMilestone && milestoneQueue.current.length > 0) {
      processMilestoneQueue();
    }
  }, [currentMilestone, processMilestoneQueue]);

  // Sorting: Done items sink to bottom - memoized
  const sortedHabits = useMemo(() => {
    return [...habits].sort((a, b) => Number(a.done) - Number(b.done));
  }, [habits]);

  // Handle milestone animation completion
  const handleMilestoneComplete = useCallback(() => {
    setCurrentMilestone(null);
    isAnimatingMilestone.current = false;
    // Process next milestone in queue
    processMilestoneQueue();
  }, [processMilestoneQueue]);

  // Celebration GIF Portal Component
  const GifPortal = () => {
    // Don't show GIF if Mission Accomplished screen is showing
    if (showAccomplished) {
      return null;
    }
    if (!showGif && !isFadingOut) {
      return null;
    }
    
    return createPortal(
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 999999,
          pointerEvents: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent'
        }}
      >
        <motion.img 
          key="celebration-gif"
          src="/celebration.gif" 
          alt="Celebration"
          initial={{ opacity: 1 }}
          animate={{ opacity: isFadingOut ? 0 : 1 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          style={{
            width: '600px',
            height: '600px',
            maxWidth: '90vw',
            maxHeight: '90vh',
            objectFit: 'contain',
            display: 'block',
            filter: 'drop-shadow(0 0 0 transparent)',
            willChange: 'opacity'
          }}
          onError={() => {
            setShowGif(false);
          }}
          onLoad={() => {
            // GIF loaded successfully
          }}
        />
      </div>,
      document.body
    );
  };

  // Mission Accomplished Screen - Vintage Style
  if (showAccomplished && progress === 100) {
    return (
      <div style={{ 
        height: '100%', 
        display: 'flex', 
        flexDirection: 'column', 
        boxSizing: 'border-box', 
        justifyContent: 'center', 
        alignItems: 'center', 
        position: 'relative',
        background: '#0e1712',
        border: '2px solid #8c7b6c',
        borderRadius: '12px',
        padding: '40px',
        backdropFilter: 'blur(10px)',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)'
      }}>
        {/* Dark texture overlay */}
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundImage: `
            repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(14, 23, 18, 0.6) 2px, rgba(14, 23, 18, 0.6) 4px),
            repeating-linear-gradient(90deg, transparent, transparent 2px, rgba(14, 23, 18, 0.6) 2px, rgba(14, 23, 18, 0.6) 4px),
            repeating-linear-gradient(45deg, transparent, transparent 1px, rgba(20, 30, 24, 0.2) 1px, rgba(20, 30, 24, 0.2) 2px)
          `,
          pointerEvents: 'none'
        }} />
        
        {/* Decorative border corners */}
        <div style={{
          position: 'absolute',
          top: '15px',
          left: '15px',
          width: '30px',
          height: '30px',
          borderTop: '2px solid #8c7b6c',
          borderLeft: '2px solid #8c7b6c'
        }} />
        <div style={{
          position: 'absolute',
          top: '15px',
          right: '15px',
          width: '30px',
          height: '30px',
          borderTop: '2px solid #8c7b6c',
          borderRight: '2px solid #8c7b6c'
        }} />
        <div style={{
          position: 'absolute',
          bottom: '15px',
          left: '15px',
          width: '30px',
          height: '30px',
          borderBottom: '2px solid #8c7b6c',
          borderLeft: '2px solid #8c7b6c'
        }} />
        <div style={{
          position: 'absolute',
          bottom: '15px',
          right: '15px',
          width: '30px',
          height: '30px',
          borderBottom: '2px solid #8c7b6c',
          borderRight: '2px solid #8c7b6c'
        }} />
        
        {/* Main content */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.2, ease: "easeOut" }}
          style={{ 
            textAlign: 'center', 
            zIndex: 1,
            maxWidth: '500px'
          }}
        >
          {/* Ornamental divider */}
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1, ease: "easeOut", delay: 0.3 }}
            style={{
              marginBottom: '30px',
              borderTop: '1px solid #8c7b6c',
              position: 'relative'
            }}
          >
            <div style={{
              position: 'absolute',
              left: '50%',
              top: '-8px',
              transform: 'translateX(-50%)',
              width: '16px',
              height: '16px',
              background: 'var(--bg-dark)',
              border: '1px solid #8c7b6c',
              borderRadius: '50%'
            }} />
          </motion.div>
          
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut", delay: 0.5 }}
            style={{
              fontSize: '2.8rem',
              fontWeight: '700',
              margin: 0,
              color: 'var(--text-primary)',
              fontFamily: 'Courier Prime, monospace',
              marginBottom: '25px',
              letterSpacing: '2px',
              textTransform: 'uppercase',
              lineHeight: 1.3
            }}
          >
            Level Completed
          </motion.h2>
          
          {/* Decorative line */}
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.8, ease: "easeOut", delay: 0.7 }}
            style={{
              width: '100px',
              height: '1px',
              background: '#8c7b6c',
              margin: '0 auto 25px',
              position: 'relative'
            }}
          >
            <div style={{
              position: 'absolute',
              left: '50%',
              top: '-3px',
              transform: 'translateX(-50%)',
              width: '6px',
              height: '6px',
              background: '#8c7b6c',
              borderRadius: '50%'
            }} />
          </motion.div>
          
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1, ease: "easeOut", delay: 0.9 }}
            style={{
              fontSize: '1.2rem',
              color: 'var(--text-secondary)',
              fontStyle: 'italic',
              margin: 0,
              lineHeight: 1.8,
              fontFamily: 'Courier Prime, monospace',
              letterSpacing: '0.5px'
            }}
          >
            Take a deep breath and relax.
          </motion.p>
          
          {/* Bottom ornamental divider */}
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1, ease: "easeOut", delay: 1.1 }}
            style={{
              marginTop: '30px',
              borderTop: '1px solid #8c7b6c',
              position: 'relative'
            }}
          >
            <div style={{
              position: 'absolute',
              left: '50%',
              top: '-8px',
              transform: 'translateX(-50%)',
              width: '16px',
              height: '16px',
              background: 'var(--bg-dark)',
              border: '1px solid #8c7b6c',
              borderRadius: '50%'
            }} />
          </motion.div>
        </motion.div>
      </div>
    );
  }

  return (
    <>
      <GifPortal />
      <MilestoneAnimation milestone={currentMilestone} onComplete={handleMilestoneComplete} />
      <div 
        className="glass-panel" 
        style={{ height: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', overflow: 'hidden' }}
      >
        
        <motion.div
          animate={{ opacity: fadeOutTasks ? 0 : 1 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          style={{ flex: 1, display: 'flex', flexDirection: 'column' }}
        >
          {/* Compact Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <h2 style={{ margin: 0, fontSize: '1.5rem' }}>Missions</h2>
            <span style={{ fontSize: '1.3rem', color: 'var(--accent-green)' }}>
              {Math.round(progress)}%
        </span>
      </div>

      {/* Progress Bar - Game Style */}
      <div style={{ 
            height: '10px', 
        background: 'rgba(0,0,0,0.5)', 
            borderRadius: '2px', 
            marginBottom: '12px',
        border: '2px solid #4a7c59',
        boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.8), 0 0 0 1px rgba(0,0,0,0.3)',
        position: 'relative',
        overflow: 'hidden'
      }}>
        {progress > 0 && (
          <motion.div 
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.2 }}
            style={{ 
              height: '100%', 
              background: 'linear-gradient(to bottom, #6ee37e 0%, #4a9c5a 50%, #2d7a3d 100%)',
              borderRadius: '1px',
              boxShadow: '0 0 8px rgba(110, 227, 126, 0.6), inset 0 1px 0 rgba(255,255,255,0.2)',
              borderRight: '1px solid rgba(110, 227, 126, 0.8)',
              position: 'relative',
              overflow: 'hidden',
              minWidth: 0
            }}
          >
            {/* Shimmer effect */}
            <motion.div
              animate={{ 
                x: ['-100%', '200%']
              }}
              transition={{ 
                duration: 2,
                repeat: Infinity,
                repeatDelay: 1,
                ease: "easeInOut"
              }}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                bottom: 0,
                background: 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.3) 50%, transparent 100%)',
                width: '50%',
                height: '100%'
              }}
            />
          </motion.div>
        )}
      </div>

          {/* List Area - fills remaining height */}
          <div style={{ 
            flex: 1,
            display: 'flex', 
            flexDirection: 'column', 
            gap: '12px',
            paddingRight: '5px',
            minHeight: 0,
            overflow: 'hidden'
          }}>
            <AnimatePresence>
              {sortedHabits.map((habit) => (
                <motion.div 
                  key={habit.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ 
                    layout: { duration: 0.2, ease: "easeOut" },
                    opacity: { duration: 0.1 }
                  }}
                  onClick={() => onToggle(habit.id)}
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'space-between',
                    padding: '14px 15px',
                    background: habit.done ? 'rgba(164, 201, 106, 0.05)' : 'rgba(255,255,255,0.03)',
                    border: habit.done ? '1px solid transparent' : '1px solid var(--glass-border)',
                    borderLeft: habit.done ? '4px solid transparent' : '4px solid var(--accent-cyan)',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    opacity: habit.done ? 0.5 : 1,
                    flex: '1 1 0',
                    minHeight: 0,
                    maxHeight: '100%',
                    willChange: 'transform, opacity'
                  }}
                >
                  <span style={{ 
                    textDecoration: habit.done ? 'line-through' : 'none',
                    fontSize: '1.1rem',
                    fontWeight: habit.done ? '400' : '600',
                    lineHeight: '1.4',
                    flex: 1
                  }}>
                    {habit.task}
                  </span>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  
                    {/* === ANIMATED STREAK BADGE === */}
                    {habit.done && (
                      <motion.div 
                        layout
                        animate={habit.streak > 0 ? {
                          boxShadow: [
                            '0 0 0px rgba(255, 140, 0, 0)',
                            '0 0 12px rgba(255, 140, 0, 0.4)',
                            '0 0 6px rgba(255, 140, 0, 0.2)'
                          ]
                        } : {}}
                        transition={{ 
                          layout: { duration: 0.2, ease: "easeOut" },
                          default: { duration: 0.4, delay: 0.05 }
                        }}
                        style={{ 
                          display: 'flex', 
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0px', // Gap is handled by the margin in the animation
                          padding: '2px 6px',
                          background: 'rgba(255, 140, 0, 0.15)',
                          borderRadius: '4px',
                          border: '1px solid rgba(255, 140, 0, 0.3)',
                          overflow: 'hidden' // Keeps the sliding text clean
                        }}
                      >
                        <motion.div
                          key={`flame-${habit.id}-${habit.streak}`}
                          initial={habit.streak > 0 ? { scale: 1 } : false}
                          animate={habit.streak > 0 ? {
                            scale: [1, 1.1, 1]
                          } : { scale: 1 }}
                          transition={{
                            type: "spring",
                            stiffness: 500,
                            damping: 35,
                            duration: 0.3
                          }}
                          style={{ 
                            display: 'flex', 
                            alignItems: 'center',
                            justifyContent: 'center',
                            lineHeight: 1,
                            margin: 0,
                            padding: 0
                          }}
                        >
                          <Flame size={14} color="#ff8c00" style={{ flexShrink: 0, display: 'block', transform: 'translateY(-1px)' }} />
                        </motion.div>
                        
                        <AnimatePresence>
                          {/* Only show number when backend has returned actual streak value */}
                          {habit.streak > 0 && (
                            <motion.div
                              key={`streak-${habit.id}-${habit.streak}`}
                              initial={{ 
                                scale: 0,
                                opacity: 0,
                                marginLeft: 0,
                                y: 0
                              }}
                              animate={{ 
                                scale: [0, 1.1, 1],
                                opacity: 1,
                                marginLeft: 4,
                                y: 1
                              }}
                              exit={{ 
                                scale: 0,
                                opacity: 0,
                                marginLeft: 0,
                                y: 0,
                                transition: { duration: 0.2 }
                              }}
                              transition={{ 
                                type: "spring", 
                                stiffness: 600,
                                damping: 40,
                                mass: 0.4,
                                duration: 0.35
                              }}
                              style={{ 
                                fontSize: '0.85rem',
                                color: '#ff8c00',
                                fontWeight: '700',
                                lineHeight: 1,
                                whiteSpace: 'nowrap',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                margin: 0,
                                padding: 0
                              }}
                            >
                              {habit.streak}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    )}
                    {/* ================================= */}

                    {habit.done 
                      ? <CheckSquare size={22} color="var(--accent-green)" /> 
                      : <Square size={22} color="var(--text-secondary)" />
                    }
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </>
  );
}

export default memo(HabitTracker);