import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { reportApi } from '@/services/api';
import toast from 'react-hot-toast';
import './ReportModal.scss';

/**
 * Modale générique de signalement.
 *
 * Peut cibler :
 * - un utilisateur (reportedUserId)
 * - un animal (reportedPetId)
 * - un message (reportedMessageId)
 * - une activité (reportedActivityId)
 * - un média (reportedMediaUrl)
 */
export default function ReportModal({
  isOpen,
  onClose,
  reportedUserId,
  reportedPetId,
  reportedMessageId,
  reportedActivityId,
  reportedMediaUrl,
  onReportSuccess,
}) {
  const [type, setType] = useState('spam');
  const [description, setDescription] = useState('');
  const queryClient = useQueryClient();

  const reportMutation = useMutation({
    mutationFn: (data) => reportApi.create(data),
    onSuccess: (response) => {
      toast.success('Signalement envoyé avec succès');
      const reportData = {
        type: type,
        description: description.trim()
      };
      setDescription('');
      setType('spam');
      onClose();
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement TOUTES les queries concernées
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['messages'], exact: false })
      
      queryClient.refetchQueries({ queryKey: ['conversations'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['matches'] }).catch(() => {})
      queryClient.invalidateQueries({ queryKey: ['matches'] });
      queryClient.invalidateQueries({ queryKey: ['blocks'] });
      queryClient.refetchQueries({ queryKey: ['conversations'] });
      // Appeler le callback si fourni avec les données du signalement
      if (onReportSuccess) {
        onReportSuccess(reportData);
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors du signalement');
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!description.trim()) {
      toast.error('Veuillez fournir une description');
      return;
    }

    reportMutation.mutate({
      type,
      description: description.trim(),
      reported_user_id: reportedUserId || null,
      reported_pet_id: reportedPetId || null,
      reported_message_id: reportedMessageId || null,
      reported_activity_id: reportedActivityId || null,
      reported_media_url: reportedMediaUrl || null,
    });
  };

  if (!isOpen) return null;

  // 🔥 FIX : Utiliser un portail pour rendre le modal directement dans le body
  // Cela garantit qu'il soit au-dessus de tous les autres éléments
  const modalContent = (
    <div className="modal" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <button 
          className="modal-close" 
          onClick={onClose} 
          aria-label="Fermer"
          type="button"
        >
          ×
        </button>
        <h2>Signaler</h2>
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Type de signalement</label>
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="spam">Spam</option>
              <option value="abuse">Abus</option>
              <option value="fraud">Fraude</option>
              <option value="harassment">Harcèlement</option>
              <option value="dangerous_behavior">Comportement dangereux</option>
              <option value="fake_profile">Faux profil</option>
              <option value="dangerous_animal">Animal dangereux</option>
              <option value="other">Autre</option>
            </select>
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Décrivez le problème..."
              rows={5}
              maxLength={2000}
            />
            <small>{description.length}/2000 caractères</small>
          </div>
          <div className="modal-actions">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Annuler
            </button>
            <button type="submit" className="btn btn-primary" disabled={reportMutation.isPending}>
              {reportMutation.isPending ? 'Envoi...' : 'Envoyer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  // Rendre le modal dans le body via un portail
  return createPortal(modalContent, document.body);
}

