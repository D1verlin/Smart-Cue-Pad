using SmartCuePad.Models;

namespace SmartCuePad.Services;

public interface IHistoryService
{
    Task<IEnumerable<History>> GetAllAsync();
    Task<IEnumerable<History>> GetByUserAsync(int userId);
    Task<History?> GetByIdAsync(int id);
    Task<History> CreateAsync(int userId, string trackName, int cuePointsCount, double bpm, string cuePointsJson, double duration, string? audioFilePath, string? xmlFilePath);
    Task<bool> UpdateAsync(int id, int cuePointsCount, string cuePointsJson, string? xmlFilePath);
    Task<bool> DeleteAsync(int id);
    Task<int> CountAsync();
    Task<int> CountByUserAsync(int userId);
}
