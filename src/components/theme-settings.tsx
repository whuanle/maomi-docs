"use client";

import { Check, Monitor, Moon, Palette, RotateCcw, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useId, useState } from "react";
import { useLocale } from "@/lib/i18n-context";

const families = ["light", "dark"] as const;
type Family = typeof families[number];
const modes = { system: Monitor, light: Sun, dark: Moon };
const presets = {
  light: ["classic", "paper", "mint", "sakura"],
  dark: ["classic-dark", "midnight", "forest", "violet"],
} as const;
type Preset = typeof presets[Family][number];

const labels = {
  zh: {
    title: "主题设置", reset: "恢复默认", system: "跟随系统", light: "浅色", dark: "深色",
    classic: "经典白", paper: "米黄纸", mint: "护眼绿", sakura: "樱花粉",
    "classic-dark": "经典黑", midnight: "午夜蓝", forest: "墨玉绿", violet: "暗夜紫",
  },
  en: {
    title: "Theme settings", reset: "Reset", system: "System", light: "Light", dark: "Dark",
    classic: "White", paper: "Paper", mint: "Soft green", sakura: "Sakura",
    "classic-dark": "Black", midnight: "Midnight", forest: "Forest", violet: "Violet",
  },
};

function readPreset(family: Family) {
  const value = document.documentElement.getAttribute(`data-${family}-preset`);
  return presets[family].find(key => key === value) ?? presets[family][0];
}

function applyPreset(family: Family, key: Preset) {
  document.documentElement.setAttribute(`data-${family}-preset`, key);
  try {
    localStorage.setItem(`maomi-preset-${family}`, key);
  } catch {
    // Keep the selection for this page even if storage is unavailable.
  }
}

export function ThemeSettings() {
  const id = useId();
  const text = labels[useLocale()];
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" data-header-tool="palette" popoverTarget={id}
        aria-label={text.title} title={text.title} aria-expanded={open}
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] aria-expanded:bg-[var(--accent-50)] aria-expanded:text-[var(--accent-700)]">
        <Palette size={20} strokeWidth={1.6} aria-hidden />
      </button>
      <div id={id} popover="auto" role="group" aria-label={text.title} className="theme-panel"
        onToggle={event => setOpen(event.newState === "open")}>
        {open && <ThemeOptions />}
      </div>
    </>
  );
}

function ThemeOptions() {
  const text = labels[useLocale()];
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [selected, setSelected] = useState(() => ({
    light: readPreset("light"), dark: readPreset("dark"),
  }));

  function select(family: Family, key: Preset) {
    applyPreset(family, key);
    setSelected({ ...selected, [family]: key });
    if (resolvedTheme !== family) setTheme(family);
  }

  function reset() {
    for (const family of families) applyPreset(family, presets[family][0]);
    setSelected({ light: presets.light[0], dark: presets.dark[0] });
    setTheme("system");
  }

  return (
    <>
      <div className="flex items-center justify-between">
        <span className="text-[15px] font-semibold">{text.title}</span>
        <button type="button" onClick={reset} className="theme-reset">
          <RotateCcw size={13} aria-hidden />{text.reset}
        </button>
      </div>
      <div className="theme-modes">
        {(["system", ...families] as const).map(mode => {
          const Icon = modes[mode];
          return (
            <button key={mode} type="button" aria-pressed={theme === mode} onClick={() => setTheme(mode)}>
              <Icon size={15} aria-hidden />{text[mode]}
            </button>
          );
        })}
      </div>
      {families.map(family => (
        <fieldset key={family} className="theme-group">
          <legend>{text[family]}</legend>
          <div className="grid grid-cols-4 gap-2">
            {presets[family].map(key => {
              const active = resolvedTheme === family && selected[family] === key;
              return (
                <button key={key} type="button" className="theme-choice"
                  aria-pressed={active} onClick={() => select(family, key)}>
                  <span className="theme-preview" data-theme-preview={key} aria-hidden>
                    <span /><span /><span />
                  </span>
                  {text[key]}
                  {active && <Check aria-hidden size={15} strokeWidth={3} className="theme-check" />}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </>
  );
}
