import pdfMake from "pdfmake/build/pdfmake";
import pdfFonts from "pdfmake/build/vfs_fonts";
import { requireSuperAdminAuthorization } from "./digitalSignature";

pdfMake.addVirtualFileSystem(pdfFonts);

const SIGNATURE_BLOCK_WIDTH = 180;
const SIGNATURE_SCAN_SIZE = 1200;

const normalize = (value) => String(value ?? "-");

// Saved signature canvases can contain uneven transparent padding around the visible ink.
const cropSignatureToVisibleBounds = (source) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onerror = () => reject(new Error("Unable to load the configured signature image."));
  image.onload = () => {
    try {
      const scale = Math.min(1, SIGNATURE_SCAN_SIZE / Math.max(image.naturalWidth, image.naturalHeight));
      const scanWidth = Math.max(1, Math.round(image.naturalWidth * scale));
      const scanHeight = Math.max(1, Math.round(image.naturalHeight * scale));
      const scanCanvas = document.createElement("canvas");
      scanCanvas.width = scanWidth;
      scanCanvas.height = scanHeight;
      const scanContext = scanCanvas.getContext("2d", { willReadFrequently: true });
      if (!scanContext) throw new Error("Unable to inspect the configured signature image.");
      scanContext.drawImage(image, 0, 0, scanWidth, scanHeight);

      const pixels = scanContext.getImageData(0, 0, scanWidth, scanHeight).data;
      let left = scanWidth;
      let top = scanHeight;
      let right = -1;
      let bottom = -1;
      for (let y = 0; y < scanHeight; y += 1) {
        for (let x = 0; x < scanWidth; x += 1) {
          const index = (y * scanWidth + x) * 4;
          const visibleInk = pixels[index + 3] > 8 &&
            (pixels[index] < 245 || pixels[index + 1] < 245 || pixels[index + 2] < 245);
          if (!visibleInk) continue;
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
        }
      }

      if (right < left || bottom < top) {
        resolve(source);
        return;
      }

      const sourceLeft = Math.floor(left / scale);
      const sourceTop = Math.floor(top / scale);
      const sourceRight = Math.min(image.naturalWidth, Math.ceil((right + 1) / scale));
      const sourceBottom = Math.min(image.naturalHeight, Math.ceil((bottom + 1) / scale));
      const cropWidth = sourceRight - sourceLeft;
      const cropHeight = sourceBottom - sourceTop;
      const cropCanvas = document.createElement("canvas");
      cropCanvas.width = cropWidth;
      cropCanvas.height = cropHeight;
      const cropContext = cropCanvas.getContext("2d");
      if (!cropContext) throw new Error("Unable to crop the configured signature image.");
      cropContext.drawImage(
        image,
        sourceLeft,
        sourceTop,
        cropWidth,
        cropHeight,
        0,
        0,
        cropWidth,
        cropHeight
      );
      resolve(cropCanvas.toDataURL("image/png"));
    } catch (error) {
      reject(error);
    }
  };
  image.src = source;
});

const sectionHeaders = (heading, width) => {
  const name = heading.toLowerCase();
  if (name === "branches") return ["Branch", "Location", "Status", "Employees"].slice(0, width);
  if (name.includes("departments in this branch")) return ["Department", "Department head", "Employees", "Status"].slice(0, width);
  if (name.includes("departments in associated branch")) return ["Department", "Employees", "Status"].slice(0, width);
  if (name.includes("department")) return ["Department", "Code", "Status", "Employees"].slice(0, width);
  return Array.from({ length: width }, (_, index) => `Detail ${index + 1}`);
};

const relatedTable = (heading, rows) => {
  const parsedRows = rows.filter((row) => typeof row === "string").map((row) => row.split(/\s+\u00B7\s+/).map(normalize));
  const columns = Math.max(1, ...parsedRows.map((row) => row.length));
  const headers = sectionHeaders(heading, columns);
  return {
    table: {
      headerRows: 1,
      widths: headers.map(() => "*"),
      body: [headers, ...parsedRows.map((row) => headers.map((_, index) => row[index] || "-"))],
    },
    layout: {
      fillColor: (rowIndex) => rowIndex === 0 ? "#E8F1F2" : rowIndex % 2 ? "#FFFFFF" : "#F5F8FA",
      hLineColor: () => "#D6E1E5",
      vLineColor: () => "#D6E1E5",
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      paddingLeft: () => 7,
      paddingRight: () => 7,
      paddingTop: () => 6,
      paddingBottom: () => 6,
    },
  };
};

const detailTable = (rows, isAmountSummary = false) => {
  if (isAmountSummary) {
    return {
      table: {
        headerRows: 1,
        widths: ["*", "auto"],
        body: [
          [
            { text: "Description", style: "tableHeader" },
            { text: "Amount", style: "tableHeader", alignment: "right" },
          ],
          ...rows.map((row, index) => [
            { text: normalize(row.label), style: "tableCell", fillColor: index % 2 ? "#F5F8FA" : "#FFFFFF" },
            { text: normalize(row.value), style: "tableCell", alignment: "right", fillColor: index % 2 ? "#F5F8FA" : "#FFFFFF" },
          ]),
        ],
      },
      layout: {
        hLineColor: () => "#D6E1E5",
        vLineColor: () => "#D6E1E5",
        hLineWidth: () => 0.6,
        vLineWidth: () => 0.6,
        paddingLeft: () => 7,
        paddingRight: () => 7,
        paddingTop: () => 6,
        paddingBottom: () => 6,
      },
    };
  }
  const body = [];
  for (let index = 0; index < rows.length; index += 2) {
    const pair = rows.slice(index, index + 2);
    body.push(pair.map((row) => ({
      stack: [
        { text: normalize(row.label), style: "label" },
        { text: normalize(row.value), style: "value" },
      ],
      fillColor: index % 4 === 0 ? "#F5F8FA" : "#FFFFFF",
      margin: [8, 8, 8, 8],
    })));
    if (pair.length === 1) body[body.length - 1].push("");
  }
  return {
    table: { widths: ["*", "*"], body },
    layout: {
      hLineColor: () => "#D6E1E5",
      vLineColor: () => "#D6E1E5",
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      paddingLeft: () => 0,
      paddingRight: () => 0,
      paddingTop: () => 0,
      paddingBottom: () => 0,
    },
  };
};

