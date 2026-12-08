import { Module } from '@nestjs/common';
import { AccountsService } from './accounts.service';
import { FinanceController } from './finance.controller';
import { PaymentsService } from './payments.service';

@Module({
  controllers: [FinanceController],
  providers: [AccountsService, PaymentsService],
  exports: [AccountsService, PaymentsService],
})
export class FinanceModule {}
