import React from 'react';

export function Trousers({ className, size = 16 }: { className?: string; size?: number }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} className={className}
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
    <path d="M6 2h12l2 20h-6l-2-12-2 12H4L6 2Zm0 4h12M9 6q0 3-3.5 4M15 6q0 3 3.5 4" />
  </svg>;
}
