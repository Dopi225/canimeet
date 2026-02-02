import api from '@/lib/axios';
import { eventHelpers } from '@/lib/eventDispatcher';
import logger from '@/lib/logger';

// Auth
export const authApi = {
  register: async (data) => {
    const response = await api.post('/auth/register', data);
    return response.data;
  },
  login: async (data) => {
    const response = await api.post('/auth/login', data);
    return response.data;
  },
  me: async () => {
    const response = await api.get('/auth/me');
    return response.data;
  },
  forgotPassword: async (email) => {
    const response = await api.post('/auth/forgot-password', { email });
    return response.data;
  },
  resetPassword: async (data) => {
    const response = await api.post('/auth/reset-password', data);
    return response.data;
  },
  verifyEmail: async (params) => {
    const response = await api.get('/auth/verify-email', { params });
    return response.data;
  },
  changePassword: async (data) => {
    const response = await api.post('/auth/change-password', data);
    return response.data;
  },
};

// Users
export const userApi = {
  getProfile: async (id) => {
    const url = id ? `/users/${id}` : '/users/profile';
    const response = await api.get(url);
    return response.data;
  },
  updateProfile: async (data) => {
    const response = await api.put('/users/profile', data);
    return response.data;
  },
  patchProfile: async (data) => {
    const response = await api.patch('/users/profile', data);
    return response.data;
  },
  updateProfilePicture: async (file) => {
    const formData = new FormData();
    formData.append('profile_picture', file);
    const response = await api.post('/users/profile-picture', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },
  getSettings: async () => {
    const response = await api.get('/users/settings');
    return response.data;
  },
  updateSettings: async (data) => {
    const response = await api.put('/users/settings', data);
    return response.data;
  },
  getStats: async () => {
    const response = await api.get('/users/stats');
    return response.data;
  },
  getRgpdConsents: async () => {
    const response = await api.get('/users/rgpd-consents');
    return response.data;
  },
  updateRgpdConsents: async (data) => {
    const response = await api.put('/users/rgpd-consents', data);
    return response.data;
  },
  exportData: async () => {
    const response = await api.get('/users/me/export', { responseType: 'blob' });
    return response.data;
  },
  deleteAccount: async (data) => {
    const response = await api.delete('/users/me', { data });
    return response.data;
  },
};

// Pets
export const petApi = {
  getAll: async (params) => {
    const response = await api.get('/pets', { params });
    return response.data;
  },
  getOne: async (id) => {
    const response = await api.get(`/pets/${id}`);
    return response.data;
  },
  create: async (data) => {
    const response = await api.post('/pets', data);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success && response?.data?.pet) {
      eventHelpers.petChanged(response.data.pet.id, 'created');
    }
    
    return response.data;
  },
  update: async (id, data) => {
    const response = await api.put(`/pets/${id}`, data);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success) {
      eventHelpers.petChanged(id, 'updated');
    }
    
    return response.data;
  },
  patch: async (id, data) => {
    const response = await api.patch(`/pets/${id}`, data);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success) {
      eventHelpers.petChanged(id, 'updated');
    }
    
    return response.data;
  },
  delete: async (id) => {
    const response = await api.delete(`/pets/${id}`);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success) {
      eventHelpers.petChanged(id, 'deleted');
    }
    
    return response.data;
  },
  uploadImage: async (id, file, isPrimary = false) => {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('is_primary', String(isPrimary));
    const response = await api.post(`/pets/${id}/images`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },
  deleteImage: async (id, imageId) => {
    const response = await api.delete(`/pets/${id}/images/${imageId}`);
    return response.data;
  },
  updatePreferences: async (id, data) => {
    const response = await api.put(`/pets/${id}/preferences`, data);
    return response.data;
  },
  updateHeatPeriod: async (id, data) => {
    const response = await api.put(`/pets/${id}/heat-period`, data);
    return response.data;
  },
};

// Matches
export const matchApi = {
  getPotentialMatches: async (params) => {
    const response = await api.get('/matches/potential', { params });
    return response.data;
  },
  getMatches: async (params) => {
    const response = await api.get('/matches', { params });
    return response.data;
  },
  getOne: async (id) => {
    const response = await api.get(`/matches/${id}`);
    return response.data;
  },
};

// Likes
export const likeApi = {
  like: async (data) => {
    const response = await api.post('/likes', data);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success) {
      eventHelpers.likeAction(data.from_pet_id, data.to_pet_id, 'like');
      
      // Si c'est un match, dispatcher aussi l'événement match
      if (response?.data?.is_match && response?.data?.match_id) {
        eventHelpers.matchCreated(
          response.data.match_id,
          data.from_pet_id,
          data.to_pet_id
        );
      }
    }
    
    return response.data;
  },
  getLikes: async (params) => {
    const response = await api.get('/likes', { params });
    return response.data;
  },
  getSentLikes: async (params) => {
    const response = await api.get('/likes/sent', { params });
    return response.data;
  },
  getReceivedLikes: async (params) => {
    const response = await api.get('/likes', { params });
    return response.data;
  },
};

