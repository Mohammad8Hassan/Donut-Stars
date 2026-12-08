'use client'

import React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ArrowRight, ShoppingBag } from 'lucide-react'
import { selectCartCount, selectCartTotal } from '../store/cartSlice'
import { useAppSelector } from '../store/hooks'

// Exported so MenuAssistant can tell when this bar is on screen (to avoid overlapping it).
export const hideBarPaths = ['/checkout', '/login', '/register', '/payment', ]

export default function CartBar() {
  const cart = useAppSelector(state => state.cart.items)
  const total = useAppSelector(selectCartTotal)
  const totalNum = useAppSelector(selectCartCount)
  const pathname = usePathname()
  const formattedTotal = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(total)

  if (hideBarPaths.includes(pathname) || pathname.startsWith('/admin')) return null
  if (cart.length === 0) return null

  return (
    <div
      className="fixed inset-x-3 bottom-3 z-50 sm:left-auto sm:right-6 sm:bottom-4 sm:w-[min(340px,calc(100vw-3rem))]
        rounded-[20px] border border-rose-200/70 bg-gradient-to-br from-white via-rose-50 to-amber-50
        p-1.5 shadow-[0_12px_28px_rgba(15,23,42,0.14)] backdrop-blur"
    >
      <div className="flex items-center gap-2.5 rounded-[15px] bg-white/80 p-1.5 shadow-sm ring-1 ring-white/70">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white shadow-[0_8px_16px_rgba(244,63,94,0.25)]">
          <ShoppingBag className="h-5 w-5" strokeWidth={2.1} />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-base font-black leading-tight text-zinc-900">
            {formattedTotal}
          </p>
          <p className="truncate text-xs leading-4 text-zinc-600">
            {totalNum} item{totalNum === 1 ? '' : 's'} in your cart
          </p>
        </div>

        <Link href="/checkout">
          <button
            className="group inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 text-sm font-semibold
              text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-rose-500
              focus:outline-none focus:ring-2 focus:ring-rose-300 focus:ring-offset-2"
          >
            Checkout
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
          </button>
        </Link>
      </div>
    </div>
  )
}
