import { Module } from '@nestjs/common';
import { GbpClient } from './gbp.client';
import { GoogleOAuthService } from './google-oauth.service';
import { GoogleController } from './google.controller';
import { GoogleService } from './google.service';

@Module({
  controllers: [GoogleController],
  providers: [GoogleOAuthService, GbpClient, GoogleService],
  exports: [GoogleOAuthService, GbpClient],
})
export class GoogleModule {}
