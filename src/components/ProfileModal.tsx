import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AuthUser } from '../types/auth';
import { updateMyProfile } from '../services/apiClient';

interface ProfileModalProps {
  isOpen: boolean;
  user: AuthUser | null;
  isOnline: boolean;
  onClose: () => void;
  onProfileUpdated: (updated: AuthUser) => void;
  onSignOut: () => void;
  onSwitchToSignIn: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  user,
  isOnline,
  onClose,
  onProfileUpdated,
  onSignOut,
  onSwitchToSignIn,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDisplayName(user?.displayName || user?.username || '');
    setShowPasswordSection(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPasswords(false);
    setError(null);
    setSuccess(null);
  }, [isOpen, user]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSuccess(null);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setError('Display name cannot be empty.');
      return;
    }

    if (showPasswordSection && (currentPassword || newPassword || confirmPassword)) {
      if (!currentPassword) {
        setError('Enter your current password to set a new password.');
        return;
      }
      if (newPassword.length < 6) {
        setError('New password must be at least 6 characters.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('New passwords do not match.');
        return;
      }
    }

    setSaving(true);
    try {
      const updated = await updateMyProfile({
        displayName: trimmedName,
        ...(showPasswordSection && newPassword
          ? { currentPassword, newPassword }
          : {}),
      });
      onProfileUpdated(updated);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswordSection(false);
      setSuccess('Profile details updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="User Profile"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <UserIcon className="w-4 h-4 text-slate-600" />
            <h2 className="text-base font-semibold text-slate-900 font-display">
              Account Profile
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Close profile modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!user ? (
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100">
              <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 font-semibold">
                <UserIcon className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900">Offline Local Mode</div>
                <div className="text-xs text-slate-500">
                  Browsing cached workspace without a server login
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Sign in with your username and password to view your team profile, sync changes to
              the shared server, and manage assigned territories.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToSignIn();
                }}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800"
              >
                Sign In to Account
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
            {/* Profile Identity Header */}
            <div className="flex items-center gap-3.5 pb-4 border-b border-slate-200">
              <div
                className={`w-12 h-12 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                  user.role === 'admin'
                    ? 'bg-slate-900 text-white'
                    : 'bg-blue-600 text-white'
                }`}
              >
                {getInitials(user.displayName || user.username)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 truncate">
                  {user.displayName || user.username}
                </div>
                <div className="text-xs text-slate-500 truncate">
                  @{user.username}
                  <span aria-hidden="true"> · </span>
                  {user.role === 'admin' ? 'Administrator' : 'Viewer (Read-Only)'}
                </div>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                {error}
              </div>
            )}

            {success && (
              <div
                role="status"
                className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{success}</span>
              </div>
            )}

            {/* Account Metadata Summary */}
            <div className="grid grid-cols-2 gap-3 text-xs py-2.5 px-3 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <div className="text-[11px] text-slate-500">Username</div>
                <div className="font-mono font-medium text-slate-900 mt-0.5 truncate">
                  @{user.username}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Access Role</div>
                <div className="font-medium text-slate-900 mt-0.5 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>{user.role === 'admin' ? 'Admin (Full Edit)' : 'Viewer (Read-Only)'}</span>
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Member Since</div>
                <div className="font-mono text-slate-700 tabular-nums mt-0.5">
                  {new Date(user.createdAt).toLocaleDateString()}
                </div>
              </div>
            </div>

            {/* Editable Display Name */}
            <div>
              <label
                htmlFor="profile-display-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Display Name
              </label>
              <input
                id="profile-display-name"
                type="text"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your full name"
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {/* Optional Password Change */}
            <div className="pt-2 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800">
                  <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                  <span>Security &amp; Password</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowPasswordSection((v) => !v);
                    setError(null);
                  }}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  {showPasswordSection ? 'Cancel Password Change' : 'Change Password'}
                </button>
              </div>

              {showPasswordSection && (
                <div className="space-y-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-600">
                      Update account password
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPasswords((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800"
                    >
                      {showPasswords ? (
                        <>
                          <EyeOff className="w-3 h-3" /> Hide
                        </>
                      ) : (
                        <>
                          <Eye className="w-3 h-3" /> Show
                        </>
                      )}
                    </button>
                  </div>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    autoComplete="current-password"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (min 6 characters)"
                    autoComplete="new-password"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    autoComplete="new-password"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              )}
            </div>

            {/* Footer with Logout & Save */}
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignOut();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-red-200 text-red-700 bg-red-50/70 hover:bg-red-100/70 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Log Out
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={!isOnline || saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
