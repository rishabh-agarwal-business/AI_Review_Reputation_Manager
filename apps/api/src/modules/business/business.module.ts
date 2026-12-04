import { Module } from '@nestjs/common';
import { PlacesModule } from '../places/places.module';
import { BusinessController } from './business.controller';
import { BusinessService } from './business.service';

@Module({ imports: [PlacesModule], controllers: [BusinessController], providers: [BusinessService], exports: [BusinessService] })
export class BusinessModule {}
