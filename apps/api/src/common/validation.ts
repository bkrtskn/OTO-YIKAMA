import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isBusinessDate } from '@kuzhan/shared';
import { z, type ZodTypeAny } from 'zod';
import { AppError } from './errors/app-error';

/** Gelen veriyi Zod şemasıyla doğrular; hata olursa alan bazında Türkçe ayrıntıyla 400 döner. */
export function parseInput<S extends ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw new AppError(
      'VALIDATION_ERROR',
      fields[0]?.message ?? 'Girilen bilgiler geçersiz.',
      HttpStatus.BAD_REQUEST,
      {
        fields,
      },
    );
  }
  return parsed.data;
}

export const zUuid = z.string().uuid('Geçersiz kayıt kimliği.');
export const zKurus = z.number().int('Tutar kuruş cinsinden tamsayı olmalıdır.');
export const zPositiveKurus = zKurus
  .positive('Tutar sıfırdan büyük olmalıdır.')
  .max(100_000_000, 'Tutar çok büyük.');
export const zBusinessDate = z
  .string()
  .refine(isBusinessDate, 'Tarih YYYY-AA-GG biçiminde olmalıdır.');

/** Prisma'nın "kayıt değişti / benzersizlik" hatasını kullanıcı dostu 409'a çevirir. */
export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

export function notFound(what: string): AppError {
  return new AppError('NOT_FOUND', `${what} bulunamadı.`, HttpStatus.NOT_FOUND);
}

export function conflict(code: string, message: string): AppError {
  return new AppError(code, message, HttpStatus.CONFLICT);
}

export function unprocessable(code: string, message: string): AppError {
  return new AppError(code, message, HttpStatus.UNPROCESSABLE_ENTITY);
}

/** "2026-12-08" → Date (UTC gece yarısı) — Prisma @db.Date alanları için */
export function dateOnly(ymd: string): Date {
  return new Date(`${ymd}T00:00:00Z`);
}
