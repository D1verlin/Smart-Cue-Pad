using Microsoft.AspNetCore.Mvc;
using SmartCuePad.Services;

namespace SmartCuePad.Controllers;

// ── DTOs ──────────────────────────────────────────────────────────────────────
public record LoginRequest(string Login, string Password);
public record RegisterRequest(string Login, string Password, string? Name, string? Email);
public record AuthResponse(bool Success, string? Message, int? UserId, string? Name, bool IsAdmin);

// ── Controller ────────────────────────────────────────────────────────────────
[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly IAuthService  _auth;
    private readonly IUserService  _users;

    public AuthController(IAuthService auth, IUserService users)
    {
        _auth  = auth;
        _users = users;
    }

    /// <summary>POST /api/auth/login — вход для всех пользователей.</summary>
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Login) || string.IsNullOrWhiteSpace(req.Password))
            return BadRequest(new AuthResponse(false, "Логин и пароль обязательны", null, null, false));

        var user = await _auth.AuthenticateAsync(req.Login, req.Password);
        if (user is null)
            return Unauthorized(new AuthResponse(false, "Неверный логин или пароль", null, null, false));

        return Ok(new AuthResponse(true, null, user.Id, user.Name ?? user.Login, user.IsAdmin));
    }

    /// <summary>POST /api/auth/register — регистрация нового пользователя.</summary>
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Login))
            return BadRequest(new AuthResponse(false, "Логин обязателен", null, null, false));
        if (string.IsNullOrWhiteSpace(req.Password) || req.Password.Length < 6)
            return BadRequest(new AuthResponse(false, "Пароль должен быть не менее 6 символов", null, null, false));

        var existing = await _users.GetByLoginAsync(req.Login);
        if (existing is not null)
            return Conflict(new AuthResponse(false, "Пользователь с таким логином уже существует", null, null, false));

        var user = await _users.CreateAsync(
            req.Login, req.Password,
            name:  req.Name,
            email: req.Email,
            isAdmin: false);

        return Ok(new AuthResponse(true, null, user.Id, user.Name ?? user.Login, false));
    }

    /// <summary>POST /api/auth/admin-login — только для администраторов (панель управления).</summary>
    [HttpPost("admin-login")]
    public async Task<IActionResult> AdminLogin([FromBody] LoginRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Login) || string.IsNullOrWhiteSpace(req.Password))
            return BadRequest(new AuthResponse(false, "Логин и пароль обязательны", null, null, false));

        var user = await _auth.AuthenticateAsync(req.Login, req.Password);
        if (user is null)
            return Unauthorized(new AuthResponse(false, "Неверный логин или пароль", null, null, false));

        if (!user.IsAdmin)
            return StatusCode(403, new AuthResponse(false, "Доступ только для администраторов", null, null, false));

        return Ok(new AuthResponse(true, null, user.Id, user.Name ?? user.Login, user.IsAdmin));
    }
}
