import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { OrdersService } from './orders.service';

// GEÇİCİ: Faz 2'de orders.* yetkileriyle korunacak.
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get('board')
  board() {
    return this.orders.board();
  }

  @Post()
  create(@Body() body: unknown) {
    return this.orders.create(body);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(id);
  }

  @Post(':id/transition')
  transition(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.orders.transition(id, body);
  }
}
