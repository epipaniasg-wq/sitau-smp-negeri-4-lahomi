import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { SchoolClass, Student, Teacher } from '../types';

export type ImportTargetType = 'teachers' | 'students';
export type DuplicateHandlingMode = 'SKIP' | 'UPDATE';

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMPORT_EXTENSIONS = ['.xlsx', '.xls', '.docx', '.doc'] as const;

export interface ImportFieldSpec {
  key: string;
  label: string;
  required: boolean;
  description: string;
  aliases: string[];
}

export const TEACHER_IMPORT_FIELDS: ImportFieldSpec[] = [
  { key: 'nomor', label: 'Nomor', required: false, description: 'Nomor urut (opsional)', aliases: ['no', 'nomor', 'no.', 'urut', 'number'] },
  { key: 'nama', label: 'Nama lengkap', required: true, description: 'Wajib diisi', aliases: ['nama', 'nama lengkap', 'nama guru', 'nama & gelar', 'nama lengkap dan gelar', 'full name'] },
  { key: 'nip', label: 'NIP', required: false, description: 'Deteksi duplikat', aliases: ['nip', 'nomor induk pegawai', 'nip baru'] },
  { key: 'nuptk', label: 'NUPTK', required: false, description: 'Deteksi duplikat', aliases: ['nuptk', 'no nuptk', 'nomor nuptk'] },
  { key: 'jenisKelamin', label: 'Jenis kelamin', required: false, description: 'L / P', aliases: ['jenis kelamin', 'jk', 'kelamin', 'gender', 'l/p'] },
  { key: 'tempatLahir', label: 'Tempat lahir', required: false, description: 'Kota/Kabupaten lahir', aliases: ['tempat lahir', 'tmp lahir', 'tmpt lahir', 'kota lahir'] },
  { key: 'tanggalLahir', label: 'Tanggal lahir', required: false, description: 'YYYY-MM-DD', aliases: ['tanggal lahir', 'tgl lahir', 'tgllahir', 'ttl'] },
  { key: 'pendidikan', label: 'Pendidikan terakhir', required: true, description: 'Wajib (mis. S1, S2)', aliases: ['pendidikan', 'pendidikan terakhir', 'ijazah terakhir', 'jenjang pendidikan'] },
  { key: 'pangkatGolongan', label: 'Pangkat/golongan', required: false, description: 'Gabungan Pangkat / Gol', aliases: ['pangkat/golongan', 'pangkat / golongan', 'pangkat golongan', 'pangkat/gol', 'pangkat / gol'] },
  { key: 'pangkat', label: 'Pangkat (terpisah)', required: false, description: 'Jika kolom pangkat terpisah', aliases: ['pangkat'] },
  { key: 'golongan', label: 'Golongan (terpisah)', required: false, description: 'Jika kolom golongan terpisah', aliases: ['golongan', 'gol', 'gol. ruang', 'golongan ruang'] },
  { key: 'jabatan', label: 'Jabatan', required: true, description: 'Wajib (mis. Guru Mapel)', aliases: ['jabatan', 'tugas', 'jabatan/tugas', 'posisi'] },
  { key: 'statusKepegawaian', label: 'Status kepegawaian', required: true, description: 'PNS / PPPK / HONORER / GTT', aliases: ['status kepegawaian', 'kepegawaian', 'status pegawai', 'jenis ptk', 'status kerja'] },
  { key: 'mataPelajaran', label: 'Mata pelajaran', required: false, description: 'Mapel yang diampu', aliases: ['mata pelajaran', 'mapel', 'bidang studi', 'pelajaran'] },
  { key: 'noHp', label: 'Nomor HP', required: false, description: 'Telepon / WhatsApp', aliases: ['nomor hp', 'no hp', 'no. hp', 'hp', 'telepon', 'no telp', 'telp', 'wa', 'whatsapp'] },
  { key: 'email', label: 'Email', required: false, description: 'Alamat email', aliases: ['email', 'e-mail', 'surel', 'alamat email'] },
  { key: 'alamat', label: 'Alamat', required: false, description: 'Alamat domisili', aliases: ['alamat', 'alamat lengkap', 'alamat tinggal', 'domisili'] },
  { key: 'status', label: 'Status aktif', required: false, description: 'AKTIF / CUTI / PENSIUN / MUTASI', aliases: ['status', 'status aktif', 'keterangan status'] },
];

export const STUDENT_IMPORT_FIELDS: ImportFieldSpec[] = [
  { key: 'nomor', label: 'Nomor', required: false, description: 'Nomor urut (opsional)', aliases: ['no', 'nomor', 'no.', 'urut', 'number'] },
  { key: 'nis', label: 'NIS', required: true, description: 'Wajib & deteksi duplikat', aliases: ['nis', 'nomor induk siswa', 'no induk', 'nipd'] },
  { key: 'nisn', label: 'NISN', required: true, description: 'Wajib & deteksi duplikat', aliases: ['nisn', 'nomor induk siswa nasional'] },
  { key: 'nama', label: 'Nama lengkap', required: true, description: 'Wajib diisi', aliases: ['nama', 'nama lengkap', 'nama siswa', 'nama peserta didik', 'peserta didik'] },
  { key: 'jenisKelamin', label: 'Jenis kelamin', required: true, description: 'Wajib (L / P)', aliases: ['jenis kelamin', 'jk', 'kelamin', 'gender', 'l/p'] },
  { key: 'tempatLahir', label: 'Tempat lahir', required: true, description: 'Wajib diisi', aliases: ['tempat lahir', 'tmp lahir', 'tmpt lahir', 'kota lahir'] },
  { key: 'tanggalLahir', label: 'Tanggal lahir', required: true, description: 'Wajib (YYYY-MM-DD)', aliases: ['tanggal lahir', 'tgl lahir', 'tgllahir'] },
  { key: 'namaOrtu', label: 'Nama orang tua/wali', required: false, description: 'Nama Ayah / Wali', aliases: ['nama orang tua/wali', 'nama orang tua', 'orang tua/wali', 'orang tua', 'nama wali', 'wali', 'ortu'] },
  { key: 'namaAyah', label: 'Nama ayah (terpisah)', required: false, description: 'Jika kolom ayah terpisah', aliases: ['nama ayah', 'ayah'] },
  { key: 'namaIbu', label: 'Nama ibu (terpisah)', required: false, description: 'Jika kolom ibu terpisah', aliases: ['nama ibu', 'ibu'] },
  { key: 'alamat', label: 'Alamat', required: true, description: 'Wajib diisi', aliases: ['alamat', 'alamat lengkap', 'alamat tinggal', 'domisili'] },
  { key: 'noHpOrtu', label: 'Nomor HP orang tua/wali', required: false, description: 'HP/WA orang tua', aliases: ['nomor hp orang tua/wali', 'no hp orang tua/wali', 'no hp ortu', 'hp ortu', 'no hp orang tua', 'telepon ortu', 'no hp', 'telepon'] },
  { key: 'kelas', label: 'Kelas', required: false, description: 'Contoh: VII, VIII, IX atau VII-A', aliases: ['kelas', 'tingkat', 'kelas saat ini'] },
  { key: 'rombel', label: 'Rombongan belajar', required: false, description: 'Contoh: A, B, atau VII-A', aliases: ['rombongan belajar', 'rombel', 'kode rombel', 'paralel'] },
  { key: 'tahunPelajaran', label: 'Tahun pelajaran', required: false, description: 'Contoh: 2026/2027', aliases: ['tahun pelajaran', 'tahun ajaran', 'ta', 'tahun masuk', 'angkatan'] },
  { key: 'status', label: 'Status siswa', required: false, description: 'AKTIF / MUTASI / LULUS / NONAKTIF', aliases: ['status siswa', 'status'] },
];

