import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import * as QRCode from 'qrcode';
import { CurrentTenant, RequireTenant, Roles, TenantRequestContext, ZodPipe } from '@platform/core';
import { locationSchema } from '@platform/shared';
import type { LocationInput } from '@platform/shared';
import { LocationsService } from './locations.service';

@Controller('locations')
export class LocationsController {
  constructor(
    private readonly locations: LocationsService,
    private readonly config: ConfigService,
  ) {}

  /** Printable QR code (or the URL to write onto an NFC card) for a branch's review page. */
  @RequireTenant()
  @Get(':id/qr')
  @Header('Cache-Control', 'private, max-age=3600')
  async qr(
    @CurrentTenant() t: TenantRequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('format') format: string | undefined,
    @Query('src') src: string | undefined,
    @Res() res: Response,
  ) {
    const loc = await this.locations.get(t.tenantId, id);
    const url = `${this.config.get('WEB_URL')}/r/${loc.slug}?src=${src === 'nfc' ? 'nfc' : 'qr'}`;
    if (format === 'url') return res.json({ url });
    const opts = { errorCorrectionLevel: 'M' as const, margin: 1, color: { dark: '#16213e', light: '#ffffff' } };
    if (format === 'png') {
      res.type('png').send(await QRCode.toBuffer(url, { ...opts, width: 1024 }));
    } else {
      res.type('image/svg+xml').send(await QRCode.toString(url, { ...opts, type: 'svg' }));
    }
  }

  @RequireTenant()
  @Get()
  list(@CurrentTenant() t: TenantRequestContext) {
    return this.locations.list(t.tenantId);
  }

  @Roles('owner', 'admin')
  @Post()
  create(@CurrentTenant() t: TenantRequestContext, @Body(new ZodPipe(locationSchema)) body: LocationInput) {
    return this.locations.create(t.tenantId, body);
  }

  @Roles('owner', 'admin')
  @Patch(':id')
  update(
    @CurrentTenant() t: TenantRequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(locationSchema.partial())) body: Partial<LocationInput>,
  ) {
    return this.locations.update(t.tenantId, id, body);
  }

  @Roles('owner', 'admin')
  @HttpCode(204)
  @Delete(':id')
  remove(@CurrentTenant() t: TenantRequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.locations.remove(t.tenantId, id);
  }
}
