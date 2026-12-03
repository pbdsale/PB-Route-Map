import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Map as MapIcon,
  MapPin,
  RotateCcw,
  Route as RouteIcon,
  Settings,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AuthUser } from '../types/auth';
import {
  DEFAULT_WORKSPACE_SETTINGS,
  MapBaseLayer,
  TravelModeOption,
  WorkspaceSettings,
} from '../types/map';
import {
  ICON_CATEGORIES,
  ICON_SIZE_OPTIONS,
  IconCategory,
  MAP_COLOR_PALETTE,
  MAP_ICON_SET,
  MapGlyphIcon,
  MarkerPinBadge,
} from '../constants/icons';
import { TeamManagementPanel } from './TeamManagementPanel';

interface SettingsModalProps {
  isOpen: boolean;
  settings: WorkspaceSettings;
  canEditWorkspace: boolean;
  isAdminAccount: boolean;
  currentUser: AuthUser | null;
  locationCount: number;
  routeCount: number;
  availableReps: string[];
  onClose: () => void;
  onSaveSettings: (next: WorkspaceSettings) => Promise<void> | void;
  onApplyIconSizeToAllPins: (iconSize: WorkspaceSettings['defaultIconSize']) => void;
  onApplyRouteStyleToAllRoutes: (strokeWeight: number, dashed: boolean) => void;
  onToast: (msg: string) => void;
}

