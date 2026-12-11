import React from "react";

export function AdaLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="ADA Logo"
    >
      <defs>
        <linearGradient id="adaHeaderGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#06b6d4" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#adaHeaderGrad)" />
      <rect x="14" y="34" width="8" height="16" rx="2.5" fill="#ffffff" fillOpacity="0.75" />
      <rect x="28" y="24" width="8" height="26" rx="2.5" fill="#ffffff" fillOpacity="0.9" />
      <rect x="42" y="15" width="8" height="35" rx="2.5" fill="#ffffff" />
      <path
        d="M15 27L29 18L46 11"
        stroke="#cffafe"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="46" cy="11" r="3" fill="#ffffff" />
    </svg>
  );
}
