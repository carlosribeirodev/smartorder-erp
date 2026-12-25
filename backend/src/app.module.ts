import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { Public } from './auth/auth.decorators';
import { ERP_RULES } from './common/constants/erp-rules';
import { FinanceModule } from './finance/finance.module';
import { FiscalModule } from './fiscal/fiscal.module';
import { IncidentsModule } from './incidents/incidents.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { InventoryModule } from './inventory/inventory.module';
import { MasterDataModule } from './master-data/master-data.module';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';
import { PurchasingModule } from './purchasing/purchasing.module';
import { ScenariosModule } from './scenarios/scenarios.module';
import { UsersModule } from './users/users.module';

@Controller('health')
class HealthController {
  @Public()
  @Get()
  health() {
    return {
      status: 'ok',
      service: 'smartorder-erp-backend',
      company: ERP_RULES.COMPANY.legalName,
      fiscalSimulationOnly: true,
      timestamp: new Date().toISOString(),
    };
  }
}

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    UsersModule,
    MasterDataModule,
    InventoryModule,
    PurchasingModule,
    IntegrationsModule,
    ScenariosModule,
    IncidentsModule,
    OrdersModule,
    FiscalModule,
    FinanceModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
