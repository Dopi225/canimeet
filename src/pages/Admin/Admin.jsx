import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../store/authStore';
import { adminApi } from '../../services/api';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import toast from 'react-hot-toast';
import './Admin.scss';

const Admin = () => {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('reports');
  const [reportFilters, setReportFilters] = useState({
    status: '',
    page: 1,
    limit: 20,
  });
  const [auditFilters, setAuditFilters] = useState({
    action: '',
    page: 1,
    limit: 50,
  });
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

  // Vérifier que l'utilisateur est admin
  if (!user || user.role !== 'admin') {
    return (
      <div className="admin-container">
        <div className="admin-error">
          <h2>Accès refusé</h2>
          <p>Vous devez être administrateur pour accéder à cette page.</p>
        </div>
      </div>
    );
  }

  // Query pour les signalements
  const {
    data: reportsResponse,
    isLoading: reportsLoading,
    error: reportsError,
  } = useQuery({
    queryKey: ['admin-reports', reportFilters],
    queryFn: () => adminApi.getReports(reportFilters),
    enabled: activeTab === 'reports',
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
    enabled: activeTab === 'audit',
  });

  const auditData = auditResponse?.data || [];
  const auditPagination = auditResponse?.pagination || { total: 0, page: 1, limit: 50 };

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
    if (window.confirm(`Êtes-vous sûr de vouloir ${action === 'resolve' ? 'résoudre' : action === 'reject' ? 'rejeter' : 'assigner'} ce signalement ?`)) {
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

  const handleAdminUserAction = (report, type) => {
    if (!report.reported_user_id) return;
    const label =
      type === 'disable'
        ? 'désactiver ce compte utilisateur'
        : type === 'verify'
        ? 'marquer ce compte comme vérifié'
        : 'annuler la vérification de ce compte';
    if (window.confirm(`Êtes-vous sûr de vouloir ${label} ?`)) {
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
    if (window.confirm('Êtes-vous sûr de vouloir désactiver cet animal ?')) {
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
              Erreur lors du chargement des signalements
            </div>
          )}

          {reportsData.length > 0 && (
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
                                toast.info(`Détails du signalement #${report.id}`);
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
              type="text"
              placeholder="Filtrer par action..."
              value={auditFilters.action}
              onChange={(e) => setAuditFilters({ ...auditFilters, action: e.target.value, page: 1 })}
            />
          </div>

          {auditLoading && <div className="admin-loading">Chargement...</div>}
          {auditError && (
            <div className="admin-error">
              Erreur lors du chargement des logs d'audit
            </div>
          )}

          {auditData.length > 0 && (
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
    </div>
  );
};

export default Admin;

