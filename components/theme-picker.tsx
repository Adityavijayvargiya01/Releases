"use client"

import { memo } from "react"
import { cn } from "@/lib/utils"

export const THEMES = [
  {
    id: "blue",
    name: "Blue",
    colors: ["#3368A0", "#66A3BF", "#C8DFDB", "#F2EFE7"],
  },
  {
    id: "sage",
    name: "Sage",
    colors: ["#659287", "#88BDA4", "#B1D3B9", "#E6F2DD"],
  },
  {
    id: "terracotta",
    name: "Terracotta",
    colors: ["#B77466", "#FFE1AF", "#E2B59A", "#957C62"],
  },
] as const

export type ThemeId = (typeof THEMES)[number]["id"]

export const ThemePicker = memo(function ThemePicker({
  value,
  onChange,
}: {
  value: ThemeId
  onChange: (theme: ThemeId) => void
}) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-xl border border-border bg-card p-1" aria-label="Choose theme">
        {THEMES.map((theme) => {
          const selected = value === theme.id
          return (
            <button
              key={theme.id}
              type="button"
              aria-label={`${theme.name} theme`}
              aria-pressed={selected}
              title={`${theme.name} theme`}
              onClick={() => onChange(theme.id)}
              className={cn(
                "flex size-6 touch-manipulation items-center justify-center rounded-full transition-[transform,background-color] duration-150 ease-[var(--ease-out)] hover:bg-accent/60 active:scale-[0.97]",
              )}
            >
              <span
                aria-hidden
                className={cn(
                                  "size-4 rounded-full",
                                  selected && "border border-primary",
                                )}
                style={{ backgroundColor: theme.colors[0] }}
              />
            </button>
          )
        })}
    </div>
  )
})
