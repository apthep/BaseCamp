import threading
import time
import os
import requests
import gspread
import yfinance as yf
import msal
import psutil
import socket
from oauth2client.service_account import ServiceAccountCredentials
from datetime import datetime, timedelta, timezone
from flask import Flask, jsonify, request, send_from_directory, redirect, session, url_for
from flask_cors import CORS
from gspread.utils import rowcol_to_a1

# ==========================================
#              CONFIGURATION
# ==========================================

# 1. WEATHER (Charlottesville, VA)
LAT = 38.0275255
LON = -78.5130976
WEATHER_CACHE_DURATION = 60 

# 2. GOOGLE SHEETS
SHEET_NAME = "pi-dashboard-habits"
CREDENTIALS_FILE = os.getenv("GOOGLE_CREDENTIALS_FILE", "/home/pi/dashboard/backend/credentials.json")

# 3. STOCK MARKET
MARKET_CACHE_DURATION = 600
MARKET_STATUS_CACHE_DURATION = 60 
TICKERS = ['BTC-USD', 'ETH-USD', '^GSPC', 'VST']

# 4. OUTLOOK / MICROSOFT GRAPH
CLIENT_ID = os.getenv("MS_GRAPH_CLIENT_ID", "b5ab0ae6-7e51-4759-adbd-3541dd70d06d")
CLIENT_SECRET = os.getenv("MS_GRAPH_CLIENT_SECRET", "")
AUTHORITY = "https://login.microsoftonline.com/common"
SCOPE = ["Calendars.Read"]
TOKEN_FILE = os.getenv("MS_GRAPH_TOKEN_FILE", "/home/pi/dashboard/backend/token_cache.json")

# 5. CANVAS LMS
CANVAS_API_URL = os.getenv('CANVAS_API_URL', 'https://canvas.its.virginia.edu').rstrip('/')
CANVAS_API_TOKEN = os.getenv('CANVAS_API_TOKEN', '')
CANVAS_CACHE_DURATION = 300  # Cache for 5 minutes

# Allow insecure OAuth transport only when explicitly enabled for local development.
ALLOW_INSECURE_OAUTH = os.getenv("ALLOW_INSECURE_OAUTH", "false").lower() in ("1", "true", "yes")
if ALLOW_INSECURE_OAUTH:
    os.environ["OAUTHLIB_INSECURE_TRANSPORT"] = "1"

app = Flask(__name__, static_folder='static_react', static_url_path='')
app.secret_key = os.getenv("FLASK_SECRET_KEY", os.urandom(32).hex())
CORS(app)

# Global State
system_state = {
    "habits": [], 
    "weather": {
        "temp": 0, 
        "condition": "Loading...",
        "ride_status": {
            "color": "green",
            "icon": "bike",
            "message": "Loading weather...",
            "stats": "N/A"
        }
    },
    "finance": [],
    "calendar": [],
    "system": {},
    "market_status": {"is_open": False, "message": "Checking..."}
}

# --- LOCKS & TIMERS ---
sheet_lock = threading.Lock()
last_weather_update = 0
last_market_update = 0
last_market_status_check = 0
current_loaded_date = ""
last_net_stats = {"time": 0, "bytes_sent": 0, "bytes_recv": 0}
last_canvas_update = 0
canvas_assignments_cache = []

# ==========================================
#              HELPER FUNCTIONS
# ==========================================

def get_ip_address():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except:
        return "127.0.0.1"