export interface ParsedTableData {
  headers: string[];
  rows: string[][];
}

export interface ParsedImportFile {
  fileName: string;
  fileFormat: 'EXCEL' | 'WORD';
  mode: 'TABLE' | 'PARAGRAPH';
  tables: ParsedTableData[];
  selectedTableIndex: number;
  rawParagraphs: string[];
  sheetNames?: string[];
}

export type ColumnMapping = Record<string, string>; // targetFieldKey -> rawHeaderName ('' if unmapped)

export interface NormalizedTeacherPayload {
  nama: string;
  nip: string;
  nuptk: string;
  jenisKelamin: 'L' | 'P' | '';
  tempatLahir: string;
  tanggalLahir: string;
  jabatan: string;
  mataPelajaran: string;
  pendidikan: string;
  pangkat: string;
  golongan: string;
  statusKepegawaian: Teacher['statusKepegawaian'];
  noHp: string;
  email: string;
  alamat: string;
  status: Teacher['status'];
}

export interface NormalizedStudentPayload {
  nis: string;
  nisn: string;
  nama: string;
  jenisKelamin: 'L' | 'P';
  tempatLahir: string;
  tanggalLahir: string;
  namaAyah: string;
  namaIbu: string;
  alamat: string;
  noHpOrtu: string;
  classId: string;
  className: string;
  tahunMasuk: string;
  tahunPelajaran: string;
  status: Student['status'];
  catatanMutasi: string;
}

export interface PreviewRowItem<T> {
  rowIndex: number; // 1-based row number from file
  rawNomor: string;
  data: T;
  included: boolean;
  missingRequired: string[];
  validationErrors: string[];
  duplicateInFile: boolean;
  duplicateMatchId?: string;
  duplicateMatchLabel?: string;
  duplicateReason?: string;
}

export function getImportFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

export function validateImportFile(file: { name: string; size: number }): {
  valid: boolean;
  format?: 'EXCEL' | 'WORD';
  error?: string;
} {
  const ext = getImportFileExtension(file.name);
  if (!ALLOWED_IMPORT_EXTENSIONS.includes(ext as (typeof ALLOWED_IMPORT_EXTENSIONS)[number])) {
    return {
      valid: false,
      error: `Format file "${file.name}" tidak didukung. Gunakan file Excel (.xlsx, .xls) atau Word (.docx, .doc) tanpa macro.`,
    };
  }
  if (!file.size || file.size <= 0) {
    return {
      valid: false,
      error: `File "${file.name}" kosong atau rusak (0 byte).`,
    };
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return {
      valid: false,
      error: `Ukuran file melebihi batas maksimal 5 MB (${(file.size / (1024 * 1024)).toFixed(2)} MB).`,
    };
  }
  return {
    valid: true,
    format: ext === '.xlsx' || ext === '.xls' ? 'EXCEL' : 'WORD',
  };
}

function normalizeHeaderText(val: string): string {
  return val
    .toLowerCase()
    .replace(/[*()[\]:._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeIdentifier(val: string | undefined | null): string {
  if (!val) return '';
  const cleaned = String(val).replace(/[\s.-]/g, '').trim();
  if (!cleaned || cleaned === '-') return '';
  return cleaned.toUpperCase();
}

export function normalizeGender(val: string | undefined | null): 'L' | 'P' | '' {
  const s = String(val || '').trim().toUpperCase();
  if (!s) return '';
  if (s === 'L' || s.startsWith('LAKI') || s === 'LK' || s === 'PRIA' || s === 'M') return 'L';
  if (s === 'P' || s.startsWith('PEREMPUAN') || s === 'PR' || s === 'WANITA' || s === 'F') return 'P';
  return '';
}

export function normalizeDateString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' && val > 2500 && val < 90000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const raw = String(val).trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

  // DD/MM/YYYY or DD-MM-YYYY or YYYY/MM/DD
  const dmy = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const year = dmy[3];
    if (first > 12) {
      return `${year}-${String(second).padStart(2, '0')}-${String(first).padStart(2, '0')}`;
    }
    return `${year}-${String(second).padStart(2, '0')}-${String(first).padStart(2, '0')}`;
  }
  const ymdSlash = raw.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (ymdSlash) {
    return `${ymdSlash[1]}-${String(ymdSlash[2]).padStart(2, '0')}-${String(ymdSlash[3]).padStart(2, '0')}`;
  }

  // Indonesian month names: "14 Mei 1985"
  const indoMonths: Record<string, string> = {
    januari: '01', jan: '01',
    februari: '02', feb: '02', pebruari: '02',
    maret: '03', mar: '03',
    april: '04', apr: '04',
    mei: '05',
    juni: '06', jun: '06',
    juli: '07', jul: '07',
    agustus: '08', agt: '08', agu: '08',
    september: '09', sep: '09', sept: '09',
    oktober: '10', okt: '10',
    november: '11', nov: '11', nopember: '11',
    desember: '12', des: '12',
  };
  const indoMatch = raw.toLowerCase().match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/);
  if (indoMatch && indoMonths[indoMatch[2]]) {
    return `${indoMatch[3]}-${indoMonths[indoMatch[2]]}-${String(indoMatch[1]).padStart(2, '0')}`;
  }

  return raw.slice(0, 20);
}

export function normalizeStatusKepegawaian(val: string): Teacher['statusKepegawaian'] {
  const s = val.trim().toUpperCase();
  if (s.includes('PNS') || s.includes('ASN PNS') || s.includes('PEGAWAI NEGERI')) return 'PNS';
  if (s.includes('PPPK') || s.includes('P3K')) return 'PPPK';
  if (s.includes('GTT') || s.includes('TIDAK TETAP')) return 'GTT';
  if (s.includes('HONOR')) return 'HONORER';
  return 'HONORER';
}

export function normalizeTeacherStatus(val: string): Teacher['status'] {
  const s = val.trim().toUpperCase();
  if (s === 'CUTI') return 'CUTI';
  if (s === 'PENSIUN') return 'PENSIUN';
  if (s === 'MUTASI' || s === 'PINDAH') return 'MUTASI';
  return 'AKTIF';
}

