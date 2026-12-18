import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, X } from 'lucide-react'
import { clamp } from './model'

export function Brand() {
  return (
    <svg className="brand-icon" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M3 9.2C3 7.8 3.8 6.7 5.2 6.3L27 1v6.8L3 14z" fill="#d1bcff" />
      <path d="M3 16.9 24.4 11.4v6.7L3 23.6z" fill="#b194ff" />
      <path d="M3 26.5 12.8 24v4.1c0 1-.6 1.7-1.6 2L3 32z" fill="#926cf5" />
    </svg>
  )
}
export function MotionMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M3 13.6c0-4.5 5.1-10.7 9-10.7 2.8 0 4.3 1.5 4.3 3.8C16.3 11 11 17 7.5 17 4.4 17 3 15.7 3 13.6Z"
        stroke="#c0a2ff"
        strokeWidth="1.9"
      />
      <path
        d="M10.4 3.1c3.5 0 6.5 2.7 6.5 6.5 0 4-3.6 7.2-7.4 7.2-3.3 0-6.5-3-6.5-6.6 0-4.3 3.2-7.1 7.4-7.1Z"
        stroke="#8a7afa"
        strokeWidth="1.2"
      />
      <ellipse
        cx="9.9"
        cy="10"
        rx="8.7"
        ry="2.7"
        transform="rotate(-22 9.9 10)"
        stroke="#d0b6ff"
        strokeWidth="1.45"
      />
    </svg>
  )
}

type IconProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  hint?: string
  side?: 'top' | 'right' | 'bottom'
}
export function IconButton({ label, hint, side = 'top', children, className = '', ...props }: IconProps) {
  return (
    <button
      aria-label={label}
      type="button"
      data-tip={hint || label}
      data-side={side}
      className={'icon-button ' + className}
      {...props}
    >
      {children}
    </button>
  )
}
export function MenuItem({
  children,
  icon,
  active,
  shortcut,
  danger,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: ReactNode
  active?: boolean
  shortcut?: string
  danger?: boolean
}) {
  return (
    <button
      type="button"
      {...props}
      className={
        'menu-item ' + (active ? 'is-active ' : '') + (danger ? 'is-danger ' : '') + (props.className || '')
      }
    >
      {icon}
      <span>{children}</span>
      {shortcut && <kbd>{shortcut}</kbd>}
      {active && <Check size={15} />}
    </button>
  )
}
export function Divider() {
  return <div className="divider" role="separator" />
}

export type Anchor = { x: number; y: number; bottom?: number; right?: number }
export const anchorOf = (e: { currentTarget: Element }): Anchor => {
  const rect = e.currentTarget.getBoundingClientRect()
  return { x: rect.left, y: rect.top, bottom: rect.bottom, right: rect.right }
}
export function Popup({
  anchor,
  children,
  dismiss,
  placement = 'below',
  className = '',
}: {
  anchor: Anchor
  children: ReactNode
  dismiss: () => void
  placement?: 'above' | 'below' | 'left' | 'right' | 'end'
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: anchor.x, top: anchor.y })
  const onDismiss = useRef(dismiss)
  onDismiss.current = dismiss
  useLayoutEffect(() => {
    const el = ref.current!
    const positionMenu = () => {
      const { width, height } = el.getBoundingClientRect()
      const alignEnd = placement === 'end' || placement === 'left'
      let x = alignEnd ? (anchor.right ?? anchor.x) - width : anchor.x
      let y = (anchor.bottom ?? anchor.y) + 8
      if (placement === 'right') {
        x = (anchor.right ?? anchor.x) + 12
        y = anchor.y
      }
      if (
        placement === 'above' ||
        placement === 'left' ||
        (y + height > innerHeight - 12 && anchor.y > height + 14)
      )
        y = anchor.y - height - 8
      setPosition({
        left: clamp(x, 10, Math.max(10, innerWidth - width - 10)),
        top: clamp(y, 10, Math.max(10, innerHeight - height - 10)),
      })
    }
    positionMenu()
    const observer = new ResizeObserver(positionMenu)
    observer.observe(el)
    const outside = (event: PointerEvent) => {
      if (!el.contains(event.target as Node)) onDismiss.current()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onDismiss.current()
      }
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('resize', positionMenu)
    return () => {
      observer.disconnect()
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', positionMenu)
    }
  }, [anchor, placement])
  return createPortal(
    <div
      ref={ref}
      className={'popup ' + className}
      style={position}
      onClick={e => e.stopPropagation()}
      onContextMenu={e => e.preventDefault()}
    >
      {children}
    </div>,
    document.body,
  )
}

export function Modal({
  title,
  children,
  close,
  className = '',
  locked = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  className?: string
  locked?: boolean
}) {
  const id = useId()
  const ref = useRef<HTMLDivElement>(null)
  const dismiss = useRef(close)
  dismiss.current = close
  useEffect(() => {
    const previous = document.activeElement
    const el = ref.current!
    if (!el.contains(document.activeElement)) el.focus()
    function key(e: KeyboardEvent) {
      if (document.querySelector('.popup')) return
      if (e.key === 'Escape' && !locked) {
        e.preventDefault()
        e.stopPropagation()
        dismiss.current()
      }
      if (e.key === 'Tab') {
        const focusables = Array.from(
          el.querySelectorAll<HTMLElement>(
            'button:not(:disabled), [href], input, select, textarea, [tabindex="0"]',
          ),
        ).filter(b => b.offsetWidth)
        const first = focusables[0],
          last = focusables.at(-1)
        if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) {
          e.preventDefault()
          last?.focus()
        }
        if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
    }
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [locked])
  return createPortal(
    <div
      className="shade"
      onPointerDown={e => {
        if (e.target === e.currentTarget && !locked) close()
      }}
    >
      <div
        ref={ref}
        className={'modal ' + className}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
      >
        <div className="modal-head">
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            title="Close"
            disabled={locked}
            onClick={close}
          >
            <X />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
