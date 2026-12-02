"use client";

import { useEffect } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";

const ENTER = { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const };

/**
 * Crisp vector SVG of the Conceito Tecnologia orbital mark for the landing hero,
 * with subtle pointer parallax across its orbital layers.
 */
export function CrowHead({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  const nx = useMotionValue(0);
  const ny = useMotionValue(0);
  const x = useSpring(nx, { stiffness: 110, damping: 18, mass: 0.6 });
  const y = useSpring(ny, { stiffness: 110, damping: 18, mass: 0.6 });

  const crescentX = useTransform(x, (v) => v * 8);
  const crescentY = useTransform(y, (v) => v * 6);
  const orbitX = useTransform(x, (v) => v * 14);
  const orbitY = useTransform(y, (v) => v * 10);
  const dotX = useTransform(x, (v) => v * 20);
  const dotY = useTransform(y, (v) => v * 14);

  useEffect(() => {
    if (reduce || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const onMove = (event: PointerEvent) => {
      nx.set(event.clientX / window.innerWidth - 0.5);
      ny.set(event.clientY / window.innerHeight - 0.5);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [reduce, nx, ny]);

  return (
    <motion.svg
      aria-hidden
      viewBox="0 0 460 260"
      className={`overflow-visible ${className ?? ""}`}
      {...(reduce
        ? {}
        : {
            initial: { opacity: 0, scale: 0.95 },
            animate: { opacity: 1, scale: 1 },
            transition: ENTER,
          })}
    >
      <defs>
        <radialGradient id="conceito-orb-grad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#008fd5" />
          <stop offset="100%" stopColor="#005a9e" />
        </radialGradient>
        <linearGradient id="conceito-c-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#00a0e3" />
          <stop offset="100%" stopColor="#0066b3" />
        </linearGradient>
      </defs>

      {/* Upper-left orange orbital arc */}
      <motion.path
        d="M346 30 C248 22, 118 68, 42 134 C12 160, 14 190, 48 205 C110 232, 232 212, 338 158 C232 204, 118 214, 62 188 C36 176, 36 150, 62 128 C132 70, 250 32, 346 30 Z"
        fill="#eb6b2c"
        style={reduce ? undefined : { x: orbitX, y: orbitY }}
      />

      {/* Deep-blue sweeping tail */}
      <motion.path
        d="M110 198 C186 218, 306 164, 386 78 C330 156, 206 238, 110 214 C72 204, 58 176, 68 140 C78 104, 112 72, 162 56 L146 92 C110 106, 90 132, 86 156 C82 178, 92 193, 110 198 Z"
        fill="#005fa3"
        style={reduce ? undefined : { x: crescentX, y: crescentY }}
      />

      {/* Main cyan-blue C crescent */}
      <motion.path
        d="M206 44 C132 34, 66 76, 60 138 C55 186, 94 214, 152 208 C108 198, 92 168, 98 134 C106 94, 144 74, 190 80 L206 44 Z"
        fill="url(#conceito-c-grad)"
        style={reduce ? undefined : { x: crescentX, y: crescentY }}
      />

      {/* Lower-right amber/yellow orbital arc */}
      <motion.path
        d="M140 212 C248 216, 374 166, 424 102 C442 80, 438 56, 418 46 C432 60, 432 82, 412 104 C358 164, 236 206, 140 212 Z"
        fill="#f9b233"
        style={reduce ? undefined : { x: orbitX, y: orbitY }}
      />

      {/* Orbiting blue sphere */}
      <motion.g style={reduce ? undefined : { x: dotX, y: dotY }}>
        <circle cx="388" cy="36" r="19" fill="url(#conceito-orb-grad)" />
        <ellipse cx="383" cy="29" rx="6" ry="4" fill="#ffffff" fillOpacity={0.85} transform="rotate(-25 383 29)" />
      </motion.g>
    </motion.svg>
  );
}
