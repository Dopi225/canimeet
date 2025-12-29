import { createPortal } from 'react-dom'
import './ConfirmationModal.scss'

/**
 * Modal de confirmation élégant et réutilisable
 * Remplace window.confirm() avec un design moderne
 */
export default function ConfirmationModal({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirmer',
  message,
  confirmText = 'Confirmer',
  cancelText = 'Annuler',
  confirmVariant = 'primary', // 'primary' | 'danger' | 'warning'
  isLoading = false,
}) {
  if (!isOpen) return null

  const handleConfirm = () => {
    if (!isLoading && onConfirm) {
      onConfirm()
    }
  }

  const handleCancel = () => {
    if (!isLoading && onClose) {
      onClose()
    }
  }

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget && !isLoading) {
      onClose()
    }
  }

  return createPortal(
    <div className="confirmation-modal-overlay" onClick={handleOverlayClick}>
      <div className="confirmation-modal" onClick={(e) => e.stopPropagation()}>
        <div className="confirmation-modal-header">
          <h3>{title}</h3>
          {!isLoading && (
            <button
              className="confirmation-modal-close"
              onClick={handleCancel}
              aria-label="Fermer"
            >
              ✕
            </button>
          )}
        </div>
        
        <div className="confirmation-modal-content">
          <p>{message}</p>
        </div>

        <div className="confirmation-modal-actions">
          <button
            type="button"
            className={`btn btn-ghost ${isLoading ? 'disabled' : ''}`}
            onClick={handleCancel}
            disabled={isLoading}
          >
            {cancelText}
          </button>
          <button
            type="button"
            className={`btn btn-${confirmVariant} ${isLoading ? 'loading' : ''}`}
            onClick={handleConfirm}
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <span className="spinner"></span>
                <span>En cours...</span>
              </>
            ) : (
              confirmText
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