export function normalizeStudentStatus(val: string): Student['status'] {
  const s = val.trim().toUpperCase();
  if (s === 'MUTASI' || s === 'PINDAH' || s === 'KELUAR') return 'MUTASI';
  if (s === 'LULUS' || s === 'ALUMNI') return 'LULUS';
  if (s === 'NONAKTIF' || s === 'TIDAK AKTIF') return 'NONAKTIF';
  return 'AKTIF';
}

export function splitPangkatGolongan(combined: string): { pangkat: string; golongan: string } {
  const raw = combined.trim();
  if (!raw) return { pangkat: '', golongan: '' };

  // Check pattern like "Penata Muda Tk. I / III/b" or "Penata (III/c)" or "Pembina, IV/a"
  const golMatch = raw.match(/\b(I{1,3}|IV)\s*[/.-]\s*([a-eA-E])\b/);
  if (golMatch) {
    const gol = `${golMatch[1].toUpperCase()}/${golMatch[2].toLowerCase()}`;
    const pangkat = raw
      .replace(golMatch[0], '')
      .replace(/[\s,/()\-–]+$/g, '')
      .replace(/^[\s,/()\-–]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return { pangkat: pangkat.slice(0, 60), golongan: gol.slice(0, 30) };
  }

  if (raw.includes('/')) {
    const idx = raw.lastIndexOf('/');
    const left = raw.slice(0, idx).trim();
    const right = raw.slice(idx + 1).trim();
    if (left && right) {
      return { pangkat: left.slice(0, 60), golongan: right.slice(0, 30) };
    }
  }

  return { pangkat: raw.slice(0, 60), golongan: '' };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : '';
    });
}

function stripTagsClean(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6])>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractTablesAndParagraphsFromHtml(html: string): {
  tables: ParsedTableData[];
  paragraphs: string[];
} {
  const tables: ParsedTableData[] = [];
  const paragraphs: string[] = [];

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const tableEls = Array.from(doc.querySelectorAll('table'));
    for (const tbl of tableEls) {
      const trEls = Array.from(tbl.querySelectorAll('tr'));
      const matrix: string[][] = [];
      for (const tr of trEls) {
        const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) =>
          (cell.textContent || '').replace(/\s+/g, ' ').trim()
        );
        if (cells.some((c) => c.length > 0)) {
          matrix.push(cells);
        }
      }
      if (matrix.length >= 2) {
        const built = buildTableFromMatrix(matrix);
        if (built.rows.length > 0) tables.push(built);
      }
    }

    const blockEls = Array.from(doc.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6'));
    for (const el of blockEls) {
      if (el.closest('table')) continue;
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) paragraphs.push(text);
    }
    return { tables, paragraphs };
  }

  // Fallback pure parser for headless/Node environments without DOMParser
  const tableRegex = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let tableMatch: RegExpExecArray | null;
  let htmlWithoutTables = html;
  while ((tableMatch = tableRegex.exec(html)) !== null) {
    const tableHtml = tableMatch[1];
    htmlWithoutTables = htmlWithoutTables.replace(tableMatch[0], '');
    const matrix: string[][] = [];
    const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let trMatch: RegExpExecArray | null;
    while ((trMatch = trRegex.exec(tableHtml)) !== null) {
      const cells: string[] = [];
      const cellRegex = /<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRegex.exec(trMatch[1])) !== null) {
        cells.push(stripTagsClean(cellMatch[1]));
      }
      if (cells.some((c) => c.length > 0)) matrix.push(cells);
    }
    if (matrix.length >= 2) {
      const built = buildTableFromMatrix(matrix);
      if (built.rows.length > 0) tables.push(built);
    }
  }

  const blockRegex = /<(?:p|li|h[1-6])\b[^>]*>([\s\S]*?)<\/(?:p|li|h[1-6])>/gi;
  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = blockRegex.exec(htmlWithoutTables)) !== null) {
    const text = stripTagsClean(blockMatch[1]);
    if (text) paragraphs.push(text);
  }
  if (paragraphs.length === 0 && tables.length === 0) {
    const plain = stripTagsClean(htmlWithoutTables);
    if (plain) {
      plain
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((s) => paragraphs.push(s));
    }
  }

  return { tables, paragraphs };
}

function buildTableFromMatrix(matrix: string[][]): ParsedTableData {
  // Detect the best header row in first 5 rows (row with highest non-empty column count >= 2)
  let headerRowIdx = 0;
  let bestScore = -1;
  const searchLimit = Math.min(matrix.length - 1, 5);
  for (let i = 0; i < searchLimit; i++) {
    const row = matrix[i];
    const nonEmptyCount = row.filter((c) => c.trim().length > 0).length;
    const keywordBonus = row.reduce((acc, cell) => {
      const norm = normalizeHeaderText(cell);
      if (
        norm.includes('nama') ||
        norm === 'nip' ||
        norm === 'nis' ||
        norm === 'nisn' ||
        norm === 'nuptk' ||
        norm.includes('jabatan') ||
        norm.includes('kelas')
      ) {
        return acc + 3;
      }
      return acc;
    }, 0);
    const score = nonEmptyCount + keywordBonus;
    if (nonEmptyCount >= 2 && score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
    }
  }

  const rawHeaders = matrix[headerRowIdx] || [];
  const maxCols = Math.max(rawHeaders.length, ...matrix.slice(headerRowIdx + 1).map((r) => r.length));
  const headers: string[] = [];
  const usedNames = new Map<string, number>();

  for (let c = 0; c < maxCols; c++) {
    const base = (rawHeaders[c] || `Kolom ${c + 1}`).replace(/\s+/g, ' ').trim();
    const count = (usedNames.get(base) || 0) + 1;
    usedNames.set(base, count);
    headers.push(count > 1 ? `${base} (${count})` : base);
  }

  const rows: string[][] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const row = matrix[r];
    const normalizedRow = headers.map((_, idx) => (row[idx] ?? '').trim());
    if (normalizedRow.some((cell) => cell.length > 0)) {
      rows.push(normalizedRow);
    }
  }

  return { headers, rows };
}

function formatExcelCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number') {
    return String(val);
  }
  return String(val).replace(/\s+/g, ' ').trim();
}

