"use client"

import { useState } from "react"
import Image from "next/image"
import { X } from "@phosphor-icons/react"

import { cn } from "@/lib/utils"
import type { SavedRepo } from "@/lib/types"

export function SavedRepos({
  repos,
  hydrated,
  activeKey,
  onOpen,
  onRemove,
  onReorder,
  variant = "strip",
}: {
  repos: SavedRepo[]
  hydrated: boolean
  activeKey: string | null
  onOpen: (saved: SavedRepo) => void
  onRemove: (saved: SavedRepo) => void
  onReorder?: (fromIndex: number, toIndex: number) => void
  variant?: "sidebar" | "strip"
}) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const [dropPosition, setDropPosition] = useState<"before" | "after" | null>(null)

  if (!hydrated || repos.length === 0) return null

  function handleDragStart(index: number, event: React.DragEvent) {
    setDraggedIndex(index)
    setOverIndex(null)
    setDropPosition(null)
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", String(index))
  }

  function handleDragOver(index: number, event: React.DragEvent) {
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
    const bounds = event.currentTarget.getBoundingClientRect()
    const position =
      event.clientY < bounds.top + bounds.height / 2 ? "before" : "after"
    if (overIndex !== index) setOverIndex(index)
    if (dropPosition !== position) setDropPosition(position)
  }

  function handleDrop(targetIndex: number, event: React.DragEvent) {
    event.preventDefault()
    const raw = event.dataTransfer.getData("text/plain")
    const from =
      draggedIndex !== null ? draggedIndex : raw !== "" ? Number(raw) : null
    if (from !== null && !Number.isNaN(from) && from !== targetIndex) {
      const requestedIndex = targetIndex + (dropPosition === "after" ? 1 : 0)
      const insertionIndex = requestedIndex - (from < targetIndex ? 1 : 0)
      const run = () => onReorder?.(from, insertionIndex)
      const doc = document as unknown as {
        startViewTransition?: (cb: () => void) => void
      }
      if (typeof doc.startViewTransition === "function") {
        doc.startViewTransition(run)
      } else {
        run()
      }
    }
    setDraggedIndex(null)
    setOverIndex(null)
    setDropPosition(null)
  }

  function clearDrag() {
    setDraggedIndex(null)
    setOverIndex(null)
    setDropPosition(null)
  }

  if (variant === "sidebar") {
    return (
      <nav
        aria-label="Bookmarks"
        className="flex flex-col gap-0.5"
        onDragEnd={clearDrag}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) clearDrag()
        }}
      >
        <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          Bookmarks
        </p>
        {repos.map((saved, index) => {
          const name = `${saved.owner}/${saved.repo}`
          const isActive = activeKey === name.toLowerCase()
          const isDragged = draggedIndex === index
          const isOver =
            overIndex === index && draggedIndex !== null && draggedIndex !== index
          const unread = Math.max(0, saved.unreadCount ?? 0)
          return (
            <div
              key={name.toLowerCase()}
              draggable
              onDragStart={(e) => handleDragStart(index, e)}
              onDragEnd={clearDrag}
              onDragEnter={(e) => handleDragOver(index, e)}
              onDragOver={(e) => handleDragOver(index, e)}
              onDrop={(e) => handleDrop(index, e)}
              style={
                { viewTransitionName: `bookmark-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` } as unknown as React.CSSProperties
              }
              className={cn(
                "group/row relative flex items-center rounded-xl transition-all duration-200 cursor-grab active:cursor-grabbing",
                isDragged && "opacity-40",
                isActive ? "bg-primary text-primary-foreground" : "hover:bg-accent",
              )}
            >
              {isOver && dropPosition === "before" ? (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-3 -top-[3px] z-10 h-0.5 rounded-full bg-primary shadow-sm"
                />
              ) : null}
              {isOver && dropPosition === "after" ? (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-3 -bottom-[3px] z-10 h-0.5 rounded-full bg-primary shadow-sm"
                />
              ) : null}
              <button
                type="button"
                onClick={() => onOpen(saved)}
                aria-current={isActive ? "page" : undefined}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-xl py-2 pr-2 pl-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <span className="relative shrink-0">
                  <Image
                    src={`https://github.com/${saved.owner}.png`}
                    alt=""
                    width={20}
                    height={20}
                    className="size-5 rounded-full"
                    unoptimized
                  />
                  {unread > 0 ? (
                    <span
                      aria-hidden
                      className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-background"
                    />
                  ) : null}
                </span>
                <span className="truncate font-jakarta text-sm font-medium">{name}</span>
                {unread > 0 ? (
                  <span className="ml-auto shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                    {unread > 9 ? "9+" : unread}
                    <span className="sr-only"> new releases</span>
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                onClick={() => onRemove(saved)}
                aria-label={`Remove ${name} from bookmarks`}
                className="mr-1.5 flex size-6 shrink-0 items-center justify-center rounded-lg opacity-0 transition-all duration-150 group-hover/row:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring hover:bg-foreground/10"
              >
                <X weight="bold" className="size-3.5" aria-hidden />
              </button>
            </div>
          )
        })}
      </nav>
    )
  }

  return (
    <div
      aria-label="Bookmarks"
      className="flex snap-x snap-mandatory items-center gap-2 overflow-x-auto overscroll-x-contain pb-2 lg:hidden"
      onDragEnd={clearDrag}
    >
      {repos.map((saved, index) => {
        const name = `${saved.owner}/${saved.repo}`
        const isActive = activeKey === name.toLowerCase()
        const isDragged = draggedIndex === index
        const isOver =
          overIndex === index && draggedIndex !== null && draggedIndex !== index
        const unread = Math.max(0, saved.unreadCount ?? 0)
        return (
          <div
            key={name.toLowerCase()}
            draggable
            onDragStart={(e) => handleDragStart(index, e)}
            onDragEnter={(e) => handleDragOver(index, e)}
            onDragOver={(e) => handleDragOver(index, e)}
            onDrop={(e) => handleDrop(index, e)}
            style={
              { viewTransitionName: `bookmark-strip-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` } as unknown as React.CSSProperties
            }
            className={cn(
              "group/chip relative inline-flex shrink-0 snap-start items-center rounded-full border text-sm transition-all duration-200 cursor-grab active:cursor-grabbing",
              isDragged && "opacity-40",
              isActive
                ? "border-foreground/30 bg-card shadow-sm"
                : "border-border bg-card hover:border-foreground/25",
            )}
          >
            {isOver && dropPosition === "before" ? (
              <div
                aria-hidden
                className="pointer-events-none absolute top-1/2 -left-[5px] z-10 h-6 w-0.5 -translate-y-1/2 rounded-full bg-primary shadow-sm"
              />
            ) : null}
            {isOver && dropPosition === "after" ? (
              <div
                aria-hidden
                className="pointer-events-none absolute top-1/2 -right-[5px] z-10 h-6 w-0.5 -translate-y-1/2 rounded-full bg-primary shadow-sm"
              />
            ) : null}
            <button
              type="button"
              onClick={() => onOpen(saved)}
              aria-pressed={isActive}
              className="inline-flex min-w-0 items-center gap-2 py-1.5 pr-1.5 pl-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="relative shrink-0">
                <Image
                  src={`https://github.com/${saved.owner}.png`}
                  alt=""
                  width={18}
                  height={18}
                  className="size-[18px] rounded-full"
                  unoptimized
                />
                {unread > 0 ? (
                  <span
                    aria-hidden
                    className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-primary ring-2 ring-background"
                  />
                ) : null}
              </span>
              <span className="truncate font-jakarta text-xs">{name}</span>
              {unread > 0 ? (
                <span className="rounded-full bg-primary/15 px-1.5 font-mono text-[10px] font-semibold text-primary">
                  {unread > 9 ? "9+" : unread}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => onRemove(saved)}
              aria-label={`Remove ${name} from bookmarks`}
              className="mr-1 flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground sm:size-6 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X weight="bold" className="size-3.5" aria-hidden />
            </button>
          </div>
        )
      })}
    </div>
  )
}