# --- SYSTEM STATS ---
def update_system_stats():
    global system_state, last_net_stats
    try:
        # CPU usage
        cpu_percent = psutil.cpu_percent(interval=0.1)
        
        # Memory usage
        memory = psutil.virtual_memory()
        memory_percent = memory.percent
        memory_total_gb = memory.total / (1024**3)
        memory_used_gb = memory.used / (1024**3)
        
        # Disk usage
        disk = psutil.disk_usage('/')
        disk_percent = disk.percent
        disk_total_gb = disk.total / (1024**3)
        disk_used_gb = disk.used / (1024**3)
        
        # Network stats
        net_io = psutil.net_io_counters()
        current_time = time.time()
        
        # Calculate network speed
        bytes_sent = net_io.bytes_sent
        bytes_recv = net_io.bytes_recv
        time_diff = current_time - last_net_stats['time'] if last_net_stats['time'] > 0 else 1
        
        upload_speed = (bytes_sent - last_net_stats['bytes_sent']) / time_diff if time_diff > 0 else 0
        download_speed = (bytes_recv - last_net_stats['bytes_recv']) / time_diff if time_diff > 0 else 0
        
        last_net_stats = {
            'time': current_time,
            'bytes_sent': bytes_sent,
            'bytes_recv': bytes_recv
        }
        
        # CPU temperature (if available)
        try:
            temp = psutil.sensors_temperatures()
            cpu_temp = None
            if temp:
                # Try to get CPU temperature
                for name, entries in temp.items():
                    if entries:
                        cpu_temp = entries[0].current
                        break
        except:
            cpu_temp = None
        
        # IP address
        ip_address = get_ip_address()
        
        # System uptime
        boot_time = psutil.boot_time()
        uptime_seconds = time.time() - boot_time
        uptime_days = int(uptime_seconds // 86400)
        uptime_hours = int((uptime_seconds % 86400) // 3600)
        uptime_minutes = int((uptime_seconds % 3600) // 60)
        if uptime_days > 0:
            uptime_str = f"{uptime_days}d {uptime_hours}h {uptime_minutes}m"
        elif uptime_hours > 0:
            uptime_str = f"{uptime_hours}h {uptime_minutes}m"
        else:
            uptime_str = f"{uptime_minutes}m"
        
        # WiFi RSSI (signal strength) - try to get from /proc/net/wireless
        wifi_dbm = None
        wifi_percent = None
        try:
            # Try to read WiFi signal from /proc/net/wireless
            # Format: interface status link level noise
            # Example: wlp0s20f3: 0000   43.  -67.  -256
            with open('/proc/net/wireless', 'r') as f:
                lines = f.readlines()
                # Skip header lines (first 2)
                for line in lines[2:]:
                    parts = line.split()
                    if len(parts) >= 4:
                        # Column 3 (index 2) is link quality, Column 4 (index 3) is level in dBm
                        level_str = parts[3].rstrip('.')
                        if level_str != '.' and level_str:
                            try:
                                wifi_dbm = int(float(level_str))
                                # Convert dBm to percentage (rough approximation)
                                # Typical range: -100 (worst) to -30 (best)
                                # Map to 0-100%
                                if wifi_dbm >= -30:
                                    wifi_percent = 100
                                elif wifi_dbm <= -100:
                                    wifi_percent = 0
                                else:
                                    wifi_percent = int((wifi_dbm + 100) / 70 * 100)
                                break
                            except:
                                pass
        except:
            # If /proc/net/wireless doesn't exist or can't be read, try iwconfig
            try:
                import subprocess
                result = subprocess.run(['iwconfig'], capture_output=True, text=True, timeout=2)
                for line in result.stdout.split('\n'):
                    if 'Signal level' in line or 'Link Quality' in line:
                        # Try to extract dBm value
                        import re
                        dbm_match = re.search(r'(-?\d+)\s*dBm', line)
                        if dbm_match:
                            wifi_dbm = int(dbm_match.group(1))
                            # Convert to percentage
                            if wifi_dbm >= -30:
                                wifi_percent = 100
                            elif wifi_dbm <= -100:
                                wifi_percent = 0
                            else:
                                wifi_percent = int((wifi_dbm + 100) / 70 * 100)
                            break
            except:
                pass
        
        # Format data to match frontend expectations
        # Convert temperature from Celsius to Fahrenheit (frontend expects Fahrenheit)
        cpu_temp_f = (cpu_temp * 9/5 + 32) if cpu_temp else None
        
        # Format network speeds
        upload_kb = round(upload_speed / 1024, 2)
        download_kb = round(download_speed / 1024, 2)
        
        system_state['system'] = {
            'cpu_usage': round(cpu_percent, 1),
            'ram_percent': round(memory_percent, 1),
            'ram_total': round(memory_total_gb, 2),
            'ram_used': round(memory_used_gb, 2),
            'disk_percent': round(disk_percent, 1),
            'disk_total': round(disk_total_gb, 2),
            'disk_used': round(disk_used_gb, 2),
            'upload_speed': upload_kb,
            'download_speed': download_kb,
            'net_tx': f"{upload_kb} KB/s",
            'net_rx': f"{download_kb} KB/s",
            'ip': ip_address,
            'cpu_temp': round(cpu_temp_f, 1) if cpu_temp_f else None,  # In Fahrenheit
            'uptime': uptime_str,
            'wifi_percent': wifi_percent,
            'wifi_dbm': wifi_dbm
        }
    except Exception as e:
        print(f"System Stats Error: {e}")

# --- MARKET STATUS ---
def check_market_status():
    global system_state, last_market_status_check
    if time.time() - last_market_status_check < MARKET_STATUS_CACHE_DURATION:
        return

    # Helper function to check if a date is a US market holiday
    def is_market_holiday(date):
        """Check if a date is a US stock market holiday.
        Markets are closed on: New Year's Day, MLK Day, Presidents' Day, 
        Good Friday, Memorial Day, Juneteenth, Independence Day, 
        Labor Day, Thanksgiving, Christmas"""
        month = date.month
        day = date.day
        weekday = date.weekday()  # 0=Monday
        year = date.year
        
        # Fixed holidays
        if month == 1 and day == 1:  # New Year's Day
            return True, "New Year's Day"
        if month == 7 and day == 4:  # Independence Day
            return True, "Independence Day"
        if month == 12 and day == 25:  # Christmas
            return True, "Christmas"
        if month == 12 and day == 31 and weekday == 4:  # New Year's Eve (if Friday, market closes early)
            return True, "New Year's Eve"
        
        # Calculate floating holidays
        # MLK Day: 3rd Monday in January
        if month == 1:
            first_day = date.replace(day=1)
            first_weekday = first_day.weekday()
            days_to_first_monday = (0 - first_weekday) % 7
            if days_to_first_monday == 0:
                first_monday = 1
            else:
                first_monday = 1 + days_to_first_monday
            third_monday = first_monday + 14
            if day == third_monday:
                return True, "Martin Luther King Jr. Day"
        
        # Presidents' Day: 3rd Monday in February
        if month == 2:
            first_day = date.replace(day=1)
            first_weekday = first_day.weekday()
            days_to_first_monday = (0 - first_weekday) % 7
            if days_to_first_monday == 0:
                first_monday = 1
            else:
                first_monday = 1 + days_to_first_monday
            third_monday = first_monday + 14
            if day == third_monday:
                return True, "Presidents' Day"
        
        # Good Friday: Friday before Easter (simplified approximation)
        # Easter calculation (simplified - may be off by a day in some years)
        # Using a simple approximation: first Sunday after first full moon after March 21
        # For simplicity, we'll use a lookup for common years or calculate
        # Actually, let's use a simpler approach: Good Friday is usually in March or April
        # We'll check if it's a Friday in late March/early April (this is approximate)
        if month == 3 and weekday == 4 and day >= 20:  # Friday in late March
            return True, "Good Friday"
        if month == 4 and weekday == 4 and day <= 7:  # Friday in early April
            return True, "Good Friday"
        
        # Memorial Day: Last Monday in May
        if month == 5:
            # Find last Monday
            last_day = date.replace(day=31)
            while last_day.month == 5:
                if last_day.weekday() == 0:  # Monday
                    if day == last_day.day:
                        return True, "Memorial Day"
                    break
                last_day = last_day - timedelta(days=1)
        
        # Juneteenth: June 19
        if month == 6 and day == 19:
            return True, "Juneteenth"
        
        # Labor Day: First Monday in September
        if month == 9:
            first_day = date.replace(day=1)
            first_weekday = first_day.weekday()
            days_to_first_monday = (0 - first_weekday) % 7
            if days_to_first_monday == 0:
                first_monday = 1
            else:
                first_monday = 1 + days_to_first_monday
            if day == first_monday:
                return True, "Labor Day"
        
        # Thanksgiving: 4th Thursday in November
        if month == 11:
            first_day = date.replace(day=1)
            first_weekday = first_day.weekday()
            days_to_first_thursday = (3 - first_weekday) % 7
            if days_to_first_thursday == 0:
                first_thursday = 1
            else:
                first_thursday = 1 + days_to_first_thursday
            fourth_thursday = first_thursday + 21
            if day == fourth_thursday:
                return True, "Thanksgiving"
        
        return False, None

    def is_market_hours():
        utc_now = datetime.now(timezone.utc)
        
        try:
            import pytz
            et_tz = pytz.timezone('America/New_York')
            et_now = utc_now.astimezone(et_tz)
        except ImportError:
            if 3 <= utc_now.month <= 10:
                est_offset_hours = 4
            else:
                est_offset_hours = 5
            et_now = (utc_now - timedelta(hours=est_offset_hours)).replace(tzinfo=None)
        
        weekday = et_now.weekday()
        hour = et_now.hour
        minute = et_now.minute
        
        if weekday >= 5:
            return False, "Weekend"
        
        is_holiday, holiday_name = is_market_holiday(et_now.date())
        if is_holiday:
            return False, holiday_name
        
        if hour == 9 and minute >= 30:
            return True, "Open"
        elif 10 <= hour < 16:
            return True, "Open"
        elif hour == 16 and minute == 0:
            return True, "Open"
        elif hour < 9 or (hour == 9 and minute < 30):
            return False, "Pre-Market"
        else:
            return False, "After-Hours"

    try:
        url = "https://query1.finance.yahoo.com/v8/finance/chart/^GSPC"
        headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
        response = requests.get(url, headers=headers, timeout=5)
        data = response.json()
        
        if 'chart' in data and 'result' in data['chart'] and len(data['chart']['result']) > 0:
            result = data['chart']['result'][0]
            if 'meta' in result:
                meta = result['meta']
                market_state = meta.get('marketState')
                time_based_open, time_msg = is_market_hours()
                
                if market_state == 'REGULAR':
                    status_msg = "Open"
                    is_open = True
                elif market_state == 'PRE':
                    status_msg = "Pre-Market"
                    is_open = False
                elif market_state == 'POST':
                    status_msg = "After-Hours"
                    is_open = False
                elif market_state == 'CLOSED':
                    if time_based_open:
                        status_msg = "Open"
                        is_open = True
                    else:
                        status_msg = time_msg
                        is_open = False
                else:
                    if time_based_open:
                        status_msg = "Open"
                        is_open = True
                    else:
                        status_msg = time_msg
                        is_open = False

                system_state['market_status'] = {"is_open": is_open, "message": status_msg}
                last_market_status_check = time.time()
            else:
                time_based_open, time_msg = is_market_hours()
                system_state['market_status'] = {"is_open": time_based_open, "message": time_msg}
                last_market_status_check = time.time()
        else:
            time_based_open, time_msg = is_market_hours()
            system_state['market_status'] = {"is_open": time_based_open, "message": time_msg}
            last_market_status_check = time.time()
    except Exception as e:
        time_based_open, time_msg = is_market_hours()
        system_state['market_status'] = {"is_open": time_based_open, "message": time_msg}
        last_market_status_check = time.time()


# --- WEATHER ---
def update_weather():
    global last_weather_update, system_state
    current_time = time.time()
    time_since_update = current_time - last_weather_update
    
    # Check if cache is still valid
    if time_since_update < WEATHER_CACHE_DURATION:
        # Cache hit - but ensure ride_status exists
        if 'ride_status' not in system_state.get('weather', {}):
            # If ride_status is missing, force update
            last_weather_update = 0
        else:
            # Cache is valid and ride_status exists, skip update
            return
    
    try:
        # Fetch detailed weather data including hourly forecast for next 24 hours
        # Include rain and snowfall amounts to determine most expected precipitation type
        url = (f"https://api.open-meteo.com/v1/forecast?"
               f"latitude={LAT}&longitude={LON}&"
               f"current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_gusts_10m&"
               f"hourly=temperature_2m,precipitation_probability,weather_code,precipitation,rain,snowfall&"
               f"temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&"
               f"timezone=auto&forecast_days=2")
        response = requests.get(url, timeout=10)
        response.raise_for_status()  # Raise exception for bad status codes
        res = response.json()
        
        # Check for API errors
        if 'error' in res:
            print(f"Weather API Error: {res.get('error')}")
            raise Exception(f"Weather API returned error: {res.get('error')}")
        
        if 'current' not in res:
            print(f"Weather API Warning: 'current' key missing. Response keys: {list(res.keys())}")
            raise Exception("Weather API response missing 'current' data")
        
        if 'hourly' not in res:
            print(f"Weather API Warning: 'hourly' key missing. Response keys: {list(res.keys())}")
            raise Exception("Weather API response missing 'hourly' data")
        
        if 'current' in res and 'hourly' in res:
            current = res['current']
            hourly = res['hourly']
            
            # Use CURRENT temperature and conditions
            temp = current['temperature_2m']
            wind_gust = current['wind_gusts_10m']
            current_code = current['weather_code']  # Current weather condition code
            
            # Use FORECAST data for precipitation chance (next 24 hours)
            # Calculate max precipitation chance over next 24 hours
            if 'precipitation_probability' in hourly and len(hourly['precipitation_probability']) >= 24:
                next_24h_precip_probs = hourly['precipitation_probability'][:24]
                rain_chance = max(next_24h_precip_probs) if next_24h_precip_probs else 0
            else:
                rain_chance = 0
            
            # Use CURRENT weather code for condition text and icon
            code = current_code
            
            # Condition text - WMO Weather interpretation codes (WW)
            # Based on CURRENT conditions, not forecast
            # https://www.nodc.noaa.gov/archive/arc0021/0002199/1.1/data/0-data/HTML/WMO-CODE/WMO4677.HTM
            cond = "Cloudy"
            if code == 0: cond = "Clear Sky"
            elif code in [1]: cond = "Mainly Clear"
            elif code in [2]: cond = "Partly Cloudy"
            elif code in [3]: cond = "Overcast"
            elif code in [45, 48]: cond = "Foggy"
            elif code in [51, 53, 55]: cond = "Drizzle"
            elif code in [56, 57]: cond = "Freezing Drizzle"
            elif code in [61, 63, 65]: cond = "Rain"
            elif code in [66, 67]: cond = "Freezing Rain"
            elif code in [71, 73, 75]: cond = "Snow"
            elif code in [77]: cond = "Snow Grains"
            elif code in [80, 81, 82]: cond = "Rain Showers"
            elif code in [85, 86]: cond = "Snow Showers"
            elif code in [95]: cond = "Thunderstorm"
            elif code in [96, 99]: cond = "Thunderstorm with Hail"
            
            # --- NINJA 650 LOGIC ---
            # Default to GREEN
            ride_color = "green"
            ride_icon = "bike"
            ride_msg = "Great Conditions"
            
            # 1. RED CONDITIONS (Hard No-Go)
            if rain_chance >= 20:
                ride_color = "red"
                ride_icon = "car"
                ride_msg = f"Rain Risk ({rain_chance}%)"
            elif temp < 40:
                ride_color = "red"
                ride_icon = "car"
                ride_msg = f"Too Cold ({int(temp)}°)"
            elif wind_gust >= 30:
                ride_color = "red"
                ride_icon = "car"
                ride_msg = f"High Wind ({int(wind_gust)} mph)"
            
            # 2. YELLOW CONDITIONS (Caution)
            # Only check yellow if we aren't already Red
            if ride_color != "red":
                is_chilly = (40 <= temp <= 45)
                is_gusty = (20 <= wind_gust < 30)
                if is_chilly or is_gusty:
                    ride_color = "yellow"
                    ride_icon = "bike"  # Still bike, just careful
                    if is_chilly and is_gusty:
                        ride_msg = "Cold & Gusty"
                    elif is_chilly:
                        ride_msg = "Chilly (Wear Layers)"
                    elif is_gusty:
                        ride_msg = "Gusty Winds"
            
            # Fetch weather alerts/warnings from National Weather Service
            weather_alert = None
            try:
                # Use direct alerts endpoint with point coordinates (more reliable than zone-based)
                alerts_url = f"https://api.weather.gov/alerts/active?point={LAT},{LON}"
                alerts_response = requests.get(alerts_url, timeout=10, headers={'User-Agent': 'pi-dashboard/1.0'})
                
                if alerts_response.status_code == 200:
                    alerts_data = alerts_response.json()
                    
                    if 'features' in alerts_data and len(alerts_data['features']) > 0:
                        # Filter for active alerts only (not expired)
                        active_alerts = []
                        now = datetime.now(timezone.utc)
                        
                        for alert in alerts_data['features']:
                            alert_props = alert.get('properties', {})
                            # Check if alert is active
                            status = alert_props.get('status', '').upper()
                            
                            # Check expiration time
                            expires_str = alert_props.get('expires')
                            is_expired = False
                            if expires_str:
                                try:
                                    expires_dt = datetime.fromisoformat(expires_str.replace('Z', '+00:00'))
                                    if expires_dt < now:
                                        is_expired = True
                                except:
                                    pass
                            
                            # Include if status is ACTUAL and not expired
                            if status == 'ACTUAL' and not is_expired:
                                active_alerts.append(alert)
                        
                        if active_alerts:
                            # Get the first active alert
                            alert = active_alerts[0]
                            alert_props = alert.get('properties', {})
                            event_type = alert_props.get('event', '')
                            headline = alert_props.get('headline', '')
                            
                            # Show all active alerts - be less restrictive
                            # Include any alert that has a meaningful event type
                            if event_type and event_type.strip():
                                # Prefer event_type (shorter) over headline (longer)
                                # If headline is used, extract just the alert type part
                                if headline and headline.strip() and headline != event_type:
                                    # Try to extract just the alert type from headline
                                    # Headlines are often like "Winter Storm Warning issued January 24..."
                                    # Extract everything before "issued" or similar keywords
                                    headline_lower = headline.lower()
                                    for keyword in [' issued ', ' until ', ' by ', ' effective ']:
                                        if keyword in headline_lower:
                                            # Extract the part before the keyword
                                            parts = headline.split(keyword, 1)
                                            if parts[0].strip():
                                                weather_alert = parts[0].strip()
                                                break
                                    else:
                                        # If no keyword found, use event_type (shorter)
                                        weather_alert = event_type
                                else:
                                    weather_alert = event_type
            except Exception as e:
                print(f"Weather Alerts Error: {e}")
            
            system_state['weather'] = {
                "temp": round(temp),
                "condition": cond,
                "precipitation_chance": round(rain_chance),
                "weather_alert": weather_alert,
                "ride_status": {
                    "color": ride_color,  # 'green', 'yellow', 'red'
                    "icon": ride_icon,    # 'bike', 'car'
                    "message": ride_msg,
                    "stats": f"{int(temp)}° / {int(wind_gust)}mph Gusts"
                }
            }
            last_weather_update = time.time()
    except Exception as e:
        print(f"Weather Error: {e}")
        import traceback
        traceback.print_exc()
        # ALWAYS ensure ride_status exists, even on error
        # Preserve existing ride_status if it exists, otherwise set default
        if 'weather' not in system_state:
            system_state['weather'] = {}
        if 'ride_status' not in system_state['weather']:
            system_state['weather']['ride_status'] = {
                "color": "green",
                "icon": "bike",
                "message": "Weather data unavailable",
                "stats": "N/A"
            }

# --- GOOGLE SHEETS SYNC ---
def sync_habits():
    global system_state, current_loaded_date
    if not os.path.exists(CREDENTIALS_FILE):
        print("CRITICAL: Credentials file not found for Google Sheets!")
        return

    try:
        with sheet_lock:
            scope = ['https://spreadsheets.google.com/feeds',
                    'https://www.googleapis.com/auth/drive']
            creds = ServiceAccountCredentials.from_json_keyfile_name(CREDENTIALS_FILE, scope)
            client = gspread.authorize(creds)
            sheet = client.open(SHEET_NAME).sheet1
            
            # Get headers first to check if today's date column exists
            headers = sheet.row_values(1)
            today_str = datetime.now().strftime("%Y-%m-%d")
            
            # Check if today's date column exists, create it if it doesn't
            if today_str not in headers:
                # Add the new date header in the next column
                new_col_index = len(headers) + 1
                sheet.update_cell(1, new_col_index, today_str)
                # Initialize all habit rows with "No" for the new date
                # Get records before adding column to know how many habits exist
                records_before = sheet.get_all_records()
                for i in range(len(records_before)):
                    sheet.update_cell(i + 2, new_col_index, "No")
            
            # Get all data - this is the slowest part
            records = sheet.get_all_records()
            
            # Build habits list
            # The first column is "Date" which contains the habit names
            habits = []
            for i, row in enumerate(records):
                # Get habit name from "Date" column (first column)
                habit_name = row.get('Date', 'Unknown')
                if not habit_name or habit_name == 'Unknown':
                    # Try alternative column names
                    habit_name = row.get('Habit') or row.get('Task') or row.get('Mission') or 'Unknown'
                
                # Check if done - values are "Yes" or "No"
                today_value = str(row.get(today_str, '')).strip().upper()
                is_done = today_value in ['YES', 'TRUE', '1', 'X', 'CHECKED']
                
                # Calculate streak (consecutive days checked)
                # Optimized: only calculate if today is done, otherwise streak is 0
                if is_done:
                    streak = calculate_streak_for_row(row)
                else:
                    streak = 0
                
                habits.append({
                    "id": i + 2, # Row number
                    "task": habit_name,
                    "done": is_done,
                    "streak": streak
                })
            
            system_state['habits'] = habits
            current_loaded_date = today_str
            
    except Exception as e:
        print(f"Sheet Sync Error: {e}")
        import traceback
        traceback.print_exc()

def sync_habits_async():
    """Run sync_habits in a background thread"""
    threading.Thread(target=sync_habits, daemon=True).start()

def calculate_streak_for_row(row_data):
    """Calculate streak for a single habit row by counting consecutive days backwards from today.
    Optimized: stops early when hitting a gap, uses efficient date string formatting."""
    streak = 0
    check_date = datetime.now()
    
    # Pre-compile the set of valid "done" values for faster lookup
    DONE_VALUES = {'YES', 'TRUE', '1', 'X', 'CHECKED'}
    
    while streak < 365:  # Max 365 days
        date_str = check_date.strftime("%Y-%m-%d")
        date_value = str(row_data.get(date_str, '')).strip().upper()
        
        if date_value in DONE_VALUES:
            streak += 1
            check_date -= timedelta(days=1)
        else:
            # Hit a gap - streak stops here
            break
    
    return streak

def update_sheet_cell(habit_id, new_status_bool):
    """Update a single cell in Google Sheets and recalculate streak (runs in background thread)"""
    if not os.path.exists(CREDENTIALS_FILE):
        return
    
    try:
        with sheet_lock:
            scope = ['https://spreadsheets.google.com/feeds',
                    'https://www.googleapis.com/auth/drive']
            creds = ServiceAccountCredentials.from_json_keyfile_name(CREDENTIALS_FILE, scope)
            client = gspread.authorize(creds)
            sheet = client.open(SHEET_NAME).sheet1
            
            today_str = datetime.now().strftime("%Y-%m-%d")
            headers = sheet.row_values(1)
            
            # Find column for today's date, or create it if it doesn't exist
            try:
                col_index = headers.index(today_str) + 1
            except ValueError:
                # Date column doesn't exist - add it
                # Add the new date header in the next column
                new_col_index = len(headers) + 1
                sheet.update_cell(1, new_col_index, today_str)
                # Initialize all habit rows with "No" for the new date
                records = sheet.get_all_records()
                for i in range(len(records)):
                    sheet.update_cell(i + 2, new_col_index, "No")
                col_index = new_col_index

            # Write "Yes" or "No" to match the sheet format
            val_to_write = "Yes" if new_status_bool else "No"
            sheet.update_cell(habit_id, col_index, val_to_write)
            
            # Recalculate streak for this habit after updating
            records = sheet.get_all_records()
            # habit_id is the row number, so index is habit_id - 2 (since row 1 is headers, row 2 is first habit)
            row_index = habit_id - 2
            if 0 <= row_index < len(records):
                row_data = records[row_index]
                new_streak = calculate_streak_for_row(row_data)
                
                # Update streak in system_state
                for h in system_state['habits']:
                    if h['id'] == habit_id:
                        h['streak'] = new_streak
                        break
    except Exception as e:
        print(f"Sheet Write Error: {e}")
        import traceback
        traceback.print_exc()

def update_sheet_cell_and_recalculate_streak(habit_id, new_status_bool):
    """Update sheet cell and recalculate streak synchronously - returns new streak value"""
    if not os.path.exists(CREDENTIALS_FILE):
        return None
    
    try:
        with sheet_lock:
            scope = ['https://spreadsheets.google.com/feeds',
                    'https://www.googleapis.com/auth/drive']
            creds = ServiceAccountCredentials.from_json_keyfile_name(CREDENTIALS_FILE, scope)
            client = gspread.authorize(creds)
            sheet = client.open(SHEET_NAME).sheet1
            
            today_str = datetime.now().strftime("%Y-%m-%d")
            headers = sheet.row_values(1)
            
            # Find column for today's date, or create it if it doesn't exist
            try:
                col_index = headers.index(today_str) + 1
            except ValueError:
                # Date column doesn't exist - add it
                # Add the new date header in the next column
                new_col_index = len(headers) + 1
                sheet.update_cell(1, new_col_index, today_str)
                # Initialize all habit rows with "No" for the new date
                records = sheet.get_all_records()
                for i in range(len(records)):
                    sheet.update_cell(i + 2, len(headers) + 1, "No")
                col_index = len(headers) + 1

            # Write "Yes" or "No" to match the sheet format
            val_to_write = "Yes" if new_status_bool else "No"
            sheet.update_cell(habit_id, col_index, val_to_write)
            
            # Recalculate streak for this habit after updating
            records = sheet.get_all_records()
            # habit_id is the row number, so index is habit_id - 2 (since row 1 is headers, row 2 is first habit)
            row_index = habit_id - 2
            if 0 <= row_index < len(records):
                row_data = records[row_index]
                new_streak = calculate_streak_for_row(row_data)
                return new_streak
    except Exception as e:
        print(f"Sheet Write Error: {e}")
        import traceback
        traceback.print_exc()
    return None

# --- STOCKS ---
def update_markets():
    global last_market_update, system_state
    new_data = []
    try:
        tickers = yf.Tickers(" ".join(TICKERS))
        for symbol in TICKERS:
            try:
                info = tickers.tickers[symbol].fast_info
                price = info.last_price
                change = ((price - info.previous_close) / info.previous_close) * 100
                
                name = symbol
                if "BTC" in symbol: name = "BTC"
                if "ETH" in symbol: name = "ETH"
                if "GSPC" in symbol: name = "S&P"
                if symbol == "VST": name = "VISTRA"
                
                new_data.append({
                    "symbol": name,
                    "price": f"{price:,.2f}",
                    "change": change,
                    "change_str": f"{change:+.2f}%"
                })
            except: pass
        system_state['finance'] = new_data
        last_market_update = time.time()
    except Exception as e:
        print(f"Market Error: {e}")

# --- OUTLOOK CALENDAR ---
def load_cache():
    cache = msal.SerializableTokenCache()
    if os.path.exists(TOKEN_FILE):
        cache.deserialize(open(TOKEN_FILE, "r").read())
    return cache

def save_cache(cache):
    if cache.has_state_changed:
        open(TOKEN_FILE, "w").write(cache.serialize())

def get_msal_app(cache=None):
    if not CLIENT_SECRET:
        raise RuntimeError("MS_GRAPH_CLIENT_SECRET is not set")
    return msal.ConfidentialClientApplication(
        CLIENT_ID, authority=AUTHORITY, 
        client_credential=CLIENT_SECRET,
        token_cache=cache)

def update_calendar():
    global system_state
    try:
        cache = load_cache()
        cca = get_msal_app(cache=cache)
        accounts = cca.get_accounts()
        
        result = None
        if accounts:
            result = cca.acquire_token_silent(SCOPE, account=accounts[0])
            save_cache(cache)
        
        if not result:
            print("Calendar: No authentication token - user needs to login")
            system_state['calendar'] = [{"event": "Tap to Login", "time": "", "isNow": False}]
            return

        headers = {
            'Authorization': 'Bearer ' + result['access_token'],
            'Prefer': 'outlook.timezone="America/New_York"'
        }
        # Get events for today only (in Eastern timezone)
        # Use Eastern timezone to get today's date correctly
        try:
            from zoneinfo import ZoneInfo
            et_tz = ZoneInfo("America/New_York")
        except ImportError:
            # Fallback for older Python versions
            from pytz import timezone as tz
            et_tz = tz('America/New_York')
        
        now_et = datetime.now(et_tz)
        today_start_et = now_et.replace(hour=0, minute=0, second=0, microsecond=0)
        today_end_et = today_start_et + timedelta(days=1)
        
        # Convert to UTC for API call
        start_utc = today_start_et.astimezone(timezone.utc)
        end_utc = today_end_et.astimezone(timezone.utc)
        start = start_utc.isoformat().replace('+00:00', 'Z')
        end = end_utc.isoformat().replace('+00:00', 'Z')
        url = f"https://graph.microsoft.com/v1.0/me/calendarview?startDateTime={start}&endDateTime={end}&$orderby=start/dateTime&$top=10"
        
        response = requests.get(url, headers=headers, timeout=10)
        
        if response.status_code != 200:
            print(f"Calendar API Error: {response.status_code} - {response.text[:200]}")
            system_state['calendar'] = [{"event": f"API Error: {response.status_code}", "time": "", "isNow": False}]
            return
        
        data = response.json()
        events_list = []
        
        if 'value' in data:
            if len(data['value']) > 0:
                # Get current time in Eastern timezone for comparison
                current_time_et = datetime.now(et_tz)
                current_time_utc = current_time_et.astimezone(timezone.utc)
                today_date_et = current_time_et.date()
                
                for evt in data['value']:
                    try:
                        # Parse start time
                        start_dt_str = evt.get('start', {}).get('dateTime', '')
                        if not start_dt_str:
                            continue
                            
                        # Parse start time - Microsoft Graph returns times in the timezone specified in Prefer header
                        # But we need to handle both UTC (Z) and timezone-aware formats
                        if start_dt_str.endswith('Z'):
                            start_dt_utc = datetime.fromisoformat(start_dt_str.replace('Z', '+00:00'))
                        else:
                            # Parse as-is (should be timezone-aware from Microsoft Graph)
                            start_dt_parsed = datetime.fromisoformat(start_dt_str)
                            if start_dt_parsed.tzinfo is None:
                                # If no timezone, assume it's in the requested timezone (Eastern)
                                # Use replace() for zoneinfo compatibility
                                start_dt_utc = start_dt_parsed.replace(tzinfo=et_tz).astimezone(timezone.utc)
                            else:
                                start_dt_utc = start_dt_parsed.astimezone(timezone.utc)
                        
                        # Convert to Eastern timezone for display and comparison
                        start_dt_et = start_dt_utc.astimezone(et_tz)
                        
                        # Parse end time
                        end_dt_str = evt.get('end', {}).get('dateTime', start_dt_str)
                        if end_dt_str.endswith('Z'):
                            end_dt_utc = datetime.fromisoformat(end_dt_str.replace('Z', '+00:00'))
                        else:
                            end_dt_parsed = datetime.fromisoformat(end_dt_str)
                            if end_dt_parsed.tzinfo is None:
                                end_dt_utc = end_dt_parsed.replace(tzinfo=et_tz).astimezone(timezone.utc)
                            else:
                                end_dt_utc = end_dt_parsed.astimezone(timezone.utc)
                        
                        # Convert to Eastern timezone
                        end_dt_et = end_dt_utc.astimezone(et_tz)
                        
                        # Only include events from today that haven't ended yet (or are currently happening)
                        start_date_et = start_dt_et.date()
                        end_date_et = end_dt_et.date()
                        
                        # Include if event starts today OR ends today (for multi-day events)
                        if start_date_et == today_date_et or end_date_et == today_date_et:
                            # CRITICAL: Refresh current time right before comparison to ensure accuracy
                            current_time_et = datetime.now(et_tz)
                            
                            # CRITICAL: Only show events that haven't ended yet - completely remove finished events
                            # Use a small buffer (1 second) to account for timing differences
                            if end_dt_et < (current_time_et - timedelta(seconds=1)):
                                time_diff_seconds = (current_time_et - end_dt_et).total_seconds()
                                continue
                            
                            # Determine if event is happening now (current time is between start and end)
                            is_now = start_dt_et <= current_time_et <= end_dt_et
                            
                            # Format time in military time (24-hour format) for display
                            # Using %H for 24-hour format (00-23), NOT %I (12-hour format)
                            time_str = start_dt_et.strftime("%H:%M")
                            
                            # Include end time for frontend filtering (also 24-hour format)
                            end_time_str = end_dt_et.strftime("%H:%M")
                            
                            # Verify format is 24-hour (should be HH:MM, e.g., "14:30" not "02:30 PM")
                            if len(time_str) != 5 or time_str[2] != ':':
                                print(f"Calendar WARNING: Unexpected time format: {time_str}")
                            
                            events_list.append({
                                "event": evt.get('subject', 'No Title'),
                                "time": time_str,  # 24-hour format: "14:30"
                                "endTime": end_time_str,  # 24-hour format: "15:00"
                                "startDateTime": start_dt_et.isoformat(),
                                "endDateTime": end_dt_et.isoformat(),
                                "isNow": is_now
                            })
                            status = "NOW" if is_now else "UPCOMING"
                    except Exception as e:
                        print(f"Calendar: Error parsing event: {e}")
                        import traceback
                        traceback.print_exc()
                        continue
                
                # Sort events: happening now first, then by start time
                # This ensures "Right Now" events appear first, followed by upcoming events in chronological order
                def sort_key(x):
                    # If happening now, sort by start time (earliest first)
                    if x.get('isNow', False):
                        return (0, x['time'])
                    # Otherwise, sort by start time (upcoming events)
                    return (1, x['time'])
                
                events_list.sort(key=sort_key)
            else:
                print("Calendar: No events in API response")
        else:
            print(f"Calendar: Unexpected API response format: {list(data.keys())}")
            if 'error' in data:
                print(f"Calendar API Error: {data['error']}")
        
        if not events_list:
            events_list = [{"event": "All is clear", "time": "", "isNow": False}]
            print("Calendar: No events found for today - showing 'All is clear'")
        
        system_state['calendar'] = events_list
        print(f"Calendar updated: {len(events_list)} events displayed")
    except Exception as e:
        print(f"Calendar Error: {e}")
        import traceback
        traceback.print_exc()
        system_state['calendar'] = [{"event": f"Error: {str(e)[:50]}", "time": "", "isNow": False}]

# --- CANVAS LMS ---
def update_canvas_assignments():
    global last_canvas_update, canvas_assignments_cache
    if time.time() - last_canvas_update < CANVAS_CACHE_DURATION:
        return canvas_assignments_cache
    
    if not CANVAS_API_TOKEN:
        print("Canvas API token not configured.")
        canvas_assignments_cache = []
        return []
    
    try:
        headers = {
            'Authorization': f'Bearer {CANVAS_API_TOKEN}',
            'Content-Type': 'application/json'
        }
        
        # Get current user's courses
        courses_url = f"{CANVAS_API_URL}/api/v1/courses"
        courses_response = requests.get(
            courses_url,
            headers=headers,
            params={'enrollment_type': 'student', 'enrollment_role': 'StudentEnrollment', 'per_page': 100},
            timeout=10
        )
        
        if courses_response.status_code != 200:
            print(f"Canvas Courses Error: {courses_response.status_code} - {courses_response.text[:200]}")
            canvas_assignments_cache = []
            return []
        
        courses = courses_response.json()
        print(f"Found {len(courses)} Canvas courses")
        course_ids = [course['id'] for course in courses if 'id' in course]
        
        # Get assignments from all courses
        all_assignments = []
        now = datetime.now(timezone.utc)
        
        for course_id in course_ids:
            try:
                assignments_url = f"{CANVAS_API_URL}/api/v1/courses/{course_id}/assignments"
                assignments_response = requests.get(
                    assignments_url,
                    headers=headers,
                    params={
                        'bucket': 'upcoming',  # Only get upcoming assignments
                        'per_page': 50,
                        'order_by': 'due_at'
                    },
                    timeout=10
                )
                
                if assignments_response.status_code == 200:
                    assignments = assignments_response.json()
                    for assignment in assignments:
                        if assignment.get('due_at'):
                            assignment_id = assignment.get('id')
                            
                            # Check if assignment has been submitted
                            try:
                                submission_url = f"{CANVAS_API_URL}/api/v1/courses/{course_id}/assignments/{assignment_id}/submissions/self"
                                submission_response = requests.get(
                                    submission_url,
                                    headers=headers,
                                    timeout=5
                                )
                                if submission_response.status_code == 200:
                                    submission_data = submission_response.json()
                                    # Skip if assignment has been submitted (submitted, graded, or pending_review)
                                    workflow_state = submission_data.get('workflow_state', '')
                                    if workflow_state in ['submitted', 'graded', 'pending_review'] or submission_data.get('submitted_at'):
                                        continue
                            except Exception as e:
                                # If we can't check submission status, include it anyway
                                print(f"Could not check submission for assignment {assignment_id}: {e}")
                            
                            due_date = datetime.fromisoformat(assignment['due_at'].replace('Z', '+00:00'))
                            # Only include assignments that are due in the future or overdue
                            if due_date >= now or (now - due_date).days <= 7:  # Include overdue up to 7 days
                                all_assignments.append({
                                    'id': assignment.get('id'),
                                    'name': assignment.get('name', 'Untitled Assignment'),
                                    'due_at': assignment['due_at'],
                                    'course_id': course_id,
                                    'course_name': next((c.get('name', 'Unknown Course') for c in courses if c.get('id') == course_id), 'Unknown Course')
                                })
                else:
                    print(f"Canvas Assignments Error for course {course_id}: {assignments_response.status_code} - {assignments_response.text[:200]}")
            except Exception as e:
                print(f"Error fetching assignments for course {course_id}: {e}")
                import traceback
                traceback.print_exc()
                continue
        
        # Sort by due date
        all_assignments.sort(key=lambda x: x['due_at'] if x['due_at'] else '9999-12-31')
        
        canvas_assignments_cache = all_assignments[:20]  # Keep top 20
        last_canvas_update = time.time()
        return canvas_assignments_cache
        
    except Exception as e:
        print(f"Canvas API Error: {e}")
        import traceback
        traceback.print_exc()
        canvas_assignments_cache = []
        return []

# ==========================================
#                 ROUTES
# ==========================================

@app.route('/')
def serve(): return send_from_directory(app.static_folder, 'index.html')

@app.route('/<path:path>')
def static_proxy(path):
    if os.path.exists(os.path.join(app.static_folder, path)):
        response = send_from_directory(app.static_folder, path)
        # Add cache-busting headers for JS and CSS files to prevent white screen issues
        if path.endswith('.js') or path.endswith('.css'):
            response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
            response.headers['Pragma'] = 'no-cache'
            response.headers['Expires'] = '0'
        # Aggressive caching for images (especially screensavers) - Pi 4B optimization
        elif path.startswith('screensavers/') or any(path.lower().endswith(ext) for ext in ['.jpg', '.jpeg', '.png', '.gif', '.webp']):
            response.headers['Cache-Control'] = 'public, max-age=31536000, immutable'  # 1 year cache
            response.headers['Expires'] = '31536000'
        return response
    return send_from_directory(app.static_folder, 'index.html')

@app.route('/api/data', methods=['GET'])
def get_dashboard_data():
    global current_loaded_date
    today_str = datetime.now().strftime("%Y-%m-%d")
    
    update_system_stats()
    update_weather()
    update_calendar()
    
    # Check market status if cache expired or if not present - do it synchronously on first request
    if time.time() - last_market_status_check >= MARKET_STATUS_CACHE_DURATION or 'market_status' not in system_state or system_state.get('market_status', {}).get('message') == 'Checking...':
        check_market_status()  # Run synchronously to ensure it's ready
    
    if time.time() - last_market_update >= MARKET_CACHE_DURATION:
        threading.Thread(target=update_markets).start()
        
    # Sync habits if needed - use async on first load to return faster
    if not system_state['habits'] or current_loaded_date != today_str:
        # If we have cached habits, return them immediately and sync in background
        if system_state.get('habits'):
            # Return cached data immediately, sync in background
            threading.Thread(target=sync_habits, daemon=True).start()
        else:
            # No cached data, must sync synchronously on first load
            sync_habits()
        
    # Ensure market_status is always in response
    if 'market_status' not in system_state:
        system_state['market_status'] = {"is_open": False, "message": "Checking..."}
        
    return jsonify(system_state)

@app.route('/api/weather/refresh', methods=['POST'])
def force_weather_refresh():
    """Force a weather update by clearing the cache"""
    global last_weather_update
    last_weather_update = 0
    update_weather()
    return jsonify({"success": True, "weather": system_state.get('weather', {})})

# --- NEW ROUTE FOR SYSTEM STATS ---
# This is what fixes the 404 error
@app.route('/api/system', methods=['GET'])
def get_system_stats_route():
    update_system_stats()
    return jsonify(system_state['system'])

@app.route('/api/screensavers', methods=['GET'])
def get_screensavers():
    """Return list of available screensaver images"""
    # Check both static_react and dist folders for screensavers
    screensavers_dir = os.path.join(app.static_folder, 'screensavers')
    screensavers = []
    
    # Also check if screensavers exist in the frontend dist folder
    dist_screensavers = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'frontend', 'dist', 'screensavers')
    
    if os.path.exists(screensavers_dir):
        # Get all image files from screensavers directory
        allowed_extensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp']
        files = []
        all_files = os.listdir(screensavers_dir)
        for filename in all_files:
            if any(filename.lower().endswith(ext) for ext in allowed_extensions):
                files.append(filename)
        # Sort files: screensaver.jpg first, then screensaver1.jpg, screensaver2.jpg, etc.
        def sort_key(fname):
            base = os.path.splitext(fname)[0].lower()
            if base == 'screensaver':
                return (0, '')
            elif base.startswith('screensaver'):
                try:
                    num = int(base.replace('screensaver', ''))
                    return (1, num)
                except:
                    return (2, base)
            return (2, base)
        files.sort(key=sort_key)
        screensavers = [f'screensavers/{f}' for f in files]
    elif os.path.exists(dist_screensavers):
        # Fallback to dist folder
        allowed_extensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp']
        files = []
        for filename in os.listdir(dist_screensavers):
            if any(filename.lower().endswith(ext) for ext in allowed_extensions):
                files.append(filename)
        def sort_key(fname):
            base = os.path.splitext(fname)[0].lower()
            if base == 'screensaver':
                return (0, '')
            elif base.startswith('screensaver'):
                try:
                    num = int(base.replace('screensaver', ''))
                    return (1, num)
                except:
                    return (2, base)
            return (2, base)
        files.sort(key=sort_key)
        screensavers = [f'screensavers/{f}' for f in files]
    
    # If no screensavers found, return empty array
    if not screensavers:
        screensavers = []
    return jsonify({"screensavers": screensavers})

@app.route('/api/toggle-habit', methods=['POST'])
def toggle_habit():
    data = request.json
    habit_id = data.get('id')
    
    found = None
    for h in system_state['habits']:
        if h['id'] == habit_id:
            h['done'] = not h['done']
            found = h
            break
    
    if not found:
        sync_habits()
        return jsonify({"success": False}), 404

    # Update sheet and recalculate streak synchronously
    new_streak = update_sheet_cell_and_recalculate_streak(habit_id, found['done'])
    if new_streak is not None:
        found['streak'] = new_streak
        print(f"Updated streak for habit {habit_id} to {new_streak}")
    else:
        # Fallback: update sheet in background if sync update fails
        threading.Thread(target=update_sheet_cell, args=(habit_id, found['done'])).start()
    
    return jsonify({"success": True, "habits": system_state['habits']})

@app.route("/login")
def login():
    if not CLIENT_SECRET:
        return "Microsoft calendar is not configured. Set MS_GRAPH_CLIENT_SECRET.", 503
    session["state"] = str(time.time())
    auth_url = get_msal_app().get_authorization_request_url(
        SCOPE, state=session["state"], 
        redirect_uri="http://localhost:5000/getAToken") 
    return redirect(auth_url)

@app.route("/getAToken")
def authorized():
    if not CLIENT_SECRET:
        return "Microsoft calendar is not configured. Set MS_GRAPH_CLIENT_SECRET.", 503
    if request.args.get('state') != session.get("state"): return redirect("/")
    if "code" in request.args:
        cache = load_cache()
        result = get_msal_app(cache=cache).acquire_token_by_authorization_code(
            request.args['code'], scopes=SCOPE,
            redirect_uri="http://localhost:5000/getAToken")
        if "error" in result: return f"Error: {result.get('error_description')}"
        save_cache(cache)
    return redirect("/")

@app.route('/api/canvas/assignments', methods=['GET'])
def get_canvas_assignments():
    try:
        assignments = update_canvas_assignments()
        return jsonify({"assignments": assignments})
    except Exception as e:
        print(f"Canvas endpoint error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({"assignments": []}), 500

if __name__ == "__main__":
    # Force initial weather update
    last_weather_update = 0
    update_weather()
    # Force initial market status check
    last_market_status_check = 0
    check_market_status()
    # Force initial Canvas assignments load
    last_canvas_update = 0
    threading.Thread(target=update_canvas_assignments).start()
    threading.Thread(target=update_markets).start()
    sync_habits()
    app.run(host='0.0.0.0', port=5000)