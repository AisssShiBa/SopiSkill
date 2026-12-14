import { useEffect, useRef, type ReactNode } from 'react'
import Icon from '../../handoff/Icon'

export function Brand({ marketing = false }: { marketing?: boolean }) {
  return <a href="/" className={marketing ? 'landing-brand' : 'side-nav-brand'}><span className={marketing ? 'landing-brand-mark' : 'brand-mark'}>S</span>SopiSkill</a>
}

export function Progress({ value, label }: { value: number; label: string }) {
  return <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}><div className="progress-fill" style={{ width: value + '%' }} /></div>
}

export function Dialog({ title, children, onClose, dock = false }: { title: string; children: ReactNode; onClose: () => void; dock?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return <dialog ref={dialog} className={dock ? 'preview-dialog preview-dock' : 'preview-dialog'} aria-labelledby="dialog-title" onCancel={onClose}>
    <header className="preview-row"><h2 id="dialog-title">{title}</h2><button className="btn-icon" type="button" aria-label="Đóng" onClick={onClose}><Icon name="close" /></button></header>
    {children}
  </dialog>
}

export function DemoNote({ children = 'Bản xem thử · Dữ liệu mẫu' }: { children?: ReactNode }) {
  return <p className="caption muted preview-note">{children}</p>
}
