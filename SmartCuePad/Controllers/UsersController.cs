using Microsoft.AspNetCore.Mvc;
using SmartCuePad.Services;

namespace SmartCuePad.Controllers;

// ── DTOs ──────────────────────────────────────────────────────────────────────
public record CreateUserRequest(string Login, string Password, string? Name, string? Email, bool IsAdmin = false);
public record UpdateUserRequest(string? Name, string? Email, string? AvatarPath);

public record ChangePasswordRequest(string CurrentPassword, string NewPassword);

// ── Controller ────────────────────────────────────────────────────────────────
[ApiController]
[Route("api/users")]
public class UsersController : ControllerBase
{
    private readonly IUserService _users;

    public UsersController(IUserService users) => _users = users;

    /// <summary>GET /api/users — список всех пользователей.</summary>
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var users = await _users.GetAllAsync();
        return Ok(users.Select(u => new
        {
            u.Id, u.Login, u.Name, u.Email,
            u.AvatarPath, u.IsAdmin,
            CreatedAt = u.CreatedAt.ToString("yyyy-MM-dd HH:mm")
        }));
    }

    /// <summary>GET /api/users/{id} — пользователь по ID.</summary>
    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var user = await _users.GetByIdAsync(id);
        if (user is null) return NotFound();
        return Ok(new
        {
            user.Id, user.Login, user.Name, user.Email,
            user.AvatarPath, user.IsAdmin,
            CreatedAt = user.CreatedAt.ToString("yyyy-MM-dd HH:mm")
        });
    }

    /// <summary>POST /api/users — создать пользователя.</summary>
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateUserRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Login) || string.IsNullOrWhiteSpace(req.Password))
            return BadRequest(new { error = "Логин и пароль обязательны" });

        var existing = await _users.GetByLoginAsync(req.Login);
        if (existing is not null)
            return Conflict(new { error = "Пользователь с таким логином уже существует" });

        var user = await _users.CreateAsync(req.Login, req.Password, req.Name, req.Email, req.IsAdmin);
        return CreatedAtAction(nameof(GetById), new { id = user.Id }, new
        {
            user.Id, user.Login, user.Name, user.Email, user.IsAdmin,
            CreatedAt = user.CreatedAt.ToString("yyyy-MM-dd HH:mm")
        });
    }

    /// <summary>PUT /api/users/{id} — обновить профиль.</summary>
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateUserRequest req)
    {
        var user = await _users.UpdateAsync(id, req.Name, req.Email, req.AvatarPath);
        if (user is null) return NotFound();
        return Ok(new { user.Id, user.Login, user.Name, user.Email, user.AvatarPath });
    }

    /// <summary>PUT /api/users/{id}/password — сменить пароль.</summary>
    [HttpPut("{id:int}/password")]
    public async Task<IActionResult> ChangePassword(int id, [FromBody] ChangePasswordRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.NewPassword) || req.NewPassword.Length < 6)
            return BadRequest(new { error = "Новый пароль должен быть не менее 6 символов" });

        bool ok = await _users.ChangePasswordAsync(id, req.CurrentPassword, req.NewPassword);
        if (!ok) return BadRequest(new { error = "Неверный текущий пароль" });
        return Ok(new { message = "Пароль изменён" });
    }

    /// <summary>DELETE /api/users/{id} — удалить пользователя.</summary>
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        bool deleted = await _users.DeleteAsync(id);
        if (!deleted) return NotFound();
        return NoContent();
    }

    /// <summary>GET /api/users/count — количество пользователей.</summary>
    [HttpGet("count")]
    public async Task<IActionResult> Count()
        => Ok(new { count = await _users.CountAsync() });
}
