'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ejs = require('ejs');
const CertificationService = require('../services/Certification/CertificationService');
const models = require('../models/certification');
const QrService = require('../services/SystemAdmin/Certificate/CertificateQrService');

const token = 'b'.repeat(64);
const approved = { serial_no:'0093620', s_name:'Sumaiya Parveen Sumi', f_name:'Belal Sarker', m_name:'Nazma Begum',
  session:'July 2023 To June 2026', passing_year:2026, course_title:'Diploma in Construction', roll_no:'221935',
  reg_no:'57212672', course_duration:'3 Years', institute_name:'Training Institute', cgpa:'3.89', is_approved:1,
  photo_path:'uploads/students/photos/11031/student-safe.jpg' };

async function withModel(rows, action) {
  const original = models.GetResultInfoByTokenModel;
  models.GetResultInfoByTokenModel = async () => ({ status:true, result:rows });
  try { return await action(new CertificationService()); } finally { models.GetResultInfoByTokenModel = original; }
}

test('valid public token maps approved certificate fields and safe student photo', async () => withModel([approved], async service => {
  const found = await service.GetResultInfoByTokenService(token);
  assert.equal(found.status, true); assert.equal(found.result.s_name, approved.s_name);
  assert.equal(found.result.session, approved.session); assert.equal(found.result.registration_no, approved.reg_no);
  assert.equal(found.result.course_title, approved.course_title); assert.equal(found.result.cgpa, approved.cgpa);
  assert.equal(found.result.photo_url, '/uploads/students/photos/11031/student-safe.jpg');
}));

test('invalid token and unapproved/missing certificate are not exposed', async () => {
  assert.equal((await new CertificationService().GetResultInfoByTokenService('bad')).status, false);
  await withModel([{ ...approved, is_approved:0 }], async service => assert.equal((await service.GetResultInfoByTokenService(token)).status, false));
  await withModel([], async service => assert.equal((await service.GetResultInfoByTokenService(token)).status, false));
});

test('unsafe or missing photo is omitted', async () => withModel([{ ...approved, photo_path:'../../etc/passwd' }], async service => {
  assert.equal((await service.GetResultInfoByTokenService(token)).result.photo_url, '');
}));

test('standalone public template is private, responsive, escaped, and null-safe', async () => {
  const file = 'views/front_view/certificate_public_verify.ejs';
  const template = fs.readFileSync(file, 'utf8');
  const html = await ejs.render(template, { title:'Verified Certificate', certificate:{ ...approved, registration_no:approved.reg_no, s_name:'<script>x</script>', roll_no:null, photo_url:'' } });
  assert.match(html, /noindex,nofollow/); assert.match(html, /Verified Certificate/);
  assert.match(html, /July 2023 To June 2026/); assert.match(html, /57212672/); assert.match(html, /Diploma in Construction/); assert.match(html, /3\.89/);
  assert.doesNotMatch(html, /<script>x<\/script>/); assert.doesNotMatch(html, />\s*(null|undefined|N\/A)\s*</i);
  assert.match(template, /@media\(max-width:420px\)/); assert.doesNotMatch(template, /top_navbar|admin/i);
});

test('verification route is public GET and has no authentication middleware', () => {
  const router = require('../routes/front_end/certificate_verification');
  const layer = router.stack.find(item => item.route && item.route.path === '/verify/:token');
  assert.ok(layer); assert.equal(layer.route.methods.get, true); assert.equal(layer.route.stack.length, 1);
});

test('QR URL uses configured application URL and only the public token', () => {
  const old = process.env.APP_URL; process.env.APP_URL = 'https://certs.example.test/base/';
  try { assert.equal(QrService.getVerificationUrl(token), `https://certs.example.test/base/certificate/verify/${token}`); }
  finally { process.env.APP_URL = old; }
});
