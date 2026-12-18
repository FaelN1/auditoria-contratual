import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export function parseOr400<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new BadRequestException({
      message: 'Requisição inválida',
      errors: r.error.issues.map((i) => ({ field: i.path.join('.'), msg: i.message })),
    });
  }
  return r.data;
}
