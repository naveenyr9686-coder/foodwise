import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import React, { useEffect } from 'react';

export function BotanicalMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <motion.svg
      whileHover={{ rotate: -4, scale: 1.04 }}
      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="9" fill="#1B4332" />
      <path
        d="M11 24C11 16.5 16.5 11 25 11C25 19.5 19.5 25 12 25"
        stroke="#F5F2EB"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11 25L19.5 16.5"
        stroke="#84A98C"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <circle cx="24.5" cy="11.5" r="2" fill="#84A98C" />
    </motion.svg>
  );
}

export function AmbientBotanicalBackdrop() {
  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 no-print"
      aria-hidden="true"
    >
      {/* Top-left sage canopy glow */}
      <motion.div
        animate={{
          x: [0, 28, -12, 0],
          y: [0, 18, -10, 0],
          scale: [1, 1.06, 0.97, 1],
        }}
        transition={{
          duration: 18,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute -top-32 -left-24 w-[520px] h-[520px] rounded-full bg-[#84A98C]/24 dark:bg-[#2D6A4F]/22 blur-[90px]"
      />

      {/* Right forest-sage mist */}
      <motion.div
        animate={{
          x: [0, -32, 16, 0],
          y: [0, -24, 18, 0],
          scale: [1, 1.08, 0.96, 1],
        }}
        transition={{
          duration: 22,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute top-1/4 -right-28 w-[560px] h-[560px] rounded-full bg-[#52796F]/16 dark:bg-[#1B4332]/30 blur-[105px]"
      />

      {/* Bottom warm oat-sand aura */}
      <motion.div
        animate={{
          x: [0, 20, -20, 0],
          y: [0, -16, 14, 0],
        }}
        transition={{
          duration: 20,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute -bottom-36 left-1/3 w-[600px] h-[460px] rounded-full bg-[#D9CBB0]/35 dark:bg-[#52796F]/15 blur-[100px]"
      />
    </div>
  );
}

interface AnimatedCounterProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
}

export function AnimatedCounter({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
}: AnimatedCounterProps) {
  const motionVal = useMotionValue(0);
  const rounded = useTransform(motionVal, (latest) => {
    const num = Number(latest.toFixed(decimals));
    return `${prefix}${num.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}${suffix}`;
  });

  useEffect(() => {
    const controls = animate(motionVal, value, {
      duration: 0.7,
      ease: [0.16, 1, 0.3, 1],
    });
    return () => controls.stop();
  }, [value, motionVal]);

  return <motion.span className="tabular-nums">{rounded}</motion.span>;
}

export const fadeSlideUp = {
  initial: { opacity: 0, y: 14, scale: 0.992 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -8, scale: 0.995 },
  transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] as const },
};

export function StaggerItem({
  children,
  index = 0,
  className = '',
}: {
  children: React.ReactNode;
  index?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3 }}
      transition={{
        duration: 0.34,
        delay: Math.min(index * 0.045, 0.35),
        ease: [0.16, 1, 0.3, 1],
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function WorkspaceSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading workspace">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0.45 }}
            animate={{ opacity: [0.45, 0.85, 0.45] }}
            transition={{ duration: 1.5, repeat: Infinity, delay: idx * 0.06, ease: 'easeInOut' }}
            className="glass-panel rounded-xl p-5 space-y-3 h-32"
          >
            <div className="flex items-center justify-between">
              <div className="h-3 w-24 rounded bg-[#DED8C9]/70 dark:bg-[#244031]" />
              <div className="h-4 w-4 rounded bg-[#D2E0D5]/80 dark:bg-[#2A4B3A]" />
            </div>
            <div className="h-7 w-20 rounded bg-[#DED8C9]/80 dark:bg-[#2D4F3D]" />
            <div className="h-2.5 w-32 rounded bg-[#EFEAE0] dark:bg-[#1E3529]" />
          </motion.div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <motion.div
          animate={{ opacity: [0.5, 0.85, 0.5] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          className="lg:col-span-7 glass-panel rounded-2xl p-6 space-y-4 h-72"
        >
          <div className="h-4 w-48 rounded bg-[#DED8C9]/80 dark:bg-[#2D4F3D]" />
          <div className="space-y-3 pt-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-11 rounded-lg bg-[#EFEAE0]/80 dark:bg-[#1E3529]" />
            ))}
          </div>
        </motion.div>
        <motion.div
          animate={{ opacity: [0.5, 0.85, 0.5] }}
          transition={{ duration: 1.6, repeat: Infinity, delay: 0.2, ease: 'easeInOut' }}
          className="lg:col-span-5 glass-panel rounded-2xl p-6 space-y-4 h-72"
        >
          <div className="h-4 w-40 rounded bg-[#DED8C9]/80 dark:bg-[#2D4F3D]" />
          <div className="h-48 rounded-xl bg-[#E9F0EA]/70 dark:bg-[#1C3327]" />
        </motion.div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="py-12 px-6 text-center space-y-3"
    >
      <div className="w-11 h-11 rounded-2xl bg-[#E9F0EA]/85 dark:bg-[#1E3A2C] border border-[#C6D8C9] dark:border-[#345C46] flex items-center justify-center mx-auto">
        <Icon className="w-5 h-5 text-[#2D6A4F] dark:text-[#84A98C]" />
      </div>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-[#1A241E] dark:text-[#EDF3EE]">{title}</h3>
        <p className="text-xs text-[#6B7A70] dark:text-[#9BB0A3] max-w-sm mx-auto leading-relaxed">
          {description}
        </p>
      </div>
      {actionLabel && onAction && (
        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={onAction}
          className="px-4 py-2 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg transition-colors cursor-pointer"
        >
          {actionLabel}
        </motion.button>
      )}
    </motion.div>
  );
}
