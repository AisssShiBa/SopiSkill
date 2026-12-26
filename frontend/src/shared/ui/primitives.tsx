import { useEffect, useRef, type ReactNode } from 'react'
import Icon from '../../handoff/Icon'

export function Brand({ marketing = false }: { marketing?: boolean }) {
  return <a href="/" className={marketing ? 'landing-brand' : 'side-nav-brand'}><span className={marketing ? 'landing-brand-mark' : 'brand-mark'}>S</span>SopiSkill</a>
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} className="back-link">
      <Icon name="arrowLeft" size={16} />
      <span>{label}</span>
    </a>
  )
}

export function Progress({ value, label, animated = false }: { value: number; label: string; animated?: boolean }) {
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div
      className={'progress' + (animated ? ' is-animated' : '')}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
    >
      <div className="progress-fill" style={{ width: clamped + '%' }} />
    </div>
  )
}

export function Dialog({ title, children, onClose, dock = false }: { title: string; children: ReactNode; onClose: () => void; dock?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={dock ? 'preview-dialog preview-dock' : 'preview-dialog'}
      aria-labelledby="dialog-title"
      onCancel={onClose}
    >
      <header className="preview-dialog-header preview-row">
        <h2 id="dialog-title">{title}</h2>
        <button className="btn-icon" type="button" aria-label="Đóng" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="preview-dialog-body">
        {children}
      </div>
    </dialog>
  )
}

export function DemoNote({ children = 'Bản xem thử · Dữ liệu mẫu' }: { children?: ReactNode }) {
  return <p className="caption muted preview-note">{children}</p>
}
