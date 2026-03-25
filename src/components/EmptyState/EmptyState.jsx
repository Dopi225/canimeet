import './EmptyState.scss'

/**
 * État vide réutilisable — tokens charte INWOOF uniquement (pas de styles inline).
 */
export default function EmptyState({
  visual,
  title,
  description,
  tip,
  children,
  className = '',
}) {
  return (
    <div className={`empty-state-panel ${className}`.trim()}>
      {visual && <div className="empty-state-panel__visual" aria-hidden="true">{visual}</div>}
      {title && <h2 className="empty-state-panel__title">{title}</h2>}
      {description && <p className="empty-state-panel__desc">{description}</p>}
      {tip && (
        <div className={`empty-state-panel__tip empty-state-panel__tip--${tip.variant || 'accent'}`}>
          {tip.title && <p className="empty-state-panel__tip-title">{tip.title}</p>}
          {tip.body && <p className="empty-state-panel__tip-body">{tip.body}</p>}
        </div>
      )}
      {children && <div className="empty-state-panel__actions">{children}</div>}
    </div>
  )
}
