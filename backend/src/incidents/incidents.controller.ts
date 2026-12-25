import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { TicketPriority, TicketStatus } from '@prisma/client';
import {
  AddIncidentCommentDto,
  CreateIncidentDto,
  UpdateIncidentStatusDto,
} from './dto/incidents.dto';
import { IncidentsService } from './incidents.service';

@Controller('incidents')
export class IncidentsController {
  constructor(private readonly incidentsService: IncidentsService) {}

  @Get()
  listIncidents(
    @Query('status') status?: TicketStatus,
    @Query('priority') priority?: TicketPriority,
    @Query('category') category?: string,
    @Query('search') search?: string,
  ) {
    return this.incidentsService.listIncidents({ status, priority, category, search });
  }

  @Get(':idOrCode')
  getIncident(@Param('idOrCode') idOrCode: string) {
    return this.incidentsService.getIncident(idOrCode);
  }

  @Post()
  createIncident(@Body() dto: CreateIncidentDto) {
    return this.incidentsService.createIncident(dto);
  }

  @Patch(':idOrCode/status')
  updateStatus(@Param('idOrCode') idOrCode: string, @Body() dto: UpdateIncidentStatusDto) {
    return this.incidentsService.updateStatus(idOrCode, dto);
  }

  @Post(':idOrCode/comments')
  addComment(@Param('idOrCode') idOrCode: string, @Body() dto: AddIncidentCommentDto) {
    return this.incidentsService.addComment(idOrCode, dto);
  }
}
