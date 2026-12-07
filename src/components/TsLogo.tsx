import React from "react";

const TS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="14" fill="#050505" stroke="#27272a" stroke-width="1.5"/><path d="M15.5 12H50.5L48 18.5H35.5V25.5H28.5V18.5H13L15.5 12Z" fill="#ffffff"/><path d="M28.5 39.5H35.5V51H28.5V39.5Z" fill="#ffffff"/><path d="M24.5 25.5H20.5C16.5 25.5 16.5 32.5 20.5 32.5H43.5C47.5 32.5 47.5 36.5 47.5 41.5C47.5 46.5 45 47.8 40.5 47.8H39" stroke="#ffffff" stroke-width="6.8" stroke-linecap="butt"/></svg>`;

export const TS_LOGO_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(TS_SVG)}`;

export const TsLogo: React.FC<{ className?: string }> = ({ className = "h-8 w-8" }) => (
  <img src={TS_LOGO_DATA_URI} alt="TarsierSSO Logo" className={className} />
);