function parseDocBinaryFallback(bytes: Uint8Array): string[] {
  // Check if RTF
  const headAscii = new TextDecoder('latin1').decode(bytes.slice(0, Math.min(bytes.length, 512)));
  if (headAscii.trimStart().startsWith('{\\rtf')) {
    const fullText = new TextDecoder('latin1').decode(bytes);
    const cleaned = fullText
      .replace(/\\par\b|\\line\b/gi, '\n')
      .replace(/\\tab\b/gi, '\t')
      .replace(/\{\\[^{}]*\}/g, ' ')
      .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
      .replace(/[{}]/g, '')
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length >= 3);
    return cleaned;
  }

  // Extract readable lines from legacy OLE2 .doc without executing any macros
  const utf16Text = new TextDecoder('utf-16le', { fatal: false }).decode(bytes);
  const utf16Lines = utf16Text
    .split(/[\r\n\u0007\u000b\u000c\u0000]+/)
    .map((line) => line.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '').trim())
    .filter((line) => line.length >= 4 && /[a-zA-Z]{2,}/.test(line));

  if (utf16Lines.length >= 3) {
    return utf16Lines.slice(0, 500);
  }

  const latinText = new TextDecoder('latin1').decode(bytes);
  const asciiMatches = latinText.match(/[A-Za-z0-9 ,./:;()\-_@]{5,}/g) || [];
  return asciiMatches
    .map((s) => s.trim())
    .filter((s) => /[a-zA-Z]{2,}/.test(s) && !s.includes('Microsoft Word') && !s.includes('Root Entry'))
    .slice(0, 500);
}

export async function parseImportFile(
  file: { name: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> }
): Promise<ParsedImportFile> {
  const check = validateImportFile(file);
  if (!check.valid || !check.format) {
    throw new Error(check.error || 'File tidak valid.');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (check.format === 'EXCEL') {
    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
    } catch {
      throw new Error('File Excel rusak atau tidak dapat dibaca. Pastikan format .xlsx/.xls valid.');
    }

    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      throw new Error('File Excel tidak memiliki lembar kerja (sheet).');
    }

    const tables: ParsedTableData[] = [];
    const validSheetNames: string[] = [];

    for (const sheetName of workbook.SheetNames) {
      if (sheetName.toLowerCase().includes('petunjuk')) continue;
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const matrixRaw = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: true });
      const matrix = matrixRaw
        .map((row) => (Array.isArray(row) ? row.map(formatExcelCell) : []))
        .filter((row) => row.some((c) => c.length > 0));
      if (matrix.length >= 2) {
        const built = buildTableFromMatrix(matrix);
        if (built.rows.length > 0) {
          tables.push(built);
          validSheetNames.push(sheetName);
        }
      }
    }

    if (tables.length === 0) {
      throw new Error('Tidak ditemukan baris data yang dapat dibaca pada file Excel.');
    }

    return {
      fileName: file.name,
      fileFormat: 'EXCEL',
      mode: 'TABLE',
      tables,
      selectedTableIndex: 0,
      rawParagraphs: [],
      sheetNames: validSheetNames,
    };
  }

  // WORD (.docx or .doc)
  const isZipDocx = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  const textHead = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, Math.min(bytes.length, 512))).trimStart().toLowerCase();
  const isHtmlAsDoc = textHead.startsWith('<html') || textHead.startsWith('<!doctype') || textHead.startsWith('<table') || textHead.startsWith('<?xml');

  if (isHtmlAsDoc) {
    const htmlStr = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const { tables, paragraphs } = extractTablesAndParagraphsFromHtml(htmlStr);
    if (tables.length > 0) {
      return {
        fileName: file.name,
        fileFormat: 'WORD',
        mode: 'TABLE',
        tables,
        selectedTableIndex: 0,
        rawParagraphs: paragraphs,
      };
    }
    if (paragraphs.length > 0) {
      return {
        fileName: file.name,
        fileFormat: 'WORD',
        mode: 'PARAGRAPH',
        tables: [],
        selectedTableIndex: 0,
        rawParagraphs: paragraphs,
      };
    }
    throw new Error('Dokumen Word berbasis HTML kosong atau tidak memiliki teks terbaca.');
  }

  if (isZipDocx || getImportFileExtension(file.name) === '.docx') {
    try {
      const mammothInput =
        typeof Buffer !== 'undefined' && !(typeof window !== 'undefined')
          ? { buffer: Buffer.from(buffer) }
          : { arrayBuffer: buffer };
      const result = await mammoth.convertToHtml(mammothInput as Parameters<typeof mammoth.convertToHtml>[0]);
      const { tables, paragraphs } = extractTablesAndParagraphsFromHtml(result.value || '');
      if (tables.length > 0) {
        return {
          fileName: file.name,
          fileFormat: 'WORD',
          mode: 'TABLE',
          tables,
          selectedTableIndex: 0,
          rawParagraphs: paragraphs,
        };
      }
      if (paragraphs.length > 0) {
        return {
          fileName: file.name,
          fileFormat: 'WORD',
          mode: 'PARAGRAPH',
          tables: [],
          selectedTableIndex: 0,
          rawParagraphs: paragraphs,
        };
      }
      throw new Error('Dokumen Word (.docx) kosong.');
    } catch (err) {
      if (err instanceof Error && err.message.includes('kosong')) throw err;
      throw new Error('File Word (.docx) rusak atau bukan dokumen Word yang valid.');
    }
  }

  // Legacy .doc binary/RTF fallback
  const extractedLines = parseDocBinaryFallback(bytes);
  if (extractedLines.length === 0) {
    throw new Error('File .doc biner tidak dapat dibaca atau rusak. Silakan konversi file ke .docx atau .xlsx terlebih dahulu.');
  }
  return {
    fileName: file.name,
    fileFormat: 'WORD',
    mode: 'PARAGRAPH',
    tables: [],
    selectedTableIndex: 0,
    rawParagraphs: extractedLines,
  };
}

