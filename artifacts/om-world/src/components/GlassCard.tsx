import type { MouseEvent, ReactNode } from "react";

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  onClick?: () => void;
  asButton?: boolean;
}

export default function GlassCard({
  children,
  className = "",
  delay = 0,
  onClick,
  asButton = false,
}: GlassCardProps) {
  const handleMouseMove = (e: MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mouse-x", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--mouse-y", `${e.clientY - rect.top}px`);
  };

  const style = delay > 0 ? { animationDelay: `${delay}ms` } : undefined;

  if (asButton) {
    return (
      <button
        type="button"
        onClick={onClick}
        onMouseMove={handleMouseMove}
        style={style}
        className={`frost-card frost-enter tactile text-left cursor-pointer ${className}`}
      >
        {children}
      </button>
    );
  }

  return (
    <div
      onClick={onClick}
      onMouseMove={handleMouseMove}
      style={style}
      className={`frost-card frost-enter ${className}`}
    >
      {children}
    </div>
  );
}
