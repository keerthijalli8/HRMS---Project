// src/utils/offerletter.js
// TechnoMold offer letter: salary breakup + PDF generation (jsPDF) with Custom Website & Custom Email.
import { jsPDF } from 'jspdf';

export const COMPANY = {
  name: 'TechnoMold IT Solutions PVT LTD',
  phone: '+91 9493945440',
  // కస్టమ్ ఈమెయిల్ మరియు కస్టమ్ వెబ్‌సైట్ (ఒరిజినల్ కాకుండా)
  email: 'hr@technomold-careers.com',
  web: 'https://www.technomold-careers.net',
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

// Annexure-1 breakup (Without Variable Pay)
export function calculateSalaryBreakup(input) {
  const annual = parseAnnualCTC(input);
  if (!annual) return { annual: 0, monthly: 0, rows: [], warning: '' };
  const monthly = Math.round(annual / 12);

  const basic = Math.round(annual * 0.268);
  const ca = 18180;
  const hra = Math.round(basic * 0.5);
  const epf = Math.round(basic * 0.12);
  const health = 11340;
  const gratuity = Math.round(basic * 0.048);
  const empEpf = epf;

  const fixedSum = basic + ca + hra + epf + health + gratuity + empEpf;
  const otherRaw = annual - fixedSum;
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
      { label: 'Total', m: monthly, a: annual, total: true },
    ],
  };
}

/**
 * Builds the offer letter PDF matching the exact template layout.
 */
