'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const Service = require('../services/SystemAdmin/Certificate/CertificatePrintPdfService');
const formatter = require('../services/SystemAdmin/Certificate/CertificatePrintFormatter');
const config = require('../config/certificate_print');
const { PDFDocument } = require('pdf-lib');
const express = require('express');
const connectLivereload = require('connect-livereload');
const http = require('node:http');
const liveReloadOptions = require('../config/live_reload');
process.env.APP_URL = 'https://nyttcedu.com';

const REGISTRATION_LABEL_WIDTH = 104.890625;
const MINIMUM_SHARED_VALUE_X = 631.890625;

const sample = { id:7, serial_no:'50188/256517', verification_token:'a'.repeat(64), reg_no:'50188/256517', session:'July 2023 to Dec 2025', s_name:'Mohsina Akter Rukshat', f_name:'Mohsin', m_name:'Mst. Robena Akter Ria', course_title:'Diploma in Information Technology', course_duration:'2.5 Years', exam_month:'Dec', exam_year:'2025', result:'A', cgpa:'3.58', result_publish_date:'2026-01-23', issue_date:'2026-02-09', is_approved:1, is_received:0, certificate_pdf_path:'/old.pdf' };

test('formatters produce official display values and safe blanks', () => {
  const data = formatter.mapCertificate(sample);
  assert.equal(data.session, 'July 2023 to Dec 2025');
  assert.equal(data.exam, 'Dec-2025');
  assert.equal(data.publicationDate, 'January 23, 2026');
  assert.equal(data.issueDate, 'February 9, 2026');
  assert.equal(data.cgpa, '3.58');
  assert.equal(data.grade, '“A”');
  for (const empty of [null, undefined, 'null', 'undefined', 'N/A', 'Not Applicable']) assert.equal(formatter.safeText(empty), '');
});

test('timestamp dates use Asia/Dhaka while DATE columns preserve their calendar day', () => {
  assert.equal(formatter.BUSINESS_TIME_ZONE, 'Asia/Dhaka');
  assert.equal(formatter.formatCertificateDate('2026-07-09T18:00:00.000Z'), 'July 10, 2026');
  assert.equal(formatter.formatCertificateDate('2026-07-09'), 'July 9, 2026');
});

