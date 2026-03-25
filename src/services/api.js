import api from '@/lib/axios';
import { eventHelpers } from '@/lib/eventDispatcher';
import logger from '@/lib/logger';

// Auth
export const authApi = {
  register: async (data) => {
    try {
      const response = await api.post('/auth/register', data);
      return response.data;
    } catch (error) {
      logger.error('[authApi.register] Erreur:', error);
      throw error;
    }
  },
  login: async (data) => {
    try {
      const response = await api.post('/auth/login', data, { timeout: 60000 });
      return response.data;
    } catch (error) {
      logger.error('[authApi.login] Erreur:', error);
      throw error;
    }
  },
  me: async () => {
    try {
      const response = await api.get('/auth/me');
      return response.data;
    } catch (error) {
      logger.error('[authApi.me] Erreur:', error);
      throw error;
    }
  },
  forgotPassword: async (email) => {
    try {
      const response = await api.post('/auth/forgot-password', { email });
      return response.data;
    } catch (error) {
      logger.error('[authApi.forgotPassword] Erreur:', error);
      throw error;
    }
  },
  resetPassword: async (data) => {
    try {
      const response = await api.post('/auth/reset-password', data);
      return response.data;
    } catch (error) {
      logger.error('[authApi.resetPassword] Erreur:', error);
      throw error;
    }
  },
  verifyEmail: async (params) => {
    try {
      const response = await api.get('/auth/verify-email', { params });
      return response.data;
    } catch (error) {
      logger.error('[authApi.verifyEmail] Erreur:', error);
      throw error;
    }
  },
  /** Envoie l'email de vérification sur demande (depuis le profil). Ne fait rien si déjà vérifié. */
  sendVerificationEmail: async () => {
    try {
      const response = await api.post('/auth/send-verification-email');
      return response.data;
    } catch (error) {
      logger.error('[authApi.sendVerificationEmail] Erreur:', error);
      throw error;
    }
  },
  changePassword: async (data) => {
    try {
      const response = await api.post('/auth/change-password', data);
      return response.data;
    } catch (error) {
      logger.error('[authApi.changePassword] Erreur:', error);
      throw error;
    }
  },
};

