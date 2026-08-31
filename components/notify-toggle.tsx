"use client"

import { Bell, BellSlash } from "@phosphor-icons/react"

import { Button } from "@/components/ui/button"
import type { useNotifyPreference } from "@/lib/use-notify-preference"

export function NotifyToggle({
  notify,
}: {
  notify: ReturnType<typeof useNotifyPreference>
}) {
  if (!notify.supported) return null

  const label = notify.enabled
    ? "Browser notifications on"
    : notify.permission === "denied"
      ? "Notifications blocked in the browser"
      : "Enable browser notifications"

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="size-8 rounded-lg p-0 text-primary hover:bg-primary/10"
      aria-pressed={notify.enabled}
      title={label}
      aria-label={label}
      onClick={() => {
        if (notify.enabled) notify.disable()
        else void notify.enable()
      }}
    >
      {notify.enabled ? (
        <Bell weight="fill" className="size-4" aria-hidden />
      ) : (
        <BellSlash weight="regular" className="size-4" aria-hidden />
      )}
    </Button>
  )
}
