import { Body, Controller, Get, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';
import { AuthenticatedUser, CurrentUser, Roles } from '../auth/auth.decorators';
import { ScenariosService } from './scenarios.service';

class ActivateScenarioDto {
  @IsString()
  @IsNotEmpty()
  scenarioCode: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsInt()
  @Min(0)
  @Max(5000)
  @IsOptional()
  ordersListDelayMs?: number;

  @IsBoolean()
  @IsOptional()
  externalOutboxTimeout?: boolean;
}

@Controller('scenarios')
export class ScenariosController {
  constructor(private readonly scenariosService: ScenariosService) {}

  @Get('manifest')
  getManifest() {
    return this.scenariosService.getManifest();
  }

  @Get('challenges')
  getChallenges() {
    return this.scenariosService.evaluateChallenges();
  }

  @Roles(UserRole.ERP_ADMIN)
  @Post('activate')
  activateScenario(@CurrentUser() user: AuthenticatedUser, @Body() dto: ActivateScenarioDto) {
    return this.scenariosService.activateScenario(dto.scenarioCode, user.id, dto.notes, {
      ordersListDelayMs: dto.ordersListDelayMs,
      externalOutboxTimeout: dto.externalOutboxTimeout,
    });
  }
}
