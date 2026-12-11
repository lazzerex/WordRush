'use client';

import {
  motion,
  MotionValue,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type SpringOptions,
  AnimatePresence,
} from 'motion/react';
import React, { Children, cloneElement, useEffect, useRef, useState } from 'react';

import './Dock.css';

export type DockItemData =
  | {
      kind: 'divider';
    }
  | {
      kind?: 'item';
      icon: React.ReactNode;
      label: React.ReactNode;
      ariaLabel?: string;
      active?: boolean;
      onClick: () => void;
      className?: string;
    };

export type DockProps = {
  items: DockItemData[];
  className?: string;
  distance?: number;
  baseItemSize?: number;
  magnification?: number;
  spring?: SpringOptions;
};

type DockItemProps = {
  className?: string;
  children: React.ReactNode;
  ariaLabel: string;
  active?: boolean;
  onClick?: () => void;
  mouseX: MotionValue<number>;
  spring: SpringOptions;
  distance: number;
  baseItemSize: number;
  magnification: number;
  reducedMotion: boolean;
};

function DockItem({
  children,
  className = '',
  ariaLabel,
  active,
  onClick,
  mouseX,
  spring,
  distance,
  magnification,
  baseItemSize,
  reducedMotion,
}: DockItemProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const isHovered = useMotionValue(0);

  const mouseDistance = useTransform(mouseX, (val) => {
    const rect = ref.current?.getBoundingClientRect() ?? {
      x: 0,
      width: baseItemSize,
    };
    return val - rect.x - baseItemSize / 2;
  });

  const targetSize = useTransform(
    mouseDistance,
    [-distance, 0, distance],
    [baseItemSize, reducedMotion ? baseItemSize : magnification, baseItemSize]
  );
  const size = useSpring(targetSize, spring);

  return (
    <motion.button
      ref={ref}
      type="button"
      style={
        reducedMotion
          ? {
              width: baseItemSize,
              height: baseItemSize,
            }
          : {
              width: size,
              height: size,
            }
      }
      onHoverStart={() => isHovered.set(1)}
      onHoverEnd={() => isHovered.set(0)}
      onFocus={() => isHovered.set(1)}
      onBlur={() => isHovered.set(0)}
      onClick={onClick}
      className={`dock-item shrink-0 ${className}`}
      aria-label={ariaLabel}
      aria-pressed={typeof active === 'boolean' ? active : undefined}
    >
      {Children.map(children, (child) =>
        React.isValidElement(child)
          ? cloneElement(child as React.ReactElement<{ isHovered?: MotionValue<number> }>, {
              isHovered,
            })
          : child
      )}
    </motion.button>
  );
}

type DockLabelProps = {
  className?: string;
  children: React.ReactNode;
  isHovered?: MotionValue<number>;
  reducedMotion?: boolean;
};

function DockLabel({ children, className = '', isHovered, reducedMotion = false }: DockLabelProps) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (!isHovered) return;
    const unsubscribe = isHovered.on('change', (latest) => {
      setIsVisible(latest === 1);
    });
    return () => unsubscribe();
  }, [isHovered]);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={reducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 0 }}
          animate={reducedMotion ? { opacity: 1, y: 0 } : { opacity: 1, y: -10 }}
          exit={reducedMotion ? { opacity: 0, y: 0 } : { opacity: 0, y: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.15 }}
          className={`dock-label ${className}`}
          role="tooltip"
          style={{ x: '-50%' }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

type DockIconProps = {
  className?: string;
  children: React.ReactNode;
  isHovered?: MotionValue<number>;
};

function DockIcon({ children, className = '' }: DockIconProps) {
  return (
    <div className={`dock-icon ${className}`} aria-hidden="true">
      {children}
    </div>
  );
}

export default function Dock({
  items,
  className = '',
  spring = { mass: 0.1, stiffness: 150, damping: 12 },
  magnification = 62,
  distance = 200,
  baseItemSize = 46,
}: DockProps) {
  const mouseX = useMotionValue(Infinity);
  const reducedMotion = Boolean(useReducedMotion());

  return (
    <div className="dock-outer">
      <motion.div
        onMouseMove={({ pageX }) => {
          if (!reducedMotion) {
            mouseX.set(pageX);
          }
        }}
        onMouseLeave={() => {
          mouseX.set(Infinity);
        }}
        className={`dock-panel ${className}`}
        role="toolbar"
        aria-label="Typing controls"
      >
        {items.map((item, index) => {
          if (item.kind === 'divider') {
            return (
              <div
                key={`divider-${index}`}
                className="w-px h-7 bg-zinc-700/70 mx-0.5 self-center shrink-0"
                aria-hidden="true"
              />
            );
          }

          const ariaLabel =
            item.ariaLabel ||
            (typeof item.label === 'string' ? item.label : `Control ${index + 1}`);

          return (
            <DockItem
              key={`${ariaLabel}-${index}`}
              onClick={item.onClick}
              className={item.className}
              ariaLabel={ariaLabel}
              active={item.active}
              mouseX={mouseX}
              spring={spring}
              distance={distance}
              magnification={magnification}
              baseItemSize={baseItemSize}
              reducedMotion={reducedMotion}
            >
              <DockIcon>{item.icon}</DockIcon>
              <DockLabel reducedMotion={reducedMotion}>{item.label}</DockLabel>
            </DockItem>
          );
        })}
      </motion.div>
    </div>
  );
}
