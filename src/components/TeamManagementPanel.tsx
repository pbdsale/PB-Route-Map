import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Power,
  Shield,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AuthUser, UserRole } from '../types/auth';
import {
  createTeamUser,
  deleteTeamUser,
  fetchTeamUsers,
  updateTeamUser,
} from '../services/apiClient';

interface TeamManagementPanelProps {
  currentUser: AuthUser;
  availableReps: string[];
  onToast: (msg: string) => void;
}

export const TeamManagementPanel: React.FC<TeamManagementPanelProps> = ({
  currentUser,
  onToast,
}) => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('viewer');
  const [savingNew, setSavingNew] = useState(false);

  // Inline Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('viewer');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchTeamUsers();
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load team accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingNew(true);
    try {
      const created = await createTeamUser({
        username,
        password,
        displayName: displayName.trim() || username.trim(),
        role,
        repName: '',
      });
      setUsers((prev) => [created, ...prev]);
      setUsername('');
      setDisplayName('');
      setPassword('');
      setRole('viewer');
      setShowAddForm(false);
      onToast(`Created ${created.role === 'admin' ? 'Admin' : 'Viewer'} "${created.username}"`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setSavingNew(false);
    }
  };

  const startEdit = (u: AuthUser) => {
    setEditingId(u.id);
    setEditDisplayName(u.displayName);
    setEditRole(u.role);
    setEditNewPassword('');
    setError(null);
  };

  const handleSaveEdit = async (userId: string) => {
    setError(null);
    setSavingEdit(true);
    try {
      const updated = await updateTeamUser(userId, {
        displayName: editDisplayName.trim(),
        role: editRole,
        repName: '',
        ...(editNewPassword.trim() ? { password: editNewPassword } : {}),
      });
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      setEditingId(null);
      onToast(`Updated account "${updated.username}"`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (u: AuthUser) => {
    setError(null);
    try {
      const updated = await updateTeamUser(u.id, { active: !u.active });
      setUsers((prev) => prev.map((item) => (item.id === u.id ? updated : item)));
      onToast(
        updated.active ? `Activated "${updated.username}"` : `Disabled "${updated.username}"`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleDelete = async (u: AuthUser) => {
    setError(null);
    try {
      await deleteTeamUser(u.id);
      setUsers((prev) => prev.filter((item) => item.id !== u.id));
      onToast(`Removed user "${u.username}"`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    }
  };

  return (
    <div className="p-3.5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs text-slate-600">
          <span className="font-semibold text-slate-900 tabular-nums">{users.length}</span>{' '}
          Registered Account{users.length === 1 ? '' : 's'}
        </div>
        <button
          type="button"
          onClick={() => {
            setShowAddForm((v) => !v);
            setError(null);
          }}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          New User
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
        >
          {error}
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5"
        >
          <div className="text-xs font-semibold text-slate-900">Create Team Login</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Username *
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={32}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. director"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Password *
              </label>
              <input
                type="password"
                required
                minLength={6}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 6 chars"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="viewer">Viewer (Read-Only)</option>
                <option value="admin">Admin (Full Edit)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Display Name
              </label>
              <input
                type="text"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Company Director"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingNew}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {savingNew && <Loader2 className="w-3 h-3 animate-spin" />}
              Create Account
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          <span>Loading team accounts...</span>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white overflow-hidden">
          {users.map((u) => {
            const isSelf = u.id === currentUser.id;
            const isEditing = editingId === u.id;
            return (
              <div key={u.id} className="p-3 space-y-2">
                {isEditing ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 font-mono">
                        @{u.username}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1 text-slate-400 hover:text-slate-700"
                        aria-label="Cancel editing"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editDisplayName}
                        onChange={(e) => setEditDisplayName(e.target.value)}
                        placeholder="Display name"
                        className="px-2 py-1 text-xs border border-slate-200 rounded-lg"
                      />
                      <select
                        value={editRole}
                        onChange={(e) => setEditRole(e.target.value as UserRole)}
                        disabled={isSelf}
                        className="px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white disabled:opacity-60"
                      >
                        <option value="viewer">Viewer (Read-Only)</option>
                        <option value="admin">Admin (Full Edit)</option>
                      </select>
                    </div>
                    <div className="relative">
                      <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        value={editNewPassword}
                        onChange={(e) => setEditNewPassword(e.target.value)}
                        placeholder="New password (leave blank to keep)"
                        className="w-full pl-8 pr-2.5 py-1 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 text-xs text-slate-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => void handleSaveEdit(u.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        <Check className="w-3 h-3" />
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {u.role === 'admin' ? (
                          <Shield className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        ) : (
                          <UserIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        )}
                        <span
                          className={`text-xs font-semibold truncate ${
                            u.active ? 'text-slate-900' : 'text-slate-400 line-through'
                          }`}
                        >
                          {u.displayName}
                        </span>
                        {isSelf && (
                          <span className="text-[11px] text-blue-700 font-medium">(You)</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono">@{u.username}</span>
                        <span aria-hidden="true">·</span>
                        <span>{u.role === 'admin' ? 'Admin' : 'Viewer'}</span>
                        {!u.active && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 font-medium">Disabled</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(u)}
                          className={`p-1 rounded transition-colors ${
                            u.active
                              ? 'text-emerald-600 hover:text-slate-600'
                              : 'text-slate-400 hover:text-emerald-600'
                          }`}
                          title={u.active ? 'Disable account' : 'Enable account'}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEdit(u)}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded"
                        title="Edit user or reset password"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(u)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded"
                          title="Delete account"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
