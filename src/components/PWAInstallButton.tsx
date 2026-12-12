import React, { useState } from 'react';
import { Download, Share, PlusSquare, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { StudioSheet } from './StudioSheet';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="p-3.5 rounded-xl bg-studio-surface border border-studio-border text-xs text-studio-muted">
          VOX is installed and running in standalone app mode.
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    if (variant === 'card') {
      return (
        <button
          type="button"
          onClick={() => void install()}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-studio-accent text-studio-on-accent font-medium text-sm flex items-center justify-center gap-2 hover:bg-studio-accent-hover transition-colors"
        >
          <Download className="w-4 h-4" />
          Install VOX App
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Install VOX App"
        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-studio-accent-soft text-studio-accent hover:bg-studio-accent hover:text-studio-on-accent text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-studio-accent"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        {variant === 'card' ? (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-studio-surface border border-studio-border text-studio-text font-medium text-sm flex items-center justify-center gap-2 hover:bg-studio-surface-hover transition-colors"
          >
            <Download className="w-4 h-4 text-studio-accent" />
            Add VOX to Home Screen
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            title="Install VOX on iOS"
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-studio-surface border border-studio-border text-studio-text hover:bg-studio-surface-hover text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-studio-accent" />
            <span className="hidden sm:inline">Install</span>
          </button>
        )}

        <StudioSheet
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Install VOX on iOS"
          subtitle="Run VOX full-screen from your Home Screen"
          maxWidthClass="md:max-w-md"
        >
          <div className="p-5 space-y-4">
            <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-studio-surface">
              <div className="w-9 h-9 rounded-lg bg-studio-accent-soft text-studio-accent flex items-center justify-center shrink-0">
                <Share className="w-4 h-4" />
              </div>
              <div className="text-sm text-studio-text">
                <p className="font-medium">1. Tap the Share button</p>
                <p className="text-xs text-studio-muted mt-0.5">
                  Find the Share icon in the Safari browser toolbar.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-studio-surface">
              <div className="w-9 h-9 rounded-lg bg-studio-warm-soft text-studio-warm flex items-center justify-center shrink-0">
                <PlusSquare className="w-4 h-4" />
              </div>
              <div className="text-sm text-studio-text">
                <p className="font-medium">2. Add to Home Screen</p>
                <p className="text-xs text-studio-muted mt-0.5">
                  Scroll down, tap Add to Home Screen, then confirm Add.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-studio-accent text-studio-on-accent text-sm font-semibold hover:bg-studio-accent-hover transition-colors"
            >
              Got it
            </button>
          </div>
        </StudioSheet>
      </>
    );
  }

  if (variant === 'card') {
    return (
      <div className="p-3.5 rounded-xl bg-studio-surface border border-studio-border text-xs text-studio-muted leading-relaxed">
        To install VOX as a standalone app, open your browser menu and choose{' '}
        <span className="text-studio-text font-medium">Add to Home Screen</span> or{' '}
        <span className="text-studio-text font-medium">Install App</span>.
      </div>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 right-4 sm:right-auto z-40 flex items-center gap-2.5 rounded-xl bg-studio-card border border-studio-warm/60 px-3.5 py-2.5 text-xs font-medium text-studio-text shadow-lg"
    >
      <WifiOff className="w-4 h-4 text-studio-warm shrink-0" />
      <span>Offline mode — saved history and cached voice previews remain playable.</span>
    </div>
  );
};
