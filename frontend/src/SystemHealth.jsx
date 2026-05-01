import React, { memo, useState, useEffect } from 'react';
import { 
  Cpu, 
  HardDrive, 
  Wifi, 
  Activity, 
  Thermometer, 
  Clock, 
  ArrowDown, 
  ArrowUp, 
  Signal 
} from 'lucide-react';
import { motion } from 'framer-motion';
import axios from 'axios';
import API_BASE_URL from './config';

function SystemHealth() {
  const [data, setData] = useState(null);
  
  useEffect(() => {
    const fetchSystemData = async () => {
      // Don't make API calls if network is offline
      if (!navigator.onLine) {
        return;
      }
      try {
        // Try dedicated system endpoint first
        const response = await axios.get(`${API_BASE_URL}/api/system`);
        setData(response.data);
      } catch (error) {
        // Try to get system data from main endpoint as fallback
        try {
          const mainResponse = await axios.get(`${API_BASE_URL}/api/data`);
          if (mainResponse.data.system) {
            setData(mainResponse.data.system);
          }
        } catch (e) {
          // Silently handle errors - will show loading state
          // Only log if it's not a network error
          if (e.code !== 'ERR_NETWORK' && e.message !== 'Network Error') {
            console.error('Failed to fetch system data:', e.message);
          }
        }
      }
    };
    
    fetchSystemData();
    const interval = setInterval(fetchSystemData, 3000); // Update every 3 seconds
    return () => clearInterval(interval);
  }, []);
  

  // Helper for progress bar colors
  const getHealthColor = (percent) => {
    if (percent < 60) return 'var(--accent-green)';
    if (percent < 85) return 'var(--accent-yellow)';
    return 'var(--accent-pink)';
  };

  // Default values if data not loaded yet
  const systemData = data || {
    cpu_usage: 0,
    ram_percent: 0,
    cpu_temp: 32,
    disk_percent: 0,
    wifi_percent: 0,
    wifi_dbm: 'N/A',
    net_rx: '0 KB/s',
    net_tx: '0 KB/s',
    ip: 'N/A',
    uptime: 'N/A'
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className="glass-panel" 
      style={{ height: '100%', maxHeight: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', gap: '15px', overflowY: 'auto', overflowX: 'hidden' }}
    >
      <motion.h2 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4, delay: 0.1 }}
        style={{ margin: 0, fontSize: '1.6rem', fontWeight: '700' }}
      >
        System Health
      </motion.h2>
      
      {/* HARDWARE SECTION */}
      <motion.div 
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5, delay: 0.2, ease: "easeOut" }}
        style={{ 
        background: 'rgba(14, 23, 18, 0.6)', 
        border: '1px solid #8c7b6c', 
        borderRadius: '10px', 
        padding: '14px',
        position: 'relative',
        overflow: 'hidden'
      }}>
        {/* Section Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
          <div style={{ 
            width: '4px', 
            height: '20px', 
            background: 'var(--accent-cyan)', 
            borderRadius: '2px' 
          }} />
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '600', color: 'var(--text-primary)' }}>
            Hardware
          </h3>
        </div>

        {/* Hardware Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          {/* CPU */}
          <div style={{ 
            background: 'rgba(255,255,255,0.03)', 
            padding: '10px', 
            borderRadius: '8px',
            border: '1px solid rgba(140, 123, 108, 0.3)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
              <Cpu size={18} color="var(--accent-cyan)" />
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: '500' }}>CPU</span>
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: '700', marginBottom: '6px', color: 'var(--text-primary)' }}>
              {systemData.cpu_usage}%
            </div>
            <div style={{ 
              height: '5px', 
              background: 'rgba(255,255,255,0.1)', 
              borderRadius: '3px', 
              overflow: 'hidden',
              border: '1px solid rgba(140, 123, 108, 0.2)'
            }}>
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${systemData.cpu_usage}%` }}
                transition={{ duration: 0.5 }}
                style={{ 
                  height: '100%', 
                  background: getHealthColor(systemData.cpu_usage),
                  borderRadius: '3px'
                }} 
              />
            </div>
          </div>

          {/* RAM */}
          <div style={{ 
            background: 'rgba(255,255,255,0.03)', 
            padding: '10px', 
            borderRadius: '8px',
            border: '1px solid rgba(140, 123, 108, 0.3)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
              <Activity size={18} color="var(--accent-pink)" />
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: '500' }}>RAM</span>
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: '700', marginBottom: '6px', color: 'var(--text-primary)' }}>
              {systemData.ram_percent}%
            </div>
            <div style={{ 
              height: '5px', 
              background: 'rgba(255,255,255,0.1)', 
              borderRadius: '3px', 
              overflow: 'hidden',
              border: '1px solid rgba(140, 123, 108, 0.2)'
            }}>
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${systemData.ram_percent}%` }}
                transition={{ duration: 0.5 }}
                style={{ 
                  height: '100%', 
                  background: getHealthColor(systemData.ram_percent),
                  borderRadius: '3px'
                }} 
              />
            </div>
          </div>

          {/* Temperature */}
          {(() => {
            // Convert to Celsius and determine color based on Raspberry Pi 4 B operating range
            const tempC = Math.round((systemData.cpu_temp - 32) * 5 / 9);
            let tempColor = 'var(--accent-green)'; // Normal: < 65°C
            if (tempC >= 80) {
              tempColor = 'var(--accent-pink)'; // Danger: >= 80°C (throttling)
            } else if (tempC >= 65) {
              tempColor = 'var(--accent-yellow)'; // Warning: 65-79°C
            }
            
            return (
              <div style={{ 
                background: 'rgba(255,255,255,0.03)', 
                padding: '10px', 
                borderRadius: '8px',
                border: '1px solid rgba(140, 123, 108, 0.3)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                  <Thermometer size={18} color={tempColor} />
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Temp</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '3px' }}>
                  <span style={{ fontSize: '1.2rem', fontWeight: '700', color: tempColor, lineHeight: 1 }}>
                    {tempC}
                  </span>
                  <span style={{ fontSize: '0.85rem', color: tempColor, opacity: 0.8, lineHeight: 1 }}>
                    °C
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Storage */}
          <div style={{ 
            background: 'rgba(255,255,255,0.03)', 
            padding: '10px', 
            borderRadius: '8px',
            border: '1px solid rgba(140, 123, 108, 0.3)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
              <HardDrive size={18} color="#d4af37" />
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Storage</span>
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: '700', marginBottom: '6px', color: 'var(--text-primary)' }}>
              {systemData.disk_percent}%
            </div>
            <div style={{ 
              height: '5px', 
              background: 'rgba(255,255,255,0.1)', 
              borderRadius: '3px', 
              overflow: 'hidden',
              border: '1px solid rgba(140, 123, 108, 0.2)'
            }}>
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${systemData.disk_percent}%` }}
                transition={{ duration: 0.5 }}
                style={{ 
                  height: '100%', 
                  background: getHealthColor(systemData.disk_percent),
                  borderRadius: '3px'
                }} 
              />
            </div>
          </div>
        </div>
      </motion.div>

      {/* NETWORK SECTION */}
      <motion.div 
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5, delay: 0.3, ease: "easeOut" }}
        style={{ 
        background: 'rgba(14, 23, 18, 0.6)', 
        border: '1px solid #8c7b6c', 
        borderRadius: '10px', 
        padding: '14px',
        position: 'relative',
        overflow: 'hidden'
      }}>
        {/* Section Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
          <div style={{ 
            width: '4px', 
            height: '20px', 
            background: 'var(--accent-green)', 
            borderRadius: '2px' 
          }} />
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '600', color: 'var(--text-primary)' }}>
            Network
          </h3>
        </div>

        {/* Network Content */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* WiFi Signal */}
          <div style={{ 
            background: 'rgba(255,255,255,0.03)', 
            padding: '10px', 
            borderRadius: '8px',
            border: '1px solid rgba(140, 123, 108, 0.3)'
          }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Signal size={20} color={systemData.wifi_percent > 50 ? 'var(--accent-green)' : 'var(--accent-pink)'} />
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: '500' }}>RSSI</span>
              </div>
              <span style={{ fontSize: '0.95rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                {systemData.wifi_dbm || 'N/A'} dBm
              </span>
            </div>
            <div style={{ 
              height: '5px', 
              background: 'rgba(255,255,255,0.1)', 
              borderRadius: '3px', 
              overflow: 'hidden',
              border: '1px solid rgba(140, 123, 108, 0.2)'
            }}>
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${systemData.wifi_percent || 0}%` }}
                transition={{ duration: 0.5 }}
                style={{ 
                  height: '100%', 
                  background: (systemData.wifi_percent || 0) > 60 ? 'var(--accent-green)' : 'var(--accent-pink)',
                  borderRadius: '3px'
                }} 
              />
            </div>
          </div>

          {/* Network Speed */}
          <div style={{ 
            background: 'rgba(255,255,255,0.03)', 
            padding: '10px', 
            borderRadius: '8px',
            border: '1px solid rgba(140, 123, 108, 0.3)',
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr',
            gap: '12px',
            alignItems: 'center'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ArrowDown size={24} color="var(--accent-green)" />
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>
                  Download
                </div>
                <div style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                  {systemData.net_rx || '0 KB/s'}
                </div>
              </div>
            </div>
            <div style={{ width: '1px', height: '30px', background: 'rgba(140, 123, 108, 0.3)' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-end' }}>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>
                  Upload
                </div>
                <div style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                  {systemData.net_tx || '0 KB/s'}
                </div>
              </div>
              <ArrowUp size={24} color="#d4af37" />
            </div>
          </div>

          {/* IP & Uptime */}
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: '1fr 1fr', 
            gap: '10px'
          }}>
            <div style={{ 
              background: 'rgba(255,255,255,0.03)', 
              padding: '10px', 
              borderRadius: '8px',
              border: '1px solid rgba(140, 123, 108, 0.3)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                <Wifi size={16} color="var(--accent-cyan)" />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>IP Address</span>
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--accent-cyan)', fontFamily: 'monospace' }}>
                {systemData.ip}
              </div>
            </div>

            <div style={{ 
              background: 'rgba(255,255,255,0.03)', 
              padding: '10px', 
              borderRadius: '8px',
              border: '1px solid rgba(140, 123, 108, 0.3)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                <Clock size={16} color="var(--accent-pink)" />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>Uptime</span>
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                {systemData.uptime}
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

export default memo(SystemHealth);