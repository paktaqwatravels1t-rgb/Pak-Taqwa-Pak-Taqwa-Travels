import { jsPDF } from 'jspdf';
import { DepositRecord } from '../types/deposit';
import { LOGO_DATA_URI } from './constants';
import { fmtRs, todayISO, toWords } from './formatters';

export function saveBlobFile(filename: string, data: BlobPart, mime: string): boolean {
  try {
    const blob = new Blob([data], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}

export function exportSlipPDF(r: DepositRecord): boolean {
  const doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const NAVY: [number, number, number] = [13, 27, 53];
  const GOLD: [number, number, number] = [240, 180, 41];
  const INK: [number, number, number] = [17, 24, 39];
  const MUTED: [number, number, number] = [71, 85, 105];

  // Outer & inner decorative border
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.8);
  doc.rect(6, 6, W - 12, H - 12);
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.4);
  doc.rect(8, 8, W - 16, H - 16);

  // Header: logo + title + slip badge
  try {
    doc.addImage(LOGO_DATA_URI, 'JPEG', 12, 12, 42, 29.9);
  } catch {
    // ignore image error
  }
  doc.setTextColor(...NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('BANK DEPOSIT VOUCHER', W - 14, 22, { align: 'right' });

  doc.setFillColor(...NAVY);
  doc.roundedRect(W - 52, 27, 38, 9, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text(r.slip, W - 33, 33.2, { align: 'center' });

  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.8);
  doc.line(12, 45, W - 12, 45);

  // Amount block
  doc.setFillColor(...NAVY);
  doc.roundedRect(12, 50, W - 24, 28, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('TOTAL AMOUNT DEPOSITED', 17, 58);

  doc.setTextColor(255, 210, 94);
  doc.setFontSize(20);
  doc.text(fmtRs(r.amount), 17, 68);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  const words = doc.splitTextToSize(toWords(r.amount), W - 34);
  doc.text(words.slice(0, 2), 17, 73.5);

  // Voucher fields (including Entered By)
  const fields: [string, string][] = [
    ['Date', r.date],
    ['Bank', r.bank],
    ['Depositor', r.depositor],
    ['Collected By', r.collector],
    ['Entered By', r.enteredBy || '—'],
  ];
  if (r.note) fields.push(['Note', r.note]);

  let y = 87;
  fields.forEach(([lbl, val]) => {
    doc.setTextColor(...MUTED);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(lbl.toUpperCase(), 14, y);
    doc.setTextColor(...INK);
    doc.setFontSize(10.5);
    const lines = doc.splitTextToSize(String(val), W - 70);
    doc.text(lines.slice(0, 2), 60, y);
    y += Math.max(1, Math.min(2, lines.length)) * 4.8 + 3.6;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(14, y - 4.4, W - 14, y - 4.4);
  });

  // Signatures & footer
  const sy = H - 28;
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.3);
  doc.line(14, sy, 60, sy);
  doc.line(W - 60, sy, W - 14, sy);
  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Collector Signature', 14, sy + 4);
  doc.text('Authorized Signature', W - 14, sy + 4, { align: 'right' });

  doc.setFontSize(7.5);
  doc.text(
    'Pak Taqwa Travels & Tours   |   ' + new Date(r.createdAt).toLocaleString('en-PK'),
    W / 2,
    H - 12,
    { align: 'center' }
  );

  return saveBlobFile(`PakTaqwa_${r.slip}.pdf`, doc.output('arraybuffer'), 'application/pdf');
}

export function exportAllPDF(list: DepositRecord[]): boolean {
  if (!list.length) return false;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const NAVY: [number, number, number] = [13, 27, 53];
  const GOLD: [number, number, number] = [240, 180, 41];

  const cols = ['Slip #', 'Date', 'Depositor', 'Amount (Rs.)', 'Bank', 'Collected By', 'Entered By', 'Note'];
  const colW = [25, 24, 44, 30, 34, 34, 32, 54];

  function header() {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, W, 26, 'F');
    try {
      doc.addImage(LOGO_DATA_URI, 'JPEG', 10, 2, 28, 20);
    } catch {
      // ignore image error
    }
    doc.setTextColor(...NAVY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('DEPOSIT RECORDS REPORT', 44, 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text('Pak Taqwa Travels & Tours', 44, 18);
    doc.text('Generated: ' + new Date().toLocaleString('en-PK'), W - 10, 12, { align: 'right' });
    doc.setFillColor(...GOLD);
    doc.rect(0, 26, W, 1.6, 'F');
  }

  function colHead(yPos: number) {
    doc.setFillColor(...NAVY);
    doc.rect(10, yPos - 5.5, W - 20, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    let x = 10;
    cols.forEach((c, i) => {
      doc.text(c, x + 2, yPos);
      x += colW[i];
    });
  }

  header();
  let y = 38;
  colHead(y);
  y += 8;

  list.forEach((r, ri) => {
    if (y > H - 24) {
      doc.addPage();
      header();
      y = 38;
      colHead(y);
      y += 8;
    }
    if (ri % 2 === 0) {
      doc.setFillColor(238, 242, 250);
      doc.rect(10, y - 5, W - 20, 8, 'F');
    }
    const vals = [
      r.slip,
      r.date,
      r.depositor.length > 22 ? r.depositor.slice(0, 22) + '...' : r.depositor,
      Number(r.amount).toLocaleString('en-PK'),
      r.bank.length > 18 ? r.bank.slice(0, 18) + '...' : r.bank,
      r.collector.length > 18 ? r.collector.slice(0, 18) + '...' : r.collector,
      (r.enteredBy || '-').length > 16 ? r.enteredBy.slice(0, 16) + '...' : r.enteredBy || '-',
      (r.note || '-').length > 28 ? r.note.slice(0, 28) + '...' : r.note || '-',
    ];
    let x = 10;
    doc.setFontSize(8.5);
    vals.forEach((v, i) => {
      if (i === 0) {
        doc.setTextColor(138, 82, 0);
        doc.setFont('helvetica', 'bold');
      } else if (i === 3) {
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'bold');
      } else {
        doc.setTextColor(17, 24, 39);
        doc.setFont('helvetica', 'normal');
      }
      doc.text(String(v), x + 2, y);
      x += colW[i];
    });
    y += 8;
  });

  const grand = list.reduce((s, r) => s + Number(r.amount), 0);
  if (y > H - 20) {
    doc.addPage();
    header();
    y = 38;
  }
  doc.setFillColor(...NAVY);
  doc.rect(10, y, W - 20, 11, 'F');
  doc.setTextColor(255, 210, 94);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `TOTAL: Rs. ${grand.toLocaleString('en-PK')}   (${list.length} records)`,
    W / 2,
    y + 7.3,
    { align: 'center' }
  );

  return saveBlobFile(
    `PakTaqwa_Deposits_${todayISO()}.pdf`,
    doc.output('arraybuffer'),
    'application/pdf'
  );
}