// Users
export const userApi = {
  getProfile: async (id) => {
    try {
      const url = id ? `/users/${id}` : '/users/profile';
      const response = await api.get(url);
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[userApi.getProfile] Erreur:', error);
      throw error;
    }
  },
  updateProfile: async (data) => {
    try {
      const response = await api.put('/users/profile', data);
      return response.data;
    } catch (error) {
      logger.error('[userApi.updateProfile] Erreur:', error);
      throw error;
    }
  },
  patchProfile: async (data) => {
    try {
      const response = await api.patch('/users/profile', data);
      return response.data;
    } catch (error) {
      logger.error('[userApi.patchProfile] Erreur:', error);
      throw error;
    }
  },
  updateProfilePicture: async (file) => {
    try {
      const formData = new FormData();
      formData.append('profile_picture', file);
      const response = await api.post('/users/profile-picture', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return response.data;
    } catch (error) {
      logger.error('[userApi.updateProfilePicture] Erreur:', error);
      throw error;
    }
  },
  getSettings: async () => {
    try {
      const response = await api.get('/users/settings', { timeout: 45000 });
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[userApi.getSettings] Erreur:', error);
      throw error;
    }
  },
  updateSettings: async (data) => {
    try {
      const response = await api.put('/users/settings', data);
      return response.data;
    } catch (error) {
      logger.error('[userApi.updateSettings] Erreur:', error);
      throw error;
    }
  },
  getStats: async () => {
    try {
      const response = await api.get('/users/stats');
      return response.data;
    } catch (error) {
      logger.error('[userApi.getStats] Erreur:', error);
      throw error;
    }
  },
  getRgpdConsents: async () => {
    try {
      const response = await api.get('/users/rgpd-consents');
      return response.data;
    } catch (error) {
      logger.error('[userApi.getRgpdConsents] Erreur:', error);
      throw error;
    }
  },
  updateRgpdConsents: async (data) => {
    try {
      const response = await api.put('/users/rgpd-consents', data);
      return response.data;
    } catch (error) {
      logger.error('[userApi.updateRgpdConsents] Erreur:', error);
      throw error;
    }
  },
  exportData: async () => {
    try {
      const response = await api.get('/users/me/export', { responseType: 'blob' });
      return response.data;
    } catch (error) {
      logger.error('[userApi.exportData] Erreur:', error);
      throw error;
    }
  },
  deleteAccount: async (data) => {
    try {
      const response = await api.delete('/users/me', { data });
      return response.data;
    } catch (error) {
      logger.error('[userApi.deleteAccount] Erreur:', error);
      throw error;
    }
  },
};

// Pets
export const petApi = {
  getAll: async (params) => {
    try {
      const response = await api.get('/pets', { params, timeout: 30000 }); // Timeout augmenté pour route lente
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[petApi.getAll] Erreur:', error);
      throw error;
    }
  },
  getOne: async (id) => {
    try {
      const response = await api.get(`/pets/${id}`);
      return response.data;
    } catch (error) {
      logger.error('[petApi.getOne] Erreur:', error);
      throw error;
    }
  },
  create: async (data) => {
    try {
      const response = await api.post('/pets', data, { timeout: 30000 });
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success && response?.data?.pet) {
        eventHelpers.petChanged(response.data.pet.id, 'created');
      }
      
      return response.data;
    } catch (error) {
      logger.error('[petApi.create] Erreur:', error);
      throw error;
    }
  },
  update: async (id, data) => {
    try {
      const response = await api.put(`/pets/${id}`, data);
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success) {
        eventHelpers.petChanged(id, 'updated');
      }
      
      return response.data;
    } catch (error) {
      logger.error('[petApi.update] Erreur:', error);
      throw error;
    }
  },
  patch: async (id, data) => {
    try {
      const response = await api.patch(`/pets/${id}`, data);
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success) {
        eventHelpers.petChanged(id, 'updated');
      }
      
      return response.data;
    } catch (error) {
      logger.error('[petApi.patch] Erreur:', error);
      throw error;
    }
  },
  delete: async (id) => {
    try {
      const response = await api.delete(`/pets/${id}`);
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success) {
        eventHelpers.petChanged(id, 'deleted');
      }
      
      return response.data;
    } catch (error) {
      logger.error('[petApi.delete] Erreur:', error);
      throw error;
    }
  },
  uploadImage: async (id, file, isPrimary = false) => {
    try {
      const formData = new FormData();
      formData.append('image', file);
      formData.append('is_primary', String(isPrimary));
      const response = await api.post(`/pets/${id}/images`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return response.data;
    } catch (error) {
      logger.error('[petApi.uploadImage] Erreur:', error);
      throw error;
    }
  },
  deleteImage: async (id, imageId) => {
    try {
      const response = await api.delete(`/pets/${id}/images/${imageId}`);
      return response.data;
    } catch (error) {
      logger.error('[petApi.deleteImage] Erreur:', error);
      throw error;
    }
  },
  updatePreferences: async (id, data) => {
    try {
      const response = await api.put(`/pets/${id}/preferences`, data);
      return response.data;
    } catch (error) {
      logger.error('[petApi.updatePreferences] Erreur:', error);
      throw error;
    }
  },
  updateHeatPeriod: async (id, data) => {
    try {
      const response = await api.put(`/pets/${id}/heat-period`, data);
      return response.data;
    } catch (error) {
      logger.error('[petApi.updateHeatPeriod] Erreur:', error);
      throw error;
    }
  },
};

// Matches
export const matchApi = {
  getPotentialMatches: async (params) => {
    try {
      const response = await api.get('/matches/potential', { params, timeout: 45000 });
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[matchApi.getPotentialMatches] Erreur:', error);
      throw error;
    }
  },
  getMatches: async (params) => {
    try {
      const response = await api.get('/matches', { params, timeout: 30000 }); // Timeout augmenté pour route lente
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[matchApi.getMatches] Erreur:', error);
      throw error;
    }
  },
  getOne: async (id) => {
    try {
      const response = await api.get(`/matches/${id}`);
      return response.data;
    } catch (error) {
      logger.error('[matchApi.getOne] Erreur:', error);
      throw error;
    }
  },
};

