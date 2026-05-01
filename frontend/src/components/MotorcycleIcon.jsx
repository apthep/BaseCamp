// Custom Motorcycle Icon Component
export default function MotorcycleIcon({ size = 48, color = "currentColor" }) {
  // Convert color to CSS filter for SVG coloring
  // This allows us to colorize the SVG dynamically
  const getColorFilter = (color) => {
    // Map color values to CSS filters
    // For green/yellow/red, we'll use brightness and saturation filters
    const colorStr = String(color).toLowerCase();
    if (colorStr === 'green' || colorStr.includes('green') || colorStr === 'var(--accent-green)') {
      // Vintage green tone
      return 'brightness(0) saturate(100%) invert(67%) sepia(45%) saturate(500%) hue-rotate(70deg) brightness(0.9)';
    } else if (colorStr === 'yellow' || colorStr.includes('yellow') || colorStr === '#ffed4e') {
      return 'brightness(0) saturate(100%) invert(89%) sepia(98%) saturate(1352%) hue-rotate(1deg)';
    } else if (colorStr === 'red' || colorStr.includes('red') || colorStr === '#ef4446') {
      // Softer, less intense red
      return 'brightness(0) saturate(100%) invert(30%) sepia(60%) saturate(2000%) hue-rotate(340deg) brightness(1.1)';
    }
    // Default: keep original colors
    return 'none';
  };

  return (
    <img 
      src="/motorcycle.svg"
      alt="Motorcycle"
      width={size}
      height={size}
      style={{ 
        filter: getColorFilter(color),
        display: 'block',
        objectFit: 'contain'
      }}
    />
  );
}
