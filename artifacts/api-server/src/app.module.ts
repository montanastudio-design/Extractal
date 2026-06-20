import { Module } from "@nestjs/common";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { ConfigModule } from "./config/config.module";
import { DatabaseModule } from "./database/database.module";
import { LoggingModule } from "./logging/logging.module";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { RolesModule } from "./roles/roles.module";
import { PermissionsModule } from "./permissions/permissions.module";
import { EventsModule } from "./events/events.module";
import { FilesModule } from "./files/files.module";
import { SystemModule } from "./system/system.module";
import { UnitsModule } from "./units/units.module";
import { LocationsModule } from "./locations/locations.module";
import { CashRegistersModule } from "./cash-registers/cash-registers.module";
import { CategoriesModule } from "./categories/categories.module";
import { ProductsModule } from "./products/products.module";
import { InventoryModule } from "./inventory/inventory.module";
import { LotsModule } from "./lots/lots.module";
import { SuppliersModule } from "./suppliers/suppliers.module";
import { PurchasesModule } from "./purchases/purchases.module";
import { TransfersModule } from "./transfers/transfers.module";
import { CustomersModule } from "./customers/customers.module";
import { SalesModule } from "./sales/sales.module";
import { PosSessionsModule } from "./pos-sessions/pos-sessions.module";
import { PaymentsModule } from "./payments/payments.module";
import { SpecialOrdersModule } from "./special-orders/special-orders.module";
import { FinanceModule } from "./finance/finance.module";
import { IncidentsModule } from "./incidents/incidents.module";
import { AlertsModule } from "./alerts/alerts.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { DocumentsModule } from "./documents/documents.module";

@Module({
  imports: [
    EventEmitterModule.forRoot({
      wildcard: true,
      delimiter: ".",
      maxListeners: 20,
      verboseMemoryLeak: true,
    }),
    ConfigModule,
    DatabaseModule,
    LoggingModule,
    AuthModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
    EventsModule,
    FilesModule,
    SystemModule,
    UnitsModule,
    LocationsModule,
    CashRegistersModule,
    CategoriesModule,
    ProductsModule,
    InventoryModule,
    LotsModule,
    SuppliersModule,
    PurchasesModule,
    TransfersModule,
    CustomersModule,
    SalesModule,
    PosSessionsModule,
    PaymentsModule,
    SpecialOrdersModule,
    FinanceModule,
    IncidentsModule,
    AlertsModule,
    NotificationsModule,
    DocumentsModule,
  ],
})
export class AppModule {}
