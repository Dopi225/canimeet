import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { blockApi } from '@/services/api';
import toast from 'react-hot-toast';

export default function BlockButton({ userId, isBlocked, onBlockChange }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  const blockMutation = useMutation({
    mutationFn: () => blockApi.create({ blocked_user_id: userId }),
    onMutate: async () => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['blocks'] });
      await queryClient.cancelQueries({ queryKey: ['matches'] });
      await queryClient.cancelQueries({ queryKey: ['conversations'] });
      
      // Snapshot des valeurs précédentes
      const previousBlocks = queryClient.getQueryData(['blocks']);
      const previousMatches = queryClient.getQueryData(['matches']);
      const previousConversations = queryClient.getQueryData(['conversations']);
      
      // Mise à jour optimiste : ajouter le blocage
      queryClient.setQueryData(['blocks'], (oldData) => {
        if (!oldData?.data) return oldData;
        const newBlock = {
          id: Date.now(), // ID temporaire
          blocker_user_id: queryClient.getQueryData(['user-profile'])?.data?.id || null,
          blocked_user_id: userId,
          created_at: new Date().toISOString()
        };
        return {
          ...oldData,
          data: [...(oldData.data || []), newBlock]
        };
      });
      
      // Mise à jour optimiste : supprimer les matches et conversations
      queryClient.setQueryData(['matches'], (oldData) => {
        if (!oldData?.data) return oldData;
        return {
          ...oldData,
          data: oldData.data.filter(m => 
            m.user1_id !== userId && m.user2_id !== userId
          )
        };
      });
      
      queryClient.setQueryData(['conversations'], (oldData) => {
        if (!oldData?.data) return oldData;
        return {
          ...oldData,
          data: oldData.data.filter(c => 
            c.other_user_id !== userId
          )
        };
      });
      
      onBlockChange?.(true);
      
      return { previousBlocks, previousMatches, previousConversations };
    },
    onSuccess: () => {
      // 🔥 FEEDBACK INSTANTANÉ : Toast avec animation de succès
      toast.success('Utilisateur bloqué', {
        duration: 3000,
        icon: '🚫',
        className: 'success-feedback',
      });
      // 🔥 FIX CRITIQUE : Invalider et refetch immédiat pour toutes les vues
      queryClient.invalidateQueries({ queryKey: ['blocks'] });
      queryClient.invalidateQueries({ queryKey: ['pets'] });
      queryClient.invalidateQueries({ queryKey: ['matches'] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] });
      queryClient.invalidateQueries({ queryKey: ['messages'], exact: false });
      // Refetch immédiat pour toutes les variantes
      queryClient.refetchQueries({ queryKey: ['blocks'], exact: false });
      queryClient.refetchQueries({ queryKey: ['matches'], exact: false });
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false });
      queryClient.refetchQueries({ queryKey: ['potential-matches'], exact: false });
      setConfirming(false);
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback
      if ('vibrate' in navigator) {
        navigator.vibrate([50, 30, 50]);
      }
    },
    onError: (error, variables, context) => {
      // 🔥 FEEDBACK INSTANTANÉ : Rollback visuel immédiat
      if (context?.previousBlocks) {
        queryClient.setQueryData(['blocks'], context.previousBlocks);
      }
      if (context?.previousMatches) {
        queryClient.setQueryData(['matches'], context.previousMatches);
      }
      if (context?.previousConversations) {
        queryClient.setQueryData(['conversations'], context.previousConversations);
      }
      onBlockChange?.(false);
      
      // 🔥 FEEDBACK INSTANTANÉ : Toast d'erreur avec animation
      toast.error(error.response?.data?.error || 'Erreur lors du blocage', {
        duration: 4000,
        icon: '❌',
        className: 'error-feedback',
      });
      setConfirming(false);
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback d'erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100]);
      }
    },
  });

  const unblockMutation = useMutation({
    mutationFn: () => blockApi.delete(userId),
    onMutate: async () => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['blocks'] });
      
      // Snapshot de la valeur précédente
      const previousBlocks = queryClient.getQueryData(['blocks']);
      
      // Mise à jour optimiste : supprimer le blocage
      queryClient.setQueryData(['blocks'], (oldData) => {
        if (!oldData?.data) return oldData;
        return {
          ...oldData,
          data: oldData.data.filter(b => b.blocked_user_id !== userId)
        };
      });
      
      onBlockChange?.(false);
      
      return { previousBlocks };
    },
    onSuccess: () => {
      // 🔥 FEEDBACK INSTANTANÉ : Toast avec animation de succès
      toast.success('Utilisateur débloqué', {
        duration: 3000,
        icon: '🔓',
        className: 'success-feedback',
      });
      // 🔥 FIX CRITIQUE : Invalider et refetch immédiat pour toutes les vues
      queryClient.invalidateQueries({ queryKey: ['blocks'] });
      queryClient.invalidateQueries({ queryKey: ['pets'] });
      queryClient.invalidateQueries({ queryKey: ['matches'] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] });
      queryClient.invalidateQueries({ queryKey: ['messages'], exact: false });
      // Refetch immédiat pour toutes les variantes
      queryClient.refetchQueries({ queryKey: ['blocks'], exact: false });
      queryClient.refetchQueries({ queryKey: ['matches'], exact: false });
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false });
      queryClient.refetchQueries({ queryKey: ['potential-matches'], exact: false });
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback
      if ('vibrate' in navigator) {
        navigator.vibrate([50, 30, 50]);
      }
    },
    onError: (error, variables, context) => {
      // 🔥 FEEDBACK INSTANTANÉ : Rollback visuel immédiat
      if (context?.previousBlocks) {
        queryClient.setQueryData(['blocks'], context.previousBlocks);
      }
      onBlockChange?.(true);
      
      // 🔥 FEEDBACK INSTANTANÉ : Toast d'erreur avec animation
      toast.error(error.response?.data?.error || 'Erreur lors du déblocage', {
        duration: 4000,
        icon: '❌',
        className: 'error-feedback',
      });
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback d'erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100]);
      }
    },
  });

  const handleClick = () => {
    if (isBlocked) {
      unblockMutation.mutate();
    } else {
      if (!confirming) {
        // 🔥 FEEDBACK INSTANTANÉ : Confirmation visuelle immédiate
        setConfirming(true);
        setTimeout(() => setConfirming(false), 3000);
      } else {
        blockMutation.mutate();
      }
    }
  };

  const isPending = blockMutation.isPending || unblockMutation.isPending;

  return (
    <button
      onClick={handleClick}
      className={`btn ${isBlocked ? 'btn-secondary' : 'btn-danger'} ${isPending ? 'processing' : ''} ${confirming ? 'confirming' : ''}`}
      disabled={isPending}
      aria-busy={isPending}
      aria-label={isBlocked ? 'Débloquer cet utilisateur' : confirming ? 'Confirmer le blocage' : 'Bloquer cet utilisateur'}
    >
      {isPending ? (
        <>
          <span className="spinner-instant"></span>
          <span>En cours...</span>
        </>
      ) : confirming ? (
        <>
          <span>⚠️</span>
          <span>Confirmer le blocage</span>
        </>
      ) : isBlocked ? (
        <>
          <span>🔓</span>
          <span>Débloquer</span>
        </>
      ) : (
        <>
          <span>🚫</span>
          <span>Bloquer</span>
        </>
      )}
    </button>
  );
}

