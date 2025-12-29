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
      toast.success('Utilisateur bloqué');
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
    },
    onError: (error, variables, context) => {
      // Restaurer les valeurs précédentes en cas d'erreur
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
      toast.error(error.response?.data?.error || 'Erreur lors du blocage');
      setConfirming(false);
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
      toast.success('Utilisateur débloqué');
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
    },
    onError: (error, variables, context) => {
      // Restaurer la valeur précédente en cas d'erreur
      if (context?.previousBlocks) {
        queryClient.setQueryData(['blocks'], context.previousBlocks);
      }
      onBlockChange?.(true);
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

