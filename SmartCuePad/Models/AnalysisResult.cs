namespace SmartCuePad.Models;

public class AnalysisResult
{
    public double Bpm { get; set; }
    public double DurationSeconds { get; set; }
    public List<CuePoint> CuePoints { get; set; } = new();
    /// <summary>Track title inferred from filename.</summary>
    public string TrackTitle { get; set; } = string.Empty;
    /// <summary>Original file format (mp3, wav, etc.).</summary>
    public string Format { get; set; } = string.Empty;
    /// <summary>
    /// Temporary server-side file key — used by the client when calling /api/audio/export
    /// so the server can locate the cached audio metadata.
    /// </summary>
    public string SessionKey { get; set; } = string.Empty;
}
