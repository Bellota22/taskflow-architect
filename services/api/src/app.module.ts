import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ActivityModule } from './activity/activity.module';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { ReportsModule } from './reports/reports.module';
import { SharedModule } from './shared/shared.module';
import { validateEnvironment } from './shared/config/env.validation';
import { DatabaseModule } from './shared/database/database.module';
import { GlobalExceptionFilter } from './shared/errors/global-exception.filter';
import { EventsModule } from './shared/events/events.module';
import { JwtAuthGuard } from './shared/http/jwt-auth.guard';
import { RedisModule } from './shared/redis/redis.module';
import { TasksModule } from './tasks/tasks.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnvironment }),
    SharedModule,
    DatabaseModule,
    RedisModule,
    EventsModule,
    AuthModule,
    TasksModule,
    ReportsModule,
    HealthModule,
    ActivityModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    {
      provide: APP_PIPE,
      useFactory: () => new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    },
  ],
})
export class AppModule {}
