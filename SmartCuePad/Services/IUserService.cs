using SmartCuePad.Models;

namespace SmartCuePad.Services;

public interface IUserService
{
    Task<IEnumerable<User>> GetAllAsync();
    Task<User?> GetByIdAsync(int id);
    Task<User?> GetByLoginAsync(string login);
    Task<User> CreateAsync(string login, string password, string? name, string? email, bool isAdmin = false);
    Task<User?> UpdateAsync(int id, string? name, string? email, string? avatarPath);
    Task<bool> ChangePasswordAsync(int id, string currentPassword, string newPassword);
    Task<bool> DeleteAsync(int id);
    Task<int> CountAsync();
}