// Likes
export const likeApi = {
  like: async (data) => {
    try {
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
    } catch (error) {
      logger.error('[likeApi.like] Erreur:', error);
      throw error;
    }
  },
  getLikes: async (params) => {
    try {
      const response = await api.get('/likes', { params });
      return response.data;
    } catch (error) {
      logger.error('[likeApi.getLikes] Erreur:', error);
      throw error;
    }
  },
  getSentLikes: async (params) => {
    try {
      const response = await api.get('/likes/sent', { params });
      return response.data;
    } catch (error) {
      logger.error('[likeApi.getSentLikes] Erreur:', error);
      throw error;
    }
  },
  getReceivedLikes: async (params) => {
    try {
      const response = await api.get('/likes', { params });
      return response.data;
    } catch (error) {
      logger.error('[likeApi.getReceivedLikes] Erreur:', error);
      throw error;
    }
  },
};

// Chat
export const chatApi = {
  getConversations: async () => {
    try {
      const response = await api.get('/conversations', { timeout: 45000 });
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[chatApi.getConversations] Erreur:', error);
      throw error;
    }
  },
  getMessages: async (id, params = {}) => {
    try {
      const response = await api.get(`/conversations/${id}/messages`, { params });
      return response.data;
    } catch (error) {
      logger.error('[chatApi.getMessages] Erreur:', error);
      throw error;
    }
  },
  sendMessage: async (id, data, type = 'match') => {
    try {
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
    } catch (error) {
      logger.error('[chatApi.sendMessage] Erreur:', error);
      throw error;
    }
  },
  deleteConversation: async (id) => {
    try {
      const response = await api.delete(`/conversations/${id}`);
      return response.data;
    } catch (error) {
      logger.error('[chatApi.deleteConversation] Erreur:', error);
      throw error;
    }
  },
  /** Indicateur "est en train d'écrire" (type: 'start' | 'stop') */
  setTyping: async (conversationId, conversationType, action) => {
    try {
      await api.post(`/conversations/${conversationId}/typing?type=${conversationType || 'match'}`, { action });
    } catch (error) {
      // Ne pas faire remonter l'erreur pour ne pas gêner l'UX
      logger.debug('[chatApi.setTyping]', error?.response?.data || error.message);
    }
  },
};

// Location
export const locationApi = {
  updateLocation: async (data) => {
    try {
      const response = await api.post('/location', data, { timeout: 30000 });
      return response.data;
    } catch (error) {
      logger.error('[locationApi.updateLocation] Erreur:', error);
      throw error;
    }
  },
  getLocation: async () => {
    try {
      const response = await api.get('/location', { timeout: 30000 }); // Timeout augmenté pour route lente
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[locationApi.getLocation] Erreur:', error);
      throw error;
    }
  },
};

// Tracking (mode PHASE_1)
export const trackingApi = {
  track: async (event) => {
    try {
      const response = await api.post('/tracking', { event });
      return response.data;
    } catch (error) {
      logger.error('[trackingApi.track] Erreur:', error);
      throw error;
    }
  },
};

