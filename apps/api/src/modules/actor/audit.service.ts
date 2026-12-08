import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export interface AuditEntry {
  actorUserId: string;
  action: string;
  entity: string;
  entityId?: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

/** Audit log her zaman iş kaydıyla AYNI transaction içinde yazılır. */
@Injectable()
export class AuditService {
  async log(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
    await tx.auditLog.create({ data: entry });
  }
}
