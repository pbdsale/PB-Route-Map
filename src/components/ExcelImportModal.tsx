import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { MapGroup, TravelModeOption } from '../types/map';
import { MAP_COLOR_PALETTE } from '../constants/icons';
import {
  buildImportPreview,
  detectColumnMapping,
  downloadSampleExcelTemplate,
  ExcelColumnMapping,
  ExcelImportRowPreview,
  parseExcelFile,
} from '../utils/excelImportExport';

interface ExcelImportModalProps {
  isOpen: boolean;
  groups: MapGroup[];
  defaultGroupId: string;
  onClose: () => void;
  onImportConfirm: (options: {
    rows: ExcelImportRowPreview[];
    targetGroupId: string;
    createGroupsFromColumn: boolean;
    generateRoute: boolean;
    routeName: string;
    routeColor: string;
    travelMode: TravelModeOption;
  }) => void;
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  groups,
  defaultGroupId,
  onClose,
  onImportConfirm,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string>('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<ExcelColumnMapping>({
    name: '',
    lat: '',
    lng: '',
    repName: '',
    branch: '',
    status: '',
    group: '',
    tags: '',
    icon: '',
    notes: '',
    color: '',
  });
  const [targetGroupId, setTargetGroupId] = useState<string>(defaultGroupId || groups[0]?.id || '');
  const [createGroupsFromColumn, setCreateGroupsFromColumn] = useState(true);
  const [generateRoute, setGenerateRoute] = useState(true);
  const [routeName, setRouteName] = useState('Imported Excel Route');
  const [routeColor, setRouteColor] = useState('#7C3AED');
  const [travelMode, setTravelMode] = useState<TravelModeOption>('DRIVING');
  const [error, setError] = useState<string | null>(null);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === targetGroupId) || groups[0],
    [groups, targetGroupId]
  );

  const previewRows = useMemo(() => {
    if (rawRows.length === 0) return [];
    return buildImportPreview(
      rawRows,
      mapping,
      selectedGroup?.name || 'Imported Layer',
      selectedGroup?.color || '#2563EB'
    );
  }, [rawRows, mapping, selectedGroup]);

  const validCount = useMemo(() => previewRows.filter((r) => r.valid).length, [previewRows]);

  if (!isOpen) return null;

  const handleFileSelected = async (file: File) => {
    setError(null);
    try {
      const parsed = await parseExcelFile(file);
      setFileName(file.name);
      setHeaders(parsed.headers);
      setRawRows(parsed.rows);
      const detected = detectColumnMapping(parsed.headers);
      setMapping(detected);
      setRouteName(file.name.replace(/\.(xlsx|xls|csv)$/i, '') + ' Route');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read spreadsheet.');
    }
  };

  const handleConfirm = () => {
    const validRows = previewRows.filter((r) => r.valid);
    if (validRows.length === 0) {
      setError('No valid rows with Latitude and Longitude found.');
      return;
    }
    onImportConfirm({
      rows: validRows,
      targetGroupId: selectedGroup?.id || groups[0]?.id || 'grp_default',
      createGroupsFromColumn: Boolean(mapping.group) && createGroupsFromColumn,
      generateRoute,
      routeName: routeName.trim() || 'Imported Route',
      routeColor,
      travelMode,
    });
    setRawRows([]);
    setHeaders([]);
    setFileName('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Import Locations from Excel (.xlsx / .xls / .csv)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto custom-scrollbar">
          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          {/* Upload / Template Row */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <label className="flex-1 flex items-center justify-center gap-3 px-4 py-5 border-2 border-dashed border-slate-300 rounded-xl hover:border-blue-500 hover:bg-blue-50/40 cursor-pointer transition-colors">
              <Upload className="w-5 h-5 text-slate-500" />
              <div className="text-left">
                <div className="text-sm font-medium text-slate-900">
                  {fileName ? fileName : 'Choose Excel or CSV file'}
                </div>
                <div className="text-xs text-slate-500">
                  Columns for Latitude, Longitude, Name, Rep, Branch, Status, Group, Tags, Icon
                </div>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileSelected(file);
                }}
              />
            </label>

            <button
              type="button"
              onClick={downloadSampleExcelTemplate}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-medium rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Sample Template (.xlsx)
            </button>
          </div>

          {headers.length > 0 && (
            <>
              {/* Column Mapping */}
              <div>
                <h3 className="text-xs font-semibold text-slate-800 mb-2.5">
                  Column Mapping
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(
                    [
                      ['lat', 'Latitude *'],
                      ['lng', 'Longitude *'],
                      ['name', 'Customer / Shop Name'],
                      ['repName', 'Sales Rep'],
                      ['branch', 'Rep Branch'],
                      ['status', 'Status (Active/Inactive)'],
                      ['group', 'Group / Layer'],
                      ['tags', 'Tags (comma-sep)'],
                      ['icon', 'Icon Key'],
                      ['color', 'Hex Color'],
                      ['notes', 'Notes'],
                    ] as [keyof ExcelColumnMapping, string][]
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        {label}
                      </label>
                      <select
                        value={mapping[field]}
                        onChange={(e) => setMapping({ ...mapping, [field]: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">-- None --</option>
                        {headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Group & Auto-Route Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Default Target Group
                    </label>
                    <select
                      value={targetGroupId}
                      onChange={(e) => setTargetGroupId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {mapping.group && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createGroupsFromColumn}
                        onChange={(e) => setCreateGroupsFromColumn(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      Auto-create groups from Excel &quot;{mapping.group}&quot; column
                    </label>
                  )}
                </div>

                <div className="space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generateRoute}
                      onChange={(e) => setGenerateRoute(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    Auto-generate route line connecting imported rows
                  </label>
                  {generateRoute && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={routeName}
                        onChange={(e) => setRouteName(e.target.value)}
                        placeholder="Route name"
                        className="flex-1 min-w-[130px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      />
                      <select
                        value={travelMode}
                        onChange={(e) => setTravelMode(e.target.value as TravelModeOption)}
                        className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="DRIVING">Driving</option>
                        <option value="WALKING">Walking</option>
                        <option value="BICYCLING">Cycling</option>
                        <option value="DIRECT">Direct Line</option>
                      </select>
                      <div className="flex items-center gap-1">
                        {MAP_COLOR_PALETTE.slice(0, 4).map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setRouteColor(c)}
                            className={`w-5 h-5 rounded-full border ${
                              routeColor === c ? 'ring-2 ring-slate-900' : 'border-slate-200'
                            }`}
                            style={{ backgroundColor: c }}
                            aria-label={`Route color ${c}`}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Preview Table */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-800">
                    Data Preview ({validCount} of {previewRows.length} rows valid)
                  </h3>
                </div>
                <div className="border border-slate-200 rounded-lg overflow-hidden max-h-56 overflow-y-auto custom-scrollbar">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-medium">#</th>
                        <th className="py-2 px-3 font-medium">Customer</th>
                        <th className="py-2 px-3 font-medium">Rep</th>
                        <th className="py-2 px-3 font-medium">Branch</th>
                        <th className="py-2 px-3 font-medium">Shop Status</th>
                        <th className="py-2 px-3 font-medium">Coordinates</th>
                        <th className="py-2 px-3 font-medium">Group / Tags</th>
                        <th className="py-2 px-3 font-medium">Import Check</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewRows.slice(0, 50).map((r) => (
                        <tr key={r.rowIndex} className={r.valid ? '' : 'bg-red-50/60'}>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                            {r.rowIndex}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900 max-w-[150px] truncate">
                            {r.name}
                          </td>
                          <td className="py-2 px-3 text-slate-700 max-w-[120px] truncate">
                            {r.repName || <span className="text-slate-400">—</span>}
                          </td>
                          <td className="py-2 px-3 text-slate-700 max-w-[120px] truncate">
                            {r.branch || <span className="text-slate-400">—</span>}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`inline-block px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                                r.status === 'inactive'
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {r.status === 'inactive' ? 'Inactive' : 'Active'}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {r.lat !== null && r.lng !== null
                              ? `${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}`
                              : '—'}
                          </td>
                          <td className="py-2 px-3 text-slate-600 max-w-[140px] truncate">
                            {r.groupName}
                            {r.tags.length > 0 ? ` · ${r.tags.join(', ')}` : ''}
                          </td>
                          <td className="py-2 px-3">
                            {r.valid ? (
                              <span className="text-emerald-700 font-medium">Valid</span>
                            ) : (
                              <span className="text-red-700 font-medium">{r.error}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={validCount === 0}
            onClick={handleConfirm}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            Import {validCount > 0 ? `${validCount} Locations` : 'Locations'}
          </button>
        </div>
      </div>
    </div>
  );
};
