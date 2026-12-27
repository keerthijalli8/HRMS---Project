"""Zero-dependency pure-Python PDF 1.4 generator for persisted HRMS payslips.

Produces standards-compliant PDFs with Helvetica/Helvetica-Bold fonts, company info,
employee details, payroll period, earnings breakdown, deductions breakdown, gross, and net pay.
"""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Any


def _pdf_escape(text: Any) -> str:
    s = str(text if text is not None else "")
    # Replace non-latin1 characters like rupee symbol with ASCII-safe INR
    s = s.replace("\u20b9", "INR ").replace("₹", "INR ")
    s = s.encode("latin-1", errors="replace").decode("latin-1")
    return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _fmt_inr(value: Any) -> str:
    try:
        num = Decimal(str(value or 0))
    except Exception:
        num = Decimal("0")
    return f"INR {num:,.2f}"


def generate_payslip_pdf(
    *,
    company_name: str,
    company_address: str,
    payslip_id: str,
    employee_id: str,
    employee_name: str,
    department: str,
    designation: str,
    pay_period: str,
    status: str,
    gross_salary: Any,
    total_deductions: Any,
    net_salary: Any,
    earnings: list[tuple[str, Any]],
    deductions: list[tuple[str, Any]],
    employer_contributions: list[tuple[str, Any]] | None = None,
) -> bytes:
    """Build a valid single-page A4 PDF (595 x 842 pt) from persisted payslip data."""
    cmds: list[str] = []

    def rect(x: float, y: float, w: float, h: float, fill_rgb: tuple[float, float, float]) -> None:
        r, g, b = fill_rgb
        cmds.append(f"{r:.3f} {g:.3f} {b:.3f} rg {x:.1f} {y:.1f} {w:.1f} {h:.1f} re f")

    def line(x1: float, y1: float, x2: float, y2: float, stroke_rgb: tuple[float, float, float] = (0.82, 0.85, 0.89)) -> None:
        r, g, b = stroke_rgb
        cmds.append(f"{r:.3f} {g:.3f} {b:.3f} RG 0.8 w {x1:.1f} {y1:.1f} m {x2:.1f} {y2:.1f} l S")

    def text(x: float, y: float, value: str, *, size: int = 10, bold: bool = False, rgb: tuple[float, float, float] = (0.06, 0.09, 0.16)) -> None:
        font = "F2" if bold else "F1"
        r, g, b = rgb
        cmds.append(
            f"BT {r:.3f} {g:.3f} {b:.3f} rg /{font} {size} Tf 1 0 0 1 {x:.1f} {y:.1f} Tm ({_pdf_escape(value)}) Tj ET"
        )

    # Header Banner
    rect(0, 745, 595, 97, (0.05, 0.35, 0.36))
    text(40, 804, company_name or "HRMS Organization", size=17, bold=True, rgb=(1, 1, 1))
    text(40, 784, company_address or "Official Salary Statement", size=9, rgb=(0.86, 0.96, 0.96))
    text(410, 804, "PAYSLIP", size=16, bold=True, rgb=(1, 1, 1))
    text(410, 784, pay_period, size=10, rgb=(0.86, 0.96, 0.96))
    text(410, 766, f"Ref: {payslip_id} | {status}", size=8, rgb=(0.86, 0.96, 0.96))

    # Employee Metadata Card
    rect(40, 645, 515, 82, (0.96, 0.97, 0.98))
    line(40, 645, 555, 645)
    line(40, 727, 555, 727)
    text(54, 706, "EMPLOYEE INFORMATION", size=8, bold=True, rgb=(0.35, 0.42, 0.50))
    text(54, 686, f"Name: {employee_name}", size=10, bold=True)
    text(54, 668, f"Employee ID: {employee_id}", size=9)
    text(54, 653, f"Department: {department or '—'}", size=9)
    text(310, 686, f"Designation: {designation or '—'}", size=9)
    text(310, 668, f"Pay Period: {pay_period}", size=9)
    text(310, 653, f"Status: {status}", size=9)

    # Earnings & Deductions Table Headers
    y_top = 615
    rect(40, y_top, 250, 22, (0.09, 0.45, 0.44))
    text(50, y_top + 7, "EARNINGS", size=9, bold=True, rgb=(1, 1, 1))
    text(220, y_top + 7, "AMOUNT", size=9, bold=True, rgb=(1, 1, 1))

    rect(305, y_top, 250, 22, (0.65, 0.17, 0.17))
    text(315, y_top + 7, "DEDUCTIONS", size=9, bold=True, rgb=(1, 1, 1))
    text(485, y_top + 7, "AMOUNT", size=9, bold=True, rgb=(1, 1, 1))

    # Rows
    y = y_top - 18
    for label, amt in earnings:
        text(50, y, label, size=9)
        text(205, y, _fmt_inr(amt), size=9)
        line(40, y - 5, 290, y - 5, (0.91, 0.93, 0.95))
        y -= 18
    end_earnings_y = y

    y = y_top - 18
    for label, amt in deductions:
        text(315, y, label, size=9)
        text(470, y, _fmt_inr(amt), size=9)
        line(305, y - 5, 555, y - 5, (0.91, 0.93, 0.95))
        y -= 18
    end_deductions_y = y

    totals_y = min(end_earnings_y, end_deductions_y) - 16
    rect(40, totals_y, 250, 22, (0.93, 0.97, 0.96))
    text(50, totals_y + 7, "GROSS EARNINGS", size=9, bold=True)
    text(202, totals_y + 7, _fmt_inr(gross_salary), size=9, bold=True)

    rect(305, totals_y, 250, 22, (0.98, 0.93, 0.93))
    text(315, totals_y + 7, "TOTAL DEDUCTIONS", size=9, bold=True)
    text(468, totals_y + 7, _fmt_inr(total_deductions), size=9, bold=True)

    # Employer Contributions (optional)
    next_y = totals_y - 36
    if employer_contributions:
        text(40, next_y + 12, "EMPLOYER CONTRIBUTIONS (NON-DEDUCTED)", size=8, bold=True, rgb=(0.35, 0.42, 0.50))
        cy = next_y - 4
        for label, amt in employer_contributions:
            text(50, cy, f"{label}: {_fmt_inr(amt)}", size=9, rgb=(0.25, 0.30, 0.38))
            cy -= 15
        next_y = cy - 16

    # Net Payable Highlight Box
    rect(40, next_y - 10, 515, 42, (0.05, 0.35, 0.36))
    text(56, next_y + 8, "NET SALARY PAYABLE", size=11, bold=True, rgb=(0.86, 0.96, 0.96))
    text(385, next_y + 6, _fmt_inr(net_salary), size=14, bold=True, rgb=(1, 1, 1))

    # Footer
    generated = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    line(40, 72, 555, 72)
    text(40, 54, f"System-generated payslip from persisted HRMS records ({payslip_id}). Generated on {generated}.", size=8, rgb=(0.45, 0.50, 0.56))
    text(40, 40, "This is a computer-generated document and does not require a physical signature.", size=8, rgb=(0.45, 0.50, 0.56))

    stream = "\n".join(cmds).encode("latin-1", errors="replace")

    objects: list[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
        f"6 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("ascii") + stream + b"\nendstream\nendobj\n",
    ]

    buf = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(buf))
        buf.extend(obj)

    xref_pos = len(buf)
    buf.extend(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    buf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    return bytes(buf)
