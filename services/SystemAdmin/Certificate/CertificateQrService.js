const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');

const PUBLIC_QR_DIR = '/uploads/certificates/qr';
const QR_DIR = path.join(process.cwd(), 'public', 'uploads', 'certificates', 'qr');

class CertificateQrService {
  static getVerificationUrl(verificationToken) {
    const token = String(verificationToken || '').trim();
    if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Certificate verification token is missing or invalid.');
    const baseUrl = process.env.APP_URL || process.env.PUBLIC_SITE_URL;
    if (!baseUrl) throw new Error('APP_URL must be configured before certificate QR generation.');
    return `${baseUrl.replace(/\/$/, '')}/certificate/verify/${encodeURIComponent(token)}`;
  }

  static async generate(serialNo, verificationToken) {
    const safeSerial = String(serialNo || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeSerial) {
      throw new Error('Invalid certificate serial number for QR generation.');
    }

    await fs.promises.mkdir(QR_DIR, { recursive: true });
    const fileName = `qr-${safeSerial}.png`;
    const absolutePath = path.join(QR_DIR, fileName);
    const publicPath = `${PUBLIC_QR_DIR}/${fileName}`;
    const verificationUrl = CertificateQrService.getVerificationUrl(verificationToken);

    await QRCode.toFile(absolutePath, verificationUrl, {
      type: 'png',
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 220,
    });

    return { absolutePath, publicPath, verificationUrl };
  }
}

module.exports = CertificateQrService;
