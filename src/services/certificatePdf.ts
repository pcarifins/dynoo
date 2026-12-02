import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { Timestamp } from 'firebase/firestore';
import { formatDuration } from './leadTime';
import type { CertificateEvidence } from './certificate';

const regularFont = new URL('../assets/certificate/NotoSans-Regular.ttf', import.meta.url);
const boldFont = new URL('../assets/certificate/NotoSans-Bold.ttf', import.meta.url);
type Fonts = { regular: string; bold: string };

export function certificateTime(value: Timestamp | Date | undefined) {
  const date = value instanceof Timestamp ? value.toDate() : value instanceof Date ? value : undefined;
  return date && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('en-GB', {
    year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23', timeZone: 'Asia/Makassar',
  }).format(date) + ' WITA' : 'Unrecorded';
}

async function fontData(url: URL) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('The certificate font could not be loaded.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  let data = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    data += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(data);
}

export async function downloadCertificate(evidence: CertificateEvidence, checkSession: () => Promise<void>) {
  const [regular, bold] = await Promise.all([fontData(regularFont), fontData(boldFont)]);
  const pdf = buildCertificatePdf(evidence, { regular, bold }, new Date());
  await checkSession();
  pdf.save(`DynoDyn-Testing-Certificate-${evidence.joNumber.replace(/[^A-Za-z0-9_-]/g, '-')}.pdf`);
}

export async function downloadDemoCertificate(evidence: CertificateEvidence) {
  const [regular, bold] = await Promise.all([fontData(regularFont), fontData(boldFont)]);
  buildCertificatePdf(evidence, { regular, bold }, new Date(), 'demo')
    .save(`DynoDyn-DEMO-${evidence.joNumber.replace(/[^A-Za-z0-9_-]/g, '-')}.pdf`);
}