export function convertParagraphsToTable(
  lines: string[],
  mode: 'AUTO' | 'DELIMITED' | 'KEY_VALUE',
  delimiter = ';'
): ParsedTableData {
  const cleanLines = lines.map((l) => l.trim()).filter(Boolean);
  if (cleanLines.length === 0) {
    throw new Error('Belum ada teks paragraf yang dapat diproses.');
  }

  let effectiveMode = mode;
  if (mode === 'AUTO') {
    const colonCount = cleanLines.filter((l) => /^[a-zA-Z0-9 /()._-]{2,40}\s*:\s*.+$/.test(l)).length;
    if (colonCount >= Math.max(2, Math.floor(cleanLines.length * 0.4))) {
      effectiveMode = 'KEY_VALUE';
    } else {
      effectiveMode = 'DELIMITED';
    }
  }

  if (effectiveMode === 'KEY_VALUE') {
    const records: Record<string, string>[] = [];
    let current: Record<string, string> = {};
    const orderedKeys: string[] = [];

    for (const line of cleanLines) {
      if (/^[-=_]{3,}$/.test(line)) {
        if (Object.keys(current).length > 0) {
          records.push(current);
          current = {};
        }
        continue;
      }

      // Check for single-line multi-pair format: "Nama: Budi | NIP: 1985 | Jabatan: Guru"
      const inlineParts = line.split(/\s*[|;]\s*/).map((p) => p.trim()).filter(Boolean);
      const inlinePairs = inlineParts
        .map((part) => part.match(/^([^:]{2,45}):\s*(.*)$/))
        .filter((m): m is RegExpMatchArray => Boolean(m));

      if (inlinePairs.length >= 2) {
        if (Object.keys(current).length > 0) {
          records.push(current);
          current = {};
        }
        const rowRec: Record<string, string> = {};
        for (const m of inlinePairs) {
          const key = m[1].replace(/^\d+\.\s*/, '').trim();
          const val = m[2].trim();
          if (!orderedKeys.includes(key)) orderedKeys.push(key);
          rowRec[key] = val;
        }
        records.push(rowRec);
        continue;
      }

      const match = line.match(/^([^:]{2,45}):\s*(.*)$/);
      if (match) {
        const key = match[1].replace(/^\d+\.\s*/, '').trim();
        const val = match[2].trim();
        if (current[key] !== undefined && Object.keys(current).length >= 1) {
          records.push(current);
          current = {};
        }
        if (!orderedKeys.includes(key)) orderedKeys.push(key);
        current[key] = val;
      }
    }
    if (Object.keys(current).length > 0) records.push(current);

    if (records.length === 0 || orderedKeys.length === 0) {
      throw new Error('Tidak ditemukan pasangan "Kolom: Nilai" pada paragraf. Gunakan mode pemisah karakter.');
    }

    return {
      headers: orderedKeys,
      rows: records.map((rec) => orderedKeys.map((k) => rec[k] || '')),
    };
  }

  // Delimited mode
  let chosenSep = delimiter;
  if (mode === 'AUTO') {
    const candidates = ['\t', '|', ';', ','];
    let bestSep = ';';
    let bestHits = -1;
    for (const sep of candidates) {
      const hits = cleanLines.slice(0, 10).filter((l) => l.includes(sep)).length;
      if (hits > bestHits) {
        bestHits = hits;
        bestSep = sep;
      }
    }
    chosenSep = bestSep;
  }

  const matrix = cleanLines.map((line) => line.split(chosenSep).map((c) => c.trim()));
  if (matrix.length === 1) {
    return {
      headers: matrix[0].map((_, idx) => `Kolom ${idx + 1}`),
      rows: matrix,
    };
  }
  return buildTableFromMatrix(matrix);
}

export function autoMapColumns(headers: string[], targetType: ImportTargetType): ColumnMapping {
  const fields = targetType === 'teachers' ? TEACHER_IMPORT_FIELDS : STUDENT_IMPORT_FIELDS;
  const mapping: ColumnMapping = {};
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: normalizeHeaderText(h) }));
  const usedHeaders = new Set<string>();

  // Pass 1: exact alias match
  for (const field of fields) {
    const match = normalizedHeaders.find(
      (h) => !usedHeaders.has(h.raw) && field.aliases.some((alias) => h.norm === normalizeHeaderText(alias))
    );
    if (match) {
      mapping[field.key] = match.raw;
      usedHeaders.add(match.raw);
    } else {
      mapping[field.key] = '';
    }
  }

  // Pass 2: partial/contains match for remaining unmapped fields
  for (const field of fields) {
    if (mapping[field.key]) continue;
    const match = normalizedHeaders.find(
      (h) =>
        !usedHeaders.has(h.raw) &&
        field.aliases.some((alias) => {
          const normAlias = normalizeHeaderText(alias);
          return normAlias.length >= 4 && (h.norm.includes(normAlias) || normAlias.includes(h.norm));
        })
    );
    if (match) {
      mapping[field.key] = match.raw;
      usedHeaders.add(match.raw);
    }
  }

  return mapping;
}

export function getUnmappedRequiredFields(mapping: ColumnMapping, targetType: ImportTargetType): ImportFieldSpec[] {
  const fields = targetType === 'teachers' ? TEACHER_IMPORT_FIELDS : STUDENT_IMPORT_FIELDS;
  return fields.filter((f) => f.required && !mapping[f.key]);
}

function readMappedCell(
  row: string[],
  headers: string[],
  mapping: ColumnMapping,
  fieldKey: string
): string {
  const headerName = mapping[fieldKey];
  if (!headerName) return '';
  const idx = headers.indexOf(headerName);
  if (idx < 0) return '';
  return (row[idx] ?? '').trim();
}

export function validateTeacherRowData(data: NormalizedTeacherPayload): {
  missingRequired: string[];
  validationErrors: string[];
} {
  const missingRequired: string[] = [];
  const validationErrors: string[] = [];

  if (!data.nama.trim()) missingRequired.push('Nama lengkap');
  else if (data.nama.trim().length < 2) validationErrors.push('Nama minimal 2 karakter');

  if (!data.jabatan.trim()) missingRequired.push('Jabatan');
  else if (data.jabatan.trim().length < 2) validationErrors.push('Jabatan minimal 2 karakter');

  if (!data.pendidikan.trim()) missingRequired.push('Pendidikan terakhir');
  else if (data.pendidikan.trim().length < 2) validationErrors.push('Pendidikan minimal 2 karakter');

  if (!['PNS', 'PPPK', 'HONORER', 'GTT'].includes(data.statusKepegawaian)) {
    missingRequired.push('Status kepegawaian');
  }

  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    validationErrors.push('Format email tidak valid');
  }

  return { missingRequired, validationErrors };
}

export function validateStudentRowData(data: NormalizedStudentPayload): {
  missingRequired: string[];
  validationErrors: string[];
} {
  const missingRequired: string[] = [];
  const validationErrors: string[] = [];

  if (!data.nis.trim()) missingRequired.push('NIS');
  if (!data.nisn.trim()) missingRequired.push('NISN');
  if (!data.nama.trim()) missingRequired.push('Nama lengkap');
  else if (data.nama.trim().length < 2) validationErrors.push('Nama minimal 2 karakter');

  if (!data.tempatLahir.trim()) missingRequired.push('Tempat lahir');
  if (!data.tanggalLahir.trim()) missingRequired.push('Tanggal lahir');
  else if (data.tanggalLahir.trim().length < 4) validationErrors.push('Tanggal lahir tidak valid');

  if (!['L', 'P'].includes(data.jenisKelamin)) missingRequired.push('Jenis kelamin');
  if (!data.alamat.trim()) missingRequired.push('Alamat');
  if (!data.tahunMasuk.trim() || data.tahunMasuk.trim().length < 4) missingRequired.push('Tahun pelajaran/masuk');

  return { missingRequired, validationErrors };
}

