import { Module } from '@nestjs/common';
import { PlacesClient } from './places.client';
import { PlacesController } from './places.controller';

@Module({
  controllers: [PlacesController],
  providers: [PlacesClient],
  exports: [PlacesClient],
})
export class PlacesModule {}
