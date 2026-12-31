"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import { type ReactNode } from "react";

// Restore both palettes before first paint. next-themes controls the active class.
const restorePresets = `try {
  for (const mode of ["light", "dark"]) {
    const preset = localStorage.getItem("maomi-preset-" + mode);
    if (preset) document.documentElement.setAttribute("data-" + mode + "-preset", preset);
  }
} catch {}`;

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem>
      <script dangerouslySetInnerHTML={{ __html: restorePresets }} />
      {children}
    </NextThemesProvider>
  );
}