const fullWidthDetailTable = (rows) => ({
  table: {
    widths: ["*"],
    body: rows.map((row, index) => [{
      stack: [
        { text: normalize(row.label), style: "label" },
        { text: normalize(row.value), style: "value" },
      ],
      fillColor: index % 2 ? "#F5F8FA" : "#FFFFFF",
      margin: [8, 8, 8, 8],
    }]),
  },
  layout: {
    hLineColor: () => "#D6E1E5",
    vLineColor: () => "#D6E1E5",
    hLineWidth: () => 0.6,
    vLineWidth: () => 0.6,
    paddingLeft: () => 0,
    paddingRight: () => 0,
    paddingTop: () => 0,
    paddingBottom: () => 0,
  },
});

const subtitleFor = (title, sections, subtitle) => {
  if (subtitle) return subtitle;
  const profile = sections.find((section) => section.heading && section.heading.toLowerCase().includes("details")) || sections[0];
  const organization = profile?.rows?.find((row) => row?.label === "Organization")?.value;
  return organization ? `${organization} | Report details` : "Selected record details";
};

export const downloadPdf = async (filename, title, sections, options = {}) => {
  const authorization = requireSuperAdminAuthorization();
  if (!authorization) return false;
  let signature;
  try {
    signature = await cropSignatureToVisibleBounds(authorization.signature);
  } catch (error) {
    console.error("Unable to prepare the configured signature for the PDF.", error);
    window.alert("Unable to prepare your saved signature. Please review Profile settings and try again.");
    return false;
  }

  const content = [
    { text: options.reportTitle || normalize(title).toUpperCase(), style: "title" },
    { text: subtitleFor(title, sections, options.subtitle), style: "subtitle", margin: [0, 3, 0, 20] },
  ];
  sections.forEach((section) => {
    const heading = normalize(section.heading || "Details");
    const rows = section.rows || [];
    content.push({ text: heading.toUpperCase(), style: "section", margin: [0, 12, 0, 8] });
    const objects = rows.filter((row) => row && typeof row === "object");
    content.push(objects.length === rows.length
      ? (section.fullWidth
        ? fullWidthDetailTable(objects)
        : detailTable(objects, heading.toLowerCase().includes("amount")))
      : relatedTable(heading, rows));
  });
  content.push({
    unbreakable: true,
    columns: [
      {
        width: "*",
        text: `Authorization Date: ${authorization.date}`,
        fontSize: 9,
        color: "#18343C",
        margin: [0, 40, 0, 0],
      },
      {
        width: SIGNATURE_BLOCK_WIDTH,
        stack: [
          {
            image: signature,
            fit: [120, 40],
            alignment: "center",
          },
          {
            text: "Authorized by",
            fontSize: 9,
            color: "#18343C",
            alignment: "center",
          },
        ],
      },
    ],
    columnGap: 0,
    margin: [0, 14, 0, 0],
  });
  const documentDefinition = {
    pageSize: "A4",
    pageMargins: [50, 48, 50, 42],
    content,
    defaultStyle: { font: "Roboto", fontSize: 9, color: "#18343C" },
    styles: {
      title: { fontSize: 20, bold: true, color: "#17324D", characterSpacing: 0.2 },
      subtitle: { fontSize: 9, color: "#5B6875" },
      section: { fontSize: 11, bold: true, color: "#17324D", characterSpacing: 0.3 },
      label: { fontSize: 7.5, color: "#5B6875", bold: false, margin: [0, 0, 0, 4] },
      value: { fontSize: 8.8, color: "#17324D", bold: true },
      amount: { fontSize: 9, color: "#17324D", bold: true },
      tableHeader: { fontSize: 8, bold: true, color: "#17324D" },
      tableCell: { fontSize: 8.8, color: "#18343C" },
    },
    header: () => ({ canvas: [{ type: "line", x1: 50, y1: 32, x2: 545, y2: 32, lineWidth: 0.6, lineColor: "#D6E1E5" }] }),
    footer: (currentPage, pageCount) => ({
      columns: [
        { text: "Confidential", fontSize: 7, color: "#5B6875" },
        { text: `Page ${currentPage} of ${pageCount}`, alignment: "right", fontSize: 7, color: "#5B6875" },
      ],
      margin: [50, 8, 50, 0],
    }),
    info: { title: normalize(title), subject: "HRMS report" },
  };
  try {
    await pdfMake.createPdf(documentDefinition).download(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
    return true;
  } catch (error) {
    console.error("Unable to generate the authorized PDF.", error);
    window.alert("Unable to generate this authorized PDF. Please try again.");
    return false;
  }
};
