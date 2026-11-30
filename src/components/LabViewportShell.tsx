import React, { useEffect } from 'react';
import { trackPageView } from '../utils/analytics';

interface LabViewportShellProps extends React.HTMLAttributes<HTMLDivElement> {
  route: string;
  title: string;
  children: React.ReactNode;
}

/**
 * Shared full-viewport shell for every 3D simulator lab.
 * Isolates overflow-hidden & select-none from the scrollable `/` Hub,
 * synchronizes document.title, and records SPA page_view hits.
 */
export const LabViewportShell: React.FC<LabViewportShellProps> = ({
  route,
  title,
  className = '',
  children,
  ...rest
}) => {
  useEffect(() => {
    document.title = title;
    trackPageView(route, title);
  }, [route, title]);

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden select-none bg-[#0B101B] text-slate-100 ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
};
