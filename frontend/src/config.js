// API Configuration
// Use the same origin for API calls (works for both dev and production)
// Cache the origin at module load time to prevent recalculation on network changes
const API_BASE_URL = (() => {
  try {
    return window.location.origin;
  } catch (e) {
    // Fallback if window.location is not available
    return '';
  }
})();

export default API_BASE_URL;
