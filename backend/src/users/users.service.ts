import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async listUsers() {
    return this.prisma.user.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async listCustomers() {
    return this.prisma.customer.findMany({
      orderBy: { name: 'asc' },
    });
  }
}
