using Microsoft.EntityFrameworkCore;
using SmartCuePad.Data;
using SmartCuePad.Services;

var builder = WebApplication.CreateBuilder(args);

// ── Services ──────────────────────────────────────────────────────────────────
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// ── База данных SQLite ────────────────────────────────────────────────────────
var dbPath = Path.Combine(builder.Environment.ContentRootPath, "smartcuepad.db");
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlite($"Data Source={dbPath}"));

// ── Сервисы приложения ────────────────────────────────────────────────────────
builder.Services.AddScoped<IBpmDetector,       BpmDetector>();
builder.Services.AddScoped<IPeakFinder,        PeakFinder>();
builder.Services.AddScoped<ICueAnalyzer,       CueAnalyzer>();
builder.Services.AddScoped<IRekordboxExporter, RekordboxExporter>();

// ── Сервисы БД ────────────────────────────────────────────────────────────────
builder.Services.AddScoped<IUserService,    UserService>();
builder.Services.AddScoped<IHistoryService, HistoryService>();
builder.Services.AddScoped<IAuthService,    AuthService>();

// Allow large audio file uploads (100 MB)
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = 100 * 1024 * 1024;
});
builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = 100 * 1024 * 1024;
});

// CORS (development — open)
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader());
});

// ── Build ─────────────────────────────────────────────────────────────────────
var app = builder.Build();

// ── Инициализация БД ──────────────────────────────────────────────────────────
using (var scope = app.Services.CreateScope())
{
    var db   = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var auth = scope.ServiceProvider.GetRequiredService<IAuthService>();
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<AppDbContext>>();

    // В разработке: пересоздаём БД если схема изменилась
    // (убери EnsureDeleted() перед деплоем в продакшн)
    if (app.Environment.IsDevelopment())
    {
        bool wasRecreated = false;
        try
        {
            // Проверяем существование таблицы Histories через простой запрос
            _ = db.Histories.Count();
        }
        catch
        {
            logger.LogWarning("БД устарела — пересоздаём схему...");
            db.Database.EnsureDeleted();
            wasRecreated = true;
        }
        db.Database.EnsureCreated();
        if (wasRecreated)
            logger.LogInformation("БД пересоздана с актуальной схемой.");
    }
    else
    {
        db.Database.EnsureCreated();
    }

    await auth.EnsureAdminExistsAsync();
}

app.UseCors();
app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "Smart Cue Pad API v1");
    c.RoutePrefix = "swagger";
});
app.UseDefaultFiles();   // serves index.html at /
app.UseStaticFiles();    // serves wwwroot/
app.UseRouting();
app.MapControllers();

// SPA fallback: any unmatched route → index.html
app.MapFallbackToFile("index.html");

app.Run();
