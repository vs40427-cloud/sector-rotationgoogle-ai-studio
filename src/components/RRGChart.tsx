import React, { useEffect, useRef, useState, useMemo } from 'react';
import { SectorData, ThemeType } from '../types';

interface RRGChartProps {
  sectors: SectorData[];
  trailLength: number;
  currentWeek: number;
  visibleSectors: Set<string>;
  theme: ThemeType;
  onHover: (sector: SectorData | null, x: number, y: number) => void;
}

const RRGChart: React.FC<RRGChartProps> = ({
  sectors,
  trailLength,
  currentWeek,
  visibleSectors,
  theme,
  onHover,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  // Update dimensions on resize
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setDimensions({ width, height });
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const MIN_VAL = 90;
  const MAX_VAL = 110;
  const PAD = { top: 40, right: 40, bottom: 40, left: 40 };

  const toX = (val: number, width: number) => {
    const chartWidth = width - PAD.left - PAD.right;
    return PAD.left + ((val - MIN_VAL) / (MAX_VAL - MIN_VAL)) * chartWidth;
  };

  const toY = (val: number, height: number) => {
    const chartHeight = height - PAD.top - PAD.bottom;
    return PAD.top + ((MAX_VAL - val) / (MAX_VAL - MIN_VAL)) * chartHeight;
  };

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = dimensions;
    if (width === 0 || height === 0) return;

    // High DPI Support
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, width, height);

    const cx = toX(100, width);
    const cy = toY(100, height);

    // Theme values
    const isDark = theme === 'dark' || theme === 'contrast';
    const gridColor = theme === 'contrast' ? 'rgba(255,255,255,0.4)' : (isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)');
    const axisColor = theme === 'contrast' ? 'rgba(255,255,255,0.8)' : (isDark ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)');
    const textColor = theme === 'contrast' ? '#ffffff' : (isDark ? '#cbd5e1' : '#1e293b');

    // 1. Draw Quadrants
    // Leading (Top-Right) - Green
    ctx.fillStyle = theme === 'contrast' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(34, 197, 94, 0.05)';
    ctx.fillRect(cx, PAD.top, width - PAD.right - cx, cy - PAD.top);
    // Weakening (Bottom-Right) - Yellow
    ctx.fillStyle = theme === 'contrast' ? 'rgba(234, 179, 8, 0.15)' : 'rgba(234, 179, 8, 0.05)';
    ctx.fillRect(cx, cy, width - PAD.right - cx, height - PAD.bottom - cy);
    // Improving (Top-Left) - Blue
    ctx.fillStyle = theme === 'contrast' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(59, 130, 246, 0.05)';
    ctx.fillRect(PAD.left, PAD.top, cx - PAD.left, cy - PAD.top);
    // Lagging (Bottom-Left) - Red
    ctx.fillStyle = theme === 'contrast' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(239, 68, 68, 0.05)';
    ctx.fillRect(PAD.left, cy, cx - PAD.left, height - PAD.bottom - cy);

    // 2. Draw Labels for Quadrants
    ctx.font = 'bold 12px Inter';
    ctx.textAlign = 'center';
    
    ctx.fillStyle = theme === 'contrast' ? 'rgba(34, 197, 94, 1)' : 'rgba(34, 197, 94, 0.6)';
    ctx.fillText('LEADING', width - PAD.right - 40, PAD.top + 20);
    
    ctx.fillStyle = theme === 'contrast' ? 'rgba(59, 130, 246, 1)' : 'rgba(59, 130, 246, 0.6)';
    ctx.fillText('IMPROVING', PAD.left + 40, PAD.top + 20);
    
    ctx.fillStyle = theme === 'contrast' ? 'rgba(239, 68, 68, 1)' : 'rgba(239, 68, 68, 0.6)';
    ctx.fillText('LAGGING', PAD.left + 40, height - PAD.bottom - 10);
    
    ctx.fillStyle = theme === 'contrast' ? 'rgba(234, 179, 8, 1)' : 'rgba(234, 179, 8, 0.6)';
    ctx.fillText('WEAKENING', width - PAD.right - 40, height - PAD.bottom - 10);

    // 3. Draw Grid/Axes
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    // Draw horizontal grid lines
    for (let v = MIN_VAL; v <= MAX_VAL; v += 2) {
      const y = toY(v, height);
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(width - PAD.right, y);
      ctx.stroke();
    }
    // Draw vertical grid lines
    for (let v = MIN_VAL; v <= MAX_VAL; v += 2) {
      const x = toX(v, width);
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, height - PAD.bottom);
      ctx.stroke();
    }

    // Main Axes
    ctx.strokeStyle = axisColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, PAD.top);
    ctx.lineTo(cx, height - PAD.bottom);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(PAD.left, cy);
    ctx.lineTo(width - PAD.right, cy);
    ctx.stroke();

    // 4. Draw Sectors
    sectors.forEach(sector => {
      if (!visibleSectors.has(sector.id)) return;

      const history = sector.history.slice(0, currentWeek + 1);
      const trail = history.slice(-trailLength);
      
      if (trail.length === 0) return;

      // Draw Trail
      ctx.beginPath();
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      
      for (let i = 0; i < trail.length; i++) {
        const [r, m] = trail[i];
        const tx = toX(r, width);
        const ty = toY(m, height);
        
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);

        // Gradient trail effect (optional, simple here)
        const alpha = 0.2 + (i / trail.length) * 0.8;
        ctx.strokeStyle = `${sector.color}${Math.floor(alpha * 255).toString(16).padStart(2, '0')}`;
      }
      ctx.stroke();

      // Draw Head (latest point)
      const [lr, lm] = trail[trail.length - 1];
      const lx = toX(lr, width);
      const ly = toY(lm, height);

      // Bubble
      ctx.fillStyle = sector.color;
      ctx.shadowBlur = 4;
      ctx.shadowColor = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.arc(lx, ly, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Arrow head for latest movement
      if (trail.length >= 2) {
        const [pr, pm] = trail[trail.length - 2];
        const px = toX(pr, width);
        const py = toY(pm, height);
        const angle = Math.atan2(ly - py, lx - px);
        
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(
          lx - 12 * Math.cos(angle - 0.4),
          ly - 12 * Math.sin(angle - 0.4)
        );
        ctx.lineTo(
          lx - 12 * Math.cos(angle + 0.4),
          ly - 12 * Math.sin(angle + 0.4)
        );
        ctx.closePath();
        ctx.fill();
      }

      // Label
      ctx.fillStyle = textColor;
      ctx.font = '600 11px Inter';
      ctx.textAlign = 'center';
      ctx.fillText(sector.name, lx, ly - 15);
    });
  };

  useEffect(() => {
    draw();
  }, [dimensions, sectors, trailLength, currentWeek, visibleSectors, theme]);

  const handleMouseMove = (e: React.MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    let hovered: SectorData | null = null;
    let minDist = 20;

    sectors.forEach(sector => {
      if (!visibleSectors.has(sector.id)) return;
      const [r, m] = sector.history[currentWeek] || [0,0];
      const sx = toX(r, dimensions.width);
      const sy = toY(m, dimensions.height);
      const dist = Math.sqrt((x - sx) ** 2 + (y - sy) ** 2);
      if (dist < minDist) {
        minDist = dist;
        hovered = sector;
      }
    });

    onHover(hovered, e.clientX, e.clientY);
  };

  return (
    <div ref={containerRef} className="w-full h-full relative cursor-crosshair">
      <canvas
        ref={canvasRef}
        className="w-full h-full"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => onHover(null, 0, 0)}
      />
    </div>
  );
};

export default RRGChart;
