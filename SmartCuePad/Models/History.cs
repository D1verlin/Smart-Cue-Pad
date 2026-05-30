using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace SmartCuePad.Models;

/// <summary>История — запись о загруженном и проанализированном треке.</summary>
public class History
{
    public int Id { get; set; }

    /// <summary>Название трека / BMP-файла.</summary>
    [Required, MaxLength(500)]
    public string BmpName { get; set; } = string.Empty;

    /// <summary>Количество расставленных cue-точек.</summary>
    public int CuePointsCount { get; set; }

    /// <summary>Дата анализа.</summary>
    public DateTime Date { get; set; } = DateTime.UtcNow;

    // ── FK → Users ───────────────────────────────────────────────────────────
    public int UserId { get; set; }

    [ForeignKey(nameof(UserId))]
    public User? User { get; set; }

    // ── Навигация ────────────────────────────────────────────────────────────
    public AudioAnalysisResultDb? AnalysisResult { get; set; }
}
