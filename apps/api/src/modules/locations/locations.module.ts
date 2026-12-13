import { Module } from '@nestjs/common';
import { PlacesModule } from '../places/places.module';
import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';

@Module({ imports: [PlacesModule], controllers: [LocationsController], providers: [LocationsService], exports: [LocationsService] })
export class LocationsModule {}
