import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AccountsService } from './accounts.service';
import { PaymentsService } from './payments.service';

// GEÇİCİ: Faz 2'de accounts.manage / payments.* yetkileriyle korunacak.
@Controller()
export class FinanceController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly payments: PaymentsService,
  ) {}

  @Get('accounts')
  list() {
    return this.accounts.list();
  }

  @Get('accounts/:id')
  statement(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown) {
    return this.accounts.statement(id, query);
  }

  @Post('accounts/:id/payments')
  payAccount(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.payments.payAccount(id, body);
  }

  @Post('orders/:id/payments')
  payOrder(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.payments.payOrder(id, body);
  }

  @Post('payments/:id/refunds')
  refund(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.payments.refund(id, body);
  }
}
