using SmartCuePad.Data;
using SmartCuePad.Models;
using Microsoft.EntityFrameworkCore;

namespace SmartCuePad.Services;

public class AuthService : IAuthService
{
    private readonly AppDbContext _db;

    public AuthService(AppDbContext db) => _db = db;

    public async Task<User?> AuthenticateAsync(string login, string password)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Login == login);
        if (user is null) return null;

        bool valid = BCrypt.Net.BCrypt.Verify(password, user.PasswordHash);
        return valid ? user : null;
    }

    public async Task EnsureAdminExistsAsync()
    {
        bool hasAdmin = await _db.Users.AnyAsync(u => u.IsAdmin);
        if (!hasAdmin)
        {
            var admin = new User
            {
                Login        = "admin",
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("admin123"),
                Name         = "Администратор",
                IsAdmin      = true,
                CreatedAt    = DateTime.UtcNow
            };
            _db.Users.Add(admin);
            await _db.SaveChangesAsync();
        }
    }
}
