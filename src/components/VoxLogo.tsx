import React from 'react';

interface VoxLogoProps {
  compact?: boolean;
}

export const VoxLogo: React.FC<VoxLogoProps> = ({ compact = false }) => {
  return (
    <div className="flex items-center gap-2.5 shrink-0 select-none">
      <div
        className="w-9 h-9 rounded-xl bg-studio-surface border border-studio-border flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect x="2.5" y="9" width="2.5" height="6" rx="1.25" className="fill-studio-accent opacity-65" />
          <rect x="6.75" y="5.5" width="2.5" height="13" rx="1.25" className="fill-studio-accent" />
          <rect x="11" y="2.5" width="2.5" height="19" rx="1.25" className="fill-studio-text" />
          <rect x="15.25" y="6.5" width="2.5" height="11" rx="1.25" className="fill-studio-warm" />
          <rect x="19.5" y="9" width="2.5" height="6" rx="1.25" className="fill-studio-accent opacity-65" />
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span className="font-display text-[17px] font-bold tracking-tight text-studio-text whitespace-nowrap">
          VOX
        </span>
        {!compact && (
          <span className="text-[11px] font-medium text-studio-muted tracking-wide whitespace-nowrap mt-0.5">
            Studio Speech
          </span>
        )}
      </div>
    </div>
  );
};
