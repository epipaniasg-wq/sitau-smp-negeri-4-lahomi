import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  RefreshCw,
  ShieldAlert,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  executeMassImportStudents,
  executeMassImportTeachers,
  listCollection,
  listImportLogs,
  MassImportExecutionResult,
} from '../services/firestoreService';
import {
  canImportMasterData,
  ImportLog,
  ModuleKey,
  SchoolClass,
  Student,
  Teacher,
} from '../types';
import {
  autoMapColumns,
  buildStudentPreviewRows,
  buildTeacherPreviewRows,
  ColumnMapping,
  convertParagraphsToTable,
  downloadStudentTemplateExcel,
  downloadTeacherTemplateExcel,
  DuplicateHandlingMode,
  getUnmappedRequiredFields,
  ImportTargetType,
  NormalizedStudentPayload,
  NormalizedTeacherPayload,
  ParsedImportFile,
  ParsedTableData,
  parseImportFile,
  PreviewRowItem,
  refreshDuplicatesAndValidation,
  STUDENT_IMPORT_FIELDS,
  TEACHER_IMPORT_FIELDS,
} from '../utils/importUtils';
import {
  EmptyState,
  LoadingTableSkeleton,
  PaginationBar,
  StatusLabel,
  useToast,
} from '../components/ui/SharedUI';

type PreviewFilter = 'ALL' | 'INVALID' | 'DUPLICATE' | 'READY';

const PREVIEW_PAGE_SIZE = 20;

