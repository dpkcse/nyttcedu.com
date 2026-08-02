'use strict';

const fs = require('fs');
const { PDFDocument, rgb } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
const config = require('../../../config/certificate_print');
const formatter = require('./CertificatePrintFormatter');

class CertificatePrintError extends Error { constructor(message, code='CERTIFICATE_PRINT_ERROR'){super(message);this.name='CertificatePrintError';this.code=code;} }
const ink=rgb(0,0,0);
function filename(value){const clean=formatter.safe(value).replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80);return `certificate-print-${clean||'certificate'}.pdf`;}
function offset(p){return {x:p.x+config.globalOffset.x,y:p.y+config.globalOffset.y};}
function width(font,text,size){return font.widthOfTextAtSize(formatter.safe(text),size);}
function fit(font,text,size,max,min){let actual=size;while(actual>min&&width(font,text,actual)>max)actual=Math.max(min,actual-.25);return {size:actual,width:width(font,text,actual),overflow:width(font,text,actual)>max};}
function drawText(page,font,text,x,y,size,maxWidth,minSize=size,align='left') { const value=formatter.safe(text);if(!value)return {size,width:0,overflow:false};const fitted=fit(font,value,size,maxWidth||Infinity,minSize);let dx=0;if(align==='center')dx=Math.max(0,(maxWidth-fitted.width)/2);if(align==='right')dx=Math.max(0,maxWidth-fitted.width);page.drawText(value,{...offset({x:x+dx,y}),font,size:fitted.size,color:ink});return fitted; }
function dotted(page,startX,endX,y){for(let x=startX;x<endX;x+=config.lines.dash+config.lines.gap)page.drawLine({start:offset({x,y}),end:offset({x:Math.min(x+config.lines.dash,endX),y}),thickness:config.lines.thickness,color:ink});}
function underlined(page,font,text,x,y,w,size,min,align='center'){dotted(page,x,x+w,y-config.lines.underlineOffset);return drawText(page,font,text,x,y,size,w,min,align);}
function centered(page,font,text,start,end,y,size,min){return drawText(page,font,text,start,y,size,end-start,min,'center');}

async function embedFonts(doc, registry=config.fonts){doc.registerFontkit(fontkit);const missing=[];for(const [name,file] of Object.entries(registry))if(!fs.existsSync(file)||!fs.statSync(file).isFile())missing.push(name);if(missing.length)throw new CertificatePrintError(`Required certificate print font unavailable: ${missing.join(', ')}`,'MISSING_FONT');const entries=[];try{for(const [name,file] of Object.entries(registry))entries.push([name,await doc.embedFont(await fs.promises.readFile(file),{subset:true})]);}catch(error){throw new CertificatePrintError('A required certificate print font is invalid or cannot be embedded.','INVALID_FONT');}return Object.fromEntries(entries);}
function calibration(page) {
  if (!config.calibration.enabled) return;
  const red = rgb(.85, .1, .1);
  page.drawRectangle({ x: .5, y: .5, width: config.page.width - 1, height: config.page.height - 1, borderColor: red, borderWidth: .5 });
  for (let x = 0; x < config.page.width; x += config.calibration.step) {
    page.drawLine({ start: { x, y: 0 }, end: { x, y: config.page.height }, thickness: .15, color: red });
    page.drawText(String(x), { x: x + 2, y: 3, size: 5, color: red });
  }
  for (let y = 0; y < config.page.height; y += config.calibration.step) {
    page.drawLine({ start: { x: 0, y }, end: { x: config.page.width, y }, thickness: .15, color: red });
    page.drawText(String(y), { x: 2, y: y + 2, size: 5, color: red });
  }
  [config.body.line1Y, config.body.line2Y, config.body.line3Y, config.body.line4Y, config.body.line5Y]
    .forEach(y => page.drawLine({ start: { x: 70, y }, end: { x: 775, y }, thickness: .35, color: red }));
  page.drawRectangle({ x: config.registration.labelX - 5, y: config.registration.sessionY - 8, width: 260, height: 52, borderColor: red, borderWidth: .35 });
  page.drawRectangle({ x: 70, y: 78, width: 705, height: 48, borderColor: red, borderWidth: .35 });
}