// Activities
export const activityApi = {
  getAll: async (params) => {
    try {
      const response = await api.get('/activities', { params, timeout: 45000 });
      return response.data;
    } catch (error) {
      logger.error('[activityApi.getAll] Erreur:', error);
      throw error;
    }
  },
  getOne: async (id) => {
    try {
      const response = await api.get(`/activities/${id}`);
      return response.data;
    } catch (error) {
      logger.error('[activityApi.getOne] Erreur:', error);
      throw error;
    }
  },
  getPublic: async (id) => {
    try {
      const response = await api.get(`/activities/${id}/public`);
      return response.data;
    } catch (error) {
      logger.error('[activityApi.getPublic] Erreur:', error);
      throw error;
    }
  },
  create: async (data) => {
    try {
      const response = await api.post('/activities', data);
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success && response?.data?.activity) {
        eventHelpers.activityChanged(response.data.activity.id, 'created');
      }
      
      return response.data;
    } catch (error) {
      logger.error('[activityApi.create] Erreur:', error);
      throw error;
    }
  },
  update: async (id, data) => {
    try {
      const response = await api.put(`/activities/${id}`, data);
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success) {
        eventHelpers.activityChanged(id, 'updated');
      }
      
      return response.data;
    } catch (error) {
      logger.error('[activityApi.update] Erreur:', error);
      throw error;
    }
  },
    delete: async (id) => {
    try {
      const response = await api.delete(`/activities/${id}`);
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success) {
        eventHelpers.activityChanged(id, 'deleted');
      }
      
      return response.data;
    } catch (error) {
      logger.error('[activityApi.delete] Erreur:', error);
      throw error;
    }
  },
  join: async (id, data) => {
    try {
      const response = await api.post(`/activities/${id}/join`, data);
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success) {
        eventHelpers.activityChanged(id, 'joined');
      }
      
      return response.data;
    } catch (error) {
      logger.error('[activityApi.join] Erreur:', error);
      throw error;
    }
  },
  leave: async (id, data) => {
    try {
      const response = await api.post(`/activities/${id}/leave`, data);
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success) {
        eventHelpers.activityChanged(id, 'left');
      }
      
      return response.data;
    } catch (error) {
      logger.error('[activityApi.leave] Erreur:', error);
      throw error;
    }
  },
  cancel: async (id) => {
    try {
      const response = await api.post(`/activities/${id}/cancel`);
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement
      if (response?.data?.success) {
        eventHelpers.activityChanged(id, 'cancelled');
      }
      
      return response.data;
    } catch (error) {
      logger.error('[activityApi.cancel] Erreur:', error);
      throw error;
    }
  },
};

// Notifications
export const notificationApi = {
  getAll: async (params) => {
    try {
      const response = await api.get('/notifications', { params, timeout: 45000 });
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[notificationApi.getAll] Erreur:', error);
      throw error;
    }
  },
  getUnreadCount: async (params) => {
    try {
      const response = await api.get('/notifications/unread-count', { params, timeout: 45000 });
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[notificationApi.getUnreadCount] Erreur:', error);
      throw error;
    }
  },
  markAsRead: async (id) => {
    try {
      const response = await api.put(`/notifications/${id}/read`);
      return response.data;
    } catch (error) {
      logger.error('[notificationApi.markAsRead] Erreur:', error);
      throw error;
    }
  },
  markAllAsRead: async () => {
    try {
      const response = await api.put('/notifications/read-all');
      return response.data;
    } catch (error) {
      logger.error('[notificationApi.markAllAsRead] Erreur:', error);
      throw error;
    }
  },
  delete: async (id) => {
    try {
      const response = await api.delete(`/notifications/${id}`);
      return response.data;
    } catch (error) {
      logger.error('[notificationApi.delete] Erreur:', error);
      throw error;
    }
  },
};

// Feedback
export const feedbackApi = {
  create: async (data) => {
    try {
      const response = await api.post('/feedback', data);
      return response.data;
    } catch (error) {
      logger.error('[feedbackApi.create] Erreur:', error);
      throw error;
    }
  },
  getAll: async (params) => {
    try {
      const response = await api.get('/feedback', { params });
      return response.data;
    } catch (error) {
      logger.error('[feedbackApi.getAll] Erreur:', error);
      throw error;
    }
  },
  update: async (id, data) => {
    try {
      const response = await api.put(`/feedback/${id}`, data);
      return response.data;
    } catch (error) {
      logger.error('[feedbackApi.update] Erreur:', error);
      throw error;
    }
  },
};

// Reports
export const reportApi = {
  create: async (data) => {
    try {
      const response = await api.post('/reports', data);
      return response.data;
    } catch (error) {
      logger.error('[reportApi.create] Erreur:', error);
      throw error;
    }
  },
};

// Blocks
export const blockApi = {
  create: async (data) => {
    try {
      const response = await api.post('/blocks', data);
      return response.data;
    } catch (error) {
      logger.error('[blockApi.create] Erreur:', error);
      throw error;
    }
  },
  getAll: async () => {
    try {
      const response = await api.get('/blocks');
      return response.data;
    } catch (error) {
      logger.error('[blockApi.getAll] Erreur:', error);
      throw error;
    }
  },
  delete: async (blockedUserId) => {
    try {
      const response = await api.delete(`/blocks/${blockedUserId}`);
      return response.data;
    } catch (error) {
      logger.error('[blockApi.delete] Erreur:', error);
      throw error;
    }
  },
};

