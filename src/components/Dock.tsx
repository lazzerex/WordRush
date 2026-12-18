'use client';

import React from 'react';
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
  spring?: { mass?: number; stiffness?: number; damping?: number };
};

export default function Dock({ items, className = '', baseItemSize = 46 }: DockProps) {
  return (
    <div className="dock-outer">
      <div className={`dock-panel ${className}`} role="toolbar" aria-label="Typing controls">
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
            <button
              key={`${ariaLabel}-${index}`}
              type="button"
              style={{ width: baseItemSize, height: baseItemSize }}
              onClick={item.onClick}
              className={`dock-item shrink-0 ${item.className ?? ''}`}
              aria-label={ariaLabel}
              aria-pressed={typeof item.active === 'boolean' ? item.active : undefined}
            >
              <span className="dock-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="dock-label" role="tooltip">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