export function buildOfferPDF(o) {
  const b = calculateSalaryBreakup(o.salary);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 50;
  const maxW = W - M * 2;
  const bottom = H - 70;
  let y = M;

  const ensure = (h) => {
    if (y + h > bottom) {
      doc.addPage();
      y = M;
    }
  };

  const para = (str, { size = 10, bold = false, gap = 8, indent = 0, align = 'left', color = [17, 24, 39] } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lh = size * 1.45;
    doc.splitTextToSize(String(str), maxW - indent).forEach((ln) => {
      ensure(lh);
      doc.text(ln, align === 'right' ? W - M : M + indent, y, { align });
      y += lh;
    });
    y += gap;
  };

  const heading = (str) => {
    ensure(50);
    para(str, { bold: true, size: 11.5, gap: 4 });
  };

  const bullets = (items) => items.forEach((t) => para(`-  ${t}`, { gap: 3, indent: 10 }));

  // ---------- Letter Page ----------
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(COMPANY.name, M, y);
  y += 28;

  para('PRIVATE AND CONFIDENTIAL', { size: 9, bold: true, gap: 0, align: 'right' });
  para(`Date: ${fmtDate(o.generatedOn)}`, { size: 9, gap: 0, align: 'right' });
  if (o.id) para(`Ref: ${o.id}`, { size: 9, gap: 14, align: 'right' });

  para(String(o.candidateName || '').toUpperCase(), { bold: true, gap: 0 });
  if (o.address) para(o.address, { gap: 0 });
  y += 8;
  para(`Dear ${o.candidateName},`, { gap: 6 });
  para(`Welcome to ${COMPANY.name}!`, { bold: true, gap: 8 });

  para(
    `It was a pleasure meeting you to explore a career opportunity with ${COMPANY.name}. ` +
      `Based on our discussions, we are pleased to offer you the position of ${o.position || 'Associate Software Engineer'}, ` +
      `in ${o.band || 'Band 5'}, ${o.level || 'Level 5'} (${o.department || 'Engineering'}) with our organization. ` +
      `Your total annual Cost to Company (CTC) will be INR ${fmtNum(b.annual)}/- per annum. ` +
      `The details of the terms and conditions of the offer of employment are detailed in the enclosed annexure.`
  );
  para(
    `${COMPANY.name} is defined by a strong and intrinsic culture that sets us apart. Our DNA, while evolving ` +
      `through various transformations, has still fundamentally been driven by the same core values. ` +
      `Customer centricity has been one of such tenet that influences every ${COMPANY.name}. We ` +
      `strive to understand our customer's need, staying ahead of the curve to deliver best-in-class service. Equally ` +
      `crucial, is our outcome focus, wherein our eyes stay on the end result without compromising on our quality, ` +
      `ethics and people. We draw our greatest strength from our people. Hence, empowering our workforce has ` +
      `gone hand-in-hand with greater accountability, thereby creating responsible citizens of the world. As we ` +
      `redefine what business success means in the changing landscape, we believe in inculcating the spirit of ` +
      `experimentation so that established systems and ways of doing things are constantly tested, questioned and ` +
      `disrupted. Imagination, innovation and the ability to take risks are fundamental characteristics that make us ` +
      `shatter boundaries.`
  );
  para(
    `These shared values and beliefs are the influencers of everyday work culture at ${COMPANY.name} ` +
      `that has eventually built our ethos. It is what integrates us across technologies, platforms and geographies. ` +
      `We are proud of it and we eagerly welcome you to the ${COMPANY.name} way of life.`
  );
  para(
    `This offer of employment is contingent upon you fulfilling the background verification process that ` +
      `the organization will conduct. We look forward to you joining us at our ${o.workLocation || 'Hyderabad'} ` +
      `office on ${fmtDate(o.joiningDate)}. The reporting time is ${o.reportingTime || '12:00 pm'}. Please keep your recruiter informed, in case of an advancement in the joining date.`
  );
  para(
    o.acceptBy
      ? `Please endorse your acceptance on or before ${fmtDate(o.acceptBy)}.`
      : 'Please endorse your acceptance prior to your scheduled joining date.',
    { bold: true, gap: 16 }
  );

  ensure(100);
  para('Yours sincerely,', { gap: 2 });
  para(`For ${COMPANY.name}`, { bold: true, gap: 30 });
  para(o.signatoryName || 'Authorized Signatory', { bold: true, gap: 0 });
  if (o.signatoryTitle) para(o.signatoryTitle, { gap: 0 });

  // ---------- Annexure 1 ----------
  doc.addPage();
  y = M;
  para('ANNEXURE - 1', { bold: true, size: 12, gap: 6 });
  
  const infoColW = [maxW * 0.35, maxW * 0.65];
  const infoRow = (label, val) => {
    ensure(18);
    doc.setDrawColor(190);
    doc.rect(M, y - 12, maxW, 18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(label, M + 6, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(val || ''), M + infoColW[0] + 6, y);
    y += 18;
  };

  infoRow('Name', o.candidateName);
  infoRow('Band', o.band || 'Band 5');
  infoRow('Level', o.level || 'Level 5');
  infoRow('Designation', o.position || 'Associate Software Engineer');
  y += 10;

  const colW = [maxW * 0.52, maxW * 0.24, maxW * 0.24];
  const tRow = (cells, { bold = false, fill = null } = {}) => {
    const rh = 20;
    ensure(rh);
    if (fill) {
      doc.setFillColor(...fill);
      doc.rect(M, y - 14, maxW, rh, 'F');
    }
    doc.setDrawColor(190);
    doc.rect(M, y - 14, maxW, rh);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(9.5);
    doc.text(cells[0], M + 6, y);
    doc.text(cells[1], M + colW[0] + colW[1] - 6, y, { align: 'right' });
    doc.text(cells[2], M + maxW - 6, y, { align: 'right' });
    y += rh;
  };

  tRow(['SALARY COMPONENT', 'MONTHLY GROSS', 'ANNUAL GROSS'], { bold: true, fill: [230, 234, 242] });
  b.rows.forEach((r) =>
    tRow([r.label, fmtNum(r.m), fmtNum(r.a)], {
      bold: !!(r.bold || r.total),
      fill: r.total ? [215, 225, 242] : r.bold ? [243, 244, 247] : null,
    })
  );
  y += 10;
  if (b.warning) para(`Note: ${b.warning}`, { size: 9, gap: 6 });

  para('Note:\n1. As per Statutory regulations, if you are covered under Payment of Bonus act, this component will be paid as "Bonus"; if not, it will be paid as "Ex-Gratia".', { size: 8.5, gap: 12 });

  // ---------- Additional Benefits ----------
  heading('Additional Benefits');
  bullets([
    'Additionally, you shall be eligible for gratuity as per the gratuity act, subject to 5 years of continuous employment with the organization.',
    'You are covered under the Company\'s Group Mediclaim Insurance policy. This mandatory coverage also includes your spouse and up to two children. As per the policy, you also have the option to enroll your dependents (parents/parents-in-law) by paying the applicable additional premium.',
    'You are covered under the Company\'s Group Personal Accident Insurance policy.',
    'You are covered under the Company\'s Standard Group Term Life Insurance policy. This benefit is extended only to the employee.',
    'As per the Maternity Benefit (Amendment) Act, 2017, women employees are eligible for Maternity Leave of 26 weeks. Adoption Leave and Paternity Leave are also applicable as the case may be. Please refer to the Company Policy for more details.',
  ]);
  y += 8;

  // ---------- Onboarding Documents & Custom Portal Link ----------
  heading('Onboarding Documents Submission');
  para('Please submit your mandatory onboarding verification documents securely using the custom portal link provided below:', { size: 9.5 });
  const portalUrl = `https://www.technomold-careers.net/onboarding/upload?id=${o.candidateId || o.id || 'CAND'}`;
  para(portalUrl, { size: 9.5, color: [30, 58, 138], gap: 12 });

  // ---------- Footer on every page ----------
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(190);
    doc.line(M, H - 58, W - M, H - 58);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110);
    doc.text(`Tel: ${COMPANY.phone}  |  ${COMPANY.email}  |  ${COMPANY.web}`, W / 2, H - 46, { align: 'center' });
    doc.splitTextToSize(COMPANY.address, maxW).forEach((l, k) => {
      doc.text(l, W / 2, H - 35 + k * 9, { align: 'center' });
    });
    doc.text(`Page ${i} of ${n}`, W - M, H - 12, { align: 'right' });
    doc.setTextColor(0);
  }

  return doc;
}

export function offerFileName(o) {
  return `Offer_Letter_${String(o.candidateName || 'Candidate').replace(/[^a-z0-9]+/gi, '_')}.pdf`;
}

export function downloadOfferLetter(o) {
  const name = offerFileName(o);
  buildOfferPDF(o).save(name);
  return name;
}