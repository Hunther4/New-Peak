import { useEffect, useState, memo } from 'react';

const Particle = memo(({ x, y, size, duration, delay, opacity, color }) => (
  <div
    className="absolute rounded-full pointer-events-none"
    style={{
      left: `${x}%`,
      top: `${y}%`,
      width: size,
      height: size,
      backgroundColor: color || '#ffffff',
      boxShadow: `0 0 ${size * 2}px ${color || '#ffffff'}`,
      animation: `twinkle ${duration}s ${delay}s ease-in-out infinite`,
      opacity,
    }}
  />
));

export default function AmbientParticles() {
  const [particles, setParticles] = useState([]);
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
    const starColors = [
      '#ffffff', // blanco puro
      '#dbeafe', // azul hielo estelar
      '#e0e7ff', // índigo suave
      '#f5d0fe', // violeta nebular
      '#99f6e4', // cian cósmico
    ];

    const generated = Array.from({ length: 85 }, (_, i) => ({
      id: i,
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: Math.random() < 0.75 ? 1 + Math.random() * 1.5 : 2.5 + Math.random() * 2,
      duration: 2.5 + Math.random() * 5,
      delay: Math.random() * 4,
      opacity: 0.35 + Math.random() * 0.55,
      color: starColors[Math.floor(Math.random() * starColors.length)],
    }));
    setParticles(generated);
  }, []);

  if (!isClient) return null;

  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
      {/* Nebulosas profundas de galaxia */}
      <div 
        className="absolute -top-[25%] -left-[15%] w-[70vw] h-[70vw] rounded-full blur-[140px] pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(99, 102, 241, 0.18) 0%, rgba(147, 51, 234, 0.08) 50%, transparent 75%)',
          animation: 'nebula-pulse 20s ease-in-out infinite',
        }}
      />
      <div 
        className="absolute -bottom-[20%] -right-[15%] w-[65vw] h-[65vw] rounded-full blur-[150px] pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(168, 85, 247, 0.15) 0%, rgba(59, 130, 246, 0.08) 50%, transparent 75%)',
          animation: 'nebula-pulse 25s ease-in-out infinite reverse',
        }}
      />
      <div 
        className="absolute top-[40%] left-[25%] w-[45vw] h-[45vw] rounded-full blur-[130px] pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(47, 194, 194, 0.09) 0%, rgba(99, 102, 241, 0.05) 50%, transparent 70%)',
          animation: 'nebula-pulse 18s ease-in-out infinite',
        }}
      />

      {/* Campo de estrellas centelleantes */}
      {particles.map((p) => (
        <Particle key={p.id} {...p} />
      ))}
    </div>
  );
}
