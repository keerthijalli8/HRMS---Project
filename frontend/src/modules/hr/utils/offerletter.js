// src/modules/hr/utils/offerletter.js
// TechnoMold Offer Letter: Indian CTC breakup (with Variable Pay) + branded multi-page PDF generation.
import { jsPDF } from 'jspdf';
import { TECHNOMOLD_LOGO_DATA_URL } from '../../manager/utils/logoData.js';

export const COMPANY = {
  name: 'TechnoMold IT Solutions PVT LTD',
  phone: '+91 9493945440',
  email: 'info@moldite.com',
  web: 'https://moldite.com',
  address:
    'H-05, G-Floor, Modern Profound Tech Park, White Field Rd, Kondapur, Whitefields, Gachibowli, Hyderabad, Telangana 500084',
};

export const fmtNum = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');

export const fmtDate = (d) => {
  if (!d) return '';
  const s = String(d);
  const dt = new Date(s.length === 10 ? `${s}T00:00:00` : s);
  return isNaN(dt)
    ? s
    : dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
};

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n) {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigitsToWords(n) {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (!h) return twoDigitsToWords(rem);
  return rem ? `${ONES[h]} Hundred ${twoDigitsToWords(rem)}` : `${ONES[h]} Hundred`;
}

export function amountInIndianWords(amount) {
  const num = Math.round(Number(amount) || 0);
  if (num <= 0) return 'Zero';
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const rest = num % 1000;
  const parts = [];
  if (crore) parts.push(`${twoDigitsToWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (rest) parts.push(threeDigitsToWords(rest));
  return `${parts.join(' ')} rupees only`;
}

// "4.5 LPA" -> 450000, "4,50,000" -> 450000. Returns 0 if it cannot be parsed.
export function parseAnnualCTC(input) {
  if (input === undefined || input === null || input === '') return 0;
  const str = String(input).toLowerCase().replace(/,/g, '').trim();
  const m = str.match(/\d+(\.\d+)?/);
  if (!m) return 0;
  let val = parseFloat(m[0]);
  if (str.includes('lpa') || str.includes('lakh') || str.includes('lac') || val < 100) {
    val = val * 100000;
  }
  return Math.round(val) || 0;
}

// Annexure-1 breakup (supports Fixed + Quarterly Variable Pay structure)
export function calculateSalaryBreakup(input) {
  const annual = parseAnnualCTC(input);
  if (!annual) return { annual: 0, monthly: 0, rows: [], warning: '' };
  const monthly = Math.round(annual / 12);

  const basic = Math.round(annual * 0.268);
  const ca = 18180;
  const hra = Math.round((basic * 0.5) / 12) * 12;
  const epf = Math.round((basic * 0.12) / 12) * 12;
  const health = 11340;
  const gratuity = Math.round((basic * 0.04806) / 12) * 12;
  const empEpf = epf;

  const fixedSum = basic + ca + hra + epf + health + gratuity + empEpf;
  const targetBase = Math.round((annual * 2) / 3);
  const rawVariable = Math.max(0, annual - Math.max(fixedSum, targetBase + epf + health + gratuity + empEpf));
  const variablePay = Math.round(rawVariable / 12) * 12;
  const otherRaw = annual - (fixedSum + variablePay);
  const other = Math.max(0, otherRaw);
  const warning =
    otherRaw < 0
      ? 'CTC is too low for the fixed components, so the breakup will not add up to the total. Increase the CTC.'
      : '';

  const base = basic + ca + hra + other;
  const gross = base + epf + health + gratuity;
  const mo = (x) => Math.round(x / 12);

  return {
    annual,
    monthly,
    warning,
    rows: [
      { label: 'Basic Salary', m: mo(basic), a: basic },
      { label: 'Conveyance Allowance (CA)', m: mo(ca), a: ca },
      { label: 'House Rent Allowance (HRA)', m: mo(hra), a: hra },
      { label: 'Other Allowances', m: mo(other), a: other },
      { label: 'Base Compensation', m: mo(base), a: base, bold: true },
      { label: 'Employee Provident Fund (EPF)', m: mo(epf), a: epf },
      { label: 'Health Insurance', m: mo(health), a: health },
      { label: 'Gratuity Fund', m: mo(gratuity), a: gratuity },
      { label: 'Gross Compensation', m: mo(gross), a: gross, bold: true },
      { label: 'Employer Provident Fund', m: mo(empEpf), a: empEpf },
      { label: 'Variable Pay', m: mo(variablePay), a: variablePay },
      { label: 'Total', m: monthly, a: annual, total: true },
    ],
  };
}

/**
 * Builds the branded multi-page TechnoMold offer letter PDF.
 */
export function buildOfferPDF(o) {
  const b = calculateSalaryBreakup(o.salary);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 50;
  const maxW = W - M * 2;
  const topStart = 96;
  const bottom = H - 76;
  let y = topStart;

  const ensure = (h) => {
    if (y + h > bottom) {
      doc.addPage();
      y = topStart;
    }
  };

  const para = (str, { size = 10, bold = false, gap = 8, indent = 0, align = 'left', color = [17, 24, 39] } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lh = size * 1.45;
    doc.splitTextToSize(String(str), maxW - indent).forEach((ln) => {
      ensure(lh);
      const x = align === 'center' ? W / 2 : align === 'right' ? W - M : M + indent;
      doc.text(ln, x, y, { align });
      y += lh;
    });
    y += gap;
  };

  const sectionHeading = (str) => {
    ensure(30);
    para(str, { bold: true, size: 10.5, gap: 4, color: [15, 39, 71] });
  };

  const clause = (num, body, { gap = 5, indent = 16 } = {}) => {
    ensure(20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39);
    doc.text(String(num), M + indent, y);
    const textIndent = indent + 30;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const lh = 9.5 * 1.42;
    const lines = doc.splitTextToSize(String(body), maxW - textIndent);
    lines.forEach((ln, idx) => {
      if (idx > 0) ensure(lh);
      doc.text(ln, M + textIndent, y);
      y += lh;
    });
    y += gap;
  };

  const bullets = (items) => items.forEach((t) => para(`•  ${t}`, { size: 9.8, gap: 6, indent: 10 }));

  const positionTitle = String(o.position || 'Associate Software Engineer.').trim();
  const candidateUpper = String(o.candidateName || 'Candidate').trim().toUpperCase();
  const addressLines = String(o.address || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const issueDateFormatted = fmtDate(o.generatedOn) || fmtDate(new Date().toISOString().slice(0, 10));
  const joiningFormatted = fmtDate(o.joiningDate) || 'Scheduled Joining Date';
  const acceptByFormatted = fmtDate(o.acceptBy) || joiningFormatted;
  const bandLabel = o.band || 'Band 5';
  const levelLabel = o.level || 'Level 5';
  const workCity = o.workLocation || 'Hyderabad';
  const reportingTime = o.reportingTime || '12:00 pm';
  const trainingStipendText = o.trainingStipend || 'INR 22,000 (Rupees Twenty-Two Thousand Only)';

  // ---------- Page 1: Fixed Offer Letter Format (Person + Salary Dynamic Only) ----------
  para('PRIVATE AND CONFIDENTIAL', { size: 10.5, bold: true, gap: 10, align: 'center' });
  para(issueDateFormatted, { size: 10, gap: 10 });

  para(candidateUpper, { bold: true, size: 10.2, gap: addressLines.length ? 2 : 10 });
  if (addressLines.length) {
    addressLines.forEach((line, idx) => {
      para(line, { bold: true, size: 9.8, gap: idx === addressLines.length - 1 ? 10 : 1 });
    });
  }

  para(`Dear ${candidateUpper},`, { bold: true, size: 10, gap: 8 });
  para(`Welcome to ${COMPANY.name}!`, { bold: true, size: 10, gap: 10 });

  para(
    `It was a pleasure meeting you to explore a career opportunity with ${COMPANY.name}. Based on our discussions, we are pleased to offer you the position of ${positionTitle}, in ${bandLabel}, ${levelLabel} with our organization. The gross compensation will be INR ${fmtNum(b.annual)}/- (${amountInIndianWords(b.annual)}) per annum. The details of the terms and conditions of the offer of employment are detailed in the enclosed annexure.`,
    { size: 10, gap: 9 }
  );

  // Static Company Culture Statements (unchanged across all generated offers)
  para(
    `${COMPANY.name} is defined by a strong culture built around core values that guide our teams across every transformation. Customer focus remains central to delivering reliable, high-value solutions. Equally important is outcome ownership—staying committed to quality, ethics, and timely results. We believe empowering our people with clear accountability enables sustainable innovation and continuous improvement.`,
    { size: 10, gap: 9 }
  );
  para(
    `These shared principles shape the everyday work environment at ${COMPANY.name} across our projects and engineering practices, and we look forward to welcoming you into our team.`,
    { size: 10, gap: 9 }
  );

  para(
    `This offer of employment is contingent upon completing the organization's background verification process. We look forward to your joining at our ${workCity} office on ${joiningFormatted} at ${reportingTime}. Please keep HR informed in advance if there is any change in your joining schedule.`,
    { size: 10, gap: 9 }
  );
  para(`Please endorse your acceptance on or before ${acceptByFormatted}.`, { bold: true, size: 10, gap: 12 });

  // ---------- Page 2: ANNEXURE - 1 (Person Info + Dynamic Salary Breakup) ----------
  doc.addPage();
  y = topStart;
  para('ANNEXURE - 1', { bold: true, size: 12, gap: 10, align: 'center' });

  const infoColW = [maxW * 0.35, maxW * 0.65];
  const infoRow = (label, val) => {
    ensure(20);
    doc.setDrawColor(190);
    doc.rect(M, y - 13, maxW, 20);
    doc.line(M + infoColW[0], y - 13, M + infoColW[0], y + 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39);
    doc.text(label, M + 8, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(val || ''), M + infoColW[0] + 8, y);
    y += 20;
  };

  infoRow('Name', candidateUpper);
  infoRow('Band', bandLabel);
  infoRow('Level', levelLabel);
  infoRow('Designation', positionTitle);
  y += 14;

  const colW = [maxW * 0.52, maxW * 0.24, maxW * 0.24];
  const tRow = (cells, { bold = false, fill = null, textColor = [17, 24, 39] } = {}) => {
    const rh = 22;
    ensure(rh);
    if (fill) {
      doc.setFillColor(...fill);
      doc.rect(M, y - 15, maxW, rh, 'F');
    }
    doc.setDrawColor(190);
    doc.rect(M, y - 15, maxW, rh);
    doc.line(M + colW[0], y - 15, M + colW[0], y + 7);
    doc.line(M + colW[0] + colW[1], y - 15, M + colW[0] + colW[1], y + 7);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...textColor);
    doc.text(cells[0], M + 8, y);
    doc.text(cells[1], M + colW[0] + colW[1] - 8, y, { align: 'right' });
    doc.text(cells[2], M + maxW - 8, y, { align: 'right' });
    y += rh;
  };

  tRow(['SALARY COMPONENT', 'MONTHLY GROSS', 'ANNUAL GROSS'], {
    bold: true,
    fill: [189, 179, 132],
    textColor: [17, 24, 39],
  });
  b.rows.forEach((r) =>
    tRow([r.label, fmtNum(r.m), fmtNum(r.a)], {
      bold: !!(r.bold || r.total),
      fill: r.total ? [232, 236, 244] : r.bold ? [246, 247, 249] : null,
    })
  );
  y += 12;
  if (b.warning) para(`Note: ${b.warning}`, { size: 9, gap: 6 });

  para('Note:', { bold: true, size: 9, gap: 3 });
  para(
    '1. As per statutory regulations, if covered under the Payment of Bonus Act, applicable bonus will be paid accordingly; otherwise it is administered as Ex-Gratia.\n2. Variable Pay (if applicable) is payable quarterly based on 100% target achievement as governed by the company Variable Pay Plan.',
    { size: 8.5, gap: 8 }
  );

  // ---------- Page 3: Additional Benefits (Fixed Company Policy) ----------
  doc.addPage();
  y = topStart;
  sectionHeading('Additional Benefits');
  bullets([
    'Gratuity eligibility upon completion of five years of continuous employment in accordance with the Payment of Gratuity Act.',
    'Mandatory coverage under the Company Group Mediclaim Insurance policy covering self, spouse, and up to two children, with optional coverage for parents/parents-in-law on applicable premium payment.',
    'Coverage under the Company Group Personal Accident Insurance policy.',
    'Coverage under the Company Standard Group Term Life Insurance policy (extended to the employee).',
    'Maternity Leave up to 26 weeks under the Maternity Benefit (Amendment) Act, 2017, along with Adoption and Paternity Leave benefits per company policy.',
  ]);

  // ---------- ANNEXURE - 2 (Fixed Standard Terms of Employment; Designation in Training Clause Only) ----------
  doc.addPage();
  y = topStart;
  para('ANNEXURE - 2', { bold: true, size: 12, gap: 4, align: 'center' });
  para('TERMS OF EMPLOYMENT', { bold: true, size: 10.5, gap: 10, align: 'center' });
  para(
    `Your employment with ${COMPANY.name} ("The Company") is governed by company HR policies as updated from time to time. The principal terms of appointment are set out below:`,
    { size: 9.5, gap: 8 }
  );

  sectionHeading('1) Hours of Work');
  clause('1.1.', 'A standard working day comprises nine working hours, aligned with project schedules.');
  clause('1.2.', 'Work may be scheduled in shifts across operational days subject to applicable labor laws, with advance notice of shift changes.');
  clause('1.3.', 'Operational requirements may occasionally necessitate extended hours beyond standard shift timings.');
  clause('1.4.', 'Employees deployed at client locations will observe the working hours applicable at the respective client site.');

  sectionHeading('2) Place of Employment');
  clause('2.1.', 'You may be transferred or deputed to any company office, department, affiliate, or client location in India or abroad as required by business needs.');
  clause('2.2.', 'During such transfer or deputation, compensation and benefits will continue under prevailing company policy.');

  sectionHeading('3) Travel');
  para('Official domestic or international travel may be required in connection with your duties at reasonable notice.', { size: 9.5, indent: 16, gap: 6 });

  sectionHeading('4) Salary and Benefits');
  clause('4.1.', 'Compensation is reviewed annually based on individual performance, role contribution, and company policy.');
  clause('4.2.', 'Future salary revisions depend on performance assessments and overall organizational guidelines.');
  clause('4.3.', 'Additional benefits remain governed by active company benefit policies, which the Company may update periodically.');

  sectionHeading('5) Relocation');
  clause('5.1.', 'Approved relocation reimbursements are governed by company policy and are recoverable if separation occurs within 12 months of joining.');

  sectionHeading('6) Leave Entitlement Policy');
  para('Annual paid leave, sick leave, and holiday entitlements follow the Company HR Leave Policy available on onboarding.', { size: 9.5, indent: 16, gap: 6 });

  sectionHeading('7) Termination & Notice Period');
  clause('7.1.', 'Employment may be terminated by either party by serving three months prior written notice.');
  clause('7.2.', 'The Company reserves the right to pay or adjust salary in lieu of the notice period at its discretion.');
  clause('7.3.', 'Resignation acceptance remains subject to fulfilling the applicable notice period and completing asset/knowledge handover clearances.');
  clause('7.4.', 'The Company may terminate employment immediately without notice for willful neglect of duty, misconduct, policy breach, or submission of falsified verification documents.');

  sectionHeading('8) Mode of Communication');
  para('Official notices will be delivered via your registered email address or correspondence address on record.', { size: 9.5, indent: 16, gap: 6 });

  sectionHeading('9) Confidentiality');
  clause('9.1.', 'During employment and thereafter, you shall maintain strict confidentiality over all proprietary business, technical, source code, client, pricing, and operational information.');
  clause('9.2.', 'All company documents, storage media, and access credentials must be returned promptly upon project completion or separation.');

  sectionHeading('10) Intellectual Property');
  clause('10.1.', 'All software, designs, inventions, documentation, and work product created during employment belong exclusively to the Company.');
  clause('10.2.', 'You agree to execute any documents required to confirm Company ownership over such intellectual property.');

  sectionHeading('11) Data Privacy Compliance');
  clause('11.1.', 'You consent to lawful HR processing of personal identity, payroll, and verification records strictly in accordance with the Company Data Privacy Policy.');
  clause('11.2.', 'You agree to safeguard any personal or client data accessed in the course of employment.');

  sectionHeading('12) Non-Compete & Non-Solicitation');
  clause('12.1.', 'During employment and for one year following separation, you shall not solicit Company employees, divert Company clients, or disclose confidential customer relationships.');

  sectionHeading('13) Warranty, Indemnification & Retirement');
  clause('13.1.', 'You warrant that joining the Company does not breach any prior non-compete or confidentiality agreement, and you hold valid qualifications for the role.');
  clause('13.2.', 'Standard retirement age under Company policy is completion of sixty years of age.');

  sectionHeading('14) Training Period and Stipend');
  para(
    `You will undergo an initial onboarding/training period from the date of joining, during which you will receive a consolidated monthly stipend of ${trainingStipendText} (where applicable to trainees/freshers). Upon satisfactory completion of training evaluation, you will continue in your confirmed role as ${positionTitle} under the compensation structure in Annexure-1.`,
    { size: 9.5, indent: 16, gap: 6 }
  );

  sectionHeading('15) General & Jurisdiction');
  clause('15.1.', 'This offer letter and its annexures constitute the entire employment offer, governed by the laws of India with jurisdiction in applicable courts.');

  sectionHeading('16) Background Verification');
  para('This appointment is conditional upon positive verification of academic, identity, and prior employment records; any discrepancy may lead to withdrawal of this offer.', { size: 9.5, indent: 16, gap: 10 });

  // ---------- Acknowledgement & Acceptance Page ----------
  doc.addPage();
  y = topStart;
  para(`Acknowledgement and Acceptance of Appointment with ${COMPANY.name}`, { bold: true, size: 11.5, gap: 14 });
  para(
    `I, ${candidateUpper}, have read and understood the above terms and conditions governing my employment with the company and hereby accept the appointment as ${positionTitle} in totality. I confirm my acceptance of the offer and shall report for work on ${joiningFormatted}.`,
    { size: 10, gap: 36 }
  );
  para('Signature: ________________________          Name: ________________________', { size: 10, gap: 20 });
  para('Date:      ________________________          Place: ________________________', { size: 10, gap: 14 });

  // ---------- Final Page: ANNEXURE - 3 (Fixed Mandatory Documents + HR Contact Table) ----------
  doc.addPage();
  y = topStart;
  para('ANNEXURE - 3', { bold: true, size: 12, gap: 10, align: 'center' });
  para(
    'List of mandatory documents that needs to be uploaded as part of your offer release and onboarding verification formalities:',
    { size: 9.5, gap: 10 }
  );

  const cCols = [46, 136, maxW - 182];
  const checklistHeader = () => {
    const rh = 26;
    ensure(rh);
    doc.setFillColor(15, 39, 71);
    doc.rect(M, y - 17, maxW, rh, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text('Sl. No', M + 8, y);
    doc.text('Details', M + cCols[0] + 10, y);
    doc.text('Description', M + cCols[0] + cCols[1] + 10, y);
    y += rh;
  };
  const checklistRow = (sl, label, desc) => {
    doc.setFontSize(9);
    const labelLines = doc.splitTextToSize(label, cCols[1] - 16);
    const wrapped = doc.splitTextToSize(desc, cCols[2] - 16);
    const rh = Math.max(24, Math.max(labelLines.length, wrapped.length) * 12 + 10);
    ensure(rh);
    doc.setDrawColor(190);
    doc.rect(M, y - 14, maxW, rh);
    doc.line(M + cCols[0], y - 14, M + cCols[0], y - 14 + rh);
    doc.line(M + cCols[0] + cCols[1], y - 14, M + cCols[0] + cCols[1], y - 14 + rh);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(17, 24, 39);
    doc.text(String(sl), M + 12, y);
    doc.setFont('helvetica', 'bold');
    labelLines.forEach((line, idx) => doc.text(line, M + cCols[0] + 10, y + idx * 12));
    doc.setFont('helvetica', 'normal');
    wrapped.forEach((line, idx) => doc.text(line, M + cCols[0] + cCols[1] + 10, y + idx * 12));
    y += rh;
  };

  checklistHeader();
  [
    ['1', 'Photograph', 'Soft copy of white background passport size photograph'],
    ['2', 'Education Documents', 'Highest education; i.e.; degree / post-graduation completion certificate (Provisional Certificate / Consolidated Marks sheets / all semester marks card)'],
    ['3', 'Identity Proof', 'Passport / PAN Card / Election ID / Driving License'],
    ['4', 'Employment Details', 'Current Employment: last 3 months salary slip along with a copy of the offer letter. Previous Employment: Relieving letter / experience letter (which captures start date, end date & position details)'],
    ['5', 'LOA', 'Signed Scanned copy of - Letter of Authorization (LOA)'],
  ].forEach((row) => checklistRow(...row));

  y += 14;
  para(
    `Please note, your offer has been made based on the information furnished by you. If there is a discrepancy in the copies of the documents/certificates provided in support of the above, the company reserves the right to revoke the offer. Being an ISO certified company, it is important to submit these documents on or before your date of joining for verification by ${COMPANY.name}.`,
    { size: 9, gap: 10 }
  );
  para('You are required to report to the HR department on your day of joining.', { size: 9.5, gap: 10 });

  const contactLabelW = maxW * 0.34;
  const contactRow = (k, v) => {
    doc.setFontSize(9.5);
    const wrapped = doc.splitTextToSize(String(v || ''), maxW - contactLabelW - 16);
    const rh = Math.max(22, wrapped.length * 13 + 9);
    ensure(rh);
    doc.setFillColor(244, 246, 249);
    doc.rect(M, y - 14, contactLabelW, rh, 'F');
    doc.setDrawColor(190);
    doc.rect(M, y - 14, maxW, rh);
    doc.line(M + contactLabelW, y - 14, M + contactLabelW, y - 14 + rh);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 24, 39);
    doc.text(k, M + 8, y);
    doc.setFont('helvetica', 'normal');
    wrapped.forEach((line, idx) => doc.text(line, M + contactLabelW + 8, y + idx * 13));
    y += rh;
  };

  contactRow('Contact Person', o.signatoryName || 'Sreekanth');
  contactRow('Contact Email ID', o.hrEmail || 'sreekanth@moldite.com');
  contactRow('Office Address', COMPANY.address);
  contactRow('Reporting Time', reportingTime);

  // ---------- Branded Header Logo & Footer on every page ----------
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    try {
      doc.addImage(TECHNOMOLD_LOGO_DATA_URL, 'PNG', M, 22, 138, 34);
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(15, 39, 71);
      doc.text(COMPANY.name, M, 42);
    }

    doc.setDrawColor(210);
    doc.line(M, H - 62, W - M, H - 62);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(90, 98, 110);
    doc.text(`${COMPANY.phone}  |  ${COMPANY.email}  |  ${COMPANY.web}`, W / 2, H - 48, { align: 'center' });
    doc.splitTextToSize(COMPANY.address, maxW).forEach((ln, idx) => {
      doc.text(ln, W / 2, H - 36 + idx * 9, { align: 'center' });
    });
    doc.text(`Page ${i} of ${totalPages}`, W - M, H - 22, { align: 'right' });

    // Dual-tone bottom brand bar (red + dark navy)
    doc.setFillColor(185, 28, 28);
    doc.rect(0, H - 10, W * 0.45, 10, 'F');
    doc.setFillColor(15, 39, 71);
    doc.rect(W * 0.45, H - 10, W * 0.55, 10, 'F');
    doc.setTextColor(0);
  }

  return doc;
}