export function buildTeacherPreviewRows(
  table: ParsedTableData,
  mapping: ColumnMapping,
  existingTeachers: Teacher[]
): PreviewRowItem<NormalizedTeacherPayload>[] {
  const existingByNip = new Map<string, Teacher>();
  const existingByNuptk = new Map<string, Teacher>();
  for (const t of existingTeachers) {
    const nipKey = normalizeIdentifier(t.nip);
    const nuptkKey = normalizeIdentifier(t.nuptk);
    if (nipKey) existingByNip.set(nipKey, t);
    if (nuptkKey) existingByNuptk.set(nuptkKey, t);
  }

  const seenNips = new Set<string>();
  const seenNuptks = new Set<string>();

  return table.rows.map((row, idx) => {
    const get = (k: string) => readMappedCell(row, table.headers, mapping, k);

    const combinedPangkat = get('pangkatGolongan');
    const splitPG = splitPangkatGolongan(combinedPangkat);
    const pangkat = (get('pangkat') || splitPG.pangkat).slice(0, 60);
    const golongan = (get('golongan') || splitPG.golongan).slice(0, 30);

    const rawKepeg = get('statusKepegawaian');
    const statusKepegawaian = rawKepeg ? normalizeStatusKepegawaian(rawKepeg) : 'HONORER';

    const payload: NormalizedTeacherPayload = {
      nama: get('nama').slice(0, 120),
      nip: get('nip').slice(0, 40),
      nuptk: get('nuptk').slice(0, 40),
      jenisKelamin: normalizeGender(get('jenisKelamin')),
      tempatLahir: get('tempatLahir').slice(0, 80),
      tanggalLahir: normalizeDateString(get('tanggalLahir')),
      jabatan: get('jabatan').slice(0, 100),
      mataPelajaran: get('mataPelajaran').slice(0, 100),
      pendidikan: get('pendidikan').slice(0, 80),
      pangkat,
      golongan,
      statusKepegawaian,
      noHp: get('noHp').slice(0, 30),
      email: get('email').slice(0, 160),
      alamat: get('alamat').slice(0, 300),
      status: normalizeTeacherStatus(get('status')),
    };

    const { missingRequired, validationErrors } = validateTeacherRowData(payload);

    const nipKey = normalizeIdentifier(payload.nip);
    const nuptkKey = normalizeIdentifier(payload.nuptk);
    const dupNip = nipKey ? existingByNip.get(nipKey) : undefined;
    const dupNuptk = nuptkKey ? existingByNuptk.get(nuptkKey) : undefined;
    const matched = dupNip || dupNuptk;

    const duplicateInFile =
      (Boolean(nipKey) && seenNips.has(nipKey)) ||
      (Boolean(nuptkKey) && seenNuptks.has(nuptkKey));

    if (nipKey) seenNips.add(nipKey);
    if (nuptkKey) seenNuptks.add(nuptkKey);

    let duplicateReason: string | undefined;
    if (dupNip && dupNuptk) duplicateReason = 'NIP & NUPTK sudah terdaftar di database';
    else if (dupNip) duplicateReason = `NIP ${payload.nip} sudah terdaftar di database`;
    else if (dupNuptk) duplicateReason = `NUPTK ${payload.nuptk} sudah terdaftar di database`;
    else if (duplicateInFile) duplicateReason = 'NIP/NUPTK duplikat dalam file upload ini';

    return {
      rowIndex: idx + 1,
      rawNomor: get('nomor') || String(idx + 1),
      data: payload,
      included: true,
      missingRequired,
      validationErrors,
      duplicateInFile,
      duplicateMatchId: matched?.id,
      duplicateMatchLabel: matched ? `${matched.nama} (${matched.nip || matched.nuptk || matched.id})` : undefined,
      duplicateReason,
    };
  });
}

function resolveSchoolClassMatch(
  rawKelas: string,
  rawRombel: string,
  classes: SchoolClass[]
): { classId: string; className: string } {
  const k = rawKelas.trim();
  const r = rawRombel.trim();
  if (!k && !r) return { classId: '', className: '' };

  const candidates = [
    k && r && !k.includes(r) ? `${k}-${r}` : '',
    k && r && !k.includes(r) ? `${k} ${r}` : '',
    k && r && !k.includes(r) ? `${k}${r}` : '',
    k,
    r,
  ].filter(Boolean);

  for (const cand of candidates) {
    const normCand = cand.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const found = classes.find((c) => {
      const normClass = c.namaKelas.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const normCombined = `${c.tingkat}${c.rombel}`.toUpperCase().replace(/[^A-Z0-9]/g, '');
      return normClass === normCand || normCombined === normCand;
    });
    if (found) {
      return { classId: found.id, className: found.namaKelas };
    }
  }

  const displayName = candidates[0] || '';
  return { classId: '', className: displayName.slice(0, 40) };
}

function deriveTahunMasuk(tahunPelajaran: string): string {
  const match = tahunPelajaran.match(/(20\d{2}|19\d{2})/);
  if (match) return match[1];
  return String(new Date().getFullYear());
}

export function buildStudentPreviewRows(
  table: ParsedTableData,
  mapping: ColumnMapping,
  existingStudents: Student[],
  classes: SchoolClass[],
  defaultTahunPelajaran = '2026/2027'
): PreviewRowItem<NormalizedStudentPayload>[] {
  const existingByNis = new Map<string, Student>();
  const existingByNisn = new Map<string, Student>();
  for (const s of existingStudents) {
    const nisKey = normalizeIdentifier(s.nis);
    const nisnKey = normalizeIdentifier(s.nisn);
    if (nisKey) existingByNis.set(nisKey, s);
    if (nisnKey) existingByNisn.set(nisnKey, s);
  }

  const seenNis = new Set<string>();
  const seenNisn = new Set<string>();

  return table.rows.map((row, idx) => {
    const get = (k: string) => readMappedCell(row, table.headers, mapping, k);

    const rawOrtu = get('namaOrtu');
    let namaAyah = get('namaAyah');
    let namaIbu = get('namaIbu');
    if (rawOrtu && !namaAyah) {
      if (rawOrtu.includes('/')) {
        const parts = rawOrtu.split('/').map((p) => p.trim());
        namaAyah = parts[0] || rawOrtu;
        if (!namaIbu && parts[1]) namaIbu = parts[1];
      } else {
        namaAyah = rawOrtu;
      }
    }

    const rawTahunPelajaran = get('tahunPelajaran') || defaultTahunPelajaran;
    const { classId, className } = resolveSchoolClassMatch(get('kelas'), get('rombel'), classes);
    const jk = normalizeGender(get('jenisKelamin'));

    const payload: NormalizedStudentPayload = {
      nis: get('nis').slice(0, 30),
      nisn: get('nisn').slice(0, 30),
      nama: get('nama').slice(0, 120),
      jenisKelamin: (jk || '') as 'L' | 'P',
      tempatLahir: get('tempatLahir').slice(0, 80),
      tanggalLahir: normalizeDateString(get('tanggalLahir')),
      namaAyah: namaAyah.slice(0, 120),
      namaIbu: namaIbu.slice(0, 120),
      alamat: get('alamat').slice(0, 300),
      noHpOrtu: get('noHpOrtu').slice(0, 30),
      classId,
      className,
      tahunMasuk: deriveTahunMasuk(rawTahunPelajaran),
      tahunPelajaran: rawTahunPelajaran.slice(0, 40),
      status: normalizeStudentStatus(get('status')),
      catatanMutasi: '',
    };

    const { missingRequired, validationErrors } = validateStudentRowData(payload);

    const nisKey = normalizeIdentifier(payload.nis);
    const nisnKey = normalizeIdentifier(payload.nisn);
    const dupNis = nisKey ? existingByNis.get(nisKey) : undefined;
    const dupNisn = nisnKey ? existingByNisn.get(nisnKey) : undefined;
    const matched = dupNis || dupNisn;

    const duplicateInFile =
      (Boolean(nisKey) && seenNis.has(nisKey)) ||
      (Boolean(nisnKey) && seenNisn.has(nisnKey));

    if (nisKey) seenNis.add(nisKey);
    if (nisnKey) seenNisn.add(nisnKey);

    let duplicateReason: string | undefined;
    if (dupNis && dupNisn) duplicateReason = 'NIS & NISN sudah terdaftar di database';
    else if (dupNis) duplicateReason = `NIS ${payload.nis} sudah terdaftar di database`;
    else if (dupNisn) duplicateReason = `NISN ${payload.nisn} sudah terdaftar di database`;
    else if (duplicateInFile) duplicateReason = 'NIS/NISN duplikat dalam file upload ini';

    return {
      rowIndex: idx + 1,
      rawNomor: get('nomor') || String(idx + 1),
      data: payload,
      included: true,
      missingRequired,
      validationErrors,
      duplicateInFile,
      duplicateMatchId: matched?.id,
      duplicateMatchLabel: matched ? `${matched.nama} (NIS: ${matched.nis} / NISN: ${matched.nisn})` : undefined,
      duplicateReason,
    };
  });
}

