import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyReply } from 'fastify';

// ===== รูปใบเสร็จของรายการค่าใช้จ่าย =====
// เก็บเป็นไฟล์ใน volume แยก ไม่เก็บลงฐานข้อมูล เพราะไฟล์สำรอง pg_dump จะบวมจนกู้คืนลำบาก
// โฟลเดอร์นี้อยู่นอก public จึงไม่มีทางถูกเสิร์ฟเป็นไฟล์สาธารณะโดยบังเอิญ
export const UPLOAD_DIR = process.env.UPLOAD_DIR ?? path.join(process.cwd(), 'uploads');
export const PHOTO_MAX_BYTES = 3 * 1024 * 1024;
// ตรวจจากไบต์ขึ้นต้นจริง ไม่เชื่อนามสกุลหรือ content-type ที่ผู้ส่งบอกมา
const PHOTO_SIGNATURES: { mime: string; ext: string; magic: number[] }[] = [
  { mime: 'image/jpeg',      ext: 'jpg', magic: [0xff, 0xd8, 0xff] },
  { mime: 'image/png',       ext: 'png', magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  // ใบเสร็จอิเล็กทรอนิกส์ส่วนใหญ่มาเป็น PDF จึงรับด้วย แต่ย่อไม่ได้ ต้องส่งไฟล์เดิม
  { mime: 'application/pdf', ext: 'pdf', magic: [0x25, 0x50, 0x44, 0x46, 0x2d] }
];

export type PhotoResult = { error: string } | { file: string; mime: string; bytes: number } | null;
export type DecodedUpload = { error: string } | { buffer: Buffer; mime: string; ext: string } | null;

// ตรวจไฟล์ที่ส่งมาเป็น base64 โดยยังไม่เขียนลงดิสก์ คืน null เมื่อไม่ได้แนบมา เพราะไฟล์เป็นของไม่บังคับ
// แยกจากการเขียนไฟล์ เพื่อให้ตรวจก่อนแล้วค่อยเขียนเมื่อแน่ใจว่าจะมีรายการให้ผูก ไม่ทิ้งไฟล์กำพร้า
export function decodeUpload(value: unknown, label = 'รูปใบเสร็จ'): DecodedUpload {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return { error: `${label}ไม่ถูกต้อง` };
  const base64 = value.startsWith('data:') ? value.slice(value.indexOf(',') + 1) : value;
  if (!/^[A-Za-z0-9+/]+=*$/.test(base64)) return { error: `${label}ไม่ถูกต้อง` };
  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64, 'base64');
  } catch {
    return { error: `${label}ไม่ถูกต้อง` };
  }
  if (!buffer.length) return { error: `${label}ไม่ถูกต้อง` };
  if (buffer.length > PHOTO_MAX_BYTES) {
    return { error: `${label}ต้องไม่เกิน ${Math.floor(PHOTO_MAX_BYTES / 1024 / 1024)} MB` };
  }
  const signature = PHOTO_SIGNATURES.find(item =>
    item.magic.every((byte, index) => buffer[index] === byte));
  if (!signature) return { error: 'แนบได้เฉพาะไฟล์ JPG PNG หรือ PDF' };
  return { buffer, mime: signature.mime, ext: signature.ext };
}

export async function storeUpload(upload: { buffer: Buffer; mime: string; ext: string }) {
  const file = `${Date.now().toString(36)}-${crypto.randomBytes(12).toString('hex')}.${upload.ext}`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, file), upload.buffer);
  return { file, mime: upload.mime, bytes: upload.buffer.length };
}

// คืน null เมื่อไม่ได้แนบรูปมา ซึ่งถูกต้องเพราะรูปเป็นของแถมไม่ใช่ของบังคับ
export async function saveExpensePhoto(value: unknown): Promise<PhotoResult> {
  const decoded = decodeUpload(value);
  if (!decoded || 'error' in decoded) return decoded;
  return storeUpload(decoded);
}

// ชื่อไฟล์มาจากฐานข้อมูลก็จริง แต่ยังกันไว้ไม่ให้หลุดออกนอกโฟลเดอร์ได้เด็ดขาด
export function photoPath(file: string): string | null {
  if (!/^[A-Za-z0-9-]+\.(jpg|png|pdf)$/.test(file)) return null;
  const full = path.join(UPLOAD_DIR, file);
  return full.startsWith(UPLOAD_DIR + path.sep) ? full : null;
}

export async function removeExpensePhoto(file: string | null | undefined) {
  if (!file) return;
  const full = photoPath(file);
  if (!full) return;
  await fs.rm(full, { force: true }).catch(() => {});
}

// เสิร์ฟรูปแบบล็อกดาวน์: ห้ามเบราว์เซอร์เดารูปแบบไฟล์ ห้ามรันสคริปต์ และไม่ให้แคชค้างในตัวกลาง
export async function sendPhoto(reply: FastifyReply, file: string, mime: string,
  options: { notFound?: string; pdfName?: string } = {}) {
  const notFound = options.notFound ?? 'ไม่พบรูปใบเสร็จ';
  const full = photoPath(file);
  if (!full) return reply.code(404).send({ error: notFound });
  let buffer: Buffer;
  try {
    buffer = await fs.readFile(full);
  } catch {
    return reply.code(404).send({ error: notFound });
  }
  // PDF ให้ดาวน์โหลดแทนการเปิดในหน้า เพราะตัวอ่าน PDF ของเบราว์เซอร์ทำงานไม่ได้
  // ภายใต้ CSP sandbox ที่เราล็อกไว้ และเราไม่อยากผ่อนการล็อกเพื่อไฟล์ที่ผู้ใช้อัปโหลดเอง
  const inline = mime.startsWith('image/');
  return reply
    .header('Content-Type', mime)
    .header('Content-Disposition', inline ? 'inline' : `attachment; filename="${options.pdfName ?? 'receipt.pdf'}"`)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Content-Security-Policy', "default-src 'none'; sandbox")
    .header('Cache-Control', 'private, no-store')
    .send(buffer);
}
