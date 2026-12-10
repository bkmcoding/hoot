using HootApi.Data;
using HootApi.Middleware;
using HootApi.Services;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddControllers();
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

// Enable CORS for local and web frontends
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

// Register application services
builder.Services.AddScoped<DemoSeedService>();
builder.Services.AddScoped<ProductCatalogSeedService>();
builder.Services.AddHttpClient("OpenFoodFacts", client =>
{
    client.Timeout = TimeSpan.FromSeconds(6);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("HootInventory/2.0 (household-inventory)");
});

// Register EF Core DbContext with provider selection (PostgreSQL for live, InMemory for tests)
builder.Services.AddDbContext<HootDbContext>(options =>
{
    var provider = builder.Configuration["DatabaseProvider"];
    if (string.Equals(provider, "InMemory", StringComparison.OrdinalIgnoreCase))
    {
        var inMemoryDbName = builder.Configuration["InMemoryDbName"] ?? "HootInMemoryDb";
        options.UseInMemoryDatabase(inMemoryDbName);
    }
    else
    {
        var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Database=hoot;Username=postgres;Password=postgres";
        options.UseNpgsql(connectionString);
    }
});

var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseHttpsRedirection();

app.UseCors();

app.UseAuthorization();

// Enforce X-Household-Id header on all API endpoints
app.UseMiddleware<HouseholdContextMiddleware>();

// Minimal API endpoint for health checking (exempt from middleware)
app.MapGet("/api/health", () => Results.Ok(new { status = "healthy" }));

// Test endpoint to inspect current household context
app.MapGet("/api/test-context", (HttpContext ctx) =>
    Results.Ok(new { householdId = ctx.Items["HouseholdId"]?.ToString() }));

app.MapControllers();

// Apply pending migrations automatically on startup when running against a relational database (PostgreSQL)
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<HootDbContext>();
    if (db.Database.IsRelational())
    {
        await db.Database.MigrateAsync();
    }

    // Seed the bundled barcode catalog once, so lookups survive a restart while offline.
    var catalog = scope.ServiceProvider.GetRequiredService<ProductCatalogSeedService>();
    await catalog.SeedAsync();
}

app.Run();

public partial class Program { }
