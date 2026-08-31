"use client"

import { useCallback, useEffect, useState } from "react"

const STORAGE_KEY = "releases-browser-notifications"

export type NotifyPermission = "unsupported" | "default" | "denied" | "granted"

export function useNotifyPreference() {
  const [enabled, setEnabled] = useState(false)
  const [permission, setPermission] = useState<NotifyPermission>("unsupported")

  useEffect(() => {
    const supported = typeof window !== "undefined" && "Notification" in window
    if (!supported) {
      setPermission("unsupported")
      return
    }
    setPermission(Notification.permission)
    setEnabled(window.localStorage.getItem(STORAGE_KEY) === "on")
  }, [])

  const enable = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return false
    }
    const current = Notification.permission
    const next = current === "granted" ? current : await Notification.requestPermission()
    setPermission(next)
    if (next !== "granted") {
      setEnabled(false)
      window.localStorage.setItem(STORAGE_KEY, "off")
      return false
    }
    setEnabled(true)
    window.localStorage.setItem(STORAGE_KEY, "on")
    return true
  }, [])

  const disable = useCallback(() => {
    setEnabled(false)
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, "off")
    }
  }, [])

  return {
    supported: permission !== "unsupported",
    permission,
    enabled: enabled && permission === "granted",
    enable,
    disable,
  }
}
