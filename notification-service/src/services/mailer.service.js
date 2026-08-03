const nodemailer = require('nodemailer');

let transporterPromise;

async function getTransporter() {
  if (!transporterPromise) {
    transporterPromise = nodemailer.createTestAccount().then((account) => {
      // Ethereal is perfect for demos: messages are captured, not delivered.
      return nodemailer.createTransport({
        host: account.smtp.host,
        port: account.smtp.port,
        secure: account.smtp.secure,
        auth: {
          user: account.user,
          pass: account.pass,
        },
      });
    });
  }

  return transporterPromise;
}

// Mailer services hide vendor details from workers. A real system could swap
// Ethereal for SES, SendGrid, or SMTP without rewriting worker orchestration.
async function sendEmail({ to, subject, message }) {
  const transporter = await getTransporter();

  const info = await transporter.sendMail({
    from: '"Notification Demo" <demo@example.com>',
    to,
    subject,
    text: message,
  });

  return {
    messageId: info.messageId,
    previewUrl: nodemailer.getTestMessageUrl(info),
  };
}

module.exports = {
  sendEmail,
};
