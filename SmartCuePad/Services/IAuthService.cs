using SmartCuePad.Models;

namespace SmartCuePad.Services;

public interface IAuthService
{
    /// <summary>Проверяет логин/пароль. Возвращает пользователя или null.</summary>
    Task<User?> AuthenticateAsync(string login, string password);

    /// <summary>Создаёт первого администратора если БД пуста.</summary>
    Task EnsureAdminExistsAsync();
}
