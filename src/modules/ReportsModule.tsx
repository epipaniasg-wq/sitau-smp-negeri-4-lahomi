import React, { useState } from 'react';
import { FileSpreadsheet, FileText, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { fetchAllActivityLogs, listCollection } from '../services/firestoreService';
import {
  ActivityLog,
  AttendanceRecord,
  canViewModule,
  FinanceRecord,
  IncomingLetter,
  InventoryItem,
  OutgoingLetter,
  Staff,
  Student,
  TaskItem,
  Teacher,
} from '../types';
import { exportTableToExcel, exportTableToPDF } from '../utils/exportUtils';
import { useToast } from '../components/ui/SharedUI';

type ReportKey =
  | 'students'
  | 'teachers'
  | 'staff'
  | 'incoming_letters'
  | 'outgoing_letters'
  | 'inventory'
  | 'attendance'
  | 'finances'
  | 'tasks'
  | 'activity_logs';

interface ReportDef {
  key: ReportKey;
  title: string;
  description: string;
  restrictedModule?: 'finances' | 'activity_logs';
}

const REPORT_DEFS: ReportDef[] = [
  { key: 'students', title: 'Laporan Data Siswa', description: 'Daftar lengkap peserta didik aktif, mutasi, dan lulus.' },
  { key: 'teachers', title: 'Laporan Data Guru', description: 'Rekap tenaga pendidik beserta NIP, NUPTK, dan status kepegawaian.' },
  { key: 'staff', title: 'Laporan Data Pegawai TU', description: 'Daftar pegawai dan staf Tata Usaha sekolah.' },
  { key: 'incoming_letters', title: 'Laporan Surat Masuk', description: 'Buku agenda surat masuk dan status penanganannya.' },
  { key: 'outgoing_letters', title: 'Laporan Surat Keluar', description: 'Rekap surat keluar beserta nomor resmi dan status persetujuan.' },
  { key: 'inventory', title: 'Laporan Inventaris Barang', description: 'Daftar aset sekolah, kondisi, dan lokasi penyimpanan.' },
  { key: 'attendance', title: 'Laporan Absensi Guru & Staf', description: 'Rekap kehadiran, izin, sakit, cuti, dan dinas luar.' },
  { key: 'finances', title: 'Laporan Keuangan Sekolah', description: 'Rekap pemasukan, pengeluaran, dan saldo transaksi.', restrictedModule: 'finances' },
  { key: 'tasks', title: 'Laporan Pekerjaan TU', description: 'Rekap penugasan staf Tata Usaha dan status penyelesaiannya.' },
  { key: 'activity_logs', title: 'Laporan Aktivitas Pengguna', description: 'Audit jejak aktivitas petugas dalam sistem SITAU.', restrictedModule: 'activity_logs' },
];

export const ReportsModule: React.FC = () => {
  const { profile, schoolSetting } = useAuth();
  const { showToast } = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const visibleReports = REPORT_DEFS.filter(
    (r) => !r.restrictedModule || canViewModule(profile, r.restrictedModule)
  );

  const generateReport = async (key: ReportKey, format: 'pdf' | 'excel') => {
    setBusyKey(`${key}_${format}`);
    try {
      let cols: string[] = [];
      let rows: (string | number)[][] = [];
      let excelRows: Record<string, unknown>[] = [];
      let title = '';

      if (key === 'students') {
        title = 'Laporan Data Siswa';
        const data = await listCollection<Student>('students', [], 500);
        cols = ['No', 'NIS', 'NISN', 'Nama', 'L/P', 'Kelas', 'Thn Masuk', 'Status'];
        rows = data.map((d, i) => [i + 1, d.nis, d.nisn, d.nama, d.jenisKelamin, d.className || '-', d.tahunMasuk, d.status]);
        excelRows = data.map((d, i) => ({ No: i + 1, NIS: d.nis, NISN: d.nisn, Nama: d.nama, JK: d.jenisKelamin, Kelas: d.className || '-', Alamat: d.alamat, Status: d.status }));
      } else if (key === 'teachers') {
        title = 'Laporan Data Guru';
        const data = await listCollection<Teacher>('teachers', [], 300);
        cols = ['No', 'Nama', 'NIP', 'NUPTK', 'Jabatan', 'Kepegawaian', 'Status'];
        rows = data.map((d, i) => [i + 1, d.nama, d.nip || '-', d.nuptk || '-', d.jabatan, d.statusKepegawaian, d.status]);
        excelRows = data.map((d, i) => ({ No: i + 1, Nama: d.nama, NIP: d.nip || '-', NUPTK: d.nuptk || '-', Jabatan: d.jabatan, Pendidikan: d.pendidikan, Kepegawaian: d.statusKepegawaian, Status: d.status }));
      } else if (key === 'staff') {
        title = 'Laporan Data Pegawai';
        const data = await listCollection<Staff>('staff', [], 300);
        cols = ['No', 'Nama', 'NIP', 'Jabatan', 'Pendidikan', 'Kepegawaian', 'Status'];
        rows = data.map((d, i) => [i + 1, d.nama, d.nip || '-', d.jabatan, d.pendidikan, d.statusKepegawaian, d.status]);
        excelRows = data.map((d, i) => ({ No: i + 1, Nama: d.nama, NIP: d.nip || '-', Jabatan: d.jabatan, Pendidikan: d.pendidikan, Kepegawaian: d.statusKepegawaian, Status: d.status }));
      } else if (key === 'incoming_letters') {
        title = 'Laporan Surat Masuk';
        const data = await listCollection<IncomingLetter>('incoming_letters', [], 400);
        cols = ['No', 'No. Agenda', 'No. Surat', 'Tgl Terima', 'Pengirim', 'Perihal', 'Status'];
        rows = data.map((d, i) => [i + 1, d.nomorAgenda, d.nomorSurat, d.tanggalDiterima, d.pengirim, d.perihal, d.status]);
        excelRows = data.map((d, i) => ({ No: i + 1, 'No. Agenda': d.nomorAgenda, 'No. Surat': d.nomorSurat, 'Tgl Diterima': d.tanggalDiterima, Pengirim: d.pengirim, Perihal: d.perihal, Status: d.status }));
      } else if (key === 'outgoing_letters') {
        title = 'Laporan Surat Keluar';
        const data = await listCollection<OutgoingLetter>('outgoing_letters', [], 400);
        cols = ['No', 'No. Surat', 'Tanggal', 'Jenis', 'Tujuan', 'Perihal', 'Status'];
        rows = data.map((d, i) => [i + 1, d.nomorSurat, d.tanggalSurat, d.jenisSurat, d.tujuan, d.perihal, d.status]);
        excelRows = data.map((d, i) => ({ No: i + 1, 'No. Surat': d.nomorSurat, Tanggal: d.tanggalSurat, Jenis: d.jenisSurat, Tujuan: d.tujuan, Perihal: d.perihal, Status: d.status }));
      } else if (key === 'inventory') {
        title = 'Laporan Inventaris Barang';
        const data = await listCollection<InventoryItem>('inventory', [], 400);
        cols = ['No', 'Kode', 'Nama Barang', 'Jml', 'Tahun', 'Kondisi', 'Lokasi'];
        rows = data.map((d, i) => [i + 1, d.kodeBarang, d.namaBarang, `${d.jumlah} ${d.satuan || ''}`, d.tahunPengadaan, d.kondisi, d.lokasi]);
        excelRows = data.map((d, i) => ({ No: i + 1, Kode: d.kodeBarang, 'Nama Barang': d.namaBarang, Jumlah: d.jumlah, Tahun: d.tahunPengadaan, Kondisi: d.kondisi, Lokasi: d.lokasi }));
      } else if (key === 'attendance') {
        title = 'Laporan Absensi Guru & Pegawai';
        const data = await listCollection<AttendanceRecord>('attendance', [], 500);
        cols = ['No', 'Tanggal', 'Nama', 'Kategori', 'Masuk', 'Pulang', 'Status'];
        rows = data.map((d, i) => [i + 1, d.tanggal, d.personNama, d.personType, d.jamMasuk || '-', d.jamPulang || '-', d.status]);
        excelRows = data.map((d, i) => ({ No: i + 1, Tanggal: d.tanggal, Nama: d.personNama, Kategori: d.personType, Masuk: d.jamMasuk || '-', Pulang: d.jamPulang || '-', Status: d.status }));
      } else if (key === 'finances') {
        title = 'Laporan Keuangan Sekolah';
        const data = await listCollection<FinanceRecord>('finances', [], 500);
        cols = ['No', 'Tanggal', 'No. Bukti', 'Jenis', 'Kategori', 'Uraian', 'Nominal'];
        rows = data.map((d, i) => [i + 1, d.tanggal, d.nomorBukti, d.jenis, d.kategori, d.uraian, d.nominal]);
        excelRows = data.map((d, i) => ({ No: i + 1, Tanggal: d.tanggal, 'No. Bukti': d.nomorBukti, Jenis: d.jenis, Kategori: d.kategori, Uraian: d.uraian, Nominal: d.nominal }));
      } else if (key === 'tasks') {
        title = 'Laporan Pekerjaan Tata Usaha';
        const data = await listCollection<TaskItem>('tasks', [], 400);
        cols = ['No', 'Judul Tugas', 'Petugas', 'Tenggat', 'Prioritas', 'Status'];
        rows = data.map((d, i) => [i + 1, d.judul, d.assigneeNama, d.tenggatWaktu, d.prioritas, d.status]);
        excelRows = data.map((d, i) => ({ No: i + 1, Judul: d.judul, Petugas: d.assigneeNama, Tenggat: d.tenggatWaktu, Prioritas: d.prioritas, Status: d.status }));
      } else if (key === 'activity_logs') {
        title = 'Laporan Aktivitas Pengguna';
        const data = await fetchAllActivityLogs(250);
        cols = ['No', 'Petugas', 'Peran', 'Aksi', 'Modul', 'Detail', 'Status'];
        rows = data.map((d: ActivityLog, i) => [i + 1, d.actorName, d.actorRole, d.action, d.module, d.detail, d.status]);
        excelRows = data.map((d: ActivityLog, i) => ({ No: i + 1, Petugas: d.actorName, Peran: d.actorRole, Aksi: d.action, Modul: d.module, Detail: d.detail, Status: d.status }));
      }

      if (format === 'pdf') {
        exportTableToPDF(title, `Dicetak pada ${new Date().toLocaleDateString('id-ID')} · Total ${rows.length} baris`, cols, rows, schoolSetting, `${key}_SMPN4_Lahomi`);
      } else {
        exportTableToExcel(excelRows, title.slice(0, 30), `${key}_SMPN4_Lahomi`);
      }
      showToast(`${title} (${format.toUpperCase()}) berhasil diunduh.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat laporan.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-bold text-[#0F294A]">Pusat Laporan Otomatis</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Semua laporan ditarik langsung dari Cloud Firestore sesuai hak akses peran Anda dan siap cetak dalam format PDF maupun Excel (.xlsx).
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleReports.map((rep) => (
          <div key={rep.key} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#0F294A]">{rep.title}</h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{rep.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => generateReport(rep.key, 'pdf')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] disabled:opacity-50 min-h-[38px]"
              >
                {busyKey === `${rep.key}_pdf` ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                <span>Unduh PDF</span>
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => generateReport(rep.key, 'excel')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 min-h-[38px]"
              >
                {busyKey === `${rep.key}_excel` ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />}
                <span>Unduh Excel</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
