/**
 * Fragmentos de código de la vitrina (/lab/codigo).
 * Son ejemplos escritos para el portafolio que muestran patrones reales de trabajo;
 * no contienen código de clientes ni de empresas.
 */
export interface Snippet {
  id: string;
  group: "C# / .NET" | "SQL Server" | "NestJS" | "Angular";
  title: string;
  file: string;
  lang: "csharp" | "sql" | "typescript";
  summary: string;
  points: string[];
  code: string;
}

export const SNIPPETS: Snippet[] = [
  {
    id: "efcore-multitenant",
    group: "C# / .NET",
    title: "Multi-tenant con EF Core",
    file: "Infrastructure/AppDbContext.cs",
    lang: "csharp",
    summary: "Aislamiento de datos por institución con filtros globales: ninguna consulta puede leer datos de otro tenant, aunque el desarrollador lo olvide.",
    points: ["Filtro global por TenantId aplicado a toda entidad que implemente ITenantOwned", "El TenantId se asigna solo al guardar: imposible insertar en otro tenant", "Auditoría automática de fechas y usuario"],
    code: `public interface ITenantOwned { Guid TenantId { get; set; } }

public sealed class AppDbContext(
    DbContextOptions<AppDbContext> options,
    ITenantProvider tenant,
    ICurrentUser user) : DbContext(options)
{
    public DbSet<Student> Students => Set<Student>();
    public DbSet<Payment> Payments => Set<Payment>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        // Filtro global: toda entidad ITenantOwned solo ve su tenant.
        foreach (var entity in model.Model.GetEntityTypes()
                     .Where(t => typeof(ITenantOwned).IsAssignableFrom(t.ClrType)))
        {
            var param = Expression.Parameter(entity.ClrType, "e");
            var body = Expression.Equal(
                Expression.Property(param, nameof(ITenantOwned.TenantId)),
                Expression.Property(Expression.Constant(tenant), nameof(ITenantProvider.TenantId)));
            entity.SetQueryFilter(Expression.Lambda(body, param));
        }
    }

    public override Task<int> SaveChangesAsync(CancellationToken ct = default)
    {
        foreach (var entry in ChangeTracker.Entries<ITenantOwned>()
                     .Where(e => e.State == EntityState.Added))
            entry.Entity.TenantId = tenant.TenantId;   // nunca viene del cliente

        foreach (var entry in ChangeTracker.Entries<IAuditable>())
        {
            if (entry.State == EntityState.Added) entry.Entity.CreatedBy = user.Id;
            if (entry.State is EntityState.Added or EntityState.Modified)
                entry.Entity.UpdatedAt = DateTime.UtcNow;
        }
        return base.SaveChangesAsync(ct);
    }
}`,
  },
  {
    id: "minimal-api",
    group: "C# / .NET",
    title: "Endpoint REST con resultados tipados",
    file: "Api/Payments/PaymentEndpoints.cs",
    lang: "csharp",
    summary: "API mínima de .NET con validación, paginación, respuestas tipadas para OpenAPI y un flujo de pago idempotente.",
    points: ["Results<…> documenta cada respuesta posible en Swagger", "Clave de idempotencia para no cobrar dos veces el mismo pago", "CancellationToken en toda la cadena"],
    code: `public static class PaymentEndpoints
{
    public static RouteGroupBuilder MapPayments(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/payments")
                       .RequireAuthorization("Finance")
                       .WithTags("Pagos");

        group.MapGet("/", async ([AsParameters] PageQuery q, AppDbContext db, CancellationToken ct) =>
        {
            var query = db.Payments.AsNoTracking().OrderByDescending(p => p.CreatedAt);
            var items = await query.Skip((q.Page - 1) * q.Size).Take(q.Size)
                                   .Select(p => new PaymentDto(p.Id, p.Amount, p.Status))
                                   .ToListAsync(ct);
            return TypedResults.Ok(new Page<PaymentDto>(items, await query.CountAsync(ct)));
        });

        group.MapPost("/", async Task<Results<Created<PaymentDto>, Conflict, ValidationProblem>> (
            CreatePayment cmd,
            [FromHeader(Name = "Idempotency-Key")] Guid key,
            IValidator<CreatePayment> validator,
            IPaymentService payments,
            CancellationToken ct) =>
        {
            var check = await validator.ValidateAsync(cmd, ct);
            if (!check.IsValid) return TypedResults.ValidationProblem(check.ToDictionary());

            var result = await payments.ChargeAsync(cmd, key, ct);
            return result.AlreadyProcessed
                ? TypedResults.Conflict()
                : TypedResults.Created($"/api/payments/{result.Payment.Id}", result.Payment);
        });

        return group;
    }
}`,
  },
  {
    id: "sp-pedido",
    group: "SQL Server",
    title: "Procedimiento transaccional de pedidos",
    file: "Scripts/usp_RegistrarPedido.sql",
    lang: "sql",
    summary: "Registro de un pedido con varias partidas en una sola transacción: valida y descuenta inventario sin condiciones de carrera.",
    points: ["Parámetro con valores de tabla (TVP) para mandar todas las partidas en una llamada", "UPDLOCK + HOLDLOCK evita vender dos veces el mismo stock", "TRY/CATCH con XACT_ABORT y THROW: todo o nada"],
    code: `CREATE OR ALTER PROCEDURE dbo.usp_RegistrarPedido
    @TenantId  UNIQUEIDENTIFIER,
    @ClienteId INT,
    @Partidas  dbo.PartidaPedidoType READONLY,  -- (ProductoId, Cantidad)
    @PedidoId  INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        -- Bloquea las filas de inventario involucradas hasta el COMMIT.
        IF EXISTS (
            SELECT 1
            FROM @Partidas p
            JOIN dbo.Inventario i WITH (UPDLOCK, HOLDLOCK)
              ON i.ProductoId = p.ProductoId AND i.TenantId = @TenantId
            WHERE i.Existencia < p.Cantidad
        )
            THROW 50001, N'Existencia insuficiente para uno o más productos.', 1;

        INSERT dbo.Pedido (TenantId, ClienteId, Fecha, Estado)
        VALUES (@TenantId, @ClienteId, SYSUTCDATETIME(), N'Preparando');
        SET @PedidoId = SCOPE_IDENTITY();

        INSERT dbo.PedidoDetalle (PedidoId, ProductoId, Cantidad, PrecioUnitario)
        SELECT @PedidoId, p.ProductoId, p.Cantidad, pr.Precio
        FROM @Partidas p
        JOIN dbo.Producto pr ON pr.ProductoId = p.ProductoId AND pr.TenantId = @TenantId;

        UPDATE i
           SET i.Existencia -= p.Cantidad
        FROM dbo.Inventario i
        JOIN @Partidas p ON p.ProductoId = i.ProductoId
        WHERE i.TenantId = @TenantId;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;  -- conserva número, mensaje y línea del error original
    END CATCH
END;`,
  },
  {
    id: "sql-reporte",
    group: "SQL Server",
    title: "Reporte con funciones de ventana",
    file: "Scripts/vw_VentasMensuales.sql",
    lang: "sql",
    summary: "Ventas por mes y categoría con acumulado anual, ranking y variación contra el mes anterior, en una sola consulta.",
    points: ["CTE para agregar una vez y reutilizar", "SUM() OVER para el acumulado, LAG() para la variación", "Índice de cobertura para que el reporte no escanee la tabla"],
    code: `-- Índice de cobertura para el reporte
CREATE INDEX IX_Pedido_Tenant_Fecha
    ON dbo.Pedido (TenantId, Fecha)
    INCLUDE (Total, CategoriaId)
    WHERE Estado <> N'Cancelado';
GO

WITH Mensual AS (
    SELECT  p.TenantId,
            DATEFROMPARTS(YEAR(p.Fecha), MONTH(p.Fecha), 1) AS Mes,
            c.Nombre      AS Categoria,
            SUM(p.Total)  AS Ventas
    FROM dbo.Pedido p
    JOIN dbo.Categoria c ON c.CategoriaId = p.CategoriaId
    WHERE p.Estado <> N'Cancelado'
    GROUP BY p.TenantId, DATEFROMPARTS(YEAR(p.Fecha), MONTH(p.Fecha), 1), c.Nombre
)
SELECT  Mes,
        Categoria,
        Ventas,
        SUM(Ventas) OVER (PARTITION BY TenantId, Categoria, YEAR(Mes)
                          ORDER BY Mes ROWS UNBOUNDED PRECEDING)          AS AcumuladoAnual,
        RANK()      OVER (PARTITION BY TenantId, Mes ORDER BY Ventas DESC) AS RankingMes,
        CAST(100.0 * (Ventas - LAG(Ventas) OVER (PARTITION BY TenantId, Categoria ORDER BY Mes))
             / NULLIF(LAG(Ventas) OVER (PARTITION BY TenantId, Categoria ORDER BY Mes), 0)
             AS DECIMAL(6,1))                                              AS VariacionPct
FROM Mensual
WHERE TenantId = @TenantId
ORDER BY Mes DESC, RankingMes;`,
  },
  {
    id: "nest-guard",
    group: "NestJS",
    title: "Guard de tenant + DTO validado",
    file: "src/orders/orders.controller.ts",
    lang: "typescript",
    summary: "Controlador NestJS que resuelve el tenant desde el token, valida la entrada con class-validator y delega en el servicio.",
    points: ["Guard reutilizable que rechaza peticiones sin tenant válido", "DTO con validación declarativa y transformación automática", "Decorador propio @Tenant() para inyectar el contexto"],
    code: `@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly tenants: TenantsService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    const tenant = await this.tenants.findActive(req.user?.tenantId);
    if (!tenant) throw new ForbiddenException('Institución no válida o suspendida');
    req.tenant = tenant;
    return true;
  }
}

export const Tenant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthRequest>().tenant,
);

export class CreateOrderDto {
  @IsInt() @IsPositive()
  customerId!: number;

  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  lines!: OrderLineDto[];
}

@Controller('orders')
@UseGuards(JwtAuthGuard, TenantGuard)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  create(@Tenant() tenant: TenantContext, @Body() dto: CreateOrderDto) {
    return this.orders.create(tenant.id, dto);
  }

  @Get(':id')
  findOne(@Tenant() tenant: TenantContext, @Param('id', ParseIntPipe) id: number) {
    return this.orders.findOneOrFail(tenant.id, id);
  }
}`,
  },
  {
    id: "angular-signals",
    group: "Angular",
    title: "Componente standalone con signals",
    file: "src/app/orders/order-list.component.ts",
    lang: "typescript",
    summary: "Listado reactivo con signals, estado derivado con computed, carga con httpResource y plantilla con el nuevo control de flujo y Tailwind.",
    points: ["signal() + computed(): estado mínimo y derivado sin RxJS de más", "httpResource maneja carga, error y recarga", "@for / @if / @empty en la plantilla con clases de Tailwind"],
    code: `@Component({
  selector: 'app-order-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CurrencyPipe, StatusBadge],
  template: \`
    <input class="w-64 rounded-xl bg-slate-100 px-4 py-2 focus:ring-2 focus:ring-sky-500"
           placeholder="Buscar cliente…" (input)="search.set($any($event.target).value)" />

    @if (orders.isLoading()) {
      <app-skeleton rows="5" />
    } @else if (orders.error()) {
      <p class="text-red-600">No pudimos cargar los pedidos.</p>
      <button (click)="orders.reload()">Reintentar</button>
    } @else {
      <ul class="divide-y divide-slate-200">
        @for (o of filtered(); track o.id) {
          <li class="flex items-center justify-between py-3">
            <span class="font-medium">{{ o.customer }}</span>
            <span class="tabular-nums">{{ o.total | currency: 'MXN' }}</span>
            <app-status-badge [status]="o.status" />
          </li>
        } @empty {
          <li class="py-8 text-center text-slate-500">Sin resultados</li>
        }
      </ul>
      <p class="mt-4 text-sm text-slate-500">Total: {{ total() | currency: 'MXN' }}</p>
    }
  \`,
})
export class OrderList {
  readonly search = signal('');
  readonly orders = httpResource<Order[]>(() => '/api/orders', { defaultValue: [] });

  readonly filtered = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.orders.value().filter(o => o.customer.toLowerCase().includes(term));
  });

  readonly total = computed(() => this.filtered().reduce((sum, o) => sum + o.total, 0));
}`,
  },
];
