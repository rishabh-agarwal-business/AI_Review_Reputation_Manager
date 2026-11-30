import { Global, Module } from '@nestjs/common';
import { PlanLimits } from './plan-limits';

@Global()
@Module({ providers: [PlanLimits], exports: [PlanLimits] })
export class PlanLimitsModule {}
