import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { OutgoingLetter, SchoolSetting, Student } from '../types';

export function exportTableToExcel(
  rows: Record<string, unknown>[],
  sheetName: string,
  fileName: string
): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, `${fileName}.xlsx`);
}

export async function parseStudentsFromExcel(
  file: File
): Promise<Array<Omit<Student, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>>> {
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Ukuran file Excel maksimal 2 MB.');
  }
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

  return rawRows
    .map((row) => {
      const nis = String(row.NIS || row.nis || '').trim().slice(0, 30);
      const nisn = String(row.NISN || row.nisn || '').trim().slice(0, 30);
      const nama = String(row.Nama || row.nama || row['Nama Lengkap'] || '').trim().slice(0, 120);
      if (!nama || (!nis && !nisn)) return null;

      const jkRaw = String(row['Jenis Kelamin'] || row.JK || row.jenisKelamin || 'L').trim().toUpperCase();
      const jenisKelamin: 'L' | 'P' = jkRaw.startsWith('P') ? 'P' : 'L';
      const statusRaw = String(row.Status || row.status || 'AKTIF').trim().toUpperCase();
      const status: Student['status'] =
        statusRaw === 'MUTASI' || statusRaw === 'LULUS' || statusRaw === 'NONAKTIF'
          ? statusRaw
          : 'AKTIF';

      return {
        nis: nis || '-',
        nisn: nisn || '-',
        nama,
        tempatLahir: String(row['Tempat Lahir'] || row.tempatLahir || 'Lahomi').trim().slice(0, 80),
        tanggalLahir: String(row['Tanggal Lahir'] || row.tanggalLahir || '2012-01-01').trim().slice(0, 20),
        jenisKelamin,
        alamat: String(row.Alamat || row.alamat || 'Kec. Lahomi, Kab. Nias Barat').trim().slice(0, 300),
        namaAyah: String(row['Nama Ayah'] || row.namaAyah || '').trim().slice(0, 120),
        namaIbu: String(row['Nama Ibu'] || row.namaIbu || '').trim().slice(0, 120),
        noHpOrtu: String(row['No HP Ortu'] || row.noHpOrtu || '').trim().slice(0, 30),
        tahunMasuk: String(row['Tahun Masuk'] || row.tahunMasuk || '2026').trim().slice(0, 10),
        className: String(row.Kelas || row.className || '').trim().slice(0, 40),
        status,
        catatanMutasi: '',
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

export function exportTableToPDF(
  title: string,
  subtitle: string,
  columns: string[],
  rows: (string | number)[][],
  schoolSetting: SchoolSetting | null,
  fileName: string,
  orientation: 'portrait' | 'landscape' = 'landscape'
): void {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Official Kop Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(schoolSetting?.kopInstansiAtas || 'PEMERINTAH KABUPATEN NIAS BARAT', pageWidth / 2, 14, {
    align: 'center',
  });
  doc.setFontSize(11);
  doc.text(schoolSetting?.kopDinas || 'DINAS PENDIDIKAN', pageWidth / 2, 19, {
    align: 'center',
  });
  doc.setFontSize(14);
  doc.text(schoolSetting?.namaSekolah || 'SMP NEGERI 4 LAHOMI', pageWidth / 2, 25, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const addressLine = `${schoolSetting?.alamat || 'Kecamatan Lahomi'}, Kab. ${schoolSetting?.kabupaten || 'Nias Barat'}, Prov. ${schoolSetting?.provinsi || 'Sumatera Utara'} | NPSN: ${schoolSetting?.npsn || '-'}`;
  doc.text(addressLine, pageWidth / 2, 30, { align: 'center' });

  doc.setLineWidth(0.7);
  doc.line(14, 33, pageWidth - 14, 33);
  doc.setLineWidth(0.2);
  doc.line(14, 34.2, pageWidth - 14, 34.2);

  // Report Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(title.toUpperCase(), 14, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(subtitle, 14, 47);

  autoTable(doc, {
    head: [columns],
    body: rows,
    startY: 51,
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 41, 74], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 160;
  const sigY = Math.min(finalY + 12, doc.internal.pageSize.getHeight() - 32);

  doc.setFontSize(9);
  const sigX = pageWidth - 75;
  doc.text(`Lahomi, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`, sigX, sigY);
  doc.text('Kepala Sekolah,', sigX, sigY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(schoolSetting?.kepalaSekolah || 'Kepala SMP Negeri 4 Lahomi', sigX, sigY + 21);
  doc.setFont('helvetica', 'normal');
  doc.text(`NIP. ${schoolSetting?.nipKepalaSekolah || '-'}`, sigX, sigY + 26);

  doc.save(`${fileName}.pdf`);
}

export function exportOutgoingLetterPDF(
  letter: OutgoingLetter,
  schoolSetting: SchoolSetting | null
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const isApproved = letter.status === 'DISETUJUI' || letter.status === 'DIARSIPKAN';

  // Kop Surat Resmi
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(schoolSetting?.kopInstansiAtas || 'PEMERINTAH KABUPATEN NIAS BARAT', pageWidth / 2, 16, {
    align: 'center',
  });
  doc.text(schoolSetting?.kopDinas || 'DINAS PENDIDIKAN', pageWidth / 2, 21, {
    align: 'center',
  });
  doc.setFontSize(14);
  doc.text(schoolSetting?.namaSekolah || 'SMP NEGERI 4 LAHOMI', pageWidth / 2, 27, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `${schoolSetting?.alamat || 'Kec. Lahomi'}, ${schoolSetting?.kabupaten || 'Nias Barat'}, ${schoolSetting?.provinsi || 'Sumatera Utara'}`,
    pageWidth / 2,
    32,
    { align: 'center' }
  );
  doc.text(
    `NPSN: ${schoolSetting?.npsn || '-'} | Email: ${schoolSetting?.email || '-'}`,
    pageWidth / 2,
    36.5,
    { align: 'center' }
  );

  doc.setLineWidth(0.8);
  doc.line(20, 40, pageWidth - 20, 40);
  doc.setLineWidth(0.25);
  doc.line(20, 41.2, pageWidth - 20, 41.2);

  if (!isApproved) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(180, 30, 30);
    doc.setFontSize(9.5);
    doc.text(
      `[STATUS: ${letter.status.replace('_', ' ')} — DOKUMEN BELUM DISAHKAN KEPALA SEKOLAH]`,
      pageWidth / 2,
      48,
      { align: 'center' }
    );
    doc.setTextColor(15, 23, 42);
  }

  const formattedDate = letter.tanggalSurat
    ? new Date(letter.tanggalSurat).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '-';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text(`Lahomi, ${formattedDate}`, pageWidth - 22, 56, { align: 'right' });

  doc.text('Nomor', 22, 56);
  doc.text(`: ${letter.nomorSurat}`, 44, 56);
  doc.text('Lampiran', 22, 62);
  doc.text(`: ${letter.lampiran || '-'}`, 44, 62);
  doc.text('Perihal', 22, 68);
  const perihalLines = doc.splitTextToSize(`: ${letter.perihal}`, 115);
  doc.text(perihalLines, 44, 68);

  const afterPerihalY = 68 + perihalLines.length * 5.5 + 4;
  doc.text('Kepada Yth.', 22, afterPerihalY);
  doc.setFont('helvetica', 'bold');
  doc.text(letter.tujuan, 22, afterPerihalY + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.text('di Tempat', 22, afterPerihalY + 11);

  const bodyStartY = afterPerihalY + 21;
  const bodyLines = doc.splitTextToSize(letter.isiSurat, pageWidth - 44);
  doc.text(bodyLines, 22, bodyStartY, { lineHeightFactor: 1.45 });

  const sigStartY = Math.min(bodyStartY + bodyLines.length * 6.2 + 14, 245);
  const sigX = pageWidth - 78;

  if (isApproved) {
    doc.text('Kepala Sekolah,', sigX, sigStartY);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.text(`Disahkan secara digital oleh ${letter.approvedByName || 'Kepala Sekolah'}`, sigX, sigStartY + 12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(letter.penandatanganNama || schoolSetting?.kepalaSekolah || 'Kepala Sekolah', sigX, sigStartY + 24);
    doc.setFont('helvetica', 'normal');
    doc.text(`NIP. ${letter.penandatanganNip || schoolSetting?.nipKepalaSekolah || '-'}`, sigX, sigStartY + 29.5);
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Menunggu persetujuan Kepala Sekolah sebelum ditandatangani.', sigX - 15, sigStartY + 8);
    doc.setTextColor(15, 23, 42);
  }

  doc.save(`Surat_${letter.nomorSurat.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}
