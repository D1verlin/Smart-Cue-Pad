using System.ComponentModel.DataAnnotations;

namespace SmartCuePad.Models;

/// <summary>Пользователь (включает атрибуты Профиля).</summary>
public class User
{
    public int Id { get; set; }

    // ── Аутентификация ──────────────────────────────────────────────────────
    [Required, MaxLength(100)]
    public string Login { get; set; } = string.Empty;

    [Required]
    public string PasswordHash { get; set; } = string.Empty;

    // ── Профиль ─────────────────────────────────────────────────────────────
    [MaxLength(200)]
    public string? Name { get; set; }

    [MaxLength(200)]
    public string? Email { get; set; }

    [MaxLength(500)]
    public string? AvatarPath { get; set; }

    public bool IsAdmin { get; set; } = false;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // ── Навигация ────────────────────────────────────────────────────────────
    public ICollection<History> Histories { get; set; } = new List<History>();
}
