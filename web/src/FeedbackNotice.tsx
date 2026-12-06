import type { ReactNode } from 'react'

type Props = {
  tone: 'success' | 'warning' | 'error'
  title: string
  children: ReactNode
  onRetry?(): void
}

export function FeedbackNotice({ tone, title, children, onRetry }: Props) {
  return <div className={'feedback feedback--' + tone} role={tone === 'success' ? 'status' : 'alert'}>
    <span className="feedback-mark" aria-hidden="true">{tone === 'success' ? '✓' : '!'}</span>
    <div className="feedback-copy">
      <strong>{title}</strong>
      <span>{children}</span>
    </div>
    {onRetry && <button type="button" onClick={onRetry}>Retry</button>}
  </div>
}
