import { useState } from 'react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackIcon?: string;
  fallbackText?: string;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackIcon = 'verified',
  fallbackText,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-surface-container-low text-primary border border-outline-variant/40 ${className}`}
        aria-label={alt}
        title={alt}
      >
        {fallbackText ? (
          <span className="text-[11px] font-bold leading-none text-center px-1">{fallbackText}</span>
        ) : (
          <span className="material-symbols-outlined text-base text-secondary">{fallbackIcon}</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
