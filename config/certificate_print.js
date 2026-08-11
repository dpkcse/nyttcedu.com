'use strict';

const path = require('path');
const fontDir = path.join(process.cwd(), 'public', 'assets', 'fonts', 'certificates');
const numberFromEnv = (name) => {
  const value = Number(process.env[name] || 0);
  return Number.isFinite(value) ? value : 0;
};

const comparedSignatureEndX = 455;
const controllerSignatureStartX = 540;
const footerQrSize = 58;

// PDF coordinates are points (72 points = 1 inch), measured from the bottom-left.
module.exports = Object.freeze({
  page: { width: 842, height: 595, orientation: 'landscape', physical: 'approximately A4 landscape' },
  globalOffset: { x: numberFromEnv('CERTIFICATE_PRINT_OFFSET_X'), y: numberFromEnv('CERTIFICATE_PRINT_OFFSET_Y') },
  calibration: { enabled: process.env.NODE_ENV !== 'production' && process.env.CERTIFICATE_PRINT_CALIBRATION === 'true', step: 36 },
  fonts: {
    canterbury_regular: path.join(fontDir, 'Canterbury-NYTTC-TEMPLATE-TEXT-Font.ttf'),
    monotype_corsiva_regular: path.join(fontDir, 'MonotypeCorsiva-NYTTC-DYNAMIC-TEXT-Font.TTF'),
    calibri_regular: path.join(fontDir, 'CalibriRegular.ttf'),
    calibri_italic: path.join(fontDir, 'CalibriItalic.ttf'),
    calibri_bold: path.join(fontDir, 'CalibriBold.ttf'),
    certificate_regular: path.join(fontDir, 'Certificate-Regular.ttf'),
  },
  styles: {
    static: { font: 'canterbury_regular', size: 20 }, dynamic: { font: 'monotype_corsiva_regular', size: 20, minSize: 13 },
    meta: { font: 'calibri_regular', size: 16, minSize: 11 }, exam: { font: 'certificate_regular', size: 16, minSize: 12 },
    footer: { font: 'calibri_regular', size: 12 }, signature: { font: 'calibri_italic', size: 15, minSize: 11 },
    ampersand: { font: 'calibri_bold', size: 22 },
  },
  lines: { thickness: 0.55, dash: 2.1, gap: 2.4, underlineOffset: 4.5 },
  registrationSessionBlock: {
    labelX: 520,
    valueX: 632,
    row1Y: 421,
    row2Y: 397,
    underlineStartX: 632,
    underlineEndX: 780,
    underlineOffsetY: 4.5,
    labelToLineGap: 7,
  },
  bodyBlock: {
    leftX: 82, rightX: 765, staticDynamicGap: 10,
    line1Y: 324, line2Y: 286.5, line3Y: 249, line4Y: 211.5, line5Y: 174,
    line1: { staticX: 82, valueStartX: 276, valueEndX: 765 },
    line2: { staticX: 82, fatherStartX: 220, fatherEndX: 464, ampersandX: 478,
      motherStartX: 507, motherEndX: 765 },
    line3: { staticX: 82, valueStartX: 360, valueEndX: 765 },
    line4: { static1X: 82, examValueStartX: 346, examValueEndX: 446, static2X: 458,
      gradeValueStartX: 648, gradeValueEndX: 765 },
    line5: { leftTextX: 82, cgpaUnderlineStartX: 232, cgpaValueX: 242,
      cgpaUnderlineEndX: 609, rightTextX: 619.62, rightTextEndX: 765 },
  },
  footer: {
    publicationX: 82, publicationY: 112, issueX: 82, issueY: 94,
    comparedLine: { startX: 330, endX: comparedSignatureEndX, y: 112 }, comparedCaptionY: 87,
    controllerLine: { startX: controllerSignatureStartX, endX: 760, y: 112 }, controllerCaptionY: 87,
    footerQr: {
      // Center the square in the actual gap between the two signature blocks.
      x: (comparedSignatureEndX + controllerSignatureStartX - footerQrSize) / 2,
      y: 76,
      size: footerQrSize,
    },
  },
});