class CertificatePrintPdfService {
 static filename=filename;
 static async validateFonts(registry=config.fonts){const doc=await PDFDocument.create();await embedFonts(doc,registry);return true;}
 static async generate(certificate){if(!certificate)throw new CertificatePrintError('Certificate was not found.','NOT_FOUND');const data=formatter.map(certificate);const doc=await PDFDocument.create();const fonts=await embedFonts(doc);const page=doc.addPage([config.page.width,config.page.height]);const s=config.styles,b=config.body,r=config.registration,f=config.footer;
  // Field and signature guides are vector strokes; no artwork or images are embedded.
  underlined(page,fonts.calibri_regular,data.registration,r.valueX,r.registrationY,r.valueWidth,s.meta.size,s.meta.minSize,'left');
  underlined(page,fonts.calibri_regular,data.session,r.valueX,r.sessionY,r.valueWidth,s.meta.size,s.meta.minSize,'left');
  drawText(page,fonts.calibri_regular,'Registration No.',r.labelX,r.registrationY,s.meta.size,125);drawText(page,fonts.calibri_regular,'Session.',r.labelX,r.sessionY,s.meta.size,125);
  drawText(page,fonts.canterbury_regular,'This Is To Certify That',b.line1.labelX,b.line1Y,s.static.size);underlined(page,fonts.monotype_corsiva_regular,data.student,b.line1.valueX,b.line1Y,b.line1.valueWidth,s.dynamic.size,s.dynamic.minSize);
  drawText(page,fonts.canterbury_regular,'Son/Daughter of',b.line2.labelX,b.line2Y,s.static.size);underlined(page,fonts.monotype_corsiva_regular,data.father,b.line2.fatherX,b.line2Y,b.line2.fatherWidth,s.dynamic.size,s.dynamic.minSize);drawText(page,fonts.calibri_bold,'&',b.line2.ampersandX,b.line2Y-1,s.ampersand.size);underlined(page,fonts.monotype_corsiva_regular,data.mother,b.line2.motherX,b.line2Y,b.line2.motherWidth,s.dynamic.size,s.dynamic.minSize);
  drawText(page,fonts.canterbury_regular,'He/She successfully Completed The',b.line3.labelX,b.line3Y,s.static.size);underlined(page,fonts.monotype_corsiva_regular,data.course,b.line3.valueX,b.line3Y,b.line3.valueWidth,s.dynamic.size,s.dynamic.minSize);
  drawText(page,fonts.canterbury_regular,'Examination Held in the Month of',b.line4.labelX,b.line4Y,s.static.size);underlined(page,fonts.certificate_regular,data.exam,b.line4.examX,b.line4Y,b.line4.examWidth,s.exam.size,s.exam.minSize);drawText(page,fonts.canterbury_regular,'He/She Secured Grade',b.line4.gradeLabelX,b.line4Y,s.static.size);underlined(page,fonts.monotype_corsiva_regular,data.grade,b.line4.gradeX,b.line4Y,b.line4.gradeWidth,s.dynamic.size,s.dynamic.minSize);
  drawText(page,fonts.canterbury_regular,'His/Her',b.line5.hisX,b.line5Y,s.static.size);drawText(page,fonts.canterbury_regular,'C.G.P.A',b.line5.cgpaLabelX,b.line5Y,s.static.size);underlined(page,fonts.monotype_corsiva_regular,data.cgpa,b.line5.cgpaX,b.line5Y,b.line5.cgpaWidth,s.dynamic.size,s.dynamic.minSize);drawText(page,fonts.canterbury_regular,'on a scale of 4.00 .',b.line5.scaleX,b.line5Y,s.static.size);
  drawText(page,fonts.calibri_regular,`Date of Publication of Result: ${data.publicationDate}${data.publicationDate?'.':''}`,f.publicationX,f.publicationY,s.footer.size);drawText(page,fonts.calibri_regular,`Date of Issue: ${data.issueDate}${data.issueDate?'.':''}`,f.issueX,f.issueY,s.footer.size);
  dotted(page,f.comparedLine.startX,f.comparedLine.endX,f.comparedLine.y);dotted(page,f.controllerLine.startX,f.controllerLine.endX,f.controllerLine.y);centered(page,fonts.calibri_italic,'Compared by',f.comparedLine.startX,f.comparedLine.endX,f.comparedCaptionY,s.signature.size,s.signature.minSize);centered(page,fonts.calibri_italic,'Deputy / Controller of Examinations',f.controllerLine.startX,f.controllerLine.endX,f.controllerCaptionY,s.signature.size,s.signature.minSize);
  calibration(page);return {bytes:Buffer.from(await doc.save({useObjectStreams:false})),filename:filename(data.serial||certificate.id),data};
 }
}
CertificatePrintPdfService.Error=CertificatePrintError;CertificatePrintPdfService.config=config;CertificatePrintPdfService.formatter=formatter;module.exports=CertificatePrintPdfService;
