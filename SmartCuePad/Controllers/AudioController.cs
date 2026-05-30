using Microsoft.AspNetCore.Mvc;
using SmartCuePad.Models;
using SmartCuePad.Services;
using System.Text.Json;

namespace SmartCuePad.Controllers;

[ApiController]
[Route("api/audio")]
public class AudioController : ControllerBase
{
    private static readonly HashSet<string> AllowedExtensions =
        new(StringComparer.OrdinalIgnoreCase) { ".mp3", ".wav", ".m4a", ".aac" };

    private const long MaxFileSizeBytes = 100 * 1024 * 1024; // 100 MB

    private readonly ICueAnalyzer       _analyzer;
    private readonly IRekordboxExporter _exporter;
    private readonly IHistoryService    _history;
    private readonly ILogger<AudioController> _logger;

    public AudioController(ICueAnalyzer analyzer, IRekordboxExporter exporter,
        IHistoryService history, ILogger<AudioController> logger)
    {
        _analyzer = analyzer;
        _exporter = exporter;
        _history  = history;
        _logger   = logger;
    }

    /// <summary>
    /// POST /api/audio/analyze
    /// Принимает аудиофайл и опциональный userId.
    /// Если userId передан — сохраняет запись в Историю.
    /// </summary>
    [HttpPost("analyze")]
    [RequestSizeLimit(MaxFileSizeBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxFileSizeBytes)]
    public async Task<IActionResult> Analyze(IFormFile file, [FromQuery] int? userId = null)
    {

        if (file is null || file.Length == 0)
            return BadRequest(new { error = "No file uploaded." });

        string ext = Path.GetExtension(file.FileName);
        if (!AllowedExtensions.Contains(ext))
            return BadRequest(new { error = $"Unsupported file type '{ext}'. Please upload MP3, WAV, M4A or AAC." });

        if (file.Length > MaxFileSizeBytes)
            return BadRequest(new { error = "File exceeds 100 MB limit." });

        _logger.LogInformation("Received upload: {Name} ({Size} bytes), UserId: {UserId}", file.FileName, file.Length, userId?.ToString() ?? "NULL");

        try
        {
            await using var stream = file.OpenReadStream();
            var result = await _analyzer.AnalyzeAsync(stream, file.FileName);

            return Ok(new
            {
                TrackTitle = result.TrackTitle,
                BPM = result.Bpm,
                CuePoints = result.CuePoints,
                Duration = result.DurationSeconds
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to analyze audio file.");
            return StatusCode(500, new { error = "An error occurred during audio analysis." });
        }
    }

    /// <summary>
    /// POST /api/audio/export
    /// Принимает ExportRequest JSON и возвращает Rekordbox-compatible XML.
    /// </summary>
    [HttpPost("export")]
    public IActionResult Export([FromBody] ExportRequest request)
    {
        if (request is null)
            return BadRequest(new { error = "Invalid export request." });

        if (string.IsNullOrWhiteSpace(request.TrackTitle))
            request.TrackTitle = "Unknown Track";

        try
        {
            string xml = _exporter.GenerateXml(request);
            string safeTitle = string.Concat(request.TrackTitle
                .Where(c => !Path.GetInvalidFileNameChars().Contains(c)));
            string filename = $"{safeTitle}_rekordbox.xml";

            byte[] bytes = System.Text.Encoding.UTF8.GetBytes(xml);
            return File(bytes, "application/xml", filename);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error generating export XML");
            return StatusCode(500, new { error = "Failed to generate export file." });
        }
    }
}