export function refreshDuplicatesAndValidation<T extends NormalizedTeacherPayload | NormalizedStudentPayload>(
  type: ImportTargetType,
  rows: PreviewRowItem<T>[],
  existingRecords: Array<Teacher | Student>
): PreviewRowItem<T>[] {
  if (type === 'teachers') {
    const existing = existingRecords as Teacher[];
    const byNip = new Map<string, Teacher>();
    const byNuptk = new Map<string, Teacher>();
    for (const t of existing) {
      const k1 = normalizeIdentifier(t.nip);
      const k2 = normalizeIdentifier(t.nuptk);
      if (k1) byNip.set(k1, t);
      if (k2) byNuptk.set(k2, t);
    }
    const seenNip = new Set<string>();
    const seenNuptk = new Set<string>();

    return (rows as PreviewRowItem<NormalizedTeacherPayload>[]).map((item) => {
      const { missingRequired, validationErrors } = validateTeacherRowData(item.data);
      const nipKey = normalizeIdentifier(item.data.nip);
      const nuptkKey = normalizeIdentifier(item.data.nuptk);
      const dupNip = nipKey ? byNip.get(nipKey) : undefined;
      const dupNuptk = nuptkKey ? byNuptk.get(nuptkKey) : undefined;
      const matched = dupNip || dupNuptk;
      const duplicateInFile =
        (Boolean(nipKey) && seenNip.has(nipKey)) ||
        (Boolean(nuptkKey) && seenNuptk.has(nuptkKey));
      if (nipKey && item.included) seenNip.add(nipKey);
      if (nuptkKey && item.included) seenNuptk.add(nuptkKey);

      let duplicateReason: string | undefined;
      if (dupNip && dupNuptk) duplicateReason = 'NIP & NUPTK sudah terdaftar di database';
      else if (dupNip) duplicateReason = `NIP ${item.data.nip} sudah terdaftar di database`;
      else if (dupNuptk) duplicateReason = `NUPTK ${item.data.nuptk} sudah terdaftar di database`;
      else if (duplicateInFile) duplicateReason = 'NIP/NUPTK duplikat dalam file upload ini';

      return {
        ...item,
        missingRequired,
        validationErrors,
        duplicateInFile,
        duplicateMatchId: matched?.id,
        duplicateMatchLabel: matched ? `${matched.nama} (${matched.nip || matched.nuptk || matched.id})` : undefined,
        duplicateReason,
      };
    }) as PreviewRowItem<T>[];
  }

  const existing = existingRecords as Student[];
  const byNis = new Map<string, Student>();
  const byNisn = new Map<string, Student>();
  for (const s of existing) {
    const k1 = normalizeIdentifier(s.nis);
    const k2 = normalizeIdentifier(s.nisn);
    if (k1) byNis.set(k1, s);
    if (k2) byNisn.set(k2, s);
  }
  const seenNis = new Set<string>();
  const seenNisn = new Set<string>();

  return (rows as PreviewRowItem<NormalizedStudentPayload>[]).map((item) => {
    const { missingRequired, validationErrors } = validateStudentRowData(item.data);
    const nisKey = normalizeIdentifier(item.data.nis);
    const nisnKey = normalizeIdentifier(item.data.nisn);
    const dupNis = nisKey ? byNis.get(nisKey) : undefined;
    const dupNisn = nisnKey ? byNisn.get(nisnKey) : undefined;
    const matched = dupNis || dupNisn;
    const duplicateInFile =
      (Boolean(nisKey) && seenNis.has(nisKey)) ||
      (Boolean(nisnKey) && seenNisn.has(nisnKey));
    if (nisKey && item.included) seenNis.add(nisKey);
    if (nisnKey && item.included) seenNisn.add(nisnKey);

    let duplicateReason: string | undefined;
    if (dupNis && dupNisn) duplicateReason = 'NIS & NISN sudah terdaftar di database';
    else if (dupNis) duplicateReason = `NIS ${item.data.nis} sudah terdaftar di database`;
    else if (dupNisn) duplicateReason = `NISN ${item.data.nisn} sudah terdaftar di database`;
    else if (duplicateInFile) duplicateReason = 'NIS/NISN duplikat dalam file upload ini';

    return {
      ...item,
      missingRequired,
      validationErrors,
      duplicateInFile,
      duplicateMatchId: matched?.id,
      duplicateMatchLabel: matched ? `${matched.nama} (NIS: ${matched.nis} / NISN: ${matched.nisn})` : undefined,
      duplicateReason,
    };
  }) as PreviewRowItem<T>[];
}

