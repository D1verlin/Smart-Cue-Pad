using Microsoft.AspNetCore.Mvc;
using SmartCuePad.Services;
using SmartCuePad.Models;

namespace SmartCuePad.Controllers;

public class CreateHistoryRequest
{
    [FromForm(Name = "userId")]
    public int UserId { get; set; }
    
    [FromForm(Name = "trackName")]
    public string TrackName { get; set; } = string.Empty;
    
    [FromForm(Name = "bpm")]
    public string Bpm { get; set; } = "0";
    
    [FromForm(Name = "cuePointsJson")]
    public string CuePointsJson { get; set; } = "[]";
    
    [FromForm(Name = "duration")]
    public string Duration { get; set; } = "0";
    
    [FromForm(Name = "cuePointsCount")]
    public int CuePointsCount { get; set; }
    
    [FromForm(Name = "file")]
    public IFormFile? File { get; set; }
}

[ApiController]
[Route("api/history")]
public class HistoryController : ControllerBase
{
    private readonly IHistoryService _history;

    public HistoryController(IHistoryService history) => _history = history;

    /// <summary>GET /api/history — вся история.</summary>
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var items = await _history.GetAllAsync();
        return Ok(items.Select(h => new
        {
            h.Id,
            h.BmpName,
            h.CuePointsCount,
            Date = h.Date.ToString("yyyy-MM-dd HH:mm"),
            UserLogin = h.User?.Login,
            UserName  = h.User?.Name,
            h.UserId,
            Analysis = h.AnalysisResult is null ? null : new
            {
                h.AnalysisResult.Bmp,
                h.AnalysisResult.Duration,
                h.AnalysisResult.CuePointsList,
                h.AnalysisResult.AudioFilePath,
                h.AnalysisResult.XmlFilePath
            }
        }));
    }

    /// <summary>GET /api/history/user/{userId} — история пользователя.</summary>
    [HttpGet("user/{userId:int}")]
    public async Task<IActionResult> GetByUser(int userId)
    {
        var items = await _history.GetByUserAsync(userId);
        return Ok(items.Select(h => new
        {
            h.Id, h.BmpName, h.CuePointsCount,
            Date = h.Date.ToString("yyyy-MM-dd HH:mm"),
            Analysis = h.AnalysisResult is null ? null : new
            {
                h.AnalysisResult.Bmp,
                h.AnalysisResult.Duration,
                h.AnalysisResult.AudioFilePath,
                h.AnalysisResult.XmlFilePath
            }
        }));
    }

    /// <summary>GET /api/history/{id} — запись по ID.</summary>
    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var item = await _history.GetByIdAsync(id);
        if (item is null) return NotFound();
        return Ok(new
        {
            item.Id, item.BmpName, item.CuePointsCount,
            Date = item.Date.ToString("yyyy-MM-dd HH:mm"),
            UserLogin = item.User?.Login,
            Analysis  = item.AnalysisResult is null ? null : new
            {
                item.AnalysisResult.Bmp,
                item.AnalysisResult.Duration,
                item.AnalysisResult.CuePointsList,
                item.AnalysisResult.AudioFilePath,
                item.AnalysisResult.XmlFilePath
            }
        });
    }

    public class UpdateHistoryRequest
    {
        public int CuePointsCount { get; set; }
        public string CuePointsJson { get; set; } = "[]";
    }

    /// <summary>PUT /api/history/{id} — обновить историю (только точки).</summary>
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateHistoryRequest req, [FromServices] IWebHostEnvironment env, [FromServices] IRekordboxExporter exporter)
    {
        var item = await _history.GetByIdAsync(id);
        if (item == null) return NotFound();

        string? xmlFilePath = null;
        try
        {
            var cuePoints = System.Text.Json.JsonSerializer.Deserialize<List<CuePoint>>(req.CuePointsJson) ?? new List<CuePoint>();
            var exportReq = new ExportRequest 
            { 
                TrackTitle = item.BmpName, 
                Bpm = item.AnalysisResult?.Bmp ?? 0, 
                DurationSeconds = item.AnalysisResult?.Duration ?? 0, 
                CuePoints = cuePoints 
            };
            var xmlContent = exporter.GenerateXml(exportReq);
            
            var xmlFileName = $"xml_{Guid.NewGuid().ToString("N").Substring(0, 8)}.xml";
            var xmlDir = Path.Combine(env.WebRootPath, "uploads", "xml");
            Directory.CreateDirectory(xmlDir);
            
            var xmlFullPath = Path.Combine(xmlDir, xmlFileName);
            await System.IO.File.WriteAllTextAsync(xmlFullPath, xmlContent);
            
            xmlFilePath = $"/uploads/xml/{xmlFileName}";
        }
        catch (Exception) { /* Ignore */ }

        bool updated = await _history.UpdateAsync(id, req.CuePointsCount, req.CuePointsJson, xmlFilePath);
        if (!updated) return NotFound();
        return Ok(new { success = true });
    }

    /// <summary>DELETE /api/history/{id} — удалить запись.</summary>
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        bool deleted = await _history.DeleteAsync(id);
        if (!deleted) return NotFound();
        return NoContent();
    }

    /// <summary>POST /api/history — сохранить историю вручную с файлом.</summary>
    [HttpPost]
    [RequestSizeLimit(100 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 100 * 1024 * 1024)]
    public async Task<IActionResult> Create([FromForm] CreateHistoryRequest req, [FromServices] IWebHostEnvironment env, [FromServices] IRekordboxExporter exporter)
    {
        if (req.UserId <= 0)
            return BadRequest(new { error = "Invalid user id" });

        string? audioFilePath = null;
        string? xmlFilePath = null;

        if (req.File != null && req.File.Length > 0)
        {
            var ext = Path.GetExtension(req.File.FileName).ToLowerInvariant();
            
            // Hash file content to deduplicate
            using var sha256 = System.Security.Cryptography.SHA256.Create();
            using var stream = req.File.OpenReadStream();
            var hashBytes = await sha256.ComputeHashAsync(stream);
            var hashString = BitConverter.ToString(hashBytes).Replace("-", "").ToLowerInvariant();
            
            var fileName = $"{hashString}{ext}";
            var uploadsDir = Path.Combine(env.WebRootPath, "uploads", "audio");
            Directory.CreateDirectory(uploadsDir);
            
            var fullPath = Path.Combine(uploadsDir, fileName);
            if (!System.IO.File.Exists(fullPath))
            {
                stream.Position = 0; // reset after hashing
                using var fs = new FileStream(fullPath, FileMode.Create);
                await stream.CopyToAsync(fs);
            }
            audioFilePath = $"/uploads/audio/{fileName}";
        }

        double parsedBpm = 0;
        double parsedDuration = 0;
        double.TryParse(req.Bpm.Replace(',', '.'), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out parsedBpm);
        double.TryParse(req.Duration.Replace(',', '.'), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out parsedDuration);

        // Generate XML first so we can save its path
        try
        {
            var cuePoints = System.Text.Json.JsonSerializer.Deserialize<List<CuePoint>>(req.CuePointsJson) ?? new List<CuePoint>();
            var exportReq = new ExportRequest 
            { 
                TrackTitle = req.TrackName, 
                Bpm = parsedBpm, 
                DurationSeconds = parsedDuration, 
                CuePoints = cuePoints 
            };
            var xmlContent = exporter.GenerateXml(exportReq);
            
            // Hash the xml content or just use a GUID
            var xmlFileName = $"xml_{Guid.NewGuid().ToString("N").Substring(0, 8)}.xml";
            var xmlDir = Path.Combine(env.WebRootPath, "uploads", "xml");
            Directory.CreateDirectory(xmlDir);
            
            var xmlFullPath = Path.Combine(xmlDir, xmlFileName);
            await System.IO.File.WriteAllTextAsync(xmlFullPath, xmlContent);
            
            xmlFilePath = $"/uploads/xml/{xmlFileName}";
        }
        catch (Exception) { /* Ignore */ }

        var history = await _history.CreateAsync(
            req.UserId,
            req.TrackName,
            req.CuePointsCount,
            parsedBpm,
            req.CuePointsJson,
            parsedDuration,
            audioFilePath,
            xmlFilePath
        );

        return Ok(new { success = true, id = history.Id });
    }

    /// <summary>GET /api/history/count — кол-во записей в истории.</summary>
    [HttpGet("count")]
    public async Task<IActionResult> Count()
        => Ok(new { count = await _history.CountAsync() });
}
