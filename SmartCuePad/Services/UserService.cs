using Microsoft.EntityFrameworkCore;
using SmartCuePad.Data;
using SmartCuePad.Models;

namespace SmartCuePad.Services;

public class UserService : IUserService
{
    private readonly AppDbContext _db;

    public UserService(AppDbContext db) => _db = db;

    public async Task<IEnumerable<User>> GetAllAsync()
        => await _db.Users.OrderByDescending(u => u.CreatedAt).ToListAsync();

    public async Task<User?> GetByIdAsync(int id)
        => await _db.Users.FindAsync(id);

    public async Task<User?> GetByLoginAsync(string login)
        => await _db.Users.FirstOrDefaultAsync(u => u.Login == login);

    public async Task<User> CreateAsync(string login, string password,
        string? name = null, string? email = null, bool isAdmin = false)
    {
        var user = new User
        {
            Login      = login,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(password),
            Name       = name,
            Email      = email,
            IsAdmin    = isAdmin,
            CreatedAt  = DateTime.UtcNow
        };
        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        return user;
    }

    public async Task<User?> UpdateAsync(int id, string? name, string? email, string? avatarPath)
    {
        var user = await _db.Users.FindAsync(id);
        if (user is null) return null;

        if (name       is not null) user.Name       = name;
        if (email      is not null) user.Email      = email;
        if (avatarPath is not null) user.AvatarPath = avatarPath;

        await _db.SaveChangesAsync();
        return user;
    }

    public async Task<bool> ChangePasswordAsync(int id, string currentPassword, string newPassword)
    {
        var user = await _db.Users.FindAsync(id);
        if (user is null) return false;

        bool valid = BCrypt.Net.BCrypt.Verify(currentPassword, user.PasswordHash);
        if (!valid) return false;

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(newPassword);
        await _db.SaveChangesAsync();
        return true;
    }

    public async Task<bool> DeleteAsync(int id)
    {
        var user = await _db.Users.FindAsync(id);
        if (user is null) return false;
        _db.Users.Remove(user);
        await _db.SaveChangesAsync();
        return true;
    }

    public Task<int> CountAsync() => _db.Users.CountAsync();
}
