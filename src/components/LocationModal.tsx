import React, { useEffect, useState } from 'react';
import { LocateFixed, Plus, X } from 'lucide-react';
import {
  ICON_BY_KEY,
  ICON_CATEGORIES,
  ICON_SIZE_OPTIONS,
  IconCategory,
  MAP_COLOR_PALETTE,
  MAP_ICON_SET,
  MapGlyphIcon,
  normalizeIconSize,
} from '../constants/icons';
import {
  BLUEPRINT_LIMITS,
  CustomerStatus,
  MapGroup,
  MapIconKey,
  MapIconSize,
  MapLocation,
  WorkspaceSettings,
} from '../types/map';

interface LocationModalProps {
  isOpen: boolean;
  editingLocation: MapLocation | null;
  initialCoords: { lat: number; lng: number } | null;
  groups: MapGroup[];
  defaultGroupId: string;
  availableTags: string[];
  availableReps: string[];
  availableBranches?: string[];
  activeRouteName: string | null;
  defaultSettings?: WorkspaceSettings;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    lat: number;
    lng: number;
    groupId: string;
    icon: MapIconKey;
    iconSize: MapIconSize;
    color: string;
    status: CustomerStatus;
    repName: string;
    branch: string;
    tags: string[];
    notes: string;
    appendToActiveRoute: boolean;
  }) => void;
}

