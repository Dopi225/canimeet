import { create } from 'zustand';
import logger from '@/lib/logger.js';
import { setUserContext, clearUserContext } from '@/lib/monitoring.js';

// Fonction helper pour récupérer l'utilisateur depuis localStorage de manière sécurisée
const getUserFromStorage = () => {
  try {
    const userStr = localStorage.getItem('user');
    return userStr ? JSON.parse(userStr) : null;
  } catch (error) {
    logger.error('Erreur lors de la lecture du localStorage:', error);
    localStorage.removeItem('user');
    return null;
  }
};

// Fonction helper pour récupérer le token depuis sessionStorage (plus sécurisé)
const getTokenFromStorage = () => {
  try {
    return sessionStorage.getItem('token');
  } catch (error) {
    logger.error('Erreur lors de la lecture du sessionStorage:', error);
    return null;
  }
};

const LOGIN_GRACE_MS = 12000; // Période pendant laquelle on n'appelle pas logout() après un échec de refresh (évite cascade)

export const useAuthStore = create((set) => ({
  user: getUserFromStorage(),
  token: getTokenFromStorage(),
  isAuthenticated: !!getTokenFromStorage(),
  /** Timestamp du dernier login (pour grace period : ne pas tout faire échouer juste après connexion) */
  lastLoginAt: null,
  /** En cours de connexion (persiste au remount Strict Mode → évite "cliquer deux fois") */
  loginPending: false,
  setLoginPending: (pending) => set({ loginPending: !!pending }),
  setAuth: (user, token) => {
    localStorage.setItem('user', JSON.stringify(user));
    sessionStorage.setItem('token', token);
    set({ user, token, isAuthenticated: true, lastLoginAt: Date.now() });
    setUserContext({ id: user?.id, username: user?.username ?? user?.name });
  },
  /** Vrai si on est dans la période de grâce après login (évite logout cascade) */
  isWithinLoginGrace: () => {
    const last = useAuthStore.getState().lastLoginAt;
    return last != null && Date.now() - last < LOGIN_GRACE_MS;
  },
  // Méthode pour mettre à jour uniquement le token (sans changer l'utilisateur)
  updateToken: (token) => {
    sessionStorage.setItem('token', token); // Utiliser sessionStorage pour le token
    set({ token, isAuthenticated: !!token });
  },
  logout: () => {
    localStorage.removeItem('user');
    sessionStorage.removeItem('token'); // Supprimer aussi de sessionStorage
    set({ user: null, token: null, isAuthenticated: false, loginPending: false });
    clearUserContext();
  },
  updateUser: (user) => {
    localStorage.setItem('user', JSON.stringify(user));
    set({ user });
  },
}));
 