// Subscription
export const subscriptionApi = {
  getCurrent: async () => {
    try {
      const response = await api.get('/subscription', { timeout: 45000 });
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[subscriptionApi.getCurrent] Erreur:', error);
      throw error;
    }
  },
  getLimits: async () => {
    try {
      const response = await api.get('/subscription/limits', { timeout: 45000 });
      if (!response || !response.data) {
        throw new Error('Réponse invalide du serveur');
      }
      return response.data;
    } catch (error) {
      logger.error('[subscriptionApi.getLimits] Erreur:', error);
      throw error;
    }
  },
  createCheckoutSession: async (planType, billingCycle = 'monthly') => {
    try {
      const response = await api.post('/subscription/checkout', {
        plan_type: planType,
        billing_cycle: billingCycle,
      });
      return response.data;
    } catch (error) {
      logger.error('[subscriptionApi.createCheckoutSession] Erreur:', error);
      throw error;
    }
  },
  cancel: async () => {
    try {
      const response = await api.post('/subscription/cancel');
      return response.data;
    } catch (error) {
      logger.error('[subscriptionApi.cancel] Erreur:', error);
      throw error;
    }
  },
  getInvoices: async () => {
    try {
      const response = await api.get('/subscription/invoices');
      return response.data;
    } catch (error) {
      logger.error('[subscriptionApi.getInvoices] Erreur:', error);
      throw error;
    }
  },
  checkAction: async (action, context = {}) => {
    try {
      const response = await api.post('/subscription/check-action', {
        action,
        context,
      });
      return response.data;
    } catch (error) {
      logger.error('[subscriptionApi.checkAction] Erreur:', error);
      throw error;
    }
  },
  useRewind: async () => {
    try {
      const response = await api.post('/subscription/use-rewind');
      return response.data;
    } catch (error) {
      logger.error('[subscriptionApi.useRewind] Erreur:', error);
      throw error;
    }
  },
};

