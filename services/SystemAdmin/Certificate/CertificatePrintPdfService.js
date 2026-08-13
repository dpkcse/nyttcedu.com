'use strict';

const fs = require('fs');
const path = require('path');
const { PDFDocument, rgb, StandardFonts } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
const QRCode = require('qrcode');
const config = require('../../../config/certificate_print');
const formatter = require('./CertificatePrintFormatter');
const CertificateQrService = require('./CertificateQrService');

class CertificatePrintError extends Error {
  constructor(message, code = 'CERTIFICATE_PRINT_ERROR') {
    super(message); this.name = 'CertificatePrintError'; this.code = code;
  }
}

const BLACK = rgb(0, 0, 0);
const filename = value => {
  const clean = formatter.safe(value).replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return `certificate-print-${clean || 'certificate'}.pdf`;
};
const offset = point => ({ x: point.x + config.globalOffset.x, y: point.y + config.globalOffset.y });
const fontDisplayPath = file => path.join('public', 'assets', 'fonts', 'certificates', path.basename(file));

function createDrawing(page) {
  const operations = { text: [], lines: [], warnings: [] };
  const validatePoint = (field, point) => {
    const valid = Number.isFinite(point.x) && Number.isFinite(point.y)
      && point.x >= 0 && point.x <= config.page.width && point.y >= 0 && point.y <= config.page.height;
    if (!valid) {
      const message = `${field} resolved outside certificate page at (${point.x}, ${point.y})`;
      operations.warnings.push(message);
      if (process.env.NODE_ENV !== 'production') console.warn(`[certificate-print] ${message}`);
      throw new CertificatePrintError(message, 'INVALID_COORDINATE');
    }
  };
  const text = (font, value, x, y, size, maxWidth = Infinity, minSize = size, align = 'left', field = 'text') => {
    value = formatter.safeText(value);
    if (!value) return { size, width: 0, overflow: false };
    let actual = size;
    while (actual > minSize && font.widthOfTextAtSize(value, actual) > maxWidth) actual = Math.max(minSize, actual - 0.25);
    const measured = font.widthOfTextAtSize(value, actual);
    const dx = align === 'center' ? Math.max(0, (maxWidth - measured) / 2) : align === 'right' ? Math.max(0, maxWidth - measured) : 0;
    const point = offset({ x: x + dx, y });
    validatePoint(field, point);
    validatePoint(`${field} end`, { x: point.x + Math.min(measured, Number.isFinite(maxWidth) ? maxWidth : measured), y: point.y });
    page.drawText(value, { ...point, font, size: actual, color: BLACK, opacity: 1 });
    operations.text.push({ field, value, x: point.x, y: point.y, size: actual,
      width: measured, textRuns: 1, align });
    return { size: actual, width: measured, overflow: measured > maxWidth };
  };
  // Drawing label glyphs independently prevents custom-font ligature/substitution
  // shaping from changing the visible spelling of short fixed metadata labels.
  const safeTextRun = (font, value, x, y, size, field) => {
    value = formatter.safeText(value);
    let cursorX = x;
    for (const glyph of value) {
      const point = offset({ x: cursorX, y });
      validatePoint(field, point);
      page.drawText(glyph, { ...point, font, size, color: BLACK, opacity: 1 });
      cursorX += font.widthOfTextAtSize(glyph, size);
    }
    validatePoint(`${field} end`, offset({ x: cursorX, y }));
    operations.text.push({ field, value, x: x + config.globalOffset.x, y: y + config.globalOffset.y,
      size, glyphSafe: true });
    return { size, width: cursorX - x, overflow: false };
  };
  const line = (start, end, field) => {
    start = offset(start); end = offset(end);
    validatePoint(`${field} start`, start); validatePoint(`${field} end`, end);
    page.drawLine({ start, end, thickness: config.lines.thickness, color: BLACK, opacity: 1,
      dashArray: [config.lines.dash, config.lines.gap] });
    operations.lines.push({ field, start, end });
  };
  const underline = (font, value, x, y, width, size, minSize, align, field) => {
    line({ x, y: y - config.lines.underlineOffset }, { x: x + width, y: y - config.lines.underlineOffset }, `${field} guide`);
    return text(font, value, x, y, size, width, minSize, align, field);
  };
  return { operations, text, safeTextRun, line, underline };
}