function formatFirestoreDate(val: unknown): string {
  if (!val) return '-';
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  const d = new Date(String(val));
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const MassImportModule: React.FC<{
  mode: ImportTargetType;
  onNavigate?: (key: ModuleKey) => void;
}> = ({ mode, onNavigate }) => {
  const { profile, schoolSetting } = useAuth();
  const { showToast } = useToast();

  const isTeacher = mode === 'teachers';
  const targetLabel = isTeacher ? 'Guru' : 'Siswa';
  const dataTypeCode: 'GURU' | 'SISWA' = isTeacher ? 'GURU' : 'SISWA';
  const fieldSpecs = isTeacher ? TEACHER_IMPORT_FIELDS : STUDENT_IMPORT_FIELDS;

  const hasPermission = canImportMasterData(profile);

  const [activeTab, setActiveTab] = useState<'import' | 'history'>('import');
  const [dragOver, setDragOver] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });

  const [existingTeachers, setExistingTeachers] = useState<Teacher[]>([]);
  const [existingStudents, setExistingStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loadingExisting, setLoadingExisting] = useState(true);

  const [importLogs, setImportLogs] = useState<ImportLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [parsedFile, setParsedFile] = useState<ParsedImportFile | null>(null);
  const [activeTable, setActiveTable] = useState<ParsedTableData | null>(null);
  const [paragraphDraft, setParagraphDraft] = useState('');
  const [paragraphParseMode, setParagraphParseMode] = useState<'AUTO' | 'KEY_VALUE' | 'DELIMITED'>('AUTO');
  const [paragraphDelimiter, setParagraphDelimiter] = useState<';' | '|' | '\t' | ','>(';');

  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [previewRows, setPreviewRows] = useState<
    Array<PreviewRowItem<NormalizedTeacherPayload> | PreviewRowItem<NormalizedStudentPayload>>
  >([]);
  const [duplicateMode, setDuplicateMode] = useState<DuplicateHandlingMode>('SKIP');
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('ALL');
  const [previewPage, setPreviewPage] = useState(1);

  const [importResult, setImportResult] = useState<MassImportExecutionResult | null>(null);

  const defaultTahunPelajaran = useMemo(() => {
    const raw = schoolSetting?.tahunPelajaranAktif || '2026/2027';
    const match = raw.match(/\d{4}\/\d{4}/);
    return match ? match[0] : '2026/2027';
  }, [schoolSetting]);

  const loadExistingDatabase = useCallback(async () => {
    if (!hasPermission) {
      setLoadingExisting(false);
      return;
    }
    setLoadingExisting(true);
    try {
      if (isTeacher) {
        const list = await listCollection<Teacher>('teachers', [], 1000);
        setExistingTeachers(list);
      } else {
        const [stuList, clsList] = await Promise.all([
          listCollection<Student>('students', [], 1500),
          listCollection<SchoolClass>('classes', [], 200),
        ]);
        setExistingStudents(stuList);
        setClasses(clsList);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data referensi database.', 'error');
    } finally {
      setLoadingExisting(false);
    }
  }, [hasPermission, isTeacher, showToast]);

  const loadHistory = useCallback(async () => {
    if (!hasPermission) return;
    setLoadingLogs(true);
    try {
      const logs = await listImportLogs(dataTypeCode, 80);
      setImportLogs(logs);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat riwayat import.', 'error');
    } finally {
      setLoadingLogs(false);
    }
  }, [hasPermission, dataTypeCode, showToast]);

  useEffect(() => {
    // Reset state when switching between Guru and Siswa import menus
    setParsedFile(null);
    setActiveTable(null);
    setParagraphDraft('');
    setMapping({});
    setPreviewRows([]);
    setImportResult(null);
    setPreviewFilter('ALL');
    setPreviewPage(1);
    loadExistingDatabase();
    loadHistory();
  }, [mode, loadExistingDatabase, loadHistory]);

  const rebuildPreviewFromTable = useCallback(
    (table: ParsedTableData, colMap: ColumnMapping) => {
      if (isTeacher) {
        setPreviewRows(buildTeacherPreviewRows(table, colMap, existingTeachers));
      } else {
        setPreviewRows(
          buildStudentPreviewRows(table, colMap, existingStudents, classes, defaultTahunPelajaran)
        );
      }
      setPreviewPage(1);
    },
    [isTeacher, existingTeachers, existingStudents, classes, defaultTahunPelajaran]
  );

  const handleFileSelected = async (file: File | undefined) => {
    if (!file || !hasPermission) return;
    setParsing(true);
    setImportResult(null);
    try {
      const parsed = await parseImportFile(file);
      setParsedFile(parsed);
      setPreviewFilter('ALL');
      setPreviewPage(1);

      if (parsed.mode === 'TABLE' && parsed.tables.length > 0) {
        const firstTable = parsed.tables[parsed.selectedTableIndex] || parsed.tables[0];
        const autoMap = autoMapColumns(firstTable.headers, mode);
        setActiveTable(firstTable);
        setMapping(autoMap);
        rebuildPreviewFromTable(firstTable, autoMap);
        showToast(`Berhasil membaca ${firstTable.rows.length} baris dari "${file.name}".`);
      } else {
        setActiveTable(null);
        setPreviewRows([]);
        setParagraphDraft(parsed.rawParagraphs.join('\n'));
        showToast(
          `Dokumen Word "${file.name}" berisi paragraf bebas. Periksa dan konversi teks di bawah sebelum pemetaan.`,
          'info'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca file upload.', 'error');
    } finally {
      setParsing(false);
    }
  };

  const handleSelectTableIndex = (idx: number) => {
    if (!parsedFile || !parsedFile.tables[idx]) return;
    const chosen = parsedFile.tables[idx];
    const nextMap = autoMapColumns(chosen.headers, mode);
    setParsedFile({ ...parsedFile, selectedTableIndex: idx });
    setActiveTable(chosen);
    setMapping(nextMap);
    rebuildPreviewFromTable(chosen, nextMap);
  };

  const handleProcessParagraphs = () => {
    try {
      const lines = paragraphDraft.split(/\r?\n/);
      const converted = convertParagraphsToTable(lines, paragraphParseMode, paragraphDelimiter);
      const nextMap = autoMapColumns(converted.headers, mode);
      setActiveTable(converted);
      setMapping(nextMap);
      rebuildPreviewFromTable(converted, nextMap);
      showToast(`Berhasil memetakan ${converted.rows.length} baris dari teks dokumen Word.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengonversi paragraf ke tabel.', 'error');
    }
  };

  const handleMappingChange = (fieldKey: string, headerValue: string) => {
    const nextMap = { ...mapping, [fieldKey]: headerValue };
    setMapping(nextMap);
    if (activeTable) {
      rebuildPreviewFromTable(activeTable, nextMap);
    }
  };

  const updateRowData = (rowIndex: number, updater: (current: PreviewRowItem<NormalizedTeacherPayload> | PreviewRowItem<NormalizedStudentPayload>) => PreviewRowItem<NormalizedTeacherPayload> | PreviewRowItem<NormalizedStudentPayload>) => {
    setPreviewRows((prev) => {
      const updated = prev.map((r) => (r.rowIndex === rowIndex ? updater(r) : r));
      if (isTeacher) {
        return refreshDuplicatesAndValidation(
          'teachers',
          updated as PreviewRowItem<NormalizedTeacherPayload>[],
          existingTeachers
        );
      }
      return refreshDuplicatesAndValidation(
        'students',
        updated as PreviewRowItem<NormalizedStudentPayload>[],
        existingStudents
      );
    });
  };

  const handleApplyTeacherDefaults = () => {
    if (!isTeacher) return;
    setPreviewRows((prev) => {
      const updated = (prev as PreviewRowItem<NormalizedTeacherPayload>[]).map((r) => ({
        ...r,
        data: {
          ...r.data,
          jabatan: r.data.jabatan.trim() || 'Guru Mata Pelajaran',
          pendidikan: r.data.pendidikan.trim() || 'S1',
        },
      }));
      return refreshDuplicatesAndValidation('teachers', updated, existingTeachers);
    });
    showToast('Nilai default Jabatan & Pendidikan diterapkan pada baris yang masih kosong.');
  };

  const handleCancelImport = () => {
    setParsedFile(null);
    setActiveTable(null);
    setParagraphDraft('');
    setMapping({});
    setPreviewRows([]);
    setImportResult(null);
    setPreviewFilter('ALL');
    setPreviewPage(1);
    showToast('Proses import dibatalkan. Tidak ada data yang disimpan ke database.', 'info');
  };

  const handleConfirmImport = async () => {
    if (!profile || !parsedFile || !hasPermission) return;
    if (previewRows.length === 0) return;

    const includedRows = previewRows.filter((r) => r.included);
    if (includedRows.length === 0) {
      showToast('Tidak ada baris yang dipilih untuk diimport.', 'error');
      return;
    }

    const validIncluded = includedRows.filter(
      (r) => r.missingRequired.length === 0 && r.validationErrors.length === 0
    );
    if (validIncluded.length === 0) {
      showToast('Semua baris yang dipilih masih memiliki data wajib kosong atau tidak valid. Perbaiki terlebih dahulu.', 'error');
      return;
    }

    setImporting(true);
    setProgress({ done: 0, total: validIncluded.length });

    try {
      const result = isTeacher
        ? await executeMassImportTeachers({
            rows: previewRows as PreviewRowItem<NormalizedTeacherPayload>[],
            duplicateMode,
            fileName: parsedFile.fileName,
            fileFormat: parsedFile.fileFormat,
            actor: profile,
            onProgress: (done, total) => setProgress({ done, total }),
          })
        : await executeMassImportStudents({
            rows: previewRows as PreviewRowItem<NormalizedStudentPayload>[],
            duplicateMode,
            fileName: parsedFile.fileName,
            fileFormat: parsedFile.fileFormat,
            actor: profile,
            onProgress: (done, total) => setProgress({ done, total }),
          });

      setImportResult(result);
      const committedSet = new Set(result.succeededRowIndices);
      setPreviewRows((prev) =>
        prev.map((r) => (committedSet.has(r.rowIndex) ? { ...r, included: false } : r))
      );
      await loadExistingDatabase();
      await loadHistory();

      if (result.failed.length === 0) {
        showToast(
          `Import selesai: ${result.added.length} ditambah, ${result.updated.length} diperbarui, ${result.skipped.length} dilewati.`
        );
      } else {
        showToast(
          `Import selesai sebagian: ${result.added.length + result.updated.length} berhasil, ${result.failed.length} gagal.`,
          'info'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan data import.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleRetryFailedRows = async () => {
    if (!importResult || !parsedFile || !profile) return;
    const failedIndices = new Set(importResult.failed.map((f) => f.rowIndex));
    const rowsToRetry = previewRows.filter((r) => failedIndices.has(r.rowIndex));
    if (rowsToRetry.length === 0) return;

    setImporting(true);
    setProgress({ done: 0, total: rowsToRetry.length });
    try {
      const retryRes = isTeacher
        ? await executeMassImportTeachers({
            rows: rowsToRetry as PreviewRowItem<NormalizedTeacherPayload>[],
            duplicateMode,
            fileName: `${parsedFile.fileName} (Ulang)`,
            fileFormat: parsedFile.fileFormat,
            actor: profile,
            onProgress: (done, total) => setProgress({ done, total }),
          })
        : await executeMassImportStudents({
            rows: rowsToRetry as PreviewRowItem<NormalizedStudentPayload>[],
            duplicateMode,
            fileName: `${parsedFile.fileName} (Ulang)`,
            fileFormat: parsedFile.fileFormat,
            actor: profile,
            onProgress: (done, total) => setProgress({ done, total }),
          });

      setImportResult({
        logId: retryRes.logId,
        totalRead: importResult.totalRead,
        added: [...importResult.added, ...retryRes.added],
        updated: [...importResult.updated, ...retryRes.updated],
        skipped: [...importResult.skipped, ...retryRes.skipped],
        failed: retryRes.failed,
        succeededRowIndices: [...importResult.succeededRowIndices, ...retryRes.succeededRowIndices],
      });
      const retryCommittedSet = new Set(retryRes.succeededRowIndices);
      setPreviewRows((prev) =>
        prev.map((r) => (retryCommittedSet.has(r.rowIndex) ? { ...r, included: false } : r))
      );
      await loadExistingDatabase();
      await loadHistory();
      showToast('Percobaan ulang baris gagal selesai diproses.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencoba ulang import.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const unmappedRequired = useMemo(
    () => (activeTable ? getUnmappedRequiredFields(mapping, mode) : []),
    [activeTable, mapping, mode]
  );

  const unmatchedHeaders = useMemo(() => {
    if (!activeTable) return [];
    const mappedSet = new Set(Object.values(mapping).filter(Boolean));
    return activeTable.headers.filter((h) => !mappedSet.has(h));
  }, [activeTable, mapping]);

  const stats = useMemo(() => {
    const total = previewRows.length;
    const included = previewRows.filter((r) => r.included);
    const invalid = included.filter((r) => r.missingRequired.length > 0 || r.validationErrors.length > 0).length;
    const duplicates = included.filter((r) => Boolean(r.duplicateMatchId) || r.duplicateInFile).length;
    const ready = included.filter((r) => r.missingRequired.length === 0 && r.validationErrors.length === 0).length;
    return { total, includedCount: included.length, invalid, duplicates, ready };
  }, [previewRows]);

  const filteredPreview = useMemo(() => {
    return previewRows.filter((r) => {
      if (previewFilter === 'INVALID') {
        return r.missingRequired.length > 0 || r.validationErrors.length > 0;
      }
      if (previewFilter === 'DUPLICATE') {
        return Boolean(r.duplicateMatchId) || r.duplicateInFile;
      }
      if (previewFilter === 'READY') {
        return r.included && r.missingRequired.length === 0 && r.validationErrors.length === 0;
      }
      return true;
    });
  }, [previewRows, previewFilter]);

  const totalPreviewPages = Math.max(1, Math.ceil(filteredPreview.length / PREVIEW_PAGE_SIZE));
  const paginatedPreview = filteredPreview.slice(
    (previewPage - 1) * PREVIEW_PAGE_SIZE,
    previewPage * PREVIEW_PAGE_SIZE
  );

  if (!hasPermission) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 sm:p-8 max-w-2xl mx-auto mt-6">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-lg bg-rose-50 text-rose-700 shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-base font-bold text-[#0F294A]">Akses Dibatasi</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Menu <strong>Import Data {targetLabel}</strong> hanya dapat diakses oleh{' '}
              <strong>Super Admin</strong>, <strong>Kepala Tata Usaha</strong>, dan{' '}
              <strong>Operator Sekolah</strong>.
            </p>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate(isTeacher ? 'teachers' : 'students')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] mt-2 min-h-[40px]"
              >
                <ArrowLeft className="w-4 h-4" />
                Kembali ke Data {targetLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Template Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate(isTeacher ? 'teachers' : 'students')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:text-[#0F294A]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Kembali ke Data {targetLabel}
                </button>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-[#0F294A]">
              Import Data Massal {targetLabel} (Word &amp; Excel)
            </h2>
            <p className="text-xs text-slate-500">
              Unggah file .xlsx, .xls, .docx, atau .doc untuk diperiksa, dipetakan, dan diverifikasi sebelum disimpan ke Firestore.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={isTeacher ? downloadTeacherTemplateExcel : downloadStudentTemplateExcel}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-[#0F294A] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 whitespace-nowrap min-h-[42px]"
            >
              <Download className="w-4 h-4 text-[#0284C7]" />
              <span>Download Template Excel {targetLabel}</span>
            </button>
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="flex items-center gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg min-h-[40px] transition-colors ${
              activeTab === 'import'
                ? 'bg-[#0F294A] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>Import File Baru</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('history');
              loadHistory();
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg min-h-[40px] transition-colors ${
              activeTab === 'history'
                ? 'bg-[#0F294A] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Riwayat Import ({importLogs.length})</span>
          </button>
        </div>
      </div>

      {activeTab === 'history' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0F294A]">Riwayat Import Data {targetLabel}</h3>
              <p className="text-xs text-slate-500">
                Catatan audit setiap proses import massal yang dijalankan ke koleksi {isTeacher ? 'teachers' : 'students'}.
              </p>
            </div>
            <button
              type="button"
              onClick={loadHistory}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[38px]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Muat Ulang
            </button>
          </div>

          {loadingLogs ? (
            <LoadingTableSkeleton rows={5} />
          ) : importLogs.length === 0 ? (
            <EmptyState
              title="Belum Ada Riwayat Import"
              description={`Belum ada aktivitas import massal data ${targetLabel.toLowerCase()} yang tercatat.`}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">Tanggal &amp; Waktu</th>
                    <th className="py-3 px-3">Nama File</th>
                    <th className="py-3 px-3">Pengguna</th>
                    <th className="py-3 px-3">Dibaca</th>
                    <th className="py-3 px-3">Ditambah</th>
                    <th className="py-3 px-3">Diperbarui</th>
                    <th className="py-3 px-3">Dilewati</th>
                    <th className="py-3 px-3">Gagal</th>
                    <th className="py-3 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {importLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/80 align-top">
                      <td className="py-3 px-3 whitespace-nowrap tabular-nums text-slate-600">
                        {formatFirestoreDate(log.createdAt)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900">{log.fileName}</div>
                        <div className="text-[11px] text-slate-500">
                          Format {log.fileFormat} · Mode duplikat: {log.duplicateMode === 'UPDATE' ? 'Perbarui' : 'Lewati'}
                        </div>
                        {log.failureReasons && (
                          <p className="text-[11px] text-rose-700 mt-1 max-w-md">{log.failureReasons}</p>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{log.importedByName}</div>
                        <div className="text-[11px] text-slate-500">{log.importedByRole}</div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums">{log.totalRead}</td>
                      <td className="py-3 px-3 font-mono tabular-nums text-emerald-700 font-semibold">{log.totalAdded}</td>
                      <td className="py-3 px-3 font-mono tabular-nums text-sky-700 font-semibold">{log.totalUpdated}</td>
                      <td className="py-3 px-3 font-mono tabular-nums text-amber-700">{log.totalSkipped}</td>
                      <td className="py-3 px-3 font-mono tabular-nums text-rose-700 font-semibold">{log.totalFailed}</td>
                      <td className="py-3 px-3">
                        <StatusLabel value={log.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Upload Dropzone Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const dropped = e.dataTransfer.files?.[0];
                  handleFileSelected(dropped);
                }}
                className={`lg:col-span-2 border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center transition-colors ${
                  dragOver ? 'border-[#0284C7] bg-sky-50' : 'border-slate-300 bg-slate-50/70'
                }`}
              >
                <div className="w-11 h-11 rounded-lg bg-[#0F294A] text-white flex items-center justify-center mb-3">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-[#0F294A]">
                  {parsing
                    ? 'Sedang membaca isi berkas...'
                    : parsedFile
                    ? `Berkas aktif: ${parsedFile.fileName}`
                    : `Seret file Excel atau Word ke sini, atau pilih dari perangkat`}
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-lg">
                  Mendukung .xlsx, .xls, .docx, dan .doc (maksimal 5 MB). Data tidak akan disimpan sebelum Anda menekan tombol <strong>KONFIRMASI IMPORT</strong>.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] cursor-pointer min-h-[44px]">
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Pilih File Excel / Word</span>
                    <input
                      type="file"
                      accept=".xlsx,.xls,.docx,.doc"
                      disabled={parsing || importing || loadingExisting}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        handleFileSelected(file);
                      }}
                      className="hidden"
                    />
                  </label>
                  {parsedFile && !importing && (
                    <button
                      type="button"
                      onClick={handleCancelImport}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[44px]"
                    >
                      <XCircle className="w-4 h-4 text-rose-600" />
                      <span>Reset / Batalkan</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-2.5 text-xs text-slate-600">
                <div className="flex items-center gap-2 text-[#0F294A] font-bold">
                  <FileText className="w-4 h-4 text-[#0284C7]" />
                  <span>Panduan Format File</span>
                </div>
                <ul className="space-y-1.5 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong>Excel (.xlsx / .xls):</strong> Pastikan baris pertama tabel memuat nama kolom (judul).
                  </li>
                  <li>
                    <strong>Word berisi Tabel (.docx / .doc):</strong> Sistem otomatis mengekstrak seluruh baris tabel.
                  </li>
                  <li>
                    <strong>Word Paragraf Bebas:</strong> Teks ditampilkan terlebih dahulu agar dapat diperiksa &amp; dipetakan manual.
                  </li>
                  <li>
                    <strong>Cek Duplikat Otomatis:</strong> Menggunakan{' '}
                    {isTeacher ? 'NIP dan NUPTK' : 'NIS dan NISN'} terhadap database{' '}
                    <span className="font-semibold tabular-nums">
                      ({isTeacher ? existingTeachers.length : existingStudents.length} data aktif)
                    </span>
                    .
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Post-Import Result Summary */}
          {importResult && (
            <div className="bg-white border border-emerald-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-base font-bold text-[#0F294A]">Ringkasan Hasil Import</h3>
                    <p className="text-xs text-slate-600">
                      Riwayat import telah dicatat ke database (ID Log: <span className="font-mono">{importResult.logId}</span>).
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {importResult.failed.length > 0 && (
                    <button
                      type="button"
                      disabled={importing}
                      onClick={handleRetryFailedRows}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 min-h-[40px]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Coba Ulang {importResult.failed.length} Baris Gagal</span>
                    </button>
                  )}
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate(isTeacher ? 'teachers' : 'students')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px]"
                    >
                      <span>Lihat Daftar {targetLabel}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/50">
                  <p className="text-xs text-emerald-800">Berhasil Ditambahkan</p>
                  <p className="text-xl font-bold text-emerald-900 tabular-nums">{importResult.added.length}</p>
                </div>
                <div className="p-3 rounded-lg border border-sky-200 bg-sky-50/50">
                  <p className="text-xs text-sky-800">Berhasil Diperbarui</p>
                  <p className="text-xl font-bold text-sky-900 tabular-nums">{importResult.updated.length}</p>
                </div>
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/50">
                  <p className="text-xs text-amber-800">Dilewati (Duplikat/Non-pilih)</p>
                  <p className="text-xl font-bold text-amber-900 tabular-nums">{importResult.skipped.length}</p>
                </div>
                <div className="p-3 rounded-lg border border-rose-200 bg-rose-50/50">
                  <p className="text-xs text-rose-800">Gagal Disimpan</p>
                  <p className="text-xl font-bold text-rose-900 tabular-nums">{importResult.failed.length}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                <div className="border border-slate-200 rounded-lg p-3 max-h-52 overflow-y-auto">
                  <p className="font-bold text-emerald-800 mb-2">Daftar Ditambahkan ({importResult.added.length})</p>
                  {importResult.added.length === 0 ? (
                    <p className="text-slate-400">Tidak ada.</p>
                  ) : (
                    <ul className="space-y-1">
                      {importResult.added.map((x) => (
                        <li key={`add_${x.rowIndex}`} className="text-slate-700">
                          Baris {x.rowIndex}: <strong>{x.nama}</strong> ({x.identifier})
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="border border-slate-200 rounded-lg p-3 max-h-52 overflow-y-auto">
                  <p className="font-bold text-sky-800 mb-2">Daftar Diperbarui ({importResult.updated.length})</p>
                  {importResult.updated.length === 0 ? (
                    <p className="text-slate-400">Tidak ada.</p>
                  ) : (
                    <ul className="space-y-1">
                      {importResult.updated.map((x) => (
                        <li key={`upd_${x.rowIndex}`} className="text-slate-700">
                          Baris {x.rowIndex}: <strong>{x.nama}</strong> ({x.identifier})
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="border border-slate-200 rounded-lg p-3 max-h-52 overflow-y-auto">
                  <p className="font-bold text-amber-800 mb-2">
                    Dilewati / Gagal ({importResult.skipped.length + importResult.failed.length})
                  </p>
                  {importResult.skipped.length + importResult.failed.length === 0 ? (
                    <p className="text-slate-400">Tidak ada.</p>
                  ) : (
                    <ul className="space-y-1">
                      {importResult.skipped.map((x) => (
                        <li key={`skp_${x.rowIndex}`} className="text-amber-800">
                          [Dilewati] Baris {x.rowIndex}: <strong>{x.nama}</strong> — {x.reason}
                        </li>
                      ))}
                      {importResult.failed.map((x) => (
                        <li key={`fld_${x.rowIndex}`} className="text-rose-700">
                          [Gagal] Baris {x.rowIndex}: <strong>{x.nama}</strong> — {x.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Free-form Word Paragraph Inspector */}
          {parsedFile && parsedFile.mode === 'PARAGRAPH' && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#0F294A]">
                    Pembacaan Paragraf Dokumen Word ({parsedFile.rawParagraphs.length} baris terbaca)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Dokumen tidak memiliki tabel terstruktur. Periksa atau rapikan isi paragraf di bawah lalu proses ke tabel pratinjau.
                  </p>
                </div>
              </div>

              <textarea
                rows={7}
                value={paragraphDraft}
                onChange={(e) => setParagraphDraft(e.target.value)}
                className="w-full px-3 py-2.5 text-xs sm:text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0284C7]"
                placeholder="Contoh: Nama: Budi | NIP: 19850101 | Jabatan: Guru Matematika"
              />

              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={paragraphParseMode}
                  onChange={(e) => setParagraphParseMode(e.target.value as typeof paragraphParseMode)}
                  className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]"
                >
                  <option value="AUTO">Deteksi Struktur Otomatis</option>
                  <option value="KEY_VALUE">Format Kolom: Nilai (contoh: Nama: ...)</option>
                  <option value="DELIMITED">Pemisah Karakter (Tabel Teks)</option>
                </select>
                {paragraphParseMode === 'DELIMITED' && (
                  <select
                    value={paragraphDelimiter}
                    onChange={(e) => setParagraphDelimiter(e.target.value as typeof paragraphDelimiter)}
                    className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]"
                  >
                    <option value=";">Titik koma (;)</option>
                    <option value="|">Garis vertikal (|)</option>
                    <option value={','}>Koma (,)</option>
                    <option value={'\t'}>Tab</option>
                  </select>
                )}
                <button
                  type="button"
                  onClick={handleProcessParagraphs}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0284C7] rounded-lg hover:bg-[#0369a1] min-h-[40px]"
                >
                  Proses Paragraf ke Tabel Pratinjau
                </button>
              </div>
            </div>
          )}

          {/* Table Selection + Column Mapping + Preview */}
          {parsedFile && activeTable && (
            <>
              {/* Multi-table / Sheet Picker if > 1 */}
              {parsedFile.tables.length > 1 && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
                  <span className="text-xs font-bold text-[#0F294A]">
                    Pilih {parsedFile.fileFormat === 'EXCEL' ? 'Sheet Excel' : 'Tabel Dokumen'}:
                  </span>
                  {parsedFile.tables.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSelectTableIndex(idx)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border min-h-[36px] ${
                        parsedFile.selectedTableIndex === idx
                          ? 'bg-[#0F294A] text-white border-[#0F294A]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {parsedFile.sheetNames?.[idx] || `Tabel #${idx + 1}`}
                    </button>
                  ))}
                </div>
              )}

              {/* Column Mapping Section */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F294A]">
                      Pemetaan Kolom File ke Database SITAU ({targetLabel})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Cocokkan nama kolom pada file Anda dengan kolom database SITAU. Kolom bertanda * wajib dipetakan atau diisi pada pratinjau.
                    </p>
                  </div>
                  {unmatchedHeaders.length > 0 && (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                      Kolom file belum dipetakan: <strong>{unmatchedHeaders.join(', ')}</strong>
                    </div>
                  )}
                </div>

                {unmappedRequired.length > 0 && (
                  <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>Kolom wajib belum cocok dengan kolom file:</strong>{' '}
                      {unmappedRequired.map((f) => f.label).join(', ')}. Pilih kolom padanan di bawah atau isi langsung pada tabel pratinjau.
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {fieldSpecs.map((field) => {
                    const mappedHeader = mapping[field.key] || '';
                    const isMissingReq = field.required && !mappedHeader;
                    return (
                      <div
                        key={field.key}
                        className={`p-3 rounded-lg border ${
                          isMissingReq ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50/40'
                        }`}
                      >
                        <label className="block text-xs font-semibold text-slate-800 mb-1">
                          {field.label} {field.required && <span className="text-rose-600">*</span>}
                        </label>
                        <select
                          value={mappedHeader}
                          onChange={(e) => handleMappingChange(field.key, e.target.value)}
                          className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white min-h-[38px]"
                        >
                          <option value="">-- Tidak Dipetakan --</option>
                          {activeTable.headers.map((header) => (
                            <option key={header} value={header}>
                              {header}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-slate-500 mt-1">{field.description}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Validation & Duplicate Policy Bar */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                    <p className="text-xs text-slate-500">Total Baris Terbaca</p>
                    <p className="text-xl font-bold text-[#0F294A] tabular-nums">{stats.total}</p>
                  </div>
                  <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/50">
                    <p className="text-xs text-emerald-700">Baris Valid Siap Import</p>
                    <p className="text-xl font-bold text-emerald-900 tabular-nums">{stats.ready}</p>
                  </div>
                  <div className="p-3 rounded-lg border border-rose-200 bg-rose-50/50">
                    <p className="text-xs text-rose-700">Data Wajib Kosong / Error</p>
                    <p className="text-xl font-bold text-rose-900 tabular-nums">{stats.invalid}</p>
                  </div>
                  <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/50">
                    <p className="text-xs text-amber-700">Terdeteksi Data Ganda</p>
                    <p className="text-xl font-bold text-amber-900 tabular-nums">{stats.duplicates}</p>
                  </div>
                </div>

                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-2 border-t border-slate-100">
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-[#0F294A]">
                      Kebijakan Penanganan Data Ganda ({isTeacher ? 'NIP / NUPTK' : 'NIS / NISN'}):
                    </p>
                    <div className="flex flex-wrap gap-3 text-xs">
                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                        <input
                          type="radio"
                          name="duplicatePolicy"
                          checked={duplicateMode === 'SKIP'}
                          onChange={() => setDuplicateMode('SKIP')}
                        />
                        <span>
                          <strong>Lewati data ganda</strong> (data lama tetap aman)
                        </span>
                      </label>
                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                        <input
                          type="radio"
                          name="duplicatePolicy"
                          checked={duplicateMode === 'UPDATE'}
                          onChange={() => setDuplicateMode('UPDATE')}
                        />
                        <span>
                          <strong>Perbarui data yang sudah ada</strong> (dengan persetujuan saya)
                        </span>
                      </label>
                    </div>
                  </div>

                  {isTeacher && stats.invalid > 0 && (
                    <button
                      type="button"
                      onClick={handleApplyTeacherDefaults}
                      className="px-3.5 py-2 text-xs font-semibold text-[#0284C7] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 min-h-[40px] self-start lg:self-center"
                    >
                      Isi Default Jabatan/Pendidikan yang Kosong
                    </button>
                  )}
                </div>
              </div>

              {/* Interactive Editable Preview Table */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F294A]">
                      Tabel Pratinjau &amp; Perbaikan Data Sebelum Simpan
                    </h3>
                    <p className="text-xs text-slate-500">
                      Anda dapat mengedit sel langsung di tabel di bawah atau mencentang baris yang ingin disertakan.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {(
                      [
                        { key: 'ALL', label: `Semua (${previewRows.length})` },
                        { key: 'READY', label: `Siap (${stats.ready})` },
                        { key: 'INVALID', label: `Perlu Perbaikan (${stats.invalid})` },
                        { key: 'DUPLICATE', label: `Data Ganda (${stats.duplicates})` },
                      ] as Array<{ key: PreviewFilter; label: string }>
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => {
                          setPreviewFilter(f.key);
                          setPreviewPage(1);
                        }}
                        className={`px-3 py-1.5 rounded-lg font-medium border min-h-[34px] ${
                          previewFilter === f.key
                            ? 'bg-[#0F294A] text-white border-[#0F294A]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  {isTeacher ? (
                    <table className="w-full text-left border-collapse min-w-[1100px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-2.5 w-10">Pilih</th>
                          <th className="py-2.5 px-2.5 w-12">Baris</th>
                          <th className="py-2.5 px-2.5 w-44">Status Pemeriksaan</th>
                          <th className="py-2.5 px-2.5">Nama Lengkap *</th>
                          <th className="py-2.5 px-2.5">NIP</th>
                          <th className="py-2.5 px-2.5">NUPTK</th>
                          <th className="py-2.5 px-2.5 w-20">L/P</th>
                          <th className="py-2.5 px-2.5">Jabatan *</th>
                          <th className="py-2.5 px-2.5">Pendidikan *</th>
                          <th className="py-2.5 px-2.5">Kepegawaian *</th>
                          <th className="py-2.5 px-2.5">Mapel</th>
                          <th className="py-2.5 px-2.5">Pangkat / Gol</th>
                          <th className="py-2.5 px-2.5">No. HP</th>
                          <th className="py-2.5 px-2.5">Email</th>
                          <th className="py-2.5 px-2.5">Alamat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {(paginatedPreview as PreviewRowItem<NormalizedTeacherPayload>[]).map((row) => {
                          const hasErrors = row.missingRequired.length > 0 || row.validationErrors.length > 0;
                          const isDup = Boolean(row.duplicateMatchId) || row.duplicateInFile;
                          return (
                            <tr
                              key={row.rowIndex}
                              className={
                                !row.included
                                  ? 'bg-slate-50/70 opacity-60'
                                  : hasErrors
                                  ? 'bg-rose-50/40'
                                  : isDup
                                  ? 'bg-amber-50/40'
                                  : 'hover:bg-slate-50/70'
                              }
                            >
                              <td className="py-2 px-2.5">
                                <input
                                  type="checkbox"
                                  checked={row.included}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({ ...cur, included: e.target.checked }))
                                  }
                                />
                              </td>
                              <td className="py-2 px-2.5 font-mono tabular-nums text-slate-500">{row.rowIndex}</td>
                              <td className="py-2 px-2.5">
                                {hasErrors ? (
                                  <span className="text-[11px] font-semibold text-rose-700 block">
                                    Wajib kosong: {[...row.missingRequired, ...row.validationErrors].join(', ')}
                                  </span>
                                ) : isDup ? (
                                  <span className="text-[11px] font-semibold text-amber-800 block">
                                    {row.duplicateReason}
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-emerald-700">Siap import</span>
                                )}
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.nama}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedTeacherPayload), nama: e.target.value },
                                    }))
                                  }
                                  className={`w-44 px-2 py-1 border rounded ${
                                    !row.data.nama.trim() ? 'border-rose-400 bg-white' : 'border-slate-200 bg-white'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.nip}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedTeacherPayload), nip: e.target.value },
                                    }))
                                  }
                                  className="w-36 px-2 py-1 border border-slate-200 rounded font-mono bg-white"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.nuptk}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedTeacherPayload), nuptk: e.target.value },
                                    }))
                                  }
                                  className="w-32 px-2 py-1 border border-slate-200 rounded font-mono bg-white"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <select
                                  value={row.data.jenisKelamin}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: {
                                        ...(cur.data as NormalizedTeacherPayload),
                                        jenisKelamin: e.target.value as 'L' | 'P' | '',
                                      },
                                    }))
                                  }
                                  className="w-16 px-1.5 py-1 border border-slate-200 rounded bg-white"
                                >
                                  <option value="">-</option>
                                  <option value="L">L</option>
                                  <option value="P">P</option>
                                </select>
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.jabatan}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedTeacherPayload), jabatan: e.target.value },
                                    }))
                                  }
                                  className={`w-36 px-2 py-1 border rounded ${
                                    !row.data.jabatan.trim() ? 'border-rose-400 bg-white' : 'border-slate-200 bg-white'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.pendidikan}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedTeacherPayload), pendidikan: e.target.value },
                                    }))
                                  }
                                  className={`w-28 px-2 py-1 border rounded ${
                                    !row.data.pendidikan.trim() ? 'border-rose-400 bg-white' : 'border-slate-200 bg-white'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <select
                                  value={row.data.statusKepegawaian}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: {
                                        ...(cur.data as NormalizedTeacherPayload),
                                        statusKepegawaian: e.target.value as Teacher['statusKepegawaian'],
                                      },
                                    }))
                                  }
                                  className="w-24 px-1.5 py-1 border border-slate-200 rounded bg-white"
                                >
                                  <option value="PNS">PNS</option>
                                  <option value="PPPK">PPPK</option>
                                  <option value="HONORER">HONORER</option>
                                  <option value="GTT">GTT</option>
                                </select>
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.mataPelajaran}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedTeacherPayload), mataPelajaran: e.target.value },
                                    }))
                                  }
                                  className="w-28 px-2 py-1 border border-slate-200 rounded bg-white"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <div className="flex gap-1">
                                  <input
                                    value={row.data.pangkat}
                                    placeholder="Pangkat"
                                    onChange={(e) =>
                                      updateRowData(row.rowIndex, (cur) => ({
                                        ...cur,
                                        data: { ...(cur.data as NormalizedTeacherPayload), pangkat: e.target.value },
                                      }))
                                    }
                                    className="w-24 px-2 py-1 border border-slate-200 rounded bg-white"
                                  />
                                  <input
                                    value={row.data.golongan}
                                    placeholder="Gol"
                                    onChange={(e) =>
                                      updateRowData(row.rowIndex, (cur) => ({
                                        ...cur,
                                        data: { ...(cur.data as NormalizedTeacherPayload), golongan: e.target.value },
                                      }))
                                    }
                                    className="w-16 px-2 py-1 border border-slate-200 rounded bg-white"
                                  />
                                </div>
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.noHp}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedTeacherPayload), noHp: e.target.value },
                                    }))
                                  }
                                  className="w-28 px-2 py-1 border border-slate-200 rounded bg-white"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.email}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedTeacherPayload), email: e.target.value },
                                    }))
                                  }
                                  className={`w-40 px-2 py-1 border rounded bg-white ${
                                    row.validationErrors.some((err) => err.toLowerCase().includes('email'))
                                      ? 'border-rose-400'
                                      : 'border-slate-200'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.alamat}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedTeacherPayload), alamat: e.target.value },
                                    }))
                                  }
                                  className="w-44 px-2 py-1 border border-slate-200 rounded bg-white"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-left border-collapse min-w-[1250px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-2.5 w-10">Pilih</th>
                          <th className="py-2.5 px-2.5 w-12">Baris</th>
                          <th className="py-2.5 px-2.5 w-44">Status Pemeriksaan</th>
                          <th className="py-2.5 px-2.5">NIS *</th>
                          <th className="py-2.5 px-2.5">NISN *</th>
                          <th className="py-2.5 px-2.5">Nama Lengkap *</th>
                          <th className="py-2.5 px-2.5 w-20">L/P *</th>
                          <th className="py-2.5 px-2.5">Tempat Lahir *</th>
                          <th className="py-2.5 px-2.5">Tanggal Lahir *</th>
                          <th className="py-2.5 px-2.5">Kelas/Rombel</th>
                          <th className="py-2.5 px-2.5">Tahun Pelajaran</th>
                          <th className="py-2.5 px-2.5">Orang Tua/Wali</th>
                          <th className="py-2.5 px-2.5">No. HP Ortu</th>
                          <th className="py-2.5 px-2.5">Alamat *</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {(paginatedPreview as PreviewRowItem<NormalizedStudentPayload>[]).map((row) => {
                          const hasErrors = row.missingRequired.length > 0 || row.validationErrors.length > 0;
                          const isDup = Boolean(row.duplicateMatchId) || row.duplicateInFile;
                          return (
                            <tr
                              key={row.rowIndex}
                              className={
                                !row.included
                                  ? 'bg-slate-50/70 opacity-60'
                                  : hasErrors
                                  ? 'bg-rose-50/40'
                                  : isDup
                                  ? 'bg-amber-50/40'
                                  : 'hover:bg-slate-50/70'
                              }
                            >
                              <td className="py-2 px-2.5">
                                <input
                                  type="checkbox"
                                  checked={row.included}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({ ...cur, included: e.target.checked }))
                                  }
                                />
                              </td>
                              <td className="py-2 px-2.5 font-mono tabular-nums text-slate-500">{row.rowIndex}</td>
                              <td className="py-2 px-2.5">
                                {hasErrors ? (
                                  <span className="text-[11px] font-semibold text-rose-700 block">
                                    Wajib kosong: {[...row.missingRequired, ...row.validationErrors].join(', ')}
                                  </span>
                                ) : isDup ? (
                                  <span className="text-[11px] font-semibold text-amber-800 block">
                                    {row.duplicateReason}
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-emerald-700">Siap import</span>
                                )}
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.nis}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedStudentPayload), nis: e.target.value },
                                    }))
                                  }
                                  className={`w-24 px-2 py-1 border rounded font-mono ${
                                    !row.data.nis.trim() ? 'border-rose-400 bg-white' : 'border-slate-200 bg-white'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.nisn}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedStudentPayload), nisn: e.target.value },
                                    }))
                                  }
                                  className={`w-28 px-2 py-1 border rounded font-mono ${
                                    !row.data.nisn.trim() ? 'border-rose-400 bg-white' : 'border-slate-200 bg-white'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.nama}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedStudentPayload), nama: e.target.value },
                                    }))
                                  }
                                  className={`w-44 px-2 py-1 border rounded ${
                                    !row.data.nama.trim() ? 'border-rose-400 bg-white' : 'border-slate-200 bg-white'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <select
                                  value={row.data.jenisKelamin}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: {
                                        ...(cur.data as NormalizedStudentPayload),
                                        jenisKelamin: e.target.value as 'L' | 'P',
                                      },
                                    }))
                                  }
                                  className={`w-16 px-1.5 py-1 border rounded bg-white ${
                                    !['L', 'P'].includes(row.data.jenisKelamin) ? 'border-rose-400' : 'border-slate-200'
                                  }`}
                                >
                                  <option value="">-</option>
                                  <option value="L">L</option>
                                  <option value="P">P</option>
                                </select>
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.tempatLahir}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedStudentPayload), tempatLahir: e.target.value },
                                    }))
                                  }
                                  className={`w-28 px-2 py-1 border rounded ${
                                    !row.data.tempatLahir.trim() ? 'border-rose-400 bg-white' : 'border-slate-200 bg-white'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.tanggalLahir}
                                  placeholder="YYYY-MM-DD"
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedStudentPayload), tanggalLahir: e.target.value },
                                    }))
                                  }
                                  className={`w-28 px-2 py-1 border rounded font-mono ${
                                    !row.data.tanggalLahir.trim() ? 'border-rose-400 bg-white' : 'border-slate-200 bg-white'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.className}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const normVal = val.toUpperCase().replace(/[^A-Z0-9]/g, '');
                                    const matchedClass = classes.find(
                                      (c) =>
                                        c.namaKelas.toUpperCase().replace(/[^A-Z0-9]/g, '') === normVal ||
                                        `${c.tingkat}${c.rombel}`.toUpperCase().replace(/[^A-Z0-9]/g, '') === normVal
                                    );
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: {
                                        ...(cur.data as NormalizedStudentPayload),
                                        className: val,
                                        classId: matchedClass?.id || '',
                                      },
                                    }));
                                  }}
                                  className="w-20 px-2 py-1 border border-slate-200 rounded bg-white"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.tahunPelajaran}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: {
                                        ...(cur.data as NormalizedStudentPayload),
                                        tahunPelajaran: e.target.value,
                                        tahunMasuk:
                                          e.target.value.match(/(20\d{2}|19\d{2})/)?.[1] ||
                                          (cur.data as NormalizedStudentPayload).tahunMasuk,
                                      },
                                    }))
                                  }
                                  className="w-24 px-2 py-1 border border-slate-200 rounded bg-white"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.namaAyah}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedStudentPayload), namaAyah: e.target.value },
                                    }))
                                  }
                                  className="w-32 px-2 py-1 border border-slate-200 rounded bg-white"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.noHpOrtu}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedStudentPayload), noHpOrtu: e.target.value },
                                    }))
                                  }
                                  className="w-28 px-2 py-1 border border-slate-200 rounded bg-white"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  value={row.data.alamat}
                                  onChange={(e) =>
                                    updateRowData(row.rowIndex, (cur) => ({
                                      ...cur,
                                      data: { ...(cur.data as NormalizedStudentPayload), alamat: e.target.value },
                                    }))
                                  }
                                  className={`w-44 px-2 py-1 border rounded ${
                                    !row.data.alamat.trim() ? 'border-rose-400 bg-white' : 'border-slate-200 bg-white'
                                  }`}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>

                <PaginationBar
                  page={previewPage}
                  totalPages={totalPreviewPages}
                  totalItems={filteredPreview.length}
                  onPageChange={setPreviewPage}
                />

                {/* Confirmation Action Footer */}
                <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    {importing ? (
                      <span className="font-semibold text-[#0284C7] tabular-nums">
                        Menyimpan ke Firestore: {progress.done} / {progress.total} data...
                      </span>
                    ) : (
                      <span>
                        Siap memproses <strong className="tabular-nums">{stats.ready}</strong> baris valid dari{' '}
                        <strong className="tabular-nums">{stats.total}</strong> baris terbaca.
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={importing}
                      onClick={handleCancelImport}
                      className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 min-h-[44px]"
                    >
                      Batalkan
                    </button>
                    <button
                      type="button"
                      disabled={importing || stats.ready === 0}
                      onClick={handleConfirmImport}
                      className="px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] disabled:opacity-50 min-h-[44px]"
                    >
                      {importing
                        ? `Mengimpor (${progress.done}/${progress.total})...`
                        : 'KONFIRMASI IMPORT'}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
