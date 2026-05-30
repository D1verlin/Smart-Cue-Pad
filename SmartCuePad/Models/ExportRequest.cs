namespace SmartCuePad.Models;

public class ExportRequest
{
    public string TrackTitle { get; set; } = "Unknown Track";
    public string Artist { get; set; } = "Unknown Artist";
    public double Bpm { get; set; }
    public double DurationSeconds { get; set; }
    public List<CuePoint> CuePoints { get; set; } = new();
}
