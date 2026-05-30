using Microsoft.EntityFrameworkCore;
using SmartCuePad.Models;

namespace SmartCuePad.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    // ── Блок: Пользователи ──────────────────────────────────────────────────
    public DbSet<User> Users => Set<User>();

    // ── Блок: История ───────────────────────────────────────────────────────
    public DbSet<History> Histories => Set<History>();

    // ── Блок: Результаты анализа аудио ──────────────────────────────────────
    public DbSet<AudioAnalysisResultDb> AudioAnalysisResults => Set<AudioAnalysisResultDb>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Уникальный логин
        modelBuilder.Entity<User>()
            .HasIndex(u => u.Login)
            .IsUnique();

        // User → Histories: один ко многим
        modelBuilder.Entity<History>()
            .HasOne(h => h.User)
            .WithMany(u => u.Histories)
            .HasForeignKey(h => h.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        // History → AudioAnalysisResultDb: один к одному
        modelBuilder.Entity<AudioAnalysisResultDb>()
            .HasOne(a => a.History)
            .WithOne(h => h.AnalysisResult)
            .HasForeignKey<AudioAnalysisResultDb>(a => a.HistoryId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