test('filename sanitizes registration slash', () => assert.equal(Service.filename('50188/256517'), 'certificate-print-50188-256517.pdf'));
test('all supplied fonts parse and embed', async () => assert.equal(await Service.validateFonts(), true));
test('missing font produces controlled error without absolute path disclosure', async () => {
  await assert.rejects(Service.validateFonts({ ...config.fonts, calibri_regular:'/missing.ttf' }), error => error.code === 'MISSING_FONT' && !error.message.includes(process.cwd()));
});
test('invalid font produces controlled error', async () => {
  await assert.rejects(Service.validateFonts({ ...config.fonts, calibri_regular:__filename }), error => error.code === 'INVALID_FONT');
});
test('PDF contains only the footer QR image and retains blank missing fields', async () => {
  const output = await Service.generate({ ...sample, reg_no:null, cgpa:undefined, result_publish_date:'N/A' });
  const pdfBuffer = Buffer.from(output.bytes);
  assert.match(pdfBuffer.subarray(0,8).toString(), /%PDF-/);
  assert.match(pdfBuffer.toString('latin1'), /\/Subtype\s*\/Image/);
  assert.equal(output.data.registration, '');
  assert.equal(output.data.cgpa, '');
  assert.equal(output.data.publicationDate, '');
  assert.ok(output.bytes.length > 100000, 'fully embedded fonts should produce a non-trivial PDF');
  assert.equal((await PDFDocument.load(output.bytes)).getPageCount(), 1);
  assert.ok(output.diagnostics.textDrawCount > 10);
  assert.ok(output.diagnostics.lineDrawCount > 5);
  for (const operation of [...output.diagnostics.coordinates.text, ...output.diagnostics.coordinates.lines]) {
    const points = operation.start ? [operation.start, operation.end] : [operation];
    for (const point of points) {
      assert.ok(point.x >= 0 && point.x <= config.page.width, `${operation.field} x is on-page`);
      assert.ok(point.y >= 0 && point.y <= config.page.height, `${operation.field} y is on-page`);
    }
  }
});
test('footer QR is centered in the gap between unchanged signature blocks', async () => {
  const output = await Service.generate(sample);
  const footer = config.footerBlock;
  assert.equal(footer.qrSize, 58);
  assert.equal(footer.qrX + footer.qrSize / 2,
    (footer.comparedLineEndX + footer.controllerLineStartX) / 2);
  assert.ok(footer.qrX >= footer.comparedLineEndX);
  assert.ok(footer.qrX + footer.qrSize <= footer.controllerLineStartX);
  assert.equal(output.diagnostics.footerQr.verificationUrl,
    `https://nyttcedu.com/certificate/verify/${'a'.repeat(64)}`);
});
test('controller caption is one centered Calibri Italic 15 pt text run', async () => {
  const output = await Service.generate(sample);
  const caption = output.diagnostics.coordinates.text.filter(item => item.field === 'controller caption');
  assert.equal(caption.length, 1);
  assert.equal(caption[0].value, 'Deputy/Controller of Examinations');
  assert.equal(caption[0].size, 15);
  assert.equal(caption[0].textRuns, 1);
  assert.equal(caption[0].align, 'center');
  assert.equal(caption[0].x + caption[0].width / 2,
    (config.footerBlock.controllerLineStartX + config.footerBlock.controllerLineEndX) / 2);
});
test('footer uses exact labels, aligned vector guides, and one-run captions', async () => {
  const output = await Service.generate(sample);
  const footer = config.footerBlock;
  const text = output.diagnostics.coordinates.text;
  const lines = output.diagnostics.coordinates.lines;
  const publication = text.find(item => item.field === 'publication date');
  const issue = text.find(item => item.field === 'issue date');
  const compared = text.find(item => item.field === 'compared caption');
  const controller = text.find(item => item.field === 'controller caption');
  const comparedLine = lines.find(item => item.field === 'compared signature guide');
  const controllerLine = lines.find(item => item.field === 'controller signature guide');

  assert.deepEqual([publication.value, issue.value], [
    'Date of Result Publication: January 23, 2026',
    'Date of Issue: February 9, 2026',
  ]);
  assert.deepEqual([publication.x, issue.x], [footer.dateBlockX, footer.dateBlockX]);
  assert.deepEqual([publication.size, issue.size], [12, 12]);
  assert.equal(compared.value, 'Compared by');
  assert.equal(controller.value, 'Deputy/Controller of Examinations');
  assert.deepEqual([compared.y, controller.y], [footer.comparedCaptionY, footer.controllerCaptionY]);
  assert.equal(compared.y, controller.y);
  assert.deepEqual([compared.size, controller.size], [15, 15]);
  assert.equal(comparedLine.start.y, controllerLine.start.y);
  assert.equal(comparedLine.end.y, controllerLine.end.y);
  assert.equal(compared.x + compared.width / 2,
    (footer.comparedLineStartX + footer.comparedLineEndX) / 2);
  assert.equal(controller.x + controller.width / 2,
    (footer.controllerLineStartX + footer.controllerLineEndX) / 2);
});
test('missing footer dates keep both exact labels visible with blank values', async () => {
  const output = await Service.generate({ ...sample, result_publish_date: null, issue_date: null });
  const text = output.diagnostics.coordinates.text;
  assert.equal(text.find(item => item.field === 'publication date').value,
    'Date of Result Publication:');
  assert.equal(text.find(item => item.field === 'issue date').value, 'Date of Issue:');
});
test('static labels and guides render when every optional value is null', async () => {
  const output = await Service.generate({ ...sample, reg_no:null, exam_month:null, exam_year:null,
    session:null, passing_year:null, cgpa:null, result_publish_date:null });
  const drawn = output.diagnostics.coordinates.text.map(operation => operation.value);
  for (const label of ['Registration No.', 'This Is To Certify That', 'His/Her C.G.P.A', 'Compared by',
    'Deputy/Controller of Examinations']) assert.ok(drawn.includes(label));
  assert.ok(output.diagnostics.coordinates.lines.some(operation => operation.field === 'registration value guide'));
});
test('production PDF uses opaque black drawing operations and contains no proof marker', async () => {
  const output = await Service.generate(sample);
  assert.equal(output.diagnostics.coordinates.text.some(operation => operation.value.includes('TEST PRINT')), false);
  assert.deepEqual(output.diagnostics.ink, { r:0, g:0, b:0, opacity:1 });
});
test('long fields fit independently without wrapping or extra pages', async () => {
  const output = await Service.generate({ ...sample, s_name:'A Very Long Student Name '.repeat(12), course_title:'Extremely Long Course '.repeat(15) });
  assert.ok(output.bytes.length > 1000);
});
test('layout fixes font mappings', () => {
  assert.equal(config.styles.static.font, 'canterbury_regular');
  assert.equal(config.styles.exam.font, 'certificate_regular');
});
test('certificate body uses one shared justified coordinate system', async () => {
  const body = config.bodyBlock;
  assert.deepEqual({ leftX: body.leftX, rightX: body.rightX, staticDynamicGap: body.staticDynamicGap },
    { leftX: 82, rightX: 765, staticDynamicGap: 10 });
  assert.deepEqual([body.line1.staticX, body.line2.labelX, body.line3.staticX,
    body.line4.static1X, body.line5.leftTextX], Array(5).fill(body.leftX));
  assert.deepEqual([body.line1.valueEndX, body.line2.combinedEndX, body.line3.valueEndX,
    body.line4.gradeValueEndX, body.line5.rightTextEndX], Array(5).fill(body.rightX));
  assert.deepEqual([body.line1Y - body.line2Y, body.line2Y - body.line3Y,
    body.line3Y - body.line4Y, body.line4Y - body.line5Y], Array(4).fill(37.5));

  const output = await Service.generate(sample);
  const guides = Object.fromEntries(output.diagnostics.coordinates.lines
    .filter(item => item.field.endsWith(' guide')).map(item => [item.field, item]));
  assert.equal(guides['student guide'].end.x, body.rightX);
  assert.equal(guides['parents guide'].start.x, body.line2.combinedStartX);
  assert.equal(guides['parents guide'].end.x, body.rightX);
  assert.equal(guides['course guide'].end.x, body.rightX);
  assert.equal(guides['grade guide'].end.x, body.rightX);
  assert.equal(guides['cgpa guide'].start.x, output.diagnostics.cgpaRow.cgpaUnderlineStartX);
  assert.equal(guides['cgpa guide'].end.x, output.diagnostics.cgpaRow.cgpaUnderlineEndX);
  assert.equal(output.diagnostics.bodyBlock, body);
});
test('CGPA line uses a short value-width guide and a clean gap before the scale text', async () => {
  const body = config.bodyBlock;
  const output = await Service.generate({ ...sample, cgpa:'4.00' });
  const text = output.diagnostics.coordinates.text;
  const left = text.find(item => item.field === 'cgpa left label');
  const value = text.find(item => item.field === 'cgpa');
  const right = text.find(item => item.field === 'scale label');
  const guide = output.diagnostics.coordinates.lines.find(item => item.field === 'cgpa guide');
  assert.deepEqual([left.value, value.value, right.value],
    ['His/Her C.G.P.A', '4.00', 'on a scale of 4.00 .']);
  assert.deepEqual([left.x, value.x, right.x],
    [body.line5.leftTextX, body.line5.cgpaValueX, output.diagnostics.cgpaRow.rightTextX]);
  assert.deepEqual([left.y, value.y, right.y], Array(3).fill(body.line5Y));
  assert.deepEqual([left.size, value.size, right.size], [20, 20, 20]);
  assert.ok(guide.start.x < value.x);
  assert.ok(guide.end.x > value.x);
  assert.equal(guide.start.x, body.line5.cgpaValueX - body.line5.cgpaPaddingLeft);
  assert.equal(guide.end.x, body.line5.cgpaValueX + output.diagnostics.cgpaRow.cgpaWidth
    + body.line5.cgpaPaddingRight);
  assert.equal(right.x - guide.end.x, body.line5.gapAfterCgpa);
  assert.ok(guide.end.x - guide.start.x < 100);

  const blank = await Service.generate({ ...sample, cgpa:null });
  assert.equal(blank.diagnostics.coordinates.text.some(item => item.field === 'cgpa'), false);
  assert.ok(blank.diagnostics.coordinates.lines.some(item => item.field === 'cgpa guide'));
  assert.ok(blank.diagnostics.coordinates.text.some(item => item.field === 'cgpa left label'));
  assert.ok(blank.diagnostics.coordinates.text.some(item => item.field === 'scale label'));
  assert.ok(blank.diagnostics.cgpaRow.cgpaUnderlineEndX
    - blank.diagnostics.cgpaRow.cgpaUnderlineStartX < 100);
  assert.equal(blank.diagnostics.cgpaRow.rightTextX
    - blank.diagnostics.cgpaRow.cgpaUnderlineEndX, body.line5.gapAfterCgpa);
});
test('parent names and Monotype Corsiva ampersand form one compact underlined group', async () => {
  const output = await Service.generate({ ...sample, f_name: 'Dulal Ray', m_name: 'Suniti Rani Ray' });
  const row = output.diagnostics.parentRow;
  const text = output.diagnostics.coordinates.text;
  const father = text.find(item => item.field === 'father');
  const ampersand = text.find(item => item.field === 'ampersand');
  const mother = text.find(item => item.field === 'mother');
  const guide = output.diagnostics.coordinates.lines.find(item => item.field === 'parents guide');

  assert.deepEqual([father.value, ampersand.value, mother.value],
    ['Dulal Ray', '&', 'Suniti Rani Ray']);
  assert.deepEqual([father.y, ampersand.y, mother.y], Array(3).fill(config.bodyBlock.line2Y));
  assert.deepEqual([father.size, ampersand.size, mother.size], Array(3).fill(row.parentSize));
  assert.equal(ampersand.x, father.x + row.fatherWidth + row.sideGap);
  assert.equal(mother.x, ampersand.x + row.ampWidth + row.sideGap);
  assert.equal(guide.start.x, config.bodyBlock.line2.combinedStartX);
  assert.equal(guide.end.x, config.bodyBlock.line2.combinedEndX);
  assert.equal(guide.start.y, config.bodyBlock.line2.underlineY);
  assert.equal(guide.end.y, config.bodyBlock.line2.underlineY);
  assert.ok(mother.x + row.motherWidth <= config.bodyBlock.line2.combinedEndX);
});
test('long parent group shrinks together without wrapping or splitting its underline', async () => {
  const output = await Service.generate({ ...sample,
    f_name: 'A Very Long Father Name Used for Parent Row Fitting',
    m_name: 'A Very Long Mother Name Used for Parent Row Fitting' });
  const row = output.diagnostics.parentRow;
  const runs = output.diagnostics.coordinates.text.filter(item =>
    ['father', 'ampersand', 'mother'].includes(item.field));
  const guides = output.diagnostics.coordinates.lines.filter(item => item.field === 'parents guide');
  assert.equal(guides.length, 1);
  assert.equal(row.parentSize < config.styles.dynamic.size, true);
  assert.deepEqual(runs.map(item => item.y), Array(3).fill(config.bodyBlock.line2Y));
  assert.ok(row.motherX + row.motherWidth <= config.bodyBlock.line2.combinedEndX);
});
test('session guide starts immediately after its label while values remain aligned', async () => {
  const block = config.registrationSessionBlock;
  assert.equal(block.underlineStartX - block.labelX, 112);
  assert.equal(block.underlineEndX, 780);
  assert.equal(block.valueX, block.underlineStartX);
  assert.equal(block.underlineOffsetY, 4.5);
  assert.equal(block.labelToLineGap, 7);
  const output = await Service.generate({ ...sample, session:'Sep to Dec 2024' });
  const registrationLabel = output.diagnostics.coordinates.text.find(item => item.field === 'registration label');
  const sessionLabel = output.diagnostics.coordinates.text.find(item => item.field === 'session label');
  const registrationLine = output.diagnostics.coordinates.lines.find(item => item.field === 'registration value guide');
  const sessionLine = output.diagnostics.coordinates.lines.find(item => item.field === 'session value guide');
  const registrationValue = output.diagnostics.coordinates.text.find(item => item.field === 'registration value');
  const sessionValue = output.diagnostics.coordinates.text.find(item => item.field === 'session value');
  const resolvedBlock = output.diagnostics.registrationSessionBlock;
  assert.equal(registrationLabel.value, 'Registration No.');
  assert.equal(sessionLabel.value, 'Session.');
  assert.equal(registrationLabel.x, sessionLabel.x);
  assert.equal(registrationLabel.glyphSafe, true);
  assert.equal(sessionLine.start.x, sessionLabel.x + resolvedBlock.sessionLabelWidth);
  assert.equal(sessionLine.start.x, resolvedBlock.sessionUnderlineStartX);
  assert.equal(registrationLine.end.x, sessionLine.end.x);
  assert.equal(registrationLine.start.x, MINIMUM_SHARED_VALUE_X);
  assert.equal(registrationLine.end.x, block.underlineEndX);
  assert.equal(registrationValue.x, MINIMUM_SHARED_VALUE_X);
  assert.equal(sessionValue.x, MINIMUM_SHARED_VALUE_X);
  assert.equal(MINIMUM_SHARED_VALUE_X, block.labelX + REGISTRATION_LABEL_WIDTH + block.labelToLineGap);
  assert.equal(registrationLine.start.y, block.row1Y - block.underlineOffsetY);
  assert.equal(sessionLine.start.y, block.row2Y - block.underlineOffsetY);
  assert.equal(sessionValue.y, block.row2Y);
  assert.equal(sessionValue.value, 'Sep to Dec 2024');
  assert.equal(resolvedBlock.registrationLabelWidth, REGISTRATION_LABEL_WIDTH);
  assert.equal(resolvedBlock.minimumSharedValueX, MINIMUM_SHARED_VALUE_X);
  assert.ok(sessionLine.start.x < registrationLine.start.x);
  assert.equal(resolvedBlock.valueX, resolvedBlock.underlineStartX);
  assert.equal(output.data.registration, sample.reg_no);
  assert.equal(output.data.session, 'Sep to Dec 2024');

  const blankRegistration = await Service.generate({ ...sample, reg_no:null, session:'Sep to Dec 2024' });
  assert.equal(blankRegistration.data.registration, '');
  assert.ok(blankRegistration.diagnostics.coordinates.lines.some(item => item.field === 'registration value guide'));
  assert.equal(blankRegistration.diagnostics.coordinates.text.find(item => item.field === 'session value').x, MINIMUM_SHARED_VALUE_X);
});
test('print route is authenticated and dedicated', () => {
  const router = require('../routes/system_admin/admin_certificate');
  const layer = router.stack.find(item => item.route && item.route.path === '/:id/print');
  assert.ok(layer); assert.equal(layer.route.methods.get, true); assert.equal(layer.route.stack[0].name, 'ensureAuthenticated');
});
test('unauthenticated print request is rejected by existing authentication policy', () => {
  const { ensureAuthenticated } = require('../config/auth');
  let redirect;
  ensureAuthenticated({ isAuthenticated:()=>false, flash:()=>{} }, { redirect:value => { redirect=value; } }, () => assert.fail('must not continue'));
  assert.equal(redirect, '/admin-login');
});
test('print model loads the exact record by id from the Old Way source without updating state', async () => {
	const model = require('../models/system_admin/admin_certificate');
	const originalDb = global.db; let captured;
	global.db = { query(sql, values, callback) { captured = { sql, values }; callback(null, [sample]); } };
	try {
		const found = await model.GetCertificateForPrintModel(11031);
		assert.equal(found.result[0], sample);
		assert.match(captured.sql, /^SELECT \* FROM new_old_nyttc_certificates WHERE id = \? LIMIT 1$/);
		assert.deepEqual(captured.values, [11031]);
		assert.doesNotMatch(captured.sql, /UPDATE|INSERT|DELETE/i);
	} finally { global.db = originalDb; }
});
test('controller returns the production text-layer PDF with only essential headers', async () => {
	const controller = require('../controllers/system_admin/AdminCertificateController');
	const AdminService = require('../services/SystemAdmin/Certificate/AdminCertificateService');
	const original = AdminService.prototype.GetCertificateForPrintService;
	AdminService.prototype.GetCertificateForPrintService = async id => ({ ...sample, id });
	const headers = {}; let body; let status;
	const response = {
		status(value){status=value;return this;},
		setHeader(name, value){headers[name]=value;return this;},
		send(value){body=value;return this;},
	};
	try { await controller.PrintCertificatePdf({
		params:{id:'11031'}, method:'GET', originalUrl:'/certificate/11031/print?test=1',
	}, response, assert.fail); } finally { AdminService.prototype.GetCertificateForPrintService = original; }
	assert.equal(status, 200); assert.equal(headers['Content-Type'], 'application/pdf');
	assert.equal(headers['Content-Disposition'], 'inline; filename="certificate-print-50188-256517.pdf"');
	assert.equal(headers['Cache-Control'], 'no-store');
	assert.deepEqual(Object.keys(headers).sort(), [
		'Cache-Control', 'Content-Disposition', 'Content-Type',
	]);
	assert.ok(Buffer.isBuffer(body));
	assert.equal(headers['Content-Length'], undefined, 'controller must not set Content-Length');
	assert.equal(body.subarray(0, 5).toString('ascii'), '%PDF-');
	assert.match(body.subarray(-64).toString('ascii'), /%%EOF/);
	const pdf = await PDFDocument.load(body);
	assert.equal(pdf.getPageCount(), 1);
	assert.deepEqual(pdf.getPage(0).getSize(), { width:842, height:595 });
});
test('live reload preserves certificate PDF bytes for Chrome navigation requests', async t => {
	const source = Buffer.from(await (async () => {
		const doc = await PDFDocument.create();
		doc.addPage([842, 595]);
		return doc.save();
	})());
	const app = express();
	app.use(connectLivereload(liveReloadOptions));
	app.get('/certificate/:certificate/print', (req, res) => {
		res.type('application/pdf');
		return res.send(source);
	});
	const server = http.createServer(app);
	await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
	t.after(() => new Promise(resolve => server.close(resolve)));
	const { port } = server.address();
	const received = await new Promise((resolve, reject) => {
		const request = http.get({
			host: '127.0.0.1', port, path: '/certificate/11031/print?audit=chrome',
			headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
		}, response => {
			const chunks = [];
			response.on('data', chunk => chunks.push(chunk));
			response.on('end', () => resolve(Buffer.concat(chunks)));
		});
		request.on('error', reject);
	});
	assert.deepEqual(received, source);
});
test('frontend keeps legacy actions, hides Print when unapproved, and orders Print before Regenerate', () => {
  const view = fs.readFileSync('views/system_admin/certificate/certificate_search_old_way.ejs','utf8');
  for (const legacy of ['Edit Request','View PDF','Download','Regenerate']) assert.match(view, new RegExp(legacy));
  assert.match(view, /if\(v\.is_approved == 'Yes'\)[\s\S]*certificate-print-btn/);
  assert.match(view, /slice\(0, regenerateIndex\) \+ printAction/);
  assert.match(view, /displayCertificateValue/);
});