async function embedFonts(doc, registry = config.fonts) {
  doc.registerFontkit(fontkit);
  const fonts = {}; const status = [];
  for (const [name, file] of Object.entries(registry)) {
    let stat;
    try { stat = await fs.promises.stat(file); } catch (error) {
      console.error(`[certificate-print] font validation failed at ${file}: ${error.message}`);
      throw new CertificatePrintError(`Required certificate print font unavailable: ${name}`, 'MISSING_FONT');
    }
    if (!stat.isFile() || stat.size <= 0) {
      console.error(`[certificate-print] font validation failed at ${file}: file is missing or empty`);
      throw new CertificatePrintError(`Required certificate print font unavailable: ${name}`, 'MISSING_FONT');
    }
    try {
      const bytes = await fs.promises.readFile(file);
      // Full embedding avoids a browser/PDF-viewer compatibility failure observed with
      // fontkit's generated subset fonts: valid content streams displayed no glyphs.
      const features = name === 'calibri_italic' ? { liga: false, clig: false } : undefined;
      fonts[name] = await doc.embedFont(bytes, { subset: false, features });
      status.push({ name, path: fontDisplayPath(file), bytes: stat.size, embedded: true });
    } catch (error) {
      console.error(`[certificate-print] font embedding failed at ${file}: ${error.message}`);
      throw new CertificatePrintError(`Required certificate print font could not be embedded: ${name}`, 'INVALID_FONT');
    }
  }
  return { fonts, status };
}

function drawProof(page, helvetica, drawing, certificateId) {
  if (process.env.NODE_ENV === 'production' || process.env.CERTIFICATE_PRINT_PROOF !== 'true') return;
  drawing.text(helvetica, `TEST PRINT ${certificateId}`, 50, config.page.height - 50, 18, Infinity, 18, 'left', 'proof marker');
  drawing.line({ x: 20, y: 20 }, { x: config.page.width - 20, y: 20 }, 'proof line');
  for (const [name, x, y] of [['bottom-left', 5, 5], ['bottom-right', config.page.width - 5, 5],
    ['top-left', 5, config.page.height - 5], ['top-right', config.page.width - 5, config.page.height - 5]]) {
    drawing.line({ x: x - (x > 10 ? 5 : 0), y }, { x: x + (x > 10 ? 0 : 5), y }, `proof ${name}`);
  }
}

