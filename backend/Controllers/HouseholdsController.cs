using HootApi.Data;
using HootApi.Dtos;
using HootApi.Middleware;
using HootApi.Models;
using HootApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HootApi.Controllers;

[ApiController]
[Route("api/households")]
public class HouseholdsController : ControllerBase
{
    private readonly HootDbContext _db;
    private readonly DemoSeedService _seedService;

    public HouseholdsController(HootDbContext db, DemoSeedService seedService)
    {
        _db = db;
        _seedService = seedService;
    }

    private Guid GetHouseholdId()
    {
        return (Guid)HttpContext.Items[HouseholdContextMiddleware.ContextItemKey]!;
    }

    [HttpGet]
    public async Task<ActionResult<List<HouseholdSummaryDto>>> ListHouseholds()
    {
        var households = await _db.Households
            .OrderBy(h => h.CreatedAt)
            .Select(h => new HouseholdSummaryDto(
                h.Id,
                h.Name,
                h.Members.Count(m => !m.IsDeleted),
                _db.Items.Count(i => i.HouseholdId == h.Id && !i.IsDeleted),
                h.UpdatedAt
            ))
            .ToListAsync();

        return Ok(households);
    }

    [HttpPost]
    public async Task<ActionResult<HouseholdSummaryDto>> CreateHousehold([FromBody] CreateHouseholdRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { error = "Household name is required." });
        }

        var now = DateTimeOffset.UtcNow;
        var householdId = Guid.NewGuid();
        var household = new Household
        {
            Id = householdId,
            Name = request.Name.Trim(),
            CreatedAt = now,
            UpdatedAt = now,
        };

        var membersInput = request.Members is { Count: > 0 }
            ? request.Members
            : new List<StateMemberDto>
            {
                new StateMemberDto("member-owner", "Household Admin", "adult", null, "sage", null)
            };

        var adults = 0;
        var children = 0;
        foreach (var m in membersInput)
        {
            var id = string.IsNullOrWhiteSpace(m.Id)
                ? $"member-{Guid.NewGuid().ToString("N")[..8]}"
                : m.Id;
            var role = string.Equals(m.Role, "child", StringComparison.OrdinalIgnoreCase) ? "child" : "adult";
            if (role == "child") children++; else adults++;

            household.Members.Add(new HouseholdMember
            {
                Id = id,
                HouseholdId = householdId,
                Name = m.Name.Trim(),
                Role = role,
                AvatarUrl = m.AvatarUrl,
                AvatarPreset = m.AvatarPreset ?? "sage",
                DietaryNote = m.DietaryNote,
                CreatedAt = now,
                UpdatedAt = now,
            });
        }

        household.Adults = adults;
        household.Children = children;
        household.ActiveMemberId = household.Members.FirstOrDefault()?.Id;

        _db.Households.Add(household);
        await _db.SaveChangesAsync();

        var summary = new HouseholdSummaryDto(
            household.Id,
            household.Name,
            household.Members.Count,
            0,
            household.UpdatedAt
        );
        return Created($"/api/households/{household.Id}", summary);
    }

    [HttpGet("current/members")]
    public async Task<ActionResult<List<StateMemberDto>>> GetMembers()
    {
        var householdId = GetHouseholdId();
        var members = await _db.HouseholdMembers
            .Where(m => m.HouseholdId == householdId)
            .OrderBy(m => m.CreatedAt)
            .Select(m => new StateMemberDto(
                m.Id,
                m.Name,
                m.Role,
                m.AvatarUrl,
                m.AvatarPreset,
                m.DietaryNote
            ))
            .ToListAsync();

        return Ok(members);
    }

    [HttpPost("current/members")]
    public async Task<ActionResult<StateMemberDto>> AddMember([FromBody] UpsertMemberRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { error = "Member name is required." });
        }

        var householdId = GetHouseholdId();
        var now = DateTimeOffset.UtcNow;

        var household = await _db.Households.FirstOrDefaultAsync(h => h.Id == householdId);
        if (household == null)
        {
            household = new Household { Id = householdId, CreatedAt = now, UpdatedAt = now };
            _db.Households.Add(household);
        }

        var id = string.IsNullOrWhiteSpace(request.Id)
            ? $"member-{Guid.NewGuid().ToString("N")[..8]}"
            : request.Id.Trim();

        var member = new HouseholdMember
        {
            Id = id,
            HouseholdId = householdId,
            Name = request.Name.Trim(),
            Role = string.Equals(request.Role, "child", StringComparison.OrdinalIgnoreCase) ? "child" : "adult",
            AvatarUrl = request.AvatarUrl,
            AvatarPreset = request.AvatarPreset,
            DietaryNote = request.DietaryNote,
            CreatedAt = now,
            UpdatedAt = now,
        };

        _db.HouseholdMembers.Add(member);
        await _db.SaveChangesAsync();

        return Ok(new StateMemberDto(
            member.Id,
            member.Name,
            member.Role,
            member.AvatarUrl,
            member.AvatarPreset,
            member.DietaryNote
        ));
    }

    [HttpPut("current/members/{memberId}")]
    public async Task<ActionResult<StateMemberDto>> UpdateMember(string memberId, [FromBody] UpsertMemberRequest request)
    {
        var householdId = GetHouseholdId();
        var member = await _db.HouseholdMembers
            .FirstOrDefaultAsync(m => m.HouseholdId == householdId && m.Id == memberId);

        if (member == null) return NotFound();

        if (!string.IsNullOrWhiteSpace(request.Name)) member.Name = request.Name.Trim();
        member.Role = string.Equals(request.Role, "child", StringComparison.OrdinalIgnoreCase) ? "child" : "adult";
        member.AvatarUrl = request.AvatarUrl;
        member.AvatarPreset = request.AvatarPreset;
        member.DietaryNote = request.DietaryNote;
        member.UpdatedAt = DateTimeOffset.UtcNow;

        await _db.SaveChangesAsync();

        return Ok(new StateMemberDto(
            member.Id,
            member.Name,
            member.Role,
            member.AvatarUrl,
            member.AvatarPreset,
            member.DietaryNote
        ));
    }

    [HttpDelete("current/members/{memberId}")]
    public async Task<IActionResult> DeleteMember(string memberId)
    {
        var householdId = GetHouseholdId();
        var member = await _db.HouseholdMembers
            .FirstOrDefaultAsync(m => m.HouseholdId == householdId && m.Id == memberId);

        if (member == null) return NotFound();

        member.IsDeleted = true;
        member.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync();

        return NoContent();
    }

    [HttpPost("reset-demo")]
    public async Task<ActionResult<List<ItemResponse>>> ResetDemo([FromQuery] string sample = "starter")
    {
        var householdId = GetHouseholdId();
        var items = await _seedService.ResetDemoAsync(householdId, sample);
        return Ok(items);
    }
}
