'use client'

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useObject } from '@ai-sdk/react'
import { LoaderCircle, MessageCircleQuestion, Minus, PackageOpen, RotateCcw, Send, Sparkles } from 'lucide-react'
import QuantitySelector from './QuantitySelector'
import BoxBuilder from './BoxBuilder'
import { hideBarPaths } from './CartBar'
import { useAppDispatch, useAppSelector } from '../store/hooks'
import { addItem, selectCartCount } from '../store/cartSlice'
import { assistantSchema, MAX_MESSAGE_CHARS } from '@/lib/ai/schema'
import { IBoxItem, ICartItem, IItem } from '@/types'

/*
 * Global AI menu assistant - mounted once in app/layout.tsx, so it's on every
 * (non-admin) page. Two visual states:
 *   - minimized: a glowing gradient button in the bottom-left corner
 *   - open:      a floating panel with the input + the result
 *
 * The model picks a `mode` for each message (see lib/ai/schema.ts), and the
 * panel shows a different result for each:
 *   - "picks":   2-3 recommendation cards
 *   - "box":     a pre-filled box -> add it directly, or customize it in BoxBuilder
 *   - "clarify": a follow-up question
 *
 * NEW CONCEPT - "useObject" (from @ai-sdk/react):
 * A React hook that POSTs to /api/assistant and reads the streamed JSON as it
 * arrives. `object` is a *partial* version of our zod schema that keeps growing
 * while the model is still writing, which lets results pop in piece by piece.
 *
 * NEW CONCEPT - "DeepPartial":
 * While streaming, every field of `object` may still be `undefined`, which is
 * why the code checks things like `pick?.id` before using them.
 *
 * NOTE on state: the useObject hook lives in this always-mounted component, not
 * inside the panel. So minimizing the panel does NOT lose the answer - and an
 * answer that is still streaming keeps going in the background.
 */

type Kind = 'donut' | 'drink'
type MenuData = { donuts: IItem[]; drinks: IItem[]; boxes: IBoxItem[] }

// Clickable examples so people know what to type (one per mode).
const EXAMPLES = ['Something fruity', 'A box of 6 for the office', 'A treat to go with coffee']

// The brand gradient used for the launcher + panel header. Kept in one place
// so both always match.
const GRADIENT = 'bg-gradient-to-r from-rose-500 via-fuchsia-500 to-amber-400'

// useObject gives us the raw response body as the error message. Our API
// returns JSON like {"error":"Too many requests..."}, so pull the text out.
function readErrorMessage(message: string): string {
  try {
    const parsed = JSON.parse(message)
    if (typeof parsed?.error === 'string') return parsed.error
  } catch {
    // not JSON (e.g. a network error) - fall through to the generic message
  }
  return 'The assistant had a problem. Please try again.'
}

