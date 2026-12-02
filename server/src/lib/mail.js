// Sends email with Nodemailer. Without SMTP_URL, the email is printed to the console
// so you can still see reminders while developing.
import nodemailer from 'nodemailer';
import { config } from '../config.js';

let transport = null;

export async function sendMail({ to, subject, text, html }) {
  if (!config.smtpUrl) {
    console.log(`\n[mail] (no SMTP_URL set, printing instead)\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return;
  }
  transport ??= nodemailer.createTransport(config.smtpUrl);
  await transport.sendMail({ from: config.mailFrom, to, subject, text, html });
}
