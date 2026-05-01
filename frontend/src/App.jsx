import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import './App.css';
import { 
  CloudSun, 
  CalendarClock, 
  Layers, 
  TrendingUp,
  Sun,
  Moon,
  Cloud,
  CloudRain,
  CloudMoonRain,
  CloudSnow,
  CloudLightning,
  CloudDrizzle,
  Wind,
  CloudFog,
  CloudMoon,
  Clock,
  Calendar,
  Bike,
  Car,
  BookOpen,
  Cpu,
  HardDrive,
  Wifi,
  Activity,
  Thermometer,
  ArrowDown,
  ArrowUp,
  Signal,
  Droplet,
  Snowflake,
  UmbrellaOff,
  Bubbles,
  Zap,
  ThermometerSnowflake
} from 'lucide-react';
import HabitTracker from './HabitTracker';
import SystemHealth from './SystemHealth';
import ImageScreensaver from './ImageScreensaver';
import MotorcycleIcon from './components/MotorcycleIcon';
import axios from 'axios';
import API_BASE_URL from './config';

function App() {
  const [viewMode, setViewMode] = useState('missions');
  const [time, setTime] = useState(new Date());
  const [showCanvas, setShowCanvas] = useState(false);
  const [canvasAssignments, setCanvasAssignments] = useState([]);
  const [canvasLoaded, setCanvasLoaded] = useState(false);
  const canvasScrollRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const [data, setData] = useState({
    habits: [],
    weather: { temp: 72, condition: 'Partly Cloudy', precipitation_chance: 45 },
    finance: [],
    calendar: [],
    market_status: { is_open: false, message: 'Checking...' }
  });

  useEffect(() => {
    const fetchData = async () => {
      // Don't make API calls if network is offline
      if (!navigator.onLine) {
        return;
      }
      // Pause updates when screensaver is active to prioritize resources
      if (viewMode === 'screensaver') {
        return;
      }
      try {
        const response = await axios.get(`${API_BASE_URL}/api/data`);
        // Merge with existing state to preserve defaults if API returns incomplete data
        setData(prev => {
          const newWeather = response.data.weather ?? prev.weather ?? { temp: 72, condition: 'Partly Cloudy', precipitation_chance: 45 };
          
          return {
            habits: response.data.habits ?? prev.habits ?? [],
            weather: newWeather,
            finance: response.data.finance ?? prev.finance ?? [],
            calendar: response.data.calendar ?? prev.calendar ?? [],
            market_status: response.data.market_status ?? prev.market_status ?? { is_open: false, message: 'Checking...' }
          };
        });
      } catch (error) {
        // Silent error handling - don't crash on network errors
        // Don't update state on error - keep existing data
      }
    };
    fetchData();
    // Reduce update frequency when screensaver is active to free up resources
    const updateInterval = viewMode === 'screensaver' ? 60000 : 30000;
    const interval = setInterval(fetchData, updateInterval);
    return () => clearInterval(interval);
  }, [viewMode]);
  
  // Filter and sort calendar items (only recalculates when calendar data changes)
  const filteredCalendarItems = useMemo(() => {
    const now = new Date();
    const todayDate = now.toDateString();
    
    // Get raw calendar data
    let rawCalendar = [];
    if (Array.isArray(data.calendar)) {
      rawCalendar = data.calendar;
    } else if (data.calendar && typeof data.calendar === 'object' && data.calendar.event && data.calendar.event !== 'Loading...') {
      rawCalendar = [data.calendar];
    }
    
    // Filter items (only based on date, not time - this doesn't need to update every second)
    const filtered = rawCalendar
      .filter(item => {
        // Always keep "Tap to Login" or "All is clear" messages
        if (item.event === 'All is clear' || item.event === 'Tap to Login') {
          return true;
        }
        
        // Must have startDateTime to process
        if (!item.startDateTime) {
          return false;
        }
        
        try {
          const startTime = new Date(item.startDateTime);
          const startDate = startTime.toDateString();
          
          // Filter: Must be strictly occurring Today
          return startDate === todayDate;
        } catch (e) {
          return true;
        }
      })
      .map(item => {
        // Format displayTime (doesn't change over time)
        let displayTime = item.time || '';
        if (item.startDateTime) {
          try {
            const startTime = new Date(item.startDateTime);
            const hours = startTime.getHours().toString().padStart(2, '0');
            const minutes = startTime.getMinutes().toString().padStart(2, '0');
            displayTime = `${hours}:${minutes}`;
          } catch (e) {
            // Keep existing time if parsing fails
          }
        }
        
        return {
          ...item,
          displayTime
        };
      })
      .sort((a, b) => {
        // Sort by start time
        try {
          if (a.startDateTime && b.startDateTime) {
            return new Date(a.startDateTime) - new Date(b.startDateTime);
          }
          // Keep "All is clear" and "Tap to Login" at the end
          if (a.event === 'All is clear' || a.event === 'Tap to Login') return 1;
          if (b.event === 'All is clear' || b.event === 'Tap to Login') return -1;
          return 0;
        } catch (e) {
          return 0;
        }
      });
    
    return filtered;
  }, [data.calendar]); // Only recalculate when calendar data changes
  
  // Active calendar items - adds isNow status and filters finished events (updates every second)
  const activeCalendarItems = useMemo(() => {
    const now = new Date();
    
    return filteredCalendarItems
      .filter(item => {
        // Always keep "Tap to Login" or "All is clear" messages
        if (item.event === 'All is clear' || item.event === 'Tap to Login') {
          return true;
        }
        
        // Filter: Must not have finished yet (endDateTime > now)
        if (item.endDateTime) {
          try {
            const endTime = new Date(item.endDateTime);
            if (endTime <= now) {
              return false;
            }
          } catch (e) {
            // Keep item if parsing fails
          }
        } else if (item.endTime) {
          // Fallback: use endTime if endDateTime not available
          try {
            const [hours, minutes] = item.endTime.split(':').map(Number);
            const eventEndTime = new Date();
            eventEndTime.setHours(hours, minutes || 0, 0, 0);
            const eventEndDate = eventEndTime.toDateString();
            const todayDate = now.toDateString();
            if (eventEndDate === todayDate && eventEndTime <= now) {
              return false;
            }
          } catch (e) {
            // Keep item if parsing fails
          }
        }
        
        return true;
      })
      .map(item => {
        // Calculate isNow status (this is the only thing that needs to update every second)
        let isNow = false;
        
        if (item.event !== 'All is clear' && item.event !== 'Tap to Login') {
          if (item.startDateTime && item.endDateTime) {
            try {
              const startTime = new Date(item.startDateTime);
              const endTime = new Date(item.endDateTime);
              isNow = startTime <= now && now <= endTime;
            } catch (e) {
              // Keep default false if parsing fails
            }
          }
        }
        
        return {
          ...item,
          isNow
        };
      })
      .slice(0, 2); // Keep only top 2 items
  }, [filteredCalendarItems, time]); // Recalculate when filtered items change OR time updates

  // Fetch Canvas assignments on startup and when showing Canvas view
  useEffect(() => {
    const fetchCanvasAssignments = async () => {
      // Don't make API calls if network is offline
      if (!navigator.onLine) {
        return;
      }
      try {
        const response = await axios.get(`${API_BASE_URL}/api/canvas/assignments`);
        const assignments = response.data.assignments || [];
        setCanvasAssignments(assignments);
        setCanvasLoaded(true); // Mark as successfully loaded
      } catch (error) {
        // Silent error handling - keep existing assignments on error
        // Use functional update to check current loaded state
        setCanvasLoaded(prevLoaded => {
          // Only clear assignments if we've never successfully loaded before
          // This prevents assignments from disappearing on temporary errors
          if (!prevLoaded) {
            setCanvasAssignments([]);
          }
          // Otherwise, keep the existing assignments
          return prevLoaded; // Don't change loaded state on error
        });
      }
    };
    
    // Fetch immediately on mount (startup)
    fetchCanvasAssignments();
    
    // Refresh every 30 seconds
    const interval = setInterval(fetchCanvasAssignments, 30000);
    return () => clearInterval(interval);
  }, []); // Empty dependency array - fetch on mount and keep refreshing

  const toggleHabit = useCallback(async (id) => {
    // Optimistic update - toggle immediately in local state
    let wasChecked = false;
    let currentStreak = 0;
    setData(prev => {
      const habit = prev.habits.find(h => h.id === id);
      wasChecked = habit?.done || false;
      currentStreak = habit?.streak || 0;
      
      const updatedHabits = prev.habits.map(habit => {
        if (habit.id === id) {
          const newDone = !habit.done;
          // If unchecking, reset streak to 0
          // If checking, keep streak as is (will be updated by backend)
          const newStreak = newDone ? (habit.streak || 0) : 0;
          return { ...habit, done: newDone, streak: newStreak };
        }
        return habit;
      });
      return { ...prev, habits: updatedHabits };
    });
    
    // Sync with backend
    try {
      const response = await axios.post(`${API_BASE_URL}/api/toggle-habit`, { id });
      setData(prev => ({ ...prev, habits: response.data.habits }));
    } catch (error) {
      // Silent error handling - optimistic update already applied
    }
  }, []);

  const militaryTime = useMemo(() => time.toLocaleTimeString('en-US', { 
    hour12: false, hour: '2-digit', minute: '2-digit' 
  }), [time]);

  const dateString = useMemo(() => time.toLocaleDateString('ja-JP', { 
    weekday: 'long', month: 'long', day: 'numeric' 
  }), [time]);

  const cycleViewMode = useCallback(() => {
    // Use requestAnimationFrame to defer the state update and prevent blocking
    requestAnimationFrame(() => {
      setViewMode(prev => {
        if (prev === 'missions') return 'system';
        if (prev === 'system') return 'screensaver';
        return 'missions';
      });
    });
  }, []);

  const WeatherIcon = useMemo(() => {
    const condition = data.weather?.condition;
    if (!condition) return CloudSun;
    
    // Check if it's dark (7 PM to 8 AM)
    const hour = time.getHours();
    const isDark = hour >= 19 || hour < 8;
    
    const lower = condition.toLowerCase();
    
    // Use moon versions when dark (only for icons that have moon variants)
    if (lower.includes('clear') || lower.includes('sunny')) {
      return isDark ? Moon : Sun;
    }
    if (lower.includes('rain') || lower.includes('shower') || lower.includes('drizzle')) {
      return isDark ? CloudMoonRain : (lower.includes('drizzle') ? CloudDrizzle : CloudRain);
    }
    if (lower.includes('snow')) {
      // No moon version for snow, use regular CloudSnow
      return CloudSnow;
    }
    if (lower.includes('thunder') || lower.includes('storm')) {
      // No moon version for lightning, use regular CloudLightning
      return CloudLightning;
    }
    if (lower.includes('wind')) {
      return Wind; // Wind icon doesn't have a moon version
    }
    if (lower.includes('fog') || lower.includes('mist')) {
      return CloudFog; // Fog icon doesn't have a moon version
    }
    if (lower.includes('cloud')) {
      return isDark ? CloudMoon : CloudSun;
    }
    return isDark ? CloudMoon : CloudSun;
  }, [data.weather?.condition, time]);

  const handleCalendarClick = useCallback(() => {
    // Handle both array and object formats
    let hasCalendarData = false;
    if (Array.isArray(data.calendar) && data.calendar.length > 0) {
      hasCalendarData = true;
    } else if (data.calendar && typeof data.calendar === 'object' && data.calendar.event && data.calendar.event !== 'Loading...') {
      hasCalendarData = true;
    }
    
    if (!hasCalendarData) {
      window.location.href = `${API_BASE_URL}/login`;
    }
  }, [data.calendar]);

  const financeList = useMemo(() => {
    if (!data.finance || data.finance.length === 0) return null;
    return data.finance.slice(0, 4);
  }, [data.finance]);

  // --- NIGHT LIGHT ENGINE ---
  const [nightOpacity, setNightOpacity] = useState(0);

  useEffect(() => {
    const checkTime = () => {
      const hour = new Date().getHours();
      const isNight = hour >= 19 || hour < 8;
      setNightOpacity(isNight ? 0.6 : 0);
    };

    checkTime();
    const interval = setInterval(checkTime, 60000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="dashboard-grid">
      <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        backgroundColor: '#ff8c00',
        opacity: nightOpacity,
        pointerEvents: 'none',
        zIndex: 9999,
        mixBlendMode: 'multiply',
        transition: 'opacity 3s ease-in-out'
      }} />

      <header className="header-zone">
        <div>
          <h1 style={{ fontSize: '3.5rem', margin: 0, marginBottom: '-8px', fontWeight: '700', lineHeight: 1 }}>{militaryTime}</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '-4px' }}>
            <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '1.2rem' }}>{dateString}</p>
            {(() => {
              const rideStatus = data.weather?.ride_status;
              const iconColor = rideStatus?.color || 'green';
              return (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  lineHeight: 0,
                  marginTop: '-5px'
                }}>
                  <MotorcycleIcon size={42} color={iconColor} />
                </div>
              );
            })()}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', marginTop: '8px' }}>
          {/* Weather Widget */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '-6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <WeatherIcon size={40} color="var(--accent-cyan)" />
              </div>
              <h2 style={{ margin: 0, fontSize: '2rem', lineHeight: 1, marginTop: '4px' }}>{data.weather?.temp ?? 72}°F</h2>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                {data.weather?.condition ?? 'Partly Cloudy'}
              </span>
              {(() => {
                // Show precipitation chance or umbrella off if no precipitation
                if (data.weather?.precipitation_chance === undefined) {
                  return null; // Don't show anything if data not available
                }
                
                const precipChance = data.weather.precipitation_chance;
                
                // If no precipitation chance, show umbrella off icon in red
                if (precipChance === 0 || precipChance === null) {
                  return (
                    <div style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      gap: '4px'
                    }}>
                      <UmbrellaOff size={16} color="#ef4446" style={{ flexShrink: 0, marginTop: '-2px' }} />
                      <span style={{ 
                        color: '#ef4446', 
                        fontSize: '0.9rem',
                        whiteSpace: 'nowrap'
                      }}>
                        0%
                      </span>
                    </div>
                  );
                }
                
                // Determine precipitation type based on weather condition
                // Priority order: hail > snow > thunderstorm > rain/drizzle
                const condition = (data.weather?.condition || '').toLowerCase();
                let PrecipIcon = Droplet; // Default to rain (water droplet)
                let iconColor = 'var(--accent-cyan)';
                
                // Check for hail first (highest priority)
                if (condition.includes('hail')) {
                  PrecipIcon = Bubbles;
                  iconColor = 'var(--accent-pink)';
                }
                // Check for snow (including snow showers and snow grains)
                else if (condition.includes('snow')) {
                  PrecipIcon = Snowflake;
                  iconColor = 'var(--text-primary)';
                }
                // Check for thunderstorm (but not hail, already handled above)
                else if (condition.includes('thunderstorm') || condition.includes('thunder')) {
                  PrecipIcon = Zap; // Lightning bolt for thunderstorm
                  iconColor = 'var(--accent-yellow)';
                }
                // Check for freezing rain
                else if (condition.includes('freezing rain')) {
                  PrecipIcon = ThermometerSnowflake;
                  iconColor = 'var(--accent-blue)';
                }
                // Check for drizzle (including freezing drizzle)
                else if (condition.includes('drizzle')) {
                  PrecipIcon = Droplet;
                  iconColor = 'var(--accent-cyan)';
                }
                // Check for rain or showers (catch-all for rain types)
                else if (condition.includes('rain') || condition.includes('showers')) {
                  PrecipIcon = Droplet;
                  iconColor = 'var(--accent-cyan)';
                }
                
                return (
                  <div style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '4px'
                  }}>
                    <PrecipIcon size={16} color={iconColor} style={{ flexShrink: 0, marginTop: '-4px' }} />
                    <span style={{ 
                      color: 'var(--text-secondary)', 
                      fontSize: '0.9rem',
                      whiteSpace: 'nowrap'
                    }}>
                      {precipChance}%
                    </span>
                  </div>
                );
              })()}
            </div>
            {/* Display weather warning/watch/advisory if present - below condition and precipitation */}
            {data.weather?.weather_alert && (
              <div style={{
                marginTop: '4px',
                fontSize: '0.8rem',
                color: '#ef4446',
                fontWeight: '600',
                textAlign: 'right',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                textTransform: 'uppercase'
              }}>
                {data.weather.weather_alert}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="main-zone">
        <div className="log-container" style={{ position: 'relative', overflow: 'hidden' }}>
          <div style={{ 
            position: 'absolute', 
            top: 0, 
            left: 0, 
            right: 0, 
            bottom: '180px',
            display: viewMode === 'missions' ? 'block' : 'none',
            overflow: 'hidden'
          }}>
            <HabitTracker habits={data.habits} onToggle={toggleHabit} />
          </div>
          {viewMode === 'system' && (
            <div style={{ 
              position: 'absolute', 
              top: 0, 
              left: 0, 
              right: 0, 
              bottom: '180px',
              overflow: 'hidden',
              height: 'calc(100% - 180px)'
            }}>
              <SystemHealth />
            </div>
          )}
          {viewMode === 'screensaver' && (
            <div style={{ 
              position: 'absolute', 
              top: 0, 
              left: 0, 
              right: 0, 
              bottom: '180px',
              overflow: 'hidden',
              transform: 'translateZ(0)',
              willChange: 'contents',
              pointerEvents: 'auto'
            }}>
              <ImageScreensaver />
            </div>
          )}
        </div>

        <div className="bottom-widgets">
          <div className="markets-box">
            <div 
              className="glass-panel" 
              onClick={() => setShowCanvas(!showCanvas)}
              onMouseDown={(e) => e.preventDefault()}
              onTouchStart={(e) => e.preventDefault()}
              style={{ 
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden', 
                cursor: 'none', 
                WebkitTapHighlightColor: 'transparent',
                height: '100%',
                minHeight: '160px'
              }}
            >
              {!showCanvas ? (
                <>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '8px', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      <TrendingUp size={18} color="var(--accent-green)" style={{ flexShrink: 0 }} />
                      <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '700', lineHeight: 1 }}>Markets</h3>
                    </div>
                    {data.market_status && (
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <div style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          backgroundColor: data.market_status.is_open ? 'var(--accent-green)' : 'var(--accent-pink)',
                          flexShrink: 0
                        }} />
                        <span style={{ 
                          fontSize: '0.75rem', 
                          color: data.market_status.is_open ? 'var(--accent-green)' : 'var(--accent-pink)',
                          whiteSpace: 'nowrap'
                        }}>
                          {data.market_status.is_open ? 'Open' : 'Closed'}
                        </span>
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
                    {!financeList ? (
                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Loading...</span>
                    ) : (
                      financeList.map((item) => {
                        // Crypto (BTC, ETH) are always open (24/7), others (S&P, VISTRA) depend on market status
                        const isCrypto = item.symbol === 'BTC' || item.symbol === 'ETH';
                        const isTickerClosed = !isCrypto && data.market_status && !data.market_status.is_open;
                        const textOpacity = isTickerClosed ? 0.4 : 1;
                        
                        return (
                          <div key={item.symbol} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', opacity: textOpacity }}>
                            <span style={{ fontWeight: 'bold', width: '45px' }}>{item.symbol}</span>
                            <span style={{ flex: 1, textAlign: 'center' }}>{item.price}</span>
                            <span style={{ 
                              color: (item.change >= 0) ? 'var(--accent-green)' : '#ef4446',
                              textAlign: 'right', minWidth: '60px'
                            }}>
                              {item.change_str}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '8px', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      <BookOpen size={18} color="#ffed4e" style={{ flexShrink: 0 }} />
                      <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '700', lineHeight: 1 }}>Canvas</h3>
                    </div>
                  </div>
                  <div 
                    ref={canvasScrollRef}
                    onWheel={(e) => {
                      // Slow down scrolling by half
                      if (canvasScrollRef.current) {
                        e.preventDefault();
                        canvasScrollRef.current.scrollTop += e.deltaY * 0.5;
                      }
                    }}
                    style={{ 
                      display: 'flex', 
                      flexDirection: 'column', 
                      gap: '6px', 
                      height: '6rem', // Show only 2 items (each item: 0.85rem name + 2px + 0.75rem date + line-height ≈ 2.8rem)
                      minHeight: 0, // Critical for flex scrolling
                      overflowY: 'auto',
                      overflowX: 'hidden',
                      scrollbarWidth: 'thin',
                      scrollbarColor: 'rgba(140, 123, 108, 0.5) transparent',
                      WebkitOverflowScrolling: 'touch', // Smooth scrolling on touch devices
                      overscrollBehavior: 'contain' // Prevent scroll chaining
                    }}>
                    {!canvasLoaded && canvasAssignments.length === 0 ? (
                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Loading...</span>
                    ) : canvasAssignments.length === 0 ? (
                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>No assignments</span>
                    ) : (
                      canvasAssignments.map((assignment, index) => {
                        let dueDate = null;
                        let isOverdue = false;
                        let isDueSoon = false;
                        
                        try {
                          if (assignment.due_at) {
                            dueDate = new Date(assignment.due_at);
                            // Check if date is valid
                            if (isNaN(dueDate.getTime())) {
                              dueDate = null;
                            } else {
                              const now = new Date();
                              isOverdue = dueDate < now;
                              isDueSoon = dueDate > now && (dueDate - now) < 24 * 60 * 60 * 1000; // Within 24 hours
                            }
                          }
                          } catch (e) {
                            dueDate = null;
                          }
                        
                        return (
                          <div key={assignment.id || index} style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.85rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                              <span style={{ 
                                fontWeight: 'bold', 
                                color: isOverdue ? '#ef4446' : isDueSoon ? '#ffed4e' : 'var(--text-primary)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                flex: 1,
                                marginRight: '8px'
                              }}>
                                {assignment.name || 'Untitled Assignment'}
                              </span>
                            </div>
                            {dueDate && !isNaN(dueDate.getTime()) && (
                              <span style={{ 
                                fontSize: '0.75rem', 
                                color: isOverdue ? '#ef4446' : isDueSoon ? '#ffed4e' : 'var(--text-secondary)'
                              }}>
                                {dueDate.toLocaleDateString('ja-JP', { month: 'long', day: 'numeric' })} @ {dueDate.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', hour12: false })}
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="calendar-box">
            <div 
              className="glass-panel" 
              onClick={handleCalendarClick}
              onMouseDown={(e) => e.preventDefault()}
              onTouchStart={(e) => e.preventDefault()}
              style={{ cursor: 'none', display: 'flex', flexDirection: 'row', WebkitTapHighlightColor: 'transparent', gap: '8px', overflow: 'hidden', flex: 1, minHeight: 0, alignItems: 'stretch', justifyContent: 'space-between' }}
            >
              {activeCalendarItems.length === 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', width: '100%' }}>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '8px' }}>
                    <CalendarClock size={18} color="var(--accent-pink)" style={{ flexShrink: 0 }} />
                    <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '700', lineHeight: 1 }}>Next Up</h3>
                  </div>
                  <p style={{ fontSize: '0.85rem', fontWeight: 'normal', margin: 0, lineHeight: '1.3', color: 'var(--text-secondary)' }}>
                    Loading...
                  </p>
                </div>
              ) : (
                <>
                  {activeCalendarItems.map((item, index) => {
                    // Label Logic:
                    // Item 0: If isNow is true, label "Now" (Green). Else, label "Next Up" (Pink).
                    // Item 1: If Item 0 was "Now", label this "Next Up". If Item 0 was "Next Up", label this "Later".
                    let header;
                    if (index === 0) {
                      header = item.isNow ? 'Now' : 'Next Up';
                    } else {
                      const firstItemHeader = activeCalendarItems[0].isNow ? 'Now' : 'Next Up';
                      header = firstItemHeader === 'Now' ? 'Next Up' : 'Later';
                    }
                    
                    // Different icons for each header type
                    let Icon;
                    if (header === 'Now') {
                      Icon = CalendarClock;
                    } else if (header === 'Next Up') {
                      Icon = Clock;
                    } else {
                      Icon = Calendar; // "Later"
                    }
                    
                    const iconColor = header === 'Now' ? 'var(--accent-green)' : 'var(--accent-pink)';
                    const eventText = item.event || '';
                    const isCaughtUp = eventText.toLowerCase().includes('all is clear') || 
                                       eventText.toLowerCase().includes('no events today') || 
                                       eventText.toLowerCase().includes('no events remaining');
                    const displayText = isCaughtUp ? 'All is clear' : (eventText || 'No event');
                    
                    return (
                      <div key={index} style={{ 
                        display: 'flex', 
                        flexDirection: 'column', 
                        gap: '4px', 
                        flex: 1,
                        minWidth: 0,
                        borderRight: index === 0 && activeCalendarItems.length > 1 ? '1px solid rgba(255,255,255,0.1)' : 'none',
                        paddingRight: index === 0 && activeCalendarItems.length > 1 ? '8px' : '0',
                        paddingLeft: index === 1 && activeCalendarItems.length > 1 ? '8px' : '0'
                      }}>
                        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '8px', minWidth: 0 }}>
                          <Icon size={18} color={iconColor} style={{ flexShrink: 0, width: '18px', height: '18px', transform: 'translateY(-1px)' }} />
                          <h3 style={{ 
                            margin: 0, 
                            fontSize: '0.95rem', 
                            fontWeight: '700', 
                            whiteSpace: 'nowrap', 
                            lineHeight: 1,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            flex: 1,
                            minWidth: 0
                          }}>{header}</h3>
                        </div>
                        <p style={{ 
                          fontSize: '0.85rem', 
                          fontWeight: isCaughtUp ? 'normal' : (index === 0 ? 'bold' : 'normal'),
                          margin: 0, 
                          lineHeight: '1.3',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          fontStyle: isCaughtUp ? 'italic' : 'normal',
                          color: isCaughtUp ? 'var(--text-secondary)' : 'var(--text-primary)'
                        }}>
                          {displayText}
                        </p>
                        {item.displayTime && (
                          <span style={{ fontSize: '0.75rem', color: 'var(--accent-cyan)', marginTop: '2px' }}>
                            {item.displayTime}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
            
            <button 
              className="settings-button" 
              onClick={cycleViewMode}
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              <Layers size={20} />
            </button>
          </div>

        </div>
      </main>
    </div>
  );
}

export default App;