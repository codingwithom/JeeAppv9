import React, { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

interface LabMathProps {
  tex: string;
  display?: boolean;
  className?: string;
}

/**
 * Clean KaTeX LaTeX renderer for Interactive Learning Lab formulas.
 */
export function LabMath({ tex, display = false, className = "" }: LabMathProps) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return tex;
    }
  }, [tex, display]);

  return (
    <span
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