export const adminApi = {
  getReports: async (params) => {
    try {
      const response = await api.get('/admin/reports', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getReports] Erreur:', error);
      throw error;
    }
  },
  getReport: async (id) => {
    try {
      const response = await api.get(`/admin/reports/${id}`);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getReport] Erreur:', error);
      throw error;
    }
  },
  actionReport: async (id, action) => {
    try {
      const response = await api.post(`/admin/reports/${id}/action`, { action });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.actionReport] Erreur:', error);
      throw error;
    }
  },
  // Matching admin
  getMatchingStats: async () => {
    try {
      const response = await api.get('/admin/matching/stats');
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getMatchingStats] Erreur:', error);
      throw error;
    }
  },
  resetAllLikes: async () => {
    try {
      const response = await api.delete('/admin/matching/reset-all-likes');
      return response.data;
    } catch (error) {
      logger.error('[adminApi.resetAllLikes] Erreur:', error);
      throw error;
    }
  },
  getAuditLogs: async (params) => {
    try {
      const response = await api.get('/admin/audit-logs', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getAuditLogs] Erreur:', error);
      throw error;
    }
  },
  getLikes: async (params) => {
    try {
      const response = await api.get('/admin/likes', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getLikes] Erreur:', error);
      throw error;
    }
  },
  getUserActivity: async (userId, params) => {
    try {
      const response = await api.get(`/admin/users/${userId}/activity`, { params: params || {} });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getUserActivity] Erreur:', error);
      throw error;
    }
  },
  getUsers: async (params) => {
    try {
      const response = await api.get('/admin/users', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getUsers] Erreur:', error);
      throw error;
    }
  },
  getUserDetail: async (userId) => {
    try {
      const response = await api.get(`/admin/users/${userId}`);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getUserDetail] Erreur:', error);
      throw error;
    }
  },
  getPets: async (params) => {
    try {
      const response = await api.get('/admin/pets', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getPets] Erreur:', error);
      throw error;
    }
  },
  deleteLike: async (likeId) => {
    try {
      const response = await api.delete(`/admin/likes/${likeId}`);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.deleteLike] Erreur:', error);
      throw error;
    }
  },
  updateMatchStatus: async (matchId, data) => {
    try {
      const response = await api.put(`/admin/matches/${matchId}`, data);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.updateMatchStatus] Erreur:', error);
      throw error;
    }
  },
  cancelActivity: async (activityId) => {
    try {
      const response = await api.delete(`/admin/activities/${activityId}`);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.cancelActivity] Erreur:', error);
      throw error;
    }
  },
  getConversations: async (params) => {
    try {
      const response = await api.get('/admin/conversations', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getConversations] Erreur:', error);
      throw error;
    }
  },
  getConversationMessages: async (conversationId) => {
    try {
      const response = await api.get(`/admin/conversations/${conversationId}/messages`);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getConversationMessages] Erreur:', error);
      throw error;
    }
  },
  exportUsers: async (params = {}) => {
    try {
      const response = await api.get('/admin/export/users', { params, responseType: 'blob' });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.exportUsers] Erreur:', error);
      throw error;
    }
  },
  exportLikes: async (params = {}) => {
    try {
      const response = await api.get('/admin/export/likes', { params, responseType: 'blob' });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.exportLikes] Erreur:', error);
      throw error;
    }
  },
  exportAudit: async (params = {}) => {
    try {
      const response = await api.get('/admin/export/audit', { params, responseType: 'blob' });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.exportAudit] Erreur:', error);
      throw error;
    }
  },
  updateUserStatus: async (id, data) => {
    try {
      const response = await api.put(`/admin/users/${id}/status`, data);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.updateUserStatus] Erreur:', error);
      throw error;
    }
  },
  getUserSubscription: async (userId) => {
    try {
      const response = await api.get(`/admin/users/${userId}/subscription`);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getUserSubscription] Erreur:', error);
      throw error;
    }
  },
  updateUserSubscription: async (userId, data) => {
    try {
      const response = await api.put(`/admin/users/${userId}/subscription`, data);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.updateUserSubscription] Erreur:', error);
      throw error;
    }
  },
  getUserLimitOverrides: async (userId) => {
    try {
      const response = await api.get(`/admin/users/${userId}/limits`);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getUserLimitOverrides] Erreur:', error);
      throw error;
    }
  },
  updateUserLimitOverrides: async (userId, data) => {
    try {
      const response = await api.put(`/admin/users/${userId}/limits`, data);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.updateUserLimitOverrides] Erreur:', error);
      throw error;
    }
  },
  updatePetStatus: async (id, data) => {
    try {
      const response = await api.put(`/admin/pets/${id}/status`, data);
      return response.data;
    } catch (error) {
      logger.error('[adminApi.updatePetStatus] Erreur:', error);
      throw error;
    }
  },
  // Analytics admin
  getAnalytics: async (params) => {
    try {
      const response = await api.get('/admin/analytics', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getAnalytics] Erreur:', error);
      throw error;
    }
  },
  getLogs: async (params) => {
    try {
      const response = await api.get('/admin/logs', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getLogs] Erreur:', error);
      throw error;
    }
  },
  // Monitoring paiements / abonnements
  getPaymentConversions: async (params) => {
    try {
      const response = await api.get('/admin/monitoring/conversions', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getPaymentConversions] Erreur:', error);
      throw error;
    }
  },
  getPaymentCancellations: async (params) => {
    try {
      const response = await api.get('/admin/monitoring/cancellations', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getPaymentCancellations] Erreur:', error);
      throw error;
    }
  },
  getPaymentErrors: async (params) => {
    try {
      const response = await api.get('/admin/monitoring/payment-errors', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getPaymentErrors] Erreur:', error);
      throw error;
    }
  },
  getPaymentErrorStats: async (params) => {
    try {
      const response = await api.get('/admin/monitoring/payment-error-stats', { params });
      return response.data;
    } catch (error) {
      logger.error('[adminApi.getPaymentErrorStats] Erreur:', error);
      throw error;
    }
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
        throw new Error('Réponse invalide du serveur');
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