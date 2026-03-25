import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/authStore';
import { adminApi, feedbackApi } from '@/services/api';
import format from 'date-fns/format';
import fr from 'date-fns/locale/fr';
import toast from 'react-hot-toast';
import './Admin.scss';

const Admin = () => {
  const { user, isAuthenticated } = useAuthStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('reports');

  // Redirection si non authentifié ou non admin (sécurité + UX)
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login', { replace: true });
      return;
    }
    if (user && user.role !== 'admin') {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, user?.role, user, navigate]);
  const [reportFilters, setReportFilters] = useState({
    status: '',
    page: 1,
    limit: 20,
  });
  const [auditFilters, setAuditFilters] = useState({
    action: '',
    user_id: '',
    page: 1,
    limit: 50,
  });
  const [likesFilters, setLikesFilters] = useState({ user_id: '', date_from: '', date_to: '', page: 1, limit: 50 });
  const [usersFilters, setUsersFilters] = useState({ search: '', is_active: '', page: 1, limit: 20 });
  const [petsFilters, setPetsFilters] = useState({ user_id: '', type: '', is_active: '', search: '', page: 1, limit: 20 });
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);
  const [exportDates, setExportDates] = useState({ date_from: '', date_to: '' });
  const [feedbackFilters, setFeedbackFilters] = useState({
    status: '',
    type: '',
    page: 1,
    limit: 20,
  });
  const [analyticsDateRange, setAnalyticsDateRange] = useState(() => {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    return {
      start_date: thirtyDaysAgo.toISOString().split("T")[0],
      end_date: now.toISOString().split("T")[0],
    };
  });

  const [updatingStatusId, setUpdatingStatusId] = useState(null);
  const [selectedFeedback, setSelectedFeedback] = useState(null);
  const [logsFilters, setLogsFilters] = useState({
    date: new Date().toISOString().split('T')[0],
    level: '',
    search: '',
    limit: 1000,
  });
  const [monitoringFilters, setMonitoringFilters] = useState(() => {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return {
      start_date: sevenDaysAgo.toISOString().split('T')[0],
      end_date: now.toISOString().split('T')[0],
      error_days: 7,
      error_limit: 50,
      error_type: '',
    };
  });

  // Abonnements & limites : utilisateur cible et données chargées
  const [subscriptionUserId, setSubscriptionUserId] = useState('');
  const [subscriptionTargetId, setSubscriptionTargetId] = useState(null);
  const [subscriptionData, setSubscriptionData] = useState(null);
  const [, setLimitsOverrides] = useState(null);
  const [limitsForm, setLimitsForm] = useState({});
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [subscriptionLoadError, setSubscriptionLoadError] = useState(null);

  // Query pour les signalements 
  const {
    data: reportsResponse,
    isLoading: reportsLoading,
    error: reportsError,
  } = useQuery({
    queryKey: ['admin-reports', reportFilters],
    queryFn: () => adminApi.getReports(reportFilters),
    enabled: activeTab === 'reports' && user && user.role === 'admin',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  }); 

  const reportsData = reportsResponse?.data || [];
  const reportsPagination = reportsResponse?.pagination || { total: 0, page: 1, limit: 20 };

  // Query pour les logs d'audit
  const {
    data: auditResponse,
    isLoading: auditLoading,
    error: auditError,
  } = useQuery({
    queryKey: ['admin-audit-logs', auditFilters],
    queryFn: () => adminApi.getAuditLogs(auditFilters),
    enabled: activeTab === 'audit' && user && user.role === 'admin',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const auditData = auditResponse?.data || [];
  const auditPagination = auditResponse?.pagination || { total: 0, page: 1, limit: 50 };

  // Query pour les feedbacks
  const {
    data: feedbackResponse,
    isLoading: feedbackLoading,
    error: feedbackError,
  } = useQuery({
    queryKey: ['admin-feedback', feedbackFilters],
    queryFn: () => feedbackApi.getAll(feedbackFilters),
    enabled: activeTab === 'feedback' && user && user.role === 'admin',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const feedbackData = feedbackResponse?.data || [];
  const feedbackPagination = feedbackResponse?.pagination || { total: 0, page: 1, limit: 20 };

  // Query pour analytics
  const {
    data: analyticsResponse,
    isLoading: analyticsLoading,
    error: analyticsError,
  } = useQuery({
    queryKey: ['admin-analytics', analyticsDateRange],
    queryFn: () => adminApi.getAnalytics(analyticsDateRange),
    enabled: activeTab === 'analytics' && user && user.role === 'admin',
    staleTime: 60000, // Cache 1 minute
    refetchOnWindowFocus: false,
  });

  // Query pour les logs
  const {
    data: logsResponse,
    isLoading: logsLoading,
    error: logsError,
  } = useQuery({
    queryKey: ['admin-logs', logsFilters],
    queryFn: () => adminApi.getLogs(logsFilters),
    enabled: activeTab === 'logs' && user && user.role === 'admin',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const logsData = logsResponse?.data || {};
  const logs = logsData.logs || [];
  const availableDates = logsData.available_dates || [];

  const analyticsData = analyticsResponse?.data || {};

  // Monitoring paiements / abonnements / erreurs de paiement
  const {
    data: monitoringResponse,
    isLoading: monitoringLoading,
    error: monitoringError,
  } = useQuery({
    queryKey: ['admin-monitoring', monitoringFilters],
    queryFn: async () => {
      const [conversions, cancellations, errors, errorStats] = await Promise.all([
        adminApi.getPaymentConversions({
          start_date: monitoringFilters.start_date,
          end_date: monitoringFilters.end_date,
        }),
        adminApi.getPaymentCancellations({
          start_date: monitoringFilters.start_date,
          end_date: monitoringFilters.end_date,
        }),
        adminApi.getPaymentErrors({
          limit: monitoringFilters.error_limit,
          error_type: monitoringFilters.error_type || undefined,
        }),
        adminApi.getPaymentErrorStats({
          days: monitoringFilters.error_days,
        }),
      ]);

      // Les endpoints de monitoring renvoient déjà les données métier directement
      return {
        conversions: conversions?.data ?? conversions,
        cancellations: cancellations?.data ?? cancellations,
        paymentErrors: errors?.data ?? errors,
        paymentErrorStats: errorStats?.data ?? errorStats,
      };
    },
    enabled: activeTab === 'monitoring' && user && user.role === 'admin',
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });

  const monitoringData = monitoringResponse || {};

  const { data: likesResponse, isLoading: likesLoading, error: likesError } = useQuery({
    queryKey: ['admin-likes', likesFilters],
    queryFn: () => adminApi.getLikes(likesFilters),
    enabled: activeTab === 'likes' && user?.role === 'admin',
  });
  const likesData = likesResponse?.data ?? [];
  const likesPagination = likesResponse?.pagination ?? { total: 0, page: 1, limit: 50 };

  const { data: usersResponse, isLoading: usersLoading, error: usersError } = useQuery({
    queryKey: ['admin-users', usersFilters],
    queryFn: () => adminApi.getUsers(usersFilters),
    enabled: activeTab === 'users' && user?.role === 'admin',
  });
  const usersData = usersResponse?.data ?? [];
  const usersPagination = usersResponse?.pagination ?? { total: 0, page: 1, limit: 20 };

  const { data: petsResponse, isLoading: petsLoading, error: petsError } = useQuery({
    queryKey: ['admin-pets', petsFilters],
    queryFn: () => adminApi.getPets(petsFilters),
    enabled: activeTab === 'pets' && user?.role === 'admin',
  });
  const petsData = petsResponse?.data ?? [];
  const petsPagination = petsResponse?.pagination ?? { total: 0, page: 1, limit: 20 };

  const { data: userDetailData, isLoading: userDetailLoading } = useQuery({
    queryKey: ['admin-user-detail', selectedUserDetail?.id],
    queryFn: () => adminApi.getUserDetail(selectedUserDetail?.id),
    enabled: !!selectedUserDetail?.id,
  });

  // Mutation pour les actions sur les signalements
  const actionReportMutation = useMutation({
    mutationFn: ({ id, action }) => adminApi.actionReport(id, action),
    onSuccess: () => {
      queryClient.invalidateQueries(['admin-reports']);
      toast.success('Action effectuée avec succès');
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || 'Erreur lors de l\'action');
    },
  });

  const handleReportAction = (reportId, action) => {
    if (window.confirm(`Êtes-Tu sûr de vouloir ${action === 'resolve' ? 'résoudre' : action === 'reject' ? 'rejeter' : 'assigner'} ce signalement ?`)) {
      actionReportMutation.mutate({ id: reportId, action });
    }
  };

  const userStatusMutation = useMutation({
    mutationFn: ({ userId, isActive, isVerified }) =>
      adminApi.updateUserStatus(userId, {
        ...(isActive !== undefined ? { is_active: isActive } : {}),
        ...(isVerified !== undefined ? { is_verified: isVerified } : {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries(['admin-reports']);
      toast.success('Utilisateur mis à jour');
      setUpdatingStatusId(null);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || 'Erreur lors de la mise à jour utilisateur');
      setUpdatingStatusId(null);
    },
  });

  const petStatusMutation = useMutation({
    mutationFn: ({ petId, isActive }) =>
      adminApi.updatePetStatus(petId, { is_active: isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries(['admin-reports']);
      toast.success('Animal mis à jour');
      setUpdatingStatusId(null);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || 'Erreur lors de la mise à jour animal');
      setUpdatingStatusId(null);
    },
  });

  const updateSubscriptionMutation = useMutation({
    mutationFn: ({ userId, plan_type }) =>
      adminApi.updateUserSubscription(userId, { plan_type }),
    onSuccess: (_, { userId }) => {
      toast.success('Plan mis à jour');
      if (Number(subscriptionTargetId) === Number(userId)) {
        adminApi.getUserSubscription(userId).then((res) => {
          const data = res?.data ?? res;
          setSubscriptionData(data);
        });
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || 'Erreur lors de la mise à jour du plan');
    },
  });

  const updateLimitsMutation = useMutation({
    mutationFn: ({ userId, body }) => adminApi.updateUserLimitOverrides(userId, body),
    onSuccess: (res, { userId }) => {
      toast.success('Limites enregistrées');
      const data = res?.data ?? res;
      if (data?.overrides) setLimitsOverrides({ overrides: data.overrides });
      if (Number(subscriptionTargetId) === Number(userId)) {
        setLimitsForm((prev) => {
          const next = { ...prev };
          (data.overrides || []).forEach(({ limit_key, limit_value }) => {
            next[limit_key] = limit_value;
          });
          return next;
        });
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || 'Erreur lors de l\'enregistrement des limites');
    },
  });

  const handleAdminUserAction = (report, type) => {
    if (!report.reported_user_id) return;
    const label =
      type === 'disable'
        ? 'désactiver ce compte utilisateur'
        : type === 'verify'
        ? 'marquer ce compte comme vérifié'
        : 'annuler la vérification de ce compte';
    if (window.confirm(`Êtes-Tu sûr de vouloir ${label} ?`)) {
      setUpdatingStatusId(`user-${report.reported_user_id}`);
      if (type === 'disable') {
        userStatusMutation.mutate({ userId: report.reported_user_id, isActive: false });
      } else if (type === 'verify') {
        userStatusMutation.mutate({ userId: report.reported_user_id, isVerified: true });
      } else if (type === 'unverify') {
        userStatusMutation.mutate({ userId: report.reported_user_id, isVerified: false });
      }
    }
  };

  const handleAdminPetAction = (report) => {
    if (!report.reported_pet_id) return;
    if (window.confirm('Êtes-Tu sûr de vouloir désactiver cet animal ?')) {
      setUpdatingStatusId(`pet-${report.reported_pet_id}`);
      petStatusMutation.mutate({ petId: report.reported_pet_id, isActive: false });
    }
  };

  const getStatusBadgeClass = (status) => {
    const classes = {
      open: 'badge-open',
      in_review: 'badge-review',
      resolved: 'badge-resolved',
      rejected: 'badge-rejected',
    };
    return classes[status] || '';
  };

  const getStatusLabel = (status) => {
    const labels = {
      open: 'Ouvert',
      in_review: 'En cours',
      resolved: 'Résolu',
      rejected: 'Rejeté',
    };
    return labels[status] || status;
  };

  const getTypeLabel = (type) => {
    const labels = {
      spam: 'Spam',
      abuse: 'Abus',
      fraud: 'Fraude',
      other: 'Autre',
    };
    return labels[type] || type;
  };

  const getFeedbackTypeLabel = (type) => {
    const labels = {
      bug: '🐛 Bug',
      feature: '✨ Fonctionnalité',
      improvement: '🔧 Amélioration',
      other: '📝 Autre',
    };
    return labels[type] || type;
  };

  const getFeedbackStatusLabel = (status) => {
    const labels = {
      pending: '⏳ En attente',
      in_progress: '🔄 En cours',
      resolved: '✅ Résolu',
      rejected: '❌ Rejeté',
    };
    return labels[status] || status;
  };

  const feedbackUpdateMutation = useMutation({
    mutationFn: ({ id, data }) => feedbackApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['admin-feedback']);
      toast.success('Feedback mis à jour');
      setSelectedFeedback(null);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour');
    },
  });

  const handleFeedbackUpdate = (feedbackId, updates) => {
    const isStatusChange = updates?.status === 'resolved' || updates?.status === 'rejected';
    if (isStatusChange && !window.confirm(`Êtes-Tu sûr de vouloir marquer ce feedback comme ${updates.status === 'resolved' ? 'résolu' : 'rejeté'} ?`)) {
      return;
    }
    feedbackUpdateMutation.mutate({ id: feedbackId, data: updates });
  };

  // Vérifier que l'utilisateur est admin
  if (!user || user.role !== 'admin') {
    return (
      <div className="admin-container">
        <div className="admin-error">
          <h2>Accès refusé</h2>
          <p>Tu dois etre administrateur pour acceder a cette page.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-container">
      <div className="admin-header">
        <h1>Tableau de bord Administrateur</h1>
        <p>Gestion des signalements et logs d'audit</p>
      </div>

      <div className="admin-tabs">
        <button
          className={`admin-tab ${activeTab === 'reports' ? 'active' : ''}`}
          onClick={() => setActiveTab('reports')}
        >
          Signalements ({reportsPagination.total || 0})
        </button>
        <button
          className={`admin-tab ${activeTab === 'audit' ? 'active' : ''}`}
          onClick={() => setActiveTab('audit')}
        >
          Logs d'audit ({auditPagination.total || 0})
        </button>
        <button
          className={`admin-tab ${activeTab === 'feedback' ? 'active' : ''}`}
          onClick={() => setActiveTab('feedback')}
        >
          Feedback ({feedbackPagination.total || 0})
        </button>
        <button
          className={`admin-tab ${activeTab === 'likes' ? 'active' : ''}`}
          onClick={() => setActiveTab('likes')}
        >
          Likes
        </button>
        <button
          className={`admin-tab ${activeTab === 'users' ? 'active' : ''}`}
          onClick={() => setActiveTab('users')}
        >
          Utilisateurs
        </button>
        <button
          className={`admin-tab ${activeTab === 'pets' ? 'active' : ''}`}
          onClick={() => setActiveTab('pets')}
        >
          Animaux
        </button>
        <button
          className={`admin-tab ${activeTab === 'analytics' ? 'active' : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          📊 Analytics
        </button>
        <button
          className={`admin-tab ${activeTab === 'export' ? 'active' : ''}`}
          onClick={() => setActiveTab('export')}
        >
          Export
        </button>
        <button
          className={`admin-tab ${activeTab === 'monitoring' ? 'active' : ''}`}
          onClick={() => setActiveTab('monitoring')}
        >
          💳 Monitoring paiements
        </button>
        <button
          className={`admin-tab ${activeTab === 'logs' ? 'active' : ''}`}
          onClick={() => setActiveTab('logs')}
        >
          📋 Logs
        </button>
        <button
          className={`admin-tab ${activeTab === 'subscription' ? 'active' : ''}`}
          onClick={() => setActiveTab('subscription')}
        >
          Abonnements & limites
        </button>
      </div>

      {activeTab === 'reports' && (
        <div className="admin-content">
          <div className="admin-filters">
            <select
              value={reportFilters.status}
              onChange={(e) => setReportFilters({ ...reportFilters, status: e.target.value, page: 1 })}
            >
              <option value="">Tous les statuts</option>
              <option value="open">Ouvert</option>
              <option value="in_review">En cours</option>
              <option value="resolved">Résolu</option>
              <option value="rejected">Rejeté</option>
            </select>
          </div>

          {reportsLoading && <div className="admin-loading">Chargement...</div>}
          {reportsError && (
            <div className="admin-error">
              Erreur lors du chargement des signalements: {reportsError.message || 'Erreur inconnue'}
            </div>
          )}

          {!reportsLoading && !reportsError && reportsData.length === 0 && (
            <div className="admin-empty">
              <p>Aucun signalement trouvé</p>
            </div>
          )}

          {!reportsLoading && !reportsError && reportsData.length > 0 && (
            <>
              <div className="admin-table-container">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Type</th>
                      <th>Signalé par</th>
                      <th>Signalé</th>
                      <th>Description</th>
                      <th>Statut</th>
                      <th>Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportsData.map((report) => (
                      <tr key={report.id}>
                        <td>#{report.id}</td>
                        <td>
                          <span className="report-type">{getTypeLabel(report.type)}</span>
                        </td>
                        <td>User #{report.reporter_user_id}</td>
                        <td>
                          {report.reported_user_id && `User #${report.reported_user_id}`}
                          {report.reported_pet_id && `Pet #${report.reported_pet_id}`}
                        </td>
                        <td className="report-description">
                          {report.description.length > 50
                            ? `${report.description.substring(0, 50)}...`
                            : report.description}
                        </td>
                        <td>
                          <span className={`status-badge ${getStatusBadgeClass(report.status)}`}>
                            {getStatusLabel(report.status)}
                          </span>
                        </td>
                        <td>
                          {format(new Date(report.created_at), 'dd/MM/yyyy HH:mm', { locale: fr })}
                        </td>
                        <td className="admin-actions">
                          {report.status === 'open' && (
                            <>
                              <button
                                className="btn-action btn-resolve"
                                onClick={() => handleReportAction(report.id, 'resolve')}
                                disabled={actionReportMutation.isLoading}
                              >
                                Résoudre
                              </button>
                              <button
                                className="btn-action btn-reject"
                                onClick={() => handleReportAction(report.id, 'reject')}
                                disabled={actionReportMutation.isLoading}
                              >
                                Rejeter
                              </button>
                            </>
                          )}
                          {report.status === 'in_review' && (
                            <button
                              className="btn-action btn-resolve"
                              onClick={() => handleReportAction(report.id, 'resolve')}
                              disabled={actionReportMutation.isLoading}
                            >
                              Résoudre
                            </button>
                          )}
                          <div className="admin-actions-row">
                            <button
                              className="btn-action btn-view"
                              onClick={() => {
                                toast(`Détails du signalement #${report.id}`, {
                                  icon: 'ℹ️',
                                });
                              }}
                            >
                              Voir
                            </button>
                            {report.reported_user_id && (
                              <>
                                <button
                                  className="btn-action btn-disable"
                                  onClick={() => handleAdminUserAction(report, 'disable')}
                                  disabled={
                                    userStatusMutation.isLoading &&
                                    updatingStatusId === `user-${report.reported_user_id}`
                                  }
                                >
                                  Désactiver compte
                                </button>
                                <button
                                  className="btn-action btn-verify"
                                  onClick={() => handleAdminUserAction(report, 'verify')}
                                  disabled={
                                    userStatusMutation.isLoading &&
                                    updatingStatusId === `user-${report.reported_user_id}`
                                  }
                                >
                                  Vérifier
                                </button>
                              </>
                            )}
                            {report.reported_pet_id && (
                              <button
                                className="btn-action btn-disable"
                                onClick={() => handleAdminPetAction(report)}
                                disabled={
                                  petStatusMutation.isLoading &&
                                  updatingStatusId === `pet-${report.reported_pet_id}`
                                }
                              >
                                Désactiver animal
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {reportsPagination.total > reportFilters.limit && (
                <div className="admin-pagination">
                  <button
                    disabled={reportFilters.page === 1}
                    onClick={() => setReportFilters({ ...reportFilters, page: reportFilters.page - 1 })}
                  >
                    Précédent
                  </button>
                  <span>
                    Page {reportFilters.page} sur {reportsPagination.pages || 1}
                  </span>
                  <button
                    disabled={reportFilters.page >= (reportsPagination.pages || 1)}
                    onClick={() => setReportFilters({ ...reportFilters, page: reportFilters.page + 1 })}
                  >
                    Suivant
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="admin-content">
          <div className="admin-filters">
            <input
              type="number"
              placeholder="User ID"
              value={auditFilters.user_id}
              onChange={(e) => setAuditFilters({ ...auditFilters, user_id: e.target.value, page: 1 })}
              style={{ width: '100px', marginRight: '0.5rem' }}
            />
            <input
              type="text"
              placeholder="Filtrer par action..."
              value={auditFilters.action}
              onChange={(e) => setAuditFilters({ ...auditFilters, action: e.target.value, page: 1 })}
            />
          </div>

          {auditLoading && <div className="admin-loading">Chargement...</div>}
          {auditError && (
            <div className="admin-error">
              Erreur lors du chargement des logs d'audit: {auditError.message || 'Erreur inconnue'}
            </div>
          )}

          {!auditLoading && !auditError && auditData.length === 0 && (
            <div className="admin-empty">
              <p>Aucun log d'audit trouvé</p>
            </div>
          )}

          {!auditLoading && !auditError && auditData.length > 0 && (
            <>
              <div className="admin-table-container">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Utilisateur</th>
                      <th>Action</th>
                      <th>Données</th>
                      <th>IP</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditData.map((log) => (
                      <tr key={log.id}>
                        <td>#{log.id}</td>
                        <td>{log.user_id ? `User #${log.user_id}` : 'Système'}</td>
                        <td>
                          <span className="audit-action">{log.action}</span>
                        </td>
                        <td className="audit-payload">
                          {log.payload ? (
                            <details>
                              <summary>Voir les données</summary>
                              <pre>{JSON.stringify(log.payload, null, 2)}</pre>
                            </details>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td>{log.ip || '-'}</td>
                        <td>
                          {format(new Date(log.created_at), 'dd/MM/yyyy HH:mm:ss', { locale: fr })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {auditPagination.total > auditFilters.limit && (
                <div className="admin-pagination">
                  <button
                    disabled={auditFilters.page === 1}
                    onClick={() => setAuditFilters({ ...auditFilters, page: auditFilters.page - 1 })}
                  >
                    Précédent
                  </button>
                  <span>
                    Page {auditFilters.page} sur {auditPagination.pages || 1}
                  </span>
                  <button
                    disabled={auditFilters.page >= (auditPagination.pages || 1)}
                    onClick={() => setAuditFilters({ ...auditFilters, page: auditFilters.page + 1 })}
                  >
                    Suivant
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'likes' && (
        <div className="admin-content">
          <div className="admin-filters">
            <input
              type="number"
              placeholder="User ID"
              value={likesFilters.user_id}
              onChange={(e) => setLikesFilters({ ...likesFilters, user_id: e.target.value, page: 1 })}
              style={{ width: '100px', marginRight: '0.5rem' }}
            />
            <input
              type="date"
              value={likesFilters.date_from}
              onChange={(e) => setLikesFilters({ ...likesFilters, date_from: e.target.value, page: 1 })}
              style={{ marginRight: '0.5rem' }}
            />
            <input
              type="date"
              value={likesFilters.date_to}
              onChange={(e) => setLikesFilters({ ...likesFilters, date_to: e.target.value, page: 1 })}
            />
          </div>
          {likesLoading && <div className="admin-loading">Chargement...</div>}
          {likesError && <div className="admin-error">Erreur: {likesError.message}</div>}
          {!likesLoading && !likesError && likesData.length === 0 && <div className="admin-empty"><p>Aucun like</p></div>}
          {!likesLoading && !likesError && likesData.length > 0 && (
            <>
              <div className="admin-table-container">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>De (user / animal)</th>
                      <th>Vers (user / animal)</th>
                      <th>Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {likesData.map((row) => (
                      <tr key={row.id}>
                        <td>{format(new Date(row.created_at), 'dd/MM/yyyy HH:mm', { locale: fr })}</td>
                        <td>#{row.from_user_id} / {row.from_pet_name || row.from_pet_id}</td>
                        <td>#{row.to_user_id} / {row.to_pet_name || row.to_pet_id}</td>
                        <td>{row.is_liked ? 'Like' : 'Pass'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {likesPagination.total > likesFilters.limit && (
                <div className="admin-pagination">
                  <button disabled={likesFilters.page === 1} onClick={() => setLikesFilters({ ...likesFilters, page: likesFilters.page - 1 })}>Précédent</button>
                  <span>Page {likesFilters.page} / {likesPagination.pages || 1}</span>
                  <button disabled={likesFilters.page >= (likesPagination.pages || 1)} onClick={() => setLikesFilters({ ...likesFilters, page: likesFilters.page + 1 })}>Suivant</button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'feedback' && (
        <div className="admin-content">
          <div className="admin-filters">
            <select
              value={feedbackFilters.status}
              onChange={(e) => setFeedbackFilters({ ...feedbackFilters, status: e.target.value, page: 1 })}
            >
              <option value="">Tous les statuts</option>
              <option value="pending">En attente</option>
              <option value="in_progress">En cours</option>
              <option value="resolved">Résolu</option>
              <option value="rejected">Rejeté</option>
            </select>
            <select
              value={feedbackFilters.type}
              onChange={(e) => setFeedbackFilters({ ...feedbackFilters, type: e.target.value, page: 1 })}
            >
              <option value="">Tous les types</option>
              <option value="bug">Bug</option>
              <option value="feature">Fonctionnalité</option>
              <option value="improvement">Amélioration</option>
              <option value="other">Autre</option>
            </select>
          </div>

          {feedbackLoading && <div className="admin-loading">Chargement...</div>}
          {feedbackError && (
            <div className="admin-error">
              Erreur lors du chargement des feedbacks: {feedbackError.message || 'Erreur inconnue'}
            </div>
          )}

          {!feedbackLoading && !feedbackError && feedbackData.length === 0 && (
            <div className="admin-empty">
              <p>Aucun feedback trouvé</p>
            </div>
          )}

          {!feedbackLoading && !feedbackError && feedbackData.length > 0 && (
            <>
              <div className="admin-table-container">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Type</th>
                      <th>Titre</th>
                      <th>Utilisateur</th>
                      <th>Statut</th>
                      <th>Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feedbackData.map((feedback) => (
                      <tr key={feedback.id}>
                        <td>#{feedback.id}</td>
                        <td>{getFeedbackTypeLabel(feedback.type)}</td>
                        <td className="feedback-title">{feedback.title}</td>
                        <td>
                          {feedback.user_email 
                            ? `${feedback.first_name || ''} ${feedback.last_name || ''} (${feedback.user_email})`
                            : 'Anonyme'}
                        </td>
                        <td>
                          <span className={`status-badge ${feedback.status === 'resolved' ? 'badge-resolved' : feedback.status === 'rejected' ? 'badge-rejected' : 'badge-open'}`}>
                            {getFeedbackStatusLabel(feedback.status)}
                          </span>
                        </td>
                        <td>
                          {format(new Date(feedback.created_at), 'dd/MM/yyyy HH:mm', { locale: fr })}
                        </td>
                        <td className="admin-actions">
                          <button
                            className="btn-action btn-view"
                            onClick={() => setSelectedFeedback(feedback)}
                          >
                            Voir/Répondre
                          </button>
                          {feedback.status === 'pending' && (
                            <>
                              <button
                                className="btn-action btn-resolve"
                                onClick={() => handleFeedbackUpdate(feedback.id, { status: 'in_progress' })}
                                disabled={feedbackUpdateMutation.isLoading}
                              >
                                En cours
                              </button>
                              <button
                                className="btn-action btn-resolve"
                                onClick={() => handleFeedbackUpdate(feedback.id, { status: 'resolved' })}
                                disabled={feedbackUpdateMutation.isLoading}
                              >
                                Résoudre
                              </button>
                            </>
                          )}
                          {feedback.status === 'in_progress' && (
                            <button
                              className="btn-action btn-resolve"
                              onClick={() => handleFeedbackUpdate(feedback.id, { status: 'resolved' })}
                              disabled={feedbackUpdateMutation.isLoading}
                            >
                              Résoudre
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {feedbackPagination.total > feedbackFilters.limit && (
                <div className="admin-pagination">
                  <button
                    disabled={feedbackFilters.page === 1}
                    onClick={() => setFeedbackFilters({ ...feedbackFilters, page: feedbackFilters.page - 1 })}
                  >
                    Précédent
                  </button>
                  <span>
                    Page {feedbackFilters.page} sur {feedbackPagination.pages || 1}
                  </span>
                  <button
                    disabled={feedbackFilters.page >= (feedbackPagination.pages || 1)}
                    onClick={() => setFeedbackFilters({ ...feedbackFilters, page: feedbackFilters.page + 1 })}
                  >
                    Suivant
                  </button>
                </div>
              )}
            </>
          )}

          {selectedFeedback && (
            <div className="modal" onClick={() => setSelectedFeedback(null)}>
              <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                <h2>Feedback #{selectedFeedback.id}</h2>
                <div className="feedback-details">
                  <p><strong>Type:</strong> {getFeedbackTypeLabel(selectedFeedback.type)}</p>
                  <p><strong>Titre:</strong> {selectedFeedback.title}</p>
                  <p><strong>Description:</strong></p>
                  <div className="feedback-description">{selectedFeedback.description}</div>
                  {selectedFeedback.user_email && (
                    <p><strong>Utilisateur:</strong> {selectedFeedback.first_name} {selectedFeedback.last_name} ({selectedFeedback.user_email})</p>
                  )}
                  <p><strong>Statut:</strong> {getFeedbackStatusLabel(selectedFeedback.status)}</p>
                  <p><strong>Date:</strong> {format(new Date(selectedFeedback.created_at), 'dd/MM/yyyy HH:mm', { locale: fr })}</p>
                  
                  {selectedFeedback.admin_response && (
                    <div className="admin-response">
                      <p><strong>Réponse admin:</strong></p>
                      <div className="response-text">{selectedFeedback.admin_response}</div>
                    </div>
                  )}

                  <div className="feedback-response-form">
                    <h3>Répondre au feedback</h3>
                    <textarea
                      id="admin-response"
                      rows="4"
                      placeholder="Ton réponse..."
                      defaultValue={selectedFeedback.admin_response || ''}
                    />
                    <div className="form-actions">
                      <button
                        className="btn btn-primary"
                        onClick={() => {
                          const response = document.getElementById('admin-response').value
                          handleFeedbackUpdate(selectedFeedback.id, { 
                            admin_response: response,
                            status: response ? 'resolved' : selectedFeedback.status
                          })
                        }}
                        disabled={feedbackUpdateMutation.isLoading}
                      >
                        {feedbackUpdateMutation.isLoading ? 'Envoi...' : 'Envoyer la réponse'}
                      </button>
                      <button
                        className="btn btn-ghost"
                        onClick={() => setSelectedFeedback(null)}
                      >
                        Fermer
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'users' && (
        <div className="admin-content">
          <div className="admin-filters">
            <input
              type="text"
              placeholder="Recherche (email, nom)"
              value={usersFilters.search}
              onChange={(e) => setUsersFilters({ ...usersFilters, search: e.target.value, page: 1 })}
              style={{ marginRight: '0.5rem' }}
            />
            <select
              value={usersFilters.is_active}
              onChange={(e) => setUsersFilters({ ...usersFilters, is_active: e.target.value, page: 1 })}
            >
              <option value="">Tous</option>
              <option value="1">Actifs</option>
              <option value="0">Inactifs</option>
            </select>
          </div>
          {usersLoading && <div className="admin-loading">Chargement...</div>}
          {usersError && <div className="admin-error">Erreur: {usersError.message}</div>}
          {!usersLoading && !usersError && usersData.length === 0 && <div className="admin-empty"><p>Aucun utilisateur</p></div>}
          {!usersLoading && !usersError && usersData.length > 0 && (
            <>
              <div className="admin-table-container">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Email</th>
                      <th>Nom</th>
                      <th>Rôle</th>
                      <th>Actif</th>
                      <th>Créé le</th>
                      <th>Animaux</th>
                      <th>Likes</th>
                      <th>Matches</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usersData.map((row) => (
                      <tr key={row.id}>
                        <td>#{row.id}</td>
                        <td>{row.email}</td>
                        <td>{row.first_name} {row.last_name}</td>
                        <td>{row.role}</td>
                        <td>{row.is_active ? 'Oui' : 'Non'}</td>
                        <td>{row.created_at ? format(new Date(row.created_at), 'dd/MM/yyyy', { locale: fr }) : '-'}</td>
                        <td>{row.nb_pets ?? 0}</td>
                        <td>{row.nb_likes_sent ?? 0}</td>
                        <td>{row.nb_matches ?? 0}</td>
                        <td>
                          <button className="btn-action btn-view" onClick={() => setSelectedUserDetail({ id: row.id })}>Voir</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {usersPagination.total > usersFilters.limit && (
                <div className="admin-pagination">
                  <button disabled={usersFilters.page === 1} onClick={() => setUsersFilters({ ...usersFilters, page: usersFilters.page - 1 })}>Précédent</button>
                  <span>Page {usersFilters.page} / {usersPagination.pages || 1}</span>
                  <button disabled={usersFilters.page >= (usersPagination.pages || 1)} onClick={() => setUsersFilters({ ...usersFilters, page: usersFilters.page + 1 })}>Suivant</button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'pets' && (
        <div className="admin-content">
          <div className="admin-filters">
            <input type="number" placeholder="User ID" value={petsFilters.user_id} onChange={(e) => setPetsFilters({ ...petsFilters, user_id: e.target.value, page: 1 })} style={{ width: '80px', marginRight: '0.5rem' }} />
            <select value={petsFilters.type} onChange={(e) => setPetsFilters({ ...petsFilters, type: e.target.value, page: 1 })}>
              <option value="">Type</option>
              <option value="dog">Chien</option>
              <option value="cat">Chat</option>
            </select>
            <input type="text" placeholder="Nom" value={petsFilters.search} onChange={(e) => setPetsFilters({ ...petsFilters, search: e.target.value, page: 1 })} style={{ marginLeft: '0.5rem' }} />
          </div>
          {petsLoading && <div className="admin-loading">Chargement...</div>}
          {petsError && <div className="admin-error">Erreur: {petsError.message}</div>}
          {!petsLoading && !petsError && petsData.length === 0 && <div className="admin-empty"><p>Aucun animal</p></div>}
          {!petsLoading && !petsError && petsData.length > 0 && (
            <>
              <div className="admin-table-container">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Nom</th>
                      <th>Type</th>
                      <th>Propriétaire</th>
                      <th>Actif</th>
                      <th>Matching</th>
                      <th>Créé le</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {petsData.map((row) => (
                      <tr key={row.id}>
                        <td>#{row.id}</td>
                        <td>{row.name}</td>
                        <td>{row.type}</td>
                        <td>{row.owner_email || `#${row.user_id}`}</td>
                        <td>{row.is_active ? 'Oui' : 'Non'}</td>
                        <td>{row.is_matching_active ? 'Oui' : 'Non'}</td>
                        <td>{row.created_at ? format(new Date(row.created_at), 'dd/MM/yyyy', { locale: fr }) : '-'}</td>
                        <td>
                          <button className="btn-action btn-view" onClick={() => setSelectedUserDetail({ id: row.user_id })}>Voir propriétaire</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {petsPagination.total > petsFilters.limit && (
                <div className="admin-pagination">
                  <button disabled={petsFilters.page === 1} onClick={() => setPetsFilters({ ...petsFilters, page: petsFilters.page - 1 })}>Précédent</button>
                  <span>Page {petsFilters.page} / {petsPagination.pages || 1}</span>
                  <button disabled={petsFilters.page >= (petsPagination.pages || 1)} onClick={() => setPetsFilters({ ...petsFilters, page: petsFilters.page + 1 })}>Suivant</button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'export' && (
        <div className="admin-content">
          <div className="admin-filters">
            <input type="date" value={exportDates.date_from} onChange={(e) => setExportDates({ ...exportDates, date_from: e.target.value })} />
            <input type="date" value={exportDates.date_to} onChange={(e) => setExportDates({ ...exportDates, date_to: e.target.value })} />
          </div>
          <p style={{ marginTop: '1rem' }}>Télécharger les exports CSV (optionnel : période ci-dessus).</p>
          <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
            <button className="btn btn-primary" onClick={async () => {
              try {
                const blob = await adminApi.exportUsers(exportDates.date_from || exportDates.date_to ? exportDates : {});
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a'); a.href = url; a.download = 'users_export.csv'; a.click(); URL.revokeObjectURL(url);
                toast.success('Export users téléchargé');
              } catch (e) { toast.error(e?.response?.data?.message || 'Erreur export'); }
            }}>Export utilisateurs</button>
            <button className="btn btn-primary" onClick={async () => {
              try {
                const blob = await adminApi.exportLikes(exportDates.date_from || exportDates.date_to ? exportDates : {});
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a'); a.href = url; a.download = 'likes_export.csv'; a.click(); URL.revokeObjectURL(url);
                toast.success('Export likes téléchargé');
              } catch (e) { toast.error(e?.response?.data?.message || 'Erreur export'); }
            }}>Export likes</button>
            <button className="btn btn-primary" onClick={async () => {
              try {
                const blob = await adminApi.exportAudit(exportDates.date_from || exportDates.date_to ? exportDates : {});
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a'); a.href = url; a.download = 'audit_export.csv'; a.click(); URL.revokeObjectURL(url);
                toast.success('Export audit téléchargé');
              } catch (e) { toast.error(e?.response?.data?.message || 'Erreur export'); }
            }}>Export audit</button>
          </div>
        </div>
      )}

      {activeTab === 'analytics' && (
        <div className="admin-content">
          <div className="admin-filters">
            <label>
              Du (date) :
              <input
                type="date"
                value={analyticsDateRange.start_date}
                onChange={(e) => setAnalyticsDateRange({ ...analyticsDateRange, start_date: e.target.value })}
              />
            </label>
            <label>
              Au (date) :
              <input
                type="date"
                value={analyticsDateRange.end_date}
                onChange={(e) => setAnalyticsDateRange({ ...analyticsDateRange, end_date: e.target.value })}
              />
            </label>
          </div>

          {analyticsLoading ? (
            <div className="admin-loading">Chargement des analytics...</div>
          ) : analyticsError ? (
            <div className="admin-error">Erreur lors du chargement des analytics</div>
          ) : (
            <div className="analytics-dashboard">
              {/* 🔥 ANALYTICS MODERNE : Cartes principales avec design sophistiqué */}
              <div className="analytics-grid">
                <div className="analytics-card analytics-card-primary">
                  <div className="analytics-card-icon">📊</div>
                  <div className="analytics-card-content">
                    <h3>Actions totales</h3>
                    <p className="analytics-number">{analyticsData.usage_stats?.total_actions?.toLocaleString('fr-FR') || 0}</p>
                    {analyticsData.usage_stats?.trends && (
                      <div className={`analytics-trend ${analyticsData.usage_stats.trends.direction}`}>
                        {analyticsData.usage_stats.trends.direction === 'up' ? '📈' : analyticsData.usage_stats.trends.direction === 'down' ? '📉' : '➡️'} 
                        {Math.abs(analyticsData.usage_stats.trends.growth_rate)}%
                      </div>
                    )}
                  </div>
                </div>
                <div className="analytics-card analytics-card-success">
                  <div className="analytics-card-icon">👥</div>
                  <div className="analytics-card-content">
                    <h3>Utilisateurs uniques</h3>
                    <p className="analytics-number">{analyticsData.usage_stats?.unique_users?.toLocaleString('fr-FR') || 0}</p>
                    <div className="analytics-subtitle">sur {analyticsData.user_activity?.total || 0} total</div>
                  </div>
                </div>
                <div className="analytics-card analytics-card-info">
                  <div className="analytics-card-icon">✅</div>
                  <div className="analytics-card-content">
                    <h3>Utilisateurs actifs</h3>
                    <p className="analytics-number">{analyticsData.user_activity?.active?.toLocaleString('fr-FR') || 0}</p>
                    <div className="analytics-subtitle">7 derniers jours</div>
                  </div>
                </div>
                <div className="analytics-card analytics-card-warning">
                  <div className="analytics-card-icon">⏸️</div>
                  <div className="analytics-card-content">
                    <h3>Utilisateurs inactifs</h3>
                    <p className="analytics-number">{analyticsData.user_activity?.inactive?.toLocaleString('fr-FR') || 0}</p>
                    <div className="analytics-subtitle">7 derniers jours</div>
                  </div>
                </div>
                <div className="analytics-card analytics-card-danger">
                  <div className="analytics-card-icon">⚠️</div>
                  <div className="analytics-card-content">
                    <h3>Taux d'erreurs</h3>
                    <p className="analytics-number">{analyticsData.usage_stats?.error_rate || 0}%</p>
                    <div className="analytics-subtitle">
                      {analyticsData.usage_stats?.error_rate < 1 ? 'Excellent' : 
                       analyticsData.usage_stats?.error_rate < 5 ? 'Bon' : 'À surveiller'}
                    </div>
                  </div>
                </div>
              </div>

              {Array.isArray(analyticsData.usage_stats?.funnel_steps) && analyticsData.usage_stats.funnel_steps.length > 0 && (
                <div className="analytics-section analytics-section-modern" style={{ marginTop: '1.5rem' }}>
                  <h3 className="analytics-section-title">Parcours / Où les gens s'arrêtent</h3>
                  <div className="admin-table-container">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Étape</th>
                          <th>Effectif</th>
                          <th>Drop-off (vs précédent)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analyticsData.usage_stats.funnel_steps.map((step) => (
                          <tr key={step.step}>
                            <td>{step.label}</td>
                            <td>{Number(step.count).toLocaleString('fr-FR')}</td>
                            <td>{step.drop_off_prev != null ? `-${Number(step.drop_off_prev).toLocaleString('fr-FR')}` : '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 🔥 ANALYTICS INTELLIGENT : Funnels de conversion */}
              {analyticsData.usage_stats?.funnels && (
                <div className="analytics-section analytics-section-modern">
                  <h3 className="analytics-section-title">
                    <span className="analytics-section-icon">🎯</span>
                    Funnels de conversion
                  </h3>
                  <div className="funnel-container">
                    <div className="funnel-step">
                      <div className="funnel-label">Inscriptions</div>
                      <div className="funnel-value">{analyticsData.usage_stats.funnels.registered}</div>
                      <div className="funnel-bar" style={{ width: '100%' }}></div>
                    </div>
                    <div className="funnel-arrow">↓</div>
                    <div className="funnel-step">
                      <div className="funnel-label">Avec likes</div>
                      <div className="funnel-value">{analyticsData.usage_stats.funnels.with_likes}</div>
                      <div className="funnel-percentage">{analyticsData.usage_stats.funnels.like_conversion}%</div>
                      <div className="funnel-bar" style={{ width: `${analyticsData.usage_stats.funnels.like_conversion}%` }}></div>
                    </div>
                    <div className="funnel-arrow">↓</div>
                    <div className="funnel-step">
                      <div className="funnel-label">Avec messages</div>
                      <div className="funnel-value">{analyticsData.usage_stats.funnels.with_messages}</div>
                      <div className="funnel-percentage">{analyticsData.usage_stats.funnels.message_conversion}%</div>
                      <div className="funnel-bar" style={{ width: `${analyticsData.usage_stats.funnels.message_conversion}%` }}></div>
                    </div>
                    <div className="funnel-arrow">↓</div>
                    <div className="funnel-step">
                      <div className="funnel-label">Avec activités</div>
                      <div className="funnel-value">{analyticsData.usage_stats.funnels.with_activities}</div>
                      <div className="funnel-percentage">{analyticsData.usage_stats.funnels.activity_conversion}%</div>
                      <div className="funnel-bar" style={{ width: `${analyticsData.usage_stats.funnels.activity_conversion}%` }}></div>
                    </div>
                  </div>
                </div>
              )}

              {/* 🔥 ANALYTICS INTELLIGENT : Taux de conversion */}
              {analyticsData.usage_stats?.conversion_rates && (
                <div className="analytics-section analytics-section-modern">
                  <h3 className="analytics-section-title">
                    <span className="analytics-section-icon">🔄</span>
                    Taux de conversion
                  </h3>
                  <div className="conversion-grid">
                    <div className="conversion-item">
                      <div className="conversion-label">Likes → Matches</div>
                      <div className="conversion-value">{analyticsData.usage_stats.conversion_rates.likes_to_matches}%</div>
                      <div className="conversion-detail">
                        {analyticsData.usage_stats.conversion_rates.total_matches} matches / {analyticsData.usage_stats.conversion_rates.total_likes} likes
                      </div>
                    </div>
                    <div className="conversion-item">
                      <div className="conversion-label">Matches → Messages</div>
                      <div className="conversion-value">{analyticsData.usage_stats.conversion_rates.matches_to_messages}%</div>
                      <div className="conversion-detail">
                        {analyticsData.usage_stats.conversion_rates.total_messages} messages / {analyticsData.usage_stats.conversion_rates.total_matches} matches
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 🔥 ANALYTICS INTELLIGENT : Heures de pointe */}
              {analyticsData.usage_stats?.peak_hours && analyticsData.usage_stats.peak_hours.length > 0 && (
                <div className="analytics-section analytics-section-modern">
                  <h3 className="analytics-section-title">
                    <span className="analytics-section-icon">⏰</span>
                    Heures de pointe
                  </h3>
                  <div className="peak-hours-chart">
                    {analyticsData.usage_stats.peak_hours.map((hour, idx) => {
                      const maxCount = Math.max(...analyticsData.usage_stats.peak_hours.map(h => h.count));
                      const percentage = (hour.count / maxCount) * 100;
                      return (
                        <div key={idx} className="peak-hour-item">
                          <div className="peak-hour-label">{hour.hour}h</div>
                          <div className="peak-hour-bar-container">
                            <div 
                              className="peak-hour-bar" 
                              style={{ width: `${percentage}%` }}
                              title={`${hour.count} actions`}
                            ></div>
                          </div>
                          <div className="peak-hour-value">{hour.count}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 🔥 ANALYTICS : Fonctionnalités les plus utilisées */}
              <div className="analytics-section analytics-section-modern">
                <h3 className="analytics-section-title">
                  <span className="analytics-section-icon">⭐</span>
                  Fonctionnalités les plus utilisées
                </h3>
                <div className="analytics-list">
                  {analyticsData.usage_stats?.top_features?.map((feature, idx) => (
                    <div key={idx} className="analytics-item">
                      <span className="analytics-label">{feature.action}</span>
                      <span className="analytics-value">
                        {feature.count?.toLocaleString('fr-FR')} 
                        {feature.percentage && ` (${feature.percentage}%)`}
                      </span>
                    </div>
                  )) || <p>Aucune donnée</p>}
                </div>
              </div>

              {/* 🔥 ANALYTICS : Actions par type */}
              <div className="analytics-section analytics-section-modern">
                <h3 className="analytics-section-title">
                  <span className="analytics-section-icon">📋</span>
                  Actions par type
                </h3>
                <div className="analytics-list">
                  {analyticsData.usage_stats?.actions_by_type?.slice(0, 10).map((action, idx) => (
                    <div key={idx} className="analytics-item">
                      <span className="analytics-label">{action.action}</span>
                      <span className="analytics-value">{action.count?.toLocaleString('fr-FR')}</span>
                    </div>
                  )) || <p>Aucune donnée</p>}
                </div>
              </div>

              {/* 🔥 ANALYTICS : Erreurs fréquentes */}
              {/* HOTFIX 2025-12-11: Erreurs fréquentes (exclure rate_limit_429 des métriques normales) */}
              {analyticsData.frequent_errors && (
                <div className="analytics-section analytics-section-modern">
                  <h3 className="analytics-section-title">
                    <span className="analytics-section-icon">⚠️</span>
                    Erreurs fréquentes
                  </h3>
                  <div className="analytics-list">
                    {analyticsData.frequent_errors.normal_errors && analyticsData.frequent_errors.normal_errors.length > 0 && (
                      analyticsData.frequent_errors.normal_errors.map((error, idx) => (
                        <div key={idx} className="analytics-item analytics-error">
                          <span className="analytics-label">{error.action}</span>
                          <span className="analytics-value">{error.count} occurrences</span>
                        </div>
                      ))
                    )}
                    {analyticsData.frequent_errors.rate_limit_429 && (
                      <div className="analytics-item analytics-error analytics-rate-limit">
                        <span className="analytics-label">Rate Limit 429</span>
                        <span className="analytics-value">{analyticsData.frequent_errors.rate_limit_429.count} occurrences</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
              
              {/* HOTFIX 2025-12-11: Tendances 429 */}
              {analyticsData.usage_stats?.rate_limit_429_trends && analyticsData.usage_stats.rate_limit_429_trends.length > 0 && (
                <div className="analytics-section analytics-section-modern">
                  <h3 className="analytics-section-title">
                    <span className="analytics-section-icon">🚦</span>
                    Tendances Rate Limit 429
                    <span className="analytics-badge">Total: {analyticsData.usage_stats.rate_limit_429_total || 0}</span>
                  </h3>
                  <div className="analytics-list">
                    {analyticsData.usage_stats.rate_limit_429_trends.map((trend, idx) => {
                      const maxCount = Math.max(...analyticsData.usage_stats.rate_limit_429_trends.map(t => t.count));
                      return (
                        <div key={idx} className="analytics-item">
                          <span className="analytics-label">{new Date(trend.date).toLocaleDateString('fr-FR')}</span>
                          <div className="analytics-bar-container">
                            <div 
                              className="analytics-bar analytics-bar-warning" 
                              style={{ width: `${maxCount > 0 ? (trend.count / maxCount) * 100 : 0}%` }}
                            ></div>
                            <span className="analytics-value">{trend.count}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="analytics-section">
                <h3>Fonctionnalités les plus utilisées</h3>
                <div className="analytics-list">
                  {analyticsData.usage_stats?.top_features?.map((feature, idx) => (
                    <div key={idx} className="analytics-item">
                      <span className="analytics-label">{feature.action}</span>
                      <span className="analytics-value">{feature.count}</span>
                    </div>
                  )) || <p>Aucune donnée</p>}
                </div>
              </div>

              <div className="analytics-section">
                <h3>Actions par type</h3>
                <div className="analytics-list">
                  {analyticsData.usage_stats?.actions_by_type?.slice(0, 10).map((action, idx) => (
                    <div key={idx} className="analytics-item">
                      <span className="analytics-label">{action.action}</span>
                      <span className="analytics-value">{action.count}</span>
                    </div>
                  )) || <p>Aucune donnée</p>}
                </div>
              </div>

              {/* HOTFIX 2025-12-11: Erreurs fréquentes (version legacy, garder pour compatibilité) */}
              {analyticsData.frequent_errors && (
                <div className="analytics-section">
                  <h3>Erreurs fréquentes</h3>
                  <div className="analytics-list">
                    {analyticsData.frequent_errors.normal_errors && analyticsData.frequent_errors.normal_errors.length > 0 && (
                      analyticsData.frequent_errors.normal_errors.map((error, idx) => (
                        <div key={idx} className="analytics-item analytics-error">
                          <span className="analytics-label">{error.action}</span>
                          <span className="analytics-value">{error.count} occurrences</span>
                        </div>
                      ))
                    )}
                    {analyticsData.frequent_errors.rate_limit_429 && (
                      <div className="analytics-item analytics-error analytics-rate-limit">
                        <span className="analytics-label">Rate Limit 429</span>
                        <span className="analytics-value">{analyticsData.frequent_errors.rate_limit_429.count} occurrences</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'logs' && (
        <div className="admin-content">
          <div className="admin-filters logs-filters">
            <label>
              Date :
              <select
                value={logsFilters.date}
                onChange={(e) => setLogsFilters({ ...logsFilters, date: e.target.value })}
              >
                {availableDates.length > 0 ? (
                  availableDates.map((date) => (
                    <option key={date} value={date}>
                      {new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                    </option>
                  ))
                ) : (
                  <option value={logsFilters.date}>
                    {new Date(logsFilters.date).toLocaleDateString('fr-FR')}
                  </option>
                )}
              </select>
            </label>
            <label>
              Niveau :
              <select
                value={logsFilters.level}
                onChange={(e) => setLogsFilters({ ...logsFilters, level: e.target.value })}
              >
                <option value="">Tous</option>
                <option value="ERROR">❌ ERROR</option>
                <option value="WARNING">⚠️ WARNING</option>
                <option value="INFO">ℹ️ INFO</option>
                <option value="DEBUG">🔍 DEBUG</option>
              </select>
            </label>
            <label>
              Recherche :
              <input
                type="text"
                placeholder="Rechercher dans les logs..."
                value={logsFilters.search}
                onChange={(e) => setLogsFilters({ ...logsFilters, search: e.target.value })}
              />
            </label>
            <label>
              Limite :
              <select
                value={logsFilters.limit}
                onChange={(e) => setLogsFilters({ ...logsFilters, limit: parseInt(e.target.value) })}
              >
                <option value="100">100</option>
                <option value="500">500</option>
                <option value="1000">1000</option>
                <option value="5000">5000</option>
              </select>
            </label>
          </div>

          {logsLoading ? (
            <div className="admin-loading">Chargement des logs...</div>
          ) : logsError ? (
            <div className="admin-error">Erreur lors du chargement des logs : {logsError.message}</div>
          ) : (
            <div className="logs-container">
              <div className="logs-header">
                <h3>Logs du {new Date(logsFilters.date).toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</h3>
                <span className="logs-count">{logs.length} entrée{logs.length > 1 ? 's' : ''}</span>
              </div>
              {logs.length === 0 ? (
                <div className="logs-empty">
                  <p>📭 Aucun log trouvé pour cette date</p>
                  {!logsData.file_exists && (
                    <p className="logs-hint">Le fichier de log n'existe pas encore pour cette date.</p>
                  )}
                </div>
              ) : (
                <div className="logs-list">
                  {logs.map((log, idx) => (
                    <div key={idx} className={`log-entry log-${log.level.toLowerCase()}`}>
                      <div className="log-header">
                        <span className="log-timestamp">{log.timestamp}</span>
                        <span className={`log-level log-level-${log.level.toLowerCase()}`}>
                          {log.level === 'ERROR' && '❌'}
                          {log.level === 'WARNING' && '⚠️'}
                          {log.level === 'INFO' && 'ℹ️'}
                          {log.level === 'DEBUG' && '🔍'}
                          {log.level}
                        </span>
                      </div>
                      <div className="log-message">{log.message}</div>
                      {log.context && (
                        <details className="log-context">
                          <summary>Contexte</summary>
                          <pre>{JSON.stringify(log.context, null, 2)}</pre>
                        </details>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'monitoring' && (
        <div className="admin-content">
          <div className="admin-filters monitoring-filters">
            <label>
              Du :
              <input
                type="date"
                value={monitoringFilters.start_date}
                onChange={(e) =>
                  setMonitoringFilters({ ...monitoringFilters, start_date: e.target.value })
                }
              />
            </label>
            <label>
              Au :
              <input
                type="date"
                value={monitoringFilters.end_date}
                onChange={(e) =>
                  setMonitoringFilters({ ...monitoringFilters, end_date: e.target.value })
                }
              />
            </label>
            <label>
              Jours pour stats erreurs :
              <input
                type="number"
                min="1"
                max="90"
                value={monitoringFilters.error_days}
                onChange={(e) =>
                  setMonitoringFilters({
                    ...monitoringFilters,
                    error_days: parseInt(e.target.value) || 7,
                  })
                }
              />
            </label>
            <label>
              Type d'erreur :
              <input
                type="text"
                placeholder="ex: stripe_api_error"
                value={monitoringFilters.error_type}
                onChange={(e) =>
                  setMonitoringFilters({ ...monitoringFilters, error_type: e.target.value })
                }
              />
            </label>
          </div>

          {monitoringLoading ? (
            <div className="admin-loading">Chargement du monitoring paiements...</div>
          ) : monitoringError ? (
            <div className="admin-error">
              Erreur lors du chargement du monitoring paiements.
            </div>
          ) : (
            <div className="monitoring-dashboard">
              <div className="analytics-grid">
                <div className="analytics-card analytics-card-primary">
                  <div className="analytics-card-icon">💶</div>
                  <div className="analytics-card-content">
                    <h3>Conversions</h3>
                    <p className="analytics-number">
                      {monitoringData.conversions?.total_conversions ?? 0}
                    </p>
                    <div className="analytics-subtitle">
                      Montant total :{' '}
                      {(monitoringData.conversions?.total_amount ?? 0).toLocaleString('fr-FR', {
                        style: 'currency',
                        currency: 'EUR',
                      })}
                    </div>
                  </div>
                </div>
                <div className="analytics-card analytics-card-warning">
                  <div className="analytics-card-icon">🧾</div>
                  <div className="analytics-card-content">
                    <h3>Annulations</h3>
                    <p className="analytics-number">
                      {monitoringData.cancellations?.total_cancellations ?? 0}
                    </p>
                    <div className="analytics-subtitle">
                      Dont Premium : {monitoringData.cancellations?.premium ?? 0}
                    </div>
                  </div>
                </div>
                <div className="analytics-card analytics-card-danger">
                  <div className="analytics-card-icon">⚠️</div>
                  <div className="analytics-card-content">
                    <h3>Erreurs de paiement</h3>
                    <p className="analytics-number">
                      {monitoringData.paymentErrorStats?.total_errors ?? 0}
                    </p>
                    <div className="analytics-subtitle">
                      Derniers {monitoringFilters.error_days} jours
                    </div>
                  </div>
                </div>
              </div>

              <div className="analytics-section analytics-section-modern">
                <h3 className="analytics-section-title">
                  <span className="analytics-section-icon">📉</span>
                  Erreurs de paiement récentes
                </h3>
                <div className="analytics-list">
                  {Array.isArray(monitoringData.paymentErrors) &&
                  monitoringData.paymentErrors.length > 0 ? (
                    monitoringData.paymentErrors.map((err, idx) => (
                      <div key={idx} className="analytics-item analytics-error">
                        <span className="analytics-label">
                          {err.error_type || 'inconnue'}
                        </span>
                        <span className="analytics-value">
                          {err.error_message || ''}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p>Aucune erreur de paiement récente.</p>
                  )}
                </div>
              </div>

              {Array.isArray(monitoringData.paymentErrorStats?.by_type) &&
                monitoringData.paymentErrorStats.by_type.length > 0 && (
                  <div className="analytics-section analytics-section-modern">
                    <h3 className="analytics-section-title">
                      <span className="analytics-section-icon">📊</span>
                      Erreurs par type
                    </h3>
                    <div className="analytics-list">
                      {monitoringData.paymentErrorStats.by_type.map((item, idx) => (
                        <div key={idx} className="analytics-item">
                          <span className="analytics-label">{item.error_type}</span>
                          <span className="analytics-value">
                            {item.count} occurrence{item.count > 1 ? 's' : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'subscription' && (
        <div className="admin-content">
          <div className="admin-filters">
            <label>
              ID utilisateur :
              <input
                type="number"
                min="1"
                value={subscriptionUserId}
                onChange={(e) => setSubscriptionUserId(e.target.value)}
                placeholder="ex. 42"
                style={{ marginLeft: '0.5rem', width: '100px' }}
              />
            </label>
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                const id = subscriptionUserId.trim() ? Number(subscriptionUserId) : null;
                if (!id || id < 1) {
                  toast.error('Saisissez un ID utilisateur valide');
                  return;
                }
                setSubscriptionLoading(true);
                setSubscriptionLoadError(null);
                try {
                  const [subRes, limitsRes] = await Promise.all([
                    adminApi.getUserSubscription(id),
                    adminApi.getUserLimitOverrides(id),
                  ]);
                  const subData = subRes?.data ?? subRes;
                  const limitsData = limitsRes?.data ?? limitsRes;
                  setSubscriptionTargetId(id);
                  setSubscriptionData(subData);
                  setLimitsOverrides(limitsData);
                  const overridesList = limitsData?.overrides || [];
                  const form = {};
                  overridesList.forEach(({ limit_key, limit_value }) => {
                    form[limit_key] = limit_value;
                  });
                  setLimitsForm(form);
                } catch (err) {
                  setSubscriptionLoadError(err.response?.data?.message || err.message || 'Erreur chargement');
                  setSubscriptionData(null);
                  setLimitsOverrides(null);
                } finally {
                  setSubscriptionLoading(false);
                }
              }}
            >
              Charger
            </button>
          </div>

          {subscriptionLoading && <div className="admin-loading">Chargement...</div>}
          {subscriptionLoadError && (
            <div className="admin-error" style={{ marginTop: '1rem' }}>
              {subscriptionLoadError}
            </div>
          )}

          {!subscriptionLoading && subscriptionData && subscriptionTargetId && (
            <>
              <div className="analytics-section analytics-section-modern" style={{ marginTop: '1.5rem' }}>
                <h3 className="analytics-section-title">Plan actuel</h3>
                <p>
                  Utilisateur <strong>#{subscriptionTargetId}</strong> — Plan :{' '}
                  <strong>{subscriptionData.plan_type || 'free'}</strong>
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' }}>
                  <select
                    id="admin-plan-select"
                    value={subscriptionData.plan_type || 'free'}
                    onChange={(e) =>
                      setSubscriptionData((prev) => ({ ...prev, plan_type: e.target.value }))
                    }
                  >
                    <option value="free">Gratuit</option>
                    <option value="premium">Premium</option>
                    <option value="breeder">Breeder</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      const plan = subscriptionData.plan_type || 'free';
                      updateSubscriptionMutation.mutate({
                        userId: subscriptionTargetId,
                        plan_type: plan,
                      });
                    }}
                    disabled={updateSubscriptionMutation.isPending}
                  >
                    Appliquer le plan
                  </button>
                </div>
              </div>

              <div className="analytics-section analytics-section-modern" style={{ marginTop: '1.5rem' }}>
                <h3 className="analytics-section-title">Limites personnalisées</h3>
                <p className="admin-subtitle">
                  Laisser vide pour utiliser la valeur du plan. -1 = illimité pour les nombres.
                </p>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                    gap: '1rem',
                    marginTop: '1rem',
                  }}
                >
                  {[
                    { key: 'swipes', label: 'Swipes / jour' },
                    { key: 'likes', label: 'Likes / jour' },
                    { key: 'photos_per_pet', label: 'Photos par animal' },
                    { key: 'pets_per_account', label: 'Animaux par compte' },
                    { key: 'activities_created_per_week', label: 'Activités créées / semaine' },
                    { key: 'activities_created_per_month', label: 'Activités créées / mois' },
                    { key: 'rewinds_per_day', label: 'Rewinds / jour' },
                    { key: 'search_radius_km', label: 'Rayon recherche (km)' },
                  ].map(({ key, label }) => (
                    <label key={key}>
                      {label}
                      <input
                        type="number"
                        min="-1"
                        value={limitsForm[key] ?? ''}
                        onChange={(e) =>
                          setLimitsForm((prev) => ({
                            ...prev,
                            [key]: e.target.value === '' ? '' : e.target.value,
                          }))
                        }
                        placeholder="Plan par défaut"
                        style={{ display: 'block', marginTop: '0.25rem', width: '100%' }}
                      />
                    </label>
                  ))}
                  {[
                    { key: 'can_see_who_liked', label: 'Voir qui m\'a liké' },
                    { key: 'can_use_advanced_filters', label: 'Filtres avancés' },
                    { key: 'can_see_statistics', label: 'Voir statistiques' },
                  ].map(({ key, label }) => (
                    <label key={key} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <input
                        type="checkbox"
                        checked={limitsForm[key] === '1' || limitsForm[key] === true}
                        onChange={(e) =>
                          setLimitsForm((prev) => ({
                            ...prev,
                            [key]: e.target.checked ? '1' : '0',
                          }))
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ marginTop: '1rem' }}
                  onClick={() => {
                    const payload = {};
                    const numKeys = [
                      'swipes',
                      'likes',
                      'photos_per_pet',
                      'pets_per_account',
                      'activities_created_per_week',
                      'activities_created_per_month',
                      'rewinds_per_day',
                      'search_radius_km',
                    ];
                    const boolKeys = ['can_see_who_liked', 'can_use_advanced_filters', 'can_see_statistics'];
                    numKeys.forEach((k) => {
                      if (limitsForm[k] !== undefined && limitsForm[k] !== '') {
                        const v = Number(limitsForm[k]);
                        payload[k] = isNaN(v) ? null : v;
                      } else {
                        payload[k] = null;
                      }
                    });
                    boolKeys.forEach((k) => {
                      if (limitsForm[k] !== undefined && limitsForm[k] !== '') {
                        payload[k] = limitsForm[k] === '1' || limitsForm[k] === true;
                      } else {
                        payload[k] = null;
                      }
                    });
                    updateLimitsMutation.mutate({
                      userId: subscriptionTargetId,
                      body: payload,
                    });
                  }}
                  disabled={updateLimitsMutation.isPending}
                >
                  Enregistrer les limites
                </button>
              </div>
            </>
          )}

          {!subscriptionLoading && !subscriptionData && !subscriptionLoadError && subscriptionTargetId === null && (
            <p style={{ marginTop: '1rem', color: 'var(--text-muted, #666)' }}>
              Saisissez un ID utilisateur et cliquez sur Charger pour gérer son plan et ses limites.
            </p>
          )}
        </div>
      )}

      {selectedUserDetail?.id && (
        <div className="admin-modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setSelectedUserDetail(null)}>
          <div className="admin-modal" style={{ background: 'white', borderRadius: 12, maxWidth: 700, maxHeight: '90vh', overflow: 'auto', padding: '1.5rem' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2>Fiche utilisateur #{selectedUserDetail.id}</h2>
              <button type="button" className="btn btn-ghost" onClick={() => setSelectedUserDetail(null)}>Fermer</button>
            </div>
            {userDetailLoading && <div className="admin-loading">Chargement...</div>}
            {userDetailData?.data && (() => {
              const d = userDetailData.data;
              const u = d.user || {};
              return (
                <div>
                  <section style={{ marginBottom: '1rem' }}>
                    <h4>Profil</h4>
                    <p>Email: {u.email} | Nom: {u.first_name} {u.last_name} | Rôle: {u.role} | Actif: {u.is_active ? 'Oui' : 'Non'} | Vérifié: {u.is_verified ? 'Oui' : 'Non'}</p>
                    <p>Créé: {u.created_at ? format(new Date(u.created_at), 'dd/MM/yyyy', { locale: fr }) : '-'} | Dernière activité: {u.last_activity_at ? format(new Date(u.last_activity_at), 'dd/MM/yyyy HH:mm', { locale: fr }) : '-'}</p>
                  </section>
                  <section style={{ marginBottom: '1rem' }}>
                    <h4>Animaux</h4>
                    {(d.pets && d.pets.length) ? d.pets.map((p) => <span key={p.id} style={{ marginRight: '0.5rem' }}>{p.name} (#{p.id})</span>) : 'Aucun'}
                  </section>
                  <section style={{ marginBottom: '1rem' }}>
                    <h4>Localisation</h4>
                    <p>{d.location ? `${d.location.city || ''} ${d.location.country || ''}`.trim() || '-' : '-'}</p>
                  </section>
                  <section style={{ marginBottom: '1rem' }}>
                    <h4>Abonnement</h4>
                    <p>{d.subscription ? d.subscription.plan_type : 'free'}</p>
                  </section>
                  <section style={{ marginBottom: '1rem' }}>
                    <h4>Likes envoyés</h4>
                    <p>{(d.likes_sent && d.likes_sent.length) ? d.likes_sent.length : 0} (50 derniers)</p>
                  </section>
                  <section style={{ marginBottom: '1rem' }}>
                    <h4>Likes reçus</h4>
                    <p>{(d.likes_received && d.likes_received.length) ? d.likes_received.length : 0}</p>
                  </section>
                  <section style={{ marginBottom: '1rem' }}>
                    <h4>Matches</h4>
                    <p>{(d.matches && d.matches.length) ? d.matches.length : 0}</p>
                  </section>
                  <section style={{ marginBottom: '1rem' }}>
                    <h4>Timeline (audit)</h4>
                    <p>{(d.timeline && d.timeline.length) ? d.timeline.length : 0} derniers événements</p>
                  </section>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};

export default Admin;