export function buildTeacherTemplateWorkbook(): XLSX.WorkBook {
  const sampleRows = [
    {
      Nomor: 1,
      'Nama lengkap': 'Drs. Budiarto Hia, M.Pd',
      NIP: '197804122005011004',
      NUPTK: '4744756658200012',
      'Jenis kelamin': 'L',
      'Tempat lahir': 'Lahomi',
      'Tanggal lahir': '1978-04-12',
      'Pendidikan terakhir': 'S2 Pendidikan',
      'Pangkat/golongan': 'Pembina / IV/a',
      Jabatan: 'Guru Mata Pelajaran',
      'Status kepegawaian': 'PNS',
      'Mata pelajaran': 'Matematika',
      'Nomor HP': '081265001122',
      Email: 'budiarto.hia@smpn4lahomi.sch.id',
      Alamat: 'Desa Sitolu Banua, Kec. Lahomi, Kab. Nias Barat',
      Status: 'AKTIF',
    },
    {
      Nomor: 2,
      'Nama lengkap': 'Melisa Zebua, S.Pd',
      NIP: '',
      NUPTK: '8932764665300043',
      'Jenis kelamin': 'P',
      'Tempat lahir': 'Gunungsitoli',
      'Tanggal lahir': '1992-08-21',
      'Pendidikan terakhir': 'S1 Pendidikan Bahasa Indonesia',
      'Pangkat/golongan': 'Ahli Pertama / IX',
      Jabatan: 'Guru Mata Pelajaran',
      'Status kepegawaian': 'PPPK',
      'Mata pelajaran': 'Bahasa Indonesia',
      'Nomor HP': '085277889900',
      Email: 'melisa.zebua@smpn4lahomi.sch.id',
      Alamat: 'Desa Iraonogaila, Kec. Lahomi, Kab. Nias Barat',
      Status: 'AKTIF',
    },
  ];

  const instructions = [
    { Kolom: 'Nama lengkap', Wajib: 'YA', Keterangan: 'Nama lengkap guru beserta gelar akademik (minimal 2 karakter).' },
    { Kolom: 'NIP / NUPTK', Wajib: 'Opsional (Disarankan)', Keterangan: 'Digunakan untuk pemeriksaan data ganda otomatis sebelum import.' },
    { Kolom: 'Jenis kelamin', Wajib: 'Opsional', Keterangan: 'Isi L (Laki-laki) atau P (Perempuan).' },
    { Kolom: 'Tanggal lahir', Wajib: 'Opsional', Keterangan: 'Gunakan format YYYY-MM-DD, contoh: 1985-05-14.' },
    { Kolom: 'Pendidikan terakhir', Wajib: 'YA', Keterangan: 'Contoh: S1, S2 Pendidikan, D4.' },
    { Kolom: 'Pangkat/golongan', Wajib: 'Opsional', Keterangan: 'Boleh digabung seperti "Penata / III/c" atau dipisah.' },
    { Kolom: 'Jabatan', Wajib: 'YA', Keterangan: 'Contoh: Guru Mata Pelajaran, Wali Kelas, Guru BK.' },
    { Kolom: 'Status kepegawaian', Wajib: 'YA', Keterangan: 'Pilihan valid: PNS, PPPK, HONORER, GTT.' },
    { Kolom: 'Status', Wajib: 'Opsional', Keterangan: 'Pilihan valid: AKTIF, CUTI, PENSIUN, MUTASI (default: AKTIF).' },
  ];

  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet(sampleRows);
  const wsGuide = XLSX.utils.json_to_sheet(instructions);
  XLSX.utils.book_append_sheet(wb, wsData, 'Data Guru');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk Pengisian');
  return wb;
}

export function buildStudentTemplateWorkbook(): XLSX.WorkBook {
  const sampleRows = [
    {
      Nomor: 1,
      NIS: '26001',
      NISN: '0134567891',
      'Nama lengkap': 'Andi Putra Gulö',
      'Jenis kelamin': 'L',
      'Tempat lahir': 'Lahomi',
      'Tanggal lahir': '2013-03-15',
      'Nama orang tua/wali': 'Ama Andi Gulö / Ina Andi',
      Alamat: 'Desa Sitolu Banua, Kec. Lahomi, Kab. Nias Barat',
      'Nomor HP orang tua/wali': '081362110022',
      Kelas: 'VII',
      'Rombongan belajar': 'A',
      'Tahun pelajaran': '2026/2027',
      'Status siswa': 'AKTIF',
    },
    {
      Nomor: 2,
      NIS: '26002',
      NISN: '0134567892',
      'Nama lengkap': 'Sari Putri Daeli',
      'Jenis kelamin': 'P',
      'Tempat lahir': 'Nias Barat',
      'Tanggal lahir': '2013-07-09',
      'Nama orang tua/wali': 'Yusuf Daeli / Rosniar',
      Alamat: 'Desa Sisobambowo, Kec. Lahomi, Kab. Nias Barat',
      'Nomor HP orang tua/wali': '082274551199',
      Kelas: 'VII',
      'Rombongan belajar': 'B',
      'Tahun pelajaran': '2026/2027',
      'Status siswa': 'AKTIF',
    },
  ];

  const instructions = [
    { Kolom: 'NIS', Wajib: 'YA', Keterangan: 'Nomor Induk Siswa sekolah (digunakan untuk cek data ganda).' },
    { Kolom: 'NISN', Wajib: 'YA', Keterangan: 'Nomor Induk Siswa Nasional 10 digit (digunakan untuk cek data ganda).' },
    { Kolom: 'Nama lengkap', Wajib: 'YA', Keterangan: 'Nama lengkap peserta didik sesuai akta/ijazah SD.' },
    { Kolom: 'Jenis kelamin', Wajib: 'YA', Keterangan: 'Isi L (Laki-laki) atau P (Perempuan).' },
    { Kolom: 'Tempat lahir', Wajib: 'YA', Keterangan: 'Kota/Kabupaten tempat lahir.' },
    { Kolom: 'Tanggal lahir', Wajib: 'YA', Keterangan: 'Gunakan format YYYY-MM-DD, contoh: 2013-05-20.' },
    { Kolom: 'Alamat', Wajib: 'YA', Keterangan: 'Alamat tempat tinggal peserta didik.' },
    { Kolom: 'Kelas & Rombel', Wajib: 'Disarankan', Keterangan: 'Contoh Kelas: VII, VIII, IX dan Rombel: A, B (otomatis dicocokkan ke Data Kelas).' },
    { Kolom: 'Tahun pelajaran', Wajib: 'YA', Keterangan: 'Contoh: 2026/2027.' },
    { Kolom: 'Status siswa', Wajib: 'Opsional', Keterangan: 'Pilihan valid: AKTIF, MUTASI, LULUS, NONAKTIF (default: AKTIF).' },
  ];

  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet(sampleRows);
  const wsGuide = XLSX.utils.json_to_sheet(instructions);
  XLSX.utils.book_append_sheet(wb, wsData, 'Data Siswa');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk Pengisian');
  return wb;
}

export function downloadTeacherTemplateExcel(): void {
  const wb = buildTeacherTemplateWorkbook();
  XLSX.writeFile(wb, 'Template_Import_Guru_SITAU_SMPN4_Lahomi.xlsx');
}

export function downloadStudentTemplateExcel(): void {
  const wb = buildStudentTemplateWorkbook();
  XLSX.writeFile(wb, 'Template_Import_Siswa_SITAU_SMPN4_Lahomi.xlsx');
}
