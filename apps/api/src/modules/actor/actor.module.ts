import { Global, Module } from '@nestjs/common';
import { ActorService } from './actor.service';
import { AuditService } from './audit.service';

@Global()
@Module({ providers: [ActorService, AuditService], exports: [ActorService, AuditService] })
export class ActorModule {}