export function offerFileName(o) {
  return `Offer_Letter_${String(o?.candidateName || 'Candidate').replace(/[^a-z0-9]+/gi, '_')}.pdf`;
}

export function downloadOfferLetter(o) {
  const name = offerFileName(o);
  buildOfferPDF(o).save(name);
  return name;
}

export function buildOfferPdfBase64(o) {
  const dataUri = buildOfferPDF(o).output('datauristring');
  const commaIdx = dataUri.indexOf(',');
  return commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
}

export function buildOfferMailtoUrl(o) {
  const email = String(o?.email || '').trim();
  const subject = `Offer of Employment - ${o?.position || 'Position'} (${o?.id || 'OFF'}) | ${COMPANY.name}`;
  const portalUrl = `https://www.technomold-careers.net/onboarding/upload?id=${encodeURIComponent(o?.candidateId || o?.id || 'CAND')}`;
  const body = [
    `Dear ${o?.candidateName || 'Candidate'},`,
    '',
    `Please find attached your Offer Letter (${o?.id || ''}) from ${COMPANY.name}.`,
    `Role: ${o?.position || ''} (${o?.department || ''})`,
    `Band / Level: ${o?.band || 'Band 5'}, ${o?.level || 'Level 5'}`,
    o?.salary ? `Annual CTC: ${o.salary}` : '',
    o?.joiningDate ? `Joining Date: ${fmtDate(o.joiningDate)} at ${o?.reportingTime || '12:00 pm'}` : '',
    o?.workLocation ? `Location: ${o.workLocation}` : '',
    o?.acceptBy ? `Accept Offer By: ${fmtDate(o.acceptBy)}` : '',
    '',
    `Onboarding document upload portal: ${portalUrl}`,
    '',
    'Regards,',
    o?.signatoryName || 'HR Manager',
    o?.signatoryTitle || COMPANY.name,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
