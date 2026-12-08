import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { parseInput } from '../../common/validation';
import { CatalogService } from './catalog.service';

// GEÇİCİ: Faz 2'de catalog.manage yetkisiyle korunacak.
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  get() {
    return this.catalog.getCatalog();
  }

  @Post('services')
  create(@Body() body: unknown) {
    return this.catalog.createService(body);
  }

  @Post('services/:id/prices')
  setPrice(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.catalog.setPrice(id, body);
  }

  @Patch('services/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { isActive } = parseInput(z.object({ isActive: z.boolean() }), body);
    return this.catalog.setActive(id, isActive);
  }
}
