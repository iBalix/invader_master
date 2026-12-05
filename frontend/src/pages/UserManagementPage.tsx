/**
 * Page Gestion des users (admin only)
 */

import { useState, useEffect } from 'react';
import { MoreVertical, Loader, X, UserPlus, Save, Shield, KeyRound } from 'lucide-react';
import { api } from '../lib/api';
import { usePermissions, ALL_PAGES } from '../hooks/usePermissions';
import type { UserProfile, Role } from '../types';
import toast from 'react-hot-toast';

const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin',
  salarie: 'Salarié',
  externe: 'Externe',
};

export default function UserManagementPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  // Position ecran du menu ⋮ : rendu en `fixed` pour ne pas etre coupe par
  // l'overflow-hidden du tableau (dernieres lignes). S'ouvre vers le haut s'il
  // n'y a pas la place en dessous.
  const [dropdownPos, setDropdownPos] = useState<{ top?: number; bottom?: number; right: number }>({ right: 0 });

  useEffect(() => {
    if (!openDropdown) return;
    const close = () => setOpenDropdown(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [openDropdown]);
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState<Role>('salarie');
  const [formName, setFormName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [passwordUser, setPasswordUser] = useState<UserProfile | null>(null);

  const loadUsers = async () => {
    try {
      const { data } = await api.get<{ status: string; users: UserProfile[] }>('/api/users');
      if (data.status === 'success') setUsers(data.users);
    } catch (err) {
      toast.error('Erreur lors du chargement des utilisateurs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const openCreate = () => {
    setModalMode('create');
    setCurrentUser(null);
    setFormEmail('');
    setFormPassword('');
    setFormRole('salarie');
    setFormName('');
    setShowModal(true);
  };

  const openEdit = (user: UserProfile) => {
    setModalMode('edit');
    setCurrentUser(user);
    setFormEmail(user.email);
    setFormPassword('');
    setFormRole(user.role);
    setFormName(user.display_name ?? '');
    setShowModal(true);
    setOpenDropdown(null);
  };

  const closeModal = () => {
    setShowModal(false);
    setCurrentUser(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (modalMode === 'create') {
        await api.post('/api/users', { email: formEmail, password: formPassword, role: formRole, display_name: formName });
        toast.success('Utilisateur créé');
      } else if (currentUser) {
        await api.put(`/api/users/${currentUser.id}`, { role: formRole, display_name: formName });
        toast.success('Utilisateur mis à jour');
      }
      closeModal();
      loadUsers();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Erreur';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (user: UserProfile) => {
    if (!window.confirm(`Supprimer l'utilisateur ${user.email} ?`)) return;
    setOpenDropdown(null);
    try {
      await api.delete(`/api/users/${user.id}`);
      toast.success('Utilisateur supprimé');
      loadUsers();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Erreur';
      toast.error(msg);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader className="w-8 h-8 animate-spin text-primary-500" />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Gestion des users</h1>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center gap-2 px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600"
        >
          <UserPlus className="w-4 h-4" />
          Ajouter un user
        </button>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Prénom</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Email</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Rôle</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Créé le</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {users.map((user) => (
              <tr key={user.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 text-sm font-medium text-gray-900">
                  {user.display_name || <span className="text-gray-400 font-normal">—</span>}
                </td>
                <td className="px-6 py-4 text-sm text-gray-900">{user.email}</td>
                <td className="px-6 py-4">
                  <span className="inline-flex px-2 py-1 text-xs font-medium rounded bg-gray-100 text-gray-800">
                    {ROLE_LABELS[user.role]}
                  </span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-500">
                  {new Date(user.created_at).toLocaleDateString('fr-FR')}
                </td>
                <td className="px-6 py-4 text-right relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      if (openDropdown === user.id) {
                        setOpenDropdown(null);
                        return;
                      }
                      const r = e.currentTarget.getBoundingClientRect();
                      const right = window.innerWidth - r.right;
                      const MENU_H = 140;
                      setDropdownPos(
                        window.innerHeight - r.bottom < MENU_H + 8
                          ? { bottom: window.innerHeight - r.top + 4, right }
                          : { top: r.bottom + 4, right },
                      );
                      setOpenDropdown(user.id);
                    }}
                    className="p-2 rounded hover:bg-gray-200"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                  {openDropdown === user.id && (
                    <>
                    <div className="fixed inset-0 z-40" onClick={() => setOpenDropdown(null)} />
                    <div
                      className="fixed py-1 w-52 bg-white rounded-lg shadow-lg border border-gray-200 z-50 text-left"
                      style={dropdownPos}
                    >
                      <button
                        type="button"
                        onClick={() => openEdit(user)}
                        className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
                      >
                        Modifier
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordUser(user);
                          setOpenDropdown(null);
                        }}
                        className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
                      >
                        Changer le mot de passe
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(user)}
                        className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                      >
                        Supprimer
                      </button>
                    </div>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <RolePermissionsSection />

      {passwordUser && <PasswordModal user={passwordUser} onClose={() => setPasswordUser(null)} />}

      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-semibold text-gray-900">
                {modalMode === 'create' ? 'Ajouter un user' : "Modifier l'utilisateur"}
              </h2>
              <button type="button" onClick={closeModal} className="p-2 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  required
                  disabled={modalMode === 'edit'}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg disabled:bg-gray-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Prénom{' '}
                  {formRole === 'externe' ? (
                    <span className="text-red-500">*</span>
                  ) : (
                    <span className="text-gray-400 font-normal">(facultatif)</span>
                  )}
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  required={formRole === 'externe'}
                  placeholder="Ex. Adrian"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                />
                {formRole === 'externe' && (
                  <p className="text-xs text-gray-500 mt-1">Affiché aux autres animateurs dans « Events à animer ».</p>
                )}
              </div>
              {modalMode === 'create' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Mot de passe</label>
                  <input
                    type="password"
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    required
                    minLength={6}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Rôle</label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as Role)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                >
                  <option value="admin">Admin</option>
                  <option value="salarie">Salarié</option>
                  <option value="externe">Externe</option>
                </select>
              </div>
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  className="flex-1 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-50"
                >
                  {submitting ? 'Envoi...' : modalMode === 'create' ? 'Créer' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function PasswordModal({ user, onClose }: { user: UserProfile; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      toast.error('Les deux mots de passe ne correspondent pas');
      return;
    }
    setSaving(true);
    try {
      await api.put(`/api/users/${user.id}/password`, { password });
      toast.success('Mot de passe modifié');
      onClose();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Erreur';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-primary-500" />
            Changer le mot de passe
          </h2>
          <button type="button" onClick={onClose} className="p-2 hover:bg-gray-100 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm text-gray-500 mb-5">
          {user.display_name ? `${user.display_name} · ` : ''}
          {user.email}
        </p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nouveau mot de passe</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoFocus
              autoComplete="new-password"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Confirmer</label>
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={6}
              autoComplete="new-password"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <p className="text-xs text-gray-500">6 caractères minimum. À transmettre à la personne : elle se connecte ensuite avec.</p>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-50"
            >
              {saving ? 'Envoi...' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const EDITABLE_ROLES: Role[] = ['salarie', 'externe'];

function RolePermissionsSection() {
  const { permissions, reload } = usePermissions();
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft({
      salarie: [...(permissions.salarie ?? [])],
      externe: [...(permissions.externe ?? [])],
    });
  }, [permissions]);

  const toggle = (role: string, pageKey: string) => {
    setDraft((prev) => {
      const list = prev[role] ?? [];
      const next = list.includes(pageKey) ? list.filter((k) => k !== pageKey) : [...list, pageKey];
      return { ...prev, [role]: next };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      for (const role of EDITABLE_ROLES) {
        await api.put(`/api/role-permissions/${role}`, { pages: draft[role] ?? [] });
      }
      await reload();
      toast.success('Permissions enregistrées');
    } catch {
      toast.error('Erreur lors de la sauvegarde des permissions');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-10">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-primary-500" />
          <h2 className="text-lg font-semibold text-gray-900">Permissions par rôle</h2>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Enregistrement...' : 'Enregistrer'}
        </button>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Page</th>
              <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase">Admin</th>
              <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase">Salarié</th>
              <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase">Externe</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {ALL_PAGES.map((page) => (
              <tr key={page.key} className="hover:bg-gray-50">
                <td className="px-6 py-3 text-sm text-gray-900">{page.label}</td>
                <td className="px-6 py-3 text-center">
                  <input type="checkbox" checked disabled className="w-4 h-4 rounded accent-primary-500" />
                </td>
                {EDITABLE_ROLES.map((role) => (
                  <td key={role} className="px-6 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={(draft[role] ?? []).includes(page.key)}
                      onChange={() => toggle(role, page.key)}
                      className="w-4 h-4 rounded accent-primary-500 cursor-pointer"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