class CertificatePrintPdfService {
  static filename = filename;
  static async validateFonts(registry = config.fonts) { const doc = await PDFDocument.create(); await embedFonts(doc, registry); return true; }
  static async generate(certificate) {
    if (!certificate) throw new CertificatePrintError('Certificate was not found.', 'NOT_FOUND');
    const data = formatter.map(certificate);
    const doc = await PDFDocument.create();
    const page = doc.addPage([config.page.width, config.page.height]);
    const helvetica = await doc.embedFont(StandardFonts.Helvetica);
    const embedded = await embedFonts(doc);
    const fonts = embedded.fonts; const drawing = createDrawing(page);
    const s = config.styles, b = config.bodyBlock, f = config.footerBlock;
    const registrationLabelWidth = fonts.calibri_regular.widthOfTextAtSize('Registration No.', s.meta.size);
    const minimumSharedValueX = config.registrationSessionBlock.labelX
      + registrationLabelWidth + config.registrationSessionBlock.labelToLineGap;
    const r = {
      ...config.registrationSessionBlock,
      valueX: minimumSharedValueX,
      underlineStartX: minimumSharedValueX,
    };
    const sessionLabelWidth = fonts.calibri_regular.widthOfTextAtSize('Session.', s.meta.size);
    const sessionUnderlineStartX = r.labelX + sessionLabelWidth;

    // Guides are independent of nullable data, followed by static and dynamic text.
    const drawRegistrationSessionRow = (label, value, y, field) => {
      const underlineStartX = field === 'session' ? sessionUnderlineStartX : r.underlineStartX;
      drawing.safeTextRun(fonts.calibri_regular, label, r.labelX, y, s.meta.size, `${field} label`);
      drawing.line(
        { x: underlineStartX, y: y - r.underlineOffsetY },
        { x: r.underlineEndX, y: y - r.underlineOffsetY },
        `${field} value guide`
      );
      drawing.text(fonts.calibri_regular, value, r.valueX, y,
        r.underlineEndX - r.valueX, s.meta.size, s.meta.minSize, 'left', `${field} value`);
    };
    drawRegistrationSessionRow('Registration No.', data.registration, r.row1Y, 'registration');
    drawRegistrationSessionRow('Session.', data.session, r.row2Y, 'session');
    drawing.text(fonts.canterbury_regular, 'This Is To Certify That', b.line1.staticX, b.line1Y, s.static.size, Infinity, s.static.size, 'left', 'certify label');
    drawing.underline(fonts.monotype_corsiva_regular, data.student, b.line1.valueStartX, b.line1Y, b.line1.valueEndX - b.line1.valueStartX, s.dynamic.size, s.dynamic.minSize, 'center', 'student');
    drawing.text(fonts.canterbury_regular, 'Son/Daughter of', b.line2.labelX, b.line2Y,
      s.static.size, Infinity, s.static.size, 'left', 'parent label');
    drawing.line({ x: b.line2.combinedStartX, y: b.line2.underlineY },
      { x: b.line2.combinedEndX, y: b.line2.underlineY }, 'parents guide');
    const parentFont = fonts.monotype_corsiva_regular;
    const parentValueWidth = b.line2.combinedEndX - b.line2.combinedStartX;
    let parentSize = s.dynamic.size;
    const parentWidthAtSize = size => parentFont.widthOfTextAtSize(data.father, size)
      + parentFont.widthOfTextAtSize('&', size)
      + parentFont.widthOfTextAtSize(data.mother, size)
      + (b.line2.sideGap * 2);
    while (parentSize > b.line2.minSize && parentWidthAtSize(parentSize) > parentValueWidth) {
      parentSize = Math.max(b.line2.minSize, parentSize - 0.25);
    }
    const fatherWidth = parentFont.widthOfTextAtSize(data.father, parentSize);
    const ampWidth = parentFont.widthOfTextAtSize('&', parentSize);
    const motherWidth = parentFont.widthOfTextAtSize(data.mother, parentSize);
    const fatherX = b.line2.combinedStartX;
    const ampX = fatherX + fatherWidth + b.line2.sideGap;
    const motherX = ampX + ampWidth + b.line2.sideGap;
    drawing.text(parentFont, data.father, fatherX, b.line2Y, parentSize,
      Infinity, parentSize, 'left', 'father');
    drawing.text(parentFont, '&', ampX, b.line2Y, parentSize,
      Infinity, parentSize, 'left', 'ampersand');
    drawing.text(parentFont, data.mother, motherX, b.line2Y, parentSize,
      Infinity, parentSize, 'left', 'mother');
    drawing.text(fonts.canterbury_regular, 'He/She successfully Completed The', b.line3.staticX, b.line3Y, s.static.size, Infinity, s.static.size, 'left', 'course label');
    drawing.underline(fonts.monotype_corsiva_regular, data.course, b.line3.valueStartX, b.line3Y, b.line3.valueEndX - b.line3.valueStartX, s.dynamic.size, s.dynamic.minSize, 'center', 'course');
    drawing.text(fonts.canterbury_regular, 'Examination Held in the Month of', b.line4.static1X, b.line4Y, s.static.size, Infinity, s.static.size, 'left', 'exam label');
    drawing.underline(fonts.certificate_regular, data.exam, b.line4.examValueStartX, b.line4Y, b.line4.examValueEndX - b.line4.examValueStartX, s.exam.size, s.exam.minSize, 'center', 'exam');
    drawing.text(fonts.canterbury_regular, 'He/She Secured Grade', b.line4.static2X, b.line4Y, s.static.size, Infinity, s.static.size, 'left', 'grade label');
    drawing.underline(fonts.monotype_corsiva_regular, data.grade, b.line4.gradeValueStartX, b.line4Y, b.line4.gradeValueEndX - b.line4.gradeValueStartX, s.dynamic.size, s.dynamic.minSize, 'center', 'grade');
    const cgpaMeasureText = data.cgpa || '4.00';
    const cgpaWidth = fonts.monotype_corsiva_regular.widthOfTextAtSize(cgpaMeasureText, s.dynamic.size);
    const cgpaUnderlineStartX = b.line5.cgpaValueX - b.line5.cgpaPaddingLeft;
    const cgpaUnderlineEndX = b.line5.cgpaValueX + cgpaWidth + b.line5.cgpaPaddingRight;
    const cgpaRightTextX = cgpaUnderlineEndX + b.line5.gapAfterCgpa;
    drawing.line(
      { x: cgpaUnderlineStartX, y: b.line5Y - config.lines.underlineOffset },
      { x: cgpaUnderlineEndX, y: b.line5Y - config.lines.underlineOffset },
      'cgpa guide'
    );
    drawing.text(fonts.canterbury_regular, 'His/Her C.G.P.A', b.line5.leftTextX, b.line5Y,
      s.static.size, Infinity, s.static.size, 'left', 'cgpa left label');
    drawing.text(fonts.monotype_corsiva_regular, data.cgpa, b.line5.cgpaValueX, b.line5Y,
      s.dynamic.size, cgpaUnderlineEndX - b.line5.cgpaValueX, s.dynamic.minSize, 'left', 'cgpa');
    drawing.text(fonts.canterbury_regular, 'on a scale of 4.00 .', cgpaRightTextX, b.line5Y,
      s.static.size, b.line5.rightTextEndX - cgpaRightTextX, s.static.size, 'left', 'scale label');
    drawing.safeTextRun(fonts.calibri_regular, `Date of Result Publication: ${data.publicationDate}`,
      f.dateBlockX, f.publicationDateY, s.footer.size, 'publication date');
    drawing.safeTextRun(fonts.calibri_regular, `Date of Issue: ${data.issueDate}`,
      f.dateBlockX, f.issueDateY, s.footer.size, 'issue date');
    drawing.line({ x: f.comparedLineStartX, y: f.comparedLineY },
      { x: f.comparedLineEndX, y: f.comparedLineY }, 'compared signature guide');
    drawing.line({ x: f.controllerLineStartX, y: f.controllerLineY },
      { x: f.controllerLineEndX, y: f.controllerLineY }, 'controller signature guide');
    drawing.text(fonts.calibri_italic, 'Compared by', f.comparedLineStartX, f.comparedCaptionY,
      s.signature.size, f.comparedLineEndX - f.comparedLineStartX, s.signature.size,
      'center', 'compared caption');
    const controllerCaption = 'Deputy/Controller of Examinations';
    const controllerCaptionSize = 15;
    const controllerCaptionWidth = fonts.calibri_italic.widthOfTextAtSize(controllerCaption, controllerCaptionSize);
    const controllerSignatureCenterX = (f.controllerLineStartX + f.controllerLineEndX) / 2;
    const controllerCaptionX = controllerSignatureCenterX - controllerCaptionWidth / 2;
    const controllerCaptionPoint = offset({ x: controllerCaptionX, y: f.controllerCaptionY });
    page.drawText(controllerCaption, {
      ...controllerCaptionPoint, font: fonts.calibri_italic, size: controllerCaptionSize, color: BLACK, opacity: 1,
    });
    drawing.operations.text.push({ field: 'controller caption', value: controllerCaption,
      x: controllerCaptionPoint.x, y: controllerCaptionPoint.y, size: controllerCaptionSize,
      width: controllerCaptionWidth, textRuns: 1, align: 'center' });
    const verificationUrl = CertificateQrService.getVerificationUrl(certificate.verification_token);
    const qrBuffer = await QRCode.toBuffer(verificationUrl, {
      type: 'png', errorCorrectionLevel: 'M', margin: 1, width: 232,
    });
    const qrImage = await doc.embedPng(qrBuffer);
    page.drawImage(qrImage, { x: f.qrX + config.globalOffset.x, y: f.qrY + config.globalOffset.y,
      width: f.qrSize, height: f.qrSize });
    drawProof(page, helvetica, drawing, certificate.id);

    if (drawing.operations.text.length === 0) throw new CertificatePrintError('Certificate print generation produced zero text draw operations.', 'EMPTY_PDF');
    if (drawing.operations.lines.length === 0) throw new CertificatePrintError('Certificate print generation produced zero line draw operations.', 'EMPTY_PDF');
    const bytes = await doc.save({ useObjectStreams: false });
    if (bytes.length < 1000) throw new CertificatePrintError('Certificate print generation produced an unexpectedly small PDF.', 'EMPTY_PDF');
    const diagnostics = { page: { ...config.page }, globalOffset: { ...config.globalOffset }, ink: { r: 0, g: 0, b: 0, opacity: 1 }, fonts: embedded.status,
      bodyBlock: b, cgpaRow: { cgpaWidth, cgpaUnderlineStartX, cgpaUnderlineEndX,
        rightTextX: cgpaRightTextX, gapAfterCgpa: b.line5.gapAfterCgpa },
      parentRow: { parentSize, fatherWidth, ampWidth, motherWidth,
        fatherX, ampX, motherX, sideGap: b.line2.sideGap, combinedWidth: parentValueWidth },
      footerBlock: { ...f }, footerQr: { x: f.qrX, y: f.qrY, size: f.qrSize, verificationUrl }, registrationSessionBlock: { ...r, registrationLabelWidth, minimumSharedValueX,
        sessionLabelWidth, sessionUnderlineStartX },
      textDrawCount: drawing.operations.text.length, lineDrawCount: drawing.operations.lines.length,
      coordinates: drawing.operations, pdfByteLength: bytes.length };
    if (Number(certificate.id) === 11031 && process.env.CERTIFICATE_PRINT_DEBUG === 'true') {
      console.debug('[certificate-print] diagnostic', { certificateId: certificate.id, serialNumber: data.serial,
        studentName: data.student, fatherName: data.father, motherName: data.mother, courseTitle: data.course,
        session: data.session, registrationNumber: data.registration, examMonth: certificate.exam_month,
        examYear: certificate.exam_year, result: certificate.result, cgpa: data.cgpa,
        publicationDate: data.publicationDate, issueDate: data.issueDate, ...diagnostics });
    }
    return { bytes, filename: filename(data.serial || certificate.id), data, diagnostics };
  }
}

CertificatePrintPdfService.Error = CertificatePrintError;
CertificatePrintPdfService.config = config;
CertificatePrintPdfService.formatter = formatter;
module.exports = CertificatePrintPdfService;