export const LocationModal: React.FC<LocationModalProps> = ({
  isOpen,
  editingLocation,
  initialCoords,
  groups,
  defaultGroupId,
  availableTags,
  availableReps,
  availableBranches = [],
  activeRouteName,
  defaultSettings,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');
  const [groupId, setGroupId] = useState(defaultGroupId);
  const [icon, setIcon] = useState<MapIconKey>('store');
  const [iconSize, setIconSize] = useState<MapIconSize>('regular');
  const [color, setColor] = useState('#2563EB');
  const [status, setStatus] = useState<CustomerStatus>('active');
  const [repName, setRepName] = useState('');
  const [branch, setBranch] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [notes, setNotes] = useState('');
  const [appendToActiveRoute, setAppendToActiveRoute] = useState(true);
  const [iconCategory, setIconCategory] = useState<'all' | IconCategory>('all');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingLocation) {
      setName(editingLocation.name);
      setLatStr(String(editingLocation.lat));
      setLngStr(String(editingLocation.lng));
      setGroupId(editingLocation.groupId);
      setIcon(editingLocation.icon);
      setIconSize(normalizeIconSize(editingLocation.iconSize));
      setColor(editingLocation.color);
      setStatus(editingLocation.status === 'inactive' ? 'inactive' : 'active');
      setRepName(editingLocation.repName || '');
      setBranch(editingLocation.branch || '');
      setTags(editingLocation.tags || []);
      setNotes(editingLocation.notes || '');
      setAppendToActiveRoute(false);
      const currentDef = ICON_BY_KEY[editingLocation.icon];
      setIconCategory(currentDef ? currentDef.category : 'all');
    } else {
      const defIcon = defaultSettings?.defaultIcon || 'store';
      const defSize = normalizeIconSize(defaultSettings?.defaultIconSize || 'regular');
      const defColor = defaultSettings?.defaultPinColor || '#2563EB';
      const defAppend = defaultSettings?.autoAppendNewPinsToRoute ?? true;
      setName('');
      setLatStr(initialCoords ? initialCoords.lat.toFixed(6) : '6.927100');
      setLngStr(initialCoords ? initialCoords.lng.toFixed(6) : '79.861200');
      const fallbackGrp = groups.find((g) => g.id === defaultGroupId) || groups[0];
      setGroupId(fallbackGrp ? fallbackGrp.id : '');
      setIcon(defIcon);
      setIconSize(defSize);
      setColor(defColor || fallbackGrp?.color || '#2563EB');
      setStatus('active');
      setRepName('');
      setBranch('');
      setTags([]);
      setNotes('');
      setAppendToActiveRoute(Boolean(activeRouteName) && defAppend);
      const defIconObj = ICON_BY_KEY[defIcon];
      setIconCategory(defIconObj ? defIconObj.category : 'shop_customers');
    }
    setTagInput('');
  }, [
    isOpen,
    editingLocation,
    initialCoords,
    groups,
    defaultGroupId,
    activeRouteName,
    defaultSettings,
  ]);

  if (!isOpen) return null;

  const handleAddTag = (raw: string) => {
    const cleaned = raw.trim().slice(0, BLUEPRINT_LIMITS.MAX_TAG_LENGTH);
    if (!cleaned) return;
    if (tags.includes(cleaned)) {
      setTagInput('');
      return;
    }
    if (tags.length >= BLUEPRINT_LIMITS.MAX_TAGS) {
      setError(`Maximum ${BLUEPRINT_LIMITS.MAX_TAGS} tags allowed per location.`);
      return;
    }
    setTags([...tags, cleaned]);
    setTagInput('');
  };

  const handleUseCurrentGPS = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatStr(pos.coords.latitude.toFixed(6));
        setLngStr(pos.coords.longitude.toFixed(6));
      },
      () => {
        setError('Unable to retrieve GPS coordinates.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!name.trim()) {
      setError('Location name is required.');
      return;
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setError('Latitude must be a number between -90 and 90.');
      return;
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      setError('Longitude must be a number between -180 and 180.');
      return;
    }
    if (!groupId) {
      setError('Please select a group.');
      return;
    }

    onSave({
      id: editingLocation?.id,
      name: name.trim().slice(0, BLUEPRINT_LIMITS.MAX_LOCATION_NAME),
      lat,
      lng,
      groupId,
      icon,
      iconSize,
      color: BLUEPRINT_LIMITS.HEX_COLOR_REGEX.test(color) ? color : '#2563EB',
      status,
      repName: repName.trim().slice(0, BLUEPRINT_LIMITS.MAX_REP_NAME),
      branch: branch.trim().slice(0, BLUEPRINT_LIMITS.MAX_BRANCH),
      tags,
      notes: notes.trim().slice(0, BLUEPRINT_LIMITS.MAX_NOTES),
      appendToActiveRoute,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            {editingLocation ? 'Edit Customer / Shop' : 'Add Customer / Shop'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Customer / Shop Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Perera Super Mart"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              required
            />
          </div>

          {/* Sales Rep & Rep Branch */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sales Rep Name
              </label>
              <input
                type="text"
                list="pb-rep-suggestions"
                value={repName}
                onChange={(e) => setRepName(e.target.value)}
                placeholder="e.g., Kasun Perera"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {availableReps.length > 0 && (
                <datalist id="pb-rep-suggestions">
                  {availableReps.map((rep) => (
                    <option key={rep} value={rep} />
                  ))}
                </datalist>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Rep Branch
              </label>
              <input
                type="text"
                list="pb-branch-suggestions"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="e.g., Colombo Fort Branch"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {availableBranches.length > 0 && (
                <datalist id="pb-branch-suggestions">
                  {availableBranches.map((br) => (
                    <option key={br} value={br} />
                  ))}
                </datalist>
              )}
            </div>
          </div>

          {/* Customer Status */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Customer Status
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg max-w-xs">
              <button
                type="button"
                onClick={() => setStatus('active')}
                className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors ${
                  status === 'active'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Active
              </button>
              <button
                type="button"
                onClick={() => setStatus('inactive')}
                className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors ${
                  status === 'inactive'
                    ? 'bg-slate-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Inactive
              </button>
            </div>
            {status === 'inactive' && (
              <p className="text-[11px] text-slate-500 mt-1">
                Displays in muted slate gray on the map.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Latitude
              </label>
              <input
                type="text"
                value={latStr}
                onChange={(e) => setLatStr(e.target.value)}
                placeholder="6.927100"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                required
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">Longitude</label>
                <button
                  type="button"
                  onClick={handleUseCurrentGPS}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700"
                >
                  <LocateFixed className="w-3 h-3" />
                  Use GPS
                </button>
              </div>
              <input
                type="text"
                value={lngStr}
                onChange={(e) => setLngStr(e.target.value)}
                placeholder="79.861200"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Group / Layer
              </label>
              <select
                value={groupId}
                onChange={(e) => {
                  setGroupId(e.target.value);
                  const g = groups.find((item) => item.id === e.target.value);
                  if (g && !editingLocation) setColor(g.color);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pin Color
              </label>
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                {MAP_COLOR_PALETTE.slice(0, 7).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`w-6 h-6 rounded-full border transition-transform ${
                      color.toLowerCase() === c.toLowerCase()
                        ? 'scale-110 ring-2 ring-slate-900 ring-offset-1 border-white'
                        : 'border-slate-200'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Select color ${c}`}
                  />
                ))}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-6 h-6 rounded cursor-pointer border border-slate-200 p-0"
                  title="Custom hex color"
                />
              </div>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <label className="block text-xs font-medium text-slate-700">
                  Marker Icon Set
                </label>
                <select
                  value={iconSize}
                  onChange={(e) => setIconSize(normalizeIconSize(e.target.value))}
                  aria-label="Icon size"
                  className="px-2 py-0.5 text-[11px] font-medium border border-slate-200 rounded-md bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  {ICON_SIZE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      Size: {opt.label}
                    </option>
                  ))}
                </select>
              </div>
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
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 max-h-48 overflow-y-auto pr-0.5 custom-scrollbar">
              {MAP_ICON_SET.filter(
                (def) => iconCategory === 'all' || def.category === iconCategory
              ).map((def) => {
                const active = icon === def.key;
                return (
                  <button
                    key={def.key}
                    type="button"
                    onClick={() => setIcon(def.key)}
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Custom Tags
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleAddTag(tagInput);
                  }
                }}
                placeholder="Type tag & press Enter (e.g. Priority, Fuel)"
                className="flex-1 px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => handleAddTag(tagInput)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {tags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTags(tags.filter((x) => x !== t))}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded bg-slate-100 text-slate-800 hover:bg-slate-200"
                  >
                    <span>{t}</span>
                    <X className="w-3 h-3 text-slate-500" />
                  </button>
                ))}
              </div>
            )}
            {availableTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                <span className="text-[11px] text-slate-400">Suggestions:</span>
                {availableTags
                  .filter((t) => !tags.includes(t))
                  .slice(0, 6)
                  .map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleAddTag(t)}
                      className="text-[11px] text-slate-600 hover:text-blue-700 underline underline-offset-2"
                    >
                      +{t}
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Optional delivery or site notes..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {!editingLocation && activeRouteName && (
            <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={appendToActiveRoute}
                onChange={(e) => setAppendToActiveRoute(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700">
                Append to active route (<strong>{activeRouteName}</strong>) and auto-generate route line
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
            >
              {editingLocation ? 'Save Changes' : 'Add Location'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