export function buildCertificatePdf(evidence: CertificateEvidence, fonts: Fonts, generated: Date, example: boolean | 'demo' = false) {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', putOnlyUsedFonts: true, compress: true });
  pdf.addFileToVFS('NotoSans-Regular.ttf', fonts.regular);
  pdf.addFileToVFS('NotoSans-Bold.ttf', fonts.bold);
  pdf.addFont('NotoSans-Regular.ttf', 'Noto', 'normal');
  pdf.addFont('NotoSans-Bold.ttf', 'Noto', 'bold');
  const demo = example === 'demo';
  pdf.setProperties({ title: `Testing Certificate | ${evidence.joNumber}`, subject: demo ? 'DEMO ONLY - simulated timestamps and measurements' : 'DynoDyn recorded testing evidence' });
  pdf.setCreationDate(generated);

  const navy = '#142946';
  const blue = '#265982';
  const ink = '#182839';
  const left = 14;
  const width = 182;
  const margin = { left, right: 14, top: 28, bottom: 19 };
  const common = {
    margin, theme: 'grid' as const, showHead: 'everyPage' as const,
    styles: { font: 'Noto', fontSize: 8.5, textColor: ink, cellPadding: 2.3, overflow: 'linebreak' as const, valign: 'middle' as const },
    headStyles: { fillColor: navy, textColor: '#FFFFFF', fontStyle: 'bold' as const },
    alternateRowStyles: { fillColor: '#F1F5F8' },
  };
  let y = 32;
  function title(text: string) {
    if (y > 261) { pdf.addPage(); y = 32; }
    pdf.setFont('Noto', 'bold').setFontSize(12).setTextColor(navy);
    pdf.text(text, left, y);
    y += 4;
  }
  function table(head: string[], body: string[][], widths: number[]) {
    autoTable(pdf, { ...common, startY: y, head: [head], body,
      columnStyles: Object.fromEntries(widths.map((cellWidth, index) => [index, { cellWidth }])),
    });
    y = (pdf as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  }
  const { final, sheet } = evidence;
  pdf.setFont('Noto', 'bold').setFontSize(22).setTextColor(navy);
  pdf.text('Testing Certificate', left, 36);
  pdf.setFont('Noto', 'normal').setFontSize(10).setTextColor(blue);
  pdf.text(demo ? 'DEMO ONLY - simulated timestamps and measurements' : example ? 'EXAMPLE ONLY - synthetic demonstration' : 'Generated from confirmed DynoDyn records', left, 44);
  y = 49;

  table(['Job order and test identification', 'Recorded evidence'], [
    ['Result', `GOOD | ${evidence.mode}`],
    ['Job Order', evidence.joNumber],
    ['Component and unit/model', `${evidence.component} | ${evidence.model}`],
    ['Serial number', evidence.serial],
    ...(evidence.customer ? [['Customer', evidence.customer]] : []),
    ['Testing station', `${final.stationName} (${final.stationCode})`],
    ['Testing operator', `${final.operator} | UID ${final.operatorUid}`],
    ['Received', certificateTime(evidence.receivedAt)],
    ['Performance start', certificateTime(final.startedAt)],
    ['Final GOOD completion', certificateTime(evidence.finishedAt)],
    ['Lead Time from receipt', formatDuration(evidence.leadTimeMs)],
    [demo ? 'Simulated template' : 'Approved template', `${sheet.name} | ${sheet.templateId} r${sheet.templateRevision}`],
    [demo ? 'Simulated standard' : 'Approved engineering standard', `${sheet.profileId} r${sheet.profileRevision}`],
    ['Pinned snapshot', sheet.id],
    ['Final attempt', `${final.id} | Performance #${final.attemptNumber}`],
    ['Generated (device clock)', certificateTime(generated)],
  ], [63, 119]);

  title('Final Performance measurements');
  table(['Measurement', demo ? 'Simulated value' : 'Actual', 'Unit', demo ? 'Simulated limits' : 'Approved limits / criteria', 'Judgment'],
    sheet.fields.filter((field) => Object.hasOwn(final.measurements, field.id)).map((field) => {
      const measurement = final.measurements[field.id];
      const criteria = field.kind === 'number'
        ? [field.min !== null ? `Min ${field.min}` : '', field.max !== null ? `Max ${field.max}` : ''].filter(Boolean).join(' / ')
        : field.kind === 'judgment' ? 'GOOD' : field.kind === 'dropdown'
          ? (field.passing.length ? `Pass: ${field.passing.join(', ')}` : `Choices: ${field.options.join(', ')}`) : '';
      return [field.label, String(measurement.value), measurement.unit || '—', criteria || '—', measurement.result];
    }), [53, 35, 17, 56, 21]);

  if (evidence.history.length || final.retest) {
    title('Annex · Recorded GLT, NG and retest history');
    if (evidence.history.length) table(['Attempt / result', 'Station and operator', 'Recorded timing', 'Retest / notes'],
      evidence.history.map((attempt) => [
        `${attempt.testType} #${attempt.attemptNumber ?? 'unrecorded'} | ${attempt.overallResult || 'Unrecorded'}\n${attempt.id}`,
        `${attempt.stationName || 'Unrecorded'}${attempt.stationCode ? ' (' + attempt.stationCode + ')' : ''}\n${attempt.operator || 'Unrecorded'}`,
        `Start: ${certificateTime(attempt.startedAt)}\nFinish: ${certificateTime(attempt.finishedAt)}`,
        [attempt.retest?.previousAttemptId && `Previous: ${attempt.retest.previousAttemptId}`,
          attempt.retest?.authorizedBy && `Authorized: ${attempt.retest.authorizedBy} · ${certificateTime(attempt.retest.authorizedAt)}`,
          attempt.retest?.correctiveAction, attempt.notes].filter(Boolean).join('\n') || '—',
      ]), [42, 38, 48, 54]);
    if (final.retest) table(['Final retest authorization', 'Recorded evidence'], [
      ['Previous NG attempt', final.retest.previousAttemptId],
      ['Authorized by', `${final.retest.authorizedBy} | UID ${final.retest.authorizedByUid}`],
      ['Authorized at', certificateTime(final.retest.authorizedAt)],
      ['Corrective action', final.retest.correctiveAction],
    ], [63, 119]);
  }

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setFillColor(navy).rect(0, 0, 210, 23, 'F');
    pdf.setFillColor(blue).rect(0, 23, 210, 1.2, 'F');
    pdf.setFont('Noto', 'bold').setFontSize(13).setTextColor('#FFFFFF');
    pdf.text(demo ? 'DYNODYN DEMONSTRATION' : 'KOMATSU REMANUFACTURING ASIA', left, 12);
    pdf.setFont('Noto', 'normal').setFontSize(8);
    pdf.text(demo ? 'DEMO ONLY · SIMULATED DATA' : evidence.joNumber.startsWith('TEST-') ? 'DYNODYN · STAGING ACCEPTANCE ONLY' : example ? 'DYNODYN · EXAMPLE ONLY' : 'DYNODYN · TESTING RECORD', left, 18);
    pdf.setDrawColor('#C7D2DF').line(left, 279, left + width, 279);
    pdf.setFont('Noto', 'normal').setFontSize(7.5).setTextColor(ink);
    pdf.text(demo ? 'SIMULATED TIMESTAMPS AND MEASUREMENTS · NOT VALID FOR QA' : 'System-generated document. No manual signature or separate QA sign-off.', left, 284);
    pdf.text(`Page ${page} / ${pages}`, 196, 290, { align: 'right' });
  }
  return pdf;
}
