import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { TicketPriority, TicketStatus } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../auth/auth.decorators';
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
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: TicketStatus,
    @Query('priority') priority?: TicketPriority,
    @Query('category') category?: string,
    @Query('search') search?: string,
  ) {
    return this.incidentsService.listIncidents(
      { status, priority, category, search },
      { id: user.id, role: user.role },
    );
  }

  @Get(':idOrCode')
  getIncident(@CurrentUser() user: AuthenticatedUser, @Param('idOrCode') idOrCode: string) {
    return this.incidentsService.getIncident(idOrCode, { id: user.id, role: user.role });
  }

  @Post()
  createIncident(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateIncidentDto) {
    return this.incidentsService.createIncident({
      ...dto,
      requesterId: user.id,
    });
  }

  @Patch(':idOrCode/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrCode') idOrCode: string,
    @Body() dto: UpdateIncidentStatusDto,
  ) {
    return this.incidentsService.updateStatus(
      idOrCode,
      {
        ...dto,
        actorId: user.id,
      },
      { id: user.id, role: user.role },
    );
  }

  @Post(':idOrCode/comments')
  addComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrCode') idOrCode: string,
    @Body() dto: AddIncidentCommentDto,
  ) {
    return this.incidentsService.addComment(idOrCode, {
      ...dto,
      authorId: user.id,
    });
  }
}