export default function MenuAssistant() {
  const pathname = usePathname()
  const cartCount = useAppSelector(selectCartCount)
  const dispatch = useAppDispatch()

  const [isOpen, setIsOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [hasAsked, setHasAsked] = useState(false)
  // Bumped on every question; used as a React `key` so per-answer UI state
  // (like the box card's "Added ✓") resets for each new answer.
  const [askCount, setAskCount] = useState(0)
  const [menu, setMenu] = useState<MenuData | null>(null)
  const [menuFailed, setMenuFailed] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // BoxBuilder state (it needs a box, a mode, and setters - same as on the menu page).
  const [builderBox, setBuilderBox] = useState<ICartItem>()
  const [builderMode, setBuilderMode] = useState<'build' | 'remove' | 'edit'>('build')
  const [builderContents, setBuilderContents] = useState<IItem[]>()
  const [isBuilderOpen, setIsBuilderOpen] = useState(false)

  const { object, submit, isLoading, error, clear } = useObject({
    api: '/api/assistant',
    schema: assistantSchema,
  })

  // The assistant isn't tied to the menu page, so it loads the menu itself -
  // but only the first time it's opened (no cost for people who never use it).
  useEffect(() => {
    if (!isOpen || menu) return
    fetch('/api/menu')
      .then(res => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((data: MenuData) => setMenu({ donuts: data.donuts, drinks: data.drinks, boxes: data.boxes }))
      .catch(() => setMenuFailed(true))
  }, [isOpen, menu])

  // When the panel opens: focus the input, and let Escape minimize it.
  useEffect(() => {
    if (!isOpen) return
    inputRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen])

  // Lookup table: product id -> the real menu item. The AI only gives us ids;
  // every name, price and image shown comes from here, so nothing is made up.
  const itemsById = useMemo(() => {
    const map = new Map<string, { item: IItem; kind: Kind }>()
    menu?.donuts.forEach(item => map.set(item.id, { item, kind: 'donut' }))
    menu?.drinks.forEach(item => map.set(item.id, { item, kind: 'drink' }))
    return map
  }, [menu])

  // ---- mode "picks": turn the model's partial picks into real menu items ----
  // - `pick?.id` guards against half-streamed entries
  // - unknown ids (model mistakes) are silently dropped
  // - the Set removes duplicates if the model repeats an id
  const seen = new Set<string>()
  const cards =
    object?.mode === 'picks'
      ? (object.picks ?? []).flatMap(pick => {
          const id = pick?.id
          const match = id ? itemsById.get(id) : undefined
          if (!id || !match || seen.has(id)) return []
          seen.add(id)
          return [{ ...match, reason: pick?.reason }]
        })
      : []

  // ---- mode "box": find the real box product + expand donuts into slots ----
  // The model says e.g. { size: 6, donuts: [{ id: "3", quantity: 4 }, { id: "7", quantity: 2 }] }.
  // We turn that into a flat list of 6 real donut items (one per slot).
  const boxSuggestion = (() => {
    if (object?.mode !== 'box' || !object.box?.size || !menu) return null
    const boxProduct = menu.boxes.find(b => b.size === object.box?.size)
    if (!boxProduct) return null // the model chose a size we don't sell

    const slots: IItem[] = []
    for (const entry of object.box.donuts ?? []) {
      const match = entry?.id ? itemsById.get(entry.id) : undefined
      // Only donuts can go in a box - drinks or unknown ids are skipped.
      if (!match || match.kind !== 'donut' || !entry?.quantity) continue
      for (let i = 0; i < entry.quantity; i++) slots.push(match.item)
    }
    // Never more donuts than the box holds (the model can miscount).
    return { boxProduct, slots: slots.slice(0, boxProduct.size) }
  })()

  // Hidden for staff pages. (This check comes AFTER all hooks on purpose:
  // React requires hooks to run in the same order on every render.)
  if (pathname.startsWith('/admin')) return null

  // On phones the CartBar spans the full bottom edge, so lift the launcher
  // above it when it's visible. On sm+ screens the CartBar sits bottom-RIGHT
  // and the launcher bottom-LEFT, so they never touch.
  const cartBarVisible = cartCount > 0 && !hideBarPaths.includes(pathname)

  // Number shown on the minimized launcher's badge.
  const resultCount = cards.length + (boxSuggestion ? 1 : 0)

  const ask = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || isLoading) return
    setMessage(trimmed)
    setHasAsked(true)
    setAskCount(count => count + 1)
    submit({ message: trimmed }) // sent as the JSON body; validated by requestSchema on the server
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    ask(message)
  }

  const handleReset = () => {
    clear() // useObject helper: wipes the current answer + error
    setHasAsked(false)
    setMessage('')
    inputRef.current?.focus()
  }

  // Add the suggested box to the cart directly. Same payload shape as
  // BoxBuilder's handleConfirm, with a fresh boxID so it's its own cart line.
  const handleAddBox = () => {
    if (!boxSuggestion) return
    const { boxProduct, slots } = boxSuggestion
    dispatch(
      addItem({
        id: boxProduct.id,
        name: boxProduct.name,
        discription: boxProduct.discription,
        price: boxProduct.price,
        image: boxProduct.image,
        quantity: 1,
        contents: slots,
        boxID: crypto.randomUUID(),
      })
    )
  }

  // Open BoxBuilder pre-filled, so the customer can swap donuts before adding.
  const handleCustomizeBox = () => {
    if (!boxSuggestion) return
    const { boxProduct, slots } = boxSuggestion
    setBuilderBox({ ...boxProduct, quantity: 1, boxID: crypto.randomUUID(), size: boxProduct.size })
    setBuilderContents(slots)
    setBuilderMode('build')
    setIsBuilderOpen(true)
    setIsOpen(false) // minimize so the builder has the screen to itself
  }

  // BoxBuilder renders as its own full-screen modal (z-[2000]), so it's placed
  // outside the panel and works whether the panel is open or minimized.
  const builder = builderBox && menu && (
    <BoxBuilder
      boxItem={builderBox}
      isOpen={isBuilderOpen}
      onClose={() => {
        setIsBuilderOpen(false)
        setBuilderContents(undefined) // so a later "build new box" starts empty
      }}
      mode={builderMode}
      setBuilderMode={setBuilderMode}
      setSelectedBox={setBuilderBox}
      donuts={menu.donuts}
      initialContents={builderContents}
    />
  )

  /* ---------------- Minimized: the launcher button ---------------- */
  if (!isOpen) {
    return (
      <>
        {builder}
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open the AI menu assistant"
          className={`group fixed left-4 z-50 transition-[bottom] duration-300 sm:bottom-6 sm:left-6 ${
            cartBarVisible ? 'bottom-[7.5rem]' : 'bottom-4'
          }`}
        >
          {/* Soft pulsing glow behind the button (glow-pulse is defined in tailwind.config) */}
          <span className={`absolute -inset-1.5 rounded-full ${GRADIENT} opacity-70 blur-lg animate-glow-pulse`} />

          <span
            className={`relative flex items-center gap-2 rounded-full ${GRADIENT} px-4 py-3 text-sm font-black text-white
              shadow-[0_18px_40px_rgba(217,70,239,0.40)] ring-2 ring-white/70 transition-all duration-300
              group-hover:-translate-y-1 group-hover:scale-105 animate-in fade-in-0 zoom-in-90`}
          >
            {isLoading ? (
              <LoaderCircle className="h-5 w-5 animate-spin" />
            ) : (
              <Sparkles className="h-5 w-5 transition-transform duration-500 group-hover:rotate-12 group-hover:scale-110" />
            )}
            Ask AI
            {/* Badge: results are waiting while minimized */}
            {resultCount > 0 && (
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-black text-fuchsia-600 animate-in zoom-in-50">
                {resultCount}
              </span>
            )}
          </span>
        </button>
      </>
    )
  }

  /* ---------------- Open: the floating panel ---------------- */
  return (
    <>
      {builder}
      <div
        role="dialog"
        aria-label="AI menu assistant"
        className="fixed inset-x-3 bottom-3 z-[60] flex max-h-[85vh] flex-col overflow-hidden rounded-[28px] border border-white/70 bg-white
          shadow-[0_30px_80px_rgba(15,23,42,0.30)] animate-in fade-in-0 slide-in-from-bottom-8 zoom-in-95 duration-300
          sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[min(720px,calc(100vw-3rem))]"
      >
        {/* Header */}
        <div className={`flex items-center gap-3 ${GRADIENT} px-4 py-2.5 text-white`}>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/20 ring-1 ring-white/40">
            <Sparkles className="h-6 w-6 animate-bob" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-black leading-tight sm:text-lg">AI menu assistant</p>
            <p className="hidden text-xs leading-4 text-white/85 sm:block">
              Ask for ideas, or a ready-made box - just describe it.
            </p>
          </div>
          {hasAsked && (
            <button
              type="button"
              onClick={handleReset}
              aria-label="Start over"
              className="flex h-9 w-9 items-center justify-center rounded-xl transition hover:bg-white/20"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Minimize assistant"
            className="flex h-9 w-9 items-center justify-center rounded-xl transition hover:bg-white/20"
          >
            <Minus className="h-5 w-5" />
          </button>
        </div>

        {/* Body (scrolls if the result doesn't fit) */}
        <div className="flex-1 overflow-y-auto bg-[linear-gradient(180deg,#fffdfa_0%,#fff5f0_100%)] px-4 py-3">
          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              ref={inputRef}
              value={message}
              onChange={event => setMessage(event.target.value)}
              maxLength={MAX_MESSAGE_CHARS}
              placeholder="e.g. a box of 6, mostly chocolate"
              className="min-w-0 flex-1 rounded-[18px] border border-zinc-300 bg-white px-4 py-2.5 text-sm text-zinc-950 outline-none transition
                focus:border-fuchsia-400 focus:ring-2 focus:ring-fuchsia-200"
            />
            <button
              type="submit"
              disabled={isLoading || !message.trim()}
              className={`flex items-center gap-2 rounded-[18px] ${GRADIENT} px-4 text-sm font-black text-white shadow-[0_10px_24px_rgba(217,70,239,0.30)]
                transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0`}
            >
              {isLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span className="hidden sm:inline">Ask</span>
            </button>
          </form>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {EXAMPLES.map(example => (
              <button
                key={example}
                type="button"
                disabled={isLoading}
                onClick={() => ask(example)}
                className="rounded-full border border-fuchsia-200 bg-white px-3 py-1 text-xs font-semibold text-fuchsia-700 transition
                  hover:-translate-y-0.5 hover:border-fuchsia-400 hover:bg-fuchsia-50 disabled:opacity-50"
              >
                {example}
              </button>
            ))}
          </div>

          {menuFailed && (
            <p className="mt-3 text-sm text-red-600">Couldn&apos;t load the menu, so results can&apos;t be shown. Try reopening.</p>
          )}

          {error && (
            <p className="mt-3 rounded-[18px] border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-600 animate-in fade-in-0">
              {readErrorMessage(error.message)}
            </p>
          )}

          {/* The stream finished but nothing usable arrived (e.g. the provider failed
              mid-stream) - show a message instead of leaving the panel blank. */}
          {hasAsked && !isLoading && !error && !object?.intro && (
            <p className="mt-3 text-sm text-zinc-600">The assistant couldn&apos;t answer right now. Please try again.</p>
          )}

          {/* mode "clarify": the intro is a question, so style it like a chat bubble */}
          {object?.mode === 'clarify' && object.intro ? (
            <div className="mt-3 flex items-start gap-2 rounded-[18px] border border-fuchsia-200 bg-white px-3 py-2.5 animate-in fade-in-0 slide-in-from-left-2">
              <MessageCircleQuestion className="mt-0.5 h-5 w-5 shrink-0 text-fuchsia-500" />
              <p className="text-sm font-semibold text-zinc-800">{object.intro}</p>
            </div>
          ) : (
            object?.intro && (
              <p className="mt-3 text-sm font-semibold text-zinc-800 animate-in fade-in-0 slide-in-from-left-2">{object.intro}</p>
            )
          )}

          {/* Skeleton while waiting for the first result */}
          {isLoading && resultCount === 0 && object?.mode !== 'clarify' && (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[0, 1, 2].map(i => (
                <div key={i} className={`h-56 animate-pulse rounded-[24px] bg-white/80 ring-1 ring-rose-100 ${i === 2 ? 'hidden sm:block' : ''}`} />
              ))}
            </div>
          )}

          {/* mode "picks" - phones: horizontal swipe row. sm+: 3-column grid. */}
          {cards.length > 0 && (
            <div className="-mx-4 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
              {cards.map(({ item, kind, reason }, index) => (
                <PickCard key={item.id} item={item} kind={kind} reason={reason} index={index} />
              ))}
            </div>
          )}

          {/* mode "box" */}
          {boxSuggestion && (
            <BoxSuggestionCard
              key={askCount}
              box={boxSuggestion.boxProduct}
              slots={boxSuggestion.slots}
              isStreaming={isLoading}
              onAdd={handleAddBox}
              onCustomize={handleCustomizeBox}
            />
          )}
        </div>
      </div>
    </>
  )
}

/*
 * A compact version of MenuItem (same look, smaller): shorter image, smaller
 * text, and the AI's reason instead of the product description.
 * QuantitySelector is the same component the menu grid uses, so "add to cart"
 * behaves exactly the same everywhere.
 */
function PickCard({ item, kind, reason, index }: { item: IItem; kind: Kind; reason?: string; index: number }) {
  return (
    <article
      // Stagger: each card starts its entrance animation a bit after the previous one.
      // fill-mode-both keeps it invisible until its delay has passed.
      style={{ animationDelay: `${index * 90}ms` }}
      className="group flex w-[70%] shrink-0 snap-start flex-col rounded-[24px] border border-zinc-200 bg-white p-2.5
        shadow-[0_12px_28px_rgba(15,23,42,0.10)] transition duration-300 hover:-translate-y-1 hover:border-rose-300
        hover:shadow-[0_18px_36px_rgba(244,63,94,0.16)] animate-in fade-in-0 slide-in-from-bottom-4 fill-mode-both sm:w-auto"
    >
      <div className="relative h-28 overflow-hidden rounded-[20px] border border-zinc-100 bg-[radial-gradient(circle_at_center,rgba(251,113,133,0.14),transparent_58%),linear-gradient(180deg,#fff8f4_0%,#fff1ea_100%)]">
        <Image
          src={`/${item.image}`}
          alt={item.name}
          width={400}
          height={400}
          className={`h-full w-full object-top transition duration-500 group-hover:scale-110 ${
            kind === 'drink' ? 'object-cover' : 'object-contain'
          }`}
        />
      </div>

      <div className="mt-2 flex items-start justify-between gap-2 px-0.5">
        <h3 className="line-clamp-1 text-sm font-black tracking-tight text-zinc-950">{item.name}</h3>
        <span className="shrink-0 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-600">
          {item.price} $
        </span>
      </div>

      {/* The model's one-line reason (may still be streaming in) */}
      <p className="mt-1 line-clamp-2 min-h-[2.5rem] px-0.5 text-xs leading-5 text-zinc-600">{reason ?? ''}</p>

      <div className="mt-2">
        <QuantitySelector item={item} />
      </div>
    </article>
  )
}

/*
 * mode "box": shows the suggested box, its donuts grouped with "×n" counts,
 * and two actions. "Add box" needs every slot filled (same rule as BoxBuilder);
 * if the model filled fewer, "Customize" lets the customer finish it.
 */
function BoxSuggestionCard({
  box,
  slots,
  isStreaming,
  onAdd,
  onCustomize,
}: {
  box: IBoxItem
  slots: IItem[]
  isStreaming: boolean
  onAdd: () => void
  onCustomize: () => void
}) {
  const [added, setAdded] = useState(false)

  // Group identical donuts: [A, A, B] -> [{ item: A, count: 2 }, { item: B, count: 1 }]
  const groups: { item: IItem; count: number }[] = []
  for (const item of slots) {
    const group = groups.find(g => g.item.id === item.id)
    if (group) group.count += 1
    else groups.push({ item, count: 1 })
  }

  const isFull = slots.length === box.size

  return (
    <div className="mt-3 rounded-[24px] border border-zinc-200 bg-white p-3 shadow-[0_12px_28px_rgba(15,23,42,0.10)] animate-in fade-in-0 slide-in-from-bottom-4">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-500 text-white shadow-[0_12px_24px_rgba(244,63,94,0.28)]">
          <PackageOpen className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-black text-zinc-950">{box.name}</p>
          <p className="text-xs text-zinc-600">
            {slots.length}/{box.size} donuts chosen
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-600">
          {box.price} $
        </span>
      </div>

      {/* Donut thumbnails, each popping in one after another */}
      <div className="mt-3 flex flex-wrap gap-2">
        {groups.map(({ item, count }, index) => (
          <div
            key={item.id}
            style={{ animationDelay: `${index * 80}ms` }}
            className="flex items-center gap-2 rounded-2xl border border-zinc-100 bg-[linear-gradient(180deg,#fff8f4_0%,#fff1ea_100%)] py-1 pl-1 pr-3
              animate-in fade-in-0 zoom-in-90 fill-mode-both"
          >
            <Image src={`/${item.image}`} alt={item.name} width={80} height={80} className="h-10 w-10 object-contain" />
            <span className="text-xs font-semibold text-zinc-800">{item.name}</span>
            <span className="rounded-full bg-zinc-950 px-1.5 py-0.5 text-[10px] font-black text-white">×{count}</span>
          </div>
        ))}
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={isStreaming || !isFull || added}
          onClick={() => {
            onAdd()
            setAdded(true)
          }}
          className="flex-1 rounded-[18px] bg-zinc-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {added ? 'Added to cart ✓' : 'Add box to cart'}
        </button>
        <button
          type="button"
          disabled={isStreaming}
          onClick={onCustomize}
          className="rounded-[18px] border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-800 transition hover:border-rose-300 hover:text-rose-600 disabled:opacity-50"
        >
          Customize
        </button>
      </div>
    </div>
  )
}