// Chat
export const chatApi = {
  getConversations: async () => {
    const response = await api.get('/conversations');
    return response.data;
  },
  getMessages: async (id, params = {}) => {
    const response = await api.get(`/conversations/${id}/messages`, { params });
    return response.data;
  },
  sendMessage: async (id, data, type = 'match') => {
    const formData = new FormData();
    if (data.message_text) formData.append('message_text', data.message_text);
    if (data.image) formData.append('image', data.image);
    const response = await api.post(`/conversations/${id}/messages?type=${type}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success && response?.data?.message) {
      eventHelpers.newMessage(
        id,
        response.data.message.id,
        response.data.message.sender_id
      );
    }
    
    return response.data;
  },
  deleteConversation: async (id) => {
    const response = await api.delete(`/conversations/${id}`);
    return response.data;
  },
};

// Location
export const locationApi = {
  updateLocation: async (data) => {
    const response = await api.post('/location', data);
    return response.data;
  },
  getLocation: async () => {
    const response = await api.get('/location');
    return response.data;
  },
};

// Tracking (mode PHASE_1)
export const trackingApi = {
  track: async (event) => {
    const response = await api.post('/tracking', { event })
    return response.data
  },
}

// Activities
export const activityApi = {
  getAll: async (params) => {
    const response = await api.get('/activities', { params });
    return response.data;
  },
  getOne: async (id) => {
    const response = await api.get(`/activities/${id}`);
    return response.data;
  },
  create: async (data) => {
    const response = await api.post('/activities', data);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success && response?.data?.activity) {
      eventHelpers.activityChanged(response.data.activity.id, 'created');
    }
    
    return response.data;
  },
  update: async (id, data) => {
    const response = await api.put(`/activities/${id}`, data);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success) {
      eventHelpers.activityChanged(id, 'updated');
    }
    
    return response.data;
  },
  delete: async (id) => {
    const response = await api.delete(`/activities/${id}`);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success) {
      eventHelpers.activityChanged(id, 'deleted');
    }
    
    return response.data;
  },
  join: async (id, data) => {
    const response = await api.post(`/activities/${id}/join`, data);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success) {
      eventHelpers.activityChanged(id, 'joined');
    }
    
    return response.data;
  },
  leave: async (id, data) => {
    const response = await api.post(`/activities/${id}/leave`, data);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success) {
      eventHelpers.activityChanged(id, 'left');
    }
    
    return response.data;
  },
  cancel: async (id) => {
    const response = await api.post(`/activities/${id}/cancel`);
    
    // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
    if (response?.data?.success) {
      eventHelpers.activityChanged(id, 'cancelled');
    }
    
    return response.data;
  },
};

// Notifications
export const notificationApi = {
  getAll: async (params) => {
    const response = await api.get('/notifications', { params });
    return response.data;
  },
  getUnreadCount: async (params) => {
    const response = await api.get('/notifications/unread-count', { params }); 
    return response.data;
  },
  markAsRead: async (id) => {
    const response = await api.put(`/notifications/${id}/read`);
    return response.data;
  },
  markAllAsRead: async () => {
    const response = await api.put('/notifications/read-all');
    return response.data;
  },
  delete: async (id) => {
    const response = await api.delete(`/notifications/${id}`);
    return response.data;
  },
};

// Feedback
export const feedbackApi = {
  create: async (data) => {
    const response = await api.post('/feedback', data);
    return response.data;
  },
  getAll: async (params) => {
    const response = await api.get('/feedback', { params });
    return response.data;
  },
  update: async (id, data) => {
    const response = await api.put(`/feedback/${id}`, data);
    return response.data;
  },
};

// Reports
export const reportApi = {
  create: async (data) => {
    const response = await api.post('/reports', data);
    return response.data;
  },
};

// Blocks
export const blockApi = {
  create: async (data) => {
    const response = await api.post('/blocks', data);
    return response.data;
  },
  getAll: async () => {
    const response = await api.get('/blocks');
    return response.data;
  },
  delete: async (blockedUserId) => {
    const response = await api.delete(`/blocks/${blockedUserId}`);
    return response.data;
  },
};

// Admin
// Subscription
export const subscriptionApi = {
  getCurrent: async () => {
    const response = await api.get('/subscription');
    return response.data;
  },
  getLimits: async () => {
    const response = await api.get('/subscription/limits');
    return response.data;
  },
  createCheckoutSession: async (planType, billingCycle = 'monthly') => {
    const response = await api.post('/subscription/checkout', {
      plan_type: planType,
      billing_cycle: billingCycle,
    });
    return response.data;
  },
  cancel: async () => {
    const response = await api.post('/subscription/cancel');
    return response.data;
  },
  getInvoices: async () => {
    const response = await api.get('/subscription/invoices');
    return response.data;
  },
  checkAction: async (action, context = {}) => {
    const response = await api.post('/subscription/check-action', {
      action,
      context,
    });
    return response.data;
  },
};

export const adminApi = {
  getReports: async (params) => {
    const response = await api.get('/admin/reports', { params });
    return response.data;
  },
  getReport: async (id) => {
    const response = await api.get(`/admin/reports/${id}`);
    return response.data;
  },
  actionReport: async (id, action) => {
    const response = await api.post(`/admin/reports/${id}/action`, { action });
    return response.data;
  },
  // Matching admin
  getMatchingStats: async () => {
    const response = await api.get('/admin/matching/stats');
    return response.data;
  },
  resetAllLikes: async () => {
    const response = await api.delete('/admin/matching/reset-all-likes');
    return response.data;
  },
  getAuditLogs: async (params) => {
    const response = await api.get('/admin/audit-logs', { params });
    return response.data;
  },
  updateUserStatus: async (id, data) => {
    const response = await api.put(`/admin/users/${id}/status`, data);
    return response.data;
  },
  updatePetStatus: async (id, data) => {
    const response = await api.put(`/admin/pets/${id}/status`, data);
    return response.data;
  },
  // Analytics admin
  getAnalytics: async (params) => {
    const response = await api.get('/admin/analytics', { params });
    return response.data;
  },
  getLogs: async (params) => {
    const response = await api.get('/admin/logs', { params });
    return response.data;
  },
  // Monitoring paiements / abonnements
  getPaymentConversions: async (params) => {
    const response = await api.get('/admin/monitoring/conversions', { params });
    return response.data;
  },
  getPaymentCancellations: async (params) => {
    const response = await api.get('/admin/monitoring/cancellations', { params });
    return response.data;
  },
  getPaymentErrors: async (params) => {
    const response = await api.get('/admin/monitoring/payment-errors', { params });
    return response.data;
  },
  getPaymentErrorStats: async (params) => {
    const response = await api.get('/admin/monitoring/payment-error-stats', { params });
    return response.data;
  },
};

// Walk Status (Phase 1 - Rétention)
export const walkStatusApi = {
  getMyStatus: async (petId) => {
    try {
      if (!petId) {
        throw new Error('Pet ID is required');
      }
      const response = await api.get('/walk-status/my', { params: { pet_id: petId } });
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[walkStatusApi.getMyStatus] Erreur:', error);
      throw error;
    }
  },
  // 🔥 NOUVEAU : Récupère toutes les balades actives de l'utilisateur (tous ses chiens)
  getAllMyWalks: async () => {
    try {
      const response = await api.get('/walk-status/my/all');
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[walkStatusApi.getAllMyWalks] Erreur:', error);
      return { data: [] };
    }
  },
  updateStatus: async (data) => {
    try {
      if (!data || !data.pet_id || !data.status) {
        throw new Error('Pet ID and status are required');
      }
      const response = await api.post('/walk-status/update', data);
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success) {
        eventHelpers.walkStatusChanged(data.pet_id, data.status, {
          latitude: data.latitude,
          longitude: data.longitude,
          planned_walk_time: data.planned_walk_time
        });
      }
      
      return response.data;
    } catch (error) {
      logger.error('[walkStatusApi.updateStatus] Erreur:', error);
      throw error;
    }
  },
  getNearby: async (params = {}) => {
    try {
      const response = await api.get('/walk-status/nearby', { params });
      return response.data;
    } catch (error) {
      logger.error('[walkStatusApi.getNearby] Erreur:', error);
      // Retourner un array vide plutôt que de faire échouer
      return { data: [] };
    }
  },
  getAll: async (params = {}) => {
    try {
      const response = await api.get('/walk-status/all', { params });
      return response.data;
    } catch (error) {
      logger.error('[walkStatusApi.getAll] Erreur:', error);
      return { data: [] };
    }
  },
  endWalk: async (petId) => {
    try {
      if (!petId) {
        throw new Error('Pet ID is required');
      }
      const response = await api.post('/walk-status/end', { pet_id: petId });
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success) {
        eventHelpers.walkStatusChanged(petId, 'offline', {
          action: 'ended'
        });
      }
      
      return response.data;
    } catch (error) {
      logger.error('[walkStatusApi.endWalk] Erreur:', error);
      throw error;
    }
  },
  // NOUVEAU : Endpoint optimisé pour la carte vivante
  getMapData: async (params = {}) => {
    try {
      const response = await api.get('/walk-status/map-data', { params });
      return response.data;
    } catch (error) {
      logger.error('[walkStatusApi.getMapData] Erreur:', error);
      return { data: [] };
    }
  },
};

// Walk Social (Fonctionnalités sociales autour des balades)
export const walkSocialApi = {
  trackView: async (data) => {
    try {
      const response = await api.post('/walk-social/track-view', data);
      return response.data;
    } catch (error) {
      logger.error('[walkSocialApi.trackView] Erreur:', error);
      return { tracked: false };
    }
  },
  getViewCount: async (petId) => {
    try {
      const response = await api.get('/walk-social/view-count', { params: { pet_id: petId } });
      return response.data;
    } catch (error) {
      logger.error('[walkSocialApi.getViewCount] Erreur:', error);
      return { data: { today: 0, this_week: 0, total: 0 } };
    }
  },
  getViewNotifications: async (petId) => {
    try {
      const response = await api.get('/walk-social/view-notifications', { params: { pet_id: petId } });
      return response.data;
    } catch (error) {
      logger.error('[walkSocialApi.getViewNotifications] Erreur:', error);
      return { data: [] };
    }
  },
  getStreak: async (petId) => {
    try {
      const response = await api.get('/walk-social/streak', { params: { pet_id: petId } });
      return response.data;
    } catch (error) {
      logger.error('[walkSocialApi.getStreak] Erreur:', error);
      return { data: { current_streak: 0, longest_streak: 0, total_walks: 0 } };
    }
  },
  updateStreak: async (petId) => {
    try {
      const response = await api.post('/walk-social/update-streak', { pet_id: petId });
      return response.data;
    } catch (error) {
      logger.error('[walkSocialApi.updateStreak] Erreur:', error);
      return { success: false };
    }
  },
  getBadges: async (petId) => {
    try {
      const response = await api.get('/walk-social/badges', { params: { pet_id: petId } });
      return response.data;
    } catch (error) {
      logger.error('[walkSocialApi.getBadges] Erreur:', error);
      return { data: [] };
    }
  },
  getSocialStats: async () => {
    try {
      // 🔥 FIX PROD : Augmenter le timeout pour cette requête (peut être lente)
      const response = await api.get('/walk-social/stats', {
        timeout: 20000 // 20 secondes au lieu de 10
      });
      return response.data;
    } catch (error) {
      logger.error('[walkSocialApi.getSocialStats] Erreur:', error);
      // Retourner des valeurs par défaut pour éviter les crashes
      return { data: { today_walks: 0, this_week_walks: 0, active_now: 0, city: null } };
    }
  },
  isZoneActive: async () => {
    try {
      const response = await api.get('/walk-social/zone-active');
      return response.data;
    } catch (error) {
      logger.error('[walkSocialApi.isZoneActive] Erreur:', error);
      return { data: { is_active: false, count: 0 } };
    }
  },
  getSocialHistory: async (petId) => {
    try {
      const response = await api.get('/walk-social/social-history', { params: { pet_id: petId } });
      return response.data;
    } catch (error) {
      logger.error('[walkSocialApi.getSocialHistory] Erreur:', error);
      return { data: { this_week: 0 } };
    }
  },
};

// Walk History (Phase 2/3 - Historique)
export const walkHistoryApi = {
  getHistory: async (params = {}) => {
    try {
      const response = await api.get('/walk-history', { params });
      // Valider la structure de la réponse
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur')
      }
      return response.data;
    } catch (error) {
      // Logger l'erreur pour le débogage
      logger.error('[walkHistoryApi.getHistory] Erreur:', error);
      throw error; // Re-lancer pour que React Query puisse gérer
    }
  },
  getWeeklyStats: async (params = {}) => {
    try {
      const response = await api.get('/walk-history/weekly-stats', { params });
      return response.data;
    } catch (error) {
      logger.error('[walkHistoryApi.getWeeklyStats] Erreur:', error);
      throw error;
    }
  },
  submitFeedback: async (walkHistoryId, data) => {
    try {
      if (!walkHistoryId) {
        throw new Error('Walk history ID is required');
      }
      const response = await api.post(`/walk-history/${walkHistoryId}/feedback`, data);
      return response.data;
    } catch (error) {
      logger.error('[walkHistoryApi.submitFeedback] Erreur:', error);
      throw error;
    }
  },
};

