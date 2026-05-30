using Microsoft.EntityFrameworkCore;
using SmartCuePad.Data;
using SmartCuePad.Models;

namespace SmartCuePad.Services;

public class HistoryService : IHistoryService
{
    private readonly AppDbContext _db;

    public HistoryService(AppDbContext db) => _db = db;

    public async Task<IEnumerable<History>> GetAllAsync()
        => await _db.Histories
            .Include(h => h.User)
            .Include(h => h.AnalysisResult)
            .OrderByDescending(h => h.Date)
            .ToListAsync();

    public async Task<IEnumerable<History>> GetByUserAsync(int userId)
        => await _db.Histories
            .Include(h => h.AnalysisResult)
            .Where(h => h.UserId == userId)
            .OrderByDescending(h => h.Date)
            .ToListAsync();

    public async Task<History?> GetByIdAsync(int id)
        => await _db.Histories
            .Include(h => h.User)
            .Include(h => h.AnalysisResult)
            .FirstOrDefaultAsync(h => h.Id == id);

    public async Task<History> CreateAsync(int userId, string trackName, int cuePointsCount,
        double bpm, string cuePointsJson, double duration, string? audioFilePath, string? xmlFilePath)
    {
        var history = new History
        {
            UserId         = userId,
            BmpName        = trackName,
            CuePointsCount = cuePointsCount,
            Date           = DateTime.UtcNow
        };
        _db.Histories.Add(history);
        await _db.SaveChangesAsync();

        var analysisResult = new AudioAnalysisResultDb
        {
            HistoryId      = history.Id,
            Bmp            = bpm,
            CuePointsList  = cuePointsJson,
            Duration       = duration,
            AudioFilePath  = audioFilePath,
            XmlFilePath    = xmlFilePath
        };
        _db.AudioAnalysisResults.Add(analysisResult);
        await _db.SaveChangesAsync();

        return history;
    }

    public async Task<bool> UpdateAsync(int id, int cuePointsCount, string cuePointsJson, string? xmlFilePath)
    {
        var history = await _db.Histories.Include(h => h.AnalysisResult).FirstOrDefaultAsync(h => h.Id == id);
        if (history == null) return false;

        history.CuePointsCount = cuePointsCount;
        history.Date = DateTime.UtcNow;

        if (history.AnalysisResult != null)
        {
            history.AnalysisResult.CuePointsList = cuePointsJson;
            if (xmlFilePath != null)
            {
                history.AnalysisResult.XmlFilePath = xmlFilePath;
            }
        }

        await _db.SaveChangesAsync();
        return true;
    }

    public async Task<bool> DeleteAsync(int id)
    {
        var history = await _db.Histories.FindAsync(id);
        if (history is null) return false;
        _db.Histories.Remove(history);
        await _db.SaveChangesAsync();
        return true;
    }

    public Task<int> CountAsync() => _db.Histories.CountAsync();

    public Task<int> CountByUserAsync(int userId)
        => _db.Histories.CountAsync(h => h.UserId == userId);
}
