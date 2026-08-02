'use strict';

const BUSINESS_TIME_ZONE = 'Asia/Dhaka';
const MONTHS = {
  jan: 'Jan', january: 'January', feb: 'Feb', february: 'February',
  mar: 'Mar', march: 'March', apr: 'Apr', april: 'April', may: 'May',
  jun: 'Jun', june: 'June', jul: 'Jul', july: 'July', aug: 'Aug', august: 'August',
  sep: 'Sep', sept: 'Sep', september: 'September', oct: 'Oct', october: 'October',
  nov: 'Nov', november: 'November', dec: 'Dec', december: 'December',
};
const MONTH_PATTERN = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');

function safeText(value) {
  if (value === null || value === undefined) return '';
  const text = String(value).replace(/\s+/g, ' ').trim();
  return /^(null|undefined|n\/a|not applicable|nan)$/i.test(text) ? '' : text;
}

function formatCertificateDate(value) {
  const text = safeText(value);
  if (!text) return '';
  // MySQL DATE values have no time-zone meaning; preserve their stored calendar date.
  const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const parsed = dateOnly
    ? new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12))
    : new Date(text);
  if (Number.isNaN(parsed.getTime())) return text;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: dateOnly ? 'UTC' : BUSINESS_TIME_ZONE,
    month: 'short', day: '2-digit', year: 'numeric',
  }).format(parsed);
}

function formatExamMonthYear(month, year, session, passingYear) {
  const directMonth = safeText(month);
  const directYear = safeText(year);
  const source = directMonth || safeText(session);
  const matches = [...source.matchAll(new RegExp(`(${MONTH_PATTERN})[^0-9]*(\\d{4})`, 'ig'))];
  if (matches.length) {
    const match = matches[matches.length - 1];
    return `${MONTHS[match[1].toLowerCase()].slice(0, 3)}-${match[2]}`;
  }
  const monthName = MONTHS[directMonth.toLowerCase()];
  const fallbackYears = safeText(session).match(/(?:19|20)\d{2}/g) || [];
  const resolvedYear = directYear || fallbackYears.pop() || safeText(passingYear);
  return monthName && resolvedYear
    ? `${monthName.slice(0, 3)}-${resolvedYear}`
    : safeText([directMonth, directYear].filter(Boolean).join('-')) || resolvedYear;
}

function formatSession(value) {
  return safeText(value)
    .replace(/\bto\b/ig, 'to')
    .replace(new RegExp(`\\b(${MONTH_PATTERN})\\b`, 'ig'), match => MONTHS[match.toLowerCase()] || match)
    .replace(/\s*[-–]\s*(?=[A-Za-z])/g, ' to ');
}

function formatRegistrationNumber(value) { return safeText(value); }
function formatCgpa(value) {
  const text = safeText(value);
  if (!text) return '';
  const numeric = Number(text);
  return Number.isFinite(numeric) ? numeric.toFixed(2) : text;
}
function formatGrade(value) {
  const text = safeText(value).replace(/^grade\s*/i, '').replace(/^["“”']+|["“”']+$/g, '');
  return text ? `“${text}”` : '';
}
function formatCourse(title, duration) {
  const courseTitle = safeText(title);
  const courseDuration = safeText(duration);
  return courseTitle && courseDuration && !courseTitle.toLowerCase().includes(courseDuration.toLowerCase())
    ? `${courseTitle} (${courseDuration})`
    : courseTitle || courseDuration;
}
function mapCertificate(certificate) {
  return {
    registration: formatRegistrationNumber(certificate.reg_no),
    session: formatSession(certificate.session), student: safeText(certificate.s_name),
    father: safeText(certificate.f_name), mother: safeText(certificate.m_name),
    course: formatCourse(certificate.course_title, certificate.course_duration),
    exam: formatExamMonthYear(certificate.exam_month, certificate.exam_year, certificate.session, certificate.passing_year),
    grade: formatGrade(certificate.grade || certificate.result), cgpa: formatCgpa(certificate.cgpa),
    publicationDate: formatCertificateDate(certificate.result_publish_date),
    issueDate: formatCertificateDate(certificate.issue_date), serial: safeText(certificate.serial_no),
  };
}

module.exports = {
  BUSINESS_TIME_ZONE, safeText, formatSession, formatExamMonthYear, formatCertificateDate,
  formatRegistrationNumber, formatGrade, formatCgpa, formatCourse, mapCertificate,
  // Backward-compatible aliases for callers added in the first implementation.
  safe: safeText, session: formatSession, examMonth: formatExamMonthYear, date: formatCertificateDate,
  cgpa: formatCgpa, grade: formatGrade, course: formatCourse, map: mapCertificate,
};
