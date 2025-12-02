import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { blockApi } from '@/services/api';
import toast from 'react-hot-toast';

export default function BlockButton({ userId, isBlocked, onBlockChange }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  const blockMutation = useMutation({
    mutationFn: () => blockApi.create({ blocked_user_id: userId }),
    onSuccess: () => {
      toast.success('Utilisateur bloqué');
      queryClient.invalidateQueries({ queryKey: ['blocks'] });
      queryClient.invalidateQueries({ queryKey: ['pets'] });
      queryClient.invalidateQueries({ queryKey: ['matches'] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      onBlockChange?.(true);
      setConfirming(false);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors du blocage');
      setConfirming(false);
    },
  });

  const unblockMutation = useMutation({
    mutationFn: () => blockApi.delete(userId),
    onSuccess: () => {
      toast.success('Utilisateur débloqué');
      queryClient.invalidateQueries({ queryKey: ['blocks'] });
      queryClient.invalidateQueries({ queryKey: ['pets'] });
      queryClient.invalidateQueries({ queryKey: ['matches'] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      onBlockChange?.(false);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors du déblocage');
    },
  });

  const handleClick = () => {
    if (isBlocked) {
      unblockMutation.mutate();
    } else {
      if (!confirming) {
        setConfirming(true);
        setTimeout(() => setConfirming(false), 3000);
      } else {
        blockMutation.mutate();
      }
    }
  };

  return (
    <button
      onClick={handleClick}
      className={`btn ${isBlocked ? 'btn-secondary' : 'btn-danger'}`}
      disabled={blockMutation.isPending || unblockMutation.isPending}
    >
      {blockMutation.isPending || unblockMutation.isPending
        ? 'Chargement...'
        : confirming
        ? 'Confirmer le blocage'
        : isBlocked
        ? 'Débloquer'
        : 'Bloquer'}
    </button>
  );
}

