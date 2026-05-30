using System.ComponentModel.DataAnnotations.Schema;

namespace SmartCuePad.Models;

/// <summary>Результат анализа аудио — сохраняется в БД вместе с Историей.</summary>
public class AudioAnalysisResultDb
{
    public int Id { get; set; }

    /// <summary>BPM трека.</summary>
    public double Bmp { get; set; }

    /// <summary>Список cue-точек в формате JSON.</summary>
    public string CuePointsList { get; set; } = "[]";

    /// <summary>Длительность трека в секундах.</summary>
    public double Duration { get; set; }

    /// <summary>Путь к сохраненному аудиофайлу.</summary>
    public string? AudioFilePath { get; set; }

    /// <summary>Путь к сохраненному XML файлу (Rekordbox).</summary>
    public string? XmlFilePath { get; set; }

    // ── FK → Histories ───────────────────────────────────────────────────────
    public int HistoryId { get; set; }

    [ForeignKey(nameof(HistoryId))]
    public History? History { get; set; }
}
