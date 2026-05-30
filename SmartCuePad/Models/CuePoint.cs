namespace SmartCuePad.Models;

public class CuePoint
{
    public int Id { get; set; }
    public double TimeSeconds { get; set; }
    public string Label { get; set; } = string.Empty;
    /// <summary>Hex color string, e.g. "#7c3aed"</summary>
    public string Color { get; set; } = "#ffffff";
    /// <summary>Beat number (1-based) within the track this cue snaps to.</summary>
    public int BeatNumber { get; set; }
    /// <summary>Cue type: Intro, Drop, Breakdown, Outro, Hot Cue</summary>
    public string Type { get; set; } = string.Empty;
}