type SettingsSection = 'pins' | 'routes' | 'workspace' | 'team';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  canEditWorkspace,
  isAdminAccount,
  currentUser,
  locationCount,
  routeCount,
  availableReps,
  onClose,
  onSaveSettings,
  onApplyIconSizeToAllPins,
  onApplyRouteStyleToAllRoutes,
  onToast,
}) => {
  const [section, setSection] = useState<SettingsSection>('pins');
  const [draft, setDraft] = useState<WorkspaceSettings>(settings);
  const [iconCategory, setIconCategory] = useState<'all' | IconCategory>('shop_customers');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDraft(settings);
    setSavedNotice(null);
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    try {
      await onSaveSettings(draft);
      setSavedNotice('Settings saved and applied.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setDraft({ ...DEFAULT_WORKSPACE_SETTINGS });
    setSavedNotice('Reset draft to factory defaults. Click Save Settings to apply.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Settings"
    >
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5">
            <Settings className="w-4 h-4 text-slate-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 font-display leading-tight">
                Workspace Settings
              </h2>
              <p className="text-[11px] text-slate-500">
                Configure default icons, marker sizes, route widths, and team accounts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body: Left Section Nav + Right Content */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0">
          {/* Section Nav */}
          <aside className="md:w-52 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/70 p-3 flex md:flex-col gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setSection('pins')}
              className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                section === 'pins'
                  ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Icons &amp; Pin Sizes</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('routes')}
              className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                section === 'routes'
                  ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <RouteIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Route Sizes &amp; Lines</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('workspace')}
              className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                section === 'workspace'
                  ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Map &amp; Display</span>
            </button>

            {isAdminAccount && (
              <button
                type="button"
                onClick={() => setSection('team')}
                className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  section === 'team'
                    ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <UserIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Team &amp; Users</span>
              </button>
            )}

            {!isAdminAccount && canEditWorkspace === false && (
              <div className="hidden md:block mt-auto pt-3 border-t border-slate-200 text-[11px] text-slate-500 leading-relaxed px-1">
                Display preferences save locally to your device. Workspace defaults are synced by
                an Admin.
              </div>
            )}
          </aside>

          {/* Main Settings Content */}
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-5">
              {savedNotice && (
                <div
                  role="status"
                  className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{savedNotice}</span>
                </div>
              )}

              {/* SECTION 1: PINS & ICONS */}
              {section === 'pins' && (
                <div className="space-y-5">
                  {/* Live Pin Preview + Default Size */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center p-4 rounded-xl border border-slate-200 bg-slate-50/60">
                    <div className="sm:col-span-4 flex flex-col items-center justify-center py-3 px-2 bg-white rounded-lg border border-slate-200 min-h-[110px]">
                      <MarkerPinBadge
                        icon={draft.defaultIcon}
                        iconSize={draft.defaultIconSize}
                        color={draft.defaultPinColor}
                        showLabel={draft.defaultShowLabels}
                        label="Default Pin"
                      />
                      <span className="mt-2 text-[11px] font-mono text-slate-500">
                        {
                          ICON_SIZE_OPTIONS.find((o) => o.value === draft.defaultIconSize)
                            ?.label
                        }{' '}
                        · {MAP_ICON_SET.find((i) => i.key === draft.defaultIcon)?.label}
                      </span>
                    </div>

                    <div className="sm:col-span-8 space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                          Default Location Icon Size
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {ICON_SIZE_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                setDraft((d) => ({ ...d, defaultIconSize: opt.value }))
                              }
                              className={`py-1.5 px-2 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
                                draft.defaultIconSize === opt.value
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {canEditWorkspace && locationCount > 0 && (
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                          <span className="text-[11px] text-slate-600 tabular-nums">
                            Apply selected size to all {locationCount} existing pins
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onApplyIconSizeToAllPins(draft.defaultIconSize);
                              setSavedNotice(
                                `Updated all ${locationCount} pins to ${
                                  ICON_SIZE_OPTIONS.find((o) => o.value === draft.defaultIconSize)
                                    ?.label
                                }.`
                              );
                            }}
                            className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                          >
                            Apply to All Pins
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Default Pin Color */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Default Pin Color
                    </label>
                    <div className="flex items-center gap-2 flex-wrap">
                      {MAP_COLOR_PALETTE.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, defaultPinColor: c }))}
                          className={`w-6 h-6 rounded-full border transition-transform ${
                            draft.defaultPinColor.toLowerCase() === c.toLowerCase()
                              ? 'scale-110 ring-2 ring-slate-900 ring-offset-1 border-white'
                              : 'border-slate-200'
                          }`}
                          style={{ backgroundColor: c }}
                          aria-label={`Select default color ${c}`}
                        />
                      ))}
                      <input
                        type="color"
                        value={draft.defaultPinColor}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, defaultPinColor: e.target.value }))
                        }
                        className="w-7 h-7 rounded border border-slate-200 cursor-pointer p-0"
                        title="Custom pin color"
                      />
                      <span className="text-xs font-mono text-slate-500 ml-1">
                        {draft.defaultPinColor.toUpperCase()}
                      </span>
                    </div>
                  </div>

                  {/* Default Location Icon Picker */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <label className="block text-xs font-semibold text-slate-800">
                        Default Location Icon (New Customers &amp; Drop Pin)
                      </label>
                      <div className="flex flex-wrap items-center gap-1">
                        {ICON_CATEGORIES.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setIconCategory(cat.id)}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors ${
                              iconCategory === cat.id
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 max-h-52 overflow-y-auto pr-0.5 custom-scrollbar">
                      {MAP_ICON_SET.filter(
                        (def) => iconCategory === 'all' || def.category === iconCategory
                      ).map((def) => {
                        const active = draft.defaultIcon === def.key;
                        return (
                          <button
                            key={def.key}
                            type="button"
                            onClick={() => setDraft((d) => ({ ...d, defaultIcon: def.key }))}
                            className={`flex flex-col items-center justify-center py-2 px-1 rounded-lg border text-[10px] transition-colors ${
                              active
                                ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                            title={def.label}
                          >
                            <MapGlyphIcon icon={def.key} size={16} />
                            <span className="mt-1 truncate max-w-full">{def.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION 2: ROUTES & OVERLAP */}
              {section === 'routes' && (
                <div className="space-y-5">
                  {/* Live Route Line Preview */}
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800">
                        Default Route Line Preview
                      </span>
                      <span className="text-xs font-mono text-slate-600 tabular-nums">
                        {draft.defaultRouteStrokeWeight}px ·{' '}
                        {draft.defaultRouteDashed ? 'Dashed' : 'Solid'}
                      </span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
                      <svg viewBox="0 0 400 32" className="w-full h-8">
                        <path
                          d="M 12 22 C 110 4, 260 28, 388 10"
                          fill="none"
                          stroke={draft.defaultPinColor}
                          strokeWidth={draft.defaultRouteStrokeWeight}
                          strokeDasharray={draft.defaultRouteDashed ? '10 8' : undefined}
                          strokeLinecap="round"
                        />
                        <circle cx="12" cy="22" r="5" fill="#0F172A" />
                        <circle cx="388" cy="10" r="5" fill="#0F172A" />
                      </svg>
                    </div>
                  </div>

                  {/* Route Size (Stroke Weight) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-800">
                        Default Route Line Size (Thickness)
                      </label>
                      <span className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                        {draft.defaultRouteStrokeWeight} px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={12}
                      value={draft.defaultRouteStrokeWeight}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          defaultRouteStrokeWeight: Number(e.target.value),
                        }))
                      }
                      className="w-full"
                    />
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { label: 'Thin (3px)', weight: 3 },
                        { label: 'Regular (5px)', weight: 5 },
                        { label: 'Medium (7px)', weight: 7 },
                        { label: 'Bold (10px)', weight: 10 },
                      ].map((preset) => (
                        <button
                          key={preset.weight}
                          type="button"
                          onClick={() =>
                            setDraft((d) => ({
                              ...d,
                              defaultRouteStrokeWeight: preset.weight,
                            }))
                          }
                          className={`py-1.5 px-2 text-[11px] font-medium rounded-lg border transition-colors tabular-nums ${
                            draft.defaultRouteStrokeWeight === preset.weight
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Route Line Style & Default Travel Mode */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                        Default Route Line Style
                      </label>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, defaultRouteDashed: false }))}
                          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors ${
                            !draft.defaultRouteDashed
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Solid Line
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, defaultRouteDashed: true }))}
                          className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors ${
                            draft.defaultRouteDashed
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Dashed Line
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                        Default Travel Mode
                      </label>
                      <select
                        value={draft.defaultTravelMode}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            defaultTravelMode: e.target.value as TravelModeOption,
                          }))
                        }
                        className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-800"
                      >
                        <option value="DRIVING">Driving</option>
                        <option value="TWO_WHEELER">Two-Wheeler</option>
                        <option value="WALKING">Walking</option>
                        <option value="BICYCLING">Bicycling</option>
                        <option value="DIRECT">Direct Line</option>
                      </select>
                    </div>
                  </div>

                  {/* Overlap Detection Sensitivity */}
                  <div className="space-y-2 pt-3 border-t border-slate-200">
                    <div className="flex items-center justify-between">
                      <div>
                        <label className="block text-xs font-semibold text-slate-800">
                          Route Overlap Detection Distance
                        </label>
                        <p className="text-[11px] text-slate-500">
                          Highlights corridors where two or more routes pass within this distance
                        </p>
                      </div>
                      <span className="text-xs font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                        {draft.overlapThresholdMeters} m
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { label: '15m (Strict)', meters: 15 },
                        { label: '35m (Standard)', meters: 35 },
                        { label: '60m (Wide)', meters: 60 },
                        { label: '100m (Zone)', meters: 100 },
                      ].map((opt) => (
                        <button
                          key={opt.meters}
                          type="button"
                          onClick={() =>
                            setDraft((d) => ({ ...d, overlapThresholdMeters: opt.meters }))
                          }
                          className={`py-1.5 px-2 text-[11px] font-medium rounded-lg border transition-colors tabular-nums ${
                            draft.overlapThresholdMeters === opt.meters
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {canEditWorkspace && routeCount > 0 && (
                    <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-xs text-slate-700 tabular-nums">
                        Apply {draft.defaultRouteStrokeWeight}px{' '}
                        {draft.defaultRouteDashed ? 'dashed' : 'solid'} style to all {routeCount}{' '}
                        existing routes
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyRouteStyleToAllRoutes(
                            draft.defaultRouteStrokeWeight,
                            draft.defaultRouteDashed
                          );
                          setSavedNotice(`Updated styling across all ${routeCount} routes.`);
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                      >
                        Apply to All Routes
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* SECTION 3: MAP & WORKSPACE */}
              {section === 'workspace' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Default Map Layer
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          ['roadmap', 'Roadmap'],
                          ['satellite', 'Satellite'],
                          ['hybrid', 'Hybrid'],
                          ['terrain', 'Terrain'],
                        ] as [MapBaseLayer, string][]
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, defaultBaseLayer: val }))}
                          className={`py-2 px-3 text-xs font-medium rounded-lg border transition-colors ${
                            draft.defaultBaseLayer === val
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white overflow-hidden">
                    <label className="flex items-center justify-between gap-4 p-3.5 cursor-pointer hover:bg-slate-50">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          Show Pin Labels on Map
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Display customer shop names above markers automatically
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.defaultShowLabels}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, defaultShowLabels: e.target.checked }))
                        }
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-4 p-3.5 cursor-pointer hover:bg-slate-50">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          Auto-Add New Pins to Active Route
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Pre-select &ldquo;Append to active route&rdquo; when creating customers
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.autoAppendNewPinsToRoute}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            autoAppendNewPinsToRoute: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* SECTION 4: TEAM & USERS */}
              {section === 'team' && currentUser && (
                <TeamManagementPanel
                  currentUser={currentUser}
                  availableReps={availableReps}
                  onToast={onToast}
                />
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 shrink-0">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {saving ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
