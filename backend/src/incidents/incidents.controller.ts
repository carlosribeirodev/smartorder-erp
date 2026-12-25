import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { TicketStatus } from '@prisma/client';
import { IsEnum } from 'class-validator';
import { IncidentsService } from './incidents.service';

class UpdateIncidentStatusDto {
  @IsEnum(TicketStatus)
  status: TicketStatus;
}

@Controller('incidents')
export class IncidentsController {
  constructor(private readonly incidentsService: IncidentsService) {}

  @Get()
  listIncidents() {
    return this.incidentsService.listIncidents();
  }

  @Patch(':id/status')
  updateStatus(@Param('id') id: string, @Body() dto: UpdateIncidentStatusDto) {
    return this.incidentsService.updateStatus(id, dto.status);
  }
}
