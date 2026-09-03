"use client"

import { useEffect, useState } from "react"

/**
 * Boot splash: logo + wordmark fade in, hold, then fade out on every full
 * page load. Self-unmounts when the animation ends (with a timeout fallback),
 * and skips entirely for prefers-reduced-motion.
 */
export function BootSplash() {
  const [gone, setGone] = useState(false)

  useEffect(() => {
    // Deferred so the effect body stays render-clean (repo convention).
    queueMicrotask(() => {
      if (
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        setGone(true)
      }
    })
    const timer = window.setTimeout(() => setGone(true), 2100)
    return () => window.clearTimeout(timer)
  }, [])

  if (gone) return null

  return (
    <div
      aria-hidden
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setGone(true)
      }}
      className="animate-boot-splash fixed inset-0 z-[100] flex items-center justify-center bg-background"
    >
      <div className="animate-boot-mark flex items-center gap-3 text-foreground">
        <svg
          viewBox="0 0 256 256"
          aria-hidden
          className="size-12 shrink-0 rounded-[12px] text-primary shadow-sm"
        >
          <rect width="256" height="256" rx="56" fill="currentColor" />
          <path
            fill="var(--primary-foreground)"
            d="M104,64A32,32,0,1,0,64,95v66a32,32,0,1,0,16,0V95A32.06,32.06,0,0,0,104,64ZM56,64A16,16,0,1,1,72,80,16,16,0,0,1,56,64ZM88,192a16,16,0,1,1-16-16A16,16,0,0,1,88,192Zm120-31V110.63a23.85,23.85,0,0,0-7-17L163.31,56H192a8,8,0,0,0,0-16H144a8,8,0,0,0-8,8V96a8,8,0,0,0,16,0V67.31L189.66,105a8,8,0,0,1,2.34,5.66V161a32,32,0,1,0,16,0Zm-8,47a16,16,0,1,1,16-16A16,16,0,0,1,200,208Z"
          />
        </svg>
        <span className="font-jakarta text-5xl font-semibold tracking-tight">
          Releases
        </span>
      </div>
    </div>
  )
}